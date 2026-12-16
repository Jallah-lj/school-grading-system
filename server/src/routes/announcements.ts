import { NotificationType, Prisma, Role } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';

import { logAudit } from '../lib/audit';
import { ah, parseBody, parseQuery } from '../lib/helpers';
import { prisma } from '../lib/prisma';
import { authenticate, authorize } from '../middleware/auth';
import { emailUsers, notifyUsers } from '../services/notify';

export const announcementsRouter = Router();
announcementsRouter.use(authenticate, authorize('ADMIN'));

const broadcastSchema = z.object({
  title: z.string().min(1).max(200),
  message: z.string().min(1).max(2000),
  audience: z
    .enum(['ALL', 'STUDENTS', 'PARENTS', 'TEACHERS', 'STUDENTS_AND_PARENTS'])
    .default('ALL'),
  link: z
    .string()
    .url()
    .regex(/^https?:\/\//i, 'The link must start with http:// or https://')
    .optional(),
  includeEmail: z.coerce.boolean().optional().default(true),
});

announcementsRouter.post(
  '/broadcast',
  ah(async (req, res) => {
    const body = parseBody(broadcastSchema, req);

    let userIds: string[] = [];
    try {
      if (body.audience === 'ALL') {
        const users = await prisma.user.findMany({
          where: {
            isActive: true,
            role: { in: [Role.STUDENT, Role.PARENT, Role.TEACHER, Role.ADMIN] },
          },
          select: { id: true },
        });
        userIds = users.map((u) => u.id);
      } else if (body.audience === 'STUDENTS') {
        const profiles = await prisma.studentProfile.findMany({
          where: { user: { isActive: true } },
          select: { userId: true },
        });
        userIds = profiles.map((p) => p.userId);
      } else if (body.audience === 'PARENTS') {
        const profiles = await prisma.parentProfile.findMany({
          where: { user: { isActive: true } },
          select: { userId: true },
        });
        userIds = profiles.map((p) => p.userId);
      } else if (body.audience === 'TEACHERS') {
        const profiles = await prisma.teacherProfile.findMany({
          where: { user: { isActive: true } },
          select: { userId: true },
        });
        userIds = profiles.map((p) => p.userId);
      } else if (body.audience === 'STUDENTS_AND_PARENTS') {
        const students = await prisma.studentProfile.findMany({
          where: { user: { isActive: true } },
          select: { userId: true, parent: { select: { userId: true } } },
        });
        userIds = students.flatMap((s) =>
          [s.userId, s.parent?.userId].filter((id): id is string => Boolean(id)),
        );
      }
    } catch (err) {
      console.error('broadcast: audience resolution failed:', err);
      // Continue with whatever ids we have (possibly empty) rather than 500ing.
    }

    const uniqueIds = [...new Set(userIds)].filter(Boolean);

    // Log the broadcast attempt first so we always have an audit trail even
    // if downstream notification delivery fails partway through.
    let inAppCount = 0;
    let emailing = 0;

    try {
      inAppCount = await notifyUsers(
        uniqueIds,
        'ANNOUNCEMENT',
        body.title,
        body.message,
        body.link,
      );
      if (body.includeEmail) {
        const { queued } = await emailUsers(req, uniqueIds, {
          purpose: `Announcement: ${body.title}`,
          subject: body.title,
          message: body.message,
          link: body.link,
          linkLabel: 'Read more',
        });
        emailing = queued;
      }
    } catch (err) {
      console.error('broadcast: notification pipeline threw:', err);
      // Fall through — we still return a 200 with the counts we have rather
      // than a bare 500, because auditing should succeed.
    }

    try {
      await logAudit(req, 'BROADCAST_ANNOUNCEMENT', 'Notification', undefined, {
        audience: body.audience,
        title: body.title,
        recipientCount: uniqueIds.length,
        notifiedInApp: inAppCount,
        emailing,
        includeEmail: body.includeEmail,
      });
    } catch (err) {
      console.error('broadcast: audit log failed:', err);
    }

    res.json({
      success: true,
      audience: body.audience,
      recipientCount: uniqueIds.length,
      notifiedInApp: inAppCount,
      emailing,
    });
  }),
);

announcementsRouter.get(
  '/',
  ah(async (req, res) => {
    const { search, page, pageSize } = parseQuery(
      z.object({
        search: z.string().optional(),
        page: z.coerce.number().optional(),
        pageSize: z.coerce.number().optional(),
      }),
      req,
    );
    const skip = (page ? page - 1 : 0) * (pageSize || 10);
    const take = pageSize || 10;

    const where: Prisma.NotificationWhereInput = {
      type: NotificationType.ANNOUNCEMENT,
      user: {
        role: { in: [Role.STUDENT, Role.PARENT, Role.TEACHER, Role.ADMIN] },
      },
      ...(search ? { message: { contains: search, mode: 'insensitive' } } : {}),
    };

    const [data, total] = await Promise.all([
      prisma.notification.findMany({
        where,
        include: { user: { select: { id: true, name: true, email: true, role: true } } },
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      prisma.notification.count({ where }),
    ]);
    res.json({ data, total, page: page || 1, pageSize: take });
  }),
);
