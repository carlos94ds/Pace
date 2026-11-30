import {
  addMonths,
  endOfMonth,
  localNow,
  startOfMonth,
  todayIn,
  toUtcDate,
  addDays,
  type IsoDate,
  type ReportPeriod,
} from '@pace/shared';
import type { AppContext } from '../../context';
import { Prisma } from '../../generated/prisma/client';
import { toDb } from '../../lib/enums';
import { withDeadlockRetry } from '../../lib/transactions';
import { loadSessions } from '../stats/load';
import { buildPeriodReport } from './build-period';
import { REPORT_HOUR } from './generate';
import { loadPlanFacts } from './plan-facts';

export interface PeriodRange {
  start: IsoDate;
  end: IsoDate;
  previousStart: IsoDate;
  previousEnd: IsoDate;
}

export function periodRange(period: ReportPeriod, start: IsoDate): PeriodRange {
  if (period === 'month') {
    const previousStart = addMonths(start, -1);
    return { start, end: endOfMonth(start), previousStart, previousEnd: endOfMonth(previousStart) };
  }
  const year = Number(start.slice(0, 4));
  return {
    start,
    end: `${year}-12-31`,
    previousStart: `${year - 1}-01-01`,
    previousEnd: `${year - 1}-12-31`,
  };
}

/**
 * The most recent month or year whose report is due: on its last day from 18:00 local time
 * (like the weekly report on Sunday), otherwise the one before.
 */
export function duePeriodStart(period: ReportPeriod, timezone: string, now = new Date()): IsoDate {
  const local = localNow(timezone, now);
  const evening = local.hour >= REPORT_HOUR;
  if (period === 'month') {
    const thisMonth = startOfMonth(local.date);
    return local.date === endOfMonth(local.date) && evening ? thisMonth : addMonths(thisMonth, -1);
  }
  const year = Number(local.date.slice(0, 4));
  return local.date.endsWith('-12-31') && evening ? `${year}-01-01` : `${year - 1}-01-01`;
}

/** Creates one report. Returns false when it already existed (safe to call twice). */
export async function generatePeriodReport(
  ctx: Pick<AppContext, 'prisma'>,
  userId: string,
  period: ReportPeriod,
  start: IsoDate,
  timezone: string,
): Promise<boolean> {
  const { prisma } = ctx;
  const range = periodRange(period, start);
  const [data, plan, prefs] = await Promise.all([
    loadSessions(prisma, userId, range.previousStart, range.end),
    loadPlanFacts(prisma, userId, range.previousStart, range.end, (d) => todayIn(timezone, d)),
    prisma.userPreferences.findUnique({ where: { userId }, select: { notifyWeeklyReport: true } }),
  ]);
  const content = buildPeriodReport({
    period,
    ...range,
    sessions: data.sessions,
    sports: data.sports,
    plan,
  });
  try {
    await withDeadlockRetry(() =>
      prisma.$transaction(async (tx) => {
        await tx.periodReport.create({
          data: {
            userId,
            period: toDb<'MONTH' | 'YEAR'>(period),
            periodStart: toUtcDate(start),
            timezone,
            content: content as unknown as Prisma.InputJsonValue,
          },
        });
        // Same setting as the weekly report: "tell me when a report is ready".
        if (prefs?.notifyWeeklyReport !== false) {
          await tx.notification.create({
            data: {
              userId,
              type: 'WEEKLY_REPORT',
              payload: {
                key: period === 'month' ? 'monthlyReport' : 'yearlyReport',
                params: { start },
                link: `/reports/${period}/${start}`,
              },
            },
          });
        }
      }),
    );
    return true;
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') return false;
    throw err;
  }
}

/** Run by the scheduler: every monthly and yearly report that is due and doesn't exist yet. */
export async function generateDuePeriodReports(ctx: AppContext, now = new Date(), batch = 200) {
  const { prisma } = ctx;
  const zones = await prisma.userProfile.groupBy({ by: ['timezone'] });
  let created = 0;
  for (const period of ['month', 'year'] as const) {
    for (const { timezone } of zones) {
      const start = duePeriodStart(period, timezone, now);
      const { end } = periodRange(period, start);
      const users = await prisma.user.findMany({
        where: {
          profile: { timezone },
          // Accounts created after the period can't have a report for it.
          createdAt: { lt: toUtcDate(addDays(end, 2)) },
          periodReports: {
            none: { period: toDb<'MONTH' | 'YEAR'>(period), periodStart: toUtcDate(start) },
          },
        },
        select: { id: true, createdAt: true },
        take: batch,
      });
      for (const user of users) {
        if (todayIn(timezone, user.createdAt) > end) continue;
        try {
          if (await generatePeriodReport(ctx, user.id, period, start, timezone)) created++;
        } catch (err) {
          ctx.logger.error({ err, userId: user.id, period }, 'Period report failed');
        }
      }
    }
  }
  return created;
}
