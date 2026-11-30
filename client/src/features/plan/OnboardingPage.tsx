import type { Me } from '@pace/shared';
import { ArrowLeft } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { Alert } from '../../components/Alert';
import { Button } from '../../components/Button';
import { Logo } from '../../components/Logo';
import { api } from '../../lib/api';
import { formMessage } from '../../lib/forms';
import { useCurrentUser, useMeMutation } from '../auth/session';
import { SportPicker } from '../profile/SportPicker';
import { CompetitionForm, WeightCutForm } from './GoalForms';
import { useFinishOnboarding, usePlan, useSaveSchedule, useSaveTechniques } from './queries';
import {
  ScheduleEditor,
  scheduleErrors,
  toDrafts,
  toScheduleInput,
  type SlotDraft,
} from './ScheduleEditor';
import { usePlanSports } from './sports';
import {
  TechniqueEditor,
  toTechniqueDrafts,
  toTechniqueInput,
  type TechniqueDraft,
} from './TechniqueEditor';

const STEPS = ['sports', 'schedule', 'techniques', 'competition', 'weightCut'] as const;
type Step = (typeof STEPS)[number];

/**
 * The guided setup right after registering: sports, training week, to-do lists, competition
 * and weight cut. One question per screen; everything after the sports can be skipped and
 * changed later under "My plan".
 */
export function OnboardingPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const plan = usePlan();
  const finish = useFinishOnboarding();
  const [step, setStep] = useState<Step>('sports');
  const index = STEPS.indexOf(step);

  const next = () => {
    const following = STEPS[index + 1];
    if (following) setStep(following);
    else done();
  };
  const done = () =>
    finish.mutate(undefined, { onSuccess: () => navigate('/', { replace: true }) });

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col px-4 py-6 sm:px-6">
      <header className="mb-8 flex items-center justify-between gap-4">
        <Logo />
        <button
          type="button"
          onClick={done}
          disabled={finish.isPending}
          className="text-sm text-muted hover:text-text"
        >
          {t('onboarding.later')}
        </button>
      </header>

      <div className="mb-6 flex flex-col gap-2">
        <div className="flex items-center justify-between text-xs text-muted">
          <span>{t('onboarding.progress', { current: index + 1, total: STEPS.length })}</span>
          {index > 0 && (
            <button
              type="button"
              onClick={() => setStep(STEPS[index - 1]!)}
              className="inline-flex items-center gap-1 hover:text-text"
            >
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              {t('training.checkin.back')}
            </button>
          )}
        </div>
        <div
          className="h-1.5 overflow-hidden rounded-full bg-surface-2"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={STEPS.length}
          aria-valuenow={index + 1}
          aria-label={t('training.checkin.progressLabel')}
        >
          <div
            className="h-full rounded-full bg-accent transition-[width] duration-300"
            style={{ width: `${((index + 1) / STEPS.length) * 100}%` }}
          />
        </div>
      </div>

      {finish.error && <Alert>{formMessage(t, finish.error)}</Alert>}

      {plan.data && (
        <>
          {step === 'sports' && <SportsStep onNext={next} />}
          {step === 'schedule' && (
            <ScheduleStep initial={toDrafts(plan.data.schedule)} onNext={next} />
          )}
          {step === 'techniques' && (
            <TechniquesStep initial={toTechniqueDrafts(plan.data.techniques)} onNext={next} />
          )}
          {step === 'competition' && (
            <YesNoStep
              title={t('onboarding.competition.title')}
              hint={t('onboarding.competition.hint')}
              onNo={next}
              initialYes={plan.data.competitions.length > 0}
            >
              <CompetitionStepForm onNext={next} existing={plan.data.competitions[0]} />
            </YesNoStep>
          )}
          {step === 'weightCut' && (
            <YesNoStep
              title={t('onboarding.weightCut.title')}
              hint={t('onboarding.weightCut.hint')}
              onNo={next}
              initialYes={plan.data.weightCut !== null}
            >
              <WeightCutForm
                cut={plan.data.weightCut}
                competitions={plan.data.competitions}
                onDone={next}
                submitLabel={t('onboarding.finish')}
              />
            </YesNoStep>
          )}
        </>
      )}
    </div>
  );
}

function StepHeading({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="mb-5">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-1.5 text-muted">{hint}</p>
    </div>
  );
}

