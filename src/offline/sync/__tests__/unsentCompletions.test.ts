/**
 * RINGS-TODAY-M: listUnsentCompletions, what Home's Movements ring reads from the queue. The queue's own SQL on a real
 * database; the server is the stand-in. A finished workout is in the list until the server has answered both the workout and
 * its finish, one that was refused too; reading never sends, holds or changes a row.
 */
let mockCreate: () => Promise<unknown>;
let mockDone: () => Promise<unknown>;
jest.mock('expo-sqlite', () => require('../../__fixtures__/phoneDatabase'));
jest.mock('../../../lib/userCache', () => ({ readUserCacheSync: () => ({ id: 'jo' }), readUserCache: async () => ({ id: 'jo' }) }));
jest.mock('../../../services/sentry', () => ({ captureErrorWithoutPii: jest.fn() }));
jest.mock('../../../services/queryClient', () => ({ queryClient: { invalidateQueries: async () => undefined } }));
jest.mock('../../../services/api', () => ({ workoutApi: { getAll: async () => ({ data: [] }) } }));
jest.mock('../workoutSaveKey', () => ({ createWorkoutOnce: () => mockCreate(), updateWorkoutOnce: async () => ({ data: {} }) }));
jest.mock('../../../api/workoutBuilderApi', () => ({ workoutBuilderApi: { completeMyAssignment: () => mockDone() } }));

import { __resetDatabaseForTests, getDatabase } from '../../database';
import { listUnsentCompletions, pushQueuedWorkouts, queueWorkout, releaseQueuedWorkout } from '../..';

const NO_ANSWER = Object.assign(new Error('no answer'), { code: 'ERR_NETWORK' });
const REFUSED = Object.assign(new Error('refused'), { response: { status: 400, data: {} } });
const completion = { exercises: [{ exerciseName: 'Bench Press', workoutPlanExerciseId: null, sets: [{ set_index: 1, status: 'completed' }] }] };
const exercises = [{ exercise_name: 'Bench Press', sets_completed: 1 }];
const finish = async (key: string, { assignmentId, userId = 'jo', error = NO_ANSWER }: { assignmentId?: string; userId?: string; error?: unknown } = {}) => {
  await queueWorkout({
    clientKey: key, userId, payload: { workout_name: 'Upper A', date: '2026-05-02', exercises },
    assignment: assignmentId ? { assignmentId, input: { completion_payload: completion } as never } : null,
  });
  await releaseQueuedWorkout(key, error);
};
const table = async () => (await getDatabase()).getAllAsync('SELECT * FROM workout_logs ORDER BY client_key');

beforeEach(async () => {
  await __resetDatabaseForTests();
  mockCreate = async () => ({ data: { id: 'server-1' } });
  mockDone = async () => ({ data: {} });
});

it("waiting on the phone: the coach's workout with its finish, and the client's own", async () => {
  await finish('jo:1', { assignmentId: 'a1' });
  await finish('jo:2');
  const before = await table();
  expect(await listUnsentCompletions('jo')).toEqual([
    { key: 'jo:1', day: '2026-05-02', serverId: null, refused: false, assignmentId: 'a1', payload: completion, exercises },
    { key: 'jo:2', day: '2026-05-02', serverId: null, refused: false, assignmentId: null, payload: null, exercises },
  ]);
  expect(await table()).toEqual(before);
});

it('refused by the server: still in the list', async () => {
  await finish('jo:1', { assignmentId: 'a1', error: REFUSED });
  expect((await table())[0]).toMatchObject({ sync_status: 'dead_letter' });
  expect(await listUnsentCompletions('jo')).toMatchObject([{ key: 'jo:1', assignmentId: 'a1', refused: true }]);
});

it('the workout is stored and its finish is not: in the list, with the id it has; gone once both are', async () => {
  await finish('jo:1', { assignmentId: 'a1' });
  mockDone = async () => { throw NO_ANSWER; };
  await pushQueuedWorkouts();
  expect(await listUnsentCompletions('jo')).toMatchObject([{ key: 'jo:1', assignmentId: 'a1', serverId: 'server-1' }]);
  mockDone = async () => ({ data: {} });
  await pushQueuedWorkouts();
  expect(await listUnsentCompletions('jo')).toEqual([]);
});

it("only this person's, and a row nobody can read is left out", async () => {
  await finish('sam:1', { assignmentId: 'a1', userId: 'sam' });
  await finish('jo:1', { assignmentId: 'a2' });
  await (await getDatabase()).runAsync("UPDATE workout_logs SET payload = '{' WHERE client_key = 'jo:1'", []);
  expect(await listUnsentCompletions('jo')).toEqual([]);
  expect(await listUnsentCompletions('sam')).toHaveLength(1);
  expect(await listUnsentCompletions('')).toEqual([]);
});
