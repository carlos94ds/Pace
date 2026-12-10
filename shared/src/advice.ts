/**
 * The final advice under a weekly, monthly or yearly report. It is worked out from what the
 * report already concluded (the summary, what went well and what can improve), so it works
 * for every stored report, also ones generated before the advice existed. Fixed rules only:
 * every tip points back to a line in the report.
 */
import type { ReportLine } from './reports';

export type AdvicePeriod = 'week' | 'month' | 'year';
export type AdviceVerdict = 'strong' | 'good' | 'mixed' | 'attention' | 'restart';

export interface AdviceAction {
  /** Translated in the client as reports.advice.actions.<key>.title / .text. */
  key: string;
  params?: Record<string, string | number>;
}

export interface ReportAdvice {
  verdict: AdviceVerdict;
  /** 0–100: how the period went overall; null when nothing was trained. */
  score: number | null;
  /** The most telling lines from "went well" and "can improve", at most three each. */
  strengths: ReportLine[];
  weaknesses: ReportLine[];
  /** Concrete tips for the next period, most important first, at most four. */
  actions: AdviceAction[];
}

export interface AdviceInput {
  period: AdvicePeriod;
  sessions: number;
  conclusion: { summary: ReportLine[]; wentWell: ReportLine[]; improve: ReportLine[] };
  /** Weekly goals reached in the period (weekly reports only). */
  goals?: { achieved: number; total: number } | null;
  /** Planned trainings attended, 0–100. */
  attendancePct?: number | null;
}

/** Which tip an improvement line leads to, and how urgent it is (1 = first). */
const IMPROVE_TO_ACTION: Record<string, { action: string; priority: number }> = {
  injuries: { action: 'injury', priority: 1 },
  injuryStopped: { action: 'injury', priority: 1 },
  missedInjury: { action: 'injury', priority: 1 },
  lowSleep: { action: 'sleep', priority: 2 },
  periodSleepDown: { action: 'sleep', priority: 2 },
  lowBody: { action: 'recovery', priority: 3 },
  periodBodyDown: { action: 'recovery', priority: 3 },
  lowEnergy: { action: 'recovery', priority: 3 },
  periodEnergyDown: { action: 'recovery', priority: 3 },
  weightUpDuringCut: { action: 'weightCut', priority: 4 },
  missedNoMotivation: { action: 'motivation', priority: 5 },
  lowMotivation: { action: 'motivation', priority: 5 },
  lowRatings: { action: 'quality', priority: 6 },
  periodRatingDown: { action: 'quality', priority: 6 },
  missedOverslept: { action: 'routine', priority: 7 },
  lateSessions: { action: 'routine', priority: 7 },
  punctualityDown: { action: 'routine', priority: 7 },
  daysDown: { action: 'consistency', priority: 8 },
  periodDaysDown: { action: 'consistency', priority: 8 },
  periodAttendanceDown: { action: 'consistency', priority: 8 },
  goalsMissed: { action: 'goals', priority: 8 },
  setGoals: { action: 'setGoals', priority: 9 },
  techniquesBehind: { action: 'techniques', priority: 10 },
  noReasons: { action: 'reflect', priority: 11 },
};

/** Lines that weigh heavier than one point in the score. */
const HEAVY = new Set(['injuries', 'injuryStopped', 'missedInjury']);
/** Lines about the plan that aren't about how the athlete did. */
const NEUTRAL = new Set(['setGoals', 'noReasons']);

const MAX_LINES = 3;
const MAX_ACTIONS = 4;
/** A competition this close (days) makes preparing for it a tip. */
const COMPETITION_DAYS = 21;

const priorityOf = (line: ReportLine) => IMPROVE_TO_ACTION[line.key]?.priority ?? 50;

export function buildAdvice(input: AdviceInput): ReportAdvice {
  const { conclusion, sessions } = input;
  const improve = [...conclusion.improve].sort((a, b) => priorityOf(a) - priorityOf(b));
  const strengths = conclusion.wentWell.slice(0, MAX_LINES);
  const weaknesses = improve.slice(0, MAX_LINES);

  const actions: AdviceAction[] = [];
  const add = (action: AdviceAction) => {
    if (actions.length < MAX_ACTIONS && !actions.some((a) => a.key === action.key))
      actions.push(action);
  };

  if (sessions === 0) {
    add({ key: 'restart' });
    if (improve.some((l) => l.key === 'setGoals')) add({ key: 'setGoals' });
    add({ key: 'smallStart' });
    return { verdict: 'restart', score: null, strengths, weaknesses, actions };
  }

  // An injury comes first; a competition close by right after it.
  const competition = conclusion.summary.find(
    (l) =>
      l.key === 'competitionSoon' &&
      typeof l.params?.days === 'number' &&
      l.params.days <= COMPETITION_DAYS,
  );
  const tips = improve.flatMap((l) => {
    const map = IMPROVE_TO_ACTION[l.key];
    return map ? [{ ...map, line: l }] : [];
  });
  if (competition) {
    tips.push({
      action: 'competition',
      priority: 1.5,
      line: competition,
    });
  }
  if (conclusion.summary.some((l) => l.key === 'lowEnergyWeightCut'))
    tips.push({ action: 'weightCutEnergy', priority: 3, line: { key: 'lowEnergyWeightCut' } });
  tips.sort((a, b) => a.priority - b.priority);
  for (const tip of tips)
    add({
      key: tip.action,
      params: tip.action === 'competition' ? tip.line.params : undefined,
    });

  // Nothing to fix: keep building on it.
  if (actions.length === 0) {
    add({ key: 'progress' });
    add({ key: 'keepRoutine' });
  } else if (actions.length < 2 && conclusion.wentWell.length > 0) {
    add({ key: 'keepRoutine' });
  }

  const score = scoreOf(input);
  const verdict: AdviceVerdict =
    score >= 80 ? 'strong' : score >= 60 ? 'good' : score >= 40 ? 'mixed' : 'attention';
  return { verdict, score, strengths, weaknesses, actions };
}

/** 60 to start with, up for every good line, down for every point to improve. */
function scoreOf({ conclusion, goals, attendancePct }: AdviceInput) {
  let score = 60;
  score += 8 * conclusion.wentWell.length;
  for (const line of conclusion.improve) {
    if (NEUTRAL.has(line.key)) continue;
    score -= HEAVY.has(line.key) ? 15 : 8;
  }
  if (goals && goals.total > 0) score += Math.round((goals.achieved / goals.total - 0.5) * 20);
  if (attendancePct != null) score += Math.round((attendancePct - 75) / 5);
  return Math.max(0, Math.min(100, score));
}
