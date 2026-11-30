import type {
  Attendance,
  MissedItem,
  ReportContext,
  ReportSession,
  TechniqueTotal,
} from '@pace/shared';
import { CalendarCheck, ListChecks, Scale, Swords } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Card } from '../../components/Card';
import { sportName } from '../profile/sports';
import { formatDay } from '../training/format';

/** Planned trainings: how many the user went to, and why they missed the others. */
export function AttendanceCard({
  attendance,
  missed,
}: {
  attendance: Attendance | undefined;
  missed: MissedItem[] | undefined;
}) {
  const { t, i18n } = useTranslation();
  if (!attendance || attendance.done + attendance.missed === 0) return null;
  const planned = attendance.done + attendance.missed;
  const reasons = Object.entries(attendance.byReason).filter(([, n]) => n > 0);
  return (
    <Card title={t('reports.plan.attendanceTitle')}>
      <div className="flex items-center gap-4">
        <CalendarCheck className="size-6 shrink-0 text-accent" aria-hidden="true" />
        <p className="text-sm">
          <b className="tabular text-2xl font-semibold">{attendance.pct}%</b>{' '}
          <span className="text-muted">
            {t('reports.plan.attendanceDetail', { done: attendance.done, planned })}
          </span>
        </p>
      </div>
      {reasons.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-2">
          {reasons.map(([reason, n]) => (
            <li key={reason} className="rounded-full border border-border px-3 py-1 text-sm">
              {t(`plan.missed.reasons.${reason}`)} <span className="tabular text-muted">{n}×</span>
            </li>
          ))}
        </ul>
      )}
      {missed && missed.length > 0 && (
        <ul className="mt-4 flex flex-col gap-2">
          {missed.map((m, i) => (
            <li key={i} className="rounded-xl border border-border p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="size-2 rounded-full"
                  style={{ backgroundColor: m.sport.color }}
                  aria-hidden="true"
                />
                <span className="font-medium">{sportName(t, m.sport)}</span>
                <span className="text-muted">
                  ·{' '}
                  {formatDay(m.date, i18n.language, {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'short',
                  })}
                </span>
                <span className="ml-auto text-muted">{t(`plan.missed.reasons.${m.reason}`)}</span>
              </div>
              {m.note && <p className="mt-1.5">“{m.note}”</p>}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/**
 * How often each item of the to-do lists was done. Monthly and yearly reports add the period
 * before and how much of the target was reached: the progress of the to-do list.
 */
export function TechniquesCard({ techniques }: { techniques: TechniqueTotal[] | undefined }) {
  const { t } = useTranslation();
  if (!techniques?.length) return null;
  return (
    <Card title={t('reports.plan.techniquesTitle')}>
      <ul className="divide-y divide-border">
        {techniques.map((x) => {
          const pct = x.goal ? Math.min(100, Math.round((x.reps / x.goal) * 100)) : null;
          const diff = x.previousReps === undefined ? null : x.reps - x.previousReps;
          return (
            <li
              key={x.techniqueId}
              className="flex flex-col gap-2 py-3 text-sm first:pt-0 last:pb-0"
            >
              <div className="flex items-center gap-3">
                <ListChecks className="size-4 shrink-0 text-muted" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{x.name}</span>
                  <span className="block text-xs text-muted">
                    {sportName(t, x.sport)} · {t('reports.plan.inSessions', { count: x.sessions })}
                    {diff !== null &&
                      ` · ${t('reports.plan.vsPrevious', { count: x.previousReps, diff: diff > 0 ? `+${diff}` : String(diff) })}`}
                  </span>
                </span>
                <span className="tabular font-semibold">
                  {x.reps}×
                  {x.goal ? <span className="font-normal text-muted"> / {x.goal}</span> : null}
                </span>
              </div>
              {pct !== null && (
                <div
                  className="h-1.5 overflow-hidden rounded-full bg-surface-2"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={pct}
                  aria-label={t('reports.plan.goalReached', { name: x.name, pct })}
                >
                  <div
                    className={`h-full rounded-full ${pct >= 100 ? 'bg-success' : 'bg-accent'}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/** Trainings that stood out, with the reasons the user gave: why a period looks like it does. */
export function NotableCard({ sessions }: { sessions: ReportSession[] | undefined }) {
  const { t, i18n } = useTranslation();
  if (!sessions?.length) return null;
  return (
    <Card title={t('reports.plan.notableTitle')} description={t('reports.plan.notableHint')}>
      <ul className="flex flex-col gap-2">
        {sessions.map((s) => {
          const reasons = [
            s.lateReason && [t('reports.plan.why.late'), s.lateReason],
            s.rating <= 2 && [
              t('reports.plan.why.rating', {
                label: t(`training.checkin.rating.labels.${s.rating}`),
              }),
              s.ratingReason,
            ],
            s.energy !== null &&
              s.energy <= 2 && [
                t('reports.plan.why.energy', {
                  label: t(`training.checkin.energy.labels.${s.energy}`),
                }),
                s.energyReason,
              ],
            s.sleep != null &&
              s.sleep <= 2 && [
                t('reports.plan.why.sleep', {
                  label: t(`training.checkin.sleep.labels.${s.sleep}`),
                }),
                s.sleepReason,
              ],
            s.injured && [
              t('reports.plan.why.injury'),
              [s.injuryNote, s.injuryCause].filter(Boolean).join(' · '),
            ],
            s.body != null &&
              s.body <= 2 && [
                t('reports.plan.why.body', { label: t(`training.checkin.body.labels.${s.body}`) }),
                s.bodyReason,
              ],
          ].filter((r): r is [string, string | null | undefined] => Boolean(r));
          return (
            <li key={s.id} className="rounded-xl border border-border p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="size-2 rounded-full"
                  style={{ backgroundColor: s.sport.color }}
                  aria-hidden="true"
                />
                <span className="font-medium">{sportName(t, s.sport)}</span>
                <span className="text-muted">
                  ·{' '}
                  {formatDay(s.date, i18n.language, {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'short',
                  })}
                </span>
              </div>
              <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                {reasons.map(([label, reason]) => (
                  <div key={label} className="contents">
                    <dt className="text-muted">{label}</dt>
                    <dd>
                      {reason ? (
                        `“${reason}”`
                      ) : (
                        <span className="text-muted">{t('reports.noReasonGiven')}</span>
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/** Weight cut, weight change and competitions: the context behind the numbers. */
export function ContextCard({ context }: { context: ReportContext | undefined }) {
  const { t, i18n } = useTranslation();
  if (!context || (!context.weightCut && !context.weight && !context.competitions.length))
    return null;
  const lang = i18n.language;
  const fmt = (n: number) => n.toLocaleString(lang, { maximumFractionDigits: 1 });
  return (
    <Card title={t('reports.plan.contextTitle')}>
      <ul className="flex flex-col gap-3 text-sm">
        {context.weightCut && (
          <li className="flex gap-3">
            <Scale className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden="true" />
            {t('reports.plan.weightCut', {
              start: fmt(context.weightCut.startKg),
              target: fmt(context.weightCut.targetKg),
              deadline: formatDay(context.weightCut.deadline, lang, {
                day: 'numeric',
                month: 'long',
              }),
            })}
          </li>
        )}
        {context.weight && (
          <li className="flex gap-3">
            <Scale className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden="true" />
            {t('reports.plan.weight', {
              first: fmt(context.weight.firstKg),
              last: fmt(context.weight.lastKg),
            })}
          </li>
        )}
        {context.competitions.map((c) => (
          <li key={`${c.name}-${c.date}`} className="flex gap-3">
            <Swords className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden="true" />
            <span>
              <b className="font-medium">{c.name}</b> ·{' '}
              {formatDay(c.date, lang, { day: 'numeric', month: 'long', year: 'numeric' })}
              {c.sport && ` · ${sportName(t, c.sport)}`}
              {c.kind && ` · ${c.kind}`}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
