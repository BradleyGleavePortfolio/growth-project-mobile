// React Query client configuration.
//
// We picked tanstack/react-query as the data layer for the API-first migration
// (Fix #2) for three reasons:
//
//   1. Caching + automatic background revalidation give us the "feels native"
//      offline experience the audit asked for without us hand-rolling a
//      sync engine. A user opening their Habits screen sees the last cached
//      list immediately while a fresh fetch runs in the background.
//
//   2. Mutations + automatic invalidation mean a coach posting a new nudge
//      and a client opening their Notifications screen see consistent state
//      with one line of `queryClient.invalidateQueries`. Previously every
//      screen wrote to its own SQLite table and there was no way to keep
//      two surfaces in sync.
//
//   3. Centralized retry policy. Network blips on a phone are normal; we
//      retry idempotent reads twice with exponential backoff and no retry
//      on mutations (the api.ts interceptor already coalesces 401s and
//      handles refresh).
//
// The defaults below intentionally err toward fewer network calls because
// the user base is mobile and metered. Screens that need always-fresh data
// can opt in per-query with `refetchOnWindowFocus: true` and shorter
// staleTime — see HabitsScreen for an example.

import { MutationCache, QueryClient, hydrate } from '@tanstack/react-query';
import type { Query } from '@tanstack/react-query';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { persistQueryClientSubscribe } from '@tanstack/react-query-persist-client';
import type { PersistedClient } from '@tanstack/react-query-persist-client';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { isSealedCacheValue, openCacheValue, sealCacheValue } from './queryCacheCrypto';
import { CLOSED_CODES, COACHING_BLOCKED, isClosedRefusal } from '../components/messaging/closedRefusal';
import { registerBlockSyncClient } from '../lib/blockSync';
import { keepWeights } from '../lib/weightKeys';
import { logger } from '../utils/logger';
import { withStartupTimeout } from '../lib/startupTimebox';
import { captureErrorWithoutPii } from './sentry';
import type { CommunityApiError } from '../api/apiCall';

function getHttpStatus(err: unknown): number | undefined {
  return (err as { response?: { status?: number } })?.response?.status;
}

// Sign-out empties this cache too, so a save no longer in it is of a person who left: it never answers, no list, no box (LATE-ANSWERS-M; as utils/log/logSubmit.ts).
const left = (mutation: unknown) =>
  ((mutationCache.getAll() as unknown[]).includes(mutation) ? undefined : new Promise<never>(() => undefined));
const mutationCache: MutationCache = new MutationCache({
  onSuccess: (_data, _variables, _context, mutation) => left(mutation),
  onError: (_error, _variables, _context, mutation) => left(mutation),
});

export const queryClient = new QueryClient({
  mutationCache,
  defaultOptions: {
    queries: {
      // 30s is the sweet spot for "fresh enough that opening the same screen
      // twice in 30s doesn't refetch" but "stale enough that a cold open
      // after a few minutes pulls fresh server state."
      staleTime: 30_000,
      // Keep cached data 10 minutes after the last subscriber unmounts so
      // tab-switching back to a screen is instant.
      gcTime: 10 * 60_000,
      // Mobile-first: do not auto-refetch on window focus. RN re-mounts on
      // focus already and we don't want a screen tab swipe to fire a fan-out.
      refetchOnWindowFocus: false,
      retry: (failureCount: number, error: unknown) => {
        if (getHttpStatus(error) === 402) return false;
        // FX-872: "closed to you" (a block or a ban) is a final answer. Retrying it only kept the box up for seconds.
        if (isClosedRefusal(error)) return false;
        return failureCount < 2;
      },
      retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 8000),
    },
    mutations: {
      // Mutations should not retry blindly — the user already saw the spinner
      // resolve and a silent re-attempt could double-create rows. Callers can
      // override per-mutation when truly idempotent.
      retry: false,
    },
  },
});
// RECIPES-READY-M: what was read once can be read again for a day without a signal, as long as the phone's own file is kept: a recipe,
// and the pages it is opened from. Also for a copy that comes back from the file and that no page has asked for yet.
for (const queryKey of [['recipe'], ['recipes'], ['prep-guide'], ['meal-plan', 'today'], ['shopping-list']]) queryClient.setQueryDefaults(queryKey, { gcTime: 24 * 60 * 60 * 1000 });
registerBlockSyncClient(queryClient); // FX-872: blocking and unblocking update this cache (src/lib/blockSync.ts)

