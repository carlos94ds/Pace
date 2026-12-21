import {
  MISSED_NOTE_MAX,
  MISSED_REASONS,
  REASON_MAX,
  SCORES,
  asksReason,
  isLastOfDay,
  type MissedReason,
  type PlannedTraining,
} from '@pace/shared';
import {
  Bed,
  BatteryLow,
  HeartPulse,
  MoreHorizontal,
  Thermometer,
  type LucideIcon,
} from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '../../components/Alert';
import { Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { TextArea } from '../../components/Field';
import { formMessage } from '../../lib/forms';
import { sportName } from '../profile/sports';
import { usePlan, useReportMissed } from './queries';

const ICONS: Record<MissedReason, LucideIcon> = {
  sick: Thermometer,
  overslept: Bed,
  injury: HeartPulse,
  no_motivation: BatteryLow,
  other: MoreHorizontal,
};

/** "No, I didn't train": why not? One tap, with an optional note. */
export function MissedDialog({
  planned,
  onClose,
}: {
  planned: PlannedTraining | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Dialog open={planned !== null} title={t('plan.missed.title')} onClose={onClose}>
      {planned && (
        <MissedForm key={`${planned.slotId}|${planned.date}`} planned={planned} onDone={onClose} />
      )}
    </Dialog>
  );
}

/**
 * The reasons, also used inside the check-in when "did you train?" is answered with no. When this
 * was the day's last planned training, how the body feels is asked after the reason: it would
 * otherwise never be asked that day.
 */
export function MissedForm({ planned, onDone }: { planned: PlannedTraining; onDone: () => void }) {
  const { t } = useTranslation();
  const report = useReportMissed();
  const plan = usePlan();
  const [reason, setReason] = useState<MissedReason | null>(null);
  const [note, setNote] = useState('');
  const [askingBody, setAskingBody] = useState(false);
  const [body, setBody] = useState<number | null>(null);
  const [bodyReason, setBodyReason] = useState('');
  const last = isLastOfDay(plan.data?.schedule ?? [], planned);

  function save() {
    if (!reason) return;
    if (last && !askingBody) {
      setAskingBody(true);
      return;
    }
    report.mutate(
      {
        slotId: planned.slotId,
        date: planned.date,
        reason,
        note: note.trim() || null,
        body: last ? body : null,
        bodyReason: last && asksReason(body) ? bodyReason.trim() || null : null,
      },
      { onSuccess: onDone },
    );
  }

  if (askingBody) {
    return (
      <div className="flex flex-col gap-4">
        <fieldset>
          <legend className="mb-1 text-base font-semibold">
            {t('training.checkin.body.question')}
          </legend>
          <p className="mb-3 text-sm text-muted">{t('plan.missed.bodyHint')}</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-5">
            {SCORES.map((score) => {
              const selected = body === score;
              return (
                <button
                  key={score}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setBody(score)}
                  className={`flex min-h-14 items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-accent sm:flex-col sm:justify-center sm:gap-1 sm:text-center ${
                    selected
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-border bg-surface hover:bg-surface-2'
                  }`}
                >
                  <span className="tabular text-lg font-semibold">{score}</span>
                  <span>{t(`training.checkin.body.labels.${score}`)}</span>
                </button>
              );
            })}
          </div>
        </fieldset>
        {body !== null && asksReason(body) && (
          <TextArea
            label={t(`training.checkin.body.reason.${body > 3 ? 'good' : 'bad'}`)}
            placeholder={t(`training.checkin.body.reason.${body > 3 ? 'good' : 'bad'}Placeholder`)}
            value={bodyReason}
            maxLength={REASON_MAX}
            rows={2}
            onChange={(e) => setBodyReason(e.target.value)}
            hint={t('training.checkin.reasonHint')}
          />
        )}
        {report.error && <Alert>{formMessage(t, report.error)}</Alert>}
        <div className="flex gap-2 border-t border-border pt-4">
          <Button onClick={save} disabled={body === null || report.isPending}>
            {t('plan.missed.save')}
          </Button>
          <Button variant="ghost" onClick={() => setAskingBody(false)}>
            {t('training.checkin.back')}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted">
        {t('plan.missed.intro', {
          sport: sportName(t, planned.sport),
          start: planned.start,
          end: planned.end,
        })}
      </p>
      <fieldset>
        <legend className="mb-3 text-base font-semibold">{t('plan.missed.question')}</legend>
        <div className="grid grid-cols-2 gap-2">
          {MISSED_REASONS.map((r) => {
            const Icon = ICONS[r];
            const selected = reason === r;
            return (
              <button
                key={r}
                type="button"
                aria-pressed={selected}
                onClick={() => setReason(r)}
                className={`flex min-h-14 items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-accent ${
                  selected
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-border bg-surface hover:bg-surface-2'
                }`}
              >
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                {t(`plan.missed.reasons.${r}`)}
              </button>
            );
          })}
        </div>
      </fieldset>
      {reason && (
        <TextArea
          label={t(reason === 'other' ? 'plan.missed.noteOther' : 'plan.missed.note')}
          value={note}
          maxLength={MISSED_NOTE_MAX}
          rows={2}
          placeholder={t(`plan.missed.placeholders.${reason}`)}
          onChange={(e) => setNote(e.target.value)}
          hint={t('plan.missed.noteHint')}
        />
      )}
      {report.error && <Alert>{formMessage(t, report.error)}</Alert>}
      <div className="flex gap-2 border-t border-border pt-4">
        <Button onClick={save} disabled={!reason || report.isPending}>
          {last ? t('training.checkin.next') : t('plan.missed.save')}
        </Button>
        <Button variant="ghost" onClick={onDone}>
          {t('common.cancel')}
        </Button>
      </div>
    </div>
  );
}
