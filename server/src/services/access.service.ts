import { Role } from '@prisma/client';

import { AppError } from '../lib/errors';
import { prisma } from '../lib/prisma';

/** The student, their parent, and staff may see a student's results. Nobody else. */
export async function assertCanViewStudent(
  user: NonNullable<Express.Request['user']>,
  studentId: string,
): Promise<{ staff: boolean }> {
  const student = await prisma.studentProfile.findUnique({
    where: { id: studentId },
    select: { userId: true, parent: { select: { userId: true } } },
  });
  if (!student) throw AppError.notFound('Student');
  const staff = user.role === Role.ADMIN || user.role === Role.TEACHER;
  if (!staff && student.userId !== user.id && student.parent?.userId !== user.id) {
    throw AppError.forbidden();
  }
  return { staff };
}
