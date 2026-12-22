import {
  REASON_MAX,
  SCORES,
  asksReason,
  recoveryZone,
  type Readiness,
  type RecoveryDay,
  type RecoveryZone,
} from '@pace/shared';
import { Activity, BedDouble, HeartPulse, Pencil, Swords, TrendingUp } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '../../components/Alert';
import { Button } from '../../components/Button';
import { TextArea } from '../../components/Field';
import { formMessage } from '../../lib/forms';
import { formatDay, toHours } from '../training/format';
import { useReadiness, useSaveDayLog } from './queries';
import { SleepHours, formatSleepHours } from './SleepHours';

const ZONE_TEXT: Record<RecoveryZone, string> = {
  good: 'text-success',
  fair: 'text-warning',
  low: 'text-danger',
};
const ZONE_BAR: Record<RecoveryZone, string> = {
  good: 'bg-success',
  fair: 'bg-warning',
  low: 'bg-danger',
};

/**
 * Recovery on the home page. First thing in the day it asks how the night went (also on rest
 * days); after that it shows the recovery score, the last two weeks, the training load against
 * the usual week, and before a competition how to taper.
 */
export function RecoveryCard() {
  const { t } = useTranslation();
  const { data } = useReadiness();
  const [editing, setEditing] = useState(false);
  if (!data) return null;
  const today = data.days.at(-1)!;
  const asking = !data.sleepToday || editing;

  return (
    <section
      aria-labelledby="recovery-title"
      className="mb-6 rounded-2xl border border-border bg-surface p-5 sm:p-6"
    >
      <header className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 id="recovery-title" className="flex items-center gap-2 text-base font-semibold">
          <HeartPulse className="size-5 text-accent" aria-hidden="true" />
          {t('recovery.title')}
        </h2>
        {data.sleepToday && !editing && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-sm text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
          >
            <Pencil className="size-3.5" aria-hidden="true" />
            {t('recovery.changeSleep')}
          </button>
        )}
      </header>

      {asking ? (
        <SleepQuestion
          date={data.date}
          initial={editing ? today : null}
          onDone={() => setEditing(false)}
          onCancel={editing ? () => setEditing(false) : undefined}
        />
      ) : (
        <Overview data={data} />
      )}

      {data.taper && <TaperBlock data={data} />}
    </section>
  );
}

/** "How did you sleep?": hours (optional), a score and, when it stands out, why. */
function SleepQuestion({
  date,
  initial,
  onDone,
  onCancel,
}: {
  date: string;
  initial: RecoveryDay | null;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const { t } = useTranslation();
  const save = useSaveDayLog();
  const [sleep, setSleep] = useState<number | null>(initial?.sleep ?? null);
  const [hours, setHours] = useState<number | null>(initial?.sleepHours ?? null);
  const [reason, setReason] = useState('');

  function submit() {
    if (sleep === null) return;
    save.mutate(
      {
        date,
        input: {
          sleep,
          sleepHours: hours,
          sleepReason: asksReason(sleep) ? reason.trim() || null : null,
        },
      },
      { onSuccess: onDone },
    );
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      aria-label={t('recovery.sleepForm')}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div>
        <p className="text-lg font-semibold tracking-tight">
          {t('training.checkin.sleep.question')}
        </p>
        <p className="text-sm text-muted">{t('recovery.sleepHint')}</p>
      </div>
      <SleepHours value={hours} onChange={setHours} />
      <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
        {SCORES.map((score) => {
          const selected = sleep === score;
          return (
            <button
              key={score}
              type="button"
              aria-pressed={selected}
              onClick={() => setSleep(score)}
              className={`flex min-h-16 flex-col items-center justify-center gap-0.5 rounded-xl border px-1 py-2 text-center text-xs leading-tight font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-accent sm:gap-1 sm:px-3 sm:text-sm ${
                selected
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-border bg-surface hover:bg-surface-2'
              }`}
            >
              <span className="tabular text-lg font-semibold">{score}</span>
              <span>{t(`training.checkin.sleep.labels.${score}`)}</span>
            </button>
          );
        })}
      </div>
      {sleep !== null && asksReason(sleep) && (
        <TextArea
          label={t(`training.checkin.sleep.reason.${sleep > 3 ? 'good' : 'bad'}`)}
          placeholder={t(`training.checkin.sleep.reason.${sleep > 3 ? 'good' : 'bad'}Placeholder`)}
          value={reason}
          maxLength={REASON_MAX}
          rows={2}
          onChange={(e) => setReason(e.target.value)}
          hint={t('training.checkin.reasonHint')}
        />
      )}
      {save.error && <Alert>{formMessage(t, save.error)}</Alert>}
      <div className="flex gap-2">
        <Button type="submit" disabled={sleep === null || save.isPending}>
          {t('recovery.saveSleep')}
        </Button>
        {onCancel && (
          <Button variant="ghost" onClick={onCancel}>
            {t('common.cancel')}
          </Button>
        )}
      </div>
    </form>
  );
}

function Overview({ data }: { data: Readiness }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const today = data.days.at(-1)!;
  const latest = [...data.days].reverse().find((d) => d.score !== null);
  const zone = latest?.score != null ? recoveryZone(latest.score) : null;
  const { load } = data;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div>
          <p className="text-xs font-medium text-muted">{t('recovery.score')}</p>
          {latest?.score != null && zone ? (
            <p className="flex items-baseline gap-2">
              <span className={`tabular text-4xl font-semibold tracking-tight ${ZONE_TEXT[zone]}`}>
                {latest.score}
              </span>
              <span className="text-sm font-medium">{t(`recovery.zones.${zone}`)}</span>
            </p>
          ) : (
            <p className="text-sm text-muted">{t('recovery.noScore')}</p>
          )}
          {latest && latest.date !== today.date && (
            <p className="text-xs text-muted">
              {formatDay(latest.date, lang, { weekday: 'long', day: 'numeric', month: 'long' })}
            </p>
          )}
        </div>
        <History days={data.days} />
      </div>

      {data.advice && (
        <p
          className={`rounded-xl px-4 py-3 text-sm ${
            data.advice === 'good'
              ? 'bg-accent-soft'
              : data.advice === 'loadRising'
                ? 'bg-surface-2'
                : 'border border-danger/30 bg-danger/10'
          }`}
        >
          {t(`recovery.advice.${data.advice}`, {
            pct: load.ratio === null ? 0 : Math.round((load.ratio - 1) * 100),
          })}
        </p>
      )}

      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Fact
          icon={BedDouble}
          label={t('recovery.lastNight')}
          value={today.sleep === null ? '–' : t(`training.checkin.sleep.labels.${today.sleep}`)}
          detail={
            today.sleepHours === null
              ? undefined
              : t('recovery.hours.value', { value: formatSleepHours(today.sleepHours, lang) })
          }
        />
        <Fact
          icon={BedDouble}
          label={t('recovery.sleepAverage')}
          value={
            data.averageSleepHours === null
              ? '–'
              : t('recovery.hours.value', {
                  value: formatSleepHours(data.averageSleepHours, lang),
                })
          }
        />
        <Fact
          icon={Activity}
          label={t('recovery.load.week')}
          value={t('training.stats.hoursShort', { value: toHours(load.weekMinutes, lang) })}
          detail={
            load.usualMinutes === null
              ? undefined
              : t('recovery.load.usual', {
                  value: t('training.stats.hoursShort', {
                    value: toHours(load.usualMinutes, lang),
                  }),
                })
          }
        />
        <Fact
          icon={TrendingUp}
          label={t('recovery.load.title')}
          value={t(`recovery.load.status.${load.status}`)}
          warn={load.status === 'high' || load.status === 'rising'}
        />
      </dl>
      <p className="text-xs text-muted">{t('recovery.basedOn')}</p>
    </div>
  );
}

