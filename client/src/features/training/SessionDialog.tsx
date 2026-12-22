import {
  INJURY_NOTE_MAX,
  MAX_SESSION_MINUTES,
  REASON_MAX,
  REFLECTION_MAX,
  SCORES,
  SPORT_COLORS,
  TECHNIQUE_NAME_MAX,
  TRAINING_NAME_MAX,
  TRAINING_NAME_MIN,
  asksReason,
  isLastOfDay,
  sessionInputSchema,
  todayIn,
  toMinutes,
  type Gym,
  type PlannedTraining,
  type Punctuality,
  type SessionInput,
  type Sport,
  type TrainingSession,
} from '@pace/shared';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ListChecks,
  Minus,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useState, type KeyboardEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '../../components/Alert';
import { Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { TextArea, TextField } from '../../components/Field';
import { Toggle } from '../../components/Toggle';
import { apiFieldErrors, fieldMessage, formMessage, validate } from '../../lib/forms';
import { useCurrentUser } from '../auth/session';
import { GymPicker } from '../profile/GymPicker';
import { sportName } from '../profile/sports';
import { useNavigate } from 'react-router';
import { MissedForm } from '../plan/MissedDialog';
import { useAddTechnique, usePlan, useToday } from '../plan/queries';
import { SportOptions, usePlanSports } from '../plan/sports';
import { useDayLog } from '../recovery/queries';
import { SleepHours, formatSleepHours } from '../recovery/SleepHours';
import { formatDuration } from './format';
import {
  useDeleteSession,
  useRecentSessions,
  useSaveSession,
  useSaveSport,
  useSports,
} from './queries';

/**
 * Feedback on a training, one question per screen, in this order: sleep (only at the day's first
 * training), on time (and why late), how it went, energy, injuries, how the body feels (only after
 * the day's last training). Every answer that stands out asks why, so the reports can show the
 * reasons. The duration comes from the schedule (or the sport's usual length) and can be changed
 * in the summary.
 */
const STEPS = ['training', 'sleep', 'punctuality', 'rating', 'energy', 'injury', 'body'] as const;
/** A planned training already knows the sport and the time. */
const PLANNED_STEPS = ['sleep', 'punctuality', 'rating', 'energy', 'injury', 'body'] as const;
type Question = (typeof STEPS)[number];
/**
 * which: "did you train today?" for the day's planned trainings, before the questions;
 * missed: why not; duration and techniques are reached from the summary; saved: the
 * suggestion to tick off the to-do list.
 */
type Step = Question | 'which' | 'missed' | 'duration' | 'techniques' | 'summary' | 'saved';

/** Quick choices for the duration, in minutes. */
const DURATION_PRESETS = [30, 45, 60, 90, 120];
/** When neither the schedule nor the user says how long a training was. */
const DEFAULT_MINUTES = 60;

interface SessionDialogProps {
  open: boolean;
  /** The session to edit; without it a new session is created. */
  session?: TrainingSession;
  /** Pre-filled date for a new session. */
  date?: string;
  /** The planned training this check-in answers (from "did you train?"). */
  planned?: PlannedTraining;
  onClose: () => void;
}

export function SessionDialog({ open, session, date, planned, onClose }: SessionDialogProps) {
  const { t } = useTranslation();
  return (
    <Dialog
      open={open}
      size="lg"
      title={session ? t('training.form.editTitle') : t('training.form.newTitle')}
      onClose={onClose}
      closeLabel={t('common.close')}
    >
      {/* Remounted per session, so the form always starts from fresh values. */}
      {open && (
        <CheckIn
          key={session?.id ?? (planned ? `${planned.slotId}|${planned.date}` : date)}
          session={session}
          date={date}
          planned={planned}
          onDone={onClose}
        />
      )}
    </Dialog>
  );
}

interface Values {
  date: string;
  rating: number | null;
  ratingReason: string;
  punctuality: Punctuality | null;
  /** What the user typed; matched to one of their sports when saving. */
  training: string;
  lateReason: string;
  sleep: number | null;
  sleepReason: string;
  sleepHours: number | null;
  body: number | null;
  bodyReason: string;
  energy: number | null;
  energyReason: string;
  /** Minutes the user set themselves; null means "from the schedule". */
  minutes: number | null;
  injured: boolean | null;
  /**
   * Whether the injury is the one from the previous training, which then is not asked again.
   * null until answered: an edited session then follows what it stored.
   */
  sameInjury: boolean | null;
  injuryContinued: boolean | null;
  injuryNote: string;
  injuryCause: string;
  gym: Gym | null;
  reflection: string;
  shareDetails: boolean;
  /** Reps per technique id; 0 or missing means not done. */
  techniques: Record<string, number>;
}

const normalise = (name: string) => name.trim().replace(/\s+/g, ' ').toLocaleLowerCase();

/**
 * Logging a training as a short check-in: one question per screen, in a fixed order, so the
 * user never has to look for a field. A summary at the end shows every answer before saving;
 * after saving Grindlog suggests ticking off the sport's to-do list.
 */
function CheckIn({
  session,
  date,
  planned: plannedProp,
  onDone,
}: {
  session?: TrainingSession;
  date?: string;
  planned?: PlannedTraining;
  onDone: () => void;
}) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const me = useCurrentUser();
  const today = todayIn(me.profile.timezone);
  const sports = useSports();
  const saveSport = useSaveSport();
  const save = useSaveSession();
  const remove = useDeleteSession();
  const plan = usePlan();
  const todayPlan = useToday();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A planned training picked in the first step counts like one passed in.
  const [picked, setPicked] = useState<PlannedTraining | null>(null);
  const planned = plannedProp ?? picked ?? undefined;
  const startDate = session?.date ?? plannedProp?.date ?? (date && date <= today ? date : today);
  // The training before this one: with an injury there, Grindlog asks if it's still the same.
  const recent = useRecentSessions(startDate);
  const recentItems = recent.data?.items ?? [];
  const previous = session
    ? recentItems[recentItems.findIndex((x) => x.id === session.id) + 1]
    : recentItems[0];
  const previousInjury = previous?.injured ? previous : null;

  // Planned trainings of that day the user hasn't answered yet: "was it one of these?"
  const open =
    session || plannedProp
      ? []
      : [...(todayPlan.data?.due ?? []), ...(todayPlan.data?.today ?? [])].filter(
          (p, i, all) =>
            p.date === startDate &&
            (p.status === 'due' || p.status === 'upcoming') &&
            all.findIndex((q) => q.slotId === p.slotId && q.date === p.date) === i,
        );

  const [rawStep, setStep] = useState<Step>(
    session ? 'summary' : plannedProp ? PLANNED_STEPS[0] : open.length ? 'which' : STEPS[0],
  );
  // Set when a single answer is changed from the summary: go straight back afterwards.
  const [fromSummary, setFromSummary] = useState(Boolean(session));
  const [saved, setSaved] = useState<{ session: TrainingSession; input: SessionInput } | null>(
    null,
  );
  const [own, setValues] = useState<Values>(() => ({
    date: startDate,
    rating: session?.rating ?? null,
    ratingReason: session?.ratingReason ?? '',
    punctuality: session?.punctuality ?? null,
    training: session
      ? sportName(t, session.sport)
      : plannedProp
        ? sportName(t, plannedProp.sport)
        : '',
    lateReason: session?.lateReason ?? '',
    sleep: session?.sleep ?? null,
    sleepReason: session?.sleepReason ?? '',
    sleepHours: session?.sleepHours ?? null,
    body: session?.body ?? null,
    bodyReason: session?.bodyReason ?? '',
    energy: session?.energy ?? null,
    energyReason: session?.energyReason ?? '',
    minutes: session?.durationMinutes ?? null,
    injured: session ? session.injured : null,
    sameInjury: null,
    injuryContinued: session?.injuryContinued ?? null,
    injuryNote: session?.injuryNote ?? '',
    injuryCause: session?.injuryCause ?? '',
    gym: session ? session.gym : (me.profile.gyms[0] ?? null),
    reflection: session?.reflection ?? '',
    shareDetails: session?.shareDetails ?? false,
    techniques: Object.fromEntries((session?.techniques ?? []).map((x) => [x.techniqueId, x.reps])),
  }));
  // Sleep is asked once a day: in the morning on the home page or at the day's first training.
  // A later check-in that day takes that answer and skips the question; the summary still shows
  // it to change.
  const dayLog = useDayLog(own.date);
  const sameDay = session
    ? undefined
    : dayLog.data?.sleep != null
      ? dayLog.data
      : recentItems.find((x) => x.date === own.date && x.sleep !== null);
  const withSleep = (v: Values): Values =>
    sameDay && v.sleep === null
      ? {
          ...v,
          sleep: sameDay.sleep,
          sleepReason: sameDay.sleepReason ?? '',
          sleepHours: sameDay.sleepHours,
        }
      : v;
  const values = withSleep(own);
  const askSleep = !sameDay;
  // An earlier answer can arrive after the dialog opened: then the sleep question is skipped,
  // unless the user chose to change it from the summary.
  const step: Step = rawStep === 'sleep' && !askSleep && !fromSummary ? 'punctuality' : rawStep;
  const set = <K extends keyof Values>(key: K, value: Values[K]) => {
    // A new reason or number of hours keeps the copied sleep score it belongs to.
    setValues((v) => ({
      ...(key === 'sleepReason' || key === 'sleepHours' ? withSleep(v) : v),
      [key]: value,
    }));
    setError(null);
  };

  const allSports = sports.data ?? [];
  const slotId = session ? session.slotId : (planned?.slotId ?? null);
  const typedSport = findSport(allSports, values.training, t);
  // How long: what the user set, else the planned time, else the sport's usual time in the
  // schedule, else an hour.
  const usualSlot = plan.data?.schedule.find((s) => s.sport.id === typedSport?.id);
  const totalMinutes =
    values.minutes ??
    (planned
      ? plannedLength(planned)
      : usualSlot
        ? toMinutes(usualSlot.end) - toMinutes(usualSlot.start)
        : DEFAULT_MINUTES);

  // Every technique of every sport: a Muay Thai training can still have had a striking move.
  // What this training already stored is taken off the total, so the total adds up live.
  const focusSportId = saved?.session.sport.id ?? typedSport?.id;
  const stored = new Map(
    (saved ? saved.input.techniques : (session?.techniques ?? [])).map((x) => [
      x.techniqueId,
      x.reps,
    ]),
  );
  const listed: TechniqueRow[] = (plan.data?.techniques ?? []).map((x) => ({
    id: x.id,
    sportId: x.sportId,
    name: x.name,
    before: Math.max(0, x.total - (stored.get(x.id) ?? 0)),
  }));
  const techniqueRows: TechniqueRow[] = [
    ...listed,
    // Removed from the list since, but logged on this training.
    ...(session?.techniques ?? [])
      .filter((x) => !listed.some((l) => l.id === x.techniqueId))
      .map((x) => ({ id: x.techniqueId, sportId: x.sportId, name: x.name, before: 0 })),
  ];
  // The body is asked after the day's last training. A planned one is last when nothing else is
  // planned later that day; an unplanned one when no planned training that day is still open
  // and the body wasn't answered yet that day.
  const openThatDay = [...(todayPlan.data?.due ?? []), ...(todayPlan.data?.today ?? [])].some(
    (p) => p.date === values.date && (p.status === 'due' || p.status === 'upcoming'),
  );
  const askBody = session
    ? session.body !== null
    : planned
      ? isLastOfDay(plan.data?.schedule ?? [], planned)
      : !openThatDay && !recentItems.some((x) => x.date === values.date && x.body !== null);
  const steps: readonly Question[] = (planned ? PLANNED_STEPS : STEPS).filter(
    (s) => (s !== 'sleep' || askSleep) && (s !== 'body' || askBody),
  );

  function next(answered: Step = step) {
    const index = steps.indexOf(answered as Question);
    if (fromSummary || index === steps.length - 1) {
      setStep('summary');
      return;
    }
    setStep(steps[index + 1] ?? 'summary');
  }

  function back() {
    setError(null);
    const index = steps.indexOf(step as Question);
    if (fromSummary) setStep('summary');
    else if (index > 0) setStep(steps[index - 1]!);
    else if (open.length && !planned) setStep('which');
  }

  function pick(p: PlannedTraining | null) {
    setPicked(p);
    if (p) {
      setValues((v) => ({ ...v, training: sportName(t, p.sport), date: p.date, minutes: null }));
      setStep(PLANNED_STEPS[0]);
    } else {
      setStep(STEPS[0]);
    }
  }

  /** The first question without an answer, if any. */
  function firstUnanswered(): Step | null {
    if (values.training.trim().length < TRAINING_NAME_MIN) return 'training';
    if (values.punctuality === null) return 'punctuality';
    if (values.rating === null) return 'rating';
    if (values.energy === null) return 'energy';
    if (values.injured === null) return 'injury';
    if (values.injured && values.injuryContinued === null) return 'injury';
    // Older sessions were logged before this was asked; they may stay without it.
    if (values.sleep === null && !session) return 'sleep';
    if (values.body === null && askBody && !session) return 'body';
    if (totalMinutes < 1 || totalMinutes > MAX_SESSION_MINUTES) return 'duration';
    return null;
  }

  function edit(target: Step) {
    setFromSummary(true);
    setError(null);
    setStep(target);
  }

  /** The user's sport with this name, or a new sport of their own. */
  async function resolveSport(): Promise<Sport> {
    const existing = findSport(allSports, values.training, t);
    if (existing) return existing;
    const used = new Set(allSports.filter((s) => !s.slug).map((s) => s.color));
    const color = SPORT_COLORS.find((c) => !used.has(c)) ?? SPORT_COLORS[used.size % 10]!;
    return saveSport.mutateAsync({
      input: { name: values.training.trim().replace(/\s+/g, ' '), color },
    });
  }

  const showError = (err: unknown) => {
    const fields = Object.entries(apiFieldErrors(err));
    setError(fields.length ? fieldMessage(t, fields[0]![0], fields[0]![1])! : formMessage(t, err));
  };

  const doneTechniqueInput = () =>
    techniqueRows
      .filter((x) => (values.techniques[x.id] ?? 0) > 0)
      .map((x) => ({ techniqueId: x.id, reps: values.techniques[x.id]! }));

  async function submit() {
    const missing = firstUnanswered();
    if (missing) {
      edit(missing);
      return;
    }
    if (values.date > today) {
      setError(fieldMessage(t, 'date', 'in_future')!);
      return;
    }
    let sport: Sport;
    try {
      sport = await resolveSport();
    } catch (err) {
      setError(formMessage(t, err));
      return;
    }
    const { data, errors } = validate(sessionInputSchema, {
      date: values.date,
      sportId: sport.id,
      gymId: values.gym?.id ?? null,
      durationMinutes: totalMinutes,
      punctuality: values.punctuality,
      rating: values.rating,
      energy: values.energy,
      sleep: values.sleep,
      sleepHours: values.sleep === null ? null : values.sleepHours,
      body: values.body,
      // Older sessions keep the scores that are no longer asked.
      motivation: session?.motivation ?? null,
      intensity: session?.intensity ?? null,
      injured: values.injured ?? false,
      injuryNote: values.injured ? values.injuryNote : null,
      injuryCause: values.injured ? values.injuryCause : null,
      injuryContinued: values.injured ? values.injuryContinued : null,
      slotId,
      techniques: doneTechniqueInput(),
      // A reason only belongs to a score that asks for one.
      ratingReason: asksReason(values.rating) ? values.ratingReason : null,
      energyReason: asksReason(values.energy) ? values.energyReason : null,
      sleepReason: asksReason(values.sleep) ? values.sleepReason : null,
      bodyReason: asksReason(values.body) ? values.bodyReason : null,
      lateReason: values.punctuality === 'late' ? values.lateReason : null,
      reflection: values.reflection,
      shareDetails: values.shareDetails,
    });
    if (!data) {
      const [field, code] = Object.entries(errors)[0]!;
      setError(fieldMessage(t, field, code)!);
      return;
    }
    save.mutate(
      { id: session?.id, input: data },
      {
        onSuccess: (result) => {
          // Editing ends here; a new training goes on to filling in the techniques.
          if (session) onDone();
          else {
            setSaved({ session: result, input: data });
            setStep('saved');
          }
        },
        onError: showError,
      },
    );
  }

  /** After saving: store which techniques were done and how often. */
  function saveTechniques() {
    if (!saved) return;
    save.mutate(
      { id: saved.session.id, input: { ...saved.input, techniques: doneTechniqueInput() } },
      { onSuccess: onDone, onError: showError },
    );
  }

  const goToList = () => {
    onDone();
    void navigate('/plan#techniques');
  };

  const questionNumber = steps.indexOf(step as Question) + 1;
  const doneTechniques = techniqueRows.filter((x) => (values.techniques[x.id] ?? 0) > 0);
  const busy = save.isPending || saveSport.isPending;
  const savedSport = saved?.session.sport;

  return (
    <div className="flex flex-col gap-5">
      {questionNumber > 0 && (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>
              {t('training.checkin.progress', { current: questionNumber, total: steps.length })}
            </span>
            {(questionNumber > 1 || fromSummary || (open.length > 0 && !plannedProp)) && (
              <button
                type="button"
                onClick={back}
                className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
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
            aria-valuemax={steps.length}
            aria-valuenow={questionNumber}
            aria-label={t('training.checkin.progressLabel')}
          >
            <div
              className="h-full rounded-full bg-accent transition-[width] duration-300"
              style={{ width: `${(questionNumber / steps.length) * 100}%` }}
            />
          </div>
        </div>
      )}

      {planned && step !== 'summary' && step !== 'saved' && (
        <p className="tabular -mt-2 text-sm text-muted">
          {sportName(t, planned.sport)} · {planned.start} – {planned.end}
        </p>
      )}

      {step === 'which' && (
        <Question title={t('plan.today.didYouTrain')} hint={t('training.checkin.which.hint')}>
          <div className="flex flex-col gap-2">
            {open.map((p) => (
              <div
                key={p.slotId}
                className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface px-4 py-3 text-sm"
              >
                <span
                  className="size-3 shrink-0 rounded-full"
                  style={{ backgroundColor: p.sport.color }}
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{sportName(t, p.sport)}</span>
                  <span className="tabular block text-muted">
                    {p.start} – {p.end}
                  </span>
                </span>
                <span className="flex gap-2">
                  <Button className="h-10 px-4" onClick={() => pick(p)}>
                    <Check className="size-4" aria-hidden="true" />
                    {t('plan.today.yes')}
                  </Button>
                  <Button
                    variant="secondary"
                    className="h-10 px-4"
                    onClick={() => {
                      setPicked(p);
                      setStep('missed');
                    }}
                  >
                    <X className="size-4" aria-hidden="true" />
                    {t('plan.today.no')}
                  </Button>
                </span>
              </div>
            ))}
            <button
              type="button"
              onClick={() => pick(null)}
              className="min-h-12 rounded-xl border border-dashed border-border px-4 py-3 text-left text-sm font-medium hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent"
            >
              {t('training.checkin.which.other')}
            </button>
          </div>
        </Question>
      )}

      {step === 'missed' && picked && <MissedForm planned={picked} onDone={onDone} />}

      {step === 'training' && (
        <TrainingStep
          value={values.training}
          sports={allSports}
          ownSportIds={me.profile.sports.map((s) => s.id)}
          onChange={(v) => set('training', v)}
          onNext={() => next('training')}
        />
      )}

      {step === 'punctuality' && (
        <Question
          title={t('training.checkin.punctuality.question')}
          hint={t('training.checkin.tapHint')}
        >
          <Choices
            columns={2}
            value={values.punctuality}
            options={(['on_time', 'late'] as const).map((p) => ({
              value: p,
              label: t(`training.punctuality.${p}`),
            }))}
            onChange={(v) => {
              set('punctuality', v);
              if (v === 'on_time') next('punctuality');
            }}
          />
          {values.punctuality === 'late' && (
            <ReasonForm
              label={t('training.checkin.punctuality.lateReason')}
              placeholder={t('training.checkin.punctuality.latePlaceholder')}
              value={values.lateReason}
              onChange={(v) => set('lateReason', v)}
              onNext={() => next('punctuality')}
            />
          )}
        </Question>
      )}

      {(['rating', 'energy', 'sleep', 'body'] as const).map(
        (name) =>
          step === name && (
            <Question
              key={name}
              title={t(`training.checkin.${name}.question`)}
              hint={t(
                name === 'sleep'
                  ? 'training.checkin.sleep.hoursHint'
                  : 'training.checkin.scoreHint',
              )}
            >
              {name === 'sleep' && (
                <SleepHours value={values.sleepHours} onChange={(h) => set('sleepHours', h)} />
              )}
              <ScoreChoice
                name={name}
                value={values[name]}
                onChange={(v) => {
                  set(name, v);
                  if (!asksReason(v)) next(name);
                }}
              />
              {asksReason(values[name]) && (
                <ReasonForm
                  key={values[name]! > 3 ? 'up' : 'down'}
                  label={t(`training.checkin.${name}.reason.${reasonKey(name, values[name]!)}`)}
                  placeholder={t(
                    `training.checkin.${name}.reason.${reasonKey(name, values[name]!)}Placeholder`,
                  )}
                  value={values[`${name}Reason`]}
                  onChange={(v) => set(`${name}Reason`, v)}
                  onNext={() => next(name)}
                />
              )}
            </Question>
          ),
      )}

      {step === 'duration' && (
        <DurationStep
          minutes={totalMinutes}
          onChange={(minutes) => set('minutes', minutes)}
          onNext={() => setStep('summary')}
        />
      )}

      {step === 'injury' && (
        <InjuryStep
          injured={values.injured}
          same={values.sameInjury ?? isSameInjury(session, previousInjury)}
          previous={previousInjury}
          continued={values.injuryContinued}
          note={values.injuryNote}
          cause={values.injuryCause}
          onAnswer={(answer) => {
            const wasSame = values.sameInjury ?? isSameInjury(session, previousInjury);
            setValues((v) => ({
              ...v,
              injured: answer !== 'none',
              sameInjury: answer === 'same',
              // The same injury keeps what the user wrote last time; a new one starts empty.
              injuryNote:
                answer === 'same'
                  ? (previousInjury?.injuryNote ?? '')
                  : wasSame
                    ? ''
                    : v.injuryNote,
              injuryCause:
                answer === 'same'
                  ? (previousInjury?.injuryCause ?? '')
                  : wasSame
                    ? ''
                    : v.injuryCause,
            }));
            setError(null);
            if (answer === 'none') next('injury');
          }}
          onContinued={(continued) => set('injuryContinued', continued)}
          onNote={(note) => set('injuryNote', note)}
          onCause={(cause) => set('injuryCause', cause)}
          onNext={() => next('injury')}
        />
      )}

      {step === 'techniques' && (
        <TechniquesStep
          rows={techniqueRows}
          focusSportId={focusSportId}
          value={values.techniques}
          onChange={(techniques) => set('techniques', techniques)}
          onNext={saved ? saveTechniques : () => setStep('summary')}
          nextLabel={saved ? t('common.save') : undefined}
          busy={busy}
          onEditList={goToList}
        />
      )}

      {step === 'saved' && savedSport && (
        <div className="flex flex-col gap-4">
          <p className="flex items-center gap-2 text-lg font-semibold">
            <CheckCircle2 className="size-6 text-success" aria-hidden="true" />
            {t('training.checkin.saved.title')}
          </p>
          <p className="text-sm text-muted">
            {t('training.checkin.saved.toList', { sport: sportName(t, savedSport) })}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button className="h-11 sm:px-6" onClick={() => setStep('techniques')}>
              <ListChecks className="size-4" aria-hidden="true" />
              {t('training.checkin.saved.openList')}
            </Button>
            <Button variant="ghost" className="h-11" onClick={onDone}>
              {t('training.checkin.saved.done')}
            </Button>
          </div>
        </div>
      )}

      {step === 'summary' && (
        <>
          <div>
            <h3 className="text-base font-semibold">{t('training.checkin.summary.title')}</h3>
            <p className="mt-1 text-sm text-muted">{t('training.checkin.summary.hint')}</p>
          </div>
          <dl className="divide-y divide-border rounded-xl border border-border">
            <SummaryRow
              label={t('training.checkin.training.short')}
              value={values.training.trim()}
              detail={planned ? `${planned.start} – ${planned.end}` : ''}
              onEdit={planned ? undefined : () => edit('training')}
            />
            <SummaryRow
              label={t('training.checkin.duration.short')}
              value={formatDuration(totalMinutes)}
              onEdit={() => edit('duration')}
            />
            <SummaryRow
              label={t('training.checkin.punctuality.short')}
              value={values.punctuality && t(`training.punctuality.${values.punctuality}`)}
              detail={values.punctuality === 'late' ? values.lateReason.trim() : ''}
              onEdit={() => edit('punctuality')}
            />
            <SummaryRow
              label={t('training.checkin.rating.short')}
              value={values.rating ? t(`training.checkin.rating.labels.${values.rating}`) : null}
              detail={asksReason(values.rating) ? values.ratingReason.trim() : ''}
              onEdit={() => edit('rating')}
            />
            <SummaryRow
              label={t('training.checkin.energy.short')}
              value={values.energy ? t(`training.checkin.energy.labels.${values.energy}`) : null}
              detail={asksReason(values.energy) ? values.energyReason.trim() : ''}
              onEdit={() => edit('energy')}
            />
            <SummaryRow
              label={t('training.checkin.sleep.short')}
              value={
                values.sleep
                  ? [
                      t(`training.checkin.sleep.labels.${values.sleep}`),
                      values.sleepHours === null
                        ? ''
                        : t('recovery.hours.value', {
                            value: formatSleepHours(values.sleepHours, i18n.language),
                          }),
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  : null
              }
              detail={asksReason(values.sleep) ? values.sleepReason.trim() : ''}
              onEdit={() => edit('sleep')}
            />
            <SummaryRow
              label={t('training.checkin.injury.short')}
              value={
                values.injured === null
                  ? null
                  : values.injured
                    ? values.injuryNote.trim() || t('training.checkin.injury.yes')
                    : t('training.checkin.injury.no')
              }
              detail={
                values.injured
                  ? [
                      values.injuryContinued === null
                        ? ''
                        : t(
                            values.injuryContinued
                              ? 'training.checkin.injury.continuedYes'
                              : 'training.checkin.injury.continuedNo',
                          ),
                      values.injuryCause.trim(),
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  : ''
              }
              onEdit={() => edit('injury')}
            />
            {(askBody || values.body !== null) && (
              <SummaryRow
                label={t('training.checkin.body.short')}
                value={values.body ? t(`training.checkin.body.labels.${values.body}`) : null}
                detail={asksReason(values.body) ? values.bodyReason.trim() : ''}
                onEdit={() => edit('body')}
              />
            )}
            {session && (
              <SummaryRow
                label={t('training.checkin.techniques.short')}
                value={
                  doneTechniques.length
                    ? t('training.checkin.techniques.summary', { count: doneTechniques.length })
                    : t('training.checkin.techniques.none')
                }
                detail={doneTechniques
                  .map((x) => `${x.name} ${values.techniques[x.id]}×`)
                  .join(' · ')}
                onEdit={() => edit('techniques')}
              />
            )}
          </dl>

          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              type="date"
              label={t('training.fields.date')}
              value={values.date}
              max={today}
              min="2000-01-01"
              disabled={Boolean(planned)}
              onChange={(e) => set('date', e.target.value)}
            />
            <div className="flex flex-col gap-1.5">
              <p className="text-sm font-medium">{t('training.fields.gym')}</p>
              <GymPicker
                value={values.gym}
                onChange={(gym) => set('gym', gym)}
                suggestions={me.profile.gyms}
              />
            </div>
          </div>

          <TextArea
            label={t('training.checkin.summary.reflection')}
            value={values.reflection}
            maxLength={REFLECTION_MAX}
            rows={3}
            placeholder={t('training.form.reflectionPlaceholder')}
            onChange={(e) => set('reflection', e.target.value)}
            hint={t('training.form.reflectionHint')}
          />

          <div className="-my-3">
            <Toggle
              label={t('training.fields.shareDetails')}
              description={t('training.form.shareDetailsHelp')}
              checked={values.shareDetails}
              onChange={(v) => set('shareDetails', v)}
            />
          </div>
        </>
      )}

      {(error || remove.error) && <Alert>{error ?? formMessage(t, remove.error)}</Alert>}

      {step === 'summary' && (
        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
          <Button onClick={submit} disabled={busy}>
            {session ? t('common.save') : t('training.form.create')}
          </Button>
          <Button variant="ghost" onClick={onDone}>
            {t('common.cancel')}
          </Button>
          {session &&
            (confirmDelete ? (
              <span className="ml-auto flex items-center gap-2">
                <span className="text-sm text-muted">{t('training.form.deleteConfirm')}</span>
                <Button
                  className="bg-danger text-white hover:bg-danger/90"
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(session.id, { onSuccess: onDone })}
                >
                  {t('training.form.delete')}
                </Button>
              </span>
            ) : (
              <Button
                variant="ghost"
                className="ml-auto text-danger hover:text-danger"
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 className="size-4" aria-hidden="true" />
                {t('training.form.delete')}
              </Button>
            ))}
        </div>
      )}
    </div>
  );
}

/** Which translated "why" question fits a score: good/bad, high/low. */
function reasonKey(name: 'body' | 'energy' | 'rating' | 'sleep', score: number) {
  const up = score > 3;
  if (name === 'energy') return up ? 'high' : 'low';
  return up ? 'good' : 'bad';
}

function Question({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <fieldset className="flex flex-col gap-4">
      <legend className="mb-4 flex flex-col gap-1">
        <span className="text-xl font-semibold tracking-tight">{title}</span>
        {hint && <span className="text-sm text-muted">{hint}</span>}
      </legend>
      {children}
    </fieldset>
  );
}

/** Big buttons; picking one answers the question. */
function Choices<T extends string | number | boolean>({
  value,
  options,
  columns,
  onChange,
}: {
  value: T | null;
  options: { value: T; label: string; detail?: string }[];
  columns: 2 | 3 | 5;
  onChange: (value: T) => void;
}) {
  return (
    <div
      className={`grid gap-2 ${
        columns === 2
          ? 'grid-cols-2'
          : columns === 3
            ? 'grid-cols-1 sm:grid-cols-3'
            : 'grid-cols-1 sm:grid-cols-5'
      }`}
    >
      {options.map((o) => {
        const selected = value === o.value;
        return (
          <button
            key={String(o.value)}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(o.value)}
            className={`flex min-h-14 items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-accent sm:flex-col sm:justify-center sm:gap-1 sm:text-center ${
              selected
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-border bg-surface hover:bg-surface-2'
            }`}
          >
            {o.detail && <span className="tabular text-lg font-semibold">{o.detail}</span>}
            <span>{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

function ScoreChoice({
  name,
  value,
  onChange,
}: {
  name: 'rating' | 'energy' | 'sleep' | 'body';
  value: number | null;
  onChange: (value: number) => void;
}) {
  const { t } = useTranslation();
  return (
    <Choices
      columns={5}
      value={value}
      options={SCORES.map((score) => ({
        value: score,
        detail: String(score),
        label: t(`training.checkin.${name}.labels.${score}`),
      }))}
      onChange={onChange}
    />
  );
}

function TrainingStep({
  value,
  sports,
  ownSportIds,
  onChange,
  onNext,
}: {
  value: string;
  sports: Sport[];
  ownSportIds: string[];
  onChange: (value: string) => void;
  onNext: () => void;
}) {
  const { t } = useTranslation();
  const [error, setError] = useState<string | null>(null);
  // The user's profile sports and own sports first: those are what they usually do.
  // Every other sport is one tap away below them.
  const byName = (x: Sport, y: Sport) => sportName(t, x).localeCompare(sportName(t, y));
  const mine = sports.filter((s) => ownSportIds.includes(s.id) || !s.slug).sort(byName);
  const others = sports.filter((s) => !mine.includes(s)).sort(byName);
  const pick = (s: Sport) => {
    onChange(sportName(t, s));
    setError(null);
  };

  function submit() {
    const length = value.trim().length;
    if (length < TRAINING_NAME_MIN) {
      setError(t('training.checkin.training.tooShort'));
      return;
    }
    onNext();
  }

  return (
    <Question
      title={t('training.checkin.training.question')}
      hint={t('training.checkin.training.hint')}
    >
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <TextField
          label={t('training.checkin.training.label')}
          value={value}
          maxLength={TRAINING_NAME_MAX}
          autoFocus
          list="pace-training-names"
          placeholder={t('training.checkin.training.placeholder')}
          onChange={(e) => {
            onChange(e.target.value);
            setError(null);
          }}
          error={error ?? undefined}
        />
        <datalist id="pace-training-names">
          {sports.map((s) => (
            <option key={s.id} value={sportName(t, s)} />
          ))}
        </datalist>
        <SportChips title={t('training.checkin.training.recent')} sports={mine} onPick={pick} />
        <SportChips title={t('training.checkin.training.others')} sports={others} onPick={pick} />
        <NextButton />
      </form>
    </Question>
  );
}

/** Only reached from the summary, to correct the duration taken from the schedule. */
function DurationStep({
  minutes: initial,
  onChange,
  onNext,
}: {
  minutes: number;
  onChange: (minutes: number) => void;
  onNext: () => void;
}) {
  const { t } = useTranslation();
  const [error, setError] = useState<string | null>(null);
  const [hours, setHours] = useState(String(Math.floor(initial / 60)));
  const [minutes, setMinutes] = useState(String(initial % 60));
  const total = Number(hours || 0) * 60 + Number(minutes || 0);
  const change = (h: string, m: string) => {
    setHours(h);
    setMinutes(m);
    setError(null);
    const next = Number(h || 0) * 60 + Number(m || 0);
    if (Number.isFinite(next) && next >= 1 && next <= MAX_SESSION_MINUTES) onChange(next);
  };

  function submit() {
    if (!Number.isFinite(total) || total < 1) {
      setError(t('training.checkin.duration.required'));
      return;
    }
    if (total > MAX_SESSION_MINUTES) {
      setError(t('training.checkin.duration.tooLong'));
      return;
    }
    onNext();
  }

  return (
    <Question
      title={t('training.checkin.duration.question')}
      hint={t('training.checkin.duration.hint')}
    >
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {DURATION_PRESETS.map((preset) => {
            const selected = total === preset;
            return (
              <button
                key={preset}
                type="button"
                aria-pressed={selected}
                onClick={() => change(String(Math.floor(preset / 60)), String(preset % 60))}
                className={`tabular min-h-12 rounded-xl border px-3 text-sm font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-accent ${
                  selected
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-border bg-surface hover:bg-surface-2'
                }`}
              >
                {formatDuration(preset)}
              </button>
            );
          })}
        </div>
        <p className="text-xs text-muted">{t('training.checkin.duration.custom')}</p>
        <div className="grid grid-cols-2 gap-2">
          <TextField
            type="number"
            inputMode="numeric"
            label={t('training.form.hours')}
            value={hours}
            min={0}
            max={24}
            onChange={(e) => change(e.target.value, minutes)}
          />
          <TextField
            type="number"
            inputMode="numeric"
            label={t('training.form.minutes')}
            value={minutes}
            min={0}
            max={59}
            step={5}
            onChange={(e) => change(hours, e.target.value)}
          />
        </div>
        {error && <p className="text-xs text-danger">{error}</p>}
        <NextButton />
      </form>
    </Question>
  );
}

type InjuryAnswer = 'none' | 'same' | 'new';

/** An edited session whose injury text matches the previous training was logged as "the same". */
function isSameInjury(session: TrainingSession | undefined, previous: TrainingSession | null) {
  return Boolean(
    session?.injured &&
    previous &&
    (session.injuryNote ?? '') === (previous.injuryNote ?? '') &&
    (session.injuryCause ?? '') === (previous.injuryCause ?? ''),
  );
}

function InjuryStep({
  injured,
  same,
  previous,
  continued,
  note,
  cause,
  onAnswer,
  onContinued,
  onNote,
  onCause,
  onNext,
}: {
  injured: boolean | null;
  same: boolean;
  /** The previous training, when the user had an injury there. */
  previous: TrainingSession | null;
  continued: boolean | null;
  note: string;
  cause: string;
  onAnswer: (answer: InjuryAnswer) => void;
  onContinued: (continued: boolean) => void;
  onNote: (note: string) => void;
  onCause: (cause: string) => void;
  onNext: () => void;
}) {
  const { t } = useTranslation();
  const [missing, setMissing] = useState(false);
  const answer: InjuryAnswer | null =
    injured === null ? null : !injured ? 'none' : same && previous ? 'same' : 'new';
  const previousText = previous?.injuryNote?.trim() || previous?.injuryCause?.trim() || '';
  return (
    <Question
      title={t(
        previous ? 'training.checkin.injury.questionAgain' : 'training.checkin.injury.question',
      )}
      hint={
        previous
          ? previousText
            ? t('training.checkin.injury.previousHint', { injury: previousText })
            : t('training.checkin.injury.previousHintEmpty')
          : t('training.checkin.tapHint')
      }
    >
      {previous ? (
        <Choices
          columns={3}
          value={answer}
          options={[
            { value: 'same', label: t('training.checkin.injury.same') },
            { value: 'new', label: t('training.checkin.injury.new') },
            { value: 'none', label: t('training.checkin.injury.none') },
          ]}
          onChange={onAnswer}
        />
      ) : (
        <Choices
          columns={2}
          value={answer}
          options={[
            { value: 'none', label: t('training.checkin.injury.no') },
            { value: 'new', label: t('training.checkin.injury.yes') },
          ]}
          onChange={onAnswer}
        />
      )}
      {injured && (
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (continued === null) {
              setMissing(true);
              return;
            }
            onNext();
          }}
        >
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-medium">
              {t('training.checkin.injury.continuedQuestion')}
            </legend>
            <Choices
              columns={2}
              value={continued}
              options={[
                { value: true, label: t('training.checkin.injury.continuedYes') },
                { value: false, label: t('training.checkin.injury.continuedNo') },
              ]}
              onChange={(v) => {
                onContinued(v);
                setMissing(false);
              }}
            />
            {missing && (
              <p className="text-xs text-danger">
                {t('training.checkin.injury.continuedRequired')}
              </p>
            )}
          </fieldset>
          {answer !== 'same' && (
            <>
              <TextArea
                label={t('training.checkin.injury.noteLabel')}
                value={note}
                maxLength={INJURY_NOTE_MAX}
                rows={3}
                placeholder={t('training.checkin.injury.notePlaceholder')}
                onChange={(e) => onNote(e.target.value)}
              />
              <TextArea
                label={t('training.checkin.injury.causeLabel')}
                value={cause}
                maxLength={REASON_MAX}
                rows={3}
                placeholder={t('training.checkin.injury.causePlaceholder')}
                onChange={(e) => onCause(e.target.value)}
                hint={t('training.checkin.injury.noteHint')}
              />
            </>
          )}
          <NextButton />
        </form>
      )}
    </Question>
  );
}

function NextButton() {
  const { t } = useTranslation();
  return (
    <Button type="submit" className="h-11 self-stretch sm:self-start sm:px-6">
      {t('training.checkin.next')}
    </Button>
  );
}

function SummaryRow({
  label,
  value,
  detail,
  onEdit,
}: {
  label: string;
  value: string | null | false;
  /** The reason the user gave, shown under the answer. */
  detail?: string;
  /** Left out for an answer that can't be changed here (e.g. the sport of a planned training). */
  onEdit?: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <dt className="w-32 shrink-0 text-sm text-muted">{label}</dt>
      <dd className="flex min-w-0 flex-1 items-center gap-2 text-sm font-medium">
        {value ? (
          <>
            <Check className="size-4 shrink-0 self-start text-success" aria-hidden="true" />
            <span className="flex min-w-0 flex-col">
              <span className="truncate">{value}</span>
              {detail && (
                <span className="line-clamp-2 text-xs font-normal text-muted">{detail}</span>
              )}
            </span>
          </>
        ) : (
          <span className="text-muted">{t('training.checkin.summary.missing')}</span>
        )}
      </dd>
      {onEdit && (
        <button
          type="button"
          onClick={onEdit}
          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-accent hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent"
          aria-label={`${t('training.checkin.summary.edit')}: ${label}`}
        >
          <Pencil className="size-3.5" aria-hidden="true" />
          {t('training.checkin.summary.edit')}
        </button>
      )}
    </div>
  );
}

/** An optional "why" question under a score; the user can skip it with Next. */
function ReasonForm({
  label,
  placeholder,
  value,
  onChange,
  onNext,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  onNext: () => void;
}) {
  const { t } = useTranslation();
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        onNext();
      }}
    >
      <TextArea
        label={label}
        value={value}
        maxLength={REASON_MAX}
        rows={3}
        autoFocus
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        hint={t('training.checkin.reasonHint')}
      />
      <NextButton />
    </form>
  );
}

interface TechniqueRow {
  id: string;
  sportId: string;
  name: string;
  /** Done in other trainings, so before this one. */
  before: number;
}

/** Minutes of a planned training. */
const plannedLength = (p: PlannedTraining) => toMinutes(p.end) - toMinutes(p.start);

/** The sport whose (translated or own) name matches what the user typed. */
function findSport(sports: Sport[], typed: string, t: ReturnType<typeof useTranslation>['t']) {
  const wanted = normalise(typed);
  if (!wanted) return undefined;
  return sports.find((s) => normalise(sportName(t, s)) === wanted || normalise(s.name) === wanted);
}

/**
 * What the user did, from the technique lists of every sport: count with + and − how often
 * each technique was done. It adds up to the total over all trainings. Something new can be
 * added right here. Skipping is fine.
 */
function TechniquesStep({
  rows,
  focusSportId,
  value,
  onChange,
  onNext,
  nextLabel,
  busy,
  onEditList,
}: {
  rows: TechniqueRow[];
  /** The sport of this training: its list comes first and is always open. */
  focusSportId: string | undefined;
  value: Record<string, number>;
  onChange: (value: Record<string, number>) => void;
  onNext: () => void;
  nextLabel?: string;
  busy?: boolean;
  /** Goes to the technique lists, to rename or remove items. */
  onEditList: () => void;
}) {
  const { t } = useTranslation();
  const sports = usePlanSports().all;
  const [search, setSearch] = useState('');
  const setReps = (id: string, reps: number) =>
    onChange({ ...value, [id]: Math.max(0, Math.min(1000, reps)) });

  const wanted = normalise(search);
  const shown = wanted ? rows.filter((r) => normalise(r.name).includes(wanted)) : rows;
  // The training's sport first, then the other sports in their usual order.
  const order = (id: string) =>
    id === focusSportId ? -1 : sports.findIndex((s) => s.id === id) + 1 || sports.length + 1;
  const groups = [...new Set(shown.map((r) => r.sportId))]
    .sort((a, b) => order(a) - order(b))
    .map((sportId) => ({
      sportId,
      sport: sports.find((s) => s.id === sportId),
      rows: shown.filter((r) => r.sportId === sportId),
    }));

  const list = (items: TechniqueRow[]) => (
    <ul className="flex flex-col gap-2">
      {items.map((row) => {
        const reps = value[row.id] ?? 0;
        return (
          <li
            key={row.id}
            className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 ${
              reps > 0 ? 'border-success/40 bg-success/5' : 'border-border'
            }`}
          >
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">{row.name}</span>
              <span className="tabular block text-xs text-muted">
                {t('training.checkin.techniques.total', { count: row.before + reps })}
              </span>
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setReps(row.id, reps - 1)}
                disabled={reps === 0}
                className="flex size-9 items-center justify-center rounded-lg border border-border hover:bg-surface-2 disabled:opacity-40"
                aria-label={`${t('training.checkin.techniques.less')}: ${row.name}`}
              >
                <Minus className="size-4" aria-hidden="true" />
              </button>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={1000}
                value={reps}
                onChange={(e) => setReps(row.id, Math.round(Number(e.target.value) || 0))}
                className="tabular h-9 w-14 rounded-lg border border-border bg-surface text-center text-sm focus-visible:outline-2 focus-visible:outline-accent"
                aria-label={`${t('training.checkin.techniques.reps')}: ${row.name}`}
              />
              <button
                type="button"
                onClick={() => setReps(row.id, reps + 1)}
                className="flex size-9 items-center justify-center rounded-lg border border-border hover:bg-surface-2"
                aria-label={`${t('training.checkin.techniques.more')}: ${row.name}`}
              >
                <Plus className="size-4" aria-hidden="true" />
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );

  const heading = (sport: Sport | undefined, items: TechniqueRow[]) => {
    const done = items.filter((r) => (value[r.id] ?? 0) > 0).length;
    return (
      <span className="flex items-center gap-2 text-sm font-medium">
        <span
          className="size-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: sport?.color ?? 'currentColor' }}
          aria-hidden="true"
        />
        {sport ? sportName(t, sport) : t('training.checkin.techniques.otherSport')}
        <span className="text-xs font-normal text-muted">
          {done
            ? t('training.checkin.techniques.summary', { count: done })
            : t('plan.techniques.count', { count: items.length })}
        </span>
      </span>
    );
  };

  return (
    <Question
      title={t('training.checkin.techniques.question')}
      hint={t('training.checkin.techniques.hint')}
    >
      {rows.length > 6 && (
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('training.checkin.techniques.search')}
          aria-label={t('training.checkin.techniques.search')}
          className="h-10 rounded-lg border border-border bg-surface px-3 text-sm focus-visible:outline-2 focus-visible:outline-accent"
        />
      )}
      {wanted && groups.length === 0 && (
        <p className="text-sm text-muted">{t('training.checkin.techniques.noMatch')}</p>
      )}
      {groups.map((g) =>
        g.sportId === focusSportId || wanted ? (
          <section key={g.sportId} className="flex flex-col gap-2">
            {heading(g.sport, g.rows)}
            {list(g.rows)}
          </section>
        ) : (
          <details
            key={g.sportId}
            open={g.rows.some((r) => (value[r.id] ?? 0) > 0) || undefined}
            className="group rounded-xl border border-border px-3 py-2.5 [&[open]]:pb-3"
          >
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
              {heading(g.sport, g.rows)}
              <Plus className="size-4 text-muted group-open:rotate-45" aria-hidden="true" />
            </summary>
            <div className="mt-3">{list(g.rows)}</div>
          </details>
        ),
      )}
      <AddDoneTechnique
        focusSportId={focusSportId}
        initialName={groups.length === 0 ? search : ''}
        onAdded={(id, reps) => {
          onChange({ ...value, [id]: Math.max(1, Math.min(1000, (value[id] ?? 0) + reps)) });
          setSearch('');
        }}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={onNext} disabled={busy} className="h-11 sm:px-6">
          {nextLabel ?? t('training.checkin.next')}
        </Button>
        <Button variant="ghost" onClick={onEditList}>
          <Pencil className="size-4" aria-hidden="true" />
          {t('training.checkin.techniques.editList')}
        </Button>
      </div>
    </Question>
  );
}

/** A technique that isn't on any list yet: pick its sport, name it and say how often. */
function AddDoneTechnique({
  focusSportId,
  initialName,
  onAdded,
}: {
  focusSportId: string | undefined;
  initialName: string;
  onAdded: (techniqueId: string, reps: number) => void;
}) {
  const { t } = useTranslation();
  const sports = usePlanSports();
  const add = useAddTechnique();
  const [sportId, setSportId] = useState(focusSportId ?? sports.all[0]?.id ?? '');
  const [name, setName] = useState<string | null>(null);
  const [reps, setReps] = useState('1');
  const [error, setError] = useState<string | null>(null);
  const typed = name ?? initialName;

  function submit() {
    const clean = typed.trim().replace(/\s+/g, ' ');
    if (clean.length < 2) {
      setError(t('plan.techniques.tooShort'));
      return;
    }
    if (!sportId) return;
    add.mutate(
      { sportId, name: clean },
      {
        onSuccess: (plan) => {
          const added = plan.techniques.find(
            (x) => x.sportId === sportId && x.name.toLowerCase() === clean.toLowerCase(),
          );
          if (added) onAdded(added.id, Math.max(1, Math.round(Number(reps)) || 1));
          setName(null);
          setReps('1');
          setError(null);
        },
        onError: (err) =>
          setError(
            apiFieldErrors(err).name === 'too_many'
              ? t('training.checkin.techniques.tooMany')
              : formMessage(t, err),
          ),
      },
    );
  }

  const field =
    'h-10 rounded-lg border border-border bg-surface px-3 text-sm focus-visible:outline-2 focus-visible:outline-accent';
  const onEnter = (e: KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      submit();
    }
  };

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-dashed border-border p-3">
      <p className="text-sm font-medium">{t('training.checkin.techniques.addTitle')}</p>
      <div className="grid grid-cols-[1fr_4.5rem] gap-2 sm:grid-cols-[10rem_1fr_4.5rem_auto]">
        <select
          value={sportId}
          onChange={(e) => setSportId(e.target.value)}
          aria-label={t('training.checkin.techniques.addSport')}
          className={`${field} col-span-2 px-2 sm:col-span-1`}
        >
          <SportOptions sports={sports} />
        </select>
        <input
          value={typed}
          maxLength={TECHNIQUE_NAME_MAX}
          placeholder={t('plan.techniques.placeholder')}
          aria-label={t('plan.techniques.name')}
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
          onKeyDown={onEnter}
          className={field}
        />
        <input
          type="number"
          inputMode="numeric"
          min={1}
          max={1000}
          value={reps}
          onChange={(e) => setReps(e.target.value)}
          onKeyDown={onEnter}
          aria-label={t('training.checkin.techniques.reps')}
          className={`${field} tabular text-center`}
        />
        <Button
          variant="secondary"
          onClick={submit}
          disabled={add.isPending}
          className="col-span-2 h-10 sm:col-span-1"
        >
          <Plus className="size-4" aria-hidden="true" />
          {t('plan.techniques.add')}
        </Button>
      </div>
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}

function SportChips({
  title,
  sports,
  onPick,
}: {
  title: string;
  sports: Sport[];
  onPick: (sport: Sport) => void;
}) {
  const { t } = useTranslation();
  if (sports.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs text-muted">{title}</p>
      <div className="flex flex-wrap gap-2">
        {sports.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => onPick(s)}
            className="inline-flex items-center gap-2 rounded-full border border-border px-3 py-1.5 text-sm hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent"
          >
            <span
              className="size-2.5 rounded-full"
              style={{ backgroundColor: s.color }}
              aria-hidden="true"
            />
            {sportName(t, s)}
          </button>
        ))}
      </div>
    </div>
  );
}
