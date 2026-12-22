/**
 * The recovery card on the home page, built from plain data so it is tested with fixed days.
 */
import {
  addDays,
  readinessAdvice,
  recoveryScore,
  taperAdvice,
  trainingLoad,
  READINESS_DAYS,
  type IsoDate,
  type Readiness,
  type RecoveryDay,
} from '@pace/shared';

export interface ReadinessFacts {
  today: IsoDate;
  /** Sessions of the last five weeks, in the order they were logged. */
  sessions: {
    date: IsoDate;
    durationMinutes: number;
    energy: number | null;
    body: number | null;
    sleep: number | null;
    sleepMinutes: number | null;
  }[];
  /** How the body felt after a missed last training. */
  missed: { date: IsoDate; body: number | null }[];
  days: { date: IsoDate; sleep: number | null; sleepHours: number | null }[];
  competition: { id: string; name: string; date: IsoDate } | null;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export function buildReadiness(f: ReadinessFacts): Readiness {
  const days: RecoveryDay[] = [];
  for (let i = READINESS_DAYS - 1; i >= 0; i--) {
    const date = addDays(f.today, -i);
    const sessions = f.sessions.filter((s) => s.date === date);
    const log = f.days.find((d) => d.date === date);
    // The day log is the answer; older days only have it on a session.
    const sleep = log?.sleep ?? sessions.find((s) => s.sleep !== null)?.sleep ?? null;
    const withHours = sessions.find((s) => s.sleepMinutes !== null);
    const sleepHours = log?.sleepHours ?? (withHours ? withHours.sleepMinutes! / 60 : null);
    // The body at the end of the day: the last session that has it, else a missed training.
    const body =
      [...sessions].reverse().find((s) => s.body !== null)?.body ??
      f.missed.find((m) => m.date === date && m.body !== null)?.body ??
      null;
    const energies = sessions.flatMap((s) => (s.energy === null ? [] : [s.energy]));
    const energy = energies.length
      ? round1(energies.reduce((a, b) => a + b, 0) / energies.length)
      : null;
    const facts = { sleep, sleepHours, body, energy };
    days.push({ date, ...facts, score: recoveryScore(facts) });
  }
  const hours = days.slice(-7).flatMap((d) => (d.sleepHours === null ? [] : [d.sleepHours]));
  const load = trainingLoad(f.sessions, f.today);
  return {
    date: f.today,
    sleepToday: days.at(-1)!.sleep !== null,
    days,
    averageSleepHours: hours.length
      ? round1(hours.reduce((a, b) => a + b, 0) / hours.length)
      : null,
    load,
    advice: readinessAdvice(days, load),
    taper: taperAdvice(f.competition, f.today, load),
  };
}
