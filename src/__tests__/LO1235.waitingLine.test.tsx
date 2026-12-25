/** LO round 1 on growth-project-mobile#1235: the waiting line, tried from the client's side. P = holds, Q = a question. Set-up as in walkMendsM.waitingLine. */
import React from 'react';
import { Alert, Text } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

type Row = { id: string; user_id: string; payload: string; client_key: string; assignment_json: string | null; sync_status: string; server_id: string | null; refusal?: string | null };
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
    if (row && /SET refusal = \?/.test(sql)) row.refusal = String(args[0]);
    return { changes: row ? 1 : 0 };
  },
  getAllAsync: async (raw: string, args: unknown[]) => (/PRAGMA/.test(raw) ? [] : /refusal IS NOT NULL/.test(raw) ? mockRows.filter((r) => r.user_id === args[0] && r.sync_status === 'dead_letter' && r.refusal).map((r) => ({ ...r })) : mockRows.filter((r) => r.user_id === args[0] && r.sync_status === (/assignment_json IS NOT NULL/.test(raw) ? 'nothing' : 'pending')).map((r) => ({ ...r }))),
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
let mockAnswer: 'ok' | 'offline' | 'refused' | 'uncoded' = 'ok';
const mockPost = jest.fn(async (_body: unknown, config?: { headers?: Record<string, string> }) => {
  if (mockAnswer === 'offline') throw Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' });
  if (mockAnswer === 'refused') throw Object.assign(new Error('400'), { response: { status: 400, data: { code: 'WORKOUT_INVALID', message: 'x', next_step: 'Send it again.' } } });
  if (mockAnswer === 'uncoded') throw Object.assign(new Error('400'), { response: { status: 400, data: { message: 'x' } } });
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
import { useRefusedWorkouts } from '../components/workout/RefusedWorkoutCard';
import ActiveWorkoutScreen from '../screens/client/ActiveWorkoutScreen';
import { countQueuedWorkouts, pushQueuedWorkouts, queueWorkout, releaseQueuedWorkout, settleQueuedWorkout } from '../offline/sync/sync-engine';

const KEYS = ['client-1:1766600000000', 'client-1:1766700000000'];
const finish = (key = KEYS[0], notes = '') => queueWorkout({ clientKey: key, payload: { workout_name: 'Push', notes }, userId: mockUser.id });
const ONE = '1 workout is saved on this phone and will be sent once the phone is back online.';
const noSignal = Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' });
const settled = () => act(async () => { await new Promise((go) => { setTimeout(go, 5); }); });
function Refused({ userId }: { userId: string }) {
  return <Text testID="refused">{useRefusedWorkouts(userId).items.length}</Text>;
}
async function train(userId = mockUser.id) {
  const view = await render(<><WorkoutSyncCards userId={userId} /><Refused userId={userId} /></>);
  await settled();
  return view;
}
const line = (view: Awaited<ReturnType<typeof train>>) => (view.queryByTestId('workout-queued-notice') ? String(view.getByText(/saved on this phone/).props.children) : null);

beforeEach(() => { mockRows.length = 0; mockServer.clear(); mockAnswer = 'ok'; mockSlowWrite = null; mockPost.mockClear(); mockPut.mockClear(); });
// The engine keeps its holds for as long as the app runs: each case ends with none.
afterEach(async () => { for (const { client_key } of mockRows) await releaseQueuedWorkout(client_key, noSignal); });


const refusedOn = (view: Awaited<ReturnType<typeof train>>) => Number(view.getByTestId('refused').props.children);
const TWO = '2 workouts are saved on this phone and will be sent once the phone is back online.';

async function leaveWhileSaving(answer: typeof mockAnswer) {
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

it('P1 two workouts waiting: both counted, each sent once, the line goes only when both are there', async () => {
  mockAnswer = 'offline';
  for (const key of KEYS) { await finish(key); await releaseQueuedWorkout(key, noSignal); }
  const view = await train();
  expect(line(view)).toBe(TWO);
  mockAnswer = 'ok';
  mockPost.mockClear();
  await act(async () => { await pushQueuedWorkouts(); });
  await settled();
  expect(line(view)).toBeNull();
  expect(mockPost).toHaveBeenCalledTimes(2);
  expect([...mockServer.keys()].sort()).toEqual(KEYS);
});

it('P2 two waiting and the signal goes after the first: the line falls to one by itself', async () => {
  mockAnswer = 'offline';
  for (const key of KEYS) { await finish(key); await releaseQueuedWorkout(key, noSignal); }
  const view = await train();
  const server = mockPost.getMockImplementation()!;
  mockPost.mockImplementationOnce(async (body, config) => { mockAnswer = 'ok'; try { return await server(body, config); } finally { mockAnswer = 'offline'; } });
  await act(async () => { await pushQueuedWorkouts(); });
  await settled();
  expect(line(view)).toBe(ONE);
  expect(mockServer.size).toBe(1);
});

it('P3 another person on the phone never reads the first one\'s waiting workout, and it is not sent as theirs', async () => {
  mockAnswer = 'offline';
  await finish();
  await releaseQueuedWorkout(KEYS[0], noSignal);
  mockPost.mockClear();
  mockUser.id = 'client-2';
  try {
    const view = await train('client-2');
    expect(line(view)).toBeNull();
    mockAnswer = 'ok';
    await act(async () => { await pushQueuedWorkouts(); });
    expect(mockPost).not.toHaveBeenCalled();
  } finally { mockUser.id = 'client-1'; }
});

it('P4 the first send is on its way: neither a tab focus nor a sync sends it a second time', async () => {
  await finish();
  const view = await train();
  await act(async () => { await pushQueuedWorkouts(); await pushQueuedWorkouts(); });
  expect(mockPost).not.toHaveBeenCalled();
  expect(line(view)).toBeNull();
  await act(async () => { await settleQueuedWorkout(KEYS[0], 'srv-1'); await pushQueuedWorkouts(); });
  expect(mockPost).not.toHaveBeenCalled();
  expect(line(view)).toBeNull();
});

it('P5 the server had it but the answer was lost: the line stands, the resend carries the same key, one workout on the server', async () => {
  await finish();
  mockServer.set(KEYS[0], 'srv-1');
  await releaseQueuedWorkout(KEYS[0], noSignal);
  mockAnswer = 'offline';
  const view = await train();
  expect(line(view)).toBe(ONE);
  mockAnswer = 'ok';
  await act(async () => { await pushQueuedWorkouts(); });
  await settled();
  expect(line(view)).toBeNull();
  expect(mockServer.size).toBe(1);
  expect(mockRows).toMatchObject([{ sync_status: 'synced', server_id: 'srv-1' }]);
});

it('P6 left while saving, then no signal twice: the line stays until it is really there', async () => {
  const { view, onTheWay } = await leaveWhileSaving('offline');
  expect({ onTheWay, now: line(view) }).toEqual({ onTheWay: null, now: ONE });
  await act(async () => { await pushQueuedWorkouts(); });
  await settled();
  expect(line(view)).toBe(ONE);
  mockAnswer = 'ok';
  await act(async () => { await pushQueuedWorkouts(); });
  await settled();
  expect(line(view)).toBeNull();
  expect(mockServer.size).toBe(1);
});

it('P7 left while saving and refused with a reason: the workout is kept, nothing says it will be sent, and the next look at Train tells why', async () => {
  const { view } = await leaveWhileSaving('refused');
  expect(line(view)).toBeNull();
  expect(mockRows).toMatchObject([{ sync_status: 'dead_letter' }]);
  await view.unmount();
  expect(refusedOn(await train())).toBe(1);
});

it('Q1 left while saving and refused with a reason: Train, open at that moment, tells it by itself', async () => {
  const { view } = await leaveWhileSaving('refused');
  expect(refusedOn(view)).toBe(1);
});
