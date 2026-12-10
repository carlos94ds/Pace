import { buildAdvice, REPORT_PERIODS, type PeriodReport, type PeriodSummary } from '@pace/shared';
import { ArrowLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { Card } from '../../components/Card';
import { BarChart } from '../../components/charts/BarChart';
import { usePeriodReport } from '../dashboard/queries';
import { sportName } from '../profile/sports';
import { formatDay, formatDuration, toHours } from '../training/format';
import { AdviceCard } from './AdviceCard';
import { AttendanceCard, ContextCard, NotableCard, TechniquesCard } from './PlanReportCards';
import { BodyCard, Change, Lines, Sessions } from './ReportPage';

/** "Oktober 2026" or "2026". */
export function periodTitle(period: string, start: string, lang: string) {
  return period === 'year'
    ? start.slice(0, 4)
    : formatDay(start, lang, { month: 'long', year: 'numeric' });
}

export function PeriodReportPage() {
  const { t, i18n } = useTranslation();
  const { period = '', start = '' } = useParams();
  const valid = (REPORT_PERIODS as readonly string[]).includes(period);
  const report = usePeriodReport(period, start);
  const lang = i18n.language;
  const back = `/reports?period=${period}`;

  if (valid && report.isPending) return null;
  if (!valid || report.isError || !report.data) {
    return (
      <div className="py-12 text-center">
        <p className="font-medium">{t('reports.notFound')}</p>
        <Link to="/reports" className="mt-2 inline-block text-sm font-medium text-accent">
          {t('reports.back')}
        </Link>
      </div>
    );
  }
  const r = report.data;
  const extra = { previous: t(`reports.period.previous.${r.period}`) };

  return (
    <article className="flex flex-col gap-6">
      <header>
        <Link
          to={back}
          className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted hover:text-text"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          {t('reports.back')}
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          {t(`reports.period.title.${r.period}`)}
        </h1>
        <p className="mt-1 text-muted capitalize">{periodTitle(r.period, r.start, lang)}</p>
      </header>

      <Card title={t('reports.sections.conclusion')}>
        <Lines lines={r.conclusion.summary} extra={extra} />
      </Card>

      <Stats stats={r.stats} />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title={t('reports.sections.wentWell')}>
          <Lines lines={r.conclusion.wentWell} empty={t('reports.nothingToSay')} extra={extra} />
          <Sessions sessions={r.best} title={t('reports.bestSessions')} tone="good" />
        </Card>
        <Card title={t('reports.sections.improve')}>
          <Lines lines={r.conclusion.improve} empty={t('reports.nothingToSay')} extra={extra} />
        </Card>
      </div>

      <TechniquesCard techniques={r.techniques} />
      <NotableCard sessions={r.notable} />
      <AttendanceCard attendance={r.stats.attendance} missed={r.missed} />
      <ContextCard context={r.context} />
      <BodyCard energy={[]} injuries={r.injuries} />

      <Comparison report={r} />

      <AdviceCard
        period={r.period}
        extra={extra}
        advice={buildAdvice({
          period: r.period,
          sessions: r.stats.sessions,
          conclusion: r.conclusion,
          attendancePct: r.stats.attendance.pct,
        })}
      />
    </article>
  );
}

function Stats({ stats }: { stats: PeriodSummary }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const tiles = [
    { label: t('dashboard.kpi.hours'), value: toHours(stats.totalMinutes, lang) },
    { label: t('training.stats.trainingDays'), value: String(stats.trainingDays) },
    { label: t('training.stats.sessions'), value: String(stats.sessions) },
    {
      label: t('dashboard.kpi.punctuality'),
      value: stats.punctualityPct != null ? `${stats.punctualityPct}%` : '–',
    },
    {
      label: t('reports.plan.attendance'),
      value: stats.attendance.pct != null ? `${stats.attendance.pct}%` : '–',
    },
    {
      label: t('reports.plan.averageEnergy'),
      value: stats.averageEnergy != null ? `${stats.averageEnergy}/5` : '–',
    },
  ];
  return (
    <Card title={t('reports.sections.stats')}>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {tiles.map((tile) => (
          <div key={tile.label} className="rounded-xl bg-surface-2 px-3 py-3">
            <dt className="text-xs text-muted">{tile.label}</dt>
            <dd className="tabular mt-1 text-2xl font-semibold">{tile.value}</dd>
          </div>
        ))}
      </dl>
      {stats.perSport.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-2">
          {stats.perSport.map((p) => (
            <li
              key={p.sport.id}
              className="inline-flex items-center gap-2 rounded-full border border-border px-3 py-1 text-sm"
            >
              <span
                className="size-2 rounded-full"
                style={{ backgroundColor: p.sport.color }}
                aria-hidden="true"
              />
              {sportName(t, p.sport)}
              <span className="tabular text-muted">{formatDuration(p.minutes)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** This month or year next to the one before, row by row and as a chart. */
function Comparison({ report }: { report: PeriodReport }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const now = report.stats;
  const prev = report.previous;
  const thisLabel = t(`reports.period.this.${report.period}`);
  const prevLabel = t(`reports.period.previousShort.${report.period}`);
  if (!prev) {
    return (
      <Card title={t('reports.sections.comparison')}>
        <p className="text-sm text-muted">{t(`reports.period.noPrevious.${report.period}`)}</p>
      </Card>
    );
  }
  const rows = [
    {
      label: t('dashboard.kpi.hours'),
      now: toHours(now.totalMinutes, lang),
      before: toHours(prev.totalMinutes, lang),
      change: <Change now={now.totalMinutes} before={prev.totalMinutes} />,
    },
    {
      label: t('training.stats.trainingDays'),
      now: now.trainingDays,
      before: prev.trainingDays,
      change: <Change now={now.trainingDays} before={prev.trainingDays} />,
    },
    {
      label: t('training.stats.sessions'),
      now: now.sessions,
      before: prev.sessions,
      change: <Change now={now.sessions} before={prev.sessions} />,
    },
    {
      label: t('dashboard.kpi.punctuality'),
      now: now.punctualityPct != null ? `${now.punctualityPct}%` : '–',
      before: prev.punctualityPct != null ? `${prev.punctualityPct}%` : '–',
      change: <Change now={now.punctualityPct} before={prev.punctualityPct} unit="points" />,
    },
    {
      label: t('reports.plan.attendance'),
      now: now.attendance.pct != null ? `${now.attendance.pct}%` : '–',
      before: prev.attendance.pct != null ? `${prev.attendance.pct}%` : '–',
      change: <Change now={now.attendance.pct} before={prev.attendance.pct} unit="points" />,
    },
    {
      label: t('reports.plan.averageRating'),
      now: now.averageRating ?? '–',
      before: prev.averageRating ?? '–',
      change: <Change now={now.averageRating} before={prev.averageRating} unit="count" />,
    },
    {
      label: t('reports.plan.averageEnergy'),
      now: now.averageEnergy ?? '–',
      before: prev.averageEnergy ?? '–',
      change: <Change now={now.averageEnergy} before={prev.averageEnergy} unit="count" />,
    },
    {
      label: t('reports.plan.averageSleep'),
      now: now.averageSleep ?? '–',
      before: prev.averageSleep ?? '–',
      change: (
        <Change now={now.averageSleep ?? null} before={prev.averageSleep ?? null} unit="count" />
      ),
    },
    {
      label: t('reports.plan.averageBody'),
      now: now.averageBody ?? '–',
      before: prev.averageBody ?? '–',
      change: (
        <Change now={now.averageBody ?? null} before={prev.averageBody ?? null} unit="count" />
      ),
    },
  ];
  const categories =
    report.period === 'year'
      ? Array.from({ length: 12 }, (_, i) => {
          const d = `2024-${String(i + 1).padStart(2, '0')}-01`;
          return {
            label: formatDay(d, lang, { month: 'short' }),
            fullLabel: formatDay(d, lang, { month: 'long' }),
          };
        })
      : ['1–7', '8–14', '15–21', '22–28', '29+'].map((days) => ({
          label: days,
          fullLabel: t('reports.period.days', { days }),
        }));
  return (
    <Card title={t('reports.sections.comparison')}>
      <div className="overflow-x-auto">
        <table className="tabular w-full text-left text-sm">
          <thead className="text-xs text-muted">
            <tr>
              <th scope="col" className="py-2 pr-3 font-medium">
                <span className="sr-only">{t('reports.metric')}</span>
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                {thisLabel}
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                {prevLabel}
              </th>
              <th scope="col" className="py-2 pl-3 text-right font-medium">
                {t('reports.change.title')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((row) => (
              <tr key={row.label}>
                <th scope="row" className="py-2 pr-3 font-normal text-muted">
                  {row.label}
                </th>
                <td className="px-3 py-2 text-right font-semibold">{row.now}</td>
                <td className="px-3 py-2 text-right">{row.before}</td>
                <td className="py-2 pl-3 text-right">{row.change}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-6">
        <h3 className="mb-3 text-sm font-medium">{t('dashboard.hoursOverTime')}</h3>
        <BarChart
          title={t('dashboard.hoursOverTime')}
          categories={categories}
          series={[
            {
              id: 'now',
              name: thisLabel,
              color: 'var(--accent)',
              values: now.series.map((p) => p.minutes / 60),
            },
            {
              id: 'before',
              name: prevLabel,
              color: 'var(--chart-2)',
              values: prev.series.map((p) => p.minutes / 60),
            },
          ]}
          format={(hours) => t('training.stats.hoursShort', { value: toHours(hours * 60, lang) })}
        />
      </div>
    </Card>
  );
}
