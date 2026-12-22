/**
 * Patterns in the user's own answers over the last weeks. Like the conclusion, a line is only
 * said with enough data behind it: at least three trainings on each side and a real difference.
 */
import type { IsoDate, ReportLine } from '@pace/shared';
import type { SessionFact } from '../stats/metrics';

/** Weeks of history the patterns look at, the report's week included. */
export const INSIGHT_WEEKS = 8;
const MIN_EACH = 3;
/** Half a point on a 1–5 scale is the smallest difference worth telling. */
const MIN_DIFF = 0.5;
const SHORT_NIGHT = 6.5;
const LONG_NIGHT = 7.5;

const avg = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
const round1 = (n: number) => Math.round(n * 10) / 10;
const weekdayOf = (date: IsoDate) => ((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;

/** Compares a score between two groups; a line only when both are big enough and differ. */
function compare(
  low: number[],
  high: number[],
  key: string,
  names: [string, string],
): ReportLine | null {
  if (low.length < MIN_EACH || high.length < MIN_EACH) return null;
  const a = round1(avg(low));
  const b = round1(avg(high));
  if (Math.abs(b - a) < MIN_DIFF) return null;
  return { key, params: { [names[0]]: a, [names[1]]: b } };
}

export function insights(
  sessions: SessionFact[],
  days: { date: IsoDate; sleepHours: number | null }[],
): ReportLine[] {
  const lines: ReportLine[] = [];
  const hoursOn = (s: SessionFact) =>
    days.find((d) => d.date === s.date)?.sleepHours ??
    (s.sleepMinutes != null ? s.sleepMinutes / 60 : null);

  // Sleep against how the training went.
  const sleepRating = compare(
    sessions.filter((s) => s.sleep != null && s.sleep <= 2).map((s) => s.rating),
    sessions.filter((s) => s.sleep != null && s.sleep >= 4).map((s) => s.rating),
    'insightSleepRating',
    ['bad', 'good'],
  );
  if (sleepRating) lines.push(sleepRating);

  // Hours slept against energy.
  const withEnergy = sessions.filter((s) => s.energy !== null);
  const shortNight = compare(
    withEnergy.filter((s) => (hoursOn(s) ?? Infinity) < SHORT_NIGHT).map((s) => s.energy!),
    withEnergy.filter((s) => (hoursOn(s) ?? -Infinity) >= LONG_NIGHT).map((s) => s.energy!),
    'insightShortNightEnergy',
    ['short', 'long'],
  );
  if (shortNight) lines.push(shortNight);

  // Days with more than one training against single days: how the body felt at the end.
  const perDay = new Map<IsoDate, SessionFact[]>();
  for (const s of sessions) perDay.set(s.date, [...(perDay.get(s.date) ?? []), s]);
  const bodyOf = (list: SessionFact[]) =>
    [...list].reverse().find((s) => s.body != null)?.body ?? null;
  const groups = [...perDay.values()];
  const bodies = (double: boolean) =>
    groups
      .filter((l) => l.length > 1 === double)
      .flatMap((l) => {
        const b = bodyOf(l);
        return b === null ? [] : [b];
      });
  const doubleDays = compare(bodies(true), bodies(false), 'insightDoubleDays', [
    'double',
    'single',
  ]);
  if (doubleDays) lines.push(doubleDays);

  // The weekday the user is late most often.
  const late = sessions.filter((s) => s.punctuality === 'late');
  if (late.length >= MIN_EACH) {
    const byDay = new Map<number, number>();
    for (const s of late) byDay.set(weekdayOf(s.date), (byDay.get(weekdayOf(s.date)) ?? 0) + 1);
    const [weekday, count] = [...byDay.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]!;
    if (count >= 2 && count / late.length >= 0.4) {
      lines.push({ key: 'insightLateDay', params: { weekday, count, total: late.length } });
    }
  }
  return lines;
}
