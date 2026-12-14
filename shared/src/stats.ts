import { z } from 'zod';
import type { GoalResult } from './goals';
import type { Sport } from './profile';
import { isoDateSchema } from './training';

export const dashboardQuerySchema = z
  .object({ from: isoDateSchema, to: isoDateSchema })
  .refine((q) => q.from <= q.to, { message: 'invalid_range', path: ['to'] });

export type Bucket = 'day' | 'week' | 'month';

export interface PeriodTotals {
  sessions: number;
  trainingDays: number;
  totalMinutes: number;
  /** Rounded minutes; null without sessions. */
  averageMinutes: number | null;
  onTime: number;
  late: number;
  /** 0–100; null without sessions. */
  punctualityPct: number | null;
  /** Averages on the 1–5 scales, one decimal; null without sessions that have the value. */
  averageMotivation: number | null;
  averageRating: number | null;
  averageIntensity: number | null;
  averageEnergy: number | null;
  /** How the body felt; missing in reports generated before it was asked (November 2026). */
  averageBody?: number | null;
  /** Missing in reports generated before sleep was asked (November 2026). */
  averageSleep?: number | null;
  /** Sessions where the user reported an injury. */
  injuries: number;
  perSport: { sport: Sport; sessions: number; minutes: number }[];
}

export interface Streaks {
  /** Weeks in a row reaching the training-day goal. Null without a day goal. */
  current: number | null;
  longest: number | null;
  dayGoal: number | null;
}

export interface Consistency {
  /** 0–100, or null when there's nothing to measure yet. */
  pct: number | null;
  /** 'weeks': share of weeks reaching the day goal; 'days': training days per day. */
  basis: 'weeks' | 'days';
  achieved: number;
  total: number;
}

export interface Dashboard {
  from: string;
  to: string;
  totals: PeriodTotals;
  consistency: Consistency;
  streaks: Streaks;
  bucket: Bucket;
  series: { start: string; minutes: number; sessions: number }[];
  /** This week's progress towards the active goals, whatever period is selected. */
  goals: { weekStart: string; results: GoalResult[] };
}

/**
 * Streaks shown on the home page. A day streak counts days with a training in a row; a day
 * without training only breaks it when a training was planned that day (or when there is no
 * schedule at all). Today never breaks it: there is still time to train.
 */
export interface ActivityStreaks {
  days: {
    current: number;
    longest: number;
    /** Trainings and minutes since the current day streak began. */
    sessions: number;
    minutes: number;
    /** First day of the current streak; null without one. */
    since: string | null;
  };
  /** Trainings in a row where the user was on time. */
  onTime: { current: number; longest: number };
}
