import { addDays, type ReportPeriod } from '@pace/shared';
import { ChevronRight, FileText } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { PageHeader } from '../../app/PageHeader';
import { BarChart } from '../../components/charts/BarChart';
import { Card } from '../../components/Card';
import { SegmentedControl } from '../../components/SegmentedControl';
import { usePeriodReports, useReports } from '../dashboard/queries';
import { formatDay, toHours } from '../training/format';
import { periodTitle } from './PeriodReportPage';

const TABS = ['week', 'month', 'year'] as const;
type Tab = (typeof TABS)[number];

export function ReportsPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const raw = params.get('period') as Tab | null;
  const tab: Tab = raw && TABS.includes(raw) ? raw : 'week';

  return (
    <>
      <PageHeader title={t('reports.title')} subtitle={t('reports.subtitle')} />
      <div className="mb-6">
        <SegmentedControl
          label={t('reports.period.label')}
          value={tab}
          options={TABS.map((p) => ({ value: p, label: t(`reports.period.tabs.${p}`) }))}
          onChange={(p) => setParams(p === 'week' ? {} : { period: p }, { replace: true })}
        />
      </div>
      {tab === 'week' ? <WeekList /> : <PeriodList period={tab} />}
    </>
  );
}

function Empty({ text }: { text: string }) {
  const { t } = useTranslation();
  return (
    <div className="rounded-2xl border border-dashed border-border px-6 py-12 text-center">
      <FileText className="mx-auto mb-3 size-6 text-muted" aria-hidden="true" />
      <p className="font-medium">{t('reports.empty')}</p>
      <p className="mt-1 text-sm text-muted">{text}</p>
    </div>
  );
}

function NewBadge() {
  const { t } = useTranslation();
  return (
    <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-on-accent">
      {t('reports.new')}
    </span>
  );
}

const ROW =
  'flex items-center gap-4 rounded-2xl border border-border bg-surface px-4 py-3 transition-colors duration-150 hover:bg-surface-2';

function WeekList() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const reports = useReports();
  if (reports.isError)
    return <p className="text-sm text-danger">{t('errors.api.unknown_error')}</p>;
  if (reports.data?.length === 0) return <Empty text={t('reports.emptyHint')} />;
  return (
    <ul className="flex flex-col gap-2">
      {reports.data?.map((r) => (
        <li key={r.weekStart}>
          <Link to={`/reports/${r.weekStart}`} className={ROW}>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2 font-medium">
                {formatDay(r.weekStart, lang, { day: 'numeric', month: 'short' })} –{' '}
                {formatDay(addDays(r.weekStart, 6), lang, {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })}
                {!r.viewedAt && <NewBadge />}
              </span>
              <span className="tabular mt-0.5 block text-sm text-muted">
                {t('training.stats.hoursShort', { value: toHours(r.totalMinutes, lang) })} ·{' '}
                {t('reports.daysCount', { count: r.trainingDays })} ·{' '}
                {r.goalsTotal > 0
                  ? t('reports.goalsCount', { achieved: r.goalsAchieved, total: r.goalsTotal })
                  : t('reports.noGoals')}
              </span>
            </span>
            <ChevronRight className="size-4 text-muted" aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Monthly or yearly reports, with a chart that compares them side by side. */
function PeriodList({ period }: { period: ReportPeriod }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const reports = usePeriodReports(period);
  if (reports.isError)
    return <p className="text-sm text-danger">{t('errors.api.unknown_error')}</p>;
  if (!reports.data) return null;
  if (reports.data.length === 0) return <Empty text={t(`reports.period.emptyHint.${period}`)} />;
  const chart = reports.data.slice(0, 12).reverse();

  return (
    <div className="flex flex-col gap-6">
      {chart.length > 1 && (
        <Card title={t(`reports.period.compareTitle.${period}`)}>
          <BarChart
            title={t(`reports.period.compareTitle.${period}`)}
            categories={chart.map((r) => ({
              label:
                period === 'year'
                  ? r.start.slice(0, 4)
                  : formatDay(r.start, lang, { month: 'short' }),
              fullLabel: periodTitle(period, r.start, lang),
            }))}
            series={[
              {
                id: 'hours',
                name: t('dashboard.kpi.hours'),
                color: 'var(--accent)',
                values: chart.map((r) => r.totalMinutes / 60),
              },
            ]}
            format={(hours) => t('training.stats.hoursShort', { value: toHours(hours * 60, lang) })}
          />
        </Card>
      )}
      <ul className="flex flex-col gap-2">
        {reports.data.map((r) => (
          <li key={r.start}>
            <Link to={`/reports/${period}/${r.start}`} className={ROW}>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2 font-medium capitalize">
                  {periodTitle(period, r.start, lang)}
                  {!r.viewedAt && <NewBadge />}
                </span>
                <span className="tabular mt-0.5 block text-sm text-muted">
                  {t('training.stats.hoursShort', { value: toHours(r.totalMinutes, lang) })} ·{' '}
                  {t('reports.daysCount', { count: r.trainingDays })}
                  {r.attendancePct !== null &&
                    ` · ${t('reports.plan.attendanceShort', { pct: r.attendancePct })}`}
                </span>
              </span>
              <ChevronRight className="size-4 text-muted" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
