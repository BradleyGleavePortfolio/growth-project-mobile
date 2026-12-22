/**
 * useExerciseLibrary — React Query hooks over exerciseLibraryApi.
 *
 * Read-only proxy to the ExerciseDB catalog (or the in-process seed
 * catalog when EXERCISEDB_API_KEY is unset on the backend). Search
 * is paginated by an opaque cursor; consumers can extend to infinite
 * scroll with `useInfiniteQuery` in a later PR. For v1 we expose the
 * simple `useQuery` form.
 *
 * Query keys:
 *   ['exercises', 'search', JSON(params)] — search results page
 *   ['exercises', 'by-id', id]            — single exercise
 *
 * 15-minute staleTime — the upstream catalog rarely changes and the
 * backend caches 5 minutes locally so a longer client-side stale is
 * safe.
 *
 * EXERCISE-SEARCH-M: the catalog service allows a few hundred calls a month
 * and then stops, so a search is sent once its text has stopped changing.
 */

import { useQuery } from '@tanstack/react-query';
import {
  exerciseLibraryApi,
  type Exercise,
  type ExerciseSearchParams,
  type ExerciseSearchResult,
} from '../api/exerciseLibraryApi';
import { catalogReadRetry } from './exerciseByIdQuery';
import { useDebouncedValue } from './useDebouncedValue';

const FIFTEEN_MIN_MS = 15 * 60 * 1000;

/** How long typing must pause before a search is sent. */
const SEARCH_PAUSE_MS = 400;

/** The by-id rule, but a rate or quota limit (429) is final: it does not lift by the time a retry is sent. */
function searchRetry(failureCount: number, error: unknown): boolean {
  const status = (error as { response?: { status?: unknown } } | null)?.response?.status;
  return status !== 429 && catalogReadRetry(failureCount, error);
}

/**
 * Searches for `params` once they have been the same for SEARCH_PAUSE_MS. The
 * answer is always for the params passed now: until their own search is
 * answered, `isFetching` is true and an older answer is held back.
 */
export function useExerciseSearch(
  params: ExerciseSearchParams,
  options: { enabled?: boolean } = {},
) {
  const wanted = options.enabled === false ? null : JSON.stringify(params);
  const sent = useDebouncedValue(wanted, SEARCH_PAUSE_MS);
  const { data, isFetching, isSuccess, isError, refetch } = useQuery<ExerciseSearchResult>({
    queryKey: ['exercises', 'search', sent],
    queryFn: () => exerciseLibraryApi.search(JSON.parse(sent as string) as ExerciseSearchParams).then((r) => r.data),
    enabled: sent !== null,
    staleTime: FIFTEEN_MIN_MS,
    retry: searchRetry,
  });
  if (wanted === null || wanted !== sent) {
    return { data: undefined, isFetching: wanted !== null, isSuccess: false, isError: false, refetch };
  }
  return { data, isFetching, isSuccess, isError, refetch };
}

export function useExerciseById(id: string | undefined) {
  return useQuery<Exercise>({
    queryKey: ['exercises', 'by-id', id],
    queryFn: () =>
      exerciseLibraryApi.getById(id as string).then((r) => r.data),
    enabled: !!id,
    staleTime: FIFTEEN_MIN_MS,
    // LS-928 B2: the same key as byIdQuery, so the same retry rule.
    retry: catalogReadRetry,
  });
}
