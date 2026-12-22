import { Minus, Plus } from 'lucide-react';
import { SLEEP_HOURS_MAX } from '@pace/shared';
import { useTranslation } from 'react-i18next';

/** Where the stepper starts on the first tap: a normal night. */
const START = 7;
const STEP = 0.5;

export function formatSleepHours(hours: number, lang: string) {
  return hours.toLocaleString(lang, { maximumFractionDigits: 2 });
}

/**
 * Hours slept with a minus and a plus, in half hours. Optional: "not sure" leaves it empty, and
 * the first tap starts at seven hours.
 */
export function SleepHours({
  value,
  onChange,
}: {
  value: number | null;
  onChange: (hours: number | null) => void;
}) {
  const { t, i18n } = useTranslation();
  const change = (dir: 1 | -1) =>
    onChange(value === null ? START : Math.min(SLEEP_HOURS_MAX, Math.max(0, value + dir * STEP)));
  const button =
    'flex size-11 items-center justify-center rounded-xl border border-border bg-surface transition-colors duration-150 hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40';
  return (
    <div className="flex flex-col gap-2">
      <span id="sleep-hours-label" className="text-sm font-medium">
        {t('recovery.hours.label')}
      </span>
      <div
        className="flex flex-wrap items-center gap-2"
        role="group"
        aria-labelledby="sleep-hours-label"
      >
        <button
          type="button"
          className={button}
          onClick={() => change(-1)}
          disabled={value === 0}
          aria-label={t('recovery.hours.less')}
        >
          <Minus className="size-4" aria-hidden="true" />
        </button>
        <output
          className="tabular min-w-24 text-center text-xl font-semibold"
          aria-live="polite"
          aria-label={t('recovery.hours.label')}
        >
          {value === null
            ? '–'
            : t('recovery.hours.value', { value: formatSleepHours(value, i18n.language) })}
        </output>
        <button
          type="button"
          className={button}
          onClick={() => change(1)}
          disabled={value === SLEEP_HOURS_MAX}
          aria-label={t('recovery.hours.more')}
        >
          <Plus className="size-4" aria-hidden="true" />
        </button>
        {value !== null && (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="rounded-md px-2 py-1 text-sm text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
          >
            {t('recovery.hours.unknown')}
          </button>
        )}
      </div>
    </div>
  );
}
