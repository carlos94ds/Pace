import { toUtcDate } from '@pace/shared';

/** Monday = 1 … Sunday = 7, like the schedule's weekdays. */
export const weekdayOf = (date: string) => ((toUtcDate(date).getUTCDay() + 6) % 7) + 1;
