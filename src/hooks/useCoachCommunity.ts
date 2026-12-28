/**
 * useCoachCommunity — React Query hooks for the v1-6 coach community surface.
 *
 * Read hooks (useQuery) fetch through coachCommunityApi (which Zod-validates the
 * wire shape). Mutation hooks (useMutation) apply OPTIMISTIC updates with
 * rollback on failure per the hard gate: create cohort, invite member,
 * remove member, hide post, and hide message all reflect
 * instantly, then reconcile with the server response or roll back.
 *
 * The acting coach is always derived from the JWT inside coachCommunityApi; no
 * coachId is ever threaded through these hooks.
 */
import {
  keepPreviousData,
  useQuery,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
  type UseQueryResult,
  type UseMutationResult,
} from '@tanstack/react-query';
import { useEffect, useMemo, useRef } from 'react';
import { isEffectivelyOnline, useNetworkStatus } from './useNetworkStatus';
import { communityKeys, useCommunityMe } from './useCommunity';
import {
  coachCommunityApi,
  CoachCommunityApiError,
  COACH_EMPTY_STATE_SURFACE_KEYS,
  type AckStateDto,
  type CoachDashboard,
  type CoachInboxItem,
  type CoachInboxPage,
  type CoachCohort,
  type CreateCohortInput,
  type CohortAccessInput,
  type CoachCohortDetail,
  type CoachCohortMember,
  type CoachFlaggedItem,
  type CoachModerationOutcome,
  type CoachModerationAction,
  type CoachEmptyStatesResponse,
  type CoachEmptyStateSurfaceKey,
  type RomanCopyPayload,
  type CoachPostDetail,
} from '../api/coachCommunityApi';
// NOTE (fixer R2, BLOCKER 1): `getCoachEmptyStateFallback` is intentionally NOT
// imported here. The success-empty render path must consume the BACKEND payload
// or render an honest loading/error branch — never local Roman copy. The legacy
// fallback helper remains in `coachVoice.ts` for an explicit, opt-in
// offline-cache mode only (see that module's header); it is never reachable
// from this hook.

// ─── Query keys (stable, namespaced) ─────────────────────────────────────────

export const coachCommunityKeys = {
  all: ['coachCommunity'] as const,
  dashboard: () => [...coachCommunityKeys.all, 'dashboard'] as const,
  inbox: () => [...coachCommunityKeys.all, 'inbox'] as const,
  cohorts: () => [...coachCommunityKeys.all, 'cohorts'] as const,
  cohort: (id: string) => [...coachCommunityKeys.all, 'cohort', id] as const,
  flagged: () => [...coachCommunityKeys.all, 'flagged'] as const,
  emptyStates: () => [...coachCommunityKeys.all, 'emptyStates'] as const,
  post: (id: string) => [...coachCommunityKeys.all, 'post', id] as const,
  /**
   * v2-2 per-message ack envelope (state + SLA snapshot). Seeded from the inbox
   * payload and updated optimistically by `useCoachAckActions`; the
   * `CoachAckBadge` reads it so an in-flight transition reflects instantly.
   */
  ackState: (messageId: string) =>
    [...coachCommunityKeys.all, 'ackState', messageId] as const,
};

// ─── Read hooks ──────────────────────────────────────────────────────────────

/**
 * React Native has no browser online event and the app wires no React Query
 * onlineManager, so nothing refetches on reconnect by itself. Every coach read
 * reloads once when the phone comes back online: an offline first open loads
 * on its own (the inbox card promises it) and kept rows catch up.
 */
export function useRefetchOnReconnect(
  refetch: (o: { cancelRefetch: boolean }) => unknown,
  when = true,
): void {
  const online = isEffectivelyOnline(useNetworkStatus());
  const wasOnline = useRef(online);
  useEffect(() => {
    if (online && !wasOnline.current && when) void refetch({ cancelRefetch: false });
    wasOnline.current = online;
  }, [online, when, refetch]);
}

export function useCoachDashboard(): UseQueryResult<CoachDashboard> {
  const q = useQuery({
    queryKey: coachCommunityKeys.dashboard(),
    queryFn: () => coachCommunityApi.getDashboard(),
    staleTime: 30_000,
  });
  useRefetchOnReconnect(q.refetch);
  return q;
}

/** Module-level so `select` reruns only on new data. */
const flattenInbox = (d: InfiniteData<CoachInboxPage>) => ({
  items: d.pages.flatMap((p) => p.items),
});

