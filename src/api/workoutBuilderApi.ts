/**
 * workoutBuilderApi
 *
 * Typed client for the Sprint B v2 workout builder endpoints
 * (PR #188 backend). Coach surfaces under `/workout-plans/*`, client
 * surfaces under `/assignments/*`. All calls route through the
 * shared axios instance so auth + 401-refresh are handled.
 *
 * Backend contract source of truth:
 *   src/workout-builder/workout-builder.controller.ts (`@Controller('workout-plans')`)
 *   src/workout-builder/workout-builder.dto.ts
 * Mirror in this file is intentional: the mobile owns its visible
 * shape so backend-side Prisma row leakage does not pin the UI.
 */

import type { GiveResult } from './mealTemplatesApi';
import type { Was } from '../utils/workout/changeLine';
import type { ExerciseUnit } from '../utils/workout/exerciseUnit';
import { generateIdempotencyKey } from '../utils/idempotency';
import api from '../services/api';

// ─── Enums + DTOs (mirror backend) ───────────────────────────────────────────

export type WorkoutType = 'strength' | 'cardio' | 'mobility';

export interface CreateWorkoutPlanInput {
  name: string;
  type: WorkoutType;
  duration_estimate_minutes?: number;
}

export interface UpdateWorkoutPlanInput {
  name?: string;
  type?: WorkoutType;
  /** null empties it. */
  duration_estimate_minutes?: number | null;
}

export interface UpsertExerciseRowInput {
  /** ExerciseDB external catalog id (or `seed:` prefixed seed id). */
  exercise_external_id: string;
  /** 1-indexed order within the plan. Must be unique per plan. */
  order: number;
  sets: number;
  /** Rep count OR duration in seconds, as `unit` says. */
  reps_or_duration_seconds: number;
  /** TIMED-SETS-M: sent only when known; the server keeps a row's unit otherwise. */
  unit?: ExerciseUnit;
  weight_lbs?: number;
  rest_seconds?: number;
  /** Exercises sharing a group id are performed back-to-back. */
  superset_group_id?: string;
  notes?: string;
}

export interface CreateAssignmentInput {
  client_id: string;
  /** ISO 8601 datetime. */
  scheduled_for: string;
}

export interface CompleteAssignmentInput {
  /** RPE 1-10. */
  post_rpe?: number;
  post_notes?: string;
  idempotency_key?: string;
  completion_payload?: Record<string, unknown>;
  started_at?: string;
}

// ─── Response shapes ─────────────────────────────────────────────────────────

export interface WorkoutPlanExercise {
  id: string;
  workout_plan_id: string;
  exercise_external_id: string;
  order: number;
  sets: number;
  reps_or_duration_seconds: number;
  /** TIMED-SETS-BE (b#1211): "reps" or "seconds"; absent on an older read means reps. */
  unit?: ExerciseUnit;
  weight_lbs: number | null;
  rest_seconds: number | null;
  superset_group_id: string | null;
  notes: string | null;
}

/**
 * One prescribed row of a client assignment read. A frozen snapshot row
 * (MWB-1) carries only the catalog id and prescription, no database `id` or
 * `workout_plan_id`; a live plan row keeps its `id`.
 */
export type AssignmentExercise = Omit<WorkoutPlanExercise, 'id' | 'workout_plan_id'> & { id?: string };

export interface WorkoutPlan {
  id: string;
  coach_id: string;
  name: string;
  type: WorkoutType;
  duration_estimate_minutes: number | null;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
  program_id?: string | null; // null for a saved workout; else it is a day of that program
  week_index?: number | null; // from 0, as is the day
  day_index?: number | null;
  /** The coach's note of the day. A server that names it, null too, also saves the minutes by themselves (plan_meta). */
  day_note?: string | null;
  exercises: WorkoutPlanExercise[];
}

export interface ClientWorkoutAssignment {
  id: string;
  workout_plan_id: string;
  client_id: string;
  assigned_by_coach_id: string;
  scheduled_for: string;
  /** C2-C0 (backend 96f20061): the coach's planned time, local "HH:MM"; null or absent when none. */
  scheduled_time?: string | null;
  completed_at: string | null;
  /** When the client began the workout (sent with the done call); null on older rows. */
  started_at?: string | null;
  post_rpe: number | null;
  post_notes: string | null;
  /** What the finish said of each exercise (CompleteAssignmentInput); null or absent while open and on older rows. */
  completion_payload?: unknown;
  /** C1V2-C1 (backend main): when she left the day (PATCH skip); null or absent while open. */
  skipped_at?: string | null;
  /** C1V2-C1: the coach's note to her for the day; null or absent when none. */
  client_note?: string | null;
  /** TRAIN-DONE, this phone's own and never the server's: the minutes of the saved workout that finished it. */
  done_minutes?: number | null;
}

/**
 * MISSED-DAY-LOG-M: what the client may change on her own open day (PATCH /assignments/:id, backend C1V2-C1). One
 * field per call: move it to another day (`scheduled_for`, "YYYY-MM-DD") or leave it (`skip: true`).
 */
export type MyAssignmentDayChange = { scheduled_for: string; skip?: never } | { skip: true; scheduled_for?: never };

