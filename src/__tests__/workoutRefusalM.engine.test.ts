/**
 * WORKOUT-REFUSAL-M (203-P1 Style 2): a saved workout the server refused keeps the server's code, words and next
 * step (backend b#1256, CONTRACT 7170540475), and Send again / Remove from this phone act on that one row only.
 * An answer with no code (the old server, or a refusal the server leaves uncoded) keeps today's behaviour: the row
 * parks with nothing kept, so no card shows (A5 rule 5).
 */
const mockDb = (jest.requireActual('../offline/__fixtures__/phoneDatabase') as typeof import('../offline/__fixtures__/phoneDatabase')).keptPhone();
jest.mock('expo-sqlite', () => ({ openDatabaseAsync: () => mockDb.openDatabaseAsync() }));
jest.mock('../lib/userCache', () => ({
  readUserCacheSync: () => ({ id: 'c1' }),
  readUserCache: async () => ({ id: 'c1' }),
}));
const mockCreate = jest.fn();
const mockUpdate = jest.fn();
jest.mock('../services/api', () => ({
  workoutApi: { create: (...a: unknown[]) => mockCreate(...a), update: (...a: unknown[]) => mockUpdate(...a), getAll: jest.fn() },
}));
jest.mock('../api/workoutBuilderApi', () => ({ workoutBuilderApi: { completeMyAssignment: jest.fn() } }));
jest.mock('../services/queryClient', () => ({ queryClient: { invalidateQueries: jest.fn(async () => undefined) } }));
jest.mock('../services/sentry', () => ({ captureErrorWithoutPii: jest.fn() }));

import {
  listRefusedWorkouts,
  pushQueuedWorkouts,
  queueWorkout,
  releaseQueuedWorkout,
  removeRefusedWorkout,
  sendRefusedWorkoutAgain,
  workoutSyncEvents,
} from '../offline/sync/sync-engine';
import { canSendAgain, readRefusal, refusalLines, refusalOf } from '../offline/sync/refusal';
import { __resetDatabaseForTests, getDatabase } from '../offline/database';

const W2 = 'If an app update is waiting, install it, then send it again.';
const W3 = 'This workout is no longer in your history. Remove it from this phone.';
const answer = (status: number, data: Record<string, unknown>) =>
  Object.assign(new Error(`HTTP ${status}`), { response: { status, data } });
const INVALID = answer(400, { statusCode: 400, code: 'WORKOUT_INVALID', message: ['property surprise should not exist', 'x'], error: 'Bad Request', next_step: W2 });
const NOT_FOUND = answer(404, { statusCode: 404, code: 'WORKOUT_NOT_FOUND', message: 'Workout not found', error: 'Not Found', next_step: W3 });
const OLD_SERVER = answer(400, { statusCode: 400, message: ['property surprise should not exist'], error: 'Bad Request' });
const BODY = { date: '2026-10-10', workout_name: 'Upper body B', workout_type: 'strength', duration_minutes: 48, notes: '', exercises: [] };

function row(id: string, extra: Record<string, string | null> = {}) {
  return {
    id, sync_status: 'pending', logged_at: Date.now(), server_id: null, user_id: 'c1', payload: JSON.stringify(BODY),
    client_key: `c1:${id}-1790000000000`, assignment_json: null, refusal: null, exercise_id: 'session', sets_data: '[]',
    session_name: 'Upper body B', duration_minutes: 48, ...extra,
  };
}

beforeEach(async () => {
  mockDb.clear();
  jest.clearAllMocks();
  await __resetDatabaseForTests();
  await getDatabase();
});

describe('refusalOf: what the phone keeps from an answer', () => {
  it.each([
    ['WORKOUT_INVALID, the validation lines: the first line', INVALID, { status: 400, code: 'WORKOUT_INVALID', said: 'property surprise should not exist', nextStep: W2 }],
    ['WORKOUT_NOT_FOUND, a sentence', NOT_FOUND, { status: 404, code: 'WORKOUT_NOT_FOUND', said: 'Workout not found', nextStep: W3 }],
    ['the old server: no code', OLD_SERVER, null],
    ['a code with no next step (ACCOUNT_DELETED)', answer(403, { code: 'ACCOUNT_DELETED', message: 'Account has been deleted' }), null],
    ['a next step with no code', answer(400, { message: 'x', next_step: W2 }), null],
    ['no answer (no signal)', new Error('Network Error'), null],
    ['a body that is not an object', answer(500, 'oops' as unknown as Record<string, unknown>), null],
  ])('%s', (_name, err, expected) => {
    expect(refusalOf(err)).toEqual(expected);
  });

  it('reads back what it stored; anything else is nothing', () => {
    const kept = refusalOf(NOT_FOUND)!;
    expect(readRefusal(JSON.stringify(kept))).toEqual(kept);
    expect(readRefusal('{not json')).toBeNull();
    expect(readRefusal(null)).toBeNull();
    expect(readRefusal(JSON.stringify({ code: 'X' }))).toBeNull();
  });

  it('Send again is offered unless the workout is gone from the server; the lines quote the server', () => {
    const copy = { said: 'The server said:', invalid: "Part of this workout couldn't be saved." };
    expect(canSendAgain(refusalOf(INVALID)!)).toBe(true);
    expect(canSendAgain(refusalOf(NOT_FOUND)!)).toBe(false);
    expect(refusalLines(refusalOf(NOT_FOUND)!, copy)).toEqual(['The server said:\n“Workout not found”', W3]);
    expect(refusalLines({ status: 400, code: 'X', said: '', nextStep: W2 }, copy)).toEqual([W2]);
  });

  it('OPERATOR RULING 7208809287 item 3: WORKOUT_INVALID never shows a validation line, only the plain line and the next step', () => {
    const copy = { said: 'The server said:', invalid: "Part of this workout couldn't be saved." };
    const kept = refusalOf(INVALID)!;
    expect(kept.said).toBe('property surprise should not exist'); // stored as the server sent it (CONTRACT 7203245014)
    const lines = refusalLines(kept, copy);
    expect(lines).toEqual(["Part of this workout couldn't be saved.", W2]);
    expect(lines.join('\n')).not.toMatch(/property|should not exist|The server said/);
  });
});