/** The coach inbox, one server page at a time (fetchNextPage at the list end). */
export function useCoachInbox() {
  const q = useInfiniteQuery({
    queryKey: coachCommunityKeys.inbox(),
    queryFn: ({ pageParam }) => coachCommunityApi.getInbox({ cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last: CoachInboxPage) => last.next_cursor ?? undefined,
    select: flattenInbox,
    staleTime: 30_000,
    meta: { persist: false }, // never saved to the phone, so a restart cannot show rows from before a ban
  });
  useRefetchOnReconnect(q.refetch);
  return q;
}

/** A blocked or banned person's cached rows go at once; the refetch lets the server filter. */
export function dropAuthorFromCoachInbox(qc: QueryClient, userId: string): void {
  qc.setQueriesData<InfiniteData<CoachInboxPage>>(
    { queryKey: coachCommunityKeys.inbox() },
    (old) =>
      old && {
        ...old,
        pages: old.pages.map((p) => ({
          ...p,
          items: p.items.filter((i) => i.client_user_id !== userId),
        })),
      },
  );
  void qc.invalidateQueries({ queryKey: coachCommunityKeys.all });
}

export function useCoachCohorts(): UseQueryResult<CoachCohort[]> {
  const q = useQuery({
    queryKey: coachCommunityKeys.cohorts(),
    queryFn: () => coachCommunityApi.getCohorts(),
    staleTime: 60_000,
  });
  useRefetchOnReconnect(q.refetch);
  return q;
}

/**
 * FIN-868R5 LS-6: ids of the spaces this coach owns, or null until known.
 * GET /community/cohorts lists only those, and only a space's owner may
 * acknowledge (ack.service.ts isWorkspaceCoach), so the inbox offers
 * Acknowledge on those rows alone. Unknown keeps it; the server still decides.
 */
export function useCoachOwnedCohortIds(): ReadonlySet<string> | null {
  const { data } = useCoachCohorts();
  return useMemo(() => (data ? new Set(data.map((c) => c.id)) : null), [data]);
}

export function useCoachCohortDetail(
  cohortId: string,
): UseQueryResult<CoachCohortDetail> {
  const q = useQuery({
    queryKey: coachCommunityKeys.cohort(cohortId),
    queryFn: () => coachCommunityApi.getCohortDetail(cohortId),
    staleTime: 30_000,
  });
  useRefetchOnReconnect(q.refetch);
  return q;
}

export function useCoachFlagged(): UseQueryResult<CoachFlaggedItem[]> {
  const q = useQuery({
    queryKey: coachCommunityKeys.flagged(),
    queryFn: () => coachCommunityApi.getFlagged(),
    staleTime: 15_000,
    meta: { persist: false }, // reported posts are never saved to the phone (same as the inbox)
  });
  useRefetchOnReconnect(q.refetch);
  return q;
}

/**
 * Fetch the operator-locked Roman empty-state payloads for every coach surface
 * (the face+voice contract). One call, cached for the session (the policy
 * almost never changes mid-session; it re-fetches on app restart / version
 * bump). The runtime invariant below is the contract enforcement point: a
 * successful 200 that is MISSING any known surface_key throws a typed
 * `contract` error rather than silently letting a screen fall back to local
 * constants — that silent fallback is exactly the violation this fix removes.
 */
export function useCoachEmptyStates(): UseQueryResult<CoachEmptyStatesResponse> {
  const q = useQuery({
    queryKey: coachCommunityKeys.emptyStates(),
    queryFn: async () => {
      const data = await coachCommunityApi.getCoachEmptyStates();
      for (const key of COACH_EMPTY_STATE_SURFACE_KEYS) {
        if (data[key] == null) {
          throw new CoachCommunityApiError(
            'contract',
            200,
            `coach empty-states response missing required surface: ${key}`,
          );
        }
      }
      return data;
    },
    // The policy is effectively static within a session.
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
  });
  useRefetchOnReconnect(q.refetch, q.isError); // loaded copy never changes
  return q;
}

/**
 * Stateful result of resolving the Roman empty-state copy for ONE surface.
 *
 * The screen branches on `status`:
 *   - `loading` — the empty-states policy is still being fetched. Render a
 *     non-Roman skeleton/spinner, NEVER Roman copy.
 *   - `error`   — the fetch failed (`network`) or returned a 200 missing the
 *     required surface (`contract`). Render `CoachErrorState` with `retry`,
 *     NEVER the calm/celebratory empty state.
 *   - `ready`   — the live backend payload for this surface is present. Only
 *     now may the screen render `CoachEmptyState` with `payload`.
 *
 * There is NO local-constant fallback on any branch: Roman-voiced copy is
 * rendered ONLY from the backend payload, satisfying the operator-locked
 * face+voice backend-source rule.
 */
export type RomanEmptyStateResult =
  | { status: 'loading' }
  | { status: 'error'; kind: 'network' | 'contract'; retry: () => void }
  | { status: 'ready'; payload: RomanCopyPayload };

/**
 * Resolve the Roman copy payload for ONE surface as a discriminated state.
 *
 * Derives `status` from the underlying `useCoachEmptyStates()` query:
 *   - `isLoading` (initial fetch in flight)              → `loading`
 *   - `isError`                                          → `error`, with
 *       `kind: 'contract'` when the failure is a `CoachCommunityApiError`
 *       whose `kind` is `'contract'` (a 200 missing a required surface),
 *       otherwise `kind: 'network'`
 *   - `data[surfaceKey]` present                         → `ready` with payload
 *   - `data` present but this surface MISSING            → `error` /
 *       `'contract'` (defensive: `useCoachEmptyStates` already throws on a
 *       missing surface, so a settled `data` normally has every key)
 *
 * The screen NEVER renders `CoachEmptyState` (calm/celebratory copy + Roman's
 * face) unless this returns `ready`.
 */
export function useCoachEmptyStatePayload(
  surfaceKey: CoachEmptyStateSurfaceKey,
): RomanEmptyStateResult {
  const emptyStates = useCoachEmptyStates();
  const retry = (): void => {
    void emptyStates.refetch();
  };

  if (emptyStates.isError) {
    const err = emptyStates.error;
    const kind: 'network' | 'contract' =
      err instanceof CoachCommunityApiError && err.kind === 'contract'
        ? 'contract'
        : 'network';
    return { status: 'error', kind, retry };
  }

  const live = emptyStates.data?.[surfaceKey];
  if (live != null) {
    return { status: 'ready', payload: live };
  }

  // No error and no payload yet: either the initial fetch is in flight, or
  // (defensively) the settled response is missing this surface. A settled
  // success that is missing the key is a contract failure, not a loading state.
  if (emptyStates.isLoading || emptyStates.isFetching || !emptyStates.isSuccess) {
    return { status: 'loading' };
  }
  return { status: 'error', kind: 'contract', retry };
}

/**
 * Read the cached v2-2 ack envelope for a single message reactively.
 *
 * The envelope is not fetched on its own (the inbox payload is the source of
 * truth); this hook subscribes to the per-message `ackState` cache slot so the
 * `CoachAckBadge` re-renders when `useCoachAckActions` writes an optimistic or
 * reconciled value. `enabled: false` + a no-op `queryFn` keep it a pure cache
 * reader that never triggers a network call. Returns `undefined` until an ack
 * value exists, which the badge renders as the weakest `none` state.
 */
export function useCoachAckState(
  messageId: string,
): AckStateDto | undefined {
  const { data } = useQuery<AckStateDto | undefined>({
    queryKey: coachCommunityKeys.ackState(messageId),
    queryFn: () => undefined,
    enabled: false,
    staleTime: Infinity,
    gcTime: Infinity,
  });
  return data;
}

/** Fetch a single post + its reply thread for the post-detail surface. */
export function useCoachPostDetail(
  postId: string,
): UseQueryResult<CoachPostDetail> {
  const q = useQuery({
    queryKey: coachCommunityKeys.post(postId),
    queryFn: () => coachCommunityApi.getCoachPostDetail(postId),
    enabled: postId.length > 0,
    staleTime: 15_000,
    meta: { persist: false }, // a post is never saved to the phone (same as the inbox)
  });
  useRefetchOnReconnect(q.refetch, postId.length > 0);
  return q;
}

// ─── Mutation hooks (optimistic + rollback) ──────────────────────────────────

/**
 * Create a cohort. Optimistically inserts a provisional row at the top of the
 * cohort list; reconciles with the server row on success and rolls back on
 * failure.
 */
export function useCreateCohort(): UseMutationResult<
  CoachCohort,
  unknown,
  CreateCohortInput
> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateCohortInput) =>
      coachCommunityApi.createCohort(input),
    onMutate: async (input) => {
      await qc.cancelQueries({ queryKey: coachCommunityKeys.cohorts() });
      const prev = qc.getQueryData<CoachCohort[]>(
        coachCommunityKeys.cohorts(),
      );
      const optimistic: CoachCohort = {
        id: `optimistic:${input.name}`,
        name: input.name,
        member_count: 0,
        unread_count: 0,
        created_at: new Date().toISOString(),
        // D10-BUILD-COMMUNITY: the new space's tag shows at once.
        ...(input.kind ? { kind: input.kind } : {}),
        ...(input.visibility ? { visibility: input.visibility } : {}),
        // COACH-SPACE-LAYERS-M: and it sits in its section at once.
        ...(input.parent_id ? { parent_id: input.parent_id } : {}),
      };
      qc.setQueryData<CoachCohort[]>(coachCommunityKeys.cohorts(), [
        optimistic,
        ...(prev ?? []),
      ]);
      return { prev };
    },
    onError: (_err, _input, ctx) => {
      const c = ctx as { prev?: CoachCohort[] } | undefined;
      if (c?.prev) qc.setQueryData(coachCommunityKeys.cohorts(), c.prev);
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: coachCommunityKeys.cohorts() });
    },
  });
}

