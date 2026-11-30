/**
 * Monthly and yearly reports. Same approach as the weekly report (build.ts): fixed rules on
 * plain data, nothing said that the data doesn't show, reasons only in the user's own words.
 */
import {
  type IsoDate,
  type PeriodReport,
  type PeriodSummary,
  type ReportLine,
  type ReportPeriod,
  type Sport,
} from '@pace/shared';
import { totals, type SessionFact } from '../stats/metrics';
import { toReportSession } from './build';
import {
  attendance,
  missedItems,
  planLines,
  reportContext,
  techniqueTotals,
  type PlanFacts,
} from './plan-facts';

export type PeriodContent = Pick<
  PeriodReport,
  | 'stats'
  | 'previous'
  | 'best'
  | 'notable'
  | 'injuries'
  | 'missed'
  | 'techniques'
  | 'context'
  | 'conclusion'
>;

const PUNCTUALITY_STEP = 10;
const ATTENDANCE_STEP = 10;
const MAX_MISSED = 50;
const MAX_NOTABLE = 20;
/** An average on a 1–5 scale has to move this much to be called better or worse. */
const SCORE_STEP = 0.5;

/** A training worth showing with its reasons: something went badly or stood out. */
const isNotable = (s: SessionFact) =>
  s.rating <= 2 ||
  (s.energy !== null && s.energy <= 2) ||
  s.punctuality === 'late' ||
  s.injured ||
  (s.sleep != null && s.sleep <= 2) ||
  (s.body != null && s.body <= 2);

const hours = (minutes: number) => Math.round((minutes / 60) * 10) / 10;
const pct = (now: number, before: number) => Math.round((Math.abs(now - before) / before) * 100);

/** Position of a date in the period's series (see PeriodSummary.series). */
export function bucketOf(period: ReportPeriod, date: IsoDate) {
  return period === 'year'
    ? Number(date.slice(5, 7)) - 1
    : Math.min(Math.floor((Number(date.slice(8, 10)) - 1) / 7), 4);
}

function summarise(
  period: ReportPeriod,
  start: IsoDate,
  end: IsoDate,
  sessions: SessionFact[],
  plan: PlanFacts,
  sports: Map<string, Sport>,
): PeriodSummary {
  const series = Array.from({ length: period === 'year' ? 12 : 5 }, () => ({
    minutes: 0,
    sessions: 0,
  }));
  for (const s of sessions) {
    const bucket = series[bucketOf(period, s.date)]!;
    bucket.minutes += s.durationMinutes;
    bucket.sessions++;
  }
  const missed = plan.missed.filter((m) => m.date >= start && m.date <= end);
  return {
    start,
    end,
    ...totals(sessions, sports),
    attendance: attendance(sessions, missed),
    series,
  };
}

