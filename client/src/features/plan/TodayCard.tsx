import { addDays, daysInRange, type PlannedTraining, type Today } from '@pace/shared';
import { CalendarClock, Check, ChevronRight, Moon, Scale, Swords, X } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Button } from '../../components/Button';
import { useCurrentUser } from '../auth/session';
import { sportName } from '../profile/sports';
import { formatDay } from '../training/format';
import { SessionDialog } from '../training/SessionDialog';
import { MissedDialog } from './MissedDialog';
import { useToday } from './queries';

/**
 * The top of the dashboard. After a planned training ends, Grindlog asks whether the user went:
 * yes opens the check-in, no asks why. Below that: today's plan, the next competition and the
 * weight cut, so the user never has to look for them.
 */
export function TodayCard() {
  const today = useToday();
  const [checkIn, setCheckIn] = useState<PlannedTraining | null>(null);
  const [missed, setMissed] = useState<PlannedTraining | null>(null);
  const data = today.data;
  if (!data) return null;

  return (
    <div className="mb-6 flex flex-col gap-4">
      {data.due.map((p) => (
        <DueQuestion
          key={`${p.slotId}|${p.date}`}
          planned={p}
          today={data.date}
          onYes={() => setCheckIn(p)}
          onNo={() => setMissed(p)}
        />
      ))}

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <DayPlan data={data} />
        <Focus data={data} />
      </div>

      <SessionDialog
        open={checkIn !== null}
        date={checkIn?.date}
        planned={checkIn ?? undefined}
        onClose={() => setCheckIn(null)}
      />
      <MissedDialog planned={missed} onClose={() => setMissed(null)} />
    </div>
  );
}

function dayLabel(
  t: ReturnType<typeof useTranslation>['t'],
  date: string,
  today: string,
  lang: string,
) {
  if (date === today) return t('plan.today.today');
  if (date === addDays(today, -1)) return t('plan.today.yesterday');
  return formatDay(date, lang, { weekday: 'long' });
}

function DueQuestion({
  planned,
  today,
  onYes,
  onNo,
}: {
  planned: PlannedTraining;
  today: string;
  onYes: () => void;
  onNo: () => void;
}) {
  const { t, i18n } = useTranslation();
  return (
    <section
      className="rounded-2xl border border-accent/40 bg-accent-soft p-4 sm:p-5"
      aria-label={t('plan.today.questionLabel')}
    >
      <p className="text-sm text-muted">
        {t('plan.today.planned', {
          day: dayLabel(t, planned.date, today, i18n.language),
          sport: sportName(t, planned.sport),
          start: planned.start,
          end: planned.end,
        })}
      </p>
      <h2 className="mt-1 text-lg font-semibold tracking-tight">
        {planned.date === today ? t('plan.today.didYouTrain') : t('plan.today.didYouTrainThen')}
      </h2>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:flex">
        <Button onClick={onYes} className="h-11 sm:px-6">
          <Check className="size-4" aria-hidden="true" />
          {t('plan.today.yes')}
        </Button>
        <Button variant="secondary" onClick={onNo} className="h-11 sm:px-6">
          <X className="size-4" aria-hidden="true" />
          {t('plan.today.no')}
        </Button>
      </div>
    </section>
  );
}