/**
 * Persisted React Query cache — identity-bound (S6-P1).
 *
 * Why we persist the cache:
 *   On a cold start the user opens the app and we have to wait for the network
 *   round-trip before showing anything. With persistence, we hydrate the cache
 *   from disk on boot and the first paint shows last-known data while a fresh
 *   fetch runs in the background.
 *
 * What we DON'T persist:
 *   Queries tagged with `meta: { persist: false }` are evicted before write.
 *   Reads that have no answer yet (hasAnswer): the page asks again.
 *   Mutations: none is written, and none in an older blob comes back. A
 *   restored one has no function to run, so it would wait for good, and every
 *   later save of its scope (useUpdateBookingOptions) behind it. Re-issuing a
 *   write is the queue's job (foodLogQueue.ts), not the query cache's.
 *
 * Cache TTL:
 *   24h max age. Anything older is treated as cold and refetched on first
 *   subscribe. This bounds the staleness window for users who open the app
 *   once a week without ever connecting.
 *   The list of the coach's workouts alone lives for seven days from the time
 *   it was read (WORKOUTS_KEPT_MS): a gym in a basement has no signal.
 *
 * R15 / S6-P1: the persister key is namespaced by authenticated user id so a
 * shared device cannot hydrate user A's cache into user B's session. Before
 * S6-P1 the key was resolved ONCE at module load (always ':anonymous' on
 * AsyncStorage-shim builds, because lib/userCache has not hydrated yet) and
 * could never be swapped, so isolation rested on purge-on-sign-in/out plus
 * queryClient.clear(). S6-P1 removes the import-time singleton: persistence is
 * created per committed identity by `createIdentityPersistence()` and owned by
 * `PersistedQueryCacheGate` (RootNavigator supplies the committed bootstrap
 * identity). There is no persistence at all for the logged-out state.
 */
export const QUERY_CACHE_KEY_PREFIX = 'TGP_RQ_CACHE_V1';

// Bump this string whenever the wire shape of any cached query changes
// incompatibly. Cache entries with a different buster are discarded on
// restore instead of being deserialized into mismatched TypeScript types.
// v3 (CLIENT-NAME-2-M): lists saved before names were cleaned as they are read can hold an email address as a name.
// v4 (EXERCISE-LIST-M): an older build kept what the outside exercise service answered.
export const QUERY_CACHE_BUSTER = 'tgp-rq-v4-exercises';

export const QUERY_CACHE_MAX_AGE = 24 * 60 * 60 * 1000; // 24 hours

/** NO-SIGNAL-WORKOUT: the coach's workouts (useMyWorkoutAssignments), today's and those of the next days, for a gym without a signal. */
const WORKOUTS_KEY = ['assignments', 'me'];
const WORKOUTS_KEPT_MS = 7 * QUERY_CACHE_MAX_AGE;
type SavedQuery = PersistedClient['clientState']['queries'][number];
const isWorkouts = ({ queryKey }: SavedQuery) => queryKey.length === 2 && queryKey.every((part, i) => part === WORKOUTS_KEY[i]);
/** What comes back from a file of this age: of one older than a day the workouts alone. They count from when they were read: each start writes the file anew. */
const comesBack = (age: number) => (query: SavedQuery) =>
  hasAnswer(query) && (isWorkouts(query) ? Date.now() - query.state.dataUpdatedAt <= WORKOUTS_KEPT_MS : age <= QUERY_CACHE_MAX_AGE);

// Throttle disk writes so heavy cache churn doesn't hammer AsyncStorage.
const QUERY_CACHE_THROTTLE_MS = 1000;
/** Upper bound signOut() waits for a retired identity's in-flight writes
 *  (same bound as PersistedQueryCacheGate's drain step). */
export const QUERY_CACHE_SIGN_OUT_DRAIN_TIMEOUT_MS = 1000;
/** Upper bound on the removal of a broken or old file at the start (APP-OPENS-M-2). */
const QUERY_CACHE_REMOVAL_TIMEOUT_MS = 1000;

export function persisterKeyForUser(userId: string | null | undefined): string {
  const suffix = userId && userId.trim() ? userId : 'anonymous';
  return `${QUERY_CACHE_KEY_PREFIX}:${suffix}`;
}

