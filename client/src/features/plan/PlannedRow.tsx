import type { PlannedTraining } from '@pace/shared';
import { Check, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/Button';
import { sportName } from '../profile/sports';

/**
 * A planned training from the schedule in the calendar. Trainings that were done show as
 * their session instead; this row covers what is planned, still open or missed.
 */
export function PlannedRow({
  planned,
  onYes,
  onNo,
}: {
  planned: PlannedTraining;
  onYes: () => void;
  onNo: () => void;
}) {
  const { t } = useTranslation();
  const status =
    planned.status === 'missed'
      ? `${t('training.calendar.missed')}${planned.missedReason ? ` · ${t(`plan.missed.reasons.${planned.missedReason}`)}` : ''}`
      : planned.status === 'due'
        ? t('training.calendar.open')
        : t('training.calendar.planned');
  return (
    <div
      className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed px-3 py-2.5 text-sm"
      style={{ borderColor: planned.sport.color }}
    >
      <span className="min-w-0 flex-1">
        <span className="font-medium">{sportName(t, planned.sport)}</span>
        <span className="tabular block text-xs text-muted">
          {planned.start} – {planned.end} · {status}
        </span>
      </span>
      {planned.status === 'due' && (
        <span className="flex gap-1.5">
          <Button className="h-8 px-2.5" onClick={onYes}>
            <Check className="size-4" aria-hidden="true" />
            {t('plan.today.yes')}
          </Button>
          <Button variant="secondary" className="h-8 px-2.5" onClick={onNo}>
            <X className="size-4" aria-hidden="true" />
            {t('plan.today.no')}
          </Button>
        </span>
      )}
    </div>
  );
}