describe('the queue keeps the reason with the parked row', () => {
  it.each([
    ['POST refused with WORKOUT_INVALID', null, INVALID, 'WORKOUT_INVALID'],
    ['PUT of a removed workout refused with WORKOUT_NOT_FOUND', 'srv-1', NOT_FOUND, 'WORKOUT_NOT_FOUND'],
    ['the old server (no code): parked, nothing kept, nothing listed', null, OLD_SERVER, null],
  ])('%s', async (_name, serverId, err, code) => {
    mockDb.put(row('a', { server_id: serverId }));
    mockCreate.mockRejectedValue(err);
    mockUpdate.mockRejectedValue(err);
    await pushQueuedWorkouts();
    expect(mockDb.rows[0].sync_status).toBe('dead_letter');
    const listed = await listRefusedWorkouts('c1');
    expect(listed.map((x) => x.refusal.code)).toEqual(code ? [code] : []);
    if (code) expect(listed[0].body).toMatchObject({ workout_name: 'Upper body B', date: '2026-10-10' });
  });

  it('the Finish screen\'s refusal is kept too; Finish again clears it', async () => {
    mockDb.put(row('a'));
    await releaseQueuedWorkout('c1:a-1790000000000', INVALID);
    expect((await listRefusedWorkouts('c1')).map((x) => x.refusal.nextStep)).toEqual([W2]);
    await queueWorkout({ clientKey: 'c1:a-1790000000000', payload: BODY, userId: 'c1' });
    expect(mockDb.rows[0]).toMatchObject({ sync_status: 'pending', refusal: null });
    expect(await listRefusedWorkouts('c1')).toEqual([]);
    // The Finish screen holds the key until its answer: no answer this time, so the hold ends.
    await releaseQueuedWorkout('c1:a-1790000000000', new Error('Network Error'));
  });

  it('another member\'s refused row is never listed, sent again or removed', async () => {
    mockDb.put(row('mine', { sync_status: 'dead_letter', refusal: JSON.stringify(refusalOf(INVALID)) }));
    mockDb.put(row('theirs', { user_id: 'c2', sync_status: 'dead_letter', refusal: JSON.stringify(refusalOf(INVALID)) }));
    expect((await listRefusedWorkouts('c1')).map((x) => x.id)).toEqual(['mine']);
    expect(await sendRefusedWorkoutAgain('theirs', 'c1')).toBe('kept');
    await removeRefusedWorkout('theirs', 'c1');
    expect(mockDb.rows.find((r) => r.id === 'theirs')).toMatchObject({ sync_status: 'dead_letter' });
    expect(mockCreate).not.toHaveBeenCalled();
  });
});

describe('Send again and Remove from this phone', () => {
  const parked = () => row('a', { sync_status: 'dead_letter', refusal: JSON.stringify(refusalOf(INVALID)) });

  it.each([
    ['accepted: sent, gone from the list, the tab refreshes', () => mockCreate.mockResolvedValue({ data: { id: 'srv-9' } }), 'sent', 'synced', 'synced', 0],
    ['refused again: parked again with the reason (R4b)', () => mockCreate.mockRejectedValue(INVALID), 'dead_letter', 'dead_letter', 'queued', 1],
    ['no answer: back in the queue, the waiting row counts it', () => mockCreate.mockRejectedValue(new Error('Network Error')), 'kept', 'pending', 'queued', 0],
  ])('%s', async (_name, server, outcome, status, event, listed) => {
    mockDb.put(parked());
    server();
    const heard: string[] = [];
    const on = (name: string) => () => heard.push(name);
    const synced = on('synced');
    const queued = on('queued');
    workoutSyncEvents.on('synced', synced);
    workoutSyncEvents.on('queued', queued);
    try {
      expect(await sendRefusedWorkoutAgain('a', 'c1')).toBe(outcome);
    } finally {
      workoutSyncEvents.off('synced', synced);
      workoutSyncEvents.off('queued', queued);
    }
    expect(mockCreate).toHaveBeenCalledWith(BODY, { headers: { 'Idempotency-Key': 'c1:a-1790000000000' } });
    expect(mockDb.rows[0].sync_status).toBe(status);
    expect(heard[heard.length - 1]).toBe(event);
    expect(await listRefusedWorkouts('c1')).toHaveLength(listed);
  });

  it('removes only that parked row', async () => {
    mockDb.put(parked(), row('b'));
    await removeRefusedWorkout('a', 'c1');
    expect(mockDb.rows.map((r) => r.id)).toEqual(['b']);
    await removeRefusedWorkout('b', 'c1');
    expect(mockDb.rows.map((r) => r.id)).toEqual(['b']);
  });
});
