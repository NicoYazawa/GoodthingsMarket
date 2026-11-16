import { useQuery } from '@tanstack/react-query';
import type { AnalyticsDashboard } from '@gm/shared';
import { apiFetchAuthed } from './client.js';

export function useAnalytics(days: 7 | 30) {
  return useQuery({
    queryKey: ['admin', 'analytics', days] as const,
    queryFn: () => apiFetchAuthed<AnalyticsDashboard>(`/admin/analytics?days=${days}`),
    staleTime: 60_000,
  });
}
