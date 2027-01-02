/**
 * OWN-WORKOUT-M: what becomes of a correction, or of a deletion, when an answer is lost or slow, or the app is closed. The real
 * queue on a real database; the server is the stand-in: it keeps the first body for a key, as the live one.
 */
const mockDb = (jest.requireActual('../../__fixtures__/phoneDatabase') as typeof import('../../__fixtures__/phoneDatabase')).keptPhone();
jest.mock('expo-sqlite', () => ({ openDatabaseAsync: () => mockDb.openDatabaseAsync() }));
jest.mock('../../../lib/userCache', () => ({ readUserCacheSync: () => ({ id: 'jo' }), readUserCache: async () => ({ id: 'jo' }) }));
jest.mock('../../../services/sentry', () => ({ captureErrorWithoutPii: jest.fn(), addBreadcrumb: jest.fn(), setSentryUser: jest.fn() }));
const mockPost = jest.fn();
const mockPut = jest.fn();
jest.mock('../../../services/api', () => ({
  workoutApi: { create: (...a: unknown[]) => mockPost(...a), update: (...a: unknown[]) => mockPut(...a), getAll: async () => ({ data: [] }) },
}));

import { ownPayload } from '../../../utils/own/ownWorkout';

type Sent = { exercises: Array<{ reps_per_set: number[] }> };
const queue = () => require('../..') as typeof import('../..');
const body = (n: number, clientKey = 'jo-user:1') => ({
  clientKey, userId: 'jo', payload: ownPayload({ key: clientKey, id: null, live: false, day: '2027-01-01', from: null, min: 31, words: '', rounds: [{ x: 'Push Up', n, lb: null }] }, 'imperial'),
});
const keep = (n: number, clientKey?: string) => queue().keepWorkout(body(n, clientKey));
const send = (key = 'jo-user:1') => queue().sendQueuedWorkout(key);
const lost = () => Object.assign(new Error('no answer'), { code: 'ERR_NETWORK' });
const wait = (ms: number) => new Promise((done) => { setTimeout(done, ms); });

let held: Map<string, { id: string; body: Sent }>;
let [signal, loseAnswer] = [true, false];
let gate: Promise<void> | null = null;
/** The next request gets no answer until the gate opens. */
const shut = () => { let open = (): void => undefined; gate = new Promise((done) => { open = done; }); return () => open(); };
const reps = () => [...held.values()].map(({ body }) => body.exercises[0].reps_per_set);
const onPhone = async () => (await (require('../../unsentWorkouts') as typeof import('../../unsentWorkouts')).listUnsentWorkouts('jo'))
  .map(({ body }) => (body as Sent).exercises[0].reps_per_set);
beforeEach(async () => {
  [held, signal, loseAnswer, gate] = [new Map(), true, false, null];
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  mockPost.mockReset().mockImplementation(async (body: Sent, config: { headers: Record<string, string> }) => {
    if (!signal) throw lost();
    if (gate) await gate;
    const key = config.headers['Idempotency-Key'];
    if (!held.has(key)) held.set(key, { id: `w${held.size + 1}`, body });
    if (loseAnswer) { loseAnswer = false; throw lost(); }
    return { data: { id: held.get(key)?.id } };
  });
  mockPut.mockReset().mockImplementation(async (id: string, body: Sent) => {
    if (!signal) throw lost();
    const row = [...held.values()].find((one) => one.id === id);
    if (row) row.body = body;
    return { data: {} };
  });
  mockDb.clear();
});
afterEach(() => { jest.restoreAllMocks(); });

it('the first answer was lost, the correction had no signal, the app was closed: the correction arrives', async () => {
  loseAnswer = true;
  await keep(12);
  await send();
  signal = false;
  await keep(10);
  expect(await send()).toBe('kept');
  signal = true;
  jest.resetModules(); // the app is closed and opened: its memory goes, the phone's database stays
  await queue().pushQueuedWorkouts();
  expect(reps()).toEqual([[10]]);
  expect(await onPhone()).toEqual([]);
});
it('corrected twice while the first save waits for its answer: on the phone at once, and after the answer at the server', async () => {
  const open = shut();
  await keep(12);
  const first = send();
  await wait(20);
  for (const n of [11, 10]) { await keep(n); void send(); }
  expect(await onPhone()).toEqual([[10]]);
  open();
  expect(await first).toBe('sent');
  await wait(20);
  expect(reps()).toEqual([[10]]);
  expect(await onPhone()).toEqual([]);
  expect(mockPost).toHaveBeenCalledTimes(1);
});
it("Finish of a coach's workout, tapped again while its first send waits: on the phone before the answer, sent once after it", async () => {
  const open = shut();
  await keep(12);
  const first = send();
  await wait(20);
  const again = queue().queueWorkout(body(10));
  await wait(20);
  expect(await onPhone()).toEqual([[10]]);
  open();
  await first;
  expect(await again).toMatchObject({ alreadySynced: true, serverId: 'w1' });
  expect(reps()).toEqual([[10]]);
  expect([mockPost, mockPut].map(({ mock }) => mock.calls.length)).toEqual([1, 1]);
});
it('deleted, or corrected, while the queue sends an earlier one: it does not come back, and the newest stays', async () => {
  signal = false;
  for (const key of ['jo-user:1', 'jo-user:2', 'jo-user:3']) { await keep(12, key); await send(key); }
  signal = true;
  const open = shut();
  const syncing = queue().pushQueuedWorkouts();
  await wait(20);
  await queue().deleteQueuedWorkout('jo-user:2', null);
  gate = null;
  await keep(10, 'jo-user:3');
  expect(await send('jo-user:3')).toBe('sent');
  open();
  await syncing;
  expect([...held.keys()].sort()).toEqual(['jo-user:1', 'jo-user:3']);
  expect(held.get('jo-user:3')?.body.exercises[0].reps_per_set).toEqual([10]);
});
