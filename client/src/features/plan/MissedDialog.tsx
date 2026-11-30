import {
  MISSED_NOTE_MAX,
  MISSED_REASONS,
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
import { useReportMissed } from './queries';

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

/** The reasons, also used inside the check-in when "did you train?" is answered with no. */
export function MissedForm({ planned, onDone }: { planned: PlannedTraining; onDone: () => void }) {
  const { t } = useTranslation();
  const report = useReportMissed();
  const [reason, setReason] = useState<MissedReason | null>(null);
  const [note, setNote] = useState('');

  function save() {
    if (!reason) return;
    report.mutate(
      { slotId: planned.slotId, date: planned.date, reason, note: note.trim() || null },
      { onSuccess: onDone },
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
          {t('plan.missed.save')}
        </Button>
        <Button variant="ghost" onClick={onDone}>
          {t('common.cancel')}
        </Button>
      </div>
    </div>
  );
}
