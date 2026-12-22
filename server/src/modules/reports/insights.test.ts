import { describe, expect, it } from 'vitest';
import type { SessionFact } from '../stats/metrics';
import { insights } from './insights';

let n = 0;
const s = (date: string, extra: Partial<SessionFact> = {}): SessionFact => ({
  id: String(n++),
  date,
  durationMinutes: 60,
  punctuality: 'on_time',
  sportId: 'mma',
  motivation: null,
  rating: 3,
  intensity: null,
  energy: 3,
  injured: false,
  injuryNote: null,
  injuryCause: null,
  ratingReason: null,
  energyReason: null,
  reflection: null,
  ...extra,
});

describe('insights', () => {
  it('says nothing without enough data', () => {
    expect(insights([s('2026-12-01', { sleep: 1, rating: 1 })], [])).toEqual([]);
  });

  it('links sleep to how the training went', () => {
    const sessions = [
      ...['2026-12-01', '2026-12-02', '2026-12-03'].map((d) => s(d, { sleep: 2, rating: 2 })),
      ...['2026-12-08', '2026-12-09', '2026-12-10'].map((d) => s(d, { sleep: 5, rating: 4 })),
    ];
    expect(insights(sessions, [])).toContainEqual({
      key: 'insightSleepRating',
      params: { bad: 2, good: 4 },
    });
  });

  it('links hours slept to energy, from the day log', () => {
    const short = ['2026-12-01', '2026-12-02', '2026-12-03'];
    const long = ['2026-12-08', '2026-12-09', '2026-12-10'];
    const sessions = [
      ...short.map((d) => s(d, { energy: 2 })),
      ...long.map((d) => s(d, { energy: 4 })),
    ];
    const days = [
      ...short.map((date) => ({ date, sleepHours: 5.5 })),
      ...long.map((date) => ({ date, sleepHours: 8 })),
    ];
    expect(insights(sessions, days)).toContainEqual({
      key: 'insightShortNightEnergy',
      params: { short: 2, long: 4 },
    });
  });

  it('compares the body on days with two trainings', () => {
    const doubles = ['2026-12-01', '2026-12-02', '2026-12-03'].flatMap((d) => [
      s(d),
      s(d, { body: 2 }),
    ]);
    const singles = ['2026-12-08', '2026-12-09', '2026-12-10'].map((d) => s(d, { body: 4 }));
    expect(insights([...doubles, ...singles], [])).toContainEqual({
      key: 'insightDoubleDays',
      params: { double: 2, single: 4 },
    });
  });

  it('names the weekday the user is late most', () => {
    // Three Mondays and one Wednesday.
    const late = ['2026-11-30', '2026-12-07', '2026-12-14', '2026-12-02'].map((d) =>
      s(d, { punctuality: 'late' }),
    );
    expect(insights(late, [])).toContainEqual({
      key: 'insightLateDay',
      params: { weekday: 1, count: 3, total: 4 },
    });
  });
});
