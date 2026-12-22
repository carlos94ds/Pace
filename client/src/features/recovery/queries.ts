import type { DayLog, DayLogInput, Readiness } from '@pace/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';

// Under the 'training' prefix: a new check-in changes the recovery score and the load.
export const useReadiness = () =>
  useQuery({
    queryKey: ['training', 'readiness'],
    queryFn: () => api<Readiness>('/stats/readiness'),
  });

/** How the night went on a day; null when not told yet. */
export const useDayLog = (date: string) =>
  useQuery({
    queryKey: ['training', 'day', date],
    queryFn: () => api<DayLog | null>(`/days/${date}`),
  });

export function useSaveDayLog() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ date, input }: { date: string; input: DayLogInput }) =>
      api<DayLog>(`/days/${date}`, { method: 'PUT', body: input }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['training'] }),
  });
}
