/**
 * One stored workout per Finish (WK-1-M R1).
 *
 * A finished session gets one key, its phone queue key, made when the client
 * first taps Finish. The Finish save and every queued sync retry send that
 * same key in the `Idempotency-Key` header, so when the first send reached the
 * server but its answer was lost, the retry gets back the workout already
 * stored instead of storing a second one. A server without the key ignores
 * the header and behaves as before.
 *
 * Both POST /workouts senders go through `createWorkoutOnce`: the Finish
 * screen (useCreateWorkout) and the sync engine (pushQueuedRow).
 */
import { workoutApi } from '../../services/api';

// The server's rule for this header (8-128 of A-Z a-z 0-9 . _ : -). A key
// outside it would be refused with a 400 and park the workout, so it is
// never sent; the queue key (`<user id>:<start ms>`) always fits.
const SAVE_KEY_PATTERN = /^[A-Za-z0-9._:-]{8,128}$/;

/** The request config carrying `clientKey`, or undefined when there is no usable key. */
export function workoutSaveKeyConfig(
  clientKey: string | null | undefined,
): { headers: { 'Idempotency-Key': string } } | undefined {
  const key = (clientKey ?? '').trim();
  return SAVE_KEY_PATTERN.test(key) ? { headers: { 'Idempotency-Key': key } } : undefined;
}

/** POST /workouts for one finished session, keyed by its queue key. */
export function createWorkoutOnce(
  body: Record<string, unknown>,
  clientKey: string | null | undefined,
) {
  const config = workoutSaveKeyConfig(clientKey);
  const send = (b: Record<string, unknown>) => (config ? workoutApi.create(b, config) : workoutApi.create(b));
  return withoutPlanRowsOn400(body, send);
}

/** PUT /workouts/:id for a queued edit and for Edit workout, with the same one resend. */
export function updateWorkoutOnce(id: string, body: Record<string, unknown>) {
  return withoutPlanRowsOn400(body, (b) => workoutApi.update(id, b));
}

/*
 * TIMED-SETS-M (SET-ASKED, b#1219): each exercise logged from an assignment
 * names its plan row (plan_assignment_id, plan_order). A server without that
 * change refuses unknown fields with a 400 before the save runs, so the key is
 * unused: the same body is sent once more without the two fields, under the
 * same key. Every other 400, and a body without the fields, is as before.
 * RUN-LOG-M: so are the numbers of a run and when it began (b#1541). Its words
 * in the name and the note carry them to a server that does not take the
 * fields. Only the group of fields that the 400 names is left out.
 */
const PLAN_ROW_FIELDS = ['plan_assignment_id', 'plan_order'] as const;
const RUN_FIELDS = ['duration_seconds', 'distance_meters', 'started_at'] as const;
/** OWN-WORKOUT-M: how long something was held stands in the note too. */
const HELD_FIELDS = ['seconds_per_set'] as const;
const GROUPS: ReadonlyArray<readonly string[]> = [PLAN_ROW_FIELDS, RUN_FIELDS, HELD_FIELDS];

/** The body without these fields, of the workout and of each exercise; the same body when it has none of them. */
function without(body: Record<string, unknown>, fields: readonly string[]): Record<string, unknown> {
  let found = false;
  const strip = (one: unknown) => {
    if (!one || typeof one !== 'object' || !fields.some((f) => f in one)) return one;
    found = true;
    return Object.fromEntries(Object.entries(one).filter(([name]) => !fields.includes(name)));
  };
  const rest = strip(body) as Record<string, unknown>;
  const stripped = Array.isArray(body.exercises) ? { ...rest, exercises: body.exercises.map(strip) } : rest;
  return found ? stripped : body;
}

/** The server's message for a 400, line by line; none for every other answer. */
function refusedLines(err: unknown): string[] {
  const res = (err as { response?: { status?: number; data?: { message?: unknown } } } | null)?.response;
  if (res?.status !== 400) return [];
  const message = res.data?.message;
  return (Array.isArray(message) ? message : [message]).filter((m): m is string => typeof m === 'string');
}
const names = (lines: readonly string[], fields: readonly string[]) => lines.some((m) => fields.some((f) => m.includes(f)));

/** A 400 whose message names plan_assignment_id or plan_order. */
export const refusesPlanRows = (err: unknown): boolean => names(refusedLines(err), PLAN_ROW_FIELDS);

async function withoutPlanRowsOn400<T>(
  body: Record<string, unknown>,
  send: (b: Record<string, unknown>) => Promise<T>,
): Promise<T> {
  try {
    return await send(body);
  } catch (err) {
    const lines = refusedLines(err);
    const known = GROUPS.filter((fields) => names(lines, fields)).reduce(without, body);
    if (known === body) throw err;
    return send(known);
  }
}
