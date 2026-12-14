import { addDays, toMinutes, WEEKDAYS, type ScheduleInput, type ScheduleSlot } from '@pace/shared';
import { Moon, Plus, Trash2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { Disclosure } from '../../components/Disclosure';
import { useTranslation } from 'react-i18next';
import { formatDay } from '../training/format';
import { sportName } from '../profile/sports';
import { SportOptions, type PlanSports } from './sports';

/** A slot being edited; `key` keeps React rows stable before the slot has an id. */
export interface SlotDraft {
  key: string;
  id?: string;
  weekday: number;
  start: string;
  end: string;
  sportId: string;
}

let nextKey = 0;
const newKey = () => `new-${nextKey++}`;

export const toDrafts = (slots: ScheduleSlot[]): SlotDraft[] =>
  slots.map((s) => ({
    key: s.id,
    id: s.id,
    weekday: s.weekday,
    start: s.start,
    end: s.end,
    sportId: s.sport.id,
  }));

export const toScheduleInput = (drafts: SlotDraft[]): ScheduleInput => ({
  slots: drafts.map(({ id, weekday, start, end, sportId }) => ({
    ...(id && { id }),
    weekday,
    start,
    end,
    sportId,
  })),
});

/** Monday 1 January 2024 is a known Monday; only the weekday name is used. */
export const weekdayName = (weekday: number, lang: string, style: 'long' | 'short' = 'long') =>
  formatDay(addDays('2024-01-01', weekday - 1), lang, { weekday: style });

/** Error codes per draft key: end before start, or overlapping another training that day. */
export function scheduleErrors(drafts: SlotDraft[]): Record<string, 'before_start' | 'overlaps'> {
  const errors: Record<string, 'before_start' | 'overlaps'> = {};
  for (const weekday of WEEKDAYS) {
    const day = drafts
      .filter((d) => d.weekday === weekday)
      .sort((a, b) => toMinutes(a.start) - toMinutes(b.start));
    day.forEach((d, i) => {
      if (toMinutes(d.start) >= toMinutes(d.end)) errors[d.key] = 'before_start';
      else if (i > 0 && toMinutes(d.start) < toMinutes(day[i - 1]!.end)) errors[d.key] = 'overlaps';
    });
  }
  return errors;
}

interface ScheduleEditorProps {
  value: SlotDraft[];
  onChange: (value: SlotDraft[]) => void;
  /** Sports to choose from; the user's own sports first. */
  sports: PlanSports;
  showErrors?: boolean;
  /** Each day folds open on a tap (plan page); the setup shows every day open. */
  collapsible?: boolean;
}

/**
 * The user's training week: per day either a rest day or one or more trainings, each with a
 * sport and a start and end time.
 */
export function ScheduleEditor({
  value,
  onChange,
  sports,
  showErrors,
  collapsible = false,
}: ScheduleEditorProps) {
  const { t, i18n } = useTranslation();
  const errors = showErrors ? scheduleErrors(value) : {};

  function add(weekday: number) {
    const day = value.filter((d) => d.weekday === weekday);
    const last = day
      .map((d) => d.end)
      .sort()
      .at(-1);
    // A second training starts an hour after the first ends (as a guess the user can change).
    const startMinutes = last ? Math.min(toMinutes(last) + 60, 22 * 60) : 18 * 60;
    const time = (m: number) =>
      `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    onChange([
      ...value,
      {
        key: newKey(),
        weekday,
        start: time(startMinutes),
        end: time(Math.min(startMinutes + 90, 23 * 60 + 59)),
        sportId: day.at(-1)?.sportId ?? sports.all[0]?.id ?? '',
      },
    ]);
  }

  const update = (key: string, patch: Partial<SlotDraft>) =>
    onChange(value.map((d) => (d.key === key ? { ...d, ...patch } : d)));
  const remove = (key: string) => onChange(value.filter((d) => d.key !== key));
  const setRest = (weekday: number) => onChange(value.filter((d) => d.weekday !== weekday));
  const sportOf = (id: string) => sports.all.find((s) => s.id === id);
  const daySummary = (day: SlotDraft[], rest: boolean): ReactNode =>
    rest ? (
      <span className="inline-flex items-center gap-1.5">
        <Moon className="size-3.5" aria-hidden="true" />
        {t('plan.schedule.restDay')}
      </span>
    ) : (
      <span className="flex flex-wrap gap-x-3 gap-y-0.5">
        {day.map((slot) => {
          const sport = sportOf(slot.sportId);
          return (
            <span key={slot.key} className="inline-flex items-center gap-1.5">
              <span
                className="size-2 rounded-full"
                style={{ backgroundColor: sport?.color }}
                aria-hidden="true"
              />
              <span className="tabular">
                {slot.start}–{slot.end}
              </span>
              {sport && sportName(t, sport)}
            </span>
          );
        })}
      </span>
    );

  return (
    <ul className="flex flex-col divide-y divide-border rounded-xl border border-border">
      {WEEKDAYS.map((weekday) => {
        const day = value
          .filter((d) => d.weekday === weekday)
          .sort((a, b) => a.start.localeCompare(b.start));
        const rest = day.length === 0;
        const name = weekdayName(weekday, i18n.language);
        const content = (
          <>
            <div className="flex items-center justify-between gap-3">
              {!collapsible && <span className="font-medium capitalize">{name}</span>}
              <div
                className="inline-flex rounded-lg bg-surface-2 p-0.5 text-xs font-medium"
                role="group"
                aria-label={name}
              >
                <button
                  type="button"
                  aria-pressed={!rest}
                  onClick={() => rest && add(weekday)}
                  className={`rounded-md px-2.5 py-1 ${!rest ? 'bg-accent-soft text-accent' : 'text-muted hover:text-text'}`}
                >
                  {t('plan.schedule.training')}
                </button>
                <button
                  type="button"
                  aria-pressed={rest}
                  onClick={() => setRest(weekday)}
                  className={`rounded-md px-2.5 py-1 ${rest ? 'bg-accent-soft text-accent' : 'text-muted hover:text-text'}`}
                >
                  {t('plan.schedule.rest')}
                </button>
              </div>
            </div>

            {rest ? (
              <p className="inline-flex items-center gap-2 text-sm text-muted">
                <Moon className="size-4" aria-hidden="true" />
                {t('plan.schedule.restDay')}
              </p>
            ) : (
              <>
                {day.map((slot, index) => (
                  <div key={slot.key} className="flex flex-col gap-1">
                    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2 sm:grid-cols-[1fr_auto_auto_auto]">
                      <label className="col-span-2 flex flex-col gap-1 text-xs text-muted sm:col-span-1">
                        {t('plan.schedule.sessionLabel', { number: index + 1 })}
                        <select
                          value={slot.sportId}
                          onChange={(e) => update(slot.key, { sportId: e.target.value })}
                          className="h-10 rounded-lg border border-border bg-surface px-2 text-sm text-text focus-visible:outline-2 focus-visible:outline-accent"
                        >
                          <SportOptions sports={sports} />
                        </select>
                      </label>
                      <div className="flex min-w-0 items-end gap-2">
                        <label className="flex min-w-0 flex-1 flex-col gap-1 text-xs text-muted">
                          {t('plan.schedule.from')}
                          <input
                            type="time"
                            value={slot.start}
                            onChange={(e) =>
                              e.target.value && update(slot.key, { start: e.target.value })
                            }
                            className="tabular h-10 w-full min-w-0 rounded-lg border border-border bg-surface px-2 text-sm text-text focus-visible:outline-2 focus-visible:outline-accent"
                          />
                        </label>
                        <label className="flex min-w-0 flex-1 flex-col gap-1 text-xs text-muted">
                          {t('plan.schedule.until')}
                          <input
                            type="time"
                            value={slot.end}
                            onChange={(e) =>
                              e.target.value && update(slot.key, { end: e.target.value })
                            }
                            className={`tabular h-10 w-full min-w-0 rounded-lg border bg-surface px-2 text-sm text-text focus-visible:outline-2 focus-visible:outline-accent ${errors[slot.key] ? 'border-danger' : 'border-border'}`}
                          />
                        </label>
                      </div>
                      <button
                        type="button"
                        onClick={() => remove(slot.key)}
                        className="h-10 rounded-lg px-2 text-muted hover:bg-surface-2 hover:text-danger"
                        aria-label={t('plan.schedule.remove')}
                        title={t('plan.schedule.remove')}
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </button>
                    </div>
                    {errors[slot.key] && (
                      <p className="text-xs text-danger">
                        {t(`plan.schedule.errors.${errors[slot.key]}`)}
                      </p>
                    )}
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => add(weekday)}
                  className="inline-flex items-center gap-1.5 self-start rounded-md text-sm font-medium text-accent hover:underline"
                >
                  <Plus className="size-4" aria-hidden="true" />
                  {t('plan.schedule.addSession')}
                </button>
              </>
            )}
          </>
        );
        if (!collapsible)
          return (
            <li key={weekday} className="flex flex-col gap-3 px-4 py-3">
              {content}
            </li>
          );
        return (
          <li key={weekday}>
            <Disclosure
              title={<span className="capitalize">{name}</span>}
              summary={daySummary(day, rest)}
              forceOpen={day.some((d) => errors[d.key])}
              headerClassName="rounded-none px-4 py-3"
              bodyClassName="flex flex-col gap-3 px-4 pb-4"
            >
              {content}
            </Disclosure>
          </li>
        );
      })}
    </ul>
  );
}
