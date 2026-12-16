import { env } from '../config/env';
import { logAudit } from '../lib/audit';
import { prisma } from '../lib/prisma';
import { noticeEmail } from '../templates/emailTemplates';

import { canReceiveEmail, EmailNotificationProvider, isEmailConfigured } from './emailService';
import { getSchoolSettings } from './school.service';

import type { Request } from 'express';

// Use string literal union to avoid dependency on generated Prisma client types
// (avoids "Module has no exported member" when prisma generate hasn't run)
type NotificationType =
  | 'GRADES_PUBLISHED'
  | 'REPORT_CARD_AVAILABLE'
  | 'GRADE_CORRECTION'
  | 'ANNOUNCEMENT'
  | 'MARK_QUESTION';

export async function notifyUsers(
  userIds: string[],
  type: NotificationType,
  title: string,
  message: string,
  link?: string,
): Promise<number> {
  if (userIds.length === 0) return 0;
  const unique = [...new Set(userIds)];
  const result = await prisma.notification.createMany({
    data: unique.map((userId) => ({ userId, type, title, message, link: link ?? null })),
  });
  return result.count;
}

/** Resolve the user accounts to notify for a set of student profiles (students + their parents). */
export async function studentAudienceUserIds(studentIds: string[]): Promise<string[]> {
  const students = await prisma.studentProfile.findMany({
    where: { id: { in: studentIds } },
    select: { userId: true, parent: { select: { userId: true } } },
  });
  const ids: string[] = [];
  for (const s of students) {
    ids.push(s.userId);
    if (s.parent?.userId) ids.push(s.parent.userId);
  }
  return [...new Set(ids)];
}

/** How many emails are in flight at once. */
const EMAIL_CONCURRENCY = 5;

/**
 * Email the same notice to many people without keeping the request waiting. What
 * happened is written to the audit log as EMAIL_BATCH, which the Announcements page
 * shows, so a failed send is never reported as a success.
 *
 * Returns how many people will be emailed. `done` resolves when all have been tried.
 */
export async function emailUsers(
  req: Request,
  userIds: string[],
  notice: {
    /** What this was about, for the delivery list. */
    purpose: string;
    subject: string;
    message: string;
    /** A path in the app ("/grades") or a full address. */
    link?: string;
    linkLabel?: string;
  },
): Promise<{ queued: number; done: Promise<void> }> {
  const nothing = { queued: 0, done: Promise.resolve() };
  if (userIds.length === 0 || !isEmailConfigured()) return nothing;
  const users = (
    await prisma.user.findMany({
      where: { id: { in: [...new Set(userIds)] }, isActive: true },
      select: { email: true, name: true },
    })
  ).filter((u) => canReceiveEmail(u.email));
  if (users.length === 0) return nothing;

  const school = (await getSchoolSettings()).name;
  const link = notice.link ? new URL(notice.link, env.APP_URL).href : undefined;
  const mailer = new EmailNotificationProvider();
  const waiting = [...users];
  let sent = 0;
  let error: string | undefined;
  let stopped = false;

  const worker = async () => {
    for (let user = waiting.shift(); user && !stopped; user = waiting.shift()) {
      const result = await mailer.sendEmail({
        to: user.email,
        fromName: school,
        ...noticeEmail({ ...notice, school, name: user.name, link }),
      });
      if (result.sent) sent++;
      else error ??= result.error;
      if (result.stop) stopped = true;
    }
  };
  const done = Promise.all(Array.from({ length: EMAIL_CONCURRENCY }, worker))
    .catch((err: unknown) => {
      console.error('email batch failed:', err);
      error ??= 'Something went wrong on the server while sending.';
    })
    .then(() =>
      logAudit(req, 'EMAIL_BATCH', 'Notification', undefined, {
        purpose: notice.purpose,
        total: users.length,
        sent,
        ...(error ? { error } : {}),
      }),
    );
  return { queued: users.length, done };
}
