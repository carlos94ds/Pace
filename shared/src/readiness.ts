/**
 * Recovery, training load and tapering before a competition. Pure rules with fixed thresholds,
 * so the home page and the tests agree on every number.
 */
import { z } from 'zod';
import { addDays, type IsoDate } from './dates';
import { REASON_MAX, scoreSchema, sleepHoursSchema } from './training';

/** How the night went, asked once a day: in the morning or at the day's first training. */
export const dayLogInputSchema = z.object({
  sleep: scoreSchema,
  sleepReason: z
    .string()
    .trim()
    .max(REASON_MAX)
    .nullable()
    .default(null)
    .transform((v) => (v ? v : null)),
  sleepHours: sleepHoursSchema.nullable().default(null),
});
export type DayLogInput = z.infer<typeof dayLogInputSchema>;

export interface DayLog {
  date: IsoDate;
  sleep: number | null;
  sleepReason: string | null;
  sleepHours: number | null;
}

/** What one day says about recovery; every part is optional. */
export interface RecoveryFacts {
  sleep: number | null;
  sleepHours: number | null;
  /** How the body felt at the end of the day (1–5). */
  body: number | null;
  /** Average energy of that day's trainings (1–5). */
  energy: number | null;
}

export interface RecoveryDay extends RecoveryFacts {
  date: IsoDate;
  /** 0–100; null when nothing was told that day. */
  score: number | null;
}

/** Sleep and the body count most; hours slept and energy fill in. */
const WEIGHTS = { sleep: 0.3, sleepHours: 0.2, body: 0.3, energy: 0.2 } as const;
/** Eight hours or more counts as a full night, five or less as none. */
const FULL_NIGHT = 8;
const SHORT_NIGHT = 5;

const fromScore = (score: number) => (score - 1) / 4;
const fromHours = (hours: number) =>
  Math.min(1, Math.max(0, (hours - SHORT_NIGHT) / (FULL_NIGHT - SHORT_NIGHT)));

/**
 * A recovery score from 0 to 100: the weighted average of what is known. Hours or energy alone
 * say too little, so without sleep and body there is no score.
 */
export function recoveryScore(f: RecoveryFacts): number | null {
  if (f.sleep === null && f.body === null) return null;
  const parts: [number, number][] = [];
  if (f.sleep !== null) parts.push([fromScore(f.sleep), WEIGHTS.sleep]);
  if (f.sleepHours !== null) parts.push([fromHours(f.sleepHours), WEIGHTS.sleepHours]);
  if (f.body !== null) parts.push([fromScore(f.body), WEIGHTS.body]);
  if (f.energy !== null) parts.push([fromScore(f.energy), WEIGHTS.energy]);
  const weight = parts.reduce((n, [, w]) => n + w, 0);
  return Math.round((parts.reduce((n, [v, w]) => n + v * w, 0) / weight) * 100);
}

export type RecoveryZone = 'good' | 'fair' | 'low';
export const RECOVERY_GOOD = 70;
export const RECOVERY_LOW = 50;
export const recoveryZone = (score: number): RecoveryZone =>
  score >= RECOVERY_GOOD ? 'good' : score >= RECOVERY_LOW ? 'fair' : 'low';

export type LoadStatus = 'building' | 'low' | 'steady' | 'rising' | 'high';

export interface TrainingLoad {
  /** Minutes trained in the last seven days, today included. */
  weekMinutes: number;
  /** Average minutes per week in the four weeks before that; null without enough history. */
  usualMinutes: number | null;
  /** weekMinutes / usualMinutes, rounded to two decimals. */
  ratio: number | null;
  status: LoadStatus;
}

/** Enough history: the first training at least three weeks ago and some real volume. */
const MIN_HISTORY_DAYS = 21;
const MIN_USUAL_MINUTES = 60;
export const LOAD_RISING = 1.3;
export const LOAD_HIGH = 1.5;
export const LOAD_LOW = 0.7;

/**
 * Acute against chronic load: this week's minutes against the usual week of the month before.
 * A sudden jump (30% or more above usual) is when overload injuries happen most.
 */
