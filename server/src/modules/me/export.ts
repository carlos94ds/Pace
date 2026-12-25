import type { PrismaClient } from '../../generated/prisma/client';

const person = { select: { profile: { select: { username: true, firstName: true } } } } as const;

/**
 * Everything stored about a user, for the "download my data" button (GDPR art. 15 and 20).
 * Left out: hashes of passwords, tokens and phone numbers, which mean nothing to the user but
 * would help a thief. Of other people only the username and first name the user already sees.
 */
export async function exportUserData(prisma: PrismaClient, userId: string) {
  const own = { where: { userId }, omit: { userId: true } } as const;
  const [
    account,
    logins,
    friendships,
    reactionsGiven,
    reactionsReceived,
    savedContacts,
    customSports,
    gymsAdded,
    trainings,
    missedTrainings,
    days,
    schedule,
    techniques,
    competitions,
    weightCuts,
    goals,
    weeklyReports,
    periodReports,
    weights,
    achievements,
    notifications,
  ] = await Promise.all([
    prisma.user.findUniqueOrThrow({
      where: { id: userId },
      omit: { passwordHash: true, phoneHash: true },
      include: {
        profile: { omit: { userId: true, avatarKey: true } },
        privacy: { omit: { userId: true } },
        preferences: { omit: { userId: true } },
        sports: { select: { sport: { select: { name: true } } } },
        gyms: { select: { gym: { select: { name: true, city: true } } } },
      },
    }),
    prisma.authSession.findMany({
      where: { userId },
      select: { userAgent: true, createdAt: true, lastUsedAt: true, expiresAt: true },
    }),
    prisma.friendship.findMany({
      where: { OR: [{ requesterId: userId }, { addresseeId: userId }] },
      select: {
        requesterId: true,
        status: true,
        createdAt: true,
        requester: person,
        addressee: person,
      },
    }),
    prisma.reaction.findMany({
      where: { fromUserId: userId },
      select: { type: true, targetType: true, createdAt: true, toUser: person },
    }),
    prisma.reaction.findMany({
      where: { toUserId: userId },
      select: { type: true, targetType: true, createdAt: true, fromUser: person },
    }),
    prisma.phoneContact.count({ where: { userId } }),
    prisma.sport.findMany({ where: { ownerId: userId }, select: { name: true, color: true } }),
    prisma.gym.findMany({ where: { createdById: userId }, select: { name: true, city: true } }),
    prisma.trainingSession.findMany({
      ...own,
      include: {
        sport: { select: { name: true } },
        gym: { select: { name: true, city: true } },
        techniques: { select: { reps: true, technique: { select: { name: true } } } },
      },
      orderBy: { date: 'asc' },
    }),
    prisma.missedTraining.findMany({ ...own, include: { sport: { select: { name: true } } } }),
    prisma.dayLog.findMany(own),
    prisma.scheduleSlot.findMany({ ...own, include: { sport: { select: { name: true } } } }),
    prisma.technique.findMany({
      ...own,
      include: {
        sport: { select: { name: true } },
        entries: { select: { date: true, reps: true, createdAt: true } },
      },
    }),
    prisma.competition.findMany({ ...own, include: { sport: { select: { name: true } } } }),
    prisma.weightCut.findMany(own),
    prisma.weeklyGoal.findMany({ ...own, include: { sport: { select: { name: true } } } }),
    prisma.weeklyReport.findMany(own),
    prisma.periodReport.findMany(own),
    prisma.weightMeasurement.findMany({
      ...own,
      include: { evidence: { select: { mimeType: true, sizeBytes: true, uploadedAt: true } } },
    }),
    prisma.userAchievement.findMany({
      where: { userId },
      select: { periodKey: true, earnedAt: true, achievement: { select: { code: true } } },
    }),
    prisma.notification.findMany({ where: { userId }, omit: { userId: true, actorId: true } }),
  ]);

  return {
    format: 'grindlog-export-1',
    exportedAt: new Date().toISOString(),
    account,
    logins,
    savedContacts,
    friendships: friendships.map(({ requesterId, requester, addressee, ...f }) => {
      const sentByMe = requesterId === userId;
      return {
        ...f,
        // The app never tells a sender that they were declined; neither does the export.
        status: sentByMe && f.status === 'DECLINED' ? 'PENDING' : f.status,
        sentByMe,
        with: (sentByMe ? addressee : requester).profile,
      };
    }),
    reactionsGiven,
    reactionsReceived,
    customSports,
    gymsAdded,
    trainings,
    missedTrainings,
    days,
    schedule,
    techniques,
    competitions,
    weightCuts,
    goals,
    weeklyReports,
    periodReports,
    // Photos aren't in this file; each can be opened (and saved) at its address while logged in.
    weights: weights.map((w) => ({
      ...w,
      photo: w.evidence ? `/api/v1/weights/${w.id}/evidence` : null,
    })),
    achievements,
    notifications,
  };
}