// Persistence opt-out: anything tagged `meta: { persist: false }` is never
// written to disk (unchanged semantics from the PersistQueryClientProvider
// composition this replaces).
function shouldDehydrateQuery(query: Query): boolean {
  return query.meta?.persist !== false && hasAnswer(query);
}

// APP-OPENS-M: a read that has no answer yet (it runs, or it failed and is tried again) is not written, and one in an
// older file is not brought back. The library lays the running promise beside such a read, JSON makes {} of it, and
// hydrate() throws on that {}: the app did not open. A read that has data and runs again is 'success' and is kept.
const hasAnswer = (query: { state: { status: string } }) => query.state.status !== 'pending';

// TOKEN-CACHE-M: a saved error is a closed record. With the default
// JSON.stringify an AxiosError writes its request config (the headers carry
// `Authorization: Bearer <access token>`, the URL can be a signed one) and a
// message that can name the address, app errors keep the AxiosError as their
// `cause`, and any error can carry other text. So a saved error keeps at most
// the fields below, each only with a value that a reader of a restored error
// compares it with, and nothing else is written:
//   name         'AxiosError' or 'CommunityApiError' (savedRequestFailure,
//                api/communityErrors.ts)
//   kind         a CommunityApiError kind (savedRequestFailure; the error
//                kind useReconstructCounts reports)
//   code         'ERR_NETWORK', 'ECONNABORTED' or 'ETIMEDOUT'
//                (isConnectionFailure, calendarErrorMessage), a closed-
//                conversation code (isClosedRefusal, ConversationClosed),
//                'client_roster_incomplete' (describeProgramFailure)
//   message      'Network Error' (isConnectionFailure)
//   userMessage  the coaching-blocked sentence (isClosedRefusal)
//   status       a number or null; isAxiosError: true or false
// A field is read only where JSON.stringify would have read it (an own,
// enumerable field of the error, or of its toJSON() result), so a restored
// error never gains a field. Thrown text is saved as a fixed word (never its
// own words), a thrown array as [], and a list or object inside a field not
// at all. If reading the error throws (a getter, a toJSON), the error is
// saved as {} and the rest of the cache is still saved.
type SavedErrorText = 'name' | 'kind' | 'code' | 'message' | 'userMessage';
type SavedError = Partial<Record<SavedErrorText, string>> & { status?: number | null; isAxiosError?: boolean };

// Typed as every kind, so a kind added to CommunityApiError must be listed here.
const SAVED_ERROR_KINDS: Record<CommunityApiError['kind'], true> = {
  unauthorized: true,
  forbidden: true,
  gone: true,
  conflict: true,
  server: true,
  network: true,
  contract: true,
  unknown: true,
};

const SAVED_ERROR_TEXT: Readonly<Record<SavedErrorText, ReadonlySet<string>>> = {
  name: new Set(['AxiosError', 'CommunityApiError']),
  kind: new Set(Object.keys(SAVED_ERROR_KINDS)),
  code: new Set(['ERR_NETWORK', 'ECONNABORTED', 'ETIMEDOUT', 'client_roster_incomplete', ...Array.from(CLOSED_CODES)]),
  message: new Set(['Network Error']),
  userMessage: new Set([COACHING_BLOCKED]),
};

/** What a thrown string (or a toJSON() string) is saved as. No reader shows a restored error's text. */
export const SAVED_THROWN_TEXT = 'error';

/** A field JSON.stringify would have written: own and enumerable. */
function savedField(record: object, field: string): unknown {
  return Object.prototype.propertyIsEnumerable.call(record, field)
    ? (record as Record<string, unknown>)[field]
    : undefined;
}

function closedRecord(record: object): SavedError {
  const saved: SavedError = {};
  for (const field of Object.keys(SAVED_ERROR_TEXT) as SavedErrorText[]) {
    const value = savedField(record, field);
    if (typeof value === 'string' && SAVED_ERROR_TEXT[field].has(value)) saved[field] = value;
  }
  const status = savedField(record, 'status');
  if (typeof status === 'number' || status === null) saved.status = status;
  const isAxiosError = savedField(record, 'isAxiosError');
  if (typeof isAxiosError === 'boolean') saved.isAxiosError = isAxiosError;
  return saved;
}