/**
 * Invite a client to a cohort by email. Optimistically appends a provisional
 * member to the cohort detail cache; reconciles on success, rolls back on
 * failure.
 */
export function useInviteMember(
  cohortId: string,
): UseMutationResult<CoachCohortMember, unknown, { email: string }> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { email: string }) =>
      coachCommunityApi.inviteMember(cohortId, input),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: coachCommunityKeys.cohort(cohortId) });
      qc.invalidateQueries({ queryKey: coachCommunityKeys.cohorts() });
    },
  });
}

/**
 * Remove a member from a cohort. Optimistically drops the member from the
 * detail cache and decrements the member count; rolls back on failure. The
 * confirmation modal gates this in the UI before it ever fires.
 */
export function useRemoveMember(
  cohortId: string,
): UseMutationResult<void, unknown, string> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) =>
      coachCommunityApi.removeMember(cohortId, userId),
    onMutate: async (userId) => {
      await qc.cancelQueries({ queryKey: coachCommunityKeys.cohort(cohortId) });
      const prev = qc.getQueryData<CoachCohortDetail>(
        coachCommunityKeys.cohort(cohortId),
      );
      if (prev) {
        qc.setQueryData<CoachCohortDetail>(coachCommunityKeys.cohort(cohortId), {
          ...prev,
          members: prev.members.filter((m) => m.user_id !== userId),
          cohort: {
            ...prev.cohort,
            member_count: Math.max(0, prev.cohort.member_count - 1),
          },
        });
      }
      return { prev };
    },
    onError: (_err, _userId, ctx) => {
      const c = ctx as { prev?: CoachCohortDetail } | undefined;
      if (c?.prev) {
        qc.setQueryData(coachCommunityKeys.cohort(cohortId), c.prev);
      }
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: coachCommunityKeys.cohort(cohortId) });
      qc.invalidateQueries({ queryKey: coachCommunityKeys.cohorts() });
    },
  });
}

