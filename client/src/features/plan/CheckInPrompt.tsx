import { addDays, type PlannedTraining } from '@pace/shared';
import { Check, SkipForward, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { sportName } from '../profile/sports';
import { formatDay } from '../training/format';
import { SessionDialog } from '../training/SessionDialog';
import { MissedDialog } from './MissedDialog';
import { useToday } from './queries';

const STORAGE_KEY = 'pace.checkinLater';
const keyOf = (p: PlannedTraining) => `${p.slotId}|${p.date}`;

/** Trainings the user put off with "Later" while the app was open; asked again next time. */
function readLater(): Set<string> {
  try {
    return new Set(JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}

function writeLater(keys: Set<string>) {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify([...keys]));
  } catch {
    // Without storage "Later" only lasts until the page reloads.
  }
}

/**
 * Opens by itself when the app is opened and a planned training has ended without an answer:
 * "You had kickboxing from 9:00 to 10:00. Did you train?" Yes goes straight into the
 * check-in (on time, energy, how it went, injuries, techniques); no asks why.
 */
export function CheckInPrompt() {
  const { t, i18n } = useTranslation();
  const today = useToday();
  const [later, setLater] = useState(readLater);
  const [checkIn, setCheckIn] = useState<PlannedTraining | null>(null);
  const [missed, setMissed] = useState<PlannedTraining | null>(null);
  // Answering closes the question too; only a close by the user means "skip".
  const answering = useRef(false);
  const answer = (p: PlannedTraining, yes: boolean) => {
    answering.current = true;
    if (yes) setCheckIn(p);
    else setMissed(p);
  };
  const doneAnswering = () => {
    answering.current = false;
    setCheckIn(null);
    setMissed(null);
  };

  const data = today.data;
  const waiting = (data?.due ?? []).filter((p) => !later.has(keyOf(p)));
  // While an answer is being given, the question itself stays closed.
  const current = checkIn || missed ? undefined : waiting[0];

  function postpone() {
    if (answering.current) return;
    const next = new Set(later);
    for (const p of waiting) next.add(keyOf(p));
    writeLater(next);
    setLater(next);
  }

  const day = (p: PlannedTraining) =>
    p.date === data?.date
      ? t('plan.today.today')
      : p.date === addDays(data?.date ?? p.date, -1)
        ? t('plan.today.yesterday')
        : formatDay(p.date, i18n.language, { weekday: 'long' });

  return (
    <>
      <Dialog
        open={Boolean(current)}
        title={t('plan.prompt.title')}
        onClose={postpone}
        closeLabel={t('common.close')}
      >
        {current && (
          <div className="flex flex-col gap-5">
            <div className="flex items-center gap-3 rounded-xl bg-surface-2 px-4 py-3">
              <span
                className="size-3 shrink-0 rounded-full"
                style={{ backgroundColor: current.sport.color }}
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{sportName(t, current.sport)}</span>
                <span className="tabular block text-sm text-muted capitalize">
                  {day(current)} · {current.start} – {current.end}
                </span>
              </span>
            </div>
            <p className="text-xl font-semibold tracking-tight">
              {current.date === data?.date
                ? t('plan.today.didYouTrain')
                : t('plan.today.didYouTrainThen')}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <Button className="h-12 text-base" onClick={() => answer(current, true)}>
                <Check className="size-5" aria-hidden="true" />
                {t('plan.today.yes')}
              </Button>
              <Button
                variant="secondary"
                className="h-12 text-base"
                onClick={() => answer(current, false)}
              >
                <X className="size-5" aria-hidden="true" />
                {t('plan.today.no')}
              </Button>
            </div>
            <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
              {waiting.length > 1 ? (
                <span className="text-xs text-muted">
                  {t('plan.prompt.more', { count: waiting.length - 1 })}
                </span>
              ) : (
                <span />
              )}
              <Button variant="secondary" onClick={postpone}>
                <SkipForward className="size-4" aria-hidden="true" />
                {t('plan.prompt.skip')}
              </Button>
            </div>
          </div>
        )}
      </Dialog>

      <SessionDialog
        open={checkIn !== null}
        date={checkIn?.date}
        planned={checkIn ?? undefined}
        onClose={doneAnswering}
      />
      <MissedDialog planned={missed} onClose={doneAnswering} />
    </>
  );
}
