import { randomUUID } from 'node:crypto';
import {
  PRIVACY_VERSION,
  changeEmailSchema,
  changePasswordSchema,
  consentSchema,
  deleteAccountSchema,
  updatePhoneSchema,
  updatePreferencesSchema,
  updatePrivacySchema,
  updateProfileSchema,
} from '@pace/shared';
import { Router } from 'express';
import multer from 'multer';
import type { AppContext } from '../../context';
import { Prisma } from '../../generated/prisma/client';
import { hashPassword, phoneHash, verifyPassword } from '../../lib/crypto';
import { toDb } from '../../lib/enums';
import { queueFileDeletions, tryProcessFileDeletions } from '../../lib/file-deletions';
import { withDeadlockRetry } from '../../lib/transactions';
import { HttpError } from '../../middleware/errors';
import type { AccountLimits } from '../../middleware/limits';
import {
  clearSessionCookie,
  currentUserId,
  requireAuth,
  requireConsent,
} from '../../middleware/session';
import { parseBody } from '../../middleware/validate';
import { sendSecurityNotice } from '../auth/emails';
import { AVATAR_MAX_BYTES, processAvatar } from './avatar';
import { exportUserData } from './export';
import { loadMe } from './me.mapper';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: AVATAR_MAX_BYTES, files: 1, fields: 0 },
});

