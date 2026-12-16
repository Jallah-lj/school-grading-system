import { Prisma, Role } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';

import { logAudit } from '../lib/audit';
import { AppError } from '../lib/errors';
import { ah, parseBody, parseQuery } from '../lib/helpers';
import { prisma } from '../lib/prisma';
import { authenticate, authorize } from '../middleware/auth';
import { assertCanViewStudent } from '../services/access.service';
import { emailUsers, notifyUsers } from '../services/notify';

export const markQuestionsRouter = Router();
markQuestionsRouter.use(authenticate);

const text = z.string().trim().min(5, 'Write at least a few words').max(600);

// POST /api/mark-questions — a student or parent asks about a published result
markQuestionsRouter.post(
  '/',
  authorize(Role.STUDENT, Role.PARENT),
  ah(async (req, res) => {
    const body = parseBody(
      z.object({
        studentId: z.string(),
        subjectId: z.string(),
        semesterId: z.string(),
        message: text,
      }),
      req,
    );
    await assertCanViewStudent(req.user!, body.studentId);
    const { studentId, subjectId, semesterId } = body;

    const [result, enrollment, waiting] = await Promise.all([
      prisma.subjectResult.findFirst({
        where: { studentId, subjectId, semesterId, isPublished: true },
        select: {
          subject: { select: { name: true } },
          student: { select: { user: { select: { name: true } } } },
        },
      }),
      prisma.enrollment.findUnique({
        where: { studentId_semesterId: { studentId, semesterId } },
        select: { classId: true },
      }),
      prisma.markQuestion.findFirst({
        where: { studentId, subjectId, semesterId, repliedAt: null },
        select: { id: true },
      }),
    ]);
    if (!result || !enrollment) throw AppError.notFound('Published result');
    if (waiting) {
      throw AppError.conflict(
        'You already asked about this subject. You can ask again once it is answered.',
      );
    }

    const question = await prisma.markQuestion.create({
      data: {
        studentId,
        subjectId,
        semesterId,
        classId: enrollment.classId,
        message: body.message,
        askedById: req.user!.id,
        askedByName: req.user!.name,
      },
      select: { id: true },
    });

    const teachers = await prisma.teacherAssignment.findMany({
      where: { classId: enrollment.classId, subjectId, teacher: { user: { isActive: true } } },
      select: { teacher: { select: { userId: true } } },
    });
    // A subject without a teacher still needs somebody to answer.
    const readers =
      teachers.length > 0
        ? teachers.map((t) => t.teacher.userId)
        : (
            await prisma.user.findMany({
              where: { role: Role.ADMIN, isActive: true },
              select: { id: true },
            })
          ).map((u) => u.id);
    await notifyUsers(
      readers,
      'MARK_QUESTION',
      'Question about a mark',
      `${req.user!.name} asked about ${result.student.user.name}'s ${result.subject.name} result.`,
      '/questions',
    );
    await emailUsers(req, readers, {
      purpose: 'Question about a mark',
      subject: 'A question about a mark is waiting for you',
      message: `${req.user!.name} asked about a ${result.subject.name} result. Sign in to read it and reply.`,
      link: '/questions',
      linkLabel: 'Read the question',
    });
    await logAudit(req, 'ASK_MARK_QUESTION', 'MarkQuestion', question.id);
    res.status(201).json({ id: question.id });
  }),
);

/** Teachers see the classes and subjects they are assigned to. Administrators see all. */
async function staffScope(
  user: NonNullable<Express.Request['user']>,
): Promise<Prisma.MarkQuestionWhereInput> {
  if (user.role === Role.ADMIN) return {};
  const pairs = await prisma.teacherAssignment.findMany({
    where: { teacher: { userId: user.id } },
    select: { classId: true, subjectId: true },
  });
  return { OR: pairs };
}

// GET /api/mark-questions?status=open|answered — the staff inbox
markQuestionsRouter.get(
  '/',
  authorize(Role.TEACHER, Role.ADMIN),
  ah(async (req, res) => {
    const { status } = parseQuery(
      z.object({ status: z.enum(['open', 'answered']).default('open') }),
      req,
    );
    const scope = await staffScope(req.user!);
    const [rows, openCount] = await Promise.all([
      prisma.markQuestion.findMany({
        where: { AND: [scope, { repliedAt: status === 'open' ? null : { not: null } }] },
        include: {
          student: { select: { user: { select: { name: true } } } },
          subject: { select: { name: true } },
          classRoom: { select: { name: true, stream: true } },
          semester: { select: { name: true } },
        },
        // The longest wait comes first; answered ones show the latest first.
        orderBy: status === 'open' ? { askedAt: 'asc' } : { repliedAt: 'desc' },
        take: 100,
      }),
      prisma.markQuestion.count({ where: { AND: [scope, { repliedAt: null }] } }),
    ]);
    res.json({
      openCount,
      data: rows.map((q) => ({
        id: q.id,
        student: q.student.user.name,
        studentId: q.studentId,
        subject: q.subject.name,
        subjectId: q.subjectId,
        className: `${q.classRoom.name} ${q.classRoom.stream}`,
        classId: q.classId,
        term: q.semester.name,
        semesterId: q.semesterId,
        message: q.message,
        askedByName: q.askedByName,
        askedAt: q.askedAt,
        reply: q.reply,
        repliedByName: q.repliedByName,
        repliedAt: q.repliedAt,
      })),
    });
  }),
);

// POST /api/mark-questions/:id/reply
markQuestionsRouter.post(
  '/:id/reply',
  authorize(Role.TEACHER, Role.ADMIN),
  ah(async (req, res) => {
    const { reply } = parseBody(z.object({ reply: text }), req);
    const scope = await staffScope(req.user!);
    const question = await prisma.markQuestion.findFirst({
      where: { AND: [scope, { id: req.params.id }] },
      select: { id: true, askedById: true, subject: { select: { name: true } } },
    });
    if (!question) throw AppError.notFound('Question');

    // Only an unanswered question can be answered, even if two people reply at once.
    const saved = await prisma.markQuestion.updateMany({
      where: { id: question.id, repliedAt: null },
      data: { reply, repliedByName: req.user!.name, repliedAt: new Date() },
    });
    if (saved.count === 0) throw AppError.conflict('This question has already been answered.');

    if (question.askedById) {
      await notifyUsers(
        [question.askedById],
        'MARK_QUESTION',
        'Your question was answered',
        `${req.user!.name} replied about ${question.subject.name}.`,
        '/grades',
      );
      await emailUsers(req, [question.askedById], {
        purpose: 'Reply about a mark',
        subject: 'Your question was answered',
        message: `${req.user!.name} replied to your question about ${question.subject.name}.`,
        link: '/grades',
        linkLabel: 'Read the reply',
      });
    }
    await logAudit(req, 'ANSWER_MARK_QUESTION', 'MarkQuestion', question.id);
    res.json({ success: true });
  }),
);
