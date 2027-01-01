/** LS, mobile#1422: what becomes of a correction, or of a deletion, when an answer is lost, slow, or the app is closed. Red at c2b91a8a. */
jest.mock('expo-sqlite', () => require('../../__fixtures__/phoneDatabase'));
let mockUser: { id: string } | null = { id: 'jo' };
jest.mock('../../../lib/userCache', () => ({ readUserCacheSync: () => mockUser, readUserCache: async () => mockUser }));
jest.mock('../../../services/sentry', () => ({ captureErrorWithoutPii: jest.fn(), addBreadcrumb: jest.fn(), setSentryUser: jest.fn() }));
const mockPost = jest.fn(); const mockPut = jest.fn(); const mockDelete = jest.fn();
jest.mock('../../../services/api', () => ({ workoutApi: { create: (...a: unknown[]) => mockPost(...a), update: (...a: unknown[]) => mockPut(...a), deleteWorkout: (...a: unknown[]) => mockDelete(...a), getAll: async () => ({ data: [] }) } }));
import { ownPayload, type OwnWorkout } from '../../../utils/own/ownWorkout';

const own = (n: number, more: Partial<OwnWorkout> = {}): OwnWorkout => ({ key: 'jo-user:1', id: null, live: false, day: '2027-01-01', from: null, min: 31, words: '', rounds: [{ x: 'Push Up', n, lb: null }], ...more });
const body = (n: number, more = {}) => ownPayload(own(n, more), 'imperial');
const lost = () => Object.assign(new Error('no answer'), { code: 'ERR_NETWORK' });
// a server that keeps the first body for a key, as the live one
let db: Map<string, { id: string; body: any }>; let dropAnswer = 0; let offline = false; let gate: Promise<void> | null = null;
beforeEach(async () => {
  db = new Map(); dropAnswer = 0; offline = false; gate = null; mockUser = { id: 'jo' };
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  mockPost.mockReset().mockImplementation(async (b: any, c: any) => {
    if (offline) throw lost();
    if (gate) await gate;
    const k = c?.headers?.['Idempotency-Key'] ?? String(Math.random());
    if (!db.has(k)) db.set(k, { id: `w${db.size + 1}`, body: b });
    if (dropAnswer > 0) { dropAnswer -= 1; throw lost(); }
    return { data: { id: db.get(k)!.id } };
  });
  mockPut.mockReset().mockImplementation(async (id: string, b: any) => {
    if (offline) throw lost();
    const row = [...db.values()].find((r) => r.id === id);
    if (!row) throw Object.assign(new Error('404'), { response: { status: 404, data: { message: 'Workout not found' } } });
    row.body = b; return { data: {} };
  });
  mockDelete.mockReset().mockImplementation(async (id: string) => {
    if (offline) throw lost();
    for (const [k, r] of db) if (r.id === id) { db.delete(k); return { data: {} }; }
    throw Object.assign(new Error('404'), { response: { status: 404 } });
  });
  await require('../../database').__resetDatabaseForTests();
});
const reps = () => [...db.values()].map((r) => r.body.exercises[0].reps_per_set);
const Q = () => require('../..') as typeof import('../..');
const q = (n: number, k = 'jo-user:1', more = {}) => Q().queueWorkout({ clientKey: k, userId: 'jo', payload: body(n), ...more });

it('1 lost answer, correction, same run of the app: server ends with the correction', async () => {
  dropAnswer = 1; await q(12); expect(await Q().sendQueuedWorkout('jo-user:1')).toBe('kept');
  await q(10); expect(await Q().sendQueuedWorkout('jo-user:1')).toBe('sent');
  expect(reps()).toEqual([[10]]);
});
it('2 lost answer, correction without signal, app closed and opened: the correction arrives', async () => {
  dropAnswer = 1; await q(12); await Q().sendQueuedWorkout('jo-user:1');
  offline = true; await q(10); expect(await Q().sendQueuedWorkout('jo-user:1')).toBe('kept');
  offline = false;
  const again = await restart(); await again.pushQueuedWorkouts();
  expect(reps()).toEqual([[10]]);
});
it('3 deleted while the queue is being sent: does not come back', async () => {
  offline = true; await q(12, 'jo-user:1'); await Q().sendQueuedWorkout('jo-user:1'); await q(8, 'jo-user:2'); await Q().sendQueuedWorkout('jo-user:2'); offline = false;
  let open: () => void = () => undefined; gate = new Promise((r) => { open = r; });
  const syncing = Q().pushQueuedWorkouts();
  await new Promise((r) => setTimeout(r, 20));
  await Q().deleteQueuedWorkout('jo-user:2', null);
  open(); await syncing;
  expect(reps()).toEqual([[12]]);
});
it('4 a waiting correction is corrected again while the queue is sent: the newest stays', async () => {
  offline = true; await q(5, 'jo-user:0'); await Q().sendQueuedWorkout('jo-user:0'); offline = false;
  await q(12, 'jo-user:2'); await Q().sendQueuedWorkout('jo-user:2');
  offline = true; await q(11, 'jo-user:2'); await Q().sendQueuedWorkout('jo-user:2'); offline = false;
  let open: () => void = () => undefined; gate = new Promise((r) => { open = r; });
  const syncing = Q().pushQueuedWorkouts();
  await new Promise((r) => setTimeout(r, 20));
  await q(10, 'jo-user:2'); expect(await Q().sendQueuedWorkout('jo-user:2')).toBe('sent');
  open(); await syncing;
  expect(db.get('jo-user:2')!.body.exercises[0].reps_per_set).toEqual([10]);
});
it('5 deleted after a lost answer: the server has it no more', async () => {
  dropAnswer = 1; await q(12); await Q().sendQueuedWorkout('jo-user:1');
  await Q().deleteQueuedWorkout('jo-user:1', null).catch(() => undefined);
  const left = await require('../../unsentWorkouts').listUnsentWorkouts('jo');
  expect({ server: db.size, phoneStillHasIt: left.length > 0 }).not.toEqual({ server: 1, phoneStillHasIt: false });
});
it('11 corrected while the first send has no answer yet, app closed: the correction is on the phone', async () => {
  await q(12); gate = new Promise(() => undefined);
  void Q().sendQueuedWorkout('jo-user:1'); await new Promise((r) => setTimeout(r, 20));
  void q(10); await new Promise((r) => setTimeout(r, 200));
  const [row] = await require('../../unsentWorkouts').listUnsentWorkouts('jo');
  expect(row.body.exercises[0].reps_per_set).toEqual([10]);
});
async function restart(): Promise<typeof import('../..')> {
  // The database stays, the memory of the app goes.
  const { getDatabase } = require('../../database'); const kept = await getDatabase();
  const rows = await kept.getAllAsync('SELECT * FROM workout_logs');
  jest.resetModules();
  const fresh = require('../../database'); const to = await fresh.getDatabase();
  const there = await to.getAllAsync('SELECT * FROM workout_logs');
  if (!there.length) for (const row of rows) await to.runAsync(`INSERT INTO workout_logs (${Object.keys(row).join(',')}) VALUES (${Object.keys(row).map(() => '?').join(',')})`, Object.values(row));
  return require('../..');
}
