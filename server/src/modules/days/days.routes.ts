import {
  addDays,
  dayLogInputSchema,
  fromUtcDate,
  isoDateSchema,
  todayIn,
  toUtcDate,
} from '@pace/shared';
import { Router } from 'express';
import type { AppContext } from '../../context';
import { HttpError } from '../../middleware/errors';
import { currentUserId, requireAuth } from '../../middleware/session';
import { parseBody } from '../../middleware/validate';
import { loadTimezone } from '../stats/load';
import { buildReadiness } from './readiness';
import { dayLogSelect, saveDayLog, toDayLog } from './days.service';

/** The trainings of the last five weeks: enough for this week against the usual month. */
const LOAD_DAYS = 35;

function dateParam(value: unknown) {
  const parsed = isoDateSchema.safeParse(value);
  if (!parsed.success) throw new HttpError(400, 'validation_error', { date: 'invalid_date' });
  return parsed.data;
}

export function daysRouter(ctx: AppContext): Router {
  const router = Router();
  const { prisma } = ctx;
  router.use(requireAuth);

  /** How the night went on a day; null when not told yet. */
  router.get('/days/:date', async (req, res) => {
    const userId = currentUserId(req);
    const date = dateParam(req.params.date);
    const row = await prisma.dayLog.findUnique({
      where: { userId_date: { userId, date: toUtcDate(date) } },
      select: dayLogSelect,
    });
    res.json(row ? toDayLog(row) : null);
  });

  router.put('/days/:date', async (req, res) => {
    const userId = currentUserId(req);
    const date = dateParam(req.params.date);
    const input = parseBody(dayLogInputSchema, req);
    if (date > todayIn(await loadTimezone(prisma, userId))) {
      throw new HttpError(400, 'validation_error', { date: 'in_future' });
    }
    await saveDayLog(prisma, userId, date, input);
    // Trainings of that day that were logged before keep the same night.
    await prisma.trainingSession.updateMany({
      where: { userId, date: toUtcDate(date), sleep: null },
      data: {
        sleep: input.sleep,
        sleepReason: input.sleepReason,
        sleepMinutes: input.sleepHours === null ? null : Math.round(input.sleepHours * 60),
      },
    });
    const row = await prisma.dayLog.findUniqueOrThrow({
      where: { userId_date: { userId, date: toUtcDate(date) } },
      select: dayLogSelect,
    });
    res.json(toDayLog(row));
  });

  /** The recovery card: score per day, training load and tapering before a competition. */
  router.get('/stats/readiness', async (req, res) => {
    const userId = currentUserId(req);
    const today = todayIn(await loadTimezone(prisma, userId));
    const from = toUtcDate(addDays(today, -LOAD_DAYS));
    const [sessions, missed, days, competition] = await Promise.all([
      prisma.trainingSession.findMany({
        where: { userId, date: { gte: from, lte: toUtcDate(today) } },
        select: {
          date: true,
          durationMinutes: true,
          energy: true,
          body: true,
          sleep: true,
          sleepMinutes: true,
        },
        orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
      }),
      prisma.missedTraining.findMany({
        where: { userId, date: { gte: from }, body: { not: null } },
        select: { date: true, body: true },
      }),
      prisma.dayLog.findMany({ where: { userId, date: { gte: from } }, select: dayLogSelect }),
      prisma.competition.findFirst({
        where: { userId, date: { gte: toUtcDate(today) } },
        select: { id: true, name: true, date: true },
        orderBy: { date: 'asc' },
      }),
    ]);
    res.json(
      buildReadiness({
        today,
        sessions: sessions.map((s) => ({ ...s, date: fromUtcDate(s.date) })),
        missed: missed.map((m) => ({ ...m, date: fromUtcDate(m.date) })),
        days: days.map(toDayLog),
        competition: competition && { ...competition, date: fromUtcDate(competition.date) },
      }),
    );
  });

  return router;
}