/** The form of a query or mutation error that may be written to disk. */
export function persistableError(error: unknown): unknown {
  try {
    // JSON.stringify writes toJSON()'s result when there is one (AxiosError),
    // without calling toJSON on that result again.
    let value = error;
    if (error !== null && typeof error === 'object') {
      const toJSON = (error as { toJSON?: unknown }).toJSON;
      if (typeof toJSON === 'function') value = toJSON.call(error);
    }
    if (value === null || value === undefined || typeof value === 'number' || typeof value === 'boolean') return value;
    if (typeof value === 'string') return value === '' ? '' : SAVED_THROWN_TEXT;
    if (typeof value !== 'object') return undefined; // a bigint, symbol or function is not saved
    if (Array.isArray(value)) return [];
    return closedRecord(value);
  } catch {
    // LS-955 C1: one error that throws while it is read must not stop the save.
    return {};
  }
}

/**
 * FOOD-PHOTO-M: a day of food (['food', 'log', day]) and the days before it
 * (['food', 'usual-day', day]) without the photos: their links run out in
 * minutes and are not kept on the phone. The next read brings them again.
 */
function withoutFoodPhotos(key: readonly unknown[], data: unknown): unknown {
  if (key[0] !== 'food') return data;
  const bare = (day: unknown) => {
    const entries = (day as { entries?: unknown } | null)?.entries;
    return Array.isArray(entries)
      ? { ...(day as object), entries: entries.map((food: object | null) => (food ? { ...food, photo: undefined } : food)) }
      : day;
  };
  return Array.isArray(data) ? data.map(bare) : bare(data);
}

/**
 * The persister's serialize: the dehydrated client as JSON, with the error
 * and failure reason of every saved query (and of a paused
 * mutation) cut down by persistableError. Of the queries that
 * shouldDehydrateQuery lets through, those with an answer are saved.
 */
export function serializePersistedClient(client: PersistedClient): string {
  const { queries, mutations } = client.clientState;
  return JSON.stringify({
    ...client,
    clientState: {
      ...client.clientState,
      queries: queries.filter(hasAnswer).map((query) => ({
        ...query,
        state: {
          ...query.state,
          data: withoutFoodPhotos(query.queryKey, query.state.data),
          error: persistableError(query.state.error),
          fetchFailureReason: persistableError(query.state.fetchFailureReason),
        },
      })),
      mutations: mutations.map((mutation) => ({
        ...mutation,
        state: {
          ...mutation.state,
          error: persistableError(mutation.state.error),
          failureReason: persistableError(mutation.state.failureReason),
        },
      })),
    },
  });
}

export type RestoreOutcome = 'restored' | 'empty' | 'timeout' | 'retired' | 'failed';
export type DrainOutcome = 'drained' | 'timeout';

export interface IdentityPersistence {
  readonly userId: string;
  readonly key: string;
  /**
   * Read this identity's blob and hydrate it into `queryClient`, then subscribe
   * cache changes to disk. Resolves:
   *   'restored' — a valid blob was hydrated;
   *   'empty'    — nothing on disk (or a busted/expired blob, which is removed);
   *   'timeout'  — `timeoutMs` elapsed first: nothing is hydrated, persistence
   *                is subscribed for new writes, and the late read is discarded
   *                at the restore→hydrate boundary when it finally completes;
   *   'retired'  — `retire()` was called before the read settled: nothing is
   *                hydrated and nothing is subscribed;
   *   'failed'   — the read/deserialize/hydrate threw: the blob is removed, no
   *                query of it stays in memory, persistence is subscribed for
   *                new writes.
   */
  restore(options?: { timeoutMs?: number }): Promise<RestoreOutcome>;
  /**
   * Fence this identity: unsubscribe from cache changes and refuse every
   * storage write from now on — including queued/throttled writes the library
   * has already accepted, which are dropped at the actual `setItem`. Idempotent.
   */
  retire(): void;
  /**
   * Wait for storage writes that were already in flight at `retire()`.
   * Resolves 'drained' once they have completed, or 'timeout' after
   * `timeoutMs`. After a 'timeout' the persistence fails closed: any write
   * that lands later removes its own key again.
   */
  drain(options?: { timeoutMs?: number }): Promise<DrainOutcome>;
  isRetired(): boolean;
}

