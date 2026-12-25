import {
  daysInRange,
  competitionInputSchema,
  fromMinutes,
  fromUtcDate,
  localNow,
  missedInputSchema,
  scheduleInputSchema,
  statsQuerySchema,
  techniquesInputSchema,
  newTechniqueInputSchema,
  techniqueEntryInputSchema,
  MAX_TECHNIQUES,
  todayIn,
  toMinutes,
  toUtcDate,
  weightCutInputSchema,
  type Competition,
  type MissedReason,
  type Plan,
  type ScheduleSlot,
  type Today,
  type Weekday,
  type WeightCut,
} from '@pace/shared';
import { Router, type Request } from 'express';
import { z } from 'zod';
import type { AppContext } from '../../context';
import type { Prisma, PrismaClient } from '../../generated/prisma/client';
import { toApi, toDb } from '../../lib/enums';
import { withDeadlockRetry } from '../../lib/transactions';
import { HttpError } from '../../middleware/errors';
import { currentUserId, requireAuth } from '../../middleware/session';
import { parseBody, parseQuery } from '../../middleware/validate';
import { loadTimezone } from '../stats/load';
import { sportSelect } from '../training/training.mapper';
import { answerKey, plannedTrainings, recentRange, type SlotFact } from './today';

const kg = (v: { toString(): string }) => Number(v.toString());

const competitionSelect = {
  id: true,
  name: true,
  date: true,
  kind: true,
  weightClassKg: true,
  sport: { select: sportSelect },
} satisfies Prisma.CompetitionSelect;

const toCompetition = (
  c: Prisma.CompetitionGetPayload<{ select: typeof competitionSelect }>,
): Competition => ({
  id: c.id,
  name: c.name,
  date: fromUtcDate(c.date),
  sport: c.sport,
  kind: c.kind,
  weightClassKg: c.weightClassKg === null ? null : kg(c.weightClassKg),
});

function paramId(req: Request) {
  const parsed = z.uuid().safeParse(req.params.id);
  if (!parsed.success) throw new HttpError(404, 'not_found');
  return parsed.data;
}

type Db = Pick<
  PrismaClient,
  'scheduleSlot' | 'technique' | 'competition' | 'weightCut' | 'weightMeasurement'
>;

async function loadSchedule(prisma: Db, userId: string): Promise<ScheduleSlot[]> {
  const rows = await prisma.scheduleSlot.findMany({
    where: { userId },
    select: {
      id: true,
      weekday: true,
      startMinute: true,
      endMinute: true,
      sport: { select: sportSelect },
    },
    orderBy: [{ weekday: 'asc' }, { startMinute: 'asc' }],
  });
  return rows.map((r) => ({
    id: r.id,
    weekday: r.weekday as Weekday,
    start: fromMinutes(r.startMinute),
    end: fromMinutes(r.endMinute),
    sport: r.sport,
  }));
}

