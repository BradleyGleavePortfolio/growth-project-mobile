/**
 * UPDATE-OVER-12: version 13 is put over version 12 on a phone that still holds workouts to send. Version 12 knew only in its
 * memory that a workout was changed after a send without an answer, and an update closes the app: the server keeps the first
 * body for a key, so the newer one has to follow as an update. The table is the one version 12 (3d1a36f2) leaves behind.
 */
const mockDb = (jest.requireActual('../offline/__fixtures__/phoneDatabase') as typeof import('../offline/__fixtures__/phoneDatabase')).keptPhone();
jest.mock('expo-sqlite', () => ({ openDatabaseAsync: () => mockDb.openDatabaseAsync() }));
type Body = { exercises: { reps_per_set: number[] }[] };
const mockStored = new Map<string, Body>(); // by key, as the server does: a key's first body stays
const mockPost = jest.fn(async (body: Body, config: { headers: { 'Idempotency-Key': string } }) => {
  const key = config.headers['Idempotency-Key'];
  if (!mockStored.has(key)) mockStored.set(key, body);
  return { data: { id: key } };
});
const mockPut = jest.fn(async (id: string, body: Body) => { mockStored.set(id, body); return { data: { id } }; });
jest.mock('../services/api', () => ({ workoutApi: { create: (...a: Parameters<typeof mockPost>) => mockPost(...a), update: (...a: Parameters<typeof mockPut>) => mockPut(...a) } }));
jest.mock('../api/workoutBuilderApi', () => ({ workoutBuilderApi: {} }));
jest.mock('../services/queryClient', () => ({ queryClient: { invalidateQueries: jest.fn(async () => undefined) } }));
jest.mock('../services/sentry', () => ({ captureError: jest.fn(), captureErrorWithoutPii: jest.fn() }));
jest.mock('../lib/userCache', () => ({ readUserCacheSync: () => ({ id: 'client-1' }), readUserCache: async () => ({ id: 'client-1' }) }));

import { pushQueuedWorkouts } from '../offline/sync/sync-engine';

const bench = (...reps: number[]): Body => ({ exercises: [{ reps_per_set: reps }] });

it('a set added on 12 after a send without an answer reaches the server from 13, and each workout is there once', async () => {
  const phone = await mockDb.openDatabaseAsync();
  await phone.execAsync(`CREATE TABLE workout_logs (id TEXT PRIMARY KEY NOT NULL, exercise_id TEXT NOT NULL, sets_data TEXT NOT NULL,
    sync_status TEXT NOT NULL CHECK(sync_status IN ('pending','synced','conflict','dead_letter')), logged_at INTEGER NOT NULL, server_id TEXT,
    session_name TEXT, duration_minutes INTEGER, user_id TEXT, payload TEXT, client_key TEXT, assignment_json TEXT, refusal TEXT)`);
  const row = (id: string, body: Body, more = {}) => ({ id, exercise_id: 'session', sets_data: '[]', sync_status: 'pending', logged_at: 1, user_id: 'client-1', client_key: id, payload: JSON.stringify(body), ...more });
  mockDb.put(row('client-1:1', bench(8, 6)), row('client-1:2', bench(5)), row('client-1:3', bench(4), { sync_status: 'synced', server_id: 'client-1:3' }));
  mockStored.set('client-1:1', bench(8)); // it arrived, its answer did not

  await pushQueuedWorkouts();
  await pushQueuedWorkouts();

  expect(Object.fromEntries(mockStored)).toEqual({ 'client-1:1': bench(8, 6), 'client-1:2': bench(5) });
  expect(mockPost).toHaveBeenCalledTimes(2); // nothing goes out again, and what 12 had sent is left alone
  expect(mockDb.rows.map((r) => r.sync_status)).toEqual(['synced', 'synced', 'synced']);
});
