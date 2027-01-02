/**
 * useWorkoutBuilder — React Query hooks over workoutBuilderApi.
 *
 * Coach surfaces: list/create/update/archive plans, set exercises,
 * assign plans to clients.
 * Client surfaces: list my assignments, mark complete.
 *
 * Query key convention (matches src/hooks/useApi.ts):
 *   ['workout-plans']                       — coach plan list
 *   ['workout-plans', planId]               — single plan
 *   ['workout-plans', planId, 'assignments']— assignments for a plan
 *   ['assignments', 'me']                   — client's own assignments
 *   ['assignments', assignmentId]           — single assignment
 *
 * Stale times: 5 min default for read endpoints, matching the backend
 * cache headroom.
 */

import { useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { readWithFinishes } from '../offline/sync/sync-engine';
import { generateIdempotencyKey } from '../utils/idempotency';
import { refreshSavedWorkouts } from './usePrograms';
import {
  workoutBuilderApi,
  type ClientWorkoutAssignment,
  type ClientWorkoutAssignmentWithPlan,
  type CompleteAssignmentInput,
  type CreateAssignmentInput,
  type CreateWorkoutPlanInput,
  type UpdateWorkoutPlanInput,
  type UpsertExerciseRowInput,
  type WorkoutPlan,
  type WorkoutPlanExercise,
} from '../api/workoutBuilderApi';

const FIVE_MIN_MS = 5 * 60 * 1000;

export function useWorkoutPlans() {
  return useQuery<WorkoutPlan[]>({
    queryKey: ['workout-plans'],
    queryFn: () => workoutBuilderApi.listPlans().then((r) => r.data),
    staleTime: FIVE_MIN_MS,
  });
}

/** What a list of saved workouts shows of one. */
const listed = (p?: WorkoutPlan) => JSON.stringify([p?.name, p?.type, p?.duration_estimate_minutes, p?.exercises?.length]);

export function useWorkoutPlan(planId: string | undefined) {
  const qc = useQueryClient();
  return useQuery<WorkoutPlan>({
    queryKey: ['workout-plans', planId],
    queryFn: async () => {
      const { data } = await workoutBuilderApi.getPlan(planId as string);
      // An autosave, an undo and Ask AI are read back here. The lists follow when they show another name or number.
      const kept = qc.getQueryData<WorkoutPlan>(['workout-plans', planId]);
      if (kept && listed(kept) !== listed(data)) refreshSavedWorkouts(qc);
      return data;
    },
    enabled: !!planId,
    staleTime: FIVE_MIN_MS,
    // ROW-NOTE-M: the builder may open on a kept plan, but always reads the newest: it can have changed on another device.
    refetchOnMount: 'always',
  });
}

export function useCreateWorkoutPlan() {
  const qc = useQueryClient();
  // BUILDER-SAVE-M: a page makes one workout. Asked again after a lost answer, the server gives back the one it made.
  const [key] = useState(generateIdempotencyKey);
  return useMutation({
    mutationFn: (input: CreateWorkoutPlanInput) =>
      workoutBuilderApi.createPlan(input, key).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['workout-plans'] });
      refreshSavedWorkouts(qc);
    },
  });
}

export function useUpdateWorkoutPlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (args: { planId: string; input: UpdateWorkoutPlanInput }) =>
      workoutBuilderApi.updatePlan(args.planId, args.input).then((r) => r.data),
    onSuccess: (_data, vars) => {
      qc.invalidateQueries({ queryKey: ['workout-plans'] });
      qc.invalidateQueries({ queryKey: ['workout-plans', vars.planId] });
    },
  });
}

export function useArchiveWorkoutPlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (planId: string) =>
      workoutBuilderApi.archivePlan(planId).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['workout-plans'] });
      refreshSavedWorkouts(qc);
    },
  });
}

export function useSetWorkoutExercises() {
  const qc = useQueryClient();
  return useMutation<
    WorkoutPlanExercise[],
    Error,
    /** `plan`: the answer of the save of its name and type, just before this one. */
    { planId: string; rows: UpsertExerciseRowInput[]; plan?: WorkoutPlan }
  >({
    mutationFn: (args) =>
      workoutBuilderApi
        .setExercises(args.planId, args.rows)
        .then((r) => r.data),
    onSuccess: (saved, { planId, rows, plan }) => {
      const queryKey = ['workout-plans', planId];
      // BUILDER-SAVE-M: the answers of the two saves are the plan now, so it opens again with them at once. A read that began
      // before the list landed is stopped first: it would bring the older rows back. An answer that is not the whole list is not
      // used, and neither is the older plan. Only a plan that is kept is replaced: after a sign-out nothing is.
      void qc.cancelQueries({ queryKey, exact: true });
      if (plan?.id === planId && Array.isArray(saved) && saved.length === rows.length) {
        qc.setQueryData<WorkoutPlan>(queryKey, (kept) => kept && { ...plan, exercises: saved });
      } else {
        qc.removeQueries({ queryKey, exact: true });
      }
      qc.invalidateQueries({ queryKey });
      refreshSavedWorkouts(qc);
    },
  });
}

