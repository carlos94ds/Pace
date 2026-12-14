import { todayIn, type Sport, type Technique } from '@pace/shared';
import { Minus, Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Disclosure } from '../../components/Disclosure';
import { apiFieldErrors, formMessage } from '../../lib/forms';
import { useCurrentUser } from '../auth/session';
import { sportName } from '../profile/sports';
import { useAddTechniqueEntry } from './queries';
import { usePlanSports } from './sports';

/** Taps are gathered for a moment and saved as one entry. */
const SAVE_AFTER_MS = 900;

/**
 * How often each technique was done over all trainings, per sport, most done first. The
 * counts can be changed here too, for something forgotten in a check-in. Weekly, monthly and
 * yearly numbers are in the reports.
 */
export function TechniqueOverview({ techniques }: { techniques: Technique[] }) {
  const { t } = useTranslation();
  const me = useCurrentUser();
  const sports = usePlanSports().all;
  const today = todayIn(me.profile.timezone);
  const [date, setDate] = useState(today);
  // Most done first, fixed when the page opens, so rows don't jump while tapping.
  const [order] = useState(() =>
    [...techniques]
      .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name))
      .map((x) => x.id),
  );
  const rank = (id: string) => {
    const i = order.indexOf(id);
    return i === -1 ? order.length : i;
  };

  if (!techniques.length)
    return <p className="text-sm text-muted">{t('plan.techniques.overviewEmpty')}</p>;

  const groups = sports
    .map((sport) => ({
      sport,
      items: techniques
        .filter((x) => x.sportId === sport.id)
        .sort((a, b) => rank(a.id) - rank(b.id)),
    }))
    .filter((g) => g.items.length > 0);

  return (
    <div className="flex flex-col gap-3">
      <label className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
        <span className="font-medium">{t('plan.techniques.countFor')}</span>
        <input
          type="date"
          value={date}
          max={today}
          onChange={(e) =>
            setDate(e.target.value && e.target.value <= today ? e.target.value : today)
          }
          className="h-10 rounded-lg border border-border bg-surface px-3 text-sm focus-visible:outline-2 focus-visible:outline-accent"
        />
        <span className="w-full text-xs text-muted">{t('plan.techniques.countHint')}</span>
      </label>
      {groups.map(({ sport, items }) => {
        const max = Math.max(1, ...items.map((x) => x.total));
        const sum = items.reduce((n, x) => n + x.total, 0);
        return (
          <Disclosure
            key={sport.id}
            className="rounded-xl border border-border"
            title={
              <span className="flex items-center gap-2">
                <span
                  className="size-2.5 rounded-full"
                  style={{ backgroundColor: sport.color }}
                  aria-hidden="true"
                />
                {sportName(t, sport)}
              </span>
            }
            summary={`${t('plan.techniques.count', { count: items.length })} · ${t('plan.techniques.sportTotal', { count: sum })}`}
          >
            <ul className="flex flex-col gap-3">
              {items.map((x) => (
                <CounterRow key={x.id} technique={x} sport={sport} max={max} date={date} />
              ))}
            </ul>
          </Disclosure>
        );
      })}
      <p className="text-xs text-muted">{t('plan.techniques.overviewReports')}</p>
    </div>
  );
}

function CounterRow({
  technique,
  sport,
  max,
  date,
}: {
  technique: Technique;
  sport: Sport;
  max: number;
  date: string;
}) {
  const { t } = useTranslation();
  const add = useAddTechniqueEntry();
  // Taps not saved yet; shown in the total at once.
  const [pending, setPending] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // The day the current taps are for, and how many there are.
  const batch = useRef({ reps: 0, date });

  function save() {
    clearTimeout(timer.current);
    const { reps, date: day } = batch.current;
    if (!reps) return;
    batch.current = { reps: 0, date };
    add.mutate(
      { id: technique.id, input: { date: day, reps } },
      {
        onSuccess: () => setPending((p) => p - reps),
        onError: (err) => {
          setPending((p) => p - reps);
          const field = Object.values(apiFieldErrors(err))[0];
          setError(field === 'below_zero' ? t('plan.techniques.belowZero') : formMessage(t, err));
        },
      },
    );
  }
  // Taps are saved before the day changes or the page closes.
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  });
  useEffect(() => () => saveRef.current(), []);
  useEffect(() => {
    if (batch.current.date !== date) saveRef.current();
    batch.current.date = date;
  }, [date]);

  const shown = technique.total + pending;
  function tap(step: number) {
    if (shown + step < 0) return;
    setError(null);
    setPending((p) => p + step);
    batch.current = { reps: batch.current.reps + step, date };
    clearTimeout(timer.current);
    timer.current = setTimeout(() => saveRef.current(), SAVE_AFTER_MS);
  }

  return (
    <li className="flex flex-col gap-1.5 text-sm">
      <div className="flex items-center gap-3">
        <span className="min-w-0 flex-1 truncate">{technique.name}</span>
        <button
          type="button"
          onClick={() => tap(-1)}
          disabled={shown === 0}
          className="flex size-8 items-center justify-center rounded-lg border border-border hover:bg-surface-2 disabled:opacity-40"
          aria-label={`${t('training.checkin.techniques.less')}: ${technique.name}`}
        >
          <Minus className="size-4" aria-hidden="true" />
        </button>
        <span
          className={`tabular min-w-10 text-center font-semibold ${shown ? '' : 'text-muted'}`}
          aria-live="polite"
        >
          {shown}×<span className="sr-only"> {t('plan.techniques.total', { count: shown })}</span>
        </span>
        <button
          type="button"
          onClick={() => tap(1)}
          className="flex size-8 items-center justify-center rounded-lg border border-border hover:bg-surface-2"
          aria-label={`${t('training.checkin.techniques.more')}: ${technique.name}`}
        >
          <Plus className="size-4" aria-hidden="true" />
        </button>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
        <div
          className="h-full rounded-full transition-[width]"
          style={{
            width: `${Math.min(100, (shown / Math.max(max, shown)) * 100)}%`,
            backgroundColor: sport.color,
          }}
        />
      </div>
      {error && <p className="text-xs text-danger">{error}</p>}
    </li>
  );
}
