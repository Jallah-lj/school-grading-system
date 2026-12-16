import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';

import { env } from '../config/env';

import { prisma } from './prisma';

export const RESET_CODE_MINUTES = 10;
/** Wrong guesses allowed per code. */
export const MAX_RESET_ATTEMPTS = 5;
/** Codes one account can request per hour. Caps guessing and inbox flooding. */
export const MAX_RESET_CODES_PER_HOUR = 3;

/**
 * A plain hash of a 6-digit code can be reversed by trying all million values,
 * so it is keyed with a server secret and tied to one account.
 */
export const hashResetCode = (userId: string, code: string): string =>
  createHmac('sha256', env.JWT_REFRESH_SECRET)
    .update(`password-reset:${userId}:${code}`)
    .digest('hex');

/** Create a code and cancel older ones. Returns null once the hourly limit is reached. */
export async function createResetCode(userId: string): Promise<string | null> {
  const recent = await prisma.passwordResetCode.count({
    where: { userId, createdAt: { gt: new Date(Date.now() - 60 * 60 * 1000) } },
  });
  if (recent >= MAX_RESET_CODES_PER_HOUR) return null;

  await prisma.passwordResetCode.updateMany({
    where: { userId, usedAt: null },
    data: { usedAt: new Date() },
  });
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  await prisma.passwordResetCode.create({
    data: {
      userId,
      code: hashResetCode(userId, code),
      expiresAt: new Date(Date.now() + RESET_CODE_MINUTES * 60 * 1000),
    },
  });
  return code;
}

/** Check a code and use it up. Each call costs one attempt, even when several arrive at once. */
export async function redeemResetCode(userId: string, code: string): Promise<boolean> {
  const stored = await prisma.passwordResetCode.findFirst({
    where: { userId, usedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: 'desc' },
  });
  if (!stored) return false;

  // The limit is enforced inside the update, so parallel guesses cannot slip past it.
  const attempt = await prisma.passwordResetCode.updateMany({
    where: { id: stored.id, usedAt: null, attempts: { lt: MAX_RESET_ATTEMPTS } },
    data: { attempts: { increment: 1 } },
  });
  if (attempt.count === 0) return false;

  const expected = Buffer.from(stored.code);
  const given = Buffer.from(hashResetCode(userId, code));
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return false;

  const used = await prisma.passwordResetCode.updateMany({
    where: { id: stored.id, usedAt: null },
    data: { usedAt: new Date() },
  });
  return used.count === 1;
}
