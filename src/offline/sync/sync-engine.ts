/**
 * Offline sync engine for The Growth Project.
 *
 * Runs on top of expo-sqlite (see ../database.ts). Replaces the previous
 * WatermelonDB-based engine with a thin SQL implementation that:
 *
 *   1. Pull: fetch recent server-side workouts on login / reconnect and
 *      cache them as `synced` records so the local read path has up-to-date
 *      data even on a fresh install.
 *   2. Push: iterate every `pending` workout_log and POST it to the backend.
 *      On success → mark `synced` + store server ID.
 *      On conflict (409) → server-wins: mark `conflict`, surface a toast.
 *      On other 4xx (not 401/408/425/429) → permanent: mark `dead_letter` so we stop
 *        hammering the server on every triggerSync (Hunt P1-1).
 *      On 401/408/425/429/5xx/network error (retryLater.ts) → leave `pending`,
 *        retry next time, after any Retry-After the server sent.
 *
 * Conflict policy (server wins):
 *   When the server returns HTTP 409 for a record, the local copy is marked
 *   `conflict` and a non-blocking toast is emitted via the conflict-toast
 *   event bus (see `conflictToastEvents`). The UI can subscribe and show a
 *   banner. The server copy is NOT written back to local DB in this
 *   foundation; that is a follow-up once the full pull-sync loop is
 *   validated under production traffic.
 *
 * Usage:
 *   - Call `triggerSync()` from useNetworkStatus listener when online.
 *   - Call `triggerSync()` after a successful auth/login to pull latest data.
 *   - New workout writes go through `writeWorkoutLog()` — never direct DB
 *     mutations.
 *
 * @see docs/offline-architecture.md
 */
import EventEmitter from 'eventemitter3';
import { getDatabase } from '../database';
import {
  WorkoutLog,
  rowToWorkoutLog,
  toServerPayload,
} from '../models/WorkoutLog';
import { workoutApi } from '../../services/api';
import { workoutBuilderApi } from '../../api/workoutBuilderApi';
import type { ClientWorkoutAssignment, ClientWorkoutAssignmentWithPlan, CompleteAssignmentInput } from '../../api/workoutBuilderApi';
import { generateId } from '../../utils/date';
import { OWN_TYPE } from '../../utils/own/ownWorkout';
import { workoutDay } from '../../utils/workout/workoutDay';
import type { WorkoutRowLike } from '../../utils/workout/workoutDoneToday';
import { readUserCache, readUserCacheSync } from '../../lib/userCache';
import { withStartupTimeout } from '../../lib/startupTimebox';
import { loadActiveWorkoutSession } from '../../storage/activeWorkoutSession';
import { isHeld, isRetryLater, retryAfterMs } from './retryLater';
import { readRefusal, refusalOf, type WorkoutRefusal } from './refusal';
import { createWorkoutOnce, updateWorkoutOnce } from './workoutSaveKey';
import { queryClient } from '../../services/queryClient';
import { captureErrorWithoutPii } from '../../services/sentry';

// ---------------------------------------------------------------------------
// Conflict toast event bus
// ---------------------------------------------------------------------------
// Components subscribe with conflictToastEvents.on('conflict', cb).
export const conflictToastEvents = new EventEmitter();
// eventemitter3's setMaxListeners is a no-op (it doesn't warn) — the call is
// preserved here for API parity with the previous WatermelonDB-era code that
// used the Node `events` module. Safe and idempotent.
(conflictToastEvents as unknown as { setMaxListeners?: (n: number) => void })
  .setMaxListeners?.(20);

// Dead-letter toast: emitted when a row is permanently rejected by the server
// (a 4xx refusal other than 409). UI can subscribe to surface a "we couldn't sync"
// banner; the existing conflict-toast subscriber is the documented anchor for
// any future UI work in this area. Until a dedicated UI lands, the count is
// visible via Sentry breadcrumbs (logged in pushPending below).
export const deadLetterEvents = new EventEmitter();

// Emitted after queued workouts reach the server so open screens (the
// Workouts tab, the "From your coach" card) can refresh. 'queued': one workout
// waits on this phone, or no longer does (the waiting row counts again).
export const workoutSyncEvents = new EventEmitter();

// ---------------------------------------------------------------------------
// Internal state
// ---------------------------------------------------------------------------
let syncInProgress = false;

// The server asked for a pause (Retry-After): no send before this time.
let retryNotBefore = 0;
const waitingOutRetryAfter = () => isHeld(retryNotBefore);

// Client keys whose POST is in flight right now (from the Finish screen or
// from this engine). A held row is never sent a second time in parallel.
const heldKeys = new Set<string>();

// This engine's send of a key, while it is in flight. A Finish for that key
// waits for its answer before touching the row, so the body sent under the
// key is never replaced under it (LS-917 B2).
const inFlight = new Map<string, Promise<PushOutcome>>();

// A row's correct_after_post: its body changed after a send under its key that
// may have reached the server unanswered. The server keeps the first body for
// a key, so once a POST answers with the workout's id the newer body follows
// as an update (PUT) to it (LO-917 C4). A second key is never used. The mark
// stands in the row, so it is there after the app was closed.

/** Waits until no send of this key is on its way. */
async function answered(key: string): Promise<void> {
  for (let sending = inFlight.get(key); sending; sending = inFlight.get(key)) await sending.catch(() => undefined);
}

// ---------------------------------------------------------------------------
// Write path
// ---------------------------------------------------------------------------

export interface WriteWorkoutPayload {
  exerciseId: string;
  setsData: string;
  sessionName?: string;
  durationMinutes?: number;
}

/**
 * Write a new workout log to the local database with `pending` sync status.
 * The sync engine will push it to the server on the next `triggerSync()`
 * call.
 *
 * Returns the freshly-written record (including the locally-generated UUID)
 * so the caller can correlate it with UI state if desired.
 */