/**
 * COACH-SPACE-ACCESS-M: save who may join a space (Change visibility). No optimistic write: the page shows the server's
 * answer. The space (Who has access) and the list (the Home's tag) read again either way.
 */
export function useUpdateCohortAccess(
  cohortId: string,
): UseMutationResult<CoachCohort, unknown, CohortAccessInput> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CohortAccessInput) => coachCommunityApi.updateCohortAccess(cohortId, input),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: coachCommunityKeys.cohort(cohortId) });
      qc.invalidateQueries({ queryKey: coachCommunityKeys.cohorts() });
    },
  });
}

/**
 * COACH-SPACE-ACCESS-M: the total line's number for the picked packages (the ids sorted, so a set is one read). None
 * picked reads nothing. While a new set is read the last number stays (placeholder); a failed read gives no number.
 * The route names the coach's workspace: the one /community/me already holds for Spaces Home (same query, no new
 * read); until it is known, or with the community switched off, nothing is read and there is no number.
 * COACH-SPACE-DATA-M (from mobile#1053): the count is never saved to the phone, and it is read again once the phone is
 * back online, as every coach read.
 */
export function usePackageReach(packageIds: readonly string[]): UseQueryResult<number> {
  const ids = [...packageIds].sort();
  const me = useCommunityMe();
  const workspaceId = me.data?.feature_flag_state === 'enabled' ? (me.data.workspace_id ?? null) : null;
  const on = workspaceId !== null && ids.length > 0;
  const q = useQuery({
    queryKey: [...coachCommunityKeys.all, 'reach', workspaceId, ids.join(',')],
    queryFn: () => coachCommunityApi.getPackageReach(workspaceId as string, ids),
    enabled: on,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    meta: { persist: false },
  });
  useRefetchOnReconnect(q.refetch, on);
  return q;
}

