/**
 * THIRTY-DAYS: the client's first 30 days, read once for Home's card and its pages. The app's own query client is named, as in
 * useWorkoutsToday: the page is kept, sealed, with the person's other reads, so the card stands at once when the app opens.
 */
import { useQuery } from '@tanstack/react-query';
import { firstDaysApi, type FirstDays } from '../../api/firstDaysApi';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { useRefreshOnOpen } from '../../hooks/useRefreshOnOpen';
import { queryClient } from '../../services/queryClient';
import { bucketDateLocal, getTodayString } from '../../utils/date';

const key = (userId: string | undefined) => ['first-days', userId];

/**
 * `data` null: no such page for this client; undefined: not read today, for the days and their counts of yesterday are not those of
 * today. It is read anew at each visit.
 */
export function useFirstDays() {
  const user = useCurrentUser();
  const id = user?.coach_id ? user.id : undefined; // the days of a package with the coach of now
  const read = useQuery({ queryKey: key(id), queryFn: firstDaysApi.mine, enabled: !!id, staleTime: 0 }, queryClient);
  const { refetch } = read;
  useRefreshOnOpen(() => { if (id) void refetch(); });
  const today = bucketDateLocal(new Date(read.dataUpdatedAt)) === getTodayString();
  return { ...read, data: today ? read.data : undefined, coachId: user?.coach_id ?? null, keep: (page: FirstDays | null) => queryClient.setQueryData(key(id), page) };
}