export function useAssignWorkoutPlan() {
  const qc = useQueryClient();
  // BUILDER-SAVE-M: asked again after no answer came, the server gives back the assignment it made, with the workout as it was then.
  // So the key stays until one has succeeded, and another day, or a workout that has changed since, gets a new one.
  const asked = useRef<{ what: string; key: string } | null>(null);
  return useMutation<
    ClientWorkoutAssignment,
    Error,
    /** `content`: the workout as it is given, to tell whether it has changed. */
    { planId: string; input: CreateAssignmentInput; content?: string }
  >({
    mutationFn: ({ planId, input, content }) => {
      const what = JSON.stringify([planId, input, content]);
      if (asked.current?.what !== what) asked.current = { what, key: generateIdempotencyKey() };
      return workoutBuilderApi.assignPlan(planId, input, asked.current.key).then((r) => r.data);
    },
    onSuccess: (_data, vars) => {
      asked.current = null;
      qc.invalidateQueries({
        queryKey: ['workout-plans', vars.planId, 'assignments'],
      });
    },
  });
}

/** TRAIN-DONE: the coach's workouts. One that was finished on this phone is done here, also while the server does not know. */
export const readMyAssignments = (): Promise<ClientWorkoutAssignmentWithPlan[]> =>
  readWithFinishes(() => workoutBuilderApi.listMyAssignments(), (rows, lay) => (Array.isArray(rows) ? rows.map(lay) : rows));

export function useMyWorkoutAssignments() {
  return useQuery<ClientWorkoutAssignmentWithPlan[]>({
    queryKey: ['assignments', 'me'],
    queryFn: readMyAssignments,
    staleTime: FIVE_MIN_MS,
  });
}

/**
 * CLIENT-FRESH-READ-M: the server says the workout is gone (404), so its copies leave the phone, on its own page and in the
 * list: a later opening without a connection offers no Start. Sets already entered are kept elsewhere (activeWorkoutSession).
 */
function forgetAssignment(qc: ReturnType<typeof useQueryClient>, assignmentId: string, error: Error) {
  const cache = qc.getQueryCache();
  cache.find({ queryKey: ['assignments', assignmentId] })?.setState({ data: undefined, dataUpdatedAt: 0, status: 'error', error });
  const list = cache.find<ClientWorkoutAssignmentWithPlan[]>({ queryKey: ['assignments', 'me'] });
  // Its state alone, so the list stays as old as it is.
  if (list?.state.data) list.setState({ data: list.state.data.filter((a) => a.id !== assignmentId) });
}

/**
 * LINE-START-M: the page of one workout gets the row the list holds, before Train opens it: Start there needs no second answer
 * (no signal in the gym). The row stays as old as its list, so a newer copy the page has is kept, and the page reads it again.
 * NO-SIGNAL-WORKOUT: the page takes it itself too, so a workout that was never opened opens from every door.
 */
export function handListedAssignment(qc: QueryClient | undefined, assignmentId: string) {
  const list = qc?.getQueryState<ClientWorkoutAssignmentWithPlan[]>(['assignments', 'me']);
  const row = list?.data?.find((a) => a.id === assignmentId);
  const key = ['assignments', assignmentId];
  if (qc && list && row && (qc.getQueryState(key)?.dataUpdatedAt ?? 0) < list.dataUpdatedAt) qc.setQueryData(key, row, { updatedAt: list.dataUpdatedAt });
}

export function useMyWorkoutAssignment(assignmentId: string | undefined) {
  const qc = useQueryClient();
  useMemo(() => { if (assignmentId) handListedAssignment(qc, assignmentId); }, [qc, assignmentId]);
  return useQuery<ClientWorkoutAssignmentWithPlan>({
    queryKey: ['assignments', assignmentId],
    queryFn: () =>
      readWithFinishes(() => workoutBuilderApi.getMyAssignment(assignmentId as string).then((r) => r.data), (row, lay) => (row ? lay(row) : row)).catch((error) => {
        if (error?.response?.status === 404) forgetAssignment(qc, assignmentId as string, error);
        throw error;
      }),
    enabled: !!assignmentId,
    // CLIENT-FRESH-READ-M: the kept workout shows at once and is read again on every opening, and (staleTime) when a link
    // puts another workout on the open page: the coach can have changed it.
    refetchOnMount: 'always',
    staleTime: 0,
  });
}

export function useCompleteAssignment() {
  const qc = useQueryClient();
  return useMutation<
    ClientWorkoutAssignment,
    Error,
    { assignmentId: string; input: CompleteAssignmentInput }
  >({
    mutationFn: (args) =>
      workoutBuilderApi
        .completeMyAssignment(args.assignmentId, args.input)
        .then((r) => r.data),
    onSuccess: (_data, vars) => {
      qc.invalidateQueries({ queryKey: ['assignments', 'me'] });
      qc.invalidateQueries({ queryKey: ['assignments', vars.assignmentId] });
    },
  });
}
