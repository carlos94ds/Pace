import { AlarmClock, Dumbbell, Flame, Timer, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDay, toHours } from '../training/format';
import { useStreaks } from './queries';

function Tile({
  icon: Icon,
  label,
  value,
  detail,
  hot,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  detail?: string;
  hot?: boolean;
}) {
  return (
    <div className="flex gap-3 rounded-xl bg-surface-2 p-3">
      <span
        className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${hot ? 'bg-accent-soft text-accent' : 'bg-surface text-muted'}`}
      >
        <Icon className="size-4" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <dt className="text-xs font-medium text-muted">{label}</dt>
        <dd className="tabular text-xl font-semibold tracking-tight">{value}</dd>
        {detail && <dd className="text-xs text-muted">{detail}</dd>}
      </div>
    </div>
  );
}

/**
 * The streaks on the home page: days trained in a row, trainings on time in a row, and the
 * trainings and hours since the day streak began.
 */
export function StreakCard() {
  const { t, i18n } = useTranslation();
  const { data } = useStreaks();
  if (!data) return null;
  const { days, onTime } = data;
  const lang = i18n.language;

  return (
    <section
      aria-labelledby="streaks-title"
      className="mb-6 rounded-2xl border border-border bg-surface p-5 sm:p-6"
    >
      <header className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="streaks-title" className="flex items-center gap-2 text-base font-semibold">
          <Flame
            className={`size-5 ${days.current ? 'text-accent' : 'text-muted'}`}
            aria-hidden="true"
          />
          {t('dashboard.streak.title')}
        </h2>
        <p className="text-sm text-muted">
          {days.current
            ? t('dashboard.streak.since', {
                date: formatDay(days.since!, lang, { day: 'numeric', month: 'long' }),
              })
            : t('dashboard.streak.start')}
        </p>
      </header>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile
          icon={Flame}
          hot={days.current > 0}
          label={t('dashboard.streak.days')}
          value={t('dashboard.streak.dayCount', { count: days.current })}
          detail={t('dashboard.streak.record', {
            value: t('dashboard.streak.dayCount', { count: days.longest }),
          })}
        />
        <Tile
          icon={AlarmClock}
          hot={onTime.current > 0}
          label={t('dashboard.streak.onTime')}
          value={t('dashboard.streak.sessionCount', { count: onTime.current })}
          detail={t('dashboard.streak.record', {
            value: t('dashboard.streak.sessionCount', { count: onTime.longest }),
          })}
        />
        <Tile
          icon={Dumbbell}
          hot={days.sessions > 0}
          label={t('dashboard.streak.sessions')}
          value={String(days.sessions)}
        />
        <Tile
          icon={Timer}
          hot={days.minutes > 0}
          label={t('dashboard.streak.hours')}
          value={t('training.stats.hoursShort', { value: toHours(days.minutes, lang) })}
        />
      </dl>
      <p className="mt-3 text-xs text-muted">{t('dashboard.streak.hint')}</p>
    </section>
  );
}
