import type { Technique } from '@pace/shared';
import { useTranslation } from 'react-i18next';
import { sportName } from '../profile/sports';
import { usePlanSports } from './sports';

/**
 * How often each technique was done over all trainings, per sport, most done first.
 * Weekly, monthly and yearly numbers are in the reports.
 */
export function TechniqueOverview({ techniques }: { techniques: Technique[] }) {
  const { t } = useTranslation();
  const sports = usePlanSports().all;

  if (!techniques.length)
    return <p className="text-sm text-muted">{t('plan.techniques.overviewEmpty')}</p>;

  const groups = sports
    .map((sport) => ({
      sport,
      items: techniques
        .filter((x) => x.sportId === sport.id)
        .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name)),
    }))
    .filter((g) => g.items.length > 0);

  return (
    <div className="flex flex-col gap-5">
      {groups.map(({ sport, items }) => {
        const max = Math.max(1, ...items.map((x) => x.total));
        const sum = items.reduce((n, x) => n + x.total, 0);
        return (
          <section key={sport.id} className="flex flex-col gap-2">
            <h3 className="flex items-center gap-2 text-sm font-medium">
              <span
                className="size-2.5 rounded-full"
                style={{ backgroundColor: sport.color }}
                aria-hidden="true"
              />
              {sportName(t, sport)}
              <span className="text-xs font-normal text-muted">
                {t('plan.techniques.sportTotal', { count: sum })}
              </span>
            </h3>
            <ul className="flex flex-col gap-2">
              {items.map((x) => (
                <li key={x.id} className="flex flex-col gap-1 text-sm">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 truncate">{x.name}</span>
                    <span
                      className={`tabular shrink-0 font-semibold ${x.total ? '' : 'text-muted'}`}
                    >
                      {x.total}×
                      <span className="sr-only">
                        {' '}
                        {t('plan.techniques.total', { count: x.total })}
                      </span>
                    </span>
                  </div>
                  <div
                    className="h-1.5 overflow-hidden rounded-full bg-surface-2"
                    aria-hidden="true"
                  >
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${(x.total / max) * 100}%`, backgroundColor: sport.color }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <p className="text-xs text-muted">{t('plan.techniques.overviewReports')}</p>
    </div>
  );
}