function Fact({
  icon: Icon,
  label,
  value,
  detail,
  warn,
}: {
  icon: typeof Activity;
  label: string;
  value: string;
  detail?: string;
  warn?: boolean;
}) {
  return (
    <div className="flex gap-3 rounded-xl bg-surface-2 p-3">
      <span
        className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${warn ? 'bg-danger/10 text-danger' : 'bg-surface text-muted'}`}
      >
        <Icon className="size-4" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <dt className="text-xs font-medium text-muted">{label}</dt>
        <dd className="text-base font-semibold tracking-tight">{value}</dd>
        {detail && <dd className="tabular text-xs text-muted">{detail}</dd>}
      </div>
    </div>
  );
}

/** Fourteen small bars, coloured by zone; a day without answers is an empty slot. */
function History({ days }: { days: RecoveryDay[] }) {
  const { t, i18n } = useTranslation();
  return (
    <figure className="min-w-0 flex-1">
      <figcaption className="mb-1 text-xs text-muted">{t('recovery.last14')}</figcaption>
      <ol className="flex h-12 items-end gap-1" aria-label={t('recovery.last14')}>
        {days.map((d) => {
          const label = `${formatDay(d.date, i18n.language, { weekday: 'short', day: 'numeric' })}: ${
            d.score === null ? t('recovery.noData') : d.score
          }`;
          return (
            <li key={d.date} className="flex h-full flex-1 items-end" title={label}>
              <span className="sr-only">{label}</span>
              <span
                aria-hidden="true"
                className={`block w-full rounded-sm ${
                  d.score === null ? 'h-1 bg-border' : ZONE_BAR[recoveryZone(d.score)]
                }`}
                style={d.score === null ? undefined : { height: `${Math.max(8, d.score)}%` }}
              />
            </li>
          );
        })}
      </ol>
    </figure>
  );
}

/** Before a competition: how far out, what the week should look like, and if it's too much. */
function TaperBlock({ data }: { data: Readiness }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const taper = data.taper!;
  const latest = [...data.days].reverse().find((d) => d.score !== null);
  const hours = (minutes: number) =>
    t('training.stats.hoursShort', { value: toHours(minutes, lang) });

  return (
    <div className="mt-5 flex flex-col gap-2 border-t border-border pt-5">
      <p className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2 font-semibold">
          <Swords className="size-4 text-accent" aria-hidden="true" />
          {t('recovery.taper.title', { name: taper.competition.name })}
        </span>
        <span className="tabular text-sm text-muted">
          {taper.phase === 'day'
            ? t('recovery.taper.today')
            : t('recovery.taper.daysLeft', { count: taper.daysLeft })}
        </span>
      </p>
      <p className="text-sm">{t(`recovery.taper.${taper.phase}`)}</p>
      {taper.phase === 'taper' && taper.targetMinutes !== null && (
        <p className="tabular text-sm text-muted">
          {t('recovery.taper.target', {
            week: hours(taper.weekMinutes),
            target: hours(taper.targetMinutes),
          })}
        </p>
      )}
      {taper.over && <p className="text-sm text-danger">{t('recovery.taper.over')}</p>}
      {taper.phase !== 'day' && latest?.score != null && latest.score < 50 && (
        <p className="text-sm text-danger">{t('recovery.taper.lowRecovery')}</p>
      )}
    </div>
  );
}