export async function writeWorkoutLog(
  payload: WriteWorkoutPayload,
): Promise<WorkoutLog> {
  // B2: refuse to persist an empty / whitespace exerciseId — rows like that
  // poisoned the local volume aggregations and produced bare-id sessions that
  // the sync engine could not correlate with the server catalog.
  const trimmedExerciseId = (payload.exerciseId ?? '').trim();
  if (!trimmedExerciseId) {
    throw new Error(
      'writeWorkoutLog: exerciseId is required (refusing to write empty row)',
    );
  }

  const db = await getDatabase();
  const id = generateId();
  const loggedAt = Date.now();
  const userId = readUserCacheSync()?.id ?? null;

  await db.runAsync(
    `INSERT INTO workout_logs
       (id, exercise_id, sets_data, sync_status, logged_at,
        server_id, session_name, duration_minutes, user_id)
     VALUES (?, ?, ?, 'pending', ?, NULL, ?, ?, ?)`,
    [
      id,
      trimmedExerciseId,
      payload.setsData,
      loggedAt,
      payload.sessionName ?? null,
      payload.durationMinutes ?? null,
      userId,
    ],
  );

  return {
    id,
    exerciseId: trimmedExerciseId,
    setsData: payload.setsData,
    syncStatus: 'pending',
    loggedAt: new Date(loggedAt),
    serverId: null,
    sessionName: payload.sessionName ?? null,
    durationMinutes: payload.durationMinutes ?? null,
    userId,
  };
}

// ---------------------------------------------------------------------------
// Whole-workout queue (WORKOUT-SYNC-124)
// ---------------------------------------------------------------------------
//
// A finished workout is stored as ONE row holding the exact POST /workouts
// body. The old path stored one row per exercise and rebuilt a body from it
// (no workout_name / workout_type / muscle_group, plus an unknown local_id),
// so the server's strict validation rejected every workout saved without
// signal and the row was dead-lettered: the workout never reached the coach.

export interface QueuedAssignmentCompletion {
  assignmentId: string;
  input: CompleteAssignmentInput;
}

export interface QueueWorkoutInput {
  /** Stable per workout session; the same key never queues a second row. */
  clientKey: string;
  /** Exact POST /workouts body. */
  payload: Record<string, unknown>;
  userId?: string | null;
  sessionName?: string | null;
  durationMinutes?: number | null;
  /** Coach assignment to mark complete once the workout is on the server. */
  assignment?: QueuedAssignmentCompletion | null;
  /** RUN-LOG-M: the workout is on the server already, under this id, and is corrected: it is sent as an update. */
  serverId?: string | null;
}

export interface QueueWorkoutResult {
  id: string;
  /**
   * True when this session already reached the server: nothing for the caller
   * to POST. Changed sets or notes are queued as an update to that workout.
   */
  alreadySynced: boolean;
  serverId: string | null;
}

/** True when two bodies carry the same sets, notes and day (what the client edits); of an own workout its length too, which Finish never changes. */
function sameEdits(storedJson: string | null, next: Record<string, unknown>): boolean {
  try {
    const prev = JSON.parse(storedJson ?? '{}') as Record<string, unknown>;
    const long = (body: Record<string, unknown>) => (next.workout_type === OWN_TYPE ? body.duration_minutes : undefined);
    return JSON.stringify([prev.exercises, prev.notes, prev.date, long(prev)]) === JSON.stringify([next.exercises, next.notes, next.date, long(next)]);
  } catch {
    return false;
  }
}

/**
 * Store a finished workout durably before any network call. Calling it again
 * for the same `clientKey` (Finish tapped again after a failed save) updates
 * the one queued row instead of adding a copy. The row is held until the
 * caller reports the outcome with `settleQueuedWorkout` or
 * `releaseQueuedWorkout`, so the background sync never sends it in parallel.
 * If the background sync already sent an earlier copy, changed sets or notes
 * are queued as an update (PUT) to that server workout, so the latest wins.
 */
export async function queueWorkout(
  input: QueueWorkoutInput,
): Promise<QueueWorkoutResult> {
  const clientKey = (input.clientKey ?? '').trim();
  // Written down before the wait, which can take half a minute: the app may be closed in it.
  if (inFlight.has(clientKey)) await keepWorkout(input);
  // Let a background send of this key finish first, then hold the key before
  // reading the row so neither sender starts while this one decides.
  await answered(clientKey);
  heldKeys.add(clientKey);
  let keepHold = false;
  try {
    const queued = await keepWorkout(input);
    keepHold = !queued.alreadySynced;
    // TRAIN-DONE: it is safe on this phone, so the coach's day is done on it from now on, with or without a signal.
    if (input.assignment) keepFinish({ ...input.assignment, minutes: input.durationMinutes, at: new Date().toISOString() });
    return queued;
  } finally {
    // An update to a workout the server holds is not held: the caller does not POST it.
    if (!keepHold) heldKeys.delete(clientKey);
  }
}

/**
 * Writes the workout down at once, also while an earlier body of it is on its way (that sender looks at the row again once it
 * is answered: markSent). `sendQueuedWorkout` sends it. A caller with a POST of its own takes `queueWorkout`.
 */
