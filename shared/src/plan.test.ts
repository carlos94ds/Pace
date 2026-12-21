import { describe, expect, it } from 'vitest';
import { isLastOfDay } from './index';

// 2026-12-21 is a Monday.
const schedule = [
  { id: 'morning', weekday: 1, start: '07:00' },
  { id: 'noon', weekday: 1, start: '12:00' },
  { id: 'evening', weekday: 1, start: '19:00' },
  { id: 'tuesday', weekday: 2, start: '21:00' },
];

describe('isLastOfDay', () => {
  it('is only the last planned training of that weekday', () => {
    const at = (slotId: string, start: string) =>
      isLastOfDay(schedule, { slotId, date: '2026-12-21', start });
    expect(at('morning', '07:00')).toBe(false);
    expect(at('noon', '12:00')).toBe(false);
    expect(at('evening', '19:00')).toBe(true);
  });

  it("ignores other days' trainings", () => {
    expect(isLastOfDay(schedule, { slotId: 'tuesday', date: '2026-12-22', start: '21:00' })).toBe(
      true,
    );
  });
});
