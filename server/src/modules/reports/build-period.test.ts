import type { Sport } from '@pace/shared';
import { describe, expect, it } from 'vitest';
import type { SessionFact } from '../stats/metrics';
import { bucketOf, buildPeriodReport } from './build-period';
import { buildReport } from './build';
import { duePeriodStart, periodRange } from './generate-period';
import type { PlanFacts } from './plan-facts';

const kick: Sport = { id: 'kick', slug: 'kickboxing', name: 'Kickboxing', color: '#D97A2B' };
const sports = new Map([['kick', kick]]);
let n = 0;
const s = (date: string, o: Partial<SessionFact> = {}): SessionFact => ({
  id: `s${++n}`,
  date,
  durationMinutes: 60,
  punctuality: 'on_time',
  sportId: 'kick',
  motivation: null,
  rating: 3,
  intensity: null,
  energy: 3,
  injured: false,
  injuryNote: null,
  injuryCause: null,
  ratingReason: null,
  energyReason: null,
  injuryContinued: null,
  slotId: null,
  reflection: null,
  ...o,
});
const emptyPlan = (): PlanFacts => ({
  missed: [],
  techniques: [],
  weightCuts: [],
  weights: [],
  competitions: [],
});
const keys = (lines: { key: string }[]) => lines.map((l) => l.key);
const OCTOBER = { period: 'month' as const, ...periodRange('month', '2026-10-01') };

describe('period ranges', () => {
  it('covers a month or a year and the one before', () => {
    expect(periodRange('month', '2026-03-01')).toEqual({
      start: '2026-03-01',
      end: '2026-03-31',
      previousStart: '2026-02-01',
      previousEnd: '2026-02-28',
    });
    expect(periodRange('year', '2026-01-01').previousEnd).toBe('2025-12-31');
  });

  it('is due on the last day from 18:00 local time', () => {
    const tz = 'Europe/Amsterdam';
    // 30 November 2026 17:00 UTC = 18:00 in Amsterdam.
    expect(duePeriodStart('month', tz, new Date('2026-11-30T17:00:00Z'))).toBe('2026-11-01');
    expect(duePeriodStart('month', tz, new Date('2026-11-30T16:59:00Z'))).toBe('2026-10-01');
    expect(duePeriodStart('year', tz, new Date('2026-12-31T17:00:00Z'))).toBe('2026-01-01');
    expect(duePeriodStart('year', tz, new Date('2026-12-31T16:00:00Z'))).toBe('2025-01-01');
  });

  it('puts dates in buckets that line up between periods', () => {
    expect(bucketOf('month', '2026-10-01')).toBe(0);
    expect(bucketOf('month', '2026-10-28')).toBe(3);
    expect(bucketOf('month', '2026-10-31')).toBe(4);
    expect(bucketOf('year', '2026-12-31')).toBe(11);
  });
});

describe('monthly report', () => {
  it('compares with the month before', () => {
    const report = buildPeriodReport({
      ...OCTOBER,
      sessions: [s('2026-09-10'), s('2026-10-02'), s('2026-10-09'), s('2026-10-30')],
      sports,
      plan: emptyPlan(),
    });
    expect(report.stats.sessions).toBe(3);
    expect(report.previous?.sessions).toBe(1);
    expect(report.stats.series.map((b) => b.sessions)).toEqual([1, 1, 0, 0, 1]);
    expect(keys(report.conclusion.summary)).toContain('periodHoursUp');
    expect(keys(report.conclusion.wentWell)).toContain('periodDaysUp');
  });

  it('counts planned trainings, missed ones with their reason, and techniques', () => {
    const plan = emptyPlan();
    plan.missed = [
      { date: '2026-10-05', sport: kick, reason: 'overslept', note: 'late night' },
      { date: '2026-10-06', sport: kick, reason: 'sick', note: null },
    ];
    plan.techniques = [
      {
        date: '2026-10-02',
        techniqueId: 't1',
        name: 'Spinning kick',
        target: 10,
        sport: kick,
        reps: 8,
      },
      {
        date: '2026-10-09',
        techniqueId: 't1',
        name: 'Spinning kick',
        target: 10,
        sport: kick,
        reps: 12,
      },
    ];
    const report = buildPeriodReport({
      ...OCTOBER,
      sessions: [s('2026-10-02', { slotId: 'a' }), s('2026-10-09', { slotId: 'a' })],
      sports,
      plan,
    });
    expect(report.stats.attendance).toMatchObject({ done: 2, missed: 2, pct: 50 });
    expect(report.stats.attendance.byReason).toMatchObject({ overslept: 1, sick: 1 });
    expect(report.missed).toHaveLength(2);
    expect(report.techniques).toEqual([
      expect.objectContaining({ name: 'Spinning kick', reps: 20, sessions: 2 }),
    ]);
    expect(keys(report.conclusion.improve)).toContain('missedOverslept');
    expect(keys(report.conclusion.wentWell)).toContain('techniquesDone');
  });

  it('explains low energy during a weight cut and mentions the next competition', () => {
    const plan = emptyPlan();
    plan.weightCuts = [
      { startKg: 80, targetKg: 75, startedOn: '2026-09-20', deadline: '2026-11-20', endedOn: null },
    ];
    plan.weights = [
      { date: '2026-10-01', kg: 79 },
      { date: '2026-10-30', kg: 77 },
    ];
    plan.competitions = [{ name: 'Fight night', date: '2026-11-20', sport: kick, kind: null }];
    const report = buildPeriodReport({
      ...OCTOBER,
      sessions: ['02', '09', '16', '23'].map((d) => s(`2026-10-${d}`, { energy: 2 })),
      sports,
      plan,
    });
    const summary = keys(report.conclusion.summary);
    expect(summary).toContain('lowEnergyWeightCut');
    expect(summary).toContain('weightCutLeft');
    expect(summary).toContain('competitionSoon');
    expect(keys(report.conclusion.improve)).not.toContain('lowEnergy');
    expect(keys(report.conclusion.wentWell)).toContain('weightDown');
  });
});

