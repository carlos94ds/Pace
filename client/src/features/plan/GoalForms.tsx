import {
  COMPETITION_NAME_MAX,
  competitionInputSchema,
  daysInRange,
  todayIn,
  weightCutInputSchema,
  WEIGHT_MAX,
  WEIGHT_MIN,
  type Competition,
  type WeightCut,
} from '@pace/shared';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '../../components/Alert';
import { Button } from '../../components/Button';
import { SelectField, TextField } from '../../components/Field';
import {
  fieldMessage,
  formMessage,
  validate,
  apiFieldErrors,
  type FieldErrors,
} from '../../lib/forms';
import { useCurrentUser } from '../auth/session';
import { useWeights } from '../weight/queries';
import { SportOptions, type PlanSports } from './sports';
import { useSaveCompetition, useSaveWeightCut, useStopWeightCut } from './queries';

const number = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')));

export function CompetitionForm({
  competition,
  sports,
  onDone,
  submitLabel,
}: {
  competition?: Competition;
  sports: PlanSports;
  onDone: () => void;
  submitLabel?: string;
}) {
  const { t } = useTranslation();
  const me = useCurrentUser();
  const today = todayIn(me.profile.timezone);
  const save = useSaveCompetition();
  const [values, setValues] = useState({
    name: competition?.name ?? '',
    date: competition?.date ?? '',
    sportId: competition?.sport?.id ?? sports.all[0]?.id ?? '',
    kind: competition?.kind ?? '',
    weightClassKg: competition?.weightClassKg?.toString() ?? '',
  });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string>();
  const set = (key: keyof typeof values) => (e: { target: { value: string } }) =>
    setValues((v) => ({ ...v, [key]: e.target.value }));

  function submit(e: FormEvent) {
    e.preventDefault();
    const { data, errors } = validate(competitionInputSchema, {
      ...values,
      sportId: values.sportId || null,
      weightClassKg: number(values.weightClassKg),
    });
    setErrors(errors ?? {});
    setFormError(undefined);
    if (!data) return;
    save.mutate(
      { id: competition?.id, input: data },
      {
        onSuccess: onDone,
        onError: (err) => {
          setErrors(apiFieldErrors(err));
          setFormError(formMessage(t, err));
        },
      },
    );
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      {formError && <Alert>{formError}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label={t('plan.competition.name')}
          value={values.name}
          maxLength={COMPETITION_NAME_MAX}
          placeholder={t('plan.competition.namePlaceholder')}
          onChange={set('name')}
          error={fieldMessage(t, 'name', errors.name)}
        />
        <TextField
          type="date"
          label={t('plan.competition.date')}
          value={values.date}
          min={today}
          onChange={set('date')}
          error={fieldMessage(t, 'date', errors.date)}
        />
        <SelectField
          label={t('plan.competition.sport')}
          value={values.sportId}
          onChange={set('sportId')}
        >
          <option value="">{t('plan.competition.noSport')}</option>
          <SportOptions sports={sports} />
        </SelectField>
        <TextField
          label={t('plan.competition.weightClass')}
          type="number"
          inputMode="decimal"
          step="0.1"
          min={WEIGHT_MIN}
          max={WEIGHT_MAX}
          value={values.weightClassKg}
          onChange={set('weightClassKg')}
          hint={t('plan.competition.weightClassHint')}
          error={fieldMessage(t, 'weightKg', errors.weightClassKg)}
        />
        <div className="sm:col-span-2">
          <TextField
            label={t('plan.competition.kind')}
            value={values.kind}
            maxLength={COMPETITION_NAME_MAX}
            placeholder={t('plan.competition.kindPlaceholder')}
            onChange={set('kind')}
            error={fieldMessage(t, 'kind', errors.kind)}
          />
        </div>
      </div>
      <Button type="submit" disabled={save.isPending} className="h-10 self-start">
        {submitLabel ?? t('common.save')}
      </Button>
    </form>
  );
}

/** Kilos to lose and by when; the target weight follows from the current weight. */
export function WeightCutForm({
  cut,
  competitions,
  onDone,
  submitLabel,
}: {
  cut: WeightCut | null;
  competitions: Competition[];
  onDone: () => void;
  submitLabel?: string;
}) {
  const { t, i18n } = useTranslation();
  const me = useCurrentUser();
  const today = todayIn(me.profile.timezone);
  const weights = useWeights();
  const save = useSaveWeightCut();
  const stop = useStopWeightCut();
  const latest = weights.data
    ?.slice()
    .sort((a, b) => b.measuredOn.localeCompare(a.measuredOn))[0]?.weightKg;
  const linked = competitions.find((c) => c.id === cut?.competitionId) ?? competitions[0];
  const [values, setValues] = useState({
    startKg: cut?.startKg.toString() ?? '',
    toLose: cut ? String(Math.round((cut.startKg - cut.targetKg) * 10) / 10) : '',
    deadline: cut?.deadline ?? linked?.date ?? '',
    competitionId: cut?.competitionId ?? linked?.id ?? '',
  });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string>();
  // The latest logged weight fills in the start weight once it has loaded.
  const startKg = values.startKg || (latest ? String(latest) : '');

  const start = number(startKg);
  const lose = number(values.toLose);
  const target =
    start !== null && lose !== null && lose > 0 ? Math.round((start - lose) * 10) / 10 : null;
  const days = values.deadline > today ? daysInRange(today, values.deadline) - 1 : null;
  const perWeek = lose && days ? Math.round((lose / days) * 7 * 10) / 10 : null;
  const fmt = (n: number) => n.toLocaleString(i18n.language, { maximumFractionDigits: 1 });

  function submit(e: FormEvent) {
    e.preventDefault();
    const { data, errors } = validate(weightCutInputSchema, {
      startKg: start,
      targetKg: target ?? start,
      deadline: values.deadline,
      competitionId: values.competitionId || null,
    });
    const fieldErrors: FieldErrors = { ...(errors ?? {}) };
    if (fieldErrors.targetKg || lose === null || lose <= 0) fieldErrors.toLose = 'too_small';
    if (values.deadline && values.deadline <= today) fieldErrors.deadline = 'in_past';
    setErrors(fieldErrors);
    setFormError(undefined);
    if (!data || Object.keys(fieldErrors).length) return;
    save.mutate(data, {
      onSuccess: onDone,
      onError: (err) => {
        setErrors(apiFieldErrors(err));
        setFormError(formMessage(t, err));
      },
    });
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      {formError && <Alert>{formError}</Alert>}
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField
          label={t('plan.weightCut.current')}
          type="number"
          inputMode="decimal"
          step="0.1"
          min={WEIGHT_MIN}
          max={WEIGHT_MAX}
          value={startKg}
          onChange={(e) => setValues((v) => ({ ...v, startKg: e.target.value }))}
          error={fieldMessage(t, 'weightKg', errors.startKg)}
        />
        <TextField
          label={t('plan.weightCut.toLose')}
          type="number"
          inputMode="decimal"
          step="0.1"
          min={0.1}
          value={values.toLose}
          onChange={(e) => setValues((v) => ({ ...v, toLose: e.target.value }))}
          error={errors.toLose ? t('plan.weightCut.toLoseError') : undefined}
        />
        <TextField
          type="date"
          label={t('plan.weightCut.deadline')}
          value={values.deadline}
          min={today}
          onChange={(e) => setValues((v) => ({ ...v, deadline: e.target.value }))}
          error={
            errors.deadline === 'in_past'
              ? t('plan.weightCut.deadlinePast')
              : fieldMessage(t, 'date', errors.deadline)
          }
        />
      </div>
      {competitions.length > 0 && (
        <SelectField
          label={t('plan.weightCut.forCompetition')}
          value={values.competitionId}
          onChange={(e) => {
            const competition = competitions.find((c) => c.id === e.target.value);
            setValues((v) => ({
              ...v,
              competitionId: e.target.value,
              deadline: competition?.date ?? v.deadline,
            }));
          }}
        >
          <option value="">{t('plan.weightCut.noCompetition')}</option>
          {competitions.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </SelectField>
      )}
      {target !== null && days !== null && (
        <p className="rounded-xl bg-surface-2 px-4 py-3 text-sm">
          {t('plan.weightCut.summary', {
            target: fmt(target),
            days,
            perWeek: perWeek !== null ? fmt(perWeek) : '–',
          })}
          {perWeek !== null && perWeek > 1 && (
            <span className="mt-1 block text-xs text-muted">{t('plan.weightCut.fastWarning')}</span>
          )}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={save.isPending} className="h-10">
          {submitLabel ?? t('common.save')}
        </Button>
        {cut && (
          <Button
            variant="ghost"
            disabled={stop.isPending}
            onClick={() => stop.mutate(undefined, { onSuccess: onDone })}
          >
            {t('plan.weightCut.stop')}
          </Button>
        )}
      </div>
    </form>
  );
}