export function buildPeriodReport(input: {
  period: ReportPeriod;
  start: IsoDate;
  end: IsoDate;
  previousStart: IsoDate;
  previousEnd: IsoDate;
  /** This period and the one before. */
  sessions: SessionFact[];
  sports: Map<string, Sport>;
  /** Covering both periods. */
  plan: PlanFacts;
}): PeriodContent {
  const { period, start, end, previousStart, previousEnd, sports, plan } = input;
  const inRange = (from: IsoDate, to: IsoDate) => (d: { date: IsoDate }) =>
    d.date >= from && d.date <= to;
  const current = input.sessions.filter(inRange(start, end));
  const before = input.sessions.filter(inRange(previousStart, previousEnd));
  const stats = summarise(period, start, end, current, plan, sports);
  const previousMissed = plan.missed.filter(inRange(previousStart, previousEnd));
  const previous =
    before.length || previousMissed.length
      ? summarise(period, previousStart, previousEnd, before, plan, sports)
      : null;
  // The to-do list: this period, the one before, and how much of the target was reached.
  const techniquesBefore = techniqueTotals(
    plan.techniques.filter(inRange(previousStart, previousEnd)),
  );
  const techniques = techniqueTotals(plan.techniques.filter(inRange(start, end))).map((x) => {
    const sportSessions = current.filter((s) => s.sportId === x.sport.id).length;
    return {
      ...x,
      previousReps: techniquesBefore.find((b) => b.techniqueId === x.techniqueId)?.reps ?? 0,
      goal: x.target ? x.target * sportSessions : null,
    };
  });
  const context = reportContext(plan, start, end);

  const summary: ReportLine[] = [];
  const wentWell: ReportLine[] = [];
  const improve: ReportLine[] = [];

  if (stats.sessions === 0) {
    summary.push({ key: 'periodNoTraining' });
  } else {
    summary.push({
      key: 'periodOverview',
      params: {
        sessions: stats.sessions,
        days: stats.trainingDays,
        hours: hours(stats.totalMinutes),
      },
    });
    if (!previous) summary.push({ key: 'periodNoComparison' });
  }

  if (previous && previous.sessions > 0 && stats.sessions > 0) {
    const params = { now: hours(stats.totalMinutes), before: hours(previous.totalMinutes) };
    if (stats.totalMinutes > previous.totalMinutes)
      summary.push({
        key: 'periodHoursUp',
        params: { ...params, pct: pct(stats.totalMinutes, previous.totalMinutes) },
      });
    else if (stats.totalMinutes < previous.totalMinutes)
      summary.push({
        key: 'periodHoursDown',
        params: { ...params, pct: pct(stats.totalMinutes, previous.totalMinutes) },
      });
    else summary.push({ key: 'periodHoursSame', params });

    const days = { now: stats.trainingDays, before: previous.trainingDays };
    if (days.now > days.before) wentWell.push({ key: 'periodDaysUp', params: days });
    if (days.now < days.before) improve.push({ key: 'periodDaysDown', params: days });

    const p = { now: stats.punctualityPct!, before: previous.punctualityPct! };
    if (p.now - p.before >= PUNCTUALITY_STEP) wentWell.push({ key: 'punctualityUp', params: p });
    if (p.before - p.now >= PUNCTUALITY_STEP) improve.push({ key: 'punctualityDown', params: p });
  }

  const a = { now: stats.attendance.pct, before: previous?.attendance.pct ?? null };
  if (a.now !== null && a.before !== null) {
    if (a.now - a.before >= ATTENDANCE_STEP)
      wentWell.push({ key: 'periodAttendanceUp', params: { now: a.now, before: a.before } });
    if (a.before - a.now >= ATTENDANCE_STEP)
      improve.push({ key: 'periodAttendanceDown', params: { now: a.now, before: a.before } });
  }

  if (stats.sessions >= 2 && stats.late === 0)
    wentWell.push({ key: 'alwaysOnTime', params: { sessions: stats.sessions } });
  if (stats.late > 0)
    improve.push({ key: 'lateSessions', params: { late: stats.late, sessions: stats.sessions } });

  if (stats.sessions >= 4) {
    if (stats.averageRating! >= 4)
      wentWell.push({ key: 'goodRatings', params: { avg: stats.averageRating! } });
    if (stats.averageRating! <= 2.5)
      improve.push({ key: 'lowRatings', params: { avg: stats.averageRating! } });
    if (stats.averageSleep != null && stats.averageSleep <= 2)
      improve.push({ key: 'lowSleep', params: { avg: stats.averageSleep } });
    if (stats.averageBody != null && stats.averageBody <= 2)
      improve.push({ key: 'lowBody', params: { avg: stats.averageBody } });
    if (stats.averageEnergy !== null && stats.averageEnergy <= 2 && !context.weightCut)
      improve.push({ key: 'lowEnergy', params: { avg: stats.averageEnergy } });
  }
  if (stats.injuries > 0) improve.push({ key: 'injuries', params: { count: stats.injuries } });

  // How it felt compared with the period before; the reasons are in the notable trainings.
  if (previous && previous.sessions > 0 && stats.sessions > 0) {
    const scores = [
      ['Rating', stats.averageRating, previous.averageRating],
      ['Energy', stats.averageEnergy, previous.averageEnergy],
      ['Sleep', stats.averageSleep ?? null, previous.averageSleep ?? null],
      ['Body', stats.averageBody ?? null, previous.averageBody ?? null],
    ] as const;
    for (const [name, now, before] of scores) {
      if (now === null || before === null) continue;
      if (now - before >= SCORE_STEP)
        wentWell.push({ key: `period${name}Up`, params: { now, before } });
      if (before - now >= SCORE_STEP)
        improve.push({ key: `period${name}Down`, params: { now, before } });
    }
  }

  const reached = techniques.filter((x) => x.goal && x.reps >= x.goal).length;
  const behind = techniques.filter((x) => x.goal && x.reps < x.goal).length;
  if (reached) wentWell.push({ key: 'techniquesReached', params: { count: reached } });
  if (behind) improve.push({ key: 'techniquesBehind', params: { count: behind } });

  const lines = planLines({
    sessions: current,
    attendance: stats.attendance,
    techniques,
    context,
    averageEnergy: stats.sessions >= 4 ? stats.averageEnergy : null,
    periodEnd: end,
  });
  summary.push(...lines.summary);
  wentWell.push(...lines.wentWell);
  improve.push(...lines.improve);

  return {
    stats,
    previous,
    best: current
      .filter((s) => s.rating >= 4)
      .sort(
        (x, y) =>
          y.rating - x.rating || (y.energy ?? 0) - (x.energy ?? 0) || x.date.localeCompare(y.date),
      )
      .slice(0, 5)
      .map((s) => toReportSession(s, sports)),
    notable: current
      .filter(isNotable)
      .slice(0, MAX_NOTABLE)
      .map((s) => toReportSession(s, sports)),
    injuries: current.filter((s) => s.injured).map((s) => toReportSession(s, sports)),
    missed: missedItems(plan.missed.filter(inRange(start, end)).slice(-MAX_MISSED)),
    techniques,
    context,
    conclusion: { summary, wentWell, improve },
  };
}
