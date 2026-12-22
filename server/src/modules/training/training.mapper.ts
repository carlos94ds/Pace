import { fromUtcDate, type TrainingSession } from '@pace/shared';
import type { Prisma } from '../../generated/prisma/client';
import { toApi } from '../../lib/enums';

export const sportSelect = { id: true, slug: true, name: true, color: true } as const;
export const gymSelect = { id: true, name: true, city: true } as const;

export const sessionSelect = {
  id: true,
  date: true,
  durationMinutes: true,
  punctuality: true,
  motivation: true,
  rating: true,
  intensity: true,
  energy: true,
  injured: true,
  injuryNote: true,
  injuryCause: true,
  ratingReason: true,
  energyReason: true,
  lateReason: true,
  body: true,
  bodyReason: true,
  sleep: true,
  sleepReason: true,
  sleepMinutes: true,
  injuryContinued: true,
  reflection: true,
  shareDetails: true,
  slotId: true,
  createdAt: true,
  updatedAt: true,
  sport: { select: sportSelect },
  gym: { select: gymSelect },
  techniques: {
    select: {
      reps: true,
      technique: { select: { id: true, sportId: true, name: true, target: true, position: true } },
    },
  },
} satisfies Prisma.TrainingSessionSelect;

type Row = Prisma.TrainingSessionGetPayload<{ select: typeof sessionSelect }>;

/** The owner's full view of a session. Friends get a separate, smaller mapper (phase 5). */
export function toOwnerSession({ sleepMinutes, ...row }: Row): TrainingSession {
  return {
    ...row,
    sleepHours: sleepMinutes === null ? null : sleepMinutes / 60,
    techniques: row.techniques
      .sort((a, b) => a.technique.position - b.technique.position)
      .map(({ reps, technique }) => ({
        techniqueId: technique.id,
        sportId: technique.sportId,
        name: technique.name,
        target: technique.target,
        reps,
      })),
    date: fromUtcDate(row.date),
    punctuality: toApi(row.punctuality),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
