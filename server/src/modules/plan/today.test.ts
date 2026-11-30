import type { Sport } from '@pace/shared';
import { describe, expect, it } from 'vitest';
import { answerKey, plannedTrainings, recentRange, weekdayOf, type SlotFact } from './today';

const mma: Sport = { id: 'mma', slug: 'mma', name: 'MMA', color: '#C2413A' };
// Wednesday 25 November 2026.
const TODAY = '2026-11-25';
const slot = (o: Partial<SlotFact>): SlotFact => ({
  id: 'a',
  weekday: 3,
  startMinute: 9 * 60,
  endMinute: 10 * 60,
  sport: mma,
  createdOn: '2026-11-01',
  createdMinute: 0,
  ...o,
});
const none = { sessions: new Map(), missed: new Map() };

describe('planned trainings', () => {
  it('knows the weekday of a date', () => {
    expect(weekdayOf(TODAY)).toBe(3);
    expect(weekdayOf('2026-11-23')).toBe(1);
    expect(weekdayOf('2026-11-29')).toBe(7);
  });

  it('asks only after the training has ended', () => {
    const before = plannedTrainings([slot({})], none, recentRange(TODAY), TODAY, 9 * 60 + 30);
    expect(before.map((p) => p.status)).toEqual(['upcoming']);
    const after = plannedTrainings([slot({})], none, recentRange(TODAY), TODAY, 10 * 60);
    expect(after.map((p) => p.status)).toEqual(['due']);
    expect(after[0]).toMatchObject({ date: TODAY, start: '09:00', end: '10:00' });
  });

  it('handles several trainings a day in order of time', () => {
    const result = plannedTrainings(
      [slot({ id: 'pm', startMinute: 18 * 60, endMinute: 19 * 60 }), slot({ id: 'am' })],
      none,
      recentRange(TODAY),
      TODAY,
      12 * 60,
    );
    expect(result.map((p) => [p.slotId, p.status])).toEqual([
      ['am', 'due'],
      ['pm', 'upcoming'],
    ]);
  });

  it('still asks about the last two days, and shows answers', () => {
    const slots = [slot({ id: 'mon', weekday: 1 }), slot({ id: 'tue', weekday: 2 })];
    const answers = {
      sessions: new Map([[answerKey('mon', '2026-11-23'), 'session-1']]),
      missed: new Map(),
    };
    const result = plannedTrainings(slots, answers, recentRange(TODAY), TODAY, 8 * 60);
    expect(result.map((p) => [p.date, p.status])).toEqual([
      ['2026-11-23', 'done'],
      ['2026-11-24', 'due'],
    ]);
    const missed = plannedTrainings(
      slots,
      { sessions: new Map(), missed: new Map([[answerKey('tue', '2026-11-24'), 'sick' as const]]) },
      recentRange(TODAY),
      TODAY,
      8 * 60,
    );
    expect(missed[1]).toMatchObject({ status: 'missed', missedReason: 'sick' });
  });

  it('marks later dates as upcoming, for the calendar', () => {
    const result = plannedTrainings(
      [slot({})],
      none,
      { from: TODAY, to: '2026-12-09' },
      TODAY,
      23 * 60,
    );
    expect(result.map((p) => [p.date, p.status])).toEqual([
      [TODAY, 'due'],
      ['2026-12-02', 'upcoming'],
      ['2026-12-09', 'upcoming'],
    ]);
  });

  it("doesn't ask about trainings from before the schedule existed", () => {
    // Set up today at 11:00: this morning's training isn't asked about, tonight's is.
    const slots = [
      slot({ id: 'am', createdOn: TODAY, createdMinute: 11 * 60 }),
      slot({
        id: 'pm',
        startMinute: 18 * 60,
        endMinute: 19 * 60,
        createdOn: TODAY,
        createdMinute: 11 * 60,
      }),
      slot({ id: 'mon', weekday: 1, createdOn: TODAY }),
    ];
    const result = plannedTrainings(slots, none, recentRange(TODAY), TODAY, 20 * 60);
    expect(result.map((p) => p.slotId)).toEqual(['pm']);
  });
});
