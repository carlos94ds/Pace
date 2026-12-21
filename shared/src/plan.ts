import { z } from 'zod';
import { toUtcDate, type IsoDate } from './dates';
import type { Sport } from './profile';
import { isoDateSchema, REASON_MAX, scoreSchema } from './training';
import { WEIGHT_MAX, WEIGHT_MIN } from './weights';

/** Monday = 1 … Sunday = 7, like `localNow().weekday`. */
export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;
export type Weekday = (typeof WEEKDAYS)[number];

/** A week can hold this many planned trainings (six a day). */
export const MAX_SLOTS = 42;
export const MAX_TECHNIQUES = 100;
export const TECHNIQUE_NAME_MAX = 80;
export const MAX_REPS = 1000;
export const COMPETITION_NAME_MAX = 100;
export const MISSED_NOTE_MAX = 500;
/** Planned trainings this many days back are still asked about. */
export const CHECKIN_LOOKBACK_DAYS = 2;

/** A local time of day, "HH:MM" (24-hour). */
export const timeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'invalid_time' });

export const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export const fromMinutes = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

export const scheduleSlotInputSchema = z
  .object({
    /** Present for a slot that already exists, so check-ins stay linked to it. */
    id: z.uuid().optional(),
    weekday: z.number().int().min(1).max(7),
    start: timeSchema,
    end: timeSchema,
    sportId: z.uuid(),
  })
  .refine((s) => toMinutes(s.start) < toMinutes(s.end), {
    message: 'before_start',
    path: ['end'],
  });
export type ScheduleSlotInput = z.infer<typeof scheduleSlotInputSchema>;

/** The whole week at once: slots left out are removed. */
export const scheduleInputSchema = z.object({
  slots: z.array(scheduleSlotInputSchema).max(MAX_SLOTS),
});
export type ScheduleInput = z.infer<typeof scheduleInputSchema>;

export const techniqueInputSchema = z.object({
  id: z.uuid().optional(),
  sportId: z.uuid(),
  name: z.string().trim().min(2).max(TECHNIQUE_NAME_MAX),
  /** How often per training; null when the user only wants to tick it off. */
  target: z.number().int().min(1).max(MAX_REPS).nullable(),
});
export type TechniqueInput = z.infer<typeof techniqueInputSchema>;

/** Every list at once, in order: items left out are removed. */
export const techniquesInputSchema = z.object({
  items: z.array(techniqueInputSchema).max(MAX_TECHNIQUES),
});

/** One technique added on the fly, e.g. during a check-in. */
export const newTechniqueInputSchema = z.object({
  sportId: z.uuid(),
  name: z.string().trim().min(2).max(TECHNIQUE_NAME_MAX),
});
export type NewTechniqueInput = z.infer<typeof newTechniqueInputSchema>;

/** Reps counted later from the overview, on a given day; negative takes some off. */
export const techniqueEntryInputSchema = z.object({
  date: isoDateSchema,
  reps: z
    .number()
    .int()
    .min(-MAX_REPS)
    .max(MAX_REPS)
    .refine((n) => n !== 0, 'zero'),
});
export type TechniqueEntryInput = z.infer<typeof techniqueEntryInputSchema>;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .default(null)
    .transform((v) => (v ? v : null));

const kgSchema = z
  .number()
  .min(WEIGHT_MIN)
  .max(WEIGHT_MAX)
  .transform((v) => Math.round(v * 10) / 10);

export const competitionInputSchema = z.object({
  name: z.string().trim().min(2).max(COMPETITION_NAME_MAX),
  date: isoDateSchema,
  sportId: z.uuid().nullable(),
  kind: optionalText(COMPETITION_NAME_MAX),
  weightClassKg: kgSchema.nullable().default(null),
});
export type CompetitionInput = z.infer<typeof competitionInputSchema>;
export type CompetitionInputValues = z.input<typeof competitionInputSchema>;

export const weightCutInputSchema = z
  .object({
    startKg: kgSchema,
    targetKg: kgSchema,
    deadline: isoDateSchema,
    competitionId: z.uuid().nullable().default(null),
  })
  .refine((c) => c.targetKg < c.startKg, { message: 'not_lower', path: ['targetKg'] });
export type WeightCutInput = z.infer<typeof weightCutInputSchema>;

/** In the order they are offered: the most common first. */
export const MISSED_REASONS = ['injury', 'overslept', 'no_motivation', 'sick', 'other'] as const;
export const missedReasonSchema = z.enum(MISSED_REASONS);
export type MissedReason = z.infer<typeof missedReasonSchema>;

export const missedInputSchema = z.object({
  date: isoDateSchema,
  slotId: z.uuid(),
  reason: missedReasonSchema,
  note: optionalText(MISSED_NOTE_MAX),
  /** How the body feels, asked when this was the day's last planned training. */
  body: scoreSchema.nullable().default(null),
  bodyReason: optionalText(REASON_MAX),
});
export type MissedInput = z.infer<typeof missedInputSchema>;

export interface ScheduleSlot {
  id: string;
  weekday: Weekday;
  start: string;
  end: string;
  sport: Sport;
}

export interface Technique {
  id: string;
  sportId: string;
  name: string;
  target: number | null;
  /** How often it was done over all trainings so far. */
  total: number;
}

export interface Competition {
  id: string;
  name: string;
  date: IsoDate;
  sport: Sport | null;
  kind: string | null;
  weightClassKg: number | null;
}

export interface WeightCut {
  id: string;
  startKg: number;
  targetKg: number;
  startedOn: IsoDate;
  deadline: IsoDate;
  competitionId: string | null;
  /** The latest weight measurement, if any was logged since the cut started. */
  currentKg: number | null;
  currentOn: IsoDate | null;
}

export interface Plan {
  onboarded: boolean;
  schedule: ScheduleSlot[];
  techniques: Technique[];
  /** Today and later, soonest first. */
  competitions: Competition[];
  weightCut: WeightCut | null;
}

/**
 * Whether a planned training is the last one of its day: no other slot on that weekday starts
 * later. Sleep is asked at the day's first training, the body after the last one (done or
 * missed), so a day with three trainings doesn't ask the same thing three times.
 */
export function isLastOfDay(
  schedule: Pick<ScheduleSlot, 'id' | 'weekday' | 'start'>[],
  planned: { slotId: string; date: IsoDate; start: string },
): boolean {
  const weekday = ((toUtcDate(planned.date).getUTCDay() + 6) % 7) + 1;
  return !schedule.some(
    (s) =>
      s.id !== planned.slotId &&
      s.weekday === weekday &&
      toMinutes(s.start) > toMinutes(planned.start),
  );
}

export type PlannedStatus = 'upcoming' | 'due' | 'done' | 'missed';

/** One planned training on a specific date. */
export interface PlannedTraining {
  slotId: string;
  date: IsoDate;
  start: string;
  end: string;
  sport: Sport;
  /** due: it has ended and the user hasn't said yet whether they went. */
  status: PlannedStatus;
  sessionId: string | null;
  missedReason: MissedReason | null;
}

/** What the dashboard asks and shows today. */
export interface Today {
  date: IsoDate;
  hasSchedule: boolean;
  /** Nothing planned today while the user does have a schedule. */
  restDay: boolean;
  /** Everything planned today, in order of time. */
  today: PlannedTraining[];
  /** Ended trainings (today and the days before) the user hasn't answered yet. */
  due: PlannedTraining[];
  nextCompetition: Competition | null;
  weightCut: WeightCut | null;
}
