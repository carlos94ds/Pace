import type {
  ActivityStreaks,
  Dashboard,
  Goal,
  GoalInput,
  PeriodReport,
  PeriodReportListItem,
  ReportListItem,
  ReportPeriod,
  WeeklyReport,
} from '@pace/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';

// Under the 'training' prefix, so saving a session refreshes the dashboard too.
export const useDashboard = (from: string, to: string) =>
  useQuery({
    queryKey: ['training', 'dashboard', from, to],
    queryFn: () => api<Dashboard>(`/stats/dashboard?from=${from}&to=${to}`),
    placeholderData: (previous) => previous,
  });

// Also under 'training': a new or changed session updates the streaks.
export const useStreaks = () =>
  useQuery({
    queryKey: ['training', 'streaks'],
    queryFn: () => api<ActivityStreaks>('/stats/streaks'),
  });

export const useGoals = () =>
  useQuery({ queryKey: ['training', 'goals'], queryFn: () => api<Goal[]>('/goals') });

function useGoalMutation<V>(request: (vars: V) => Promise<unknown>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: request,
    onSuccess: () => client.invalidateQueries({ queryKey: ['training'] }),
  });
}

export const useSaveGoal = () =>
  useGoalMutation(({ id, input }: { id?: string; input: GoalInput }) =>
    api<Goal>(id ? `/goals/${id}` : '/goals', { method: id ? 'PUT' : 'POST', body: input }),
  );

export const useDeleteGoal = () =>
  useGoalMutation((id: string) => api(`/goals/${id}`, { method: 'DELETE' }));

export const useReports = () =>
  useQuery({ queryKey: ['reports'], queryFn: () => api<ReportListItem[]>('/reports') });

export function useReport(weekStart: string) {
  const client = useQueryClient();
  return useQuery({
    queryKey: ['reports', weekStart],
    queryFn: async () => {
      const report = await api<WeeklyReport>(`/reports/${weekStart}`);
      // Opening a report marks it as viewed: refresh the list's "new" badges.
      void client.invalidateQueries({ queryKey: ['reports'], exact: true });
      return report;
    },
  });
}

export const usePeriodReports = (period: ReportPeriod) =>
  useQuery({
    queryKey: ['reports', 'period', period],
    queryFn: () => api<PeriodReportListItem[]>(`/reports/period/${period}`),
  });

export function usePeriodReport(period: string, start: string) {
  const client = useQueryClient();
  return useQuery({
    queryKey: ['reports', 'period', period, start],
    queryFn: async () => {
      const report = await api<PeriodReport>(`/reports/period/${period}/${start}`);
      void client.invalidateQueries({ queryKey: ['reports', 'period', period], exact: true });
      return report;
    },
  });
}
