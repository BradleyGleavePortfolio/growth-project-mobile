/**
 * usePreferences — UX Psychology Report #4 "Preference-Controlled Personalization"
 *
 * Fetches, caches, and mutates the user's personalization preferences.
 * Until something was read the page has safe defaults, and `isError` says so.
 *
 * Usage:
 *   const { prefs, isLoading, updatePrefs } = usePreferences();
 */

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { preferencesApi } from '../services/api';
import { readUserCache } from '../lib/userCache';
import { keepUnits, loadKeptUnits } from '../storage/keptUnits';

// ─── Types ────────────────────────────────────────────────────────────────────

export type HomeModule = 'hero' | 'milestone' | 'trustcues' | 'secondary' | 'community';
export type NotificationCadence = 'daily' | 'weekly' | 'off';
export type MotivationalTone = 'gentle' | 'direct' | 'drill';
export type Units = 'metric' | 'imperial';
export type FirstDayOfWeek = 0 | 1 | 6; // 0=Sun, 1=Mon, 6=Sat

export interface UserPreferences {
  homeModules: HomeModule[];
  notificationCadence: NotificationCadence;
  motivationalTone: MotivationalTone;
  units: Units;
  firstDayOfWeek: FirstDayOfWeek;
}

// ─── Defaults ─────────────────────────────────────────────────────────────────

export const DEFAULT_PREFERENCES: UserPreferences = {
  homeModules: ['hero', 'milestone', 'trustcues', 'secondary'],
  notificationCadence: 'daily',
  motivationalTone: 'direct',
  units: 'imperial',
  firstDayOfWeek: 1,
};

// ─── API helpers ──────────────────────────────────────────────────────────────

const KEY = ['user', 'preferences'];

/**
 * LIVE-RUN-PAGES: a setting that cannot be read is no answer. What was read before stays (the query keeps its data when this
 * throws), and after a cold start the units are those this phone last knew, never miles for a person who counts kilometers.
 */
async function fetchPreferences(known: UserPreferences | undefined): Promise<UserPreferences> {
  const userId = (await readUserCache())?.id;
  let read: UserPreferences;
  try {
    const res = await preferencesApi.get();
    // Merge with defaults to handle missing fields gracefully
    read = { ...DEFAULT_PREFERENCES, ...(res.data ?? res) };
  } catch (err) {
    const kept = userId && !known ? await loadKeptUnits(userId) : null;
    if (!kept) throw err;
    return { ...DEFAULT_PREFERENCES, units: kept.units };
  }
  if (!userId) return read;
  // Read after the answer: a choice made meanwhile wins over it.
  const kept = await loadKeptUnits(userId);
  if (!kept?.unsent) { await keepUnits(userId, { units: read.units }); return read; }
  void sendUnits(userId, kept.units);
  return { ...read, units: kept.units };
}

/** Kept on the phone first; what did not reach the server goes out with the next read. */
async function sendUnits(userId: string, units: Units): Promise<void> {
  try {
    await preferencesApi.patch({ units });
    if ((await loadKeptUnits(userId))?.units === units) await keepUnits(userId, { units });
  } catch { /* still marked as unsent */ }
}

async function patchPreferences(patch: Partial<UserPreferences>): Promise<UserPreferences> {
  const res = await preferencesApi.patch(patch as Record<string, unknown>);
  const data = res.data ?? res;
  return { ...DEFAULT_PREFERENCES, ...data };
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

export function usePreferences() {
  const queryClient = useQueryClient();

  const { data, isLoading, isError } = useQuery<UserPreferences>({
    queryKey: KEY,
    queryFn: () => fetchPreferences(queryClient.getQueryData<UserPreferences>(KEY)),
    staleTime: 5 * 60_000,   // 5 min
    retry: 1,
  });

  const mutation = useMutation<UserPreferences, Error, Partial<UserPreferences>>({
    mutationFn: patchPreferences,
    onMutate: async (patch) => {
      // Optimistic update
      await queryClient.cancelQueries({ queryKey: KEY });
      const prev = queryClient.getQueryData<UserPreferences>(KEY);
      queryClient.setQueryData<UserPreferences>(KEY, (old) => ({
        ...(old ?? DEFAULT_PREFERENCES),
        ...patch,
      }));
      return prev;
    },
    onError: (_err, _patch, context) => {
      // Roll back on error
      if (context) {
        queryClient.setQueryData<UserPreferences>(KEY, context as UserPreferences);
      }
    },
    onSuccess: (updated) => {
      queryClient.setQueryData<UserPreferences>(KEY, updated);
    },
  });

  const prefs: UserPreferences = data ?? DEFAULT_PREFERENCES;

  const chooseUnits = async (units: Units) => {
    const userId = (await readUserCache())?.id;
    if (userId) await keepUnits(userId, { units, unsent: true });
    await queryClient.cancelQueries({ queryKey: KEY });
    queryClient.setQueryData<UserPreferences>(KEY, (old) => ({ ...(old ?? DEFAULT_PREFERENCES), units }));
    if (userId) await sendUnits(userId, units);
  };

  /** Merge a partial update and persist to the backend */
  const updatePrefs = (patch: Partial<UserPreferences>) => {
    if (patch.units && Object.keys(patch).length === 1) { void chooseUnits(patch.units); return; }
    mutation.mutate(patch);
  };

  return {
    prefs,
    isLoading: isLoading && !data,
    isError,
    isSaving: mutation.isPending,
    updatePrefs,
  };
}