// Every identity persistence that has been created and not yet BOTH retired
// and drained. Membership is the accountability record for outstanding disk
// writes: signOut() (S6-P2, S6-A-02) retires and drains these itself, before
// its final purge, instead of depending on a later PersistedQueryCacheGate
// effect; a gate that unmounted mid-transition (S6-A-01) leaves its fenced
// persistence here until that drain happens.
const liveIdentityPersistences = new Set<IdentityPersistence>();

/**
 * Retire (write fence + unsubscribe) every live identity persistence and wait,
 * bounded by `timeoutMs`, for their in-flight storage writes. A write that
 * outlives the bound fails closed inside its persistence (removes its own key
 * when it lands). After this resolves no registered persistence can start a
 * new write, so a purge performed afterwards is final.
 */
export async function retireAndDrainIdentityPersistences(
  options: { timeoutMs?: number } = {},
): Promise<DrainOutcome> {
  const live = Array.from(liveIdentityPersistences);
  live.forEach((persistence) => persistence.retire());
  const outcomes = await Promise.all(
    live.map((persistence) => persistence.drain({ timeoutMs: options.timeoutMs ?? QUERY_CACHE_SIGN_OUT_DRAIN_TIMEOUT_MS })),
  );
  return outcomes.includes('timeout') ? 'timeout' : 'drained';
}

/**
 * Create the persistence for one committed identity.
 *
 * Fences (all checked at the moment of the actual storage operation, not at
 * `persistClient` entry, because the async-storage persister throttles and
 * serializes before it reaches storage):
 *   - write fence:   `setItem` is a no-op once retired;
 *   - restore fence: a read that completes after `retire()` or after the
 *                    bounded restore window hydrates nothing;
 *   - fail-closed:   a write that was in flight at retirement and outlives the
 *                    bounded drain removes its own key when it lands.
 */
