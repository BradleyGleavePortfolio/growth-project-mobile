/**
 * useScheduling — React Query hooks over `schedulingApi` (Concierge
 * scheduling foundation, backend PR #142).
 *
 * Query keys:
 *   ['scheduling', 'sessionTypes', coachId]
 *   ['scheduling', 'availability', coachId]
 *   ['scheduling', 'sessions', 'me']
 *   ['scheduling', 'sessions', sessionId]
 *
 * Stale times:
 *   - Session lists: 60s. Bookings move fast (approve/decline/cancel)
 *     and a 60s window keeps the UI responsive without hammering.
 *   - Availability + session types: 5 min. These are coach-edited
 *     rarely; cache aggressively.
 *
 * Invalidations on mutation:
 *   - Mutations affecting a session id invalidate
 *     `['scheduling', 'sessions', 'me']` AND the per-id key, so any
 *     list view and any detail view both refresh.
 *   - Availability mutations invalidate
 *     `['scheduling', 'availability', coachId]`.
 *   - Session-type mutations invalidate
 *     `['scheduling', 'sessionTypes', coachId]`.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  schedulingApi,
  type AttachManualVideoLinkInput,
  type AvailabilityWindow,
  type CancelSessionInput,
  type CoachingSession,
  type CompleteSessionInput,
  type CreateSessionTypeInput,
  type RequestSessionInput,
  type RescheduleSessionInput,
  type SessionType,
  type SetAvailabilityInput,
  type UpdateSessionTypeInput,
} from '../api/schedulingApi';

const SIXTY_S_MS = 60 * 1000;
const FIVE_MIN_MS = 5 * 60 * 1000;

// ─── Reads ────────────────────────────────────────────────────────────────────

export function useSessionTypes(coachId: string | undefined) {
  return useQuery<SessionType[]>({
    queryKey: ['scheduling', 'sessionTypes', coachId],
    queryFn: () => schedulingApi.listSessionTypes(coachId as string),
    enabled: !!coachId,
    staleTime: FIVE_MIN_MS,
  });
}

export function useCoachAvailability(coachId: string | undefined) {
  return useQuery<AvailabilityWindow[]>({
    queryKey: ['scheduling', 'availability', coachId],
    queryFn: () => schedulingApi.getAvailability(coachId as string),
    enabled: !!coachId,
    staleTime: FIVE_MIN_MS,
  });
}

export function useMyUpcomingSessions(limit = 25) {
  return useQuery<CoachingSession[]>({
    queryKey: ['scheduling', 'sessions', 'me', { limit }],
    queryFn: () => schedulingApi.listMySessions(limit),
    staleTime: SIXTY_S_MS,
  });
}

export function useSession(sessionId: string | undefined) {
  return useQuery<CoachingSession>({
    queryKey: ['scheduling', 'sessions', sessionId],
    queryFn: () => schedulingApi.getSession(sessionId as string),
    enabled: !!sessionId,
    staleTime: SIXTY_S_MS,
    refetchOnMount: 'always',
    refetchInterval: SIXTY_S_MS,
  });
}

// ─── Writes ──────────────────────────────────────────────────────────────────

export function useCreateSessionType() {
  const qc = useQueryClient();
  return useMutation<SessionType, Error, CreateSessionTypeInput>({
    mutationFn: (input) => schedulingApi.createSessionType(input),
    onSuccess: async (created) => {
      // The saved type stands in the coach's list at once: "none yet" is not said while the list is read again, nor when that fails.
      // A read that still runs is older than the save: it ends here. The other rows are as old as they were.
      const queryKey = ['scheduling', 'sessionTypes', created.coach_id, 'all'];
      await qc.cancelQueries({ queryKey });
      qc.setQueryData<SessionType[]>(queryKey, (rows) =>
        Array.isArray(rows) ? [...rows.filter((row) => row.id !== created.id).map((row) => (created.is_welcome ? { ...row, is_welcome: false } : row)), created] : rows,
        { updatedAt: qc.getQueryState(queryKey)?.dataUpdatedAt });
      qc.invalidateQueries({
        queryKey: ['scheduling', 'sessionTypes', created.coach_id],
      });
      qc.invalidateQueries({ queryKey: ['scheduling', 'myCoaches'] });
    },
  });
}

export function useUpdateSessionType() {
  const qc = useQueryClient();
  return useMutation<
    SessionType,
    Error,
    { id: string; input: UpdateSessionTypeInput }
  >({
    mutationFn: ({ id, input }) => schedulingApi.updateSessionType(id, input),
    onSuccess: (updated) => {
      // Show the saved row at once (archive/restore, welcome move) while the
      // lists refetch. The server keeps one welcome type per coach.
      qc.setQueriesData<SessionType[]>(
        { queryKey: ['scheduling', 'sessionTypes', updated.coach_id] },
        (rows) =>
          rows?.map((row) =>
            row.id === updated.id ? updated : updated.is_welcome ? { ...row, is_welcome: false } : row,
          ),
      );
      qc.invalidateQueries({
        queryKey: ['scheduling', 'sessionTypes', updated.coach_id],
      });
      qc.invalidateQueries({ queryKey: ['scheduling', 'myCoaches'] });
    },
  });
}

export function useSetAvailability(coachId: string) {
  const qc = useQueryClient();
  return useMutation<AvailabilityWindow[], Error, SetAvailabilityInput>({
    mutationFn: (input) => schedulingApi.setAvailability(coachId, input),
    onSuccess: (saved) => {
      qc.setQueryData(['scheduling', 'availability', coachId], saved);
      qc.invalidateQueries({
        queryKey: ['scheduling', 'availability', coachId],
      });
    },
  });
}

export function useRequestSession() {
  const qc = useQueryClient();
  return useMutation<CoachingSession, Error, RequestSessionInput>({
    mutationFn: (input) => schedulingApi.requestSession(input),
    // S-SCHED: a booking, move or cancel changes which slots are open.
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['scheduling', 'openSlots'] });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['scheduling', 'sessions', 'me'] });
      // Welcome-call marker (book / booked / done) lives on my-coaches.
      qc.invalidateQueries({ queryKey: ['scheduling', 'myCoaches'] });
    },
  });
}

export function useApproveSession() {
  const qc = useQueryClient();
  return useMutation<CoachingSession, Error, { id: string; expectedStartAt?: string }>({
    // S-SCHED-3: send the start time the coach saw; a moved request answers
    // SESSION_MOVED instead of confirming a time the coach never saw.
    mutationFn: ({ id, expectedStartAt }) =>
      expectedStartAt
        ? schedulingApi.approveSession(id, { expected_start_at: expectedStartAt })
        : schedulingApi.approveSession(id),
    onSuccess: (session) => {
      qc.invalidateQueries({ queryKey: ['scheduling', 'sessions', 'me'] });
      // Welcome-call marker (book / booked / done) lives on my-coaches.
      qc.invalidateQueries({ queryKey: ['scheduling', 'myCoaches'] });
      qc.invalidateQueries({
        queryKey: ['scheduling', 'sessions', session.id],
      });
    },
  });
}

export function useDeclineSession() {
  const qc = useQueryClient();
  return useMutation<
    CoachingSession,
    Error,
    { id: string; input?: CancelSessionInput }
  >({
    mutationFn: ({ id, input }) => schedulingApi.declineSession(id, input),
    onSuccess: (session) => {
      qc.invalidateQueries({ queryKey: ['scheduling', 'sessions', 'me'] });
      // Welcome-call marker (book / booked / done) lives on my-coaches.
      qc.invalidateQueries({ queryKey: ['scheduling', 'myCoaches'] });
      qc.invalidateQueries({
        queryKey: ['scheduling', 'sessions', session.id],
      });
    },
  });
}

export function useCancelSession() {
  const qc = useQueryClient();
  return useMutation<
    CoachingSession,
    Error,
    { id: string; input?: CancelSessionInput }
  >({
    mutationFn: ({ id, input }) => schedulingApi.cancelSession(id, input),
    // S-SCHED: a booking, move or cancel changes which slots are open.
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['scheduling', 'openSlots'] });
    },
    onSuccess: (session) => {
      qc.invalidateQueries({ queryKey: ['scheduling', 'sessions', 'me'] });
      // Welcome-call marker (book / booked / done) lives on my-coaches.
      qc.invalidateQueries({ queryKey: ['scheduling', 'myCoaches'] });
      qc.invalidateQueries({
        queryKey: ['scheduling', 'sessions', session.id],
      });
    },
  });
}

export function useRescheduleSession() {
  const qc = useQueryClient();
  return useMutation<
    CoachingSession,
    Error,
    { id: string; input: RescheduleSessionInput }
  >({
    mutationFn: ({ id, input }) => schedulingApi.rescheduleSession(id, input),
    // S-SCHED: a booking, move or cancel changes which slots are open.
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['scheduling', 'openSlots'] });
    },
    onSuccess: (session) => {
      qc.invalidateQueries({ queryKey: ['scheduling', 'sessions', 'me'] });
      // Welcome-call marker (book / booked / done) lives on my-coaches.
      qc.invalidateQueries({ queryKey: ['scheduling', 'myCoaches'] });
      qc.invalidateQueries({
        queryKey: ['scheduling', 'sessions', session.id],
      });
    },
  });
}

export function useCompleteSession() {
  const qc = useQueryClient();
  return useMutation<
    CoachingSession,
    Error,
    { id: string; input?: CompleteSessionInput }
  >({
    mutationFn: ({ id, input }) => schedulingApi.completeSession(id, input),
    onSuccess: (session) => {
      qc.invalidateQueries({ queryKey: ['scheduling', 'sessions', 'me'] });
      // Welcome-call marker (book / booked / done) lives on my-coaches.
      qc.invalidateQueries({ queryKey: ['scheduling', 'myCoaches'] });
      qc.invalidateQueries({
        queryKey: ['scheduling', 'sessions', session.id],
      });
    },
  });
}

export function useMarkNoShow() {
  const qc = useQueryClient();
  return useMutation<
    CoachingSession,
    Error,
    { id: string; input?: CancelSessionInput }
  >({
    mutationFn: ({ id, input }) => schedulingApi.markNoShow(id, input),
    onSuccess: (session) => {
      qc.invalidateQueries({ queryKey: ['scheduling', 'sessions', 'me'] });
      // Welcome-call marker (book / booked / done) lives on my-coaches.
      qc.invalidateQueries({ queryKey: ['scheduling', 'myCoaches'] });
      qc.invalidateQueries({
        queryKey: ['scheduling', 'sessions', session.id],
      });
    },
  });
}

export function useAttachManualVideoLink() {
  const qc = useQueryClient();
  return useMutation<
    CoachingSession,
    Error,
    { id: string; input: AttachManualVideoLinkInput }
  >({
    mutationFn: ({ id, input }) =>
      schedulingApi.attachManualVideoLink(id, input),
    onSuccess: (session) => {
      qc.invalidateQueries({ queryKey: ['scheduling', 'sessions', 'me'] });
      qc.invalidateQueries({
        queryKey: ['scheduling', 'sessions', session.id],
      });
    },
  });
}