export interface ClientWorkoutAssignmentWithPlan extends ClientWorkoutAssignment {
  /** The live plan. Its rows and name can change after the assignment. */
  workout_plan: WorkoutPlan;
  /**
   * The prescription the client trains (MWB-1): the frozen snapshot rows when
   * `snapshot_source` is true, else the live rows. Absent on older servers.
   */
  exercises?: AssignmentExercise[];
  snapshot_source?: boolean;
  /** The frozen plan name and type; null before MWB-1. No duration is saved. */
  snapshot?: { plan_name: string; plan_type: WorkoutType } | null;
  /**
   * Set counts the coach approved from Roman's Action Queue, by exercise
   * `order` (B-ROMANADJ-125). Absent on servers without that change. `sets_before` and `client_reason` (C1V2-C1) are
   * null when they were not saved.
   */
  roman_adjusted_sets?: Array<{ order: number; sets: number; sets_before?: number | null; client_reason?: string | null }>;
  /**
   * What the coach changed on this day, against the day as first given (PLAN-DAYS, b#1381); null: nothing. Absent on
   * servers without that change. Read it through utils/workout/coachChanges only.
   */
  coach_changes?: {
    by: string | null;
    note_by: string | null;
    rows: Array<{ order: number; added: true } | { order: number; was: Was; reason?: string }>;
    removed: string[];
  } | null;
}

// ─── API ─────────────────────────────────────────────────────────────────────

/** Pages of 50 read for GET /assignments/me (1,000 assignments). */
export const MY_ASSIGNMENTS_MAX_PAGES = 20;

/** BUILDER-SAVE-M: the server refuses every coach write of a plan without this key (400). The same key again gives the same answer, and nothing twice. */
const keyed = (key = generateIdempotencyKey()) => ({ headers: { 'Idempotency-Key': key } });

export const workoutBuilderApi = {
  // ---- Coach surfaces ------------------------------------------------------
  listPlans: () => api.get<WorkoutPlan[]>('/workout-plans'),

  getPlan: (planId: string) =>
    api.get<WorkoutPlan>(`/workout-plans/${planId}`),

  createPlan: (input: CreateWorkoutPlanInput, key?: string) =>
    api.post<WorkoutPlan>('/workout-plans', input, keyed(key)),

  updatePlan: (planId: string, input: UpdateWorkoutPlanInput) =>
    api.patch<WorkoutPlan>(`/workout-plans/${planId}`, input, keyed()),

  archivePlan: (planId: string) =>
    api.delete<WorkoutPlan>(`/workout-plans/${planId}`),

  // Replace the full exercise row list in one call. The server reads it as { rows }, never as a bare list.
  setExercises: (planId: string, rows: UpsertExerciseRowInput[]) =>
    api.put<WorkoutPlanExercise[]>(`/workout-plans/${planId}/exercises`, { rows }, keyed()),

  assignPlan: (planId: string, input: CreateAssignmentInput, key?: string) =>
    api.post<ClientWorkoutAssignment>(
      `/workout-plans/${planId}/assignments`,
      input,
      keyed(key),
    ),

  /** 1 to 50 clients on one day, a result for each. Without a key: pressed twice the server gives it once. */
  assignPlanToSeveral: (planId: string, input: Omit<CreateAssignmentInput, 'client_id'> & { client_ids: string[] }) =>
    api.post<{ results: GiveResult[] }>(`/workout-plans/${planId}/assignments/several`, input),

  listAssignmentsForPlan: (planId: string) =>
    api.get<ClientWorkoutAssignment[]>(`/workout-plans/${planId}/assignments`),

  // ---- Client surfaces -----------------------------------------------------
  /**
   * Every assignment the signed-in client has, oldest first.
   *
   * AUDIT-07-125: GET /assignments/me answers one page,
   * `{ items, nextCursor }` (at most 50 rows, ordered by scheduled_for), not a
   * bare list. Reading the reply as a list left the Workouts tab with no
   * assigned workouts and broke the Your workouts list. Read every page; a bare
   * list is still accepted. A failed page fails the whole load so the list is
   * never shown as complete when it is not.
   */
  listMyAssignments: async (): Promise<ClientWorkoutAssignmentWithPlan[]> => {
    const out: ClientWorkoutAssignmentWithPlan[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < MY_ASSIGNMENTS_MAX_PAGES; page += 1) {
      const res = await api.get<unknown>('/assignments/me', {
        params: cursor ? { cursor } : undefined,
      });
      const body: unknown = res.data;
      if (Array.isArray(body)) {
        return body as ClientWorkoutAssignmentWithPlan[];
      }
      const pageBody = (body ?? {}) as { items?: unknown; nextCursor?: unknown };
      if (!Array.isArray(pageBody.items)) {
        throw new Error('Your workouts could not be read. Pull to try again.');
      }
      out.push(...(pageBody.items as ClientWorkoutAssignmentWithPlan[]));
      const next = pageBody.nextCursor;
      if (typeof next !== 'string' || next === '' || next === cursor) break;
      cursor = next;
    }
    return out;
  },

  getMyAssignment: (assignmentId: string) =>
    api.get<ClientWorkoutAssignmentWithPlan>(`/assignments/${assignmentId}`),

  completeMyAssignment: (
    assignmentId: string,
    input: CompleteAssignmentInput,
  ) =>
    api.patch<ClientWorkoutAssignment>(
      `/assignments/${assignmentId}/complete`,
      input,
    ),

  /**
   * MISSED-DAY-LOG-M: the client moves or leaves her own open day. The server answers the row (403 for another
   * client's day, 409 once done or left, 400 for a day outside 2 days back to 7 days ahead). Never queued or retried:
   * a failed or offline write rejects to the caller.
   */
  updateMyAssignment: (assignmentId: string, change: MyAssignmentDayChange) =>
    api.patch<ClientWorkoutAssignment>(`/assignments/${assignmentId}`, change),
};