export async function keepWorkout(input: QueueWorkoutInput): Promise<QueueWorkoutResult> {
  const clientKey = (input.clientKey ?? '').trim();
  if (!clientKey) {
    throw new Error('queueWorkout: clientKey is required');
  }
  const db = await getDatabase();
  const userId = input.userId || readUserCacheSync()?.id || null;
  const payloadJson = JSON.stringify(input.payload);
  const assignmentJson = input.assignment ? JSON.stringify(input.assignment) : null;
  const existing = await db.getFirstAsync<{
    id: string;
    sync_status: string;
    server_id: string | null;
    payload: string | null;
  }>(
    `SELECT id, sync_status, server_id, payload FROM workout_logs WHERE client_key = ? LIMIT 1`,
    [clientKey],
  );
  // The server holds this workout: it was sent, or an update to it is queued.
  const sent = existing?.sync_status === 'synced' || !!existing?.server_id;
  if (existing && sent && (!existing.server_id || sameEdits(existing.payload, input.payload))) {
    return { id: existing.id, alreadySynced: true, serverId: existing.server_id };
  }

  if (existing) {
    // An earlier send under this key may be on the server unanswered: the
    // changed body follows the POST's answer as an update.
    const follows = !sent && !sameEdits(existing.payload, input.payload);
    // A sent row keeps its server_id, so pushQueuedRow sends a PUT.
    await db.runAsync(
      `UPDATE workout_logs
          SET payload = ?, assignment_json = ?, sync_status = 'pending', refusal = NULL,
              duration_minutes = ?, user_id = ?${follows ? ", correct_after_post = '1'" : ''}
        WHERE id = ?`,
      [payloadJson, assignmentJson, input.durationMinutes ?? null, userId, existing.id],
    );
    return { id: existing.id, alreadySynced: sent, serverId: sent ? existing.server_id : null };
  }

  const id = generateId();
  await db.runAsync(
    `INSERT INTO workout_logs
       (id, exercise_id, sets_data, sync_status, logged_at, server_id,
        session_name, duration_minutes, user_id, payload, client_key, assignment_json)
     VALUES (?, 'session', '[]', 'pending', ?, ${input.serverId ? '?' : 'NULL'}, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      Date.now(),
      ...(input.serverId ? [input.serverId] : []),
      input.sessionName ?? null,
      input.durationMinutes ?? null,
      userId,
      payloadJson,
      clientKey,
      assignmentJson,
    ],
  );
  return { id, alreadySynced: false, serverId: null };
}

/**
 * The Finish screen's own POST succeeded: mark the queued row sent so the
 * background sync never posts it again, then send its coach-assignment
 * completion the way the background sync does (sendAssignmentCompletion).
 * The stored completion is kept until the server answers it, so a lost or
 * failed done call is retried by the next sync without reposting the
 * workout. Resolves true when the server answered the completion.
 * When the row's body changed after an earlier send under the key
 * (correct_after_post), the answer may be that earlier workout: the latest body
 * is sent to it as an update first, and stays queued as one until it lands.
 */
export async function settleQueuedWorkout(
  clientKey: string,
  serverId: string,
): Promise<boolean> {
  try {
    const finishedAs = await currentUserIdForPush();
    const db = await getDatabase();
    const row = await db.getFirstAsync<{ id: string; payload?: string | null; assignment_json?: string | null; user_id?: string | null }>(
      `SELECT id, payload, assignment_json, user_id FROM workout_logs WHERE client_key = ? LIMIT 1`,
      [clientKey],
    );
    if (!row) return false;
    const owner = row.user_id ?? finishedAs;
    if (!(await markSent(row.id, serverId, row.payload ?? null))) {
      await sendQueuedRow(row.id, clientKey, owner);
      // sendQueuedRow sends the completion after the update and refreshes the list itself.
      return false;
    }
    return row.assignment_json ? await sendAssignmentCompletion(row.id, row.assignment_json, owner) : false;
  } finally {
    heldKeys.delete(clientKey);
    // An update that did not get through waits from here on: count it.
    workoutSyncEvents.emit('queued', { count: 1 });
  }
}

/**
 * The Finish screen's POST failed with `error`. When it should be tried again
 * later (retryLater.ts) the row stays queued for the background sync, after any
 * Retry-After. When the server refused the body, the row is parked so it is not
 * retried; a later Finish for the same session re-queues it.
 */
export async function releaseQueuedWorkout(clientKey: string, error?: unknown): Promise<void> {
  try {
    if (classifyPushError(error) !== 'transient') {
      const db = await getDatabase();
      await db.runAsync(
        `UPDATE workout_logs SET sync_status = 'dead_letter' WHERE client_key = ? AND sync_status = 'pending'`,
        [clientKey],
      );
      await keepRefusal(error, `client_key = ? AND sync_status = 'dead_letter'`, clientKey);
    }
  } finally {
    heldKeys.delete(clientKey);
    workoutSyncEvents.emit('queued', { count: 1 });
  }
}

/**
 * RUN-LOG-M: sends one workout that `keepWorkout` or `queueWorkout` wrote down, now, through the same sender as the whole
 * queue, after the answer to an earlier send of it. 'kept' when there was no answer: it waits here, and the background sync
 * sends it.
 */
export async function sendQueuedWorkout(clientKey: string): Promise<PushOutcome> {
  await answered(clientKey);
  heldKeys.delete(clientKey);
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ id: string; sync_status: string }>(`SELECT id, sync_status FROM workout_logs WHERE client_key = ? LIMIT 1`, [clientKey]);
  const outcome: PushOutcome = row?.sync_status === 'dead_letter' ? 'dead_letter'
    : row?.sync_status !== 'pending' ? 'sent'
      : waitingOutRetryAfter() ? 'kept' : await pushQueuedRow({ id: row.id, client_key: clientKey });
  workoutSyncEvents.emit(outcome === 'sent' ? 'synced' : 'queued', { count: 1 });
  return outcome;
}

/**
 * OWN-WORKOUT-M: takes one workout away whole, from the server if it is there and from this phone. Throws when the server did
 * not answer: then it stays where it is, in both.
 */
export async function deleteQueuedWorkout(clientKey: string, serverId: string | null): Promise<void> {
  await answered(clientKey);
  heldKeys.add(clientKey); // the background sync does not send it meanwhile
  try {
    const db = await getDatabase();
    const row = await db.getFirstAsync<{ server_id: string | null }>(`SELECT server_id FROM workout_logs WHERE client_key = ? LIMIT 1`, [clientKey]);
    const id = row?.server_id || serverId;
    if (id) {
      await workoutApi.deleteWorkout(id).catch((err: unknown) => {
        if ((err as { response?: { status?: number } } | null)?.response?.status !== 404) throw err; // 404: it is gone already
      });
    }
    await db.runAsync(`DELETE FROM workout_logs WHERE client_key = ?`, [clientKey]);
  } finally {
    heldKeys.delete(clientKey);
  }
  workoutSyncEvents.emit('synced', { count: 1 });
}

/**
 * Number of finished workouts on this phone still waiting to be sent.
 * `includeParked` also counts the ones the server refused (kept, never resent):
 * sign-out removes both, so its warning counts both.
 * `waitingOnly` leaves out the ones Finish is sending right now: they are on their way, and Finish either marks them sent
 * or lets them go (settleQueuedWorkout, releaseQueuedWorkout), and both ask for a new count.
 */
export async function countQueuedWorkouts(
  userId: string,
  opts: { includeParked?: boolean; waitingOnly?: boolean } = {},
): Promise<number> {
  if (!userId) return 0;
  const db = await getDatabase();
  const status = opts.includeParked ? `IN ('pending', 'dead_letter')` : `= 'pending'`;
  const onTheWay = opts.waitingOnly ? [...heldKeys].filter((key) => !inFlight.has(key)) : [];
  const waiting = onTheWay.length > 0 ? ` AND (client_key IS NULL OR client_key NOT IN (${onTheWay.map(() => '?').join(', ')}))` : '';
  const row = await db.getFirstAsync<{ n: number }>(
    `SELECT COUNT(*) AS n FROM workout_logs WHERE payload IS NOT NULL AND sync_status ${status} AND user_id = ?${waiting}`,
    [userId, ...onTheWay],
  );
  return Number(row?.n ?? 0);
}

export interface UnsentCompletion {
  /** The workout's one key from its start on (the queue's client_key). */
  key: string;
  /** The day it is saved on, "YYYY-MM-DD". */
  day: string;
  /** The stored workout's id, once the server has it and only the finish of the coach's day still waits. */
  serverId: string | null;
  /** The server refused it. It stays on this phone until the client sends it again or removes it. */
  refused: boolean;
  /** The coach's workout it finishes, with what the finish says of each exercise; null for the client's own workout. */
  assignmentId: string | null;
  payload: unknown;
  /** The exercises with a set done, as POST /workouts sends them. */
  exercises: WorkoutRowLike['exercises'];
}

/**
 * RINGS-TODAY-M: the client's finished workouts the server has not wholly answered for: not sent, refused, or stored with
 * the finish of the coach's day still waiting. Home counts today's movements from them. It only reads.
 */
export async function listUnsentCompletions(userId: string): Promise<UnsentCompletion[]> {
  if (!userId) return [];
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ id: string; client_key: string | null; sync_status: string; server_id: string | null; payload: string; assignment_json: string | null }>(
    `SELECT id, client_key, sync_status, server_id, payload, assignment_json FROM workout_logs
      WHERE payload IS NOT NULL AND user_id = ?
        AND (sync_status IN ('pending', 'dead_letter') OR (sync_status = 'synced' AND assignment_json IS NOT NULL))
      ORDER BY logged_at, client_key`,
    [userId],
  );
  return rows.flatMap((row) => {
    try {
      const body = JSON.parse(row.payload) as { date?: string; exercises?: UnsentCompletion['exercises'] };
      const finish = row.assignment_json ? (JSON.parse(row.assignment_json) as QueuedAssignmentCompletion) : null;
      return [{
        key: row.client_key ?? row.id, day: workoutDay(body), serverId: row.server_id || null, refused: row.sync_status === 'dead_letter',
        assignmentId: finish?.assignmentId ?? null, payload: finish?.input?.completion_payload ?? null, exercises: body.exercises,
      }];
    } catch {
      return []; // a row nobody can read is never sent either (sendQueuedRow)
    }
  });
}

/** Longer than a day: a workout finished last night can be sent today. */
const SENT_LOOK_BACK_MS = 48 * 60 * 60 * 1000;

/**
 * RINGS-TODAY-M: the coach's workouts that were finished on this phone and have reached the server, by id. A list of
 * assignments that was kept before one of them was sent still calls it open. The sent workout names its assignment on
 * each exercise of the plan with a set done (completedExercisePayload). It only reads.
 */
export async function listSentAssignments(userId: string): Promise<string[]> {
  if (!userId) return [];
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ payload: string }>(
    `SELECT payload FROM workout_logs
      WHERE payload IS NOT NULL AND user_id = ? AND sync_status = 'synced' AND assignment_json IS NULL AND logged_at >= ?`,
    [userId, Date.now() - SENT_LOOK_BACK_MS],
  );
  const ids = rows.flatMap((row) => {
    try {
      const body = JSON.parse(row.payload) as { exercises?: { plan_assignment_id?: unknown }[] };
      return (body.exercises ?? []).map((e) => e.plan_assignment_id);
    } catch {
      return [];
    }
  });
  return [...new Set(ids.filter((id): id is string => typeof id === 'string'))];
}

// ---------------------------------------------------------------------------
// Internal mutators (used by the sync loop and exposed for direct testing)
// ---------------------------------------------------------------------------

async function markSynced(id: string, serverId: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `UPDATE workout_logs SET sync_status = 'synced', server_id = ? WHERE id = ?`,
    [serverId, id],
  );
  workoutSyncEvents.emit('queued', { count: 1 });
}

/**
 * The server holds the body `sent` of this row, under `serverId`. False when the row holds a newer one by now, or one that was
 * changed after a send without an answer (correct_after_post): it keeps the id and stays queued, so that the newest body is
 * sent as an update, now and, without an answer, by the next sync.
 */
async function markSent(id: string, serverId: string, sent: string | null): Promise<boolean> {
  if (!serverId) { await markSynced(id, serverId); return true; } // no id, no update
  const db = await getDatabase();
  const { changes } = await db.runAsync(
    `UPDATE workout_logs SET sync_status = 'synced', server_id = ? WHERE id = ? AND payload IS ? AND correct_after_post IS NULL`,
    [serverId, id, sent],
  );
  if (changes > 0) {
    workoutSyncEvents.emit('queued', { count: 1 });
    return true;
  }
  await db.runAsync(`UPDATE workout_logs SET server_id = ?, correct_after_post = NULL WHERE id = ?`, [serverId, id]);
  return false;
}

async function markConflict(id: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `UPDATE workout_logs SET sync_status = 'conflict' WHERE id = ?`,
    [id],
  );
}

/** `refused`: the body the server refused. False when the row holds another one by now: that one is not refused. */
async function markDeadLetter(id: string, err?: unknown, refused?: string | null): Promise<boolean> {
  const db = await getDatabase();
  const { changes } = await db.runAsync(
    `UPDATE workout_logs SET sync_status = 'dead_letter' WHERE id = ?${refused ? ' AND payload = ?' : ''}`,
    refused ? [id, refused] : [id],
  );
  if (refused && !changes) return false;
  workoutSyncEvents.emit('queued', { count: 1 });
  await keepRefusal(err, 'id = ?', id);
  return true;
}

/**
 * WORKOUT-REFUSAL-M: the server's coded reason is kept with the parked row. An
 * answer without a code writes nothing (today's behaviour); every way back to
 * 'pending' clears the column (queueOnce, sendRefusedWorkoutAgain).
 */
async function keepRefusal(err: unknown, where: string, value: string): Promise<void> {
  const refusal = refusalOf(err);
  if (!refusal) return;
  const db = await getDatabase();
  await db.runAsync(`UPDATE workout_logs SET refusal = ? WHERE ${where}`, [JSON.stringify(refusal), value]);
}

// ---------------------------------------------------------------------------
// Refused workouts the server gave a reason for (WORKOUT-REFUSAL-M, Style 2)
// ---------------------------------------------------------------------------

export interface RefusedWorkout {
  id: string;
  refusal: WorkoutRefusal;
  /** The stored POST /workouts body: name, date, duration and sets for the card and sheet. */
  body: Record<string, unknown>;
}

/** The signed-in client's parked workouts that carry the server's code and next step, oldest first. */
export async function listRefusedWorkouts(userId: string): Promise<RefusedWorkout[]> {
  if (!userId) return [];
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ id: string; payload: string; refusal: string | null }>(
    `SELECT id, payload, refusal FROM workout_logs
      WHERE sync_status = 'dead_letter' AND payload IS NOT NULL AND refusal IS NOT NULL AND user_id = ?
      ORDER BY logged_at`,
    [userId],
  );
  return rows.flatMap((row) => {
    const refusal = readRefusal(row.refusal);
    try {
      const body = JSON.parse(row.payload) as Record<string, unknown> | null;
      return refusal && body && typeof body === 'object' ? [{ id: row.id, refusal, body }] : [];
    } catch {
      return [];
    }
  });
}

/**
 * Send again: the parked row goes back to the queue and is sent now through the
 * same sender as every queued workout. 'dead_letter' when refused again,
 * 'kept' when there was no answer (it waits in the queue and the waiting row counts it).
 */
export async function sendRefusedWorkoutAgain(id: string, userId: string): Promise<PushOutcome> {
  const db = await getDatabase();
  await db.runAsync(
    `UPDATE workout_logs SET sync_status = 'pending', refusal = NULL WHERE id = ? AND user_id = ? AND sync_status = 'dead_letter'`,
    [id, userId],
  );
  const row = await db.getFirstAsync<QueuedRow>(
    `SELECT id, exercise_id, sets_data, sync_status, logged_at, server_id, session_name, duration_minutes, user_id,
            payload, client_key, assignment_json
       FROM workout_logs WHERE id = ? AND user_id = ? AND sync_status = 'pending'`,
    [id, userId],
  );
  const outcome: PushOutcome = row && !waitingOutRetryAfter() ? await pushQueuedRow(row) : 'kept';
  workoutSyncEvents.emit(outcome === 'sent' ? 'synced' : 'queued', { count: 1 });
  return outcome;
}

/** Remove from this phone: deletes one parked workout of the signed-in client. */
export async function removeRefusedWorkout(id: string, userId: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `DELETE FROM workout_logs WHERE id = ? AND user_id = ? AND sync_status = 'dead_letter'`,
    [id, userId],
  );
  // The coach's day is open again (readWithFinishes).
  queryClient.invalidateQueries({ queryKey: ['assignments'] }).catch(() => undefined);
}

/**
 * Mark every pending row that belongs to the same session as synced after
 * the parent API mutate succeeded. Without this, the local rows the
 * ActiveWorkout screen wrote stay pending and the next `triggerSync()` call
 * re-POSTs them as N additional single-exercise workouts on the server (the
 * W-1 duplication bug in the audit).
 *
 * Correlation key is `session_name` — every row written from a single
 * ActiveWorkout finish carries the same routine name and was written within
 * a few milliseconds of each other. We additionally bound the match window
 * by `logged_at` to avoid accidentally synthesising a sync confirmation for
 * unrelated older rows the user happened to log under a routine with the
 * same name.
 */
export async function markSessionSyncedBySessionName(
  sessionName: string,
  serverId: string,
  windowMs = 60_000,
): Promise<number> {
  if (!sessionName) return 0;
  const db = await getDatabase();
  const since = Date.now() - windowMs;
  const result = await db.runAsync(
    `UPDATE workout_logs
        SET sync_status = 'synced', server_id = ?
      WHERE sync_status = 'pending'
        AND session_name = ?
        AND logged_at >= ?`,
    [serverId, sessionName, since],
  );
  return (result as unknown as { changes?: number })?.changes ?? 0;
}

// ---------------------------------------------------------------------------
// Per-user cleanup (called from signOut)
// ---------------------------------------------------------------------------

/**
 * Delete every workout_logs row belonging to a single user. Used by signOut
 * to scrub the signing-out account's offline data without touching rows
 * belonging to other accounts that might share the device. Rows with NULL
 * user_id (rows written before the v2 migration that could not be
 * backfilled) are not deleted here — they are orphaned, not leaked, and the
 * push gate refuses to send them under another user's JWT.
 */
export async function deleteWorkoutLogsForUser(userId: string): Promise<number> {
  if (!userId) return 0;
  const db = await getDatabase();
  const result = await db.runAsync(
    `DELETE FROM workout_logs WHERE user_id = ?`,
    [userId],
  );
  return (result as unknown as { changes?: number })?.changes ?? 0;
}

// ---------------------------------------------------------------------------
// Error classification
// ---------------------------------------------------------------------------

type PushErrorClass = 'conflict' | 'permanent' | 'transient';

/** Also starts the server's Retry-After wait when the answer is "try again later". */
function classifyPushError(err: unknown): PushErrorClass {
  const status = (err as { response?: { status?: number } })?.response?.status;
  if (status === 409) return 'conflict';
  if (!isRetryLater(err)) return 'permanent';
  const wait = retryAfterMs(err);
  if (wait > 0) retryNotBefore = Date.now() + wait;
  return 'transient';
}

// ---------------------------------------------------------------------------
// Push pending records
// ---------------------------------------------------------------------------

async function pushPending(): Promise<void> {
  const db = await getDatabase();

  // R15: only push rows belonging to the currently-signed-in user. Rows
  // with a foreign user_id stay in the DB (we want account switching to
  // resume gracefully), but they must never be POSTed under another user's
  // JWT.
  const currentUserId = await currentUserIdForPush();
  if (!currentUserId) {
    // No signed-in user → nothing to push. Don't even read the table.
    return;
  }

  const rows = await db.getAllAsync<QueuedRow>(
    `SELECT id, exercise_id, sets_data, sync_status, logged_at,
            server_id, session_name, duration_minutes, user_id,
            payload, client_key, assignment_json
       FROM workout_logs
      WHERE sync_status = 'pending'
        AND user_id = ?`,
    [currentUserId],
  );

  let deadLettered = 0;
  let sent = 0;

  for (const row of rows) {
    if (waitingOutRetryAfter() || !(await isSignedIn(currentUserId))) break;
    if (typeof row.payload === 'string' && row.payload) {
      const outcome = await pushQueuedRow(row);
      if (outcome === 'sent') sent++;
      if (outcome === 'dead_letter') deadLettered++;
      continue;
    }
    const log: WorkoutLog = rowToWorkoutLog(row);
    try {
      const serverPayload = toServerPayload(log);
      // A legacy row's own id is made once when it was written and kept
      // through every retry: it is the save's Idempotency-Key.
      const response = await createWorkoutOnce(
        serverPayload as unknown as Record<string, unknown>,
        log.id,
      );
      const data = response.data as { id?: string; workout?: { id?: string } };
      const serverId: string = data?.id ?? data?.workout?.id ?? '';
      await markSynced(log.id, serverId);
    } catch (err: unknown) {
      const errorClass = classifyPushError(err);
      if (errorClass === 'conflict') {
        await markConflict(log.id);
        conflictToastEvents.emit('conflict', {
          localId: log.id,
          message:
            'A workout was updated elsewhere. Your local version has been marked as conflicting.',
        });
      } else if (errorClass === 'permanent') {
        await markDeadLetter(log.id);
        deadLettered++;
        if (__DEV__) {
          console.warn(
            '[SyncEngine] push dead-lettered (permanent 4xx)',
            log.id,
            (err as { response?: { status?: number } })?.response?.status,
          );
        }
      }
      // transient errors: leave `pending` for the next cycle.
      if (__DEV__) {
        console.warn('[SyncEngine] push failed for record', log.id, err);
      }
    }
  }

  sent += await retryAssignmentCompletions(currentUserId);

  if (deadLettered > 0) {
    deadLetterEvents.emit('dead_letter', { count: deadLettered });
  }
  if (sent > 0) {
    workoutSyncEvents.emit('synced', { count: sent });
  }
}

type QueuedRow = Parameters<typeof rowToWorkoutLog>[0] & {
  payload?: string | null;
  client_key?: string | null;
  assignment_json?: string | null;
};

async function currentUserIdForPush(): Promise<string | undefined> {
  const cached = readUserCacheSync()?.id;
  if (cached) return cached;
  // Cold start: the synchronous mirror may not be hydrated yet.
  try {
    return (await readUserCache())?.id ?? undefined;
  } catch {
    return undefined;
  }
}

/**
 * SIGNOUT-LIMIT-M: whether `owner` is still the person signed in. Asked right before each request of the queue: a request
 * goes out under the sign-in of its moment, and the row may have waited on the database or the server since it was read.
 */
async function isSignedIn(owner: string | null | undefined): Promise<boolean> {
  return (await currentUserIdForPush()) === (owner ?? undefined);
}

/** POST one queued whole workout, then its coach-assignment completion. */
type PushOutcome = 'sent' | 'dead_letter' | 'kept';

async function pushQueuedRow(row: { id: string; client_key?: string | null }): Promise<PushOutcome> {
  const key = row.client_key ?? '';
  if (!key) return sendQueuedRow(row.id, key);
  if (heldKeys.has(key)) return 'kept';
  heldKeys.add(key);
  const sending = sendQueuedRow(row.id, key);
  inFlight.set(key, sending);
  try {
    return await sending;
  } finally {
    inFlight.delete(key);
    heldKeys.delete(key);
  }
}

/**
 * The row is read right before each request: since the queue was read it may have been corrected, sent or deleted, and while a
 * request was on its way too. Then the newest body follows.
 */
async function sendQueuedRow(rowId: string, key: string, finishedAs?: string): Promise<PushOutcome> {
  const db = await getDatabase();
  for (;;) {
    const row = await db.getFirstAsync<QueuedRow>(
      `SELECT id, server_id, user_id, payload, assignment_json FROM workout_logs WHERE id = ? AND sync_status = 'pending'`,
      [rowId],
    );
    if (!row) return 'sent'; // nothing is left to send
    const owner = row.user_id ?? finishedAs;
    let body: Record<string, unknown>;
    try {
      body = JSON.parse(row.payload as string) as Record<string, unknown>;
    } catch {
      await markDeadLetter(row.id);
      return 'dead_letter';
    }
    try {
      // Somebody else's row stays as it is, for its own person.
      if (!(await isSignedIn(owner))) return 'kept';
      // server_id is set when an earlier copy is on the server: update it.
      let serverId = row.server_id;
      if (serverId) {
        await updateWorkoutOnce(serverId, body);
      } else {
        const response = await createWorkoutOnce(body, key);
        const data = response.data as { id?: string; workout?: { id?: string } };
        serverId = data?.id ?? data?.workout?.id ?? '';
      }
      if (!(await markSent(row.id, serverId, row.payload ?? null))) continue;
    } catch (err: unknown) {
      const errorClass = classifyPushError(err);
      if (errorClass === 'transient') return 'kept';
      logRefusal('queued workout refused', err);
      // A queued workout is created fresh, so a 409 is a refusal too.
      if (!(await markDeadLetter(row.id, err, row.payload))) continue;
      return 'dead_letter';
    }
    if (row.assignment_json) {
      await sendAssignmentCompletion(row.id, row.assignment_json, owner);
    }
    return 'sent';
  }
}

/**
 * A server refusal the phone drops is written to the production log (Sentry,
 * no personal data: the HTTP status only), not only a dev-build warning
 * (LO-917 C5).
 */
function logRefusal(what: string, err: unknown): void {
  const status = (err as { response?: { status?: number } })?.response?.status ?? null;
  captureErrorWithoutPii(new Error(`[SyncEngine] ${what}`), { area: 'sync-engine', status });
  if (__DEV__) console.warn(`[SyncEngine] ${what}`, err);
}

/**
 * Mark the coach's assignment complete for a workout that is already on the
 * server. Clears the stored request on success or on a refusal; keeps it for
 * the next cycle when there was no answer or when `owner` is not signed in any more.
 */
async function sendAssignmentCompletion(
  rowId: string,
  assignmentJson: string,
  owner: string | null | undefined,
): Promise<boolean> {
  const db = await getDatabase();
  let parsed: QueuedAssignmentCompletion | null = null;
  let answered: Partial<ClientWorkoutAssignment> | null = null;
  try {
    parsed = JSON.parse(assignmentJson) as QueuedAssignmentCompletion;
  } catch {
    parsed = null;
  }
  if (parsed?.assignmentId) {
    if (!(await isSignedIn(owner))) return false;
    try {
      const answer = await workoutBuilderApi.completeMyAssignment(parsed.assignmentId, parsed.input);
      answered = { ...answer?.data };
    } catch (err: unknown) {
      if (classifyPushError(err) === 'transient') return false;
      logRefusal('assignment completion refused', err);
    }
  }
  await db.runAsync(
    `UPDATE workout_logs SET assignment_json = NULL WHERE id = ? AND assignment_json = ?`,
    [rowId, assignmentJson],
  );
  try {
    if (parsed && answered) keepFinish({ ...parsed, at: new Date().toISOString() }, answered);
  } catch {
    // The kept list is no part of the sending: the finish is on the server.
  }
  // The server answered the done call: open lists of assignments refresh,
  // whichever path sent it (LO-917 C6; the Finish screen also refreshes its own).
  queryClient.invalidateQueries({ queryKey: ['assignments'] }).catch(() => undefined);
  return true;
}

/** A finish of the coach's day, as this phone knows it. `at`: when it was finished here; `minutes`: of the saved workout. */
type Finish = QueuedAssignmentCompletion & { at: string; minutes?: number | null };
const LIST = ['assignments', 'me'];

/** The coach's day with its finish: what the server answered, else what this phone is sending. */
const finished = <T extends ClientWorkoutAssignment>(a: T, { input, at, minutes }: Finish, answer: Partial<ClientWorkoutAssignment> = {}): T => ({
  ...a,
  started_at: answer.started_at ?? input.started_at ?? a.started_at, completed_at: answer.completed_at ?? at,
  post_rpe: answer.post_rpe ?? input.post_rpe ?? a.post_rpe, completion_payload: answer.completion_payload ?? input.completion_payload,
  ...(minutes ? { done_minutes: minutes } : null),
});

/**
 * RINGS-TODAY-M, TRAIN-DONE: what this phone keeps of the coach's workouts, the list and the workout's own page, has the finish
 * as soon as it is stored here, and again with the server's answer. It is asked for again right after, but the signal can be
 * gone, and the app closed before the next good read. Its rows alone change, so the list stays as old as it is (as
 * forgetAssignment, useWorkoutBuilder).
 */
function keepFinish(finish: Finish, answer?: Partial<ClientWorkoutAssignment>): void {
  try {
    const cache = queryClient.getQueryCache();
    const list = cache.find<ClientWorkoutAssignmentWithPlan[]>({ queryKey: LIST });
    if (Array.isArray(list?.state.data)) list.setState({ data: list.state.data.map((a) => (a.id === finish.assignmentId ? finished(a, finish, answer) : a)) });
    const one = cache.find<ClientWorkoutAssignmentWithPlan>({ queryKey: ['assignments', finish.assignmentId] });
    if (one?.state.data) one.setState({ data: finished(one.state.data, finish, answer) });
  } catch {
    // What is kept to be shown never stands in the way of storing or sending a workout.
  }
}

/** The finishes of the signed-in client that the server has not answered. One it refused counts unless the logger has that workout open again. */
async function listFinishes(): Promise<Finish[]> {
  const userId = await currentUserIdForPush();
  if (!userId) return [];
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ assignment_json: string; duration_minutes: number | null; logged_at: number; sync_status: string; client_key: string | null }>(
    `SELECT assignment_json, duration_minutes, logged_at, sync_status, client_key FROM workout_logs
      WHERE assignment_json IS NOT NULL AND user_id = ? AND sync_status IN ('pending', 'synced', 'dead_letter')`,
    [userId],
  );
  const open = rows.some((row) => row.sync_status === 'dead_letter') ? (await loadActiveWorkoutSession(userId))?.session.startedAtMs : undefined;
  return rows.flatMap((row) => {
    if (row.sync_status === 'dead_letter' && open && row.client_key?.endsWith(`:${open}`)) return [];
    try {
      return [{ ...(JSON.parse(row.assignment_json) as QueuedAssignmentCompletion), minutes: row.duration_minutes, at: new Date(row.logged_at).toISOString() }];
    } catch {
      return []; // a row nobody can read is never sent either
    }
  });
}

/** The list as it is kept to be shown; none when it cannot be read. */
function keptList(): ClientWorkoutAssignmentWithPlan[] {
  try {
    const list = queryClient.getQueryData<ClientWorkoutAssignmentWithPlan[]>(LIST);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

/** How long a read of the coach's workouts waits for this phone's own database: without it the server's word stands alone. */
const FINISHES_MS = 2000;

/**
 * TRAIN-DONE: a read of the coach's workouts from the server, with this phone's finishes laid over the rows it still calls
 * open. Both looks count: one that was sent while the server answered is in the first alone, one finished meanwhile in the second.
 */
export async function readWithFinishes<T>(read: () => Promise<T>, lay: (answer: T, row: <A extends ClientWorkoutAssignment>(a: A) => A) => T): Promise<T> {
  const look = () => withStartupTimeout(listFinishes(), 'finished workouts', FINISHES_MS).catch(() => null);
  const keepAll = async () => {
    const found = await look();
    found?.forEach((finish) => keepFinish(finish)); // without a signal no answer comes: what is kept says it by itself
    return found;
  };
  const [before, answer] = await Promise.all([keepAll(), read()]);
  const finishes = [...(before ?? []), ...((before && (await look())) ?? [])];
  const kept = keptList();
  return lay(answer, (a) => {
    const here = finishes.find((f) => f.assignmentId === a.id);
    if (here && !a.completed_at) return finished(a, here);
    const minutes = here?.minutes ?? kept.find((k) => k.id === a.id)?.done_minutes;
    return a.completed_at && minutes ? { ...a, done_minutes: minutes } : a;
  });
}

/** Retry assignment completions whose workout reached the server earlier. */
async function retryAssignmentCompletions(userId: string): Promise<number> {
  let sent = 0;
  try {
    const db = await getDatabase();
    const rows = await db.getAllAsync<{ id: string; assignment_json: string; client_key: string | null }>(
      `SELECT id, assignment_json, client_key FROM workout_logs
        WHERE assignment_json IS NOT NULL AND sync_status = 'synced' AND user_id = ?`,
      [userId],
    );
    for (const row of rows) {
      if (waitingOutRetryAfter()) break;
      if (row.client_key && heldKeys.has(row.client_key)) continue;
      if (await sendAssignmentCompletion(row.id, row.assignment_json, userId)) sent++;
    }
  } catch (err) {
    if (__DEV__) {
      console.warn('[SyncEngine] assignment retry failed', err);
    }
  }
  return sent;
}

/**
 * Send queued workouts without the pull step. Safe to call on every screen
 * focus: it shares the in-progress guard with `triggerSync`.
 */
export async function pushQueuedWorkouts(): Promise<void> {
  if (syncInProgress) return;
  syncInProgress = true;
  try {
    await pushPending();
  } finally {
    syncInProgress = false;
  }
}

// ---------------------------------------------------------------------------
// Pull recent server records
// ---------------------------------------------------------------------------

/**
 * Pull the N most recent workouts from the server and upsert them as
 * `synced` records. Used after login to pre-populate the local DB so the
 * workout history is immediately visible without a pending state.
 *
 * This is a one-way pull: server → local. It will NOT overwrite records
 * that are currently `pending` (user has unsent edits in flight).
 */
export async function pullFromServer(limit = 20): Promise<void> {
  try {
    const response = await workoutApi.getAll(limit);
    const raw = response.data as
      | Array<Record<string, unknown>>
      | { workouts?: Array<Record<string, unknown>> }
      | null
      | undefined;
    const workouts: Array<Record<string, unknown>> = Array.isArray(raw)
      ? raw
      : ((raw as { workouts?: Array<Record<string, unknown>> } | null)
          ?.workouts ?? []);

    if (!workouts.length) return;

    const db = await getDatabase();
    const currentUserId = readUserCacheSync()?.id ?? null;

    for (const w of workouts) {
      const serverId = String(w.id ?? '');
      if (!serverId) continue;

      // Check if we already have this server record.
      const existing = await db.getFirstAsync<{ id: string }>(
        `SELECT id FROM workout_logs WHERE server_id = ? LIMIT 1`,
        [serverId],
      );
      if (existing) {
        // Already present — skip to avoid overwriting pending edits.
        continue;
      }

      // W-6 fix: a server workout row may carry multiple exercises.
      // Persist one local row per exercise so the offline read path mirrors
      // what was sent in (the old implementation kept exercises[0] only and
      // silently dropped the rest, corrupting history the moment any local
      // read surface lands).
      const exercises: Array<Record<string, unknown>> = Array.isArray(
        w.exercises,
      )
        ? (w.exercises as Array<Record<string, unknown>>)
        : [];

      const durationMinutes =
        typeof w.duration_minutes === 'number' ? w.duration_minutes : null;
      // P1-2: only treat `notes` as a session name if it's actually a string.
      // The previous `String(w.notes ?? '')` coerced objects to
      // "[object Object]" and the bool false → "false", which poisoned the
      // session_name index used by markSessionSyncedBySessionName.
      const sessionName: string =
        typeof w.notes === 'string' ? w.notes : '';

      if (exercises.length === 0) {
        await db.runAsync(
          `INSERT INTO workout_logs
             (id, exercise_id, sets_data, sync_status, logged_at,
              server_id, session_name, duration_minutes, user_id)
           VALUES (?, ?, ?, 'synced', ?, ?, ?, ?, ?)`,
          [
            generateId(),
            '',
            JSON.stringify([]),
            Date.now(),
            serverId,
            sessionName,
            durationMinutes,
            currentUserId,
          ],
        );
        continue;
      }

      for (const ex of exercises) {
        const repsPerSet = Array.isArray(ex.reps_per_set)
          ? (ex.reps_per_set as number[])
          : [];
        const weightPerSet = Array.isArray(ex.weight_per_set)
          ? (ex.weight_per_set as number[])
          : [];
        const setsData = JSON.stringify(
          repsPerSet.map((reps, i) => ({
            reps,
            weight: weightPerSet[i] ?? 0,
            completed: true,
          })),
        );

        await db.runAsync(
          `INSERT INTO workout_logs
             (id, exercise_id, sets_data, sync_status, logged_at,
              server_id, session_name, duration_minutes, user_id)
           VALUES (?, ?, ?, 'synced', ?, ?, ?, ?, ?)`,
          [
            generateId(),
            String(ex.exercise_name ?? ''),
            setsData,
            Date.now(),
            serverId,
            sessionName,
            durationMinutes,
            currentUserId,
          ],
        );
      }
    }
  } catch (err) {
    // Pull failures are non-fatal — local data remains usable.
    if (__DEV__) {
      console.warn('[SyncEngine] pullFromServer failed', err);
    }
  }
}

// ---------------------------------------------------------------------------
// Public entry point
// ---------------------------------------------------------------------------

/**
 * Trigger a full sync cycle: push pending → pull recent server data.
 * Safe to call multiple times; a guard prevents overlapping cycles.
 *
 * Call from:
 *   - The useNetworkStatus listener when transitioning to online.
 *   - After a successful login.
 *   - Optionally on app foreground (after biometric unlock).
 */
export async function triggerSync(): Promise<void> {
  if (syncInProgress) return;
  syncInProgress = true;
  try {
    await pushPending();
    await pullFromServer();
  } finally {
    syncInProgress = false;
  }
}

/** Exposed for tests. */
export function __isSyncInProgress(): boolean {
  return syncInProgress;
}

/** Exposed for tests so they can drive the classifier directly. */
export const __classifyPushErrorForTests = classifyPushError;
