import type { AdvicePeriod, ReportAdvice, ReportLine } from '@pace/shared';
import { AlertTriangle, Check, Compass, Flag } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Card } from '../../components/Card';

const VERDICT_STYLE: Record<ReportAdvice['verdict'], string> = {
  strong: 'bg-success/15 text-success',
  good: 'bg-success/10 text-success',
  mixed: 'bg-warning/15 text-warning',
  attention: 'bg-danger/10 text-danger',
  restart: 'bg-surface-2 text-muted',
};

const BAR_STYLE: Record<ReportAdvice['verdict'], string> = {
  strong: 'bg-success',
  good: 'bg-success',
  mixed: 'bg-warning',
  attention: 'bg-danger',
  restart: 'bg-muted',
};

/**
 * The final advice under a report: how the period went in one word and a score, the main
 * strong and weak points, concrete tips for the next period and one closing piece of advice.
 */
export function AdviceCard({
  advice,
  period,
  extra,
}: {
  advice: ReportAdvice;
  period: AdvicePeriod;
  /** Translated words some report lines need, e.g. "last month". */
  extra?: Record<string, string>;
}) {
  const { t } = useTranslation();
  const next = t(`reports.advice.next.${period}`);
  const focus = advice.actions[0];
  const focusTitle = focus
    ? t(`reports.advice.actions.${focus.key}.title`, { ...focus.params })
    : '';

  return (
    <Card title={t('reports.sections.advice')} description={t('reports.advice.help')}>
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span
              className={`rounded-full px-3 py-1 text-sm font-semibold ${VERDICT_STYLE[advice.verdict]}`}
            >
              {t(`reports.advice.verdict.${advice.verdict}`)}
            </span>
            <span className="text-sm text-muted">
              {t(`reports.advice.verdictText.${advice.verdict}`, { next })}
            </span>
          </div>
          {advice.score !== null && (
            <div className="flex min-w-40 items-center gap-2" title={t('reports.advice.scoreHelp')}>
              <div
                className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2"
                role="meter"
                aria-label={t('reports.advice.score')}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={advice.score}
              >
                <div
                  className={`h-full rounded-full ${BAR_STYLE[advice.verdict]}`}
                  style={{ width: `${advice.score}%` }}
                />
              </div>
              <span className="tabular text-sm font-semibold">{advice.score}/100</span>
            </div>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Points
            title={t('reports.advice.strengths')}
            lines={advice.strengths}
            empty={t('reports.advice.noStrengths')}
            icon={<Check className="size-3.5" aria-hidden="true" />}
            tone="bg-success/15 text-success"
            extra={extra}
          />
          <Points
            title={t('reports.advice.weaknesses')}
            lines={advice.weaknesses}
            empty={t('reports.advice.noWeaknesses')}
            icon={<AlertTriangle className="size-3.5" aria-hidden="true" />}
            tone="bg-warning/15 text-warning"
            extra={extra}
          />
        </div>

        <div>
          <h3 className="mb-3 flex items-center gap-2 text-sm font-medium">
            <Compass className="size-4 text-accent" aria-hidden="true" />
            {t('reports.advice.plan', { next })}
          </h3>
          <ol className="flex flex-col gap-3">
            {advice.actions.map((action, i) => (
              <li key={action.key} className="flex gap-3">
                <span className="tabular flex size-6 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-semibold text-on-accent">
                  {i + 1}
                </span>
                <span className="min-w-0 text-sm">
                  <span className="block font-medium">
                    {t(`reports.advice.actions.${action.key}.title`, { ...action.params })}
                  </span>
                  <span className="block text-muted">
                    {t(`reports.advice.actions.${action.key}.text`, { ...action.params, next })}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        </div>

        <div className="flex gap-3 rounded-xl border border-accent/30 bg-accent/5 px-4 py-3">
          <Flag className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden="true" />
          <div className="text-sm">
            <p className="font-medium">{t('reports.advice.final')}</p>
            <p className="mt-0.5 text-muted">
              {t(`reports.advice.finalText.${advice.verdict}`, { next, focus: focusTitle })}
            </p>
          </div>
        </div>
      </div>
    </Card>
  );
}

function Points({
  title,
  lines,
  empty,
  icon,
  tone,
  extra,
}: {
  title: string;
  lines: ReportLine[];
  empty: string;
  icon: ReactNode;
  tone: string;
  extra?: Record<string, string>;
}) {
  const { t } = useTranslation();
  return (
    <div className="rounded-xl bg-surface-2 px-4 py-3">
      <h3 className="mb-2 text-sm font-medium">{title}</h3>
      {lines.length === 0 ? (
        <p className="text-sm text-muted">{empty}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {lines.map((line, i) => (
            <li key={i} className="flex gap-2 text-sm">
              <span
                className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full ${tone}`}
              >
                {icon}
              </span>
              <span>
                {t(`reports.lines.${line.key}`, {
                  ...extra,
                  ...line.params,
                  count: line.params?.count,
                })}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
