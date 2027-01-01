/**
 * How the page of one client's days reads a week, for the open day (ClientPlanScreen) and while a workout gets another day
 * (MoveDay). What was read is kept by client and by week, never on the phone's store.
 */
import type { QueryClient } from '@tanstack/react-query';
import { getPlanWeek } from '../../../api/clientPlanApi';
import { errorStatus } from '../../../types/common';
import type { PlanWeek } from './planTypes';

export const ROOT = 'coach-client-plan';
/** Stands for the client's current week until the server has said which one that is. */
export const NOW = 'now';
export const NOT_ON_THE_PHONE = { meta: { persist: false } };
/** The client is not the coach's any more, or was never. */
export const isRefused = (error: unknown) => [403, 404].includes(errorStatus(error) ?? 0);

const read = (clientId: string, week: string) => ({
  queryKey: [ROOT, clientId, week],
  queryFn: ({ signal }: { signal?: AbortSignal }) => getPlanWeek(clientId, week === NOW ? undefined : week, signal),
  ...NOT_ON_THE_PHONE,
});
export const weekOnScreen = (clientId: string, week: string) => ({
  ...read(clientId, week),
  staleTime: 5_000, // a week that was seen shows at once and is read again behind it
  retry: (count: number, error: unknown) => count < 2 && !((errorStatus(error) ?? 500) < 500),
});

/** The week from the server, now: not from a read that began before the answer. */
export async function readNow(cache: QueryClient, clientId: string, week: string): Promise<'read' | 'refused' | 'failed'> {
  await cache.cancelQueries({ queryKey: [ROOT, clientId, week] });
  try {
    await cache.fetchQuery({ ...read(clientId, week), staleTime: 0, retry: false });
    return 'read';
  } catch (error) {
    return isRefused(error) ? 'refused' : 'failed';
  }
}
/** Where the week, as it was read last, says that a workout stands: in that week or later. */
export function whereIs(cache: QueryClient, clientId: string, week: string, id: string) {
  const { days = [], ahead = [] }: Partial<PlanWeek> = cache.getQueryData<PlanWeek>([ROOT, clientId, week]) ?? {};
  return [...days, ...ahead].find((d) => d.id === id);
}
