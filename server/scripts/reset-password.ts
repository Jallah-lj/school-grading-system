/**
 * Set a temporary password from the server, for when the only administrator is
 * locked out and email is not set up.
 *
 *   npm run password:reset -- admin@school.rw
 */
import { randomBytes } from 'node:crypto';

import { hashPassword } from '../src/lib/password';
import { prisma } from '../src/lib/prisma';

async function main() {
  const email = process.argv[2]?.toLowerCase().trim();
  if (!email) throw new Error('Usage: npm run password:reset -- someone@school.rw');
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) throw new Error(`No account uses ${email}`);

  const password = `Temp-${randomBytes(6).toString('hex')}1`;
  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: await hashPassword(password) },
  });
  await prisma.refreshToken.updateMany({
    where: { userId: user.id, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  await prisma.auditLog.create({
    data: { action: 'RESET_PASSWORD_CLI', entity: 'User', entityId: user.id },
  });
  console.log(`Temporary password for ${user.email}: ${password}`);
  console.log('Sign in with it and change it straight away.');
}

main()
  .catch((err: Error) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
