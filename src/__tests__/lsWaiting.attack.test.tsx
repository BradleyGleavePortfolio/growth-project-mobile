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

  async function leaveWhileSaving(answer: 'ok' | 'offline' | 'lost' | 'refused') {
    const asked = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    let arrive = () => undefined as void;
    const road = new Promise<void>((go) => { arrive = go; });
    const server = mockPost.getMockImplementation()!;
    mockPost.mockImplementationOnce(async (body, config) => { await road; if (answer === 'refused') throw Object.assign(new Error('no'), { response: { status: 422, data: { code: 'WORKOUT_REFUSED', message: 'Not accepted' } } });
      if (answer === 'lost') { await server(body, config); throw noSignal; }
      mockAnswer = answer; return server(body, config); });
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


it('the answer is lost after the page was left: the line stands, the same key goes again, the server keeps one', async () => {
  const { view, onTheWay } = await leaveWhileSaving('lost');
  expect({ onTheWay, after: line(view), server: mockServer.size }).toEqual({ onTheWay: null, after: ONE, server: 1 });
  await act(async () => { await pushQueuedWorkouts(); });
  await settled();
  expect({ after: line(view), server: mockServer.size, row: mockRows[0].sync_status }).toEqual({ after: null, server: 1, row: 'synced' });
});
it('refused after the page was left', async () => {
  const { view } = await leaveWhileSaving('refused');
  console.log(`LSREF line ${line(view)} row ${JSON.stringify(mockRows.map((r) => [r.sync_status, r.server_id]))} tree ${JSON.stringify(view.toJSON()).slice(0, 900)}`);
  expect(line(view)).toBeNull();
  expect(mockRows).toHaveLength(1);
});
it('two at the same time: one arrives and one does not; the one that arrived is not sent again', async () => {
  await finish(KEYS[0]); await finish(KEYS[1]);
  const view = await train();
  expect(line(view)).toBeNull();
  await act(async () => { await pushQueuedWorkouts(); }); // the background passes over both while Finish holds them
  expect(mockPost).not.toHaveBeenCalled();
  mockServer.set(KEYS[0], 'srv-1');
  await act(async () => { await Promise.all([settleQueuedWorkout(KEYS[0], 'srv-1'), releaseQueuedWorkout(KEYS[1], noSignal)]); });
  await settled();
  const waited = line(view);
  await act(async () => { await pushQueuedWorkouts(); });
  await settled();
  expect({ waited, after: line(view), keys: mockPost.mock.calls.map(([, c]) => c?.headers?.['Idempotency-Key']), server: mockServer.size }).toEqual({ waited: ONE, after: null, keys: [KEYS[1]], server: 2 });
});
it('another person signs in on the phone: each sees only what waits for them, a hold of one hides nothing of the other', async () => {
  await finish(KEYS[0]); // the first person's is on its way
  mockUser.id = 'client-2';
  try {
    const key = 'client-2:1766800000000';
    await finish(key);
    const second = await train();
    expect(line(second)).toBeNull();
    await act(async () => { await releaseQueuedWorkout(key, noSignal); });
    await settled();
    expect(line(second)).toBe(ONE);
    await second.unmount();
  } finally { mockUser.id = 'client-1'; }
  const first = await train();
  expect(line(first)).toBeNull();
  await act(async () => { await releaseQueuedWorkout(KEYS[0], noSignal); });
  await settled();
  expect(line(first)).toBe(ONE);
});
