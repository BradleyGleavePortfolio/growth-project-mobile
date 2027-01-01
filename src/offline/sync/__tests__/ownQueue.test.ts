/**
 * OWN-WORKOUT-M: an own workout goes through the queue of every finished workout. The real queue on a real database; the server is
 * the stand-in, once as it is today (it refuses fields it does not know), once with b#1541.
 */
jest.mock('expo-sqlite', () => require('../../__fixtures__/phoneDatabase'));
jest.mock('../../../lib/userCache', () => ({ readUserCacheSync: () => ({ id: 'jo' }), readUserCache: async () => ({ id: 'jo' }) }));
jest.mock('../../../services/sentry', () => ({ captureErrorWithoutPii: jest.fn(), addBreadcrumb: jest.fn(), setSentryUser: jest.fn() }));
const mockPost = jest.fn();
const mockPut = jest.fn();
const mockDelete = jest.fn();
jest.mock('../../../services/api', () => ({
  workoutApi: { create: (...a: unknown[]) => mockPost(...a), update: (...a: unknown[]) => mockPut(...a), delete: (...a: unknown[]) => mockDelete(...a), getAll: async () => ({ data: [] }) },
}));

import { ownPayload, type OwnWorkout } from '../../../utils/own/ownWorkout';
import { __resetDatabaseForTests } from '../../database';
import { deleteQueuedWorkout, queueWorkout, sendQueuedWorkout } from '../..';
import { listUnsentWorkouts } from '../../unsentWorkouts';

const own = (more: Partial<OwnWorkout> = {}): OwnWorkout => ({
  key: 'jo:1', id: null, live: false, day: '2027-01-01', from: new Date(2027, 0, 1, 18, 30).getTime(), min: 31, words: '',
  rounds: [{ x: 'Plank', n: 45, lb: null }, { x: 'Outdoor Run', n: null, lb: null, run: { seconds: 1680, meters: 4988.97 } }], ...more,
});
const body = (more: Partial<OwnWorkout> = {}) => ownPayload(own(more), 'imperial');
const NO_ANSWER = Object.assign(new Error('no answer'), { code: 'ERR_NETWORK' });
const NEW = /started_at|duration_seconds|distance_meters|seconds_per_set/;
const unknownFields = Object.assign(new Error('400'), { response: { status: 400, data: { message: [
  'property started_at should not exist', 'exercises.0.property seconds_per_set should not exist', 'exercises.1.property duration_seconds should not exist', 'exercises.1.property distance_meters should not exist',
] } } });
const today = async (sent: unknown) => { if (NEW.test(JSON.stringify(sent))) throw unknownFields; return { data: { id: 'w1' } }; };
const keep = (payload = body(), more = {}) => queueWorkout({ clientKey: 'jo:1', userId: 'jo', payload, sessionName: 'Plank and Outdoor Run', ...more });
// What the engine tells a developer of a refusal is no news here.
beforeAll(() => { jest.spyOn(console, 'warn').mockImplementation(() => undefined); });
afterAll(() => { jest.restoreAllMocks(); });
beforeEach(async () => { for (const one of [mockPost, mockPut, mockDelete]) one.mockReset(); await __resetDatabaseForTests(); });

it("today's server: sent once more without the fields it does not know, under the same key, with the same in words", async () => {
  mockPost.mockImplementation(today);
  await keep();
  expect(await sendQueuedWorkout('jo:1')).toBe('sent');
  const [first, second] = mockPost.mock.calls;
  expect(mockPost).toHaveBeenCalledTimes(2);
  expect(second[1]).toEqual(first[1]);
  expect(second[0]).toMatchObject({ workout_type: 'own workout', exercises: [{ notes: '45 seconds' }, { notes: '3.1 miles, 28 min' }] });
  expect(JSON.stringify(second[0])).not.toMatch(NEW);
  expect(await listUnsentWorkouts('jo')).toEqual([]);
});
it('the new server: once, with its fields; another 400 is a refusal, sent once and kept', async () => {
  mockPost.mockResolvedValueOnce({ data: { id: 'w1' } });
  await keep();
  expect(await sendQueuedWorkout('jo:1')).toBe('sent');
  expect(mockPost.mock.calls.map(([sent]) => sent)).toEqual([body()]);
  mockPost.mockReset();
  mockPost.mockRejectedValue(Object.assign(new Error('400'), { response: { status: 400, data: { message: ['date must be a date'] } } }));
  await keep(body(), { clientKey: 'jo:2' });
  expect(await sendQueuedWorkout('jo:2')).toBe('dead_letter');
  expect(mockPost).toHaveBeenCalledTimes(1);
  expect(await listUnsentWorkouts('jo')).toMatchObject([{ key: 'jo:2', refused: true }]);
});
it('no signal: kept on the phone, and listed for its own client only', async () => {
  mockPost.mockRejectedValue(NO_ANSWER);
  await keep();
  expect(await sendQueuedWorkout('jo:1')).toBe('kept');
  expect(await listUnsentWorkouts('jo')).toEqual([{ key: 'jo:1', serverId: null, refused: false, body: JSON.parse(JSON.stringify(body())) }]);
  expect(await listUnsentWorkouts('sam')).toEqual([]);
});
it('a correction, another day too, goes out as an update: of one sent from here, and of one only the server has', async () => {
  mockPost.mockResolvedValue({ data: { id: 'w1' } });
  mockPut.mockResolvedValue({ data: {} });
  await keep();
  await sendQueuedWorkout('jo:1');
  await keep(body({ day: '2026-12-31' }));
  await sendQueuedWorkout('jo:1');
  await keep(body({ min: 40 }), { clientKey: 'jo:2', serverId: 'w9' });
  await sendQueuedWorkout('jo:2');
  expect(mockPost).toHaveBeenCalledTimes(1);
  expect(mockPut.mock.calls.map(([to, sent]) => [to, sent.date, sent.duration_minutes])).toEqual([['w1', '2026-12-31', 31], ['w9', '2027-01-01', 40]]);
});
it('one that is deleted never comes back from the queue', async () => {
  mockPost.mockRejectedValue(NO_ANSWER);
  await keep();
  await sendQueuedWorkout('jo:1');
  await deleteQueuedWorkout('jo:1', null);
  expect(await listUnsentWorkouts('jo')).toEqual([]);
  expect(mockDelete).not.toHaveBeenCalled();
});
