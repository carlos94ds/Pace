import type { GoalResult } from './goals';
import type { MissedReason } from './plan';
import type { Sport } from './profile';
import type { PeriodTotals } from './stats';

/** One sentence of the conclusion, translated in the client. Params are numbers or names. */
export interface ReportLine {
  key: string;
  params?: Record<string, string | number>;
}

export interface ReportSession {
  id: string;
  date: string;
  sport: Sport;
  durationMinutes: number;
  rating: number;
  energy: number | null;
  intensity: number | null;
  motivation: number | null;
  /** The user's own words; never generated. */
  reflection: string | null;
  /** Added November 2026; missing in reports generated before. All the user's own words. */
  ratingReason?: string | null;
  energyReason?: string | null;
  injured?: boolean;
  injuryNote?: string | null;
  injuryCause?: string | null;
  injuryContinued?: boolean | null;
  lateReason?: string | null;
  body?: number | null;
  bodyReason?: string | null;
  sleep?: number | null;
  sleepReason?: string | null;
}

/** Planned trainings the user answered: went (done) or didn't (missed). */
export interface Attendance {
  done: number;
  missed: number;
  /** done / (done + missed); null when nothing planned was answered. */
  pct: number | null;
  byReason: Record<MissedReason, number>;
}

export interface MissedItem {
  date: string;
  sport: Sport;
  reason: MissedReason;
  /** The user's own words. */
  note: string | null;
}

/** How often a to-do item was done over a period. */
export interface TechniqueTotal {
  techniqueId: string;
  name: string;
  sport: Sport;
  reps: number;
  sessions: number;
  target: number | null;
  /** Monthly and yearly reports: the same item in the period before (0 when not done then). */
  previousReps?: number;
  /**
   * What the target asked for: target × trainings of that sport in the period. Null without a
   * target. Missing in weekly reports.
   */
  goal?: number | null;
}

/** What was going on around the training: explains e.g. low energy. */
export interface ReportContext {
  /** A weight cut that was active during the period. */
  weightCut: { startKg: number; targetKg: number; deadline: string } | null;
  /** First and last weight logged in the period. */
  weight: { firstKg: number; lastKg: number; firstOn: string; lastOn: string } | null;
  /** Competitions in the period, or the next one after it. */
  competitions: { name: string; date: string; sport: Sport | null; kind: string | null }[];
}

export interface WeekSummary extends PeriodTotals {
  weekStart: string;
  perDay: { date: string; minutes: number }[];
  goalsAchieved: number;
  goalsTotal: number;
}

export interface WeeklyReport {
  weekStart: string;
  weekEnd: string;
  timezone: string;
  generatedAt: string;
  viewedAt: string | null;
  stats: WeekSummary;
  goalResults: GoalResult[];
  /** The week before, computed at the same moment; null without any activity then. */
  previous: WeekSummary | null;
  highlights: {
    best: ReportSession[];
    worst: ReportSession[];
    /** Sessions with low or high energy and the reason given. Missing in older reports. */
    energy?: ReportSession[];
    /** Sessions with an injury. Missing in older reports. */
    injuries?: ReportSession[];
    /** Added with the training plan (November 2026); missing in older reports. */
    attendance?: Attendance;
    missed?: MissedItem[];
    techniques?: TechniqueTotal[];
    context?: ReportContext;
    /**
     * Patterns over the last eight weeks, e.g. "after a bad night your training scores lower".
     * Added December 2026; missing in older reports.
     */
    insights?: ReportLine[];
  };
  conclusion: { summary: ReportLine[]; wentWell: ReportLine[]; improve: ReportLine[] };
  streak: number | null;
}

export interface ReportListItem {
  weekStart: string;
  generatedAt: string;
  viewedAt: string | null;
  totalMinutes: number;
  trainingDays: number;
  sessions: number;
  goalsAchieved: number;
  goalsTotal: number;
}

export const REPORT_PERIODS = ['month', 'year'] as const;
export type ReportPeriod = (typeof REPORT_PERIODS)[number];

export interface PeriodSummary extends PeriodTotals {
  start: string;
  end: string;
  attendance: Attendance;
  /**
   * Hours per part of the period, by position so two periods line up: for a month the days
   * 1–7, 8–14, 15–21, 22–28 and 29–end; for a year the twelve months.
   */
  series: { minutes: number; sessions: number }[];
}

export interface PeriodReport {
  period: ReportPeriod;
  start: string;
  end: string;
  timezone: string;
  generatedAt: string;
  viewedAt: string | null;
  stats: PeriodSummary;
  /** The month or year before; null without any activity then. */
  previous: PeriodSummary | null;
  best: ReportSession[];
  /**
   * Trainings that stood out (went badly, low energy, late, injured, body felt bad), with the
   * reasons the user gave. Missing in reports generated before November 2026.
   */
  notable?: ReportSession[];
  injuries: ReportSession[];
  missed: MissedItem[];
  techniques: TechniqueTotal[];
  context: ReportContext;
  conclusion: { summary: ReportLine[]; wentWell: ReportLine[]; improve: ReportLine[] };
}

export interface PeriodReportListItem {
  period: ReportPeriod;
  start: string;
  generatedAt: string;
  viewedAt: string | null;
  totalMinutes: number;
  trainingDays: number;
  sessions: number;
  attendancePct: number | null;
}
