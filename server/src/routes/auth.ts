import { Router } from 'express';
import { z } from 'zod';

import { logAudit } from '../lib/audit';
import { AppError } from '../lib/errors';
import { ah, parseBody, passwordSchema, USER_SAFE_SELECT } from '../lib/helpers';
import { hashToken, signAccessToken, signRefreshToken, verifyRefreshToken } from '../lib/jwt';
import { hashPassword, verifyPassword } from '../lib/password';
import { prisma } from '../lib/prisma';
import { createResetCode, redeemResetCode, RESET_CODE_MINUTES } from '../lib/resetCode';
import { authenticate } from '../middleware/auth';
import { EmailNotificationProvider, isEmailConfigured } from '../services/emailService';
import { getSchoolSettings } from '../services/school.service';
import { passwordResetEmail } from '../templates/emailTemplates';

export const authRouter = Router();

/** Shape returned to the SPA after login / refresh / me. */
async function sessionPayload(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      ...USER_SAFE_SELECT,
      studentProfile: {
        select: {
          id: true,
          admissionNumber: true,
          photoUrl: true,
          classRoom: { select: { id: true, name: true, stream: true } },
        },
      },
      teacherProfile: {
        select: { id: true, staffNumber: true, photoUrl: true },
      },
      parentProfile: {
        select: {
          id: true,
          children: {
            select: {
              id: true,
              admissionNumber: true,
              user: { select: { name: true } },
              classRoom: { select: { name: true, stream: true } },
            },
          },
        },
      },
    },
  });
  if (!user) throw AppError.notFound('User');
  const { studentProfile, teacherProfile, parentProfile, ...base } = user;
  return {
    ...base,
    student: studentProfile ?? undefined,
    teacher: teacherProfile ?? undefined,
    parent: parentProfile ?? undefined,
  };
}

async function issueTokens(user: { id: string; role: string; email: string; name: string }) {
  const accessToken = signAccessToken(user);
  const refresh = signRefreshToken(user);
  await prisma.refreshToken.create({
    data: { tokenHash: refresh.tokenHash, userId: user.id, expiresAt: refresh.expiresAt },
  });
  return { accessToken, refreshToken: refresh.token };
}

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

authRouter.post(
  '/login',
  ah(async (req, res) => {
    const { email, password } = parseBody(loginSchema, req);

    const user = await prisma.user.findUnique({ where: { email: email.toLowerCase().trim() } });
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      throw new AppError(401, 'Invalid email or password', 'INVALID_CREDENTIALS');
    }
    if (!user.isActive)
      throw new AppError(403, 'This account has been deactivated', 'ACCOUNT_DISABLED');

    await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    const tokens = await issueTokens(user);
    await logAudit(req, 'LOGIN', 'User', user.id);

    res.json({ user: await sessionPayload(user.id), ...tokens });
  }),
);

const refreshSchema = z.object({ refreshToken: z.string().min(10) });

authRouter.post(
  '/refresh',
  ah(async (req, res) => {
    const { refreshToken } = parseBody(refreshSchema, req);

    try {
      verifyRefreshToken(refreshToken); // validates the token; the payload is not needed here
    } catch {
      throw new AppError(401, 'Invalid or expired refresh token', 'INVALID_REFRESH');
    }

    const stored = await prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(refreshToken) },
      include: { user: true },
    });
    if (!stored || stored.expiresAt < new Date()) {
      throw new AppError(401, 'Invalid or expired refresh token', 'INVALID_REFRESH');
    }

    if (stored.revokedAt) {
      // Refresh-token reuse detected → kill the whole session family.
      await prisma.refreshToken.updateMany({
        where: { userId: stored.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new AppError(401, 'Session invalidated', 'TOKEN_REUSE_DETECTED');
    }

    if (!stored.user.isActive) throw new AppError(403, 'Account disabled', 'ACCOUNT_DISABLED');

    // Rotate: revoke the presented token and issue a fresh pair.
    await prisma.refreshToken.update({ where: { id: stored.id }, data: { revokedAt: new Date() } });
    const tokens = await issueTokens(stored.user);

    res.json({ user: await sessionPayload(stored.userId), ...tokens });
  }),
);

authRouter.post(
  '/logout',
  ah(async (req, res) => {
    const { refreshToken } = parseBody(refreshSchema, req);
    await prisma.refreshToken.updateMany({
      where: { tokenHash: hashToken(refreshToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
    res.json({ success: true });
  }),
);

authRouter.get(
  '/me',
  authenticate,
  ah(async (req, res) => {
    res.json({ user: await sessionPayload(req.user!.id) });
  }),
);

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: passwordSchema,
});

authRouter.post(
  '/change-password',
  authenticate,
  ah(async (req, res) => {
    const { currentPassword, newPassword } = parseBody(changePasswordSchema, req);
    const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
    if (!user || !(await verifyPassword(currentPassword, user.passwordHash))) {
      throw new AppError(400, 'Current password is incorrect', 'BAD_PASSWORD');
    }
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: await hashPassword(newPassword) },
    });
    // Force re-login on all devices.
    await prisma.refreshToken.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await logAudit(req, 'CHANGE_PASSWORD', 'User', user.id);
    res.json({ success: true });
  }),
);

// ─── Password reset by emailed code ─────────────────────────────────────────
// The code only ever goes to the account's own inbox. Every answer below is the
// same whether or not the account exists, so the endpoints cannot be used to
// find out who has an account.

authRouter.post(
  '/forgot-password',
  ah(async (req, res) => {
    const { email } = parseBody(z.object({ email: z.string().email() }), req);

    // Depends on the server's setup only, never on the address that was typed.
    if (!isEmailConfigured()) {
      res.json({ success: true, delivery: 'office' });
      return;
    }

    const user = await prisma.user.findUnique({
      where: { email: email.toLowerCase().trim() },
      select: { id: true, name: true, email: true, isActive: true },
    });
    if (user?.isActive) {
      const code = await createResetCode(user.id);
      if (code) {
        const school = (await getSchoolSettings()).name;
        const { sent } = await new EmailNotificationProvider().sendEmail({
          to: user.email,
          fromName: school,
          ...passwordResetEmail(school, user.name, code, RESET_CODE_MINUTES),
        });
        await logAudit(req, 'FORGOT_PASSWORD', 'User', user.id, { emailSent: sent });
      } else {
        await logAudit(req, 'FORGOT_PASSWORD_LIMITED', 'User', user.id);
      }
    }

    res.json({ success: true, delivery: 'email', expiresInMinutes: RESET_CODE_MINUTES });
  }),
);

authRouter.post(
  '/reset-password',
  ah(async (req, res) => {
    const { email, code, newPassword } = parseBody(
      z.object({
        email: z.string().email(),
        code: z.string().regex(/^\d{6}$/, 'Code must be exactly 6 digits'),
        newPassword: passwordSchema,
      }),
      req,
    );
    const user = await prisma.user.findUnique({
      where: { email: email.toLowerCase().trim() },
      select: { id: true, isActive: true },
    });

    if (!user?.isActive || !(await redeemResetCode(user.id, code))) {
      if (user) await logAudit(req, 'RESET_PASSWORD_FAILED', 'User', user.id);
      throw new AppError(
        400,
        'That code is wrong or has expired. Check the latest email, or ask for a new code.',
        'INVALID_CODE',
      );
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: await hashPassword(newPassword) },
    });
    // Sign out every device, including anyone who should not have been there.
    await prisma.refreshToken.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await logAudit(req, 'RESET_PASSWORD', 'User', user.id);
    res.json({ success: true });
  }),
);
