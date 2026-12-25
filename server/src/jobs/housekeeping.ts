import type { PrismaClient } from '../generated/prisma/client';
import { keyedPhoneHash, PHONE_HASH_PREFIX } from '../lib/crypto';

/** Used or expired reset tokens are kept this long, for tracing a support question. */
const RESET_TOKEN_RETENTION_DAYS = 7;

/** Removes expired login sessions and old password-reset tokens. */
export async function pruneExpiredTokens(
  prisma: Pick<PrismaClient, 'authSession' | 'passwordResetToken'>,
  now = new Date(),
) {
  const cutoff = new Date(now.getTime() - RESET_TOKEN_RETENTION_DAYS * 86_400_000);
  const [sessions, tokens] = await Promise.all([
    prisma.authSession.deleteMany({ where: { expiresAt: { lt: now } } }),
    prisma.passwordResetToken.deleteMany({ where: { expiresAt: { lt: cutoff } } }),
  ]);
  return sessions.count + tokens.count;
}

/**
 * Adds the secret key to phone hashes from before it was used (see phoneHash). Runs with the
 * other jobs: once everything is upgraded it finds nothing.
 */
export async function upgradePhoneHashes(
  prisma: Pick<PrismaClient, 'user' | 'phoneContact' | '$transaction'>,
  batch = 500,
): Promise<number> {
  const plain = { not: { startsWith: PHONE_HASH_PREFIX } };
  let upgraded = 0;
  const users = await prisma.user.findMany({
    where: { AND: [{ phoneHash: { not: null } }, { phoneHash: plain }] },
    select: { id: true, phoneHash: true },
  });
  for (const u of users) {
    // The old hash in the filter: a number changed in the meantime is left alone.
    const { count } = await prisma.user.updateMany({
      where: { id: u.id, phoneHash: u.phoneHash },
      data: { phoneHash: keyedPhoneHash(u.phoneHash!) },
    });
    upgraded += count;
  }
  for (;;) {
    const contacts = await prisma.phoneContact.findMany({ where: { hash: plain }, take: batch });
    if (!contacts.length) return upgraded;
    await prisma.$transaction([
      prisma.phoneContact.createMany({
        data: contacts.map((c) => ({ ...c, hash: keyedPhoneHash(c.hash) })),
        skipDuplicates: true,
      }),
      prisma.phoneContact.deleteMany({
        where: { OR: contacts.map(({ userId, hash }) => ({ userId, hash })) },
      }),
    ]);
    upgraded += contacts.length;
  }
}