function SportsStep({ onNext }: { onNext: () => void }) {
  const { t } = useTranslation();
  const me = useCurrentUser();
  const [ids, setIds] = useState(me.profile.sports.map((s) => s.id));
  const [error, setError] = useState<string>();
  const save = useMeMutation((sportIds: string[]) =>
    api<Me>('/me/profile', { method: 'PATCH', body: { sportIds } }),
  );

  function submit() {
    if (ids.length === 0) {
      setError(t('onboarding.sports.required'));
      return;
    }
    save.mutate(ids, { onSuccess: onNext, onError: (err) => setError(formMessage(t, err)) });
  }

  return (
    <section>
      <StepHeading
        title={t('onboarding.sports.title', { name: me.profile.firstName })}
        hint={t('onboarding.sports.hint')}
      />
      <SportPicker
        value={ids}
        onChange={(v) => {
          setIds(v);
          setError(undefined);
        }}
      />
      {error && <p className="mt-3 text-sm text-danger">{error}</p>}
      <NextRow onNext={submit} busy={save.isPending} />
    </section>
  );
}

function ScheduleStep({ initial, onNext }: { initial: SlotDraft[]; onNext: () => void }) {
  const { t } = useTranslation();
  const sports = usePlanSports();
  const save = useSaveSchedule();
  const [drafts, setDrafts] = useState(initial);
  const [showErrors, setShowErrors] = useState(false);

  function submit() {
    if (Object.keys(scheduleErrors(drafts)).length) {
      setShowErrors(true);
      return;
    }
    save.mutate(toScheduleInput(drafts), { onSuccess: onNext });
  }

  return (
    <section>
      <StepHeading title={t('onboarding.schedule.title')} hint={t('onboarding.schedule.hint')} />
      <ScheduleEditor value={drafts} onChange={setDrafts} sports={sports} showErrors={showErrors} />
      {save.error && (
        <div className="mt-3">
          <Alert>{formMessage(t, save.error)}</Alert>
        </div>
      )}
      <NextRow
        onNext={submit}
        busy={save.isPending}
        onSkip={drafts.length === 0 ? undefined : onNext}
        skipLabel={t('onboarding.skip')}
      />
      {drafts.length === 0 && (
        <p className="mt-2 text-xs text-muted">{t('onboarding.schedule.empty')}</p>
      )}
    </section>
  );
}

function TechniquesStep({ initial, onNext }: { initial: TechniqueDraft[]; onNext: () => void }) {
  const { t } = useTranslation();
  const me = useCurrentUser();
  const save = useSaveTechniques();
  const [drafts, setDrafts] = useState(initial);

  return (
    <section>
      <StepHeading
        title={t('onboarding.techniques.title')}
        hint={t('onboarding.techniques.hint')}
      />
      <TechniqueEditor value={drafts} onChange={setDrafts} sports={me.profile.sports} />
      {save.error && (
        <div className="mt-3">
          <Alert>{formMessage(t, save.error)}</Alert>
        </div>
      )}
      <NextRow
        onNext={() => save.mutate(toTechniqueInput(drafts), { onSuccess: onNext })}
        busy={save.isPending}
        onSkip={onNext}
        skipLabel={t('onboarding.skip')}
      />
    </section>
  );
}

function CompetitionStepForm({
  onNext,
  existing,
}: {
  onNext: () => void;
  existing?: Parameters<typeof CompetitionForm>[0]['competition'];
}) {
  const { t } = useTranslation();
  const sports = usePlanSports();
  return (
    <CompetitionForm
      competition={existing}
      sports={sports}
      onDone={onNext}
      submitLabel={t('training.checkin.next')}
    />
  );
}

/** A yes/no question; "yes" opens the form below it, "no" goes on. */
function YesNoStep({
  title,
  hint,
  onNo,
  initialYes,
  children,
}: {
  title: string;
  hint: string;
  onNo: () => void;
  initialYes: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const [yes, setYes] = useState(initialYes);
  return (
    <section>
      <StepHeading title={title} hint={hint} />
      <div className="mb-6 grid grid-cols-2 gap-2">
        {[true, false].map((answer) => (
          <button
            key={String(answer)}
            type="button"
            aria-pressed={yes === answer && (answer || !initialYes)}
            onClick={() => (answer ? setYes(true) : onNo())}
            className={`min-h-14 rounded-xl border px-4 text-sm font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-accent ${
              answer && yes
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-border bg-surface hover:bg-surface-2'
            }`}
          >
            {answer ? t('training.checkin.injury.yes') : t('training.checkin.injury.no')}
          </button>
        ))}
      </div>
      {yes && children}
    </section>
  );
}

function NextRow({
  onNext,
  busy,
  onSkip,
  skipLabel,
}: {
  onNext: () => void;
  busy: boolean;
  onSkip?: () => void;
  skipLabel?: string;
}) {
  const { t } = useTranslation();
  return (
    <div className="mt-6 flex flex-wrap items-center gap-2">
      <Button onClick={onNext} disabled={busy} className="h-11 sm:px-6">
        {t('training.checkin.next')}
      </Button>
      {onSkip && (
        <Button variant="ghost" onClick={onSkip}>
          {skipLabel}
        </Button>
      )}
    </div>
  );
}
