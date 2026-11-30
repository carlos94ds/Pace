/**
 * Which planned trainings the dashboard asks about. Pure, so it is tested with fixed data.
 */
import {
  addDays,
  CHECKIN_LOOKBACK_DAYS,
  fromMinutes,
  toUtcDate,
  type IsoDate,
  type MissedReason,
  type PlannedTraining,
  type Sport,
} from '@pace/shared';

export interface SlotFact {
  id: string;
  weekday: number;
  startMinute: number;
  endMinute: number;
  sport: Sport;
  /** Local date and minute of the day the slot was added. */
  createdOn: IsoDate;
  createdMinute: number;
}

export interface AnswerFacts {
  /** Sessions that answer a planned training, keyed `${slotId}|${date}`. */
  sessions: Map<string, string>;
  missed: Map<string, MissedReason>;
}

export const answerKey = (slotId: string, date: IsoDate) => `${slotId}|${date}`;

/** Monday = 1 … Sunday = 7. */
export const weekdayOf = (date: IsoDate) => ((toUtcDate(date).getUTCDay() + 6) % 7) + 1;

/**
 * Planned trainings from `from` to `to` (both included). A slot only counts for a date when it
 * existed before that training ended: setting up a schedule at noon doesn't ask about the
 * morning's training. Dates after today are always upcoming.
 */
export function plannedTrainings(
  slots: SlotFact[],
  answers: AnswerFacts,
  range: { from: IsoDate; to: IsoDate },
  today: IsoDate,
  nowMinute: number,
): PlannedTraining[] {
  const result: PlannedTraining[] = [];
  for (let date = range.from; date <= range.to; date = addDays(date, 1)) {
    const weekday = weekdayOf(date);
    const daySlots = slots
      .filter(
        (s) =>
          s.weekday === weekday &&
          (s.createdOn < date || (s.createdOn === date && s.createdMinute < s.endMinute)),
      )
      .sort((a, b) => a.startMinute - b.startMinute);
    for (const slot of daySlots) {
      const key = answerKey(slot.id, date);
      const sessionId = answers.sessions.get(key) ?? null;
      const missedReason = answers.missed.get(key) ?? null;
      const ended = date < today || (date === today && nowMinute >= slot.endMinute);
      result.push({
        slotId: slot.id,
        date,
        start: fromMinutes(slot.startMinute),
        end: fromMinutes(slot.endMinute),
        sport: slot.sport,
        status: sessionId ? 'done' : missedReason ? 'missed' : ended ? 'due' : 'upcoming',
        sessionId,
        missedReason,
      });
    }
  }
  return result;
}

/** What the dashboard asks about: today and the days just before it. */
export const recentRange = (today: IsoDate) => ({
  from: addDays(today, -CHECKIN_LOOKBACK_DAYS),
  to: today,
});