export function trainingLoad(
  sessions: { date: IsoDate; durationMinutes: number }[],
  today: IsoDate,
): TrainingLoad {
  const weekFrom = addDays(today, -6);
  const usualFrom = addDays(today, -34);
  let weekMinutes = 0;
  let usualTotal = 0;
  let first: IsoDate | null = null;
  for (const s of sessions) {
    if (s.date > today) continue;
    if (!first || s.date < first) first = s.date;
    if (s.date >= weekFrom) weekMinutes += s.durationMinutes;
    else if (s.date >= usualFrom) usualTotal += s.durationMinutes;
  }
  const usual = Math.round(usualTotal / 4);
  if (!first || first > addDays(today, -MIN_HISTORY_DAYS) || usual < MIN_USUAL_MINUTES) {
    return { weekMinutes, usualMinutes: null, ratio: null, status: 'building' };
  }
  const ratio = Math.round((weekMinutes / usual) * 100) / 100;
  const status: LoadStatus =
    ratio >= LOAD_HIGH
      ? 'high'
      : ratio >= LOAD_RISING
        ? 'rising'
        : ratio < LOAD_LOW
          ? 'low'
          : 'steady';
  return { weekMinutes, usualMinutes: usual, ratio, status };
}

export type TaperPhase = 'taper' | 'final' | 'day';

export interface Taper {
  competition: { id: string; name: string; date: IsoDate };
  daysLeft: number;
  phase: TaperPhase;
  /** At most this many minutes over the last seven days (about 60% of usual). */
  targetMinutes: number | null;
  weekMinutes: number;
  /** Trained clearly more than the taper asks. */
  over: boolean;
}

/** Tapering starts ten days before a competition. */
export const TAPER_DAYS = 10;
const TAPER_SHARE = 0.6;

/**
 * Before a competition: less volume, keep it sharp, sleep more. From ten days out the week
 * should be about 60% of usual; the last two days are rest or a short, light session.
 */
export function taperAdvice(
  competition: { id: string; name: string; date: IsoDate } | null,
  today: IsoDate,
  load: TrainingLoad,
): Taper | null {
  if (!competition || competition.date < today) return null;
  let daysLeft = 0;
  while (addDays(today, daysLeft) < competition.date) daysLeft++;
  if (daysLeft > TAPER_DAYS) return null;
  const targetMinutes =
    load.usualMinutes === null ? null : Math.round(load.usualMinutes * TAPER_SHARE);
  return {
    competition,
    daysLeft,
    phase: daysLeft === 0 ? 'day' : daysLeft <= 2 ? 'final' : 'taper',
    targetMinutes,
    weekMinutes: load.weekMinutes,
    over: targetMinutes !== null && daysLeft <= 7 && load.weekMinutes > targetMinutes * 1.1,
  };
}

export type ReadinessAdvice = 'rest' | 'easy' | 'loadHigh' | 'loadRising' | 'good' | null;

/**
 * One line of advice for today. Three low days in a row ask for rest; one low day or a load
 * jump on a tired body asks to take it easy.
 */
export function readinessAdvice(days: RecoveryDay[], load: TrainingLoad): ReadinessAdvice {
  // Today only counts once something was told; until then the three days before it.
  const recent = days.at(-1)?.score === null ? days.slice(-4, -1) : days.slice(-3);
  const latest = [...days].reverse().find((d) => d.score !== null);
  const low = (d: RecoveryDay) => d.score !== null && d.score < RECOVERY_LOW;
  if (recent.length === 3 && recent.every(low)) return 'rest';
  if (load.status === 'high') return 'loadHigh';
  if (latest && low(latest)) return 'easy';
  if (load.status === 'rising') return 'loadRising';
  if (latest?.score != null && latest.score >= RECOVERY_GOOD) return 'good';
  return null;
}

/** Everything the recovery card on the home page shows. */
export interface Readiness {
  date: IsoDate;
  /** Whether the night was already told today (morning question or a check-in). */
  sleepToday: boolean;
  /** The last 14 days, oldest first, today last. */
  days: RecoveryDay[];
  /** Average hours slept over the last seven days that have them. */
  averageSleepHours: number | null;
  load: TrainingLoad;
  advice: ReadinessAdvice;
  taper: Taper | null;
}

export const READINESS_DAYS = 14;
