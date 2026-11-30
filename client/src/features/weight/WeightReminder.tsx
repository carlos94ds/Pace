import { startOfWeek, todayIn, weightInputSchema, WEIGHT_MAX, WEIGHT_MIN } from '@pace/shared';
import { Scale } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/Button';
import { fieldMessage, formMessage, validate } from '../../lib/forms';
import { useCurrentUser } from '../auth/session';
import { formatDay } from '../training/format';
import { useAddWeight, useWeights } from './queries';

/**
 * Asks for the weight at least once a week (Monday to Sunday). Shown on the dashboard until
 * a weight is logged this week; typing it in right there is enough.
 */
export function WeightReminder() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const me = useCurrentUser();
  const today = todayIn(me.profile.timezone);
  const weights = useWeights();
  const add = useAddWeight();
  const [value, setValue] = useState('');
  const [error, setError] = useState<string>();

  if (!weights.data) return null;
  const weekStart = startOfWeek(today);
  if (weights.data.some((w) => w.measuredOn >= weekStart)) return null;
  const last = weights.data[0];

  function submit(e: FormEvent) {
    e.preventDefault();
    const weightKg = value.replace(',', '.');
    const { errors } = validate(weightInputSchema, { weightKg, measuredOn: today });
    if (errors?.weightKg || !weightKg.trim()) {
      setError(fieldMessage(t, 'weightKg', errors?.weightKg ?? 'invalid_type'));
      return;
    }
    const form = new FormData();
    form.append('weightKg', weightKg);
    form.append('measuredOn', today);
    add.mutate(form, { onError: (err) => setError(formMessage(t, err)) });
  }

  return (
    <section
      className="mb-6 rounded-2xl border border-accent/40 bg-accent-soft p-4 sm:p-5"
      aria-label={t('weight.reminder.title')}
    >
      <div className="flex items-start gap-3">
        <Scale className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">{t('weight.reminder.title')}</h2>
          <p className="mt-0.5 text-sm text-muted">
            {last
              ? t('weight.reminder.last', {
                  kg: last.weightKg.toLocaleString(lang, { maximumFractionDigits: 1 }),
                  date: formatDay(last.measuredOn, lang, { day: 'numeric', month: 'long' }),
                })
              : t('weight.reminder.first')}
          </p>
          <form onSubmit={submit} noValidate className="mt-3 flex flex-wrap items-start gap-2">
            <label className="sr-only" htmlFor="weight-reminder">
              {t('weight.weightKg')}
            </label>
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <input
                  id="weight-reminder"
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  min={WEIGHT_MIN}
                  max={WEIGHT_MAX}
                  value={value}
                  placeholder={last ? String(last.weightKg) : '75.0'}
                  aria-invalid={Boolean(error)}
                  onChange={(e) => {
                    setValue(e.target.value);
                    setError(undefined);
                  }}
                  className={`tabular h-11 w-28 rounded-lg border bg-surface px-3 text-sm focus-visible:outline-2 focus-visible:outline-accent ${error ? 'border-danger' : 'border-border'}`}
                />
                <span className="text-sm text-muted">kg</span>
              </div>
              {error && <p className="text-xs text-danger">{error}</p>}
            </div>
            <Button type="submit" disabled={add.isPending} className="h-11 sm:px-6">
              {t('weight.reminder.save')}
            </Button>
          </form>
        </div>
      </div>
    </section>
  );
}
