import { fromUtcDate, toUtcDate, type DayLog, type DayLogInput, type IsoDate } from '@pace/shared';
import type { Prisma } from '../../generated/prisma/client';

type Db = Pick<Prisma.TransactionClient, 'dayLog'>;

/** One answer per day: the latest one wins, from the morning question or a check-in. */
export async function saveDayLog(db: Db, userId: string, date: IsoDate, input: DayLogInput) {
  const data = {
    sleep: input.sleep,
    sleepReason: input.sleepReason,
    sleepMinutes: input.sleepHours === null ? null : Math.round(input.sleepHours * 60),
  };
  await db.dayLog.upsert({
    where: { userId_date: { userId, date: toUtcDate(date) } },
    update: data,
    create: { ...data, userId, date: toUtcDate(date) },
  });
}

export const dayLogSelect = {
  date: true,
  sleep: true,
  sleepReason: true,
  sleepMinutes: true,
} as const;

export function toDayLog(row: {
  date: Date;
  sleep: number | null;
  sleepReason: string | null;
  sleepMinutes: number | null;
}): DayLog {
  return {
    date: fromUtcDate(row.date),
    sleep: row.sleep,
    sleepReason: row.sleepReason,
    sleepHours: row.sleepMinutes === null ? null : row.sleepMinutes / 60,
  };
}
