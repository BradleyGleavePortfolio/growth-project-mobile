/**
 * WALK-MENDS-M, 3: "1 workout is saved on this phone and will be sent once the phone is back online" stands only when it is
 * true. The real card, queue and save hook; the phone's table, the transport and the focus of the tab are stand-ins.
 *
 * Which read came first in the walk: Finish takes the client back to Train the moment the server answered, and the tab
 * counts at once, before the phone has written "sent" beside the workout. The count said 1.
 */
import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

type Row = { id: string; user_id: string; payload: string; client_key: string; assignment_json: string | null; sync_status: string; server_id: string | null };
const mockRows: Row[] = [];
/** Set: the phone's table answers a write only when it is let go. */
let mockSlowWrite: Promise<void> | null = null;
const mockDb = {
  runAsync: async (raw: string, args: unknown[]) => {
    const sql = raw.replace(/\s+/g, ' ').trim();
    if (sql.startsWith('INSERT INTO workout_logs')) {
      mockRows.push({ id: String(args[0]), user_id: String(args[4]), payload: String(args[5]), client_key: String(args[6]), assignment_json: args[7] as string | null, sync_status: 'pending', server_id: null });
      return { changes: 1 };
    }
    if (mockSlowWrite) await mockSlowWrite;
    const byKey = /WHERE client_key = \?/.test(sql);
    const row = mockRows.find((r) => (byKey ? r.client_key : r.id) === args[args.length - 1]);
    const status = /SET sync_status = '(\w+)'/.exec(sql)?.[1];
    if (row && status) row.sync_status = status;
    if (row && /SET payload = \?/.test(sql)) row.payload = String(args[0]);
    if (row && /server_id = \?/.test(sql)) row.server_id = String(args[0]);
    return { changes: row ? 1 : 0 };
  },
  getAllAsync: async (raw: string, args: unknown[]) => (/PRAGMA/.test(raw) ? [] : mockRows.filter((r) => r.user_id === args[0] && r.sync_status === (/assignment_json IS NOT NULL/.test(raw) ? 'nothing' : 'pending')).map((r) => ({ ...r }))),
  getFirstAsync: async (raw: string, args: unknown[]) => {
    if (!/COUNT/.test(raw)) return mockRows.find((r) => r.client_key === args[0]) ?? null;
    const [user, ...left] = args;
    if (left.length > 0 && !/NOT IN/.test(raw)) throw new Error(`the count was asked something else: ${raw}`);
    return { n: mockRows.filter((r) => r.user_id === user && !left.includes(r.client_key) && (r.sync_status === 'pending' || (/dead_letter/.test(raw) && r.sync_status === 'dead_letter'))).length };
  },
};
jest.mock('../screens/client/active-workout/line/lineSwitch', () => ({ LINE_PAGES: false })); // the page before "Line by line" (LINE-TESTS-MOVE-M)
jest.mock('../offline/database', () => ({ getDatabase: async () => mockDb, getDatabaseIfInitialised: async () => mockDb }));
jest.mock('../offline', () => ({ ...jest.requireActual('../offline/sync/sync-engine') }));
const mockUser = { id: 'client-1', role: 'student' };
jest.mock('../lib/userCache', () => ({ readUserCacheSync: () => mockUser, readUserCache: async () => mockUser }));
jest.mock('../services/sentry', () => ({ captureError: jest.fn(), captureErrorWithoutPii: jest.fn() }));
jest.mock('../services/queryClient', () => ({ queryClient: { invalidateQueries: jest.fn(async () => undefined) } }));
jest.mock('../storage/activeWorkoutSession', () => ({ loadActiveWorkoutSession: async () => null, saveActiveWorkoutSession: async () => undefined, clearActiveWorkoutSession: async () => undefined }));
const mockParams = { routineName: 'Push', exercises: JSON.stringify([{ exerciseId: 'bench', exerciseName: 'Bench press', sets: 1, reps: 8, weightLbs: 135, restSec: 0 }]) };
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), dispatch: jest.fn(), addListener: () => () => undefined }),
  useRoute: () => ({ params: mockParams }),
  useFocusEffect: (run: () => void) => jest.requireActual('react').useEffect(() => run(), [run]),
}));
// What the logger needs besides, for the two cases that leave it.
jest.mock('../config/featureFlags', () => ({ featureFlags: {} }));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../hooks/useBodyWeightExercises', () => ({ useBodyWeightExercises: () => ({}) }));
jest.mock('../db/workoutDb', () => ({ getAllExercises: async () => [] }));
jest.mock('../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../components/roman/RomanVoiceLogReadback', () => () => null);
jest.mock('../components/share/ShareSheet', () => ({ __esModule: true, default: () => null, ShareLink: () => null }));
jest.mock('../components/tutorial/TutorialTarget', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => children }));
/** The server: it keeps one workout for one key, however often it is sent. */
const mockServer = new Map<string, string>();
let mockAnswer: 'ok' | 'offline' = 'ok';
const mockPost = jest.fn(async (_body: unknown, config?: { headers?: Record<string, string> }) => {
  if (mockAnswer === 'offline') throw Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' });
  const key = String(config?.headers?.['Idempotency-Key']);
  if (!mockServer.has(key)) mockServer.set(key, `srv-${mockServer.size + 1}`);
  return { data: { id: mockServer.get(key) } };
});
const mockPut = jest.fn(async (id: string) => {
  if (mockAnswer === 'offline') throw Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' });
  return { data: { id } };
});
jest.mock('../services/api', () => ({ __esModule: true, default: { get: async () => ({ data: [] }) }, workoutApi: { create: (body: unknown, config: never) => mockPost(body, config), update: (id: string) => mockPut(id), getAll: async () => ({ data: [] }) } }));

