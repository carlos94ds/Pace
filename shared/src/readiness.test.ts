import { describe, expect, it } from 'vitest';
import {
  addDays,
  readinessAdvice,
  recoveryScore,
  recoveryZone,
  taperAdvice,
  trainingLoad,
  type RecoveryDay,
} from './index';

const TODAY = '2026-12-21';

describe('recoveryScore', () => {
  it('needs sleep or the body', () => {
    expect(recoveryScore({ sleep: null, sleepHours: 8, body: null, energy: 5 })).toBeNull();
  });

  it('is 100 when everything is at its best and 0 at its worst', () => {
    expect(recoveryScore({ sleep: 5, sleepHours: 9, body: 5, energy: 5 })).toBe(100);
    expect(recoveryScore({ sleep: 1, sleepHours: 4, body: 1, energy: 1 })).toBe(0);
  });

  it('averages only what is known', () => {
    // Sleep "okay" alone: halfway.
    expect(recoveryScore({ sleep: 3, sleepHours: null, body: null, energy: null })).toBe(50);
    // Good sleep, but a short night pulls it down.
    expect(recoveryScore({ sleep: 5, sleepHours: 5, body: null, energy: null })).toBe(60);
  });

  it('has three zones', () => {
    expect([80, 70, 69, 50, 49].map(recoveryZone)).toEqual(['good', 'good', 'fair', 'fair', 'low']);
  });
});

/** One session of `minutes` on each of the given days back from today. */
const sessions = (minutes: number, daysBack: number[]) =>
  daysBack.map((d) => ({ date: addDays(TODAY, -d), durationMinutes: minutes }));

describe('trainingLoad', () => {
  it('waits for three weeks of history', () => {
    const load = trainingLoad(sessions(60, [0, 2, 4, 10]), TODAY);
    expect(load).toMatchObject({ weekMinutes: 180, usualMinutes: null, status: 'building' });
  });

  it('compares this week with the usual week of the month before', () => {
    // Four weeks of 3 × 60 minutes, then a week of 3 × 60: steady.
    const usual = [7, 9, 11, 14, 16, 18, 21, 23, 25, 28, 30, 32];
    expect(trainingLoad(sessions(60, [0, 2, 4, ...usual]), TODAY)).toMatchObject({
      weekMinutes: 180,
      usualMinutes: 180,
      ratio: 1,
      status: 'steady',
    });
    // Twice as much this week: high.
    expect(trainingLoad(sessions(60, [0, 1, 2, 3, 4, 5, ...usual]), TODAY).status).toBe('high');
    // 4 sessions instead of 3: up 33%, rising.
    expect(trainingLoad(sessions(60, [0, 1, 2, 4, ...usual]), TODAY).status).toBe('rising');
    // One session: lighter than usual.
    expect(trainingLoad(sessions(60, [0, ...usual]), TODAY).status).toBe('low');
  });
});

describe('taperAdvice', () => {
  const load = trainingLoad(
    sessions(60, [0, 1, 2, 7, 9, 11, 14, 16, 18, 21, 23, 25, 28, 30, 32]),
    TODAY,
  );
  const at = (daysOut: number) =>
    taperAdvice({ id: 'c', name: 'Gala', date: addDays(TODAY, daysOut) }, TODAY, load);

  it('starts ten days before the competition', () => {
    expect(at(11)).toBeNull();
    expect(at(10)).toMatchObject({ daysLeft: 10, phase: 'taper', targetMinutes: 108 });
    expect(at(-1)).toBeNull();
  });

  it('has a final phase and the day itself', () => {
    expect(at(2)?.phase).toBe('final');
    expect(at(1)?.phase).toBe('final');
    expect(at(0)?.phase).toBe('day');
  });

  it('warns in the last week when the week is too heavy', () => {
    // 180 minutes against a target of 108.
    expect(at(5)?.over).toBe(true);
    expect(at(9)?.over).toBe(false);
  });
});

describe('readinessAdvice', () => {
  const day = (i: number, score: number | null): RecoveryDay => ({
    date: addDays(TODAY, i - 13),
    score,
    sleep: null,
    sleepHours: null,
    body: null,
    energy: null,
  });
  const days = (...scores: (number | null)[]) => [
    ...Array.from({ length: 14 - scores.length }, (_, i) => day(i, null)),
    ...scores.map((s, i) => day(14 - scores.length + i, s)),
  ];
  const steady = trainingLoad([], TODAY);

  it('asks for rest after three low days', () => {
    expect(readinessAdvice(days(40, 45, 30), steady)).toBe('rest');
    // Today not told yet: the three days before count.
    expect(readinessAdvice(days(40, 45, 30, null), steady)).toBe('rest');
  });

  it('asks to take it easy after one low day', () => {
    expect(readinessAdvice(days(80, 80, 40), steady)).toBe('easy');
  });

  it('says so when well recovered', () => {
    expect(readinessAdvice(days(60, 75), steady)).toBe('good');
    expect(readinessAdvice(days(60), steady)).toBeNull();
  });
});
