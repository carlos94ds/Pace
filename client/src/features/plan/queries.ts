import type {
  CompetitionInput,
  MissedInput,
  NewTechniqueInput,
  Plan,
  PlannedTraining,
  ScheduleInput,
  TechniqueEntryInput,
  TechniqueInput,
  Today,
  WeightCutInput,
} from '@pace/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { ME_KEY } from '../auth/session';

export const PLAN_KEY = ['plan'] as const;
// Under the 'training' prefix: saving a session refreshes what today asks.
export const TODAY_KEY = ['training', 'today'] as const;

export const usePlan = () => useQuery({ queryKey: PLAN_KEY, queryFn: () => api<Plan>('/plan') });

export const useToday = () =>
  useQuery({
    queryKey: TODAY_KEY,
    queryFn: () => api<Today>('/plan/today'),
    // A training that ends while the app is open becomes a question without a reload.
    refetchInterval: 5 * 60_000,
  });

/** Planned trainings of the visible calendar weeks, with their status. */
export const usePlannedCalendar = (from: string, to: string) =>
  useQuery({
    queryKey: ['training', 'planned', from, to],
    queryFn: () => api<PlannedTraining[]>(`/plan/calendar?from=${from}&to=${to}`),
    placeholderData: (previous) => previous,
  });

/** Every plan change answers with the whole plan. */
function usePlanMutation<V>(request: (vars: V) => Promise<Plan>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: request,
    onSuccess: async (plan) => {
      client.setQueryData(PLAN_KEY, plan);
      // Today's questions and the calendar both follow the schedule.
      await client.invalidateQueries({ queryKey: ['training'] });
    },
  });
}

export const useSaveSchedule = () =>
  usePlanMutation((input: ScheduleInput) =>
    api<Plan>('/plan/schedule', { method: 'PUT', body: input }),
  );

export const useSaveTechniques = () =>
  usePlanMutation((items: TechniqueInput[]) =>
    api<Plan>('/plan/techniques', { method: 'PUT', body: { items } }),
  );

export const useAddTechnique = () =>
  usePlanMutation((input: NewTechniqueInput) =>
    api<Plan>('/plan/techniques', { method: 'POST', body: input }),
  );

/** Reps counted later from the overview; the plan comes back with the new total. */
export const useAddTechniqueEntry = () =>
  usePlanMutation(({ id, input }: { id: string; input: TechniqueEntryInput }) =>
    api<Plan>(`/plan/techniques/${id}/entries`, { method: 'POST', body: input }),
  );

export const useSaveCompetition = () =>
  usePlanMutation(({ id, input }: { id?: string; input: CompetitionInput }) =>
    api<Plan>(id ? `/plan/competitions/${id}` : '/plan/competitions', {
      method: id ? 'PUT' : 'POST',
      body: input,
    }),
  );

export const useDeleteCompetition = () =>
  usePlanMutation((id: string) => api<Plan>(`/plan/competitions/${id}`, { method: 'DELETE' }));

export const useSaveWeightCut = () =>
  usePlanMutation((input: WeightCutInput) =>
    api<Plan>('/plan/weight-cut', { method: 'PUT', body: input }),
  );

export const useStopWeightCut = () =>
  usePlanMutation(() => api<Plan>('/plan/weight-cut', { method: 'DELETE' }));

export function useFinishOnboarding() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => api<Plan>('/plan/onboarded', { method: 'POST' }),
    onSuccess: async (plan) => {
      client.setQueryData(PLAN_KEY, plan);
      await client.invalidateQueries({ queryKey: ME_KEY });
    },
  });
}

export function useReportMissed() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: MissedInput) => api('/plan/missed', { method: 'POST', body: input }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['training'] }),
  });
}
