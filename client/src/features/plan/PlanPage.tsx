import type { Competition } from '@pace/shared';
import { Pencil, Plus, Swords, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';
import { PageHeader } from '../../app/PageHeader';
import { Alert } from '../../components/Alert';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { formMessage } from '../../lib/forms';
import { useCurrentUser } from '../auth/session';
import { sportName } from '../profile/sports';
import { formatDay } from '../training/format';
import { CompetitionForm, WeightCutForm } from './GoalForms';
import { useDeleteCompetition, usePlan, useSaveSchedule, useSaveTechniques } from './queries';
import { ScheduleEditor, scheduleErrors, toDrafts, toScheduleInput } from './ScheduleEditor';
import { usePlanSports } from './sports';
import { TechniqueOverview } from './TechniqueOverview';
import { TechniqueEditor, toTechniqueDrafts, toTechniqueInput } from './TechniqueEditor';

/** Everything from the setup, to change later: week schedule, technique lists, competitions, weight cut. */
export function PlanPage() {
  const { t } = useTranslation();
  const plan = usePlan();
  const { hash } = useLocation();

  // Links from the dashboard jump straight to a section.
  useEffect(() => {
    if (hash && plan.data) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash, plan.data]);

  return (
    <>
      <PageHeader title={t('plan.title')} subtitle={t('plan.subtitle')} />
      {plan.isError && <Alert>{formMessage(t, plan.error)}</Alert>}
      {plan.data && (
        <div className="grid max-w-3xl grid-cols-[minmax(0,1fr)] gap-6">
          <ScheduleSection />
          <TechniquesSection />
          <CompetitionsSection competitions={plan.data.competitions} />
          <section id="weight-cut" className="scroll-mt-20">
            <Card title={t('plan.weightCut.title')} description={t('plan.weightCut.description')}>
              <WeightCutForm
                key={plan.data.weightCut?.id ?? 'none'}
                cut={plan.data.weightCut}
                competitions={plan.data.competitions}
                onDone={() => undefined}
              />
            </Card>
          </section>
        </div>
      )}
    </>
  );
}

function SaveRow({
  onSave,
  busy,
  saved,
  error,
}: {
  onSave: () => void;
  busy: boolean;
  saved: boolean;
  error: unknown;
}) {
  const { t } = useTranslation();
  return (
    <div className="mt-4 flex flex-wrap items-center gap-3">
      <Button onClick={onSave} disabled={busy}>
        {t('common.save')}
      </Button>
      {saved && <span className="text-sm text-success">{t('common.saved')}</span>}
      {error ? <Alert>{formMessage(t, error)}</Alert> : null}
    </div>
  );
}

function ScheduleSection() {
  const { t } = useTranslation();
  const plan = usePlan();
  const sports = usePlanSports();
  const save = useSaveSchedule();
  const [drafts, setDrafts] = useState(() => toDrafts(plan.data!.schedule));
  const [showErrors, setShowErrors] = useState(false);

  return (
    <section id="schedule" className="scroll-mt-20">
      <Card title={t('plan.schedule.title')} description={t('plan.schedule.description')}>
        <ScheduleEditor
          value={drafts}
          onChange={setDrafts}
          sports={sports}
          showErrors={showErrors}
          collapsible
        />
        <SaveRow
          busy={save.isPending}
          saved={save.isSuccess}
          error={save.error}
          onSave={() => {
            if (Object.keys(scheduleErrors(drafts)).length) setShowErrors(true);
            else save.mutate(toScheduleInput(drafts));
          }}
        />
      </Card>
    </section>
  );
}

function TechniquesSection() {
  const { t } = useTranslation();
  const me = useCurrentUser();
  const plan = usePlan();
  const save = useSaveTechniques();
  const [drafts, setDrafts] = useState(() => toTechniqueDrafts(plan.data!.techniques));

  return (
    <section id="techniques" className="flex scroll-mt-20 flex-col gap-6">
      <Card title={t('plan.techniques.title')} description={t('plan.techniques.description')}>
        <TechniqueOverview techniques={plan.data!.techniques} />
      </Card>
      <Card title={t('plan.techniques.manageTitle')} description={t('plan.techniques.hint')}>
        <TechniqueEditor
          value={drafts}
          onChange={setDrafts}
          sports={me.profile.sports}
          collapsible
        />
        <SaveRow
          busy={save.isPending}
          saved={save.isSuccess}
          error={save.error}
          onSave={() => save.mutate(toTechniqueInput(drafts))}
        />
      </Card>
    </section>
  );
}

function CompetitionsSection({ competitions }: { competitions: Competition[] }) {
  const { t, i18n } = useTranslation();
  const sports = usePlanSports();
  const remove = useDeleteCompetition();
  const [editing, setEditing] = useState<Competition | 'new' | null>(null);

  return (
    <section id="competition" className="scroll-mt-20">
      <Card
        title={t('plan.competition.title')}
        description={t('plan.competition.description')}
        actions={
          editing === null && (
            <Button
              variant="secondary"
              className="shrink-0 whitespace-nowrap"
              onClick={() => setEditing('new')}
            >
              <Plus className="size-4" aria-hidden="true" />
              {t('plan.competition.add')}
            </Button>
          )
        }
      >
        {editing !== null ? (
          <div className="flex flex-col gap-3">
            <CompetitionForm
              competition={editing === 'new' ? undefined : editing}
              sports={sports}
              onDone={() => setEditing(null)}
            />
            <Button variant="ghost" className="self-start" onClick={() => setEditing(null)}>
              {t('common.cancel')}
            </Button>
          </div>
        ) : competitions.length === 0 ? (
          <p className="flex items-center gap-2 text-sm text-muted">
            <Swords className="size-4" aria-hidden="true" />
            {t('plan.competition.none')}
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {competitions.map((c) => (
              <li key={c.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{c.name}</span>
                  <span className="block text-sm text-muted">
                    {[
                      formatDay(c.date, i18n.language, {
                        day: 'numeric',
                        month: 'long',
                        year: 'numeric',
                      }),
                      c.sport && sportName(t, c.sport),
                      c.kind,
                      c.weightClassKg && `${c.weightClassKg} kg`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setEditing(c)}
                  className="rounded-md p-2 text-muted hover:bg-surface-2 hover:text-text"
                  aria-label={`${t('training.checkin.summary.edit')}: ${c.name}`}
                >
                  <Pencil className="size-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => remove.mutate(c.id)}
                  disabled={remove.isPending}
                  className="rounded-md p-2 text-muted hover:bg-surface-2 hover:text-danger"
                  aria-label={`${t('plan.competition.remove')}: ${c.name}`}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </section>
  );
}