/** The active weight cut with the latest logged weight. */
export async function loadWeightCut(prisma: Db, userId: string): Promise<WeightCut | null> {
  const [cut, latest] = await Promise.all([
    prisma.weightCut.findFirst({
      where: { userId, endedAt: null },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.weightMeasurement.findFirst({
      where: { userId },
      orderBy: [{ measuredAt: 'desc' }, { createdAt: 'desc' }],
      select: { weightKg: true, measuredAt: true },
    }),
  ]);
  if (!cut) return null;
  const startedOn = fromUtcDate(cut.startedOn);
  const current = latest && fromUtcDate(latest.measuredAt) >= startedOn ? latest : null;
  return {
    id: cut.id,
    startKg: kg(cut.startKg),
    targetKg: kg(cut.targetKg),
    startedOn,
    deadline: fromUtcDate(cut.deadline),
    competitionId: cut.competitionId,
    currentKg: current ? kg(current.weightKg) : null,
    currentOn: current ? fromUtcDate(current.measuredAt) : null,
  };
}

async function upcomingCompetitions(prisma: Db, userId: string, today: string) {
  const rows = await prisma.competition.findMany({
    where: { userId, date: { gte: toUtcDate(today) } },
    select: competitionSelect,
    orderBy: { date: 'asc' },
    take: 20,
  });
  return rows.map(toCompetition);
}

/**
 * The user's training plan: weekly schedule, to-do lists per sport, competitions and weight
 * cut, plus "today": which planned trainings to ask about.
 */
export function planRouter(ctx: AppContext): Router {
  const router = Router();
  const { prisma } = ctx;
  router.use(requireAuth);

  async function loadPlan(userId: string): Promise<Plan> {
    const timezone = await loadTimezone(prisma, userId);
    const [profile, schedule, techniques, totals, extra, competitions, weightCut] =
      await Promise.all([
        prisma.userProfile.findUniqueOrThrow({ where: { userId }, select: { onboardedAt: true } }),
        loadSchedule(prisma, userId),
        prisma.technique.findMany({
          where: { userId, archivedAt: null },
          select: { id: true, sportId: true, name: true, target: true },
          orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
        }),
        prisma.sessionTechnique.groupBy({
          by: ['techniqueId'],
          where: { technique: { userId, archivedAt: null } },
          _sum: { reps: true },
        }),
        prisma.techniqueEntry.groupBy({
          by: ['techniqueId'],
          where: { technique: { userId, archivedAt: null } },
          _sum: { reps: true },
        }),
        upcomingCompetitions(prisma, userId, todayIn(timezone)),
        loadWeightCut(prisma, userId),
      ]);
    return {
      onboarded: profile.onboardedAt !== null,
      schedule,
      techniques: techniques.map((x) => ({
        ...x,
        total: Math.max(
          0,
          (totals.find((n) => n.techniqueId === x.id)?._sum.reps ?? 0) +
            (extra.find((n) => n.techniqueId === x.id)?._sum.reps ?? 0),
        ),
      })),
      competitions,
      weightCut,
    };
  }

  /** Only built-in sports and the user's own sports can be planned. */
  async function checkSports(userId: string, sportIds: (string | null)[], field: string) {
    const ids = [...new Set(sportIds.filter((id): id is string => Boolean(id)))];
    if (!ids.length) return;
    const allowed = await prisma.sport.count({
      where: { id: { in: ids }, OR: [{ ownerId: null }, { ownerId: userId }] },
    });
    if (allowed !== ids.length)
      throw new HttpError(400, 'validation_error', { [field]: 'not_found' });
  }

  router.get('/plan', async (req, res) => {
    res.json(await loadPlan(currentUserId(req)));
  });

  router.post('/plan/onboarded', async (req, res) => {
    const userId = currentUserId(req);
    await prisma.userProfile.updateMany({
      where: { userId, onboardedAt: null },
      data: { onboardedAt: new Date() },
    });
    res.json(await loadPlan(userId));
  });

  router.put('/plan/schedule', async (req, res) => {
    const userId = currentUserId(req);
    const { slots } = parseBody(scheduleInputSchema, req);
    await checkSports(
      userId,
      slots.map((s) => s.sportId),
      'slots',
    );

    // Two trainings on one day can't overlap.
    for (const day of new Set(slots.map((s) => s.weekday))) {
      const sorted = slots
        .map((s, index) => ({ ...s, index }))
        .filter((s) => s.weekday === day)
        .sort((a, b) => toMinutes(a.start) - toMinutes(b.start));
      for (let i = 1; i < sorted.length; i++) {
        if (toMinutes(sorted[i]!.start) < toMinutes(sorted[i - 1]!.end)) {
          throw new HttpError(400, 'validation_error', {
            [`slots.${sorted[i]!.index}.start`]: 'overlaps',
          });
        }
      }
    }

    const existing = new Set(
      (await prisma.scheduleSlot.findMany({ where: { userId }, select: { id: true } })).map(
        (s) => s.id,
      ),
    );
    const keep = slots.filter((s) => s.id && existing.has(s.id));
    await withDeadlockRetry(() =>
      prisma.$transaction(async (tx) => {
        // Removed slots: earlier check-ins keep their data, only the link goes (SetNull).
        await tx.scheduleSlot.deleteMany({
          where: { userId, id: { notIn: keep.map((s) => s.id!) } },
        });
        for (const s of keep) {
          await tx.scheduleSlot.update({
            where: { id: s.id! },
            data: {
              weekday: s.weekday,
              startMinute: toMinutes(s.start),
              endMinute: toMinutes(s.end),
              sportId: s.sportId,
            },
          });
        }
        await tx.scheduleSlot.createMany({
          data: slots
            .filter((s) => !s.id || !existing.has(s.id))
            .map((s) => ({
              userId,
              weekday: s.weekday,
              startMinute: toMinutes(s.start),
              endMinute: toMinutes(s.end),
              sportId: s.sportId,
            })),
        });
      }),
    );
    res.json(await loadPlan(userId));
  });

  router.put('/plan/techniques', async (req, res) => {
    const userId = currentUserId(req);
    const { items } = parseBody(techniquesInputSchema, req);
    await checkSports(
      userId,
      items.map((t) => t.sportId),
      'items',
    );
    const existing = new Set(
      (
        await prisma.technique.findMany({
          where: { userId, archivedAt: null },
          select: { id: true },
        })
      ).map((t) => t.id),
    );
    const keep = items.filter((t) => t.id && existing.has(t.id));
    await withDeadlockRetry(() =>
      prisma.$transaction(async (tx) => {
        // Archived, not deleted: trainings that logged them still show what was done.
        await tx.technique.updateMany({
          where: { userId, archivedAt: null, id: { notIn: keep.map((t) => t.id!) } },
          data: { archivedAt: new Date() },
        });
        for (const [position, t] of items.entries()) {
          const data = { sportId: t.sportId, name: t.name, target: t.target, position };
          if (t.id && existing.has(t.id)) await tx.technique.update({ where: { id: t.id }, data });
          else await tx.technique.create({ data: { ...data, userId } });
        }
      }),
    );
    res.json(await loadPlan(userId));
  });

  /** Adds one technique at the end of its list; the same name for that sport is reused. */
  router.post('/plan/techniques', async (req, res) => {
    const userId = currentUserId(req);
    const { sportId, name } = parseBody(newTechniqueInputSchema, req);
    await checkSports(userId, [sportId], 'sportId');
    const active = await prisma.technique.findMany({
      where: { userId, archivedAt: null },
      select: { sportId: true, name: true, position: true },
    });
    const same = active.some(
      (t) => t.sportId === sportId && t.name.toLowerCase() === name.toLowerCase(),
    );
    if (!same) {
      if (active.length >= MAX_TECHNIQUES)
        throw new HttpError(400, 'validation_error', { name: 'too_many' });
      const position = Math.max(-1, ...active.map((t) => t.position)) + 1;
      await prisma.technique.create({ data: { userId, sportId, name, position, target: null } });
    }
    res.json(await loadPlan(userId));
  });

  /** Reps counted from the overview: forgotten in a check-in, or a correction. */
  router.post('/plan/techniques/:id/entries', async (req, res) => {
    const userId = currentUserId(req);
    const id = paramId(req);
    const input = parseBody(techniqueEntryInputSchema, req);
    if (input.date > todayIn(await loadTimezone(prisma, userId))) {
      throw new HttpError(400, 'validation_error', { date: 'in_future' });
    }
    const technique = await prisma.technique.findFirst({
      where: { id, userId, archivedAt: null },
      select: { id: true },
    });
    if (!technique) throw new HttpError(404, 'not_found');
    if (input.reps < 0) {
      const [logged, extra] = await Promise.all([
        prisma.sessionTechnique.aggregate({ where: { techniqueId: id }, _sum: { reps: true } }),
        prisma.techniqueEntry.aggregate({ where: { techniqueId: id }, _sum: { reps: true } }),
      ]);
      const total = (logged._sum.reps ?? 0) + (extra._sum.reps ?? 0);
      if (total + input.reps < 0) {
        throw new HttpError(400, 'validation_error', { reps: 'below_zero' });
      }
    }
    await prisma.techniqueEntry.create({
      data: { techniqueId: id, date: toUtcDate(input.date), reps: input.reps },
    });
    res.json(await loadPlan(userId));
  });

  router.post('/plan/competitions', async (req, res) => {
    const userId = currentUserId(req);
    const input = parseBody(competitionInputSchema, req);
    await checkSports(userId, [input.sportId], 'sportId');
    await prisma.competition.create({
      data: { ...input, date: toUtcDate(input.date), userId },
    });
    res.status(201).json(await loadPlan(userId));
  });

  router.put('/plan/competitions/:id', async (req, res) => {
    const userId = currentUserId(req);
    const id = paramId(req);
    const input = parseBody(competitionInputSchema, req);
    await checkSports(userId, [input.sportId], 'sportId');
    const { count } = await prisma.competition.updateMany({
      where: { id, userId },
      data: { ...input, date: toUtcDate(input.date) },
    });
    if (!count) throw new HttpError(404, 'not_found');
    res.json(await loadPlan(userId));
  });

  router.delete('/plan/competitions/:id', async (req, res) => {
    const userId = currentUserId(req);
    const { count } = await prisma.competition.deleteMany({ where: { id: paramId(req), userId } });
    if (!count) throw new HttpError(404, 'not_found');
    res.json(await loadPlan(userId));
  });

  router.put('/plan/weight-cut', async (req, res) => {
    const userId = currentUserId(req);
    const input = parseBody(weightCutInputSchema, req);
    const today = todayIn(await loadTimezone(prisma, userId));
    if (input.deadline <= today) {
      throw new HttpError(400, 'validation_error', { deadline: 'in_past' });
    }
    if (
      input.competitionId &&
      !(await prisma.competition.count({ where: { id: input.competitionId, userId } }))
    ) {
      throw new HttpError(400, 'validation_error', { competitionId: 'not_found' });
    }
    const active = await prisma.weightCut.findFirst({
      where: { userId, endedAt: null },
      select: { id: true },
    });
    const data = { ...input, deadline: toUtcDate(input.deadline) };
    if (active) await prisma.weightCut.update({ where: { id: active.id }, data });
    else await prisma.weightCut.create({ data: { ...data, userId, startedOn: toUtcDate(today) } });
    res.json(await loadPlan(userId));
  });

  router.delete('/plan/weight-cut', async (req, res) => {
    const userId = currentUserId(req);
    await prisma.weightCut.updateMany({
      where: { userId, endedAt: null },
      data: { endedAt: new Date() },
    });
    res.json(await loadPlan(userId));
  });

  /** Planned trainings in a date range with their answers (done, missed or still open). */
  async function loadPlanned(
    userId: string,
    timezone: string,
    range: { from: string; to: string },
  ) {
    const now = localNow(timezone);
    const dates = { gte: toUtcDate(range.from), lte: toUtcDate(range.to) };
    const [slots, sessions, missed] = await Promise.all([
      prisma.scheduleSlot.findMany({
        where: { userId },
        select: {
          id: true,
          weekday: true,
          startMinute: true,
          endMinute: true,
          createdAt: true,
          sport: { select: sportSelect },
        },
      }),
      prisma.trainingSession.findMany({
        where: { userId, slotId: { not: null }, date: dates },
        select: { id: true, slotId: true, date: true },
      }),
      prisma.missedTraining.findMany({
        where: { userId, slotId: { not: null }, date: dates },
        select: { slotId: true, date: true, reason: true },
      }),
    ]);
    const facts: SlotFact[] = slots.map((s) => {
      const created = localNow(timezone, s.createdAt);
      return { ...s, createdOn: created.date, createdMinute: created.hour * 60 + created.minute };
    });
    const planned = plannedTrainings(
      facts,
      {
        sessions: new Map(sessions.map((s) => [answerKey(s.slotId!, fromUtcDate(s.date)), s.id])),
        missed: new Map(
          missed.map((m) => [
            answerKey(m.slotId!, fromUtcDate(m.date)),
            toApi<MissedReason>(m.reason),
          ]),
        ),
      },
      range,
      now.date,
      now.hour * 60 + now.minute,
    );
    return { planned, now, slots };
  }

  router.get('/plan/today', async (req, res) => {
    const userId = currentUserId(req);
    const timezone = await loadTimezone(prisma, userId);
    const today = todayIn(timezone);
    const [{ planned, now, slots }, competitions, weightCut] = await Promise.all([
      loadPlanned(userId, timezone, recentRange(today)),
      upcomingCompetitions(prisma, userId, today),
      loadWeightCut(prisma, userId),
    ]);
    const result: Today = {
      date: now.date,
      hasSchedule: slots.length > 0,
      restDay: slots.length > 0 && !slots.some((s) => s.weekday === now.weekday),
      today: planned.filter((p) => p.date === now.date),
      due: planned.filter((p) => p.status === 'due'),
      nextCompetition: competitions[0] ?? null,
      weightCut,
    };
    res.json(result);
  });

  // The calendar: planned trainings of the visible weeks.
  router.get('/plan/calendar', async (req, res) => {
    const userId = currentUserId(req);
    const range = parseQuery(statsQuerySchema, req);
    if (daysInRange(range.from, range.to) > 62) {
      throw new HttpError(400, 'validation_error', { to: 'too_big' });
    }
    const { planned } = await loadPlanned(userId, await loadTimezone(prisma, userId), range);
    res.json(planned);
  });

  router.post('/plan/missed', async (req, res) => {
    const userId = currentUserId(req);
    const input = parseBody(missedInputSchema, req);
    const timezone = await loadTimezone(prisma, userId);
    if (input.date > todayIn(timezone)) {
      throw new HttpError(400, 'validation_error', { date: 'in_future' });
    }
    const slot = await prisma.scheduleSlot.findFirst({
      where: { id: input.slotId, userId },
      select: { sportId: true },
    });
    if (!slot) throw new HttpError(400, 'validation_error', { slotId: 'not_found' });
    const date = toUtcDate(input.date);
    const data = {
      reason: toDb<'SICK'>(input.reason),
      note: input.note,
      sportId: slot.sportId,
      body: input.body,
      bodyReason: input.body === null ? null : input.bodyReason,
    };
    await prisma.missedTraining.upsert({
      where: { userId_date_slotId: { userId, date, slotId: input.slotId } },
      update: data,
      create: { ...data, userId, date, slotId: input.slotId },
    });
    // The body is asked after the day's last training. When that one was missed, the answer also
    // goes on the day's last session without one, so the dashboard and reports count it.
    if (input.body !== null) {
      const last = await prisma.trainingSession.findFirst({
        where: { userId, date },
        orderBy: { createdAt: 'desc' },
        select: { id: true, body: true },
      });
      if (last && last.body === null) {
        await prisma.trainingSession.update({
          where: { id: last.id },
          data: { body: input.body, bodyReason: data.bodyReason },
        });
      }
    }
    res.status(204).end();
  });

  return router;
}
