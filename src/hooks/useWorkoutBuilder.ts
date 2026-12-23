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

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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
      refreshSavedWorkouts(qc);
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
  return useMutation<
    ClientWorkoutAssignment,
    Error,
    { planId: string; input: CreateAssignmentInput }
  >({
    mutationFn: (args) =>
      workoutBuilderApi.assignPlan(args.planId, args.input).then((r) => r.data),
    onSuccess: (_data, vars) => {
      qc.invalidateQueries({
        queryKey: ['workout-plans', vars.planId, 'assignments'],
      });
    },
  });
}

export function useMyWorkoutAssignments() {
  return useQuery<ClientWorkoutAssignmentWithPlan[]>({
    queryKey: ['assignments', 'me'],
    queryFn: () => workoutBuilderApi.listMyAssignments(),
    staleTime: FIVE_MIN_MS,
  });
}

export function useMyWorkoutAssignment(assignmentId: string | undefined) {
  return useQuery<ClientWorkoutAssignmentWithPlan>({
    queryKey: ['assignments', assignmentId],
    queryFn: () =>
      workoutBuilderApi
        .getMyAssignment(assignmentId as string)
        .then((r) => r.data),
    enabled: !!assignmentId,
    staleTime: FIVE_MIN_MS,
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
