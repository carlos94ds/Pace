import { TECHNIQUE_NAME_MAX, type Sport, type Technique, type TechniqueInput } from '@pace/shared';
import { ListChecks, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { sportName } from '../profile/sports';
import { usePlanSports } from './sports';

export interface TechniqueDraft {
  key: string;
  id?: string;
  sportId: string;
  name: string;
  /** How often it was done so far; 0 for a new one. */
  total: number;
}

let nextKey = 0;

export const toTechniqueDrafts = (items: Technique[]): TechniqueDraft[] =>
  items.map((t) => ({
    key: t.id,
    id: t.id,
    sportId: t.sportId,
    name: t.name,
    total: t.total,
  }));

/** Drafts without a usable name are left out. */
export const toTechniqueInput = (drafts: TechniqueDraft[]): TechniqueInput[] =>
  drafts
    .filter((d) => d.name.trim().length >= 2)
    .map((d) => ({
      ...(d.id && { id: d.id }),
      sportId: d.sportId,
      name: d.name.trim(),
      target: null,
    }));

const INPUT =
  'h-10 rounded-lg border border-border bg-surface px-3 text-sm focus-visible:outline-2 focus-visible:outline-accent';

/**
 * The techniques the user keeps count of, per sport, with how often each was done so far.
 * After any training the user fills in what they did, from any sport's list.
 */
export function TechniqueEditor({
  value,
  onChange,
  sports,
}: {
  value: TechniqueDraft[];
  onChange: (value: TechniqueDraft[]) => void;
  sports: Sport[];
}) {
  const { t } = useTranslation();
  const all = usePlanSports().all;
  // Lists the user opened for a sport outside their profile, before adding anything to them.
  const [added, setAdded] = useState<string[]>([]);
  const update = (key: string, patch: Partial<TechniqueDraft>) =>
    onChange(value.map((d) => (d.key === key ? { ...d, ...patch } : d)));

  // Profile sports, plus every sport that has a list or was just added.
  const shownIds = new Set([...sports.map((s) => s.id), ...value.map((d) => d.sportId), ...added]);
  const shown = [
    ...sports,
    ...all.filter((s) => shownIds.has(s.id) && !sports.some((p) => p.id === s.id)),
  ];
  const addable = all.filter((s) => !shownIds.has(s.id));

  return (
    <div className="flex flex-col gap-4">
      {shown.map((sport) => {
        const items = value.filter((d) => d.sportId === sport.id);
        return (
          <section key={sport.id} className="rounded-xl border border-border p-4">
            <h3 className="mb-3 flex items-center gap-2 font-medium">
              <span
                className="size-2.5 rounded-full"
                style={{ backgroundColor: sport.color }}
                aria-hidden="true"
              />
              {sportName(t, sport)}
              <span className="text-xs font-normal text-muted">
                {t('plan.techniques.count', { count: items.length })}
              </span>
            </h3>
            {items.length > 0 && (
              <ul className="mb-3 flex flex-col gap-2">
                {items.map((item) => (
                  <li key={item.key} className="grid grid-cols-[1fr_auto_auto] items-center gap-2">
                    <input
                      value={item.name}
                      maxLength={TECHNIQUE_NAME_MAX}
                      onChange={(e) => update(item.key, { name: e.target.value })}
                      aria-label={t('plan.techniques.name')}
                      className={INPUT}
                    />
                    <span
                      className="tabular min-w-12 text-right text-sm font-semibold"
                      title={t('plan.techniques.total', { count: item.total })}
                    >
                      {item.total}×
                      <span className="sr-only">
                        {' '}
                        {t('plan.techniques.total', { count: item.total })}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => onChange(value.filter((d) => d.key !== item.key))}
                      className="h-10 rounded-lg px-2 text-muted hover:bg-surface-2 hover:text-danger"
                      aria-label={`${t('plan.techniques.remove')}: ${item.name}`}
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <AddTechnique
              sport={sport}
              onAdd={(name) =>
                onChange([...value, { key: `new-${nextKey++}`, sportId: sport.id, name, total: 0 }])
              }
            />
          </section>
        );
      })}
      {addable.length > 0 && (
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          {t('plan.techniques.otherSport')}
          <select
            value=""
            onChange={(e) => e.target.value && setAdded((a) => [...a, e.target.value])}
            className="h-10 rounded-lg border border-border bg-surface px-2 text-sm font-normal focus-visible:outline-2 focus-visible:outline-accent"
          >
            <option value="">{t('plan.techniques.chooseSport')}</option>
            {addable.map((s) => (
              <option key={s.id} value={s.id}>
                {sportName(t, s)}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}

function AddTechnique({ sport, onAdd }: { sport: Sport; onAdd: (name: string) => void }) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [error, setError] = useState(false);

  function add() {
    if (name.trim().length < 2) {
      setError(true);
      return;
    }
    onAdd(name.trim());
    setName('');
    setError(false);
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="grid grid-cols-[1fr_auto] items-center gap-2">
        <input
          value={name}
          maxLength={TECHNIQUE_NAME_MAX}
          placeholder={t('plan.techniques.placeholder')}
          aria-label={t('plan.techniques.addFor', { sport: sportName(t, sport) })}
          onChange={(e) => {
            setName(e.target.value);
            setError(false);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add();
            }
          }}
          className={INPUT}
        />
        <button
          type="button"
          onClick={add}
          className="inline-flex h-10 items-center gap-1 rounded-lg border border-border px-3 text-sm font-medium hover:bg-surface-2"
        >
          <Plus className="size-4" aria-hidden="true" />
          <span className="sr-only sm:not-sr-only">{t('plan.techniques.add')}</span>
        </button>
      </div>
      {error ? (
        <p className="text-xs text-danger">{t('plan.techniques.tooShort')}</p>
      ) : (
        <p className="inline-flex items-center gap-1.5 text-xs text-muted">
          <ListChecks className="size-3.5" aria-hidden="true" />
          {t('plan.techniques.hint')}
        </p>
      )}
    </div>
  );
}