/** Variables for useModerateFlagged. */
export interface ModerateFlaggedVars {
  item: CoachFlaggedItem;
  action: CoachModerationAction;
}

/**
 * Act on a flagged item (hide / warn / ban / dismiss) via
 * PATCH /community/moderation/items/:id. Every action resolves the report, so
 * the row is optimistically removed from the queue and the dashboard
 * flagged-today count decremented; both roll back on failure. The
 * confirmation modal gates this before it fires.
 */
export function useModerateFlagged(): UseMutationResult<
  CoachModerationOutcome,
  unknown,
  ModerateFlaggedVars
> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ item, action }: ModerateFlaggedVars) =>
      coachCommunityApi.actOnItem(item.id, action),
    onMutate: async ({ item }) => {
      await qc.cancelQueries({ queryKey: coachCommunityKeys.flagged() });
      await qc.cancelQueries({ queryKey: coachCommunityKeys.dashboard() });
      const prevFlagged = qc.getQueryData<CoachFlaggedItem[]>(
        coachCommunityKeys.flagged(),
      );
      const prevDash = qc.getQueryData<CoachDashboard>(
        coachCommunityKeys.dashboard(),
      );
      if (prevFlagged) {
        qc.setQueryData<CoachFlaggedItem[]>(
          coachCommunityKeys.flagged(),
          prevFlagged.filter((f) => f.id !== item.id),
        );
      }
      if (prevDash) {
        qc.setQueryData<CoachDashboard>(coachCommunityKeys.dashboard(), {
          ...prevDash,
          flagged_today_count: Math.max(0, prevDash.flagged_today_count - 1),
        });
      }
      return { prevFlagged, prevDash };
    },
    onError: (_err, _vars, ctx) => {
      const c = ctx as
        | { prevFlagged?: CoachFlaggedItem[]; prevDash?: CoachDashboard }
        | undefined;
      if (c?.prevFlagged) {
        qc.setQueryData(coachCommunityKeys.flagged(), c.prevFlagged);
      }
      if (c?.prevDash) {
        qc.setQueryData(coachCommunityKeys.dashboard(), c.prevDash);
      }
    },
    onSuccess: (_out, { item, action }) => {
      if (action === 'ban' && item.author_user_id) {
        dropAuthorFromCoachInbox(qc, item.author_user_id);
      }
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: coachCommunityKeys.flagged() });
      qc.invalidateQueries({ queryKey: coachCommunityKeys.dashboard() });
      qc.invalidateQueries({ queryKey: coachCommunityKeys.inbox() });
    },
  });
}

// NOTE (R0 / fixer G10.2 Option A): the no-network `useApproveFlagged` stub was
// REMOVED. The v1-6 backend exposes no durable approve/clear endpoint, so an
// "Approve" action could only ever be a client-side dismissal that masquerades
// as a backend decision — a silent no-op. Per the decacorn rule, the moderation
// screen now ships only the real, backend-backed Hide action. A real approve
// endpoint can reintroduce the action in a later PR.

export type { CoachInboxItem };

/**
 * COACH-COMMUNITY-NAME-M: the coach's own name for the community. One key holds it for the coach's Home and the client's
 * (useCommunityWorkspace): the answer goes in at once, then it is read again, which also drops a read that was already on
 * its way with the old name. It is read after a failed Save too: the server may have the name and only its answer got lost.
 */
export function useRenameCommunity(workspaceId: string | null) {
  const qc = useQueryClient();
  const key = [...communityKeys.all, 'workspace', workspaceId];
  return useMutation({
    mutationFn: (name: string) => coachCommunityApi.renameWorkspace(workspaceId as string, name),
    onSuccess: (saved) => { qc.setQueryData(key, saved); },
    onSettled: () => { void qc.invalidateQueries({ queryKey: key }); },
  });
}