export function createIdentityPersistence(
  userId: string,
  options: { client?: QueryClient } = {},
): IdentityPersistence {
  const client = options.client ?? queryClient;
  keepWeights(client, QUERY_CACHE_MAX_AGE);
  client.setQueryDefaults(WORKOUTS_KEY, { gcTime: WORKOUTS_KEPT_MS });
  const key = persisterKeyForUser(userId);
  let retired = false;
  let drainTimedOut = false;
  let unsubscribe: (() => void) | null = null;
  const inflightWrites = new Set<Promise<void>>();

  const fencedStorage = {
    // M3: blobs are sealed at rest (queryCacheCrypto). A blob that cannot be
    // opened throws, so restore() takes its 'failed' path and removes it. A
    // plain blob from an older build is used once and removed at once; the
    // next write stores the cache sealed.
    getItem: async (k: string): Promise<string | null> => {
      const stored = await AsyncStorage.getItem(k);
      if (stored === null) return null;
      if (isSealedCacheValue(stored)) return openCacheValue(stored);
      await AsyncStorage.removeItem(k).catch(() => undefined);
      return stored;
    },
    removeItem: (k: string) => AsyncStorage.removeItem(k),
    setItem: async (k: string, value: string): Promise<void> => {
      if (retired) return; // write fence: dropped at the actual write
      const write = (async () => {
        try {
          // If the key or cipher is unavailable the write fails and nothing
          // reaches disk; health data is never written in plain text.
          const sealed = await sealCacheValue(value);
          if (retired) return; // fence re-checked after the async seal
          await AsyncStorage.setItem(k, sealed);
        } finally {
          if (retired && drainTimedOut) {
            // Fail-closed: this write outlived the bounded drain (and any purge
            // the transition performed), so it must not resurrect the blob.
            try {
              await AsyncStorage.removeItem(k);
            } catch {
              // Non-fatal: purgePersistedQueryCacheForAllUsers() on the next
              // sign-in/out is the backstop.
            }
          }
        }
      })();
      const tracked = write.catch(() => undefined);
      inflightWrites.add(tracked);
      try {
        await write;
      } finally {
        inflightWrites.delete(tracked);
      }
    },
  };

  const persister = createAsyncStoragePersister({
    storage: fencedStorage,
    key,
    throttleTime: QUERY_CACHE_THROTTLE_MS,
    serialize: serializePersistedClient,
  });

  const subscribe = () => {
    if (retired || unsubscribe) return;
    unsubscribe = persistQueryClientSubscribe({
      queryClient: client,
      persister,
      buster: QUERY_CACHE_BUSTER,
      dehydrateOptions: { shouldDehydrateQuery, shouldDehydrateMutation: () => false },
    });
  };

  const removeBlob = async () => {
    try {
      // Waited for one second and no longer: the app does not stay shut for it. A removal that lands late does no harm,
      // the next change is written again.
      await withStartupTimeout(Promise.resolve(persister.removeClient()), 'saved cache removal', QUERY_CACHE_REMOVAL_TIMEOUT_MS);
    } catch {
      // Non-fatal: see purgePersistedQueryCacheForAllUsers().
    }
  };

  /** A file that cannot be read goes. The crash report hears it in one fixed sentence: not what was in it, nor whose it was. */
  const dropBroken = async (): Promise<RestoreOutcome> => {
    captureErrorWithoutPii(new Error('The saved cache could not be read and is removed'), {});
    await removeBlob();
    if (retired) return 'retired';
    subscribe();
    return 'failed';
  };

  type ReadResult =
    | { kind: 'read'; client: PersistedClient | undefined }
    | { kind: 'error' }
    | { kind: 'timeout' };

  const persistence: IdentityPersistence = {
    userId,
    key,
    isRetired: () => retired,
    retire: () => {
      retired = true;
      if (unsubscribe) {
        unsubscribe();
        unsubscribe = null;
      }
    },
    async restore({ timeoutMs }: { timeoutMs?: number } = {}): Promise<RestoreOutcome> {
      if (retired) return 'retired';
      const read: Promise<ReadResult> = Promise.resolve()
        .then(() => persister.restoreClient())
        .then(
          (persisted) => ({ kind: 'read', client: persisted ?? undefined }),
          () => ({ kind: 'error' }),
        );
      let timer: ReturnType<typeof setTimeout> | undefined;
      let result: ReadResult;
      try {
        if (timeoutMs === undefined) {
          result = await read;
        } else {
          const timeout = new Promise<ReadResult>((resolve) => {
            timer = setTimeout(() => resolve({ kind: 'timeout' }), timeoutMs);
          });
          result = await Promise.race([read, timeout]);
        }
      } finally {
        if (timer !== undefined) clearTimeout(timer);
      }
      // Restore fence: a retirement that raced the read wins — nothing is
      // hydrated and nothing is subscribed.
      if (retired) return 'retired';
      if (result.kind === 'timeout') {
        // The read continues in the background; its result is unreachable
        // (the race already settled), so it can never hydrate.
        subscribe();
        return 'timeout';
      }
      if (result.kind === 'error') return dropBroken();
      const persisted = result.client;
      if (!persisted) {
        subscribe();
        return 'empty';
      }
      const age = persisted.timestamp ? Date.now() - persisted.timestamp : Infinity;
      const busted = persisted.buster !== QUERY_CACHE_BUSTER;
      const cache = client.getQueryCache();
      const before = new Set(cache.getAll());
      try {
        const queries = busted ? [] : persisted.clientState.queries.filter(comesBack(age));
        if (busted || (age > QUERY_CACHE_MAX_AGE && !queries.length)) {
          await removeBlob();
          if (retired) return 'retired';
          subscribe();
          return 'empty';
        }
        hydrate(client, { queries, mutations: [] });
      } catch {
        // Whatever is in the file, the app opens. Of a half-read file nothing stays, in memory or on the phone.
        logger.warn('queryClient', 'the saved cache could not be brought back and is removed');
        cache.getAll().filter((query) => !before.has(query)).forEach((query) => cache.remove(query));
        return dropBroken();
      }
      subscribe();
      return 'restored';
    },
    async drain({ timeoutMs }: { timeoutMs?: number } = {}): Promise<DrainOutcome> {
      const pending = Array.from(inflightWrites);
      let outcome: DrainOutcome = 'drained';
      if (pending.length > 0) {
        const all = Promise.all(pending).then((): DrainOutcome => 'drained');
        if (timeoutMs === undefined) {
          outcome = await all;
        } else {
          let timer: ReturnType<typeof setTimeout> | undefined;
          try {
            const timeout = new Promise<DrainOutcome>((resolve) => {
              timer = setTimeout(() => resolve('timeout'), timeoutMs);
            });
            outcome = await Promise.race([all, timeout]);
            if (outcome === 'timeout') drainTimedOut = true;
          } finally {
            if (timer !== undefined) clearTimeout(timer);
          }
        }
      }
      // Retired and drained (or fenced fail-closed after an expired drain): this
      // persistence can never write again, so it leaves the live registry.
      if (retired) liveIdentityPersistences.delete(persistence);
      return outcome;
    },
  };
  liveIdentityPersistences.add(persistence);
  return persistence;
}