describe('monthly report: to-do list and notable trainings', () => {
  it('shows to-do progress against the target and the month before', () => {
    const plan = emptyPlan();
    const log = (date: string, reps: number) => ({
      date,
      techniqueId: 't1',
      name: 'Low kick',
      target: 10,
      sport: kick,
      reps,
    });
    plan.techniques = [log('2026-09-10', 5), log('2026-10-02', 10), log('2026-10-09', 6)];
    const report = buildPeriodReport({
      ...OCTOBER,
      sessions: [s('2026-09-10'), s('2026-10-02'), s('2026-10-09')],
      sports,
      plan,
    });
    // Two kickboxing trainings with a target of 10: the goal was 20, 16 were done.
    expect(report.techniques[0]).toMatchObject({ reps: 16, previousReps: 5, goal: 20 });
    expect(keys(report.conclusion.improve)).toContain('techniquesBehind');
  });

  it('lists trainings that stood out with the reasons given', () => {
    const report = buildPeriodReport({
      ...OCTOBER,
      sessions: [
        s('2026-10-02'),
        s('2026-10-05', { punctuality: 'late', lateReason: 'Traffic' }),
        s('2026-10-07', { rating: 1, ratingReason: 'No sleep' }),
        s('2026-10-08', { sleep: 1, sleepReason: 'Noise' }),
        s('2026-10-09', { body: 2, bodyReason: 'Stiff legs' }),
      ],
      sports,
      plan: emptyPlan(),
    });
    expect(report.notable?.map((n) => n.date)).toEqual([
      '2026-10-05',
      '2026-10-07',
      '2026-10-08',
      '2026-10-09',
    ]);
    expect(report.notable?.[0]).toMatchObject({ lateReason: 'Traffic' });
    expect(report.notable?.[2]).toMatchObject({ sleep: 1, sleepReason: 'Noise' });
    expect(report.notable?.[3]).toMatchObject({ body: 2, bodyReason: 'Stiff legs' });
  });

  it('compares how it felt with the month before', () => {
    const report = buildPeriodReport({
      ...OCTOBER,
      sessions: [
        s('2026-09-03', { rating: 2, energy: 2, body: 2 }),
        s('2026-10-02', { rating: 4, energy: 4, body: 4 }),
      ],
      sports,
      plan: emptyPlan(),
    });
    expect(keys(report.conclusion.wentWell)).toEqual(
      expect.arrayContaining(['periodRatingUp', 'periodEnergyUp', 'periodBodyUp']),
    );
  });
});

describe('weekly report with a plan', () => {
  it('adds attendance and injuries that stopped a training', () => {
    const plan = emptyPlan();
    plan.missed = [{ date: '2026-11-04', sport: kick, reason: 'injury', note: null }];
    const report = buildReport({
      weekStart: '2026-11-02',
      sessions: [s('2026-11-02', { slotId: 'a', injured: true, injuryContinued: false })],
      goals: [],
      sports,
      streak: null,
      plan,
    });
    expect(report.highlights.attendance).toMatchObject({ done: 1, missed: 1, pct: 50 });
    expect(keys(report.conclusion.improve)).toEqual(
      expect.arrayContaining(['missedInjury', 'injuryStopped']),
    );
  });
});
