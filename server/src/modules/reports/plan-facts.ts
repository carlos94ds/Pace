/**
 * Training-plan data in reports: attendance of planned trainings, missed trainings with
 * their reasons, technique totals and what was going on (weight cut, competitions).
 * The rules are pure; `loadPlanFacts` reads what they need.
 */
import {
  addDays,
  fromUtcDate,
  MISSED_REASONS,
  toUtcDate,
  type Attendance,
  type IsoDate,
  type MissedItem,
  type MissedReason,
  type ReportContext,
  type ReportLine,
  type Sport,
  type TechniqueTotal,
} from '@pace/shared';
import type { PrismaClient } from '../../generated/prisma/client';
import { toApi } from '../../lib/enums';
import type { SessionFact } from '../stats/metrics';
import { sportSelect } from '../training/training.mapper';

/** A competition this many days after the period is mentioned as coming up. */
const COMPETITION_HORIZON_DAYS = 42;

export interface MissedFact {
  date: IsoDate;
  sport: Sport;
  reason: MissedReason;
  note: string | null;
}

export interface TechniqueLogFact {
  date: IsoDate;
  techniqueId: string;
  name: string;
  target: number | null;
  sport: Sport;
  reps: number;
  /** False for reps counted later from the overview: no training to count. Default true. */
  session?: boolean;
}

export interface WeightCutFact {
  startKg: number;
  targetKg: number;
  startedOn: IsoDate;
  deadline: IsoDate;
  /** Local date it was stopped; null while active. */
  endedOn: IsoDate | null;
}

export interface PlanFacts {
  missed: MissedFact[];
  techniques: TechniqueLogFact[];
  weightCuts: WeightCutFact[];
  weights: { date: IsoDate; kg: number }[];
  competitions: { name: string; date: IsoDate; sport: Sport | null; kind: string | null }[];
}

const kg = (v: { toString(): string }) => Number(v.toString());

type Db = Pick<
  PrismaClient,
  | 'missedTraining'
  | 'sessionTechnique'
  | 'techniqueEntry'
  | 'weightCut'
  | 'weightMeasurement'
  | 'competition'
>;

