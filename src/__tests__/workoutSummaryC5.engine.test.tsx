/**
 * WORKOUT-SUMMARY-M (C5), case S5, beside loWorkout187LostReply.engine.test.ts (which stays as it is): Send with no
 * signal queues the workout with the client's rating and note; the app is killed and started again
 * (jest.isolateModules over the same phone storage); the engine then sends the workout and then the completion carrying
 * post_rpe and post_notes, once. The harness is workoutSummaryC5.screen.test.tsx's (the real screen, queue and engine).
 */
import React from 'react';
import { Alert } from 'react-native';
import * as library from '@testing-library/react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { loggerOf } from '../testSupport/logger';

const mockFlags = { romanChat: false, shareSheetV2: false, clientTrainV2: true };
jest.mock('../screens/client/active-workout/line/clipSlot', () => ({ useClipSlot: () => null })); // the pages without a clip: it is no part of what a workout keeps and sends
jest.mock('../config/featureFlags', () => ({ get featureFlags() { return mockFlags; } }));
const mockUser = { id: 'client-c5', role: 'student', coach_id: 'coach-sam' };
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
let mockCoachless = false;
jest.mock('../components/coachless/JoinCoachState', () => ({ useClientNeedsCoach: () => mockCoachless }));
jest.mock('../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../screens/client/wearables/components/useReduceMotion', () => ({ useReduceMotion: () => true }));
const mockHaptic = { success: jest.fn(), error: jest.fn(), selection: jest.fn(), softImpact: jest.fn(), lightImpact: jest.fn(), mediumImpact: jest.fn(), heavyImpact: jest.fn(), warning: jest.fn() };
jest.mock('../ui/haptics/haptics.service', () => ({ HapticService: new Proxy({}, { get: (_t, k: string) => (mockHaptic as Record<string, jest.Mock>)[k] ?? jest.fn() }) }));
const mockNav = { goBack: jest.fn(), dispatch: jest.fn(), navigate: jest.fn(), setParams: jest.fn() };
const mockListeners: Record<string, (e: unknown) => void> = {};
let mockParams: Record<string, unknown> = {};
jest.mock('@react-navigation/native', () => {
  const ReactLib = jest.requireActual('react');
  return {
    ...jest.requireActual('@react-navigation/native'),
    useNavigation: () => ({
      ...mockNav,
      addListener: (name: string, cb: (e: unknown) => void) => { mockListeners[name] = cb; return () => undefined; },
    }),
    useRoute: () => ({ params: mockParams }),
    useFocusEffect: (cb: () => void | (() => void)) => ReactLib.useEffect(() => cb(), [cb]),
  };
});
jest.mock('../components/roman/RomanVoiceLogReadback', () => () => null);
jest.mock('../lib/analytics', () => ({ track: jest.fn() }));
const mockStore = new Map<string, unknown>();
jest.mock('../storage/activeWorkoutSession', () => ({
  loadActiveWorkoutSession: jest.fn(async (id: string) => (mockStore.has(id) ? { session: mockStore.get(id), isStale: false } : null)),
  saveActiveWorkoutSession: jest.fn(async (id: string, s: Record<string, unknown>) => { mockStore.set(id, { version: 1, updatedAtMs: Date.now(), ...s }); }),
  clearActiveWorkoutSession: jest.fn(async (id: string) => { mockStore.delete(id); }),
}));
jest.mock('../components/tutorial/TutorialTarget', () => ({
  __esModule: true, default: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('../components/HapticPressable', () => ({ __esModule: true, default: jest.requireActual('react-native').Pressable }));
jest.mock('../components/share/ShareSheet', () => ({ __esModule: true, default: () => null, ShareLink: () => null }));
jest.mock('../db/workoutDb', () => ({ getAllExercises: jest.fn(async () => []) }));
jest.mock('../hooks/useBodyWeightExercises', () => ({ useBodyWeightExercises: () => ({}) }));

// ── Fake server ───────────────────────────────────────────────────────────────
const mockServer = { workouts: [] as Array<Record<string, unknown>>, keys: new Map<string, string>(), completions: [] as Array<{ id: string; input: Record<string, unknown> }> };
let mockSaveAnswer: 'ok' | 'lost' | 'offline' | 'refused' | 'hold' = 'ok';
let mockRelease: (() => void) | null = null;
const mockCreate = jest.fn(async (body: Record<string, unknown>, key?: string | null) => {
  if (mockSaveAnswer === 'offline') throw Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' });
  if (mockSaveAnswer === 'refused') throw Object.assign(new Error('HTTP 400'), { response: { status: 400, data: { message: 'Bad workout' } } });
  if (mockSaveAnswer === 'hold') await new Promise<void>((resolve) => { mockRelease = resolve; });
  let id = key ? mockServer.keys.get(key) : undefined;
  if (!id) {
    id = `srv-${mockServer.workouts.length + 1}`;
    mockServer.workouts.push({ id, ...body });
    if (key) mockServer.keys.set(key, id);
  }
  if (mockSaveAnswer === 'lost') { mockSaveAnswer = 'ok'; throw Object.assign(new Error('timeout of 30000ms exceeded'), { code: 'ECONNABORTED' }); }
  return { id };
});
jest.mock('../hooks/useApi', () => ({
  useCreateWorkout: (saveKey?: () => string) => ({
    isPending: false,
    mutate: async (payload: Record<string, unknown>, options: { onSuccess: (v: unknown) => void; onError: (e: unknown) => void }) => {
      try { options.onSuccess(await mockCreate(payload, saveKey?.())); } catch (error) { options.onError(error); }
    },
  }),
}));
let mockCompleteAnswer: 'ok' | 'conflict' = 'ok';
const mockComplete = jest.fn(async (id: string, input: Record<string, unknown>) => {
  if (mockCompleteAnswer === 'conflict') throw Object.assign(new Error('HTTP 409'), { response: { status: 409 } });
  if (!mockServer.completions.some((c) => c.id === id)) mockServer.completions.push({ id, input });
  return { data: {} };
});
let mockWeekFails = false;
const mockAssignments = jest.fn();
jest.mock('../api/workoutBuilderApi', () => ({
  workoutBuilderApi: {
    completeMyAssignment: (id: string, input: Record<string, unknown>) => mockComplete(id, input),
    listMyAssignments: () => mockAssignments(),
  },
}));
const mockHistory = jest.fn(async () => ({ data: [] as unknown[] }));
jest.mock('../services/api', () => ({
  __esModule: true,
  default: {
    get: jest.fn(async (url: string) => (String(url).includes('/scheduling/my-coaches')
      ? { data: [{ coach_id: 'coach-sam', name: 'Sam Rivers' }] }
      : { data: [] })),
    post: jest.fn(async () => ({ data: {} })),
  },
  workoutApi: {
    getAll: () => mockHistory(),
    create: (body: Record<string, unknown>, config?: { headers?: Record<string, string> }) =>
      mockCreate(body, config?.headers?.['Idempotency-Key']).then((data) => ({ data })),
  },
}));
jest.mock('../lib/userCache', () => ({ readUserCacheSync: jest.fn(() => mockUser), readUserCache: jest.fn(async () => mockUser) }));
jest.mock('../services/queryClient', () => ({ queryClient: { invalidateQueries: jest.fn(async () => undefined) } }));
jest.mock('../services/sentry', () => ({ captureError: jest.fn(), captureErrorWithoutPii: jest.fn() }));

// ── The phone's database ───────────────────────────────
const { keptPhone, phone } = jest.requireActual('../offline/__fixtures__/phoneDatabase') as typeof import('../offline/__fixtures__/phoneDatabase');
const mockDb = keptPhone();
const mockWrites = jest.fn(phone.write);
phone.write = mockWrites;
jest.mock('expo-sqlite', () => ({ openDatabaseAsync: () => mockDb.openDatabaseAsync() }));
jest.mock('../offline', () => ({
  ...jest.requireActual('../offline/sync/sync-engine'),
  triggerSync: jest.fn(async () => undefined),
}));

import ActiveWorkoutScreen from '../screens/client/ActiveWorkoutScreen';
import { getTodayString } from '../utils/date';
import { getDatabase } from '../offline/database';

const { page, button, finish } = loggerOf(library);

// ── Fixtures (fictional) ──────────────────────────────────────────────────────
const ASSIGNMENT = 'asg-today';
const START = Date.UTC(2026, 10, 11, 17, 0, 0);
const done = (weight: number, reps: number, order: number) => ({ weight, reps, completed: true, doneOrder: order });
const stored = (assignmentId?: string) => ({
  version: 1, startedAtMs: START, updatedAtMs: Date.now(), pausedMs: 0, routineName: 'Upper body A', exercisesJson: '[]',
  assignmentId, idempotencyKey: assignmentId ? '6f1c2d3e-4a5b-4c6d-8e7f-0a1b2c3d4e5f' : '', workoutNotes: '',
  sessionExercises: [
    { exerciseId: 'ex-bench', exerciseName: 'Bench press', muscleGroup: 'chest', restSec: 0, sets: [done(155, 6, 1), done(155, 6, 2)] },
  ],
});
const today = getTodayString();
const plusDays = (n: number) => new Date(Date.parse(today) + n * 86_400_000).toISOString().slice(0, 10);
const weekRow = (id: string, day: string, completed: boolean) => ({
  id, workout_plan_id: 'plan-1', client_id: mockUser.id, assigned_by_coach_id: 'coach-sam', scheduled_for: `${day}T12:00:00.000Z`,
  completed_at: completed ? `${day}T18:00:00.000Z` : null, post_rpe: null, post_notes: null,
  workout_plan: { id: 'plan-1', coach_id: 'coach-sam', name: 'Upper body A', type: 'strength', duration_estimate_minutes: 45, created_at: '', updated_at: '', archived_at: null, exercises: [] },
});
const weekRows = (todayDone = false) => {
  const monday = -((new Date(`${today}T12:00:00.000Z`).getUTCDay() + 6) % 7);
  const others = [weekRow('asg-mon', plusDays(monday), true), weekRow('asg-sun', plusDays(monday + 6), false)]
    .filter((r) => r.scheduled_for.slice(0, 10) !== today);
  return [...others, weekRow(ASSIGNMENT, today, todayDone)];
};

async function openScreen(assignment: string | null = ASSIGNMENT) {
  const assignmentId = assignment ?? undefined;
  mockParams = { routineName: 'Upper body A', exercises: '[]', resume: true, ...(assignmentId ? { assignmentId } : {}) };
  mockStore.set(mockUser.id, stored(assignmentId));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const view = await render(<QueryClientProvider client={client}><ActiveWorkoutScreen /></QueryClientProvider>);
  // Every set is done: it opens on its last page. The coach's name comes from its own read (useMyCoaches): wait for it.
  await waitFor(() => expect([page(), page() === 'done' && button()]).toEqual(['done', 'Send to Sam']));
  return Object.assign(view, { client });
}
// The completion as the queue stored it (the engine clears it once the server answers).
const queuedInput = () => {
  const writes = mockWrites.mock.calls.filter(([sql]) => /INSERT INTO workout_logs|SET payload = \?, assignment_json = \?/.test(String(sql)));
  const [sql, args] = writes[writes.length - 1] ?? [];
  const json = sql == null ? null : /INSERT/.test(String(sql)) ? (args as unknown[])[7] : (args as unknown[])[1];
  return JSON.parse(String(json ?? 'null'))?.input as Record<string, unknown> | undefined;
};

beforeEach(async () => {
  jest.clearAllMocks();
  await getDatabase();
  mockDb.clear();
  mockStore.clear();
  mockServer.workouts = []; mockServer.keys = new Map(); mockServer.completions = [];
  mockSaveAnswer = 'ok'; mockCompleteAnswer = 'ok'; mockWeekFails = false; mockRelease = null;
  mockFlags.clientTrainV2 = true; mockFlags.romanChat = false; mockCoachless = false;
  mockAssignments.mockImplementation(async () => { if (mockWeekFails) throw new Error('Network Error'); return weekRows(); });
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe('S5: no signal at Send, then the app is killed and started again', () => {
  it('the engine sends the workout, then the completion with post_rpe and post_notes, once', async () => {
    mockSaveAnswer = 'offline';
    const view = await openScreen();
    await act(async () => { fireEvent.press(view.getByRole('radio', { name: 'Hard' })); });
    await act(async () => { fireEvent.changeText(view.getByPlaceholderText('Add your own words'), 'Last bench set was a grind.'); });
    await finish();
    await waitFor(() => expect(view.getByText('Not sent to Sam yet')).toBeTruthy());
    expect(mockDb.rows).toHaveLength(1);
    expect(queuedInput()).toMatchObject({ post_rpe: 9, post_notes: 'Last bench set was a grind.' });
    expect(mockServer.workouts).toHaveLength(0);
    expect(mockComplete).not.toHaveBeenCalled();
    await view.unmount();

    // Killed and started again: a fresh engine over the same stored rows, now with signal.
    mockSaveAnswer = 'ok';
    let fresh!: typeof import('../offline/sync/sync-engine');
    jest.isolateModules(() => { fresh = require('../offline/sync/sync-engine'); });
    await fresh.pushQueuedWorkouts();
    expect(mockServer.workouts).toHaveLength(1);
    expect(mockComplete).toHaveBeenCalledTimes(1);
    expect(mockComplete).toHaveBeenCalledWith(ASSIGNMENT, expect.objectContaining({ post_rpe: 9, post_notes: 'Last bench set was a grind.' }));
    expect(mockCreate.mock.invocationCallOrder[mockCreate.mock.calls.length - 1]).toBeLessThan(mockComplete.mock.invocationCallOrder[0]);
    await fresh.pushQueuedWorkouts();
    expect(mockServer.workouts).toHaveLength(1);
    expect(mockComplete).toHaveBeenCalledTimes(1);
    expect(mockDb.rows[0]).toMatchObject({ sync_status: 'synced', assignment_json: null });
  });
});