export function meRouter(ctx: AppContext, limits: AccountLimits): Router {
  const router = Router();
  const { prisma } = ctx;
  router.use(requireAuth);

  async function requirePassword(userId: string, password: string, field = 'password') {
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { passwordHash: true },
    });
    if (!(await verifyPassword(user.passwordHash, password))) {
      throw new HttpError(403, 'wrong_password', { [field]: 'wrong_password' });
    }
  }

  router.get('/', async (req, res) => {
    res.json(await loadMe(prisma, currentUserId(req)));
  });

  /** Agreeing to the (changed) privacy policy, for accounts from before it. */
  router.post('/consent', async (req, res) => {
    const userId = currentUserId(req);
    parseBody(consentSchema, req);
    await prisma.user.update({
      where: { id: userId },
      data: { consentVersion: PRIVACY_VERSION, consentAt: new Date() },
    });
    res.json(await loadMe(prisma, userId));
  });

  /** Everything stored about the user, as a file. */
  router.get('/export', limits.exportData, async (req, res) => {
    const data = await exportUserData(prisma, currentUserId(req));
    res.setHeader('Content-Disposition', 'attachment; filename="grindlog-data.json"');
    res.json(data);
  });

  // Until the user agrees, only the routes above and deleting the account work.
  router.use((req, res, next) =>
    req.method === 'DELETE' && req.path === '/' ? next() : requireConsent(req, res, next),
  );

  router.patch('/profile', async (req, res) => {
    const userId = currentUserId(req);
    const { sportIds, gymIds, trainingLevel, username, ...rest } = parseBody(
      updateProfileSchema,
      req,
    );

    if (username) {
      const owner = await prisma.userProfile.findUnique({
        where: { username },
        select: { userId: true },
      });
      if (owner && owner.userId !== userId)
        throw new HttpError(409, 'conflict', { username: 'taken' });
    }
    const uniqueGymIds = gymIds && [...new Set(gymIds)];
    if (
      uniqueGymIds?.length &&
      (await prisma.gym.count({ where: { id: { in: uniqueGymIds } } })) !== uniqueGymIds.length
    ) {
      throw new HttpError(400, 'validation_error', { gymIds: 'not_found' });
    }
    if (sportIds) {
      // Only built-in sports and the user's own custom sports may be linked.
      const allowed = await prisma.sport.count({
        where: { id: { in: sportIds }, OR: [{ ownerId: null }, { ownerId: userId }] },
      });
      if (allowed !== new Set(sportIds).size) {
        throw new HttpError(400, 'validation_error', { sportIds: 'not_found' });
      }
    }

    const data: Prisma.UserProfileUpdateInput = {
      ...rest,
      ...(username && { username }),
      ...(trainingLevel && { trainingLevel: toDb(trainingLevel) }),
    };

    await withDeadlockRetry(() =>
      prisma.$transaction(async (tx) => {
        await tx.userProfile.update({ where: { userId }, data });
        if (sportIds) {
          await tx.userSport.deleteMany({ where: { userId } });
          await tx.userSport.createMany({
            data: [...new Set(sportIds)].map((sportId) => ({ userId, sportId })),
          });
        }
        if (uniqueGymIds) {
          await tx.userGym.deleteMany({ where: { userId } });
          await tx.userGym.createMany({
            data: uniqueGymIds.map((gymId, position) => ({ userId, gymId, position })),
          });
        }
      }),
    );
    res.json(await loadMe(prisma, userId));
  });

  router.patch('/preferences', async (req, res) => {
    const userId = currentUserId(req);
    const { language, theme, textSize, notifications: n } = parseBody(updatePreferencesSchema, req);
    await prisma.userPreferences.update({
      where: { userId },
      data: {
        ...(language && { language: toDb(language) }),
        ...(theme && { theme: toDb(theme) }),
        ...(textSize && { textSize: toDb(textSize) }),
        notifyFriendRequests: n?.friendRequests,
        notifyFriendAccepted: n?.friendAccepted,
        notifyFriendMilestones: n?.friendMilestones,
        notifyReactions: n?.reactions,
        notifyWeeklyReport: n?.weeklyReport,
        notifyStreaks: n?.streaks,
        notifyGoals: n?.goals,
      },
    });
    res.json(await loadMe(prisma, userId));
  });

  router.patch('/privacy', async (req, res) => {
    const userId = currentUserId(req);
    const p = parseBody(updatePrivacySchema, req);
    const visibility = (v: string | undefined) => (v ? toDb<'PRIVATE' | 'FRIENDS'>(v) : undefined);
    await prisma.privacySettings.update({
      where: { userId },
      data: {
        discoverable: p.discoverable,
        findableByPhone: p.findableByPhone,
        profileVisibility: visibility(p.profile),
        activityVisibility: visibility(p.activity),
        streaksVisibility: visibility(p.streaks),
        achievementsVisibility: visibility(p.achievements),
        dashboardVisibility: visibility(p.dashboard),
        weightVisibility: visibility(p.weight),
      },
    });
    res.json(await loadMe(prisma, userId));
  });

  router.put('/email', limits.confirmPassword, async (req, res) => {
    const userId = currentUserId(req);
    const { email, password } = parseBody(changeEmailSchema, req);
    await requirePassword(userId, password);
    const owner = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (owner && owner.id !== userId) throw new HttpError(409, 'conflict', { email: 'taken' });
    const before = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { email: true },
    });
    try {
      await withDeadlockRetry(() =>
        prisma.$transaction([
          prisma.user.update({ where: { id: userId }, data: { email, emailVerifiedAt: null } }),
          // Links already sent to the old address stop working.
          prisma.passwordResetToken.deleteMany({ where: { userId, usedAt: null } }),
        ]),
      );
    } catch (err) {
      // Someone else took the address at the same moment.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')
        throw new HttpError(409, 'conflict', { email: 'taken' });
      throw err;
    }
    res.json(await loadMe(prisma, userId));
    // To the old address: the owner hears about it even if a thief made the change.
    if (before.email !== email) await sendSecurityNotice(ctx, userId, 'emailChanged', before.email);
  });

  /** Sets, changes or (with null) removes the phone number. */
  router.put('/phone', async (req, res) => {
    const userId = currentUserId(req);
    const { phone } = parseBody(updatePhoneSchema, req);
    if (phone) {
      const owner = await prisma.user.findUnique({ where: { phone }, select: { id: true } });
      if (owner && owner.id !== userId) throw new HttpError(409, 'conflict', { phone: 'taken' });
    }
    try {
      await prisma.user.update({
        where: { id: userId },
        data: { phone, phoneHash: phone ? phoneHash(phone) : null },
      });
    } catch (err) {
      // Someone else saved the same number at the same moment.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')
        throw new HttpError(409, 'conflict', { phone: 'taken' });
      throw err;
    }
    res.json(await loadMe(prisma, userId));
  });

  router.put('/password', limits.confirmPassword, async (req, res) => {
    const userId = currentUserId(req);
    const { currentPassword, newPassword } = parseBody(changePasswordSchema, req);
    await requirePassword(userId, currentPassword, 'currentPassword');
    const passwordHash = await hashPassword(newPassword);
    await withDeadlockRetry(() =>
      prisma.$transaction([
        prisma.user.update({
          where: { id: userId },
          data: { passwordHash },
        }),
        prisma.passwordResetToken.deleteMany({ where: { userId, usedAt: null } }),
        // Other devices are logged out; this one stays logged in.
        prisma.authSession.deleteMany({ where: { userId, id: { not: req.auth!.sessionId } } }),
      ]),
    );
    res.status(204).end();
    await sendSecurityNotice(ctx, userId, 'passwordChanged');
  });

  router.post('/avatar', upload.single('avatar'), async (req, res) => {
    const userId = currentUserId(req);
    if (!req.file) throw new HttpError(400, 'validation_error', { avatar: 'required' });
    const image = await processAvatar(req.file.buffer);

    const key = `avatars/${userId}/${randomUUID()}.webp`;
    await ctx.storage.put(key, image, 'image/webp');

    const old = await prisma.userProfile.findUniqueOrThrow({
      where: { userId },
      select: { avatarKey: true },
    });
    await withDeadlockRetry(() =>
      prisma.$transaction(async (tx) => {
        await tx.userProfile.update({ where: { userId }, data: { avatarKey: key } });
        if (old.avatarKey) await queueFileDeletions(tx, [old.avatarKey]);
      }),
    );
    if (old.avatarKey) await tryProcessFileDeletions(ctx, [old.avatarKey]);
    res.json(await loadMe(prisma, userId));
  });

  router.delete('/avatar', async (req, res) => {
    const userId = currentUserId(req);
    const { avatarKey } = await prisma.userProfile.findUniqueOrThrow({
      where: { userId },
      select: { avatarKey: true },
    });
    if (avatarKey) {
      await withDeadlockRetry(() =>
        prisma.$transaction(async (tx) => {
          await tx.userProfile.update({ where: { userId }, data: { avatarKey: null } });
          await queueFileDeletions(tx, [avatarKey]);
        }),
      );
      await tryProcessFileDeletions(ctx, [avatarKey]);
    }
    res.json(await loadMe(prisma, userId));
  });

  /** Deletes the account, all its data (database cascade) and all its files. */
  router.delete('/', limits.confirmPassword, async (req, res) => {
    const userId = currentUserId(req);
    const { password } = parseBody(deleteAccountSchema, req);
    await requirePassword(userId, password);

    const keys = await withDeadlockRetry(() =>
      prisma.$transaction(async (tx) => {
        const [profile, evidence] = await Promise.all([
          tx.userProfile.findUnique({ where: { userId }, select: { avatarKey: true } }),
          tx.weightEvidence.findMany({
            where: { measurement: { userId } },
            select: { storageKey: true },
          }),
        ]);
        const keys = [profile?.avatarKey, ...evidence.map((e) => e.storageKey)].filter(
          (k): k is string => Boolean(k),
        );
        await queueFileDeletions(tx, keys);
        // Sessions first: a custom sport can't be removed while sessions still use it
        // (Restrict), and MySQL doesn't order the two cascades from User for us.
        await tx.trainingSession.deleteMany({ where: { userId } });
        // Notifications others received about this user (requests, reactions, milestones).
        await tx.notification.deleteMany({ where: { actorId: userId } });
        await tx.user.delete({ where: { id: userId } });
        return keys;
      }),
    );
    await tryProcessFileDeletions(ctx, keys);

    clearSessionCookie(ctx, res);
    res.status(204).end();
  });

  return router;
}
