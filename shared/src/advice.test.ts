import { describe, expect, it } from 'vitest';
import { buildAdvice, type AdviceInput } from './advice';

const input = (o: Partial<AdviceInput> = {}): AdviceInput => ({
  period: 'week',
  sessions: 4,
  conclusion: { summary: [], wentWell: [], improve: [] },
  ...o,
});

describe('buildAdvice', () => {
  it('asks to start again when nothing was trained', () => {
    const advice = buildAdvice(
      input({
        sessions: 0,
        conclusion: { summary: [], wentWell: [], improve: [{ key: 'setGoals' }] },
      }),
    );
    expect(advice.verdict).toBe('restart');
    expect(advice.score).toBeNull();
    expect(advice.actions.map((a) => a.key)).toEqual(['restart', 'setGoals', 'smallStart']);
  });

  it('builds on a period without anything to improve', () => {
    const advice = buildAdvice(
      input({
        conclusion: {
          summary: [],
          wentWell: [{ key: 'allGoals' }, { key: 'alwaysOnTime' }, { key: 'goodRatings' }],
          improve: [],
        },
        goals: { achieved: 3, total: 3 },
        attendancePct: 100,
      }),
    );
    expect(advice.verdict).toBe('strong');
    expect(advice.actions.map((a) => a.key)).toEqual(['progress', 'keepRoutine']);
    expect(advice.strengths).toHaveLength(3);
  });

  it('puts an injury first, a close competition next, and leaves out doubles', () => {
    const advice = buildAdvice(
      input({
        conclusion: {
          summary: [{ key: 'competitionSoon', params: { name: 'NK', days: 10 } }],
          wentWell: [],
          improve: [
            { key: 'lateSessions' },
            { key: 'missedOverslept' },
            { key: 'lowSleep' },
            { key: 'injuries', params: { count: 1 } },
            { key: 'missedInjury', params: { count: 1 } },
          ],
        },
      }),
    );
    expect(advice.actions.map((a) => a.key)).toEqual(['injury', 'competition', 'sleep', 'routine']);
    expect(advice.actions[1]?.params).toEqual({ name: 'NK', days: 10 });
    // Most urgent points first, at most three.
    expect(advice.weaknesses.map((l) => l.key)).toEqual(['injuries', 'missedInjury', 'lowSleep']);
    expect(advice.verdict).toBe('attention');
  });

  it('ignores a competition that is still far away', () => {
    const advice = buildAdvice(
      input({
        conclusion: {
          summary: [{ key: 'competitionSoon', params: { name: 'NK', days: 60 } }],
          wentWell: [{ key: 'daysUp' }],
          improve: [{ key: 'lateSessions' }],
        },
      }),
    );
    expect(advice.actions.map((a) => a.key)).toEqual(['routine', 'keepRoutine']);
    expect(advice.verdict).toBe('good');
  });

  it('keeps the score between 0 and 100', () => {
    const many = Array.from({ length: 20 }, () => ({ key: 'injuries' }));
    expect(
      buildAdvice(input({ conclusion: { summary: [], wentWell: [], improve: many } })).score,
    ).toBe(0);
    const good = Array.from({ length: 20 }, () => ({ key: 'daysUp' }));
    expect(
      buildAdvice(input({ conclusion: { summary: [], wentWell: good, improve: [] } })).score,
    ).toBe(100);
  });
});
