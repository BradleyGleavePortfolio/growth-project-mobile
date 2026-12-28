/**
 * COACH-REQUEST-PUSH-M: a tap on "Client request" marks both lists of the drafts page stale (usePendingAiDrafts.ts and
 * PathChangeDrafts.tsx), so the page reads them anew: a list read up to two minutes ago would lack the request that
 * rang. It drops no saved answer, so without a connection the coach keeps the list they had. Its own file, importing
 * only the app's queryClient, as mealPlanRefresh.ts.
 */
import { queryClient } from './queryClient';

export function refreshDrafts(): void {
  void queryClient.invalidateQueries({ queryKey: ['coach', 'ai', 'pending-drafts'] });
  void queryClient.invalidateQueries({ queryKey: ['copilot', 'path-change-drafts'] });
}