function DayPlan({ data }: { data: Today }) {
  const { t, i18n } = useTranslation();
  const me = useCurrentUser();
  const title = formatDay(data.date, i18n.language, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  if (!data.hasSchedule) {
    return (
      <section className="rounded-2xl border border-dashed border-border bg-surface p-5">
        <CalendarClock className="mb-2 size-5 text-accent" aria-hidden="true" />
        <h2 className="font-semibold">{t('plan.today.setupTitle')}</h2>
        <p className="mt-1 text-sm text-muted">{t('plan.today.setupText')}</p>
        <Link
          to={me.profile.onboarded ? '/plan' : '/welcome'}
          className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3.5 text-sm font-medium text-on-accent hover:bg-accent-hover"
        >
          {t('plan.today.setupButton')}
          <ChevronRight className="size-4" aria-hidden="true" />
        </Link>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-border bg-surface p-5">
      <header className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="font-semibold capitalize">{title}</h2>
        <Link to="/plan" className="text-xs font-medium text-accent hover:underline">
          {t('plan.today.editSchedule')}
        </Link>
      </header>
      {data.restDay ? (
        <p className="flex items-center gap-2 text-sm text-muted">
          <Moon className="size-4" aria-hidden="true" />
          {t('plan.today.restDay')}
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {data.today.map((p) => (
            <li
              key={p.slotId}
              className="flex items-center gap-3 rounded-xl bg-surface-2 px-3 py-2.5 text-sm"
            >
              <span
                className="size-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: p.sport.color }}
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1">
                <span className="font-medium">{sportName(t, p.sport)}</span>
                <span className="tabular block text-xs text-muted">
                  {p.start} – {p.end}
                </span>
              </span>
              <StatusChip planned={p} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function StatusChip({ planned }: { planned: PlannedTraining }) {
  const { t } = useTranslation();
  const styles = {
    done: 'bg-success/15 text-success',
    missed: 'bg-danger/10 text-danger',
    due: 'bg-accent text-on-accent',
    upcoming: 'bg-surface text-muted',
  } as const;
  return (
    <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${styles[planned.status]}`}>
      {planned.status === 'missed' && planned.missedReason
        ? t(`plan.missed.reasons.${planned.missedReason}`)
        : t(`plan.today.status.${planned.status}`)}
    </span>
  );
}

/** The next competition and the weight cut, with what is left. */
function Focus({ data }: { data: Today }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const fmt = (n: number) => n.toLocaleString(lang, { maximumFractionDigits: 1 });
  const c = data.nextCompetition;
  const cut = data.weightCut;

  if (!c && !cut) {
    return (
      <section className="rounded-2xl border border-dashed border-border bg-surface p-5">
        <Swords className="mb-2 size-5 text-muted" aria-hidden="true" />
        <h2 className="font-semibold">{t('plan.today.goalsTitle')}</h2>
        <p className="mt-1 text-sm text-muted">{t('plan.today.goalsText')}</p>
        <Link
          to="/plan#competition"
          className="mt-3 inline-flex text-sm font-medium text-accent hover:underline"
        >
          {t('plan.today.goalsButton')}
        </Link>
      </section>
    );
  }

  const daysLeft = (date: string) => daysInRange(data.date, date) - 1;
  const current = cut ? (cut.currentKg ?? cut.startKg) : 0;
  const lost = cut ? Math.max(0, cut.startKg - current) : 0;
  const total = cut ? cut.startKg - cut.targetKg : 0;
  const left = cut ? Math.max(0, Math.round((current - cut.targetKg) * 10) / 10) : 0;
  const progress = total > 0 ? Math.min(100, Math.round((lost / total) * 100)) : 0;

  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-5">
      {c && (
        <Link to="/plan#competition" className="group flex items-start gap-3">
          <Swords className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="block text-xs text-muted">{t('plan.today.nextCompetition')}</span>
            <span className="block font-semibold group-hover:underline">{c.name}</span>
            <span className="block text-sm text-muted">
              {formatDay(c.date, lang, { day: 'numeric', month: 'long' })}
              {c.weightClassKg
                ? ` · ${t('plan.today.weightClass', { kg: fmt(c.weightClassKg) })}`
                : ''}
            </span>
          </span>
          <span className="tabular shrink-0 text-right">
            <span className="block text-2xl font-semibold">{daysLeft(c.date)}</span>
            <span className="block text-xs text-muted">
              {t('plan.today.days', { count: daysLeft(c.date) })}
            </span>
          </span>
        </Link>
      )}
      {cut && (
        <Link
          to="/plan#weight-cut"
          className="group flex flex-col gap-2 border-t border-border pt-4 first:border-0 first:pt-0"
        >
          <span className="flex items-start gap-3">
            <Scale className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="block text-xs text-muted">{t('plan.today.weightCut')}</span>
              <span className="block font-semibold group-hover:underline">
                {left > 0
                  ? t('plan.today.kgLeft', { kg: fmt(left), target: fmt(cut.targetKg) })
                  : t('plan.today.targetReached', { target: fmt(cut.targetKg) })}
              </span>
              <span className="block text-sm text-muted">
                {t('plan.today.cutDeadline', {
                  date: formatDay(cut.deadline, lang, { day: 'numeric', month: 'long' }),
                  count: daysLeft(cut.deadline),
                })}
              </span>
            </span>
          </span>
          <span
            className="h-2 overflow-hidden rounded-full bg-surface-2"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
            aria-label={t('plan.today.weightCut')}
          >
            <span
              className="block h-full rounded-full bg-accent"
              style={{ width: `${progress}%` }}
            />
          </span>
          {cut.currentKg === null && (
            <span className="text-xs text-muted">{t('plan.today.logWeight')}</span>
          )}
        </Link>
      )}
    </section>
  );
}