/** Everything from `from` to `to`, plus competitions up to the horizon after it. */
export async function loadPlanFacts(
  prisma: Db,
  userId: string,
  from: IsoDate,
  to: IsoDate,
  toLocalDate: (d: Date) => IsoDate,
): Promise<PlanFacts> {
  const range = { gte: toUtcDate(from), lte: toUtcDate(to) };
  const techniqueSelect = {
    select: { id: true, name: true, target: true, sport: { select: sportSelect } },
  } as const;
  const [missed, logs, entries, cuts, weights, competitions] = await Promise.all([
    prisma.missedTraining.findMany({
      where: { userId, date: range },
      select: { date: true, reason: true, note: true, sport: { select: sportSelect } },
      orderBy: { date: 'asc' },
    }),
    prisma.sessionTechnique.findMany({
      where: { session: { userId, date: range } },
      select: {
        reps: true,
        session: { select: { date: true } },
        technique: techniqueSelect,
      },
    }),
    prisma.techniqueEntry.findMany({
      where: { technique: { userId }, date: range },
      select: { reps: true, date: true, technique: techniqueSelect },
    }),
    prisma.weightCut.findMany({
      where: { userId, startedOn: { lte: toUtcDate(to) } },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.weightMeasurement.findMany({
      where: { userId, measuredAt: range },
      select: { weightKg: true, measuredAt: true },
      orderBy: [{ measuredAt: 'asc' }, { createdAt: 'asc' }],
    }),
    prisma.competition.findMany({
      where: {
        userId,
        date: { gte: toUtcDate(from), lte: toUtcDate(addDays(to, COMPETITION_HORIZON_DAYS)) },
      },
      select: { name: true, date: true, kind: true, sport: { select: sportSelect } },
      orderBy: { date: 'asc' },
    }),
  ]);
  return {
    missed: missed.map((m) => ({
      date: fromUtcDate(m.date),
      sport: m.sport,
      reason: toApi<MissedReason>(m.reason),
      note: m.note,
    })),
    techniques: [
      ...logs.map((l) => ({ ...l, date: l.session.date, session: true })),
      ...entries.map((e) => ({ ...e, session: false })),
    ].map((l) => ({
      date: fromUtcDate(l.date),
      techniqueId: l.technique.id,
      name: l.technique.name,
      target: l.technique.target,
      sport: l.technique.sport,
      reps: l.reps,
      session: l.session,
    })),
    weightCuts: cuts.map((c) => ({
      startKg: kg(c.startKg),
      targetKg: kg(c.targetKg),
      startedOn: fromUtcDate(c.startedOn),
      deadline: fromUtcDate(c.deadline),
      endedOn: c.endedAt ? toLocalDate(c.endedAt) : null,
    })),
    weights: weights.map((w) => ({ date: fromUtcDate(w.measuredAt), kg: kg(w.weightKg) })),
    competitions: competitions.map((c) => ({
      name: c.name,
      date: fromUtcDate(c.date),
      sport: c.sport,
      kind: c.kind,
    })),
  };
}

const within = (from: IsoDate, to: IsoDate) => (d: { date: IsoDate }) =>
  d.date >= from && d.date <= to;

export function attendance(sessions: SessionFact[], missed: MissedFact[]): Attendance {
  const done = sessions.filter((s) => s.slotId).length;
  const byReason = Object.fromEntries(MISSED_REASONS.map((r) => [r, 0])) as Record<
    MissedReason,
    number
  >;
  for (const m of missed) byReason[m.reason]++;
  const total = done + missed.length;
  return {
    done,
    missed: missed.length,
    pct: total ? Math.round((done / total) * 100) : null,
    byReason,
  };
}

export function techniqueTotals(logs: TechniqueLogFact[]): TechniqueTotal[] {
  const totals = new Map<string, TechniqueTotal>();
  for (const l of logs) {
    const entry = totals.get(l.techniqueId) ?? {
      techniqueId: l.techniqueId,
      name: l.name,
      sport: l.sport,
      target: l.target,
      reps: 0,
      sessions: 0,
    };
    entry.reps += l.reps;
    if (l.session !== false) entry.sessions++;
    totals.set(l.techniqueId, entry);
  }
  // A correction can take a period below zero; that period shows nothing for it.
  return [...totals.values()]
    .filter((x) => x.reps > 0)
    .sort((a, b) => b.reps - a.reps || a.name.localeCompare(b.name));
}

export function reportContext(facts: PlanFacts, from: IsoDate, to: IsoDate): ReportContext {
  // The cut that was running last during the period.
  const cut = facts.weightCuts
    .filter((c) => c.startedOn <= to && (!c.endedOn || c.endedOn >= from))
    .at(-1);
  const weights = facts.weights.filter(within(from, to));
  const first = weights[0];
  const last = weights.at(-1);
  const inPeriod = facts.competitions.filter(within(from, to));
  const next = facts.competitions.find((c) => c.date > to);
  return {
    weightCut: cut
      ? { startKg: cut.startKg, targetKg: cut.targetKg, deadline: cut.deadline }
      : null,
    weight:
      first && last
        ? { firstKg: first.kg, lastKg: last.kg, firstOn: first.date, lastOn: last.date }
        : null,
    competitions: inPeriod.length ? inPeriod : next ? [next] : [],
  };
}

export const missedItems = (missed: MissedFact[]): MissedItem[] =>
  missed.map((m) => ({ date: m.date, sport: m.sport, reason: m.reason, note: m.note }));

/** Conclusion lines about the plan, added to the ones a report already has. */
export function planLines(input: {
  sessions: SessionFact[];
  attendance: Attendance;
  techniques: TechniqueTotal[];
  context: ReportContext;
  averageEnergy: number | null;
  periodEnd: IsoDate;
}) {
  const { attendance: a, techniques, context, sessions } = input;
  const summary: ReportLine[] = [];
  const wentWell: ReportLine[] = [];
  const improve: ReportLine[] = [];

  const planned = a.done + a.missed;
  if (planned > 0) {
    summary.push({ key: 'attendance', params: { done: a.done, planned, pct: a.pct! } });
    if (a.missed === 0 && a.done >= 2)
      wentWell.push({ key: 'attendanceAll', params: { count: a.done } });
    if (a.byReason.overslept > 0)
      improve.push({ key: 'missedOverslept', params: { count: a.byReason.overslept } });
    if (a.byReason.sick > 0)
      summary.push({ key: 'missedSick', params: { count: a.byReason.sick } });
    if (a.byReason.injury > 0)
      improve.push({ key: 'missedInjury', params: { count: a.byReason.injury } });
    if (a.byReason.other > 0)
      summary.push({ key: 'missedOther', params: { count: a.byReason.other } });
    // Missing in attendance stored before "no motivation" existed.
    const noMotivation = a.byReason.no_motivation ?? 0;
    if (noMotivation > 0)
      improve.push({ key: 'missedNoMotivation', params: { count: noMotivation } });
  }

  // Low energy has an obvious explanation while cutting weight; say so instead of only "low".
  if (context.weightCut && input.averageEnergy !== null && input.averageEnergy <= 2.5) {
    summary.push({ key: 'lowEnergyWeightCut', params: { avg: input.averageEnergy } });
  }
  if (context.weight) {
    const diff = Math.round((context.weight.lastKg - context.weight.firstKg) * 10) / 10;
    if (context.weightCut) {
      const left = Math.round((context.weight.lastKg - context.weightCut.targetKg) * 10) / 10;
      summary.push(
        left > 0
          ? { key: 'weightCutLeft', params: { left, target: context.weightCut.targetKg } }
          : { key: 'weightCutReached', params: { target: context.weightCut.targetKg } },
      );
      if (diff < 0) wentWell.push({ key: 'weightDown', params: { kg: -diff } });
      if (diff > 0) improve.push({ key: 'weightUpDuringCut', params: { kg: diff } });
    }
  }
  const next = context.competitions.find((c) => c.date > input.periodEnd);
  if (next) {
    const days = Math.round(
      (toUtcDate(next.date).getTime() - toUtcDate(input.periodEnd).getTime()) / 86_400_000,
    );
    summary.push({ key: 'competitionSoon', params: { name: next.name, days } });
  }

  const reps = techniques.reduce((n, t) => n + t.reps, 0);
  if (reps > 0)
    wentWell.push({ key: 'techniquesDone', params: { count: reps, items: techniques.length } });

  const stopped = sessions.filter((s) => s.injured && s.injuryContinued === false).length;
  if (stopped > 0) improve.push({ key: 'injuryStopped', params: { count: stopped } });

  return { summary, wentWell, improve };
}