import WorkoutSyncCards from '../components/workout/WorkoutSyncCards';
import ActiveWorkoutScreen from '../screens/client/ActiveWorkoutScreen';
import { countQueuedWorkouts, pushQueuedWorkouts, queueWorkout, releaseQueuedWorkout, settleQueuedWorkout } from '../offline/sync/sync-engine';

const KEYS = ['client-1:1766600000000', 'client-1:1766700000000'];
const finish = (key = KEYS[0], notes = '') => queueWorkout({ clientKey: key, payload: { workout_name: 'Push', notes }, userId: mockUser.id });
const ONE = '1 workout is saved on this phone and will be sent once the phone is back online.';
const noSignal = Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' });
const settled = () => act(async () => { await new Promise((go) => { setTimeout(go, 5); }); });
async function train() {
  const view = await render(<WorkoutSyncCards userId={mockUser.id} />);
  await settled();
  return view;
}
const line = (view: Awaited<ReturnType<typeof train>>) => (view.queryByTestId('workout-queued-notice') ? String(view.getByText(/saved on this phone/).props.children) : null);

beforeEach(() => { mockRows.length = 0; mockServer.clear(); mockAnswer = 'ok'; mockSlowWrite = null; mockPost.mockClear(); });
// The engine keeps its holds for as long as the app runs: each case ends with none.
afterEach(async () => { for (const { client_key } of mockRows) await releaseQueuedWorkout(client_key, noSignal); });

it('a workout on its way for the first time says nothing on Train, and nothing when it has arrived', async () => {
  await finish();
  // The server has answered; the phone has not written it down yet when Train counts.
  let written = () => undefined as void;
  mockSlowWrite = new Promise((go) => { written = go; });
  const settle = settleQueuedWorkout(KEYS[0], 'srv-1');
  const view = await train();
  expect(line(view)).toBeNull();
  await act(async () => { written(); await settle; });
  await settled();
  expect(line(view)).toBeNull();
  expect(mockRows[0]).toMatchObject({ sync_status: 'synced', server_id: 'srv-1' });
});

it('no signal: the line comes when the send failed, and goes by itself when the workout has arrived', async () => {
  mockAnswer = 'offline';
  await finish();
  const view = await train();
  expect(line(view)).toBeNull();
  await act(async () => { await releaseQueuedWorkout(KEYS[0], noSignal); });
  await settled();
  expect(line(view)).toBe(ONE);
  mockAnswer = 'ok';
  await act(async () => { await pushQueuedWorkouts(); });
  await settled();
  expect(line(view)).toBeNull();
  expect(mockServer.size).toBe(1);
});

it('one waits for signal and one is on its way: the line counts the one that waits; signing out still warns of both', async () => {
  mockAnswer = 'offline';
  await finish(KEYS[0]);
  await releaseQueuedWorkout(KEYS[0], noSignal);
  await finish(KEYS[1]);
  const view = await train();
  expect(line(view)).toBe(ONE);
  expect(await countQueuedWorkouts(mockUser.id, { includeParked: true })).toBe(2);
  await act(async () => { await releaseQueuedWorkout(KEYS[1], noSignal); });
  await settled();
  expect(line(view)).toBe('2 workouts are saved on this phone and will be sent once the phone is back online.');
});

