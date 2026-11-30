import type { Sport } from '@pace/shared';
import { useTranslation } from 'react-i18next';
import { useCurrentUser } from '../auth/session';
import { sportName } from '../profile/sports';
import { useSports } from '../training/queries';

export interface PlanSports {
  /** The user's profile sports first, then every other sport. */
  all: Sport[];
  own: Sport[];
  other: Sport[];
}

/** Sports to plan with: any sport can be chosen, the user's own sports come first. */
export function usePlanSports(): PlanSports {
  const { t } = useTranslation();
  const me = useCurrentUser();
  const ownIds = new Set(me.profile.sports.map((s) => s.id));
  const byName = (a: Sport, b: Sport) => sportName(t, a).localeCompare(sportName(t, b));
  const own = [...me.profile.sports].sort(byName);
  const other = (useSports().data ?? []).filter((s) => !ownIds.has(s.id)).sort(byName);
  return { all: [...own, ...other], own, other };
}

/** <option>s for a sport <select>: "Your sports" first, then "Other sports". */
export function SportOptions({ sports }: { sports: PlanSports }) {
  const { t } = useTranslation();
  const options = (list: Sport[]) =>
    list.map((s) => (
      <option key={s.id} value={s.id}>
        {sportName(t, s)}
      </option>
    ));
  if (!sports.own.length) return <>{options(sports.other)}</>;
  return (
    <>
      <optgroup label={t('plan.sports.own')}>{options(sports.own)}</optgroup>
      {sports.other.length > 0 && (
        <optgroup label={t('plan.sports.other')}>{options(sports.other)}</optgroup>
      )}
    </>
  );
}