/**
 * Settle and clear the in-memory query cache at an identity boundary
 * (sign-out, identity replacement, committed logout).
 *
 * Why not a bare `queryClient.clear()` (traced in the pinned
 * @tanstack/query-core 5.100.14 sources; observed in S6-C6 as two 600 000 ms
 * timers created via `Query.removeObserver → scheduleGc` that survived
 * `cancelQueries()` + `clear()`):
 *
 *   1. `QueryCache.clear()` → `remove(query)` → `query.destroy()` clears the
 *      gc timer, silently cancels the retryer and deletes the map entry — but
 *      it does NOT detach observers. Every still-mounted `useQuery` keeps its
 *      `QueryObserver` pointed at the now-orphaned Query object.
 *   2. Later, `Query.removeObserver()` runs on that orphan — from
 *      `QueryObserver.destroy()` when the screen unmounts, or from
 *      `QueryObserver.#updateQuery()` on the observer's next render — and,
 *      because the observer list becomes empty, calls `scheduleGc()`: a
 *      gcTime (600 000 ms) timer on an object no longer in the cache, which
 *      nothing can clear. `removeObserver()` is a no-op for an observer that
 *      is not in `query.observers`, so detaching observers while the query is
 *      still cached makes every later call inert.
 *   3. `Query.#fetch`'s `finally { scheduleGc() }` runs when the retryer
 *      settles. `destroy()`'s silent cancel settles it AFTER `clearGcTimeout`,
 *      i.e. it re-arms on the orphan as well. `cancelQueries()` settles the
 *      fetch while the query is still cached (its `finally` runs before the
 *      cancel promise resolves), so the re-armed timer is then cleared by
 *      `destroy()`.
 *
 * Privacy is not weakened: the cache is still emptied synchronously at the
 * end of this call; the extra steps only ensure the emptied objects are truly
 * released instead of leaving observed orphans behind. Nothing here shortens
 * gcTime or masks timers. The detached observers re-attach to fresh Query
 * objects on their next render (or are destroyed on unmount) exactly as after
 * a plain `clear()`.
 */
export async function settleAndClearQueryCache(
  client: QueryClient = queryClient,
  options: { shouldContinue?: () => boolean } = {},
): Promise<boolean> {
  // 1. Settle in-flight fetches while their queries are still cached, so the
  //    `finally { scheduleGc() }` in Query.#fetch re-arms a timer that step 3
  //    can still clear.
  await client.cancelQueries();
  // A caller whose transition was superseded while cancelling must not clear
  // the cache the superseding transition has already rebuilt.
  if (options.shouldContinue && !options.shouldContinue()) return false;
  // 2. Detach observers while their queries are still cached, so the observers'
  //    later removeObserver() calls (on unmount, or on their next render) are
  //    no-ops instead of arming gc on an orphan.
  for (const query of client.getQueryCache().getAll()) {
    for (const observer of [...query.observers]) {
      query.removeObserver(observer);
    }
  }
  // 3. Empty the cache. destroy() clears each query's gc timeout for good.
  client.clear();
  return true;
}

/**
 * Remove every persisted React Query cache key from AsyncStorage. Used on
 * sign-out to honor R15: a shared device must not retain user A's cache into
 * user B's session, even at a stale legacy key. Also wipes the legacy
 * unsuffixed key from pre-R15 builds.
 */
export async function purgePersistedQueryCacheForAllUsers(): Promise<void> {
  try {
    const allKeys = await AsyncStorage.getAllKeys();
    const matching = allKeys.filter(
      (k) => k === QUERY_CACHE_KEY_PREFIX || k.startsWith(`${QUERY_CACHE_KEY_PREFIX}:`),
    );
    if (matching.length) await AsyncStorage.removeMany(matching);
  } catch {
    // Non-fatal: the persister will hydrate empty on next sign-in.
  }
}