it('the app was closed during the send: it is sent when the app opens, and the line stands until it has arrived, not a moment less', async () => {
  // A new start holds nothing: the workout stands in the phone's table as Finish left it.
  mockRows.push({ id: 'row', user_id: mockUser.id, payload: '{"workout_name":"Push"}', client_key: KEYS[0], assignment_json: null, sync_status: 'pending', server_id: null });
  mockAnswer = 'offline';
  const view = await train();
  expect(line(view)).toBe(ONE);
  mockAnswer = 'ok';
  let arrive = () => undefined as void;
  const road = new Promise<void>((go) => { arrive = go; });
  const server = mockPost.getMockImplementation()!;
  mockPost.mockImplementationOnce(async (body, config) => { await road; return server(body, config); });
  const sent = pushQueuedWorkouts();
  await act(async () => { await finish(KEYS[1]); await releaseQueuedWorkout(KEYS[1], noSignal); }); // something else asks for a new count meanwhile
  await settled();
  expect(line(view)).toBe('2 workouts are saved on this phone and will be sent once the phone is back online.');
  await act(async () => { arrive(); await sent; await pushQueuedWorkouts(); });
  await settled();
  expect(line(view)).toBeNull();
  expect([...mockServer.keys()].sort()).toEqual(KEYS);
});

it('changed after a send without an answer: the workout is there, its change is not, and the line says so by itself', async () => {
  await finish();
  await releaseQueuedWorkout(KEYS[0], noSignal);
  const view = await train(); // sent as it was; the answer comes to the queue
  mockRows[0].sync_status = 'pending'; mockRows[0].server_id = null; // the answer was lost on the way
  await finish(KEYS[0], 'Left shoulder felt better');
  mockAnswer = 'offline';
  await act(async () => { await settleQueuedWorkout(KEYS[0], 'srv-1'); });
  await settled();
  expect(line(view)).toBe(ONE);
  mockAnswer = 'ok';
  await act(async () => { await pushQueuedWorkouts(); });
  await settled();
  expect(line(view)).toBeNull();
  expect(mockPut).toHaveBeenLastCalledWith('srv-1');
  expect(mockServer.size).toBe(1);
});

describe('the logger is left with Back while its workout is being saved: the page is gone when the answer comes', () => {
  async function leaveWhileSaving(answer: 'ok' | 'offline') {
    const asked = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    let arrive = () => undefined as void;
    const road = new Promise<void>((go) => { arrive = go; });
    const server = mockPost.getMockImplementation()!;
    mockPost.mockImplementationOnce(async (body, config) => { await road; mockAnswer = answer; return server(body, config); });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } });
    const logger = await render(<QueryClientProvider client={client}><ActiveWorkoutScreen /></QueryClientProvider>);
    await waitFor(() => expect(logger.getByTestId('set-done-0-0')).toBeTruthy());
    await act(async () => { fireEvent.press(logger.getByTestId('set-done-0-0')); });
    await act(async () => { fireEvent.press(logger.getByLabelText('Finish workout')); });
    const buttons = asked.mock.calls.find(([title]) => title === 'Finish workout?')![2]!;
    await act(async () => { await buttons.find((b) => b.text === 'Finish')!.onPress!(); });
    await waitFor(() => expect(mockPost).toHaveBeenCalledTimes(1));
    await logger.unmount();
    const view = await train();
    const onTheWay = line(view);
    await act(async () => { arrive(); await road; });
    await settled();
    asked.mockRestore();
    return { view, onTheWay };
  }

  it('it arrived: nothing stands on Train, before or after, and it is not sent again', async () => {
    const { view, onTheWay } = await leaveWhileSaving('ok');
    expect({ onTheWay, arrived: line(view) }).toEqual({ onTheWay: null, arrived: null });
    expect(mockRows).toMatchObject([{ sync_status: 'synced', server_id: 'srv-1' }]);
    await act(async () => { await pushQueuedWorkouts(); });
    expect(mockPost).toHaveBeenCalledTimes(1);
  });

  it('it did not arrive: the line comes, the next send takes the workout, and then the line goes', async () => {
    const { view, onTheWay } = await leaveWhileSaving('offline');
    expect({ onTheWay, failed: line(view) }).toEqual({ onTheWay: null, failed: ONE });
    mockAnswer = 'ok';
    await act(async () => { await pushQueuedWorkouts(); });
    await settled();
    expect(line(view)).toBeNull();
    expect(mockServer.size).toBe(1);
  });
});
