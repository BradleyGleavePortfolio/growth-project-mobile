/**
 * What the coach's food page reads: the meals and the fasts of the last days (GET /coach/clients/:id/timeline), and the goal.
 * Read anew at each visit, in memory only, and gone with the page.
 */
import { useCallback, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FoodReviewUnavailableError, loadCoachFoodReview, NOT_YOUR_CLIENT, type ClientFast, type RecordedFoodEntry } from '../../../api/coachFoodReviewApi';
import { useCurrentMacrosForClient } from '../../../hooks/useMacros';
import { coachApi } from '../../../services/api';
import { errorStatus } from '../../../types/common';
import { resolveCoachTargets } from '../../../utils/coach/foodReview';
import { usableZone, type FoodDays } from './clientFood';

interface Read {
  meals: RecordedFoodEntry[];
  fasts: ClientFast[];
  /** The one the server names, when this phone knows it (clientFood.ts). */
  zone: string | null;
  /** So many days it holds. */
  days: FoodDays;
  /** Its photo links were asked for again. */
  again?: true;
}

const IN_MEMORY = {
  staleTime: 0, gcTime: 0, meta: { persist: false },
  retry: (count: number, error: unknown) => count < 2 && !(error instanceof FoodReviewUnavailableError) && (errorStatus(error) ?? 500) >= 500,
};

export function useClientFood(clientId: string, days: FoodDays) {
  const cache = useQueryClient();
  const queryKey = ['coach-client-food', clientId, days];
  const load = async (): Promise<Read> => {
    const { meals, fasts, timeZone } = await loadCoachFoodReview(clientId, days);
    return { meals, fasts, zone: usableZone(timeZone), days };
  };
  const read = useQuery({ queryKey, queryFn: load, ...IN_MEMORY });
  const gone = read.error instanceof FoodReviewUnavailableError || [403, 404].includes(errorStatus(read.error) ?? 0);
  // While more days are read, and when they could not be, those that are here stay; not those of a client who is gone.
  const here = useRef<Read | undefined>(undefined);
  here.current = gone ? undefined : read.data ?? here.current;

  // COACH-MEAL-PHOTO-M: a photo's link runs out after a while. The first one that fails asks for the answer again, once per
  // answer and quietly: the rows stay, fresh links replace the old ones, and a read that fails changes nothing. Once the page is
  // left there is no answer to put them in, and none is made (it would be saved on the phone).
  const asking = useRef(false);
  const readPhotosAgain = () => {
    if (asking.current || !read.data || read.data.again) return;
    asking.current = true;
    const put = (fresh?: Read) => cache.setQueryData<Read>(queryKey, (old) => old && { ...old, ...fresh, again: true });
    void load().then(put, () => put())
      .finally(() => { asking.current = false; });
  };

  // The goal is the coach's; when the coach has set none, the client's own (resolveCoachTargets), which the client's summary holds.
  const set = useCurrentMacrosForClient(clientId);
  const own = useQuery({
    queryKey: ['coach-client-food', clientId, 'own goal'], enabled: set.isSuccess && !set.data, ...IN_MEMORY,
    queryFn: async () => resolveCoachTargets(null, (await coachApi.getClientSummary(clientId)).data?.profile),
  });

  const [foodAgain, setAgain, ownAgain] = [read.refetch, set.refetch, own.refetch];
  const ownGoal = own.isFetched;
  return {
    data: here.current,
    /** The words for a read that failed. */
    error: !read.error ? null : read.error instanceof FoodReviewUnavailableError ? read.error.message : gone ? NOT_YOUR_CLIENT : 'Food logs could not be loaded. Check the connection, then tap Retry.',
    goal: set.data ? resolveCoachTargets(set.data, null) : own.data ?? null,
    goalFailed: set.isError || own.isError,
    readPhotosAgain,
    refresh: useCallback(() => Promise.all([foodAgain(), setAgain(), ownGoal ? ownAgain() : null]), [foodAgain, setAgain, ownAgain, ownGoal]),
  };
}
