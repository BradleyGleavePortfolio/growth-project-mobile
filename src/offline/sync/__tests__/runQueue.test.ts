/**
 * RUN-LOG-M: a run goes through the queue of every finished workout. The real queue on a real database and the real request
 * code; the server is the stand-in, once as it is today (it refuses fields it does not know), once with #1541.
 */
jest.mock('expo-sqlite', () => require('../../__fixtures__/phoneDatabase'));
jest.mock('../../../lib/userCache', () => ({ readUserCacheSync: () => ({ id: 'jo' }), readUserCache: async () => ({ id: 'jo' }) }));
jest.mock('../../../services/sentry', () => ({ captureErrorWithoutPii: jest.fn(), addBreadcrumb: jest.fn(), setSentryUser: jest.fn() }));
const mockPost = jest.fn();
const mockPut = jest.fn();
jest.mock('../../../services/api', () => ({
  workoutApi: { create: (...a: unknown[]) => mockPost(...a), update: (...a: unknown[]) => mockPut(...a), getAll: async () => ({ data: [] }) },
}));

import { RUN_KINDS, runPayload } from '../../../utils/run/runLog';
import { __resetDatabaseForTests } from '../../database';
import { queueWorkout, sendQueuedWorkout } from '../..';
import { listUnsentWorkouts } from '../../unsentWorkouts';

const began = new Date(2027, 0, 1, 18, 30).getTime();
const body = (meters = 4988.97) => runPayload({ kind: RUN_KINDS[0], day: '2027-01-01', began, seconds: 1680, meters, felt: 6, words: '' }, 'imperial');
const NO_ANSWER = Object.assign(new Error('no answer'), { code: 'ERR_NETWORK' });
const unknownFields = Object.assign(new Error('400'), { response: { status: 400, data: { message: [
  'property started_at should not exist', 'exercises.0.property duration_seconds should not exist', 'exercises.0.property distance_meters should not exist',
] } } });
// What the engine tells a developer of a refusal is no news here.
beforeAll(() => { jest.spyOn(console, 'warn').mockImplementation(() => undefined); });
afterAll(() => { jest.restoreAllMocks(); });
const hasNew = (sent: unknown) => /started_at|duration_seconds|distance_meters/.test(JSON.stringify(sent));
const today = async (sent: unknown) => { if (hasNew(sent)) throw unknownFields; return { data: { id: 'w1' } }; };
const keep = (payload = body(), more = {}) => queueWorkout({ clientKey: 'jo:1', userId: 'jo', payload, sessionName: 'Outdoor run', ...more });

beforeEach(async () => { mockPost.mockReset(); mockPut.mockReset(); await __resetDatabaseForTests(); });

it("today's server: sent once more without the fields it does not know, under the same key, and nothing is lost", async () => {
  mockPost.mockImplementation(today);
  await keep();
  expect(await sendQueuedWorkout('jo:1')).toBe('sent');
  expect(mockPost).toHaveBeenCalledTimes(2);
  const [first, second] = mockPost.mock.calls;
  expect(hasNew(first[0])).toBe(true);
  expect(second[1]).toEqual(first[1]);
  expect(second[0]).toEqual({
    date: '2027-01-01', workout_name: 'Outdoor run, 3.1 miles, 28 min', workout_type: 'cardio', duration_minutes: 28, notes: '',
    exercises: [{ exercise_name: 'Outdoor Run', muscle_group: 'cardio', sets_completed: 1, reps_per_set: [], weight_per_set: [], rpe: 6, notes: '3.1 miles, 28 min, began 6:30 pm' }],
  });
  expect(await listUnsentWorkouts('jo')).toEqual([]);
});
it('the new server: once, with its fields', async () => {
  mockPost.mockResolvedValue({ data: { id: 'w1' } });
  await keep();
  expect(await sendQueuedWorkout('jo:1')).toBe('sent');
  expect(mockPost.mock.calls.map(([sent]) => sent)).toEqual([body()]);
});
it('another 400 is a refusal: sent once, and kept', async () => {
  mockPost.mockRejectedValue(Object.assign(new Error('400'), { response: { status: 400, data: { message: ['date must be a date'] } } }));
  await keep();
  expect(await sendQueuedWorkout('jo:1')).toBe('dead_letter');
  expect(mockPost).toHaveBeenCalledTimes(1);
  expect(await listUnsentWorkouts('jo')).toMatchObject([{ key: 'jo:1', refused: true }]);
});
it('no signal: kept on the phone, and listed', async () => {
  mockPost.mockRejectedValue(NO_ANSWER);
  await keep();
  expect(await sendQueuedWorkout('jo:1')).toBe('kept');
  expect(await listUnsentWorkouts('jo')).toEqual([{ key: 'jo:1', serverId: null, refused: false, body: body() }]);
  expect(await listUnsentWorkouts('sam')).toEqual([]);
});
it('a run that is corrected goes out as an update: of one sent from here, and of one only the server has', async () => {
  mockPost.mockImplementation(today);
  mockPut.mockImplementation(async (_to: string, sent: unknown) => today(sent));
  await keep();
  await sendQueuedWorkout('jo:1');
  await keep(body(6437.38));
  expect(await sendQueuedWorkout('jo:1')).toBe('sent');
  await keep(body(1609.34), { clientKey: 'jo:2', serverId: 'w9' });
  expect(await sendQueuedWorkout('jo:2')).toBe('sent');
  expect(mockPost).toHaveBeenCalledTimes(2);
  expect(mockPut.mock.calls.map(([to, sent]) => [to, hasNew(sent), sent.workout_name])).toEqual([
    ['w1', true, 'Outdoor run, 4 miles, 28 min'], ['w1', false, 'Outdoor run, 4 miles, 28 min'],
    ['w9', true, 'Outdoor run, 1 mile, 28 min'], ['w9', false, 'Outdoor run, 1 mile, 28 min'],
  ]);
});
it('a run moved to another day is a change', async () => {
  mockPost.mockResolvedValue({ data: { id: 'w1' } });
  mockPut.mockResolvedValue({ data: {} });
  await keep();
  await sendQueuedWorkout('jo:1');
  await keep({ ...body(), date: '2026-12-31' });
  await sendQueuedWorkout('jo:1');
  expect(mockPut).toHaveBeenCalledTimes(1);
});
