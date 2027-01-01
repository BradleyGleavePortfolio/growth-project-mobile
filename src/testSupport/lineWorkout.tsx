/**
 * LINE-NOW-M: the real workout screen with the "Line by line" pages on, for tests. Only native storage, transport,
 * navigation, alerts and the screen lock are faked; time is jest's, so a rest runs down when the test lets it. Import it
 * before anything of the app: its mocks have to stand first. Test code only: it stands beside the app's code, so the test hands
 * over its own testing library (declaredDependencies.test.ts).
 */
import React from 'react';
import { Alert, AppState, Dimensions, TextInput, type AppStateStatus } from 'react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { LineDraw } from '../screens/client/active-workout/line/LinePage';
import type { SessionExercise } from '../screens/client/active-workout/types';
import type { PersistedActiveWorkoutSession } from '../storage/activeWorkoutSession';
import { buildActiveWorkoutExercises } from '../utils/workout/buildActiveWorkout';

jest.mock('../screens/client/active-workout/line/lineSwitch', () => ({ LINE_PAGES: true }));
const mockWorld: { clip: LineDraw | null; history: unknown[]; saved: unknown; params: Record<string, unknown>; catalog: unknown[]; needsCoach: boolean; server: null | ((body: unknown, answer: { onSuccess: (data: unknown) => void; onError: (error: unknown) => void }) => void); routine: jest.Mock } = { clip: null, history: [], saved: null, params: {}, catalog: [], needsCoach: false, server: null, routine: jest.fn() };
/** The clip of the exercise in front, handed to the page as LineWorkout will. A declaration: the app is loaded before this file's constants. */
function mockWithClip(page: string) {
  const real = jest.requireActual(`../screens/client/active-workout/line/${page}`) as Record<string, React.ComponentType<object>>;
  const { createElement } = jest.requireActual('react') as typeof React;
  return { ...real, [page]: (props: object) => createElement(real[page], { ...props, clip: mockWorld.clip } as object) };
}
jest.mock('../screens/client/active-workout/line/LineNow', () => mockWithClip('LineNow'));
jest.mock('../screens/client/active-workout/line/LinePair', () => mockWithClip('LinePair'));
jest.mock('../screens/client/active-workout/line/LineRest', () => mockWithClip('LineRest'));
jest.mock('../config/featureFlags', () => ({ featureFlags: { romanChat: false, shareSheetV2: false, clientTrainV2: false } }));
const mockUser = { id: 'client-line', role: 'student', coach_id: 'coach-sam' };
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../components/coachless/JoinCoachState', () => ({ useClientNeedsCoach: () => mockWorld.needsCoach }));
const mockNavigation = { navigate: jest.fn(), goBack: jest.fn(), dispatch: jest.fn(), setParams: jest.fn(), isFocused: () => true, addListener: () => () => undefined };
jest.mock('@react-navigation/native', () => {
  const ReactLib = jest.requireActual('react');
  return {
    ...jest.requireActual('@react-navigation/native'),
    useNavigation: () => mockNavigation,
    useRoute: () => ({ params: mockWorld.params }),
    useFocusEffect: (cb: () => void | (() => void)) => ReactLib.useEffect(() => cb(), [cb]),
  };
});
jest.mock('../lib/analytics', () => ({ track: jest.fn() }));
const mockSave = jest.fn(async (..._saved: unknown[]) => undefined);
jest.mock('../storage/activeWorkoutSession', () => ({
  loadActiveWorkoutSession: jest.fn(async () => mockWorld.saved),
  saveActiveWorkoutSession: (...saved: unknown[]) => mockSave(...saved),
  clearActiveWorkoutSession: jest.fn(async () => undefined),
}));
jest.mock('../components/share/ShareSheet', () => ({ __esModule: true, default: () => null, ShareLink: () => null }));
jest.mock('../db/workoutDb', () => ({ getAllExercises: jest.fn(async () => mockWorld.catalog) }));
jest.mock('../hooks/useApi', () => ({ useCreateWorkout: () => ({ isPending: false, mutate: (...sent: Parameters<NonNullable<typeof mockWorld.server>>) => mockWorld.server?.(...sent) }) }));
jest.mock('../api/workoutBuilderApi', () => ({
  workoutBuilderApi: { completeMyAssignment: jest.fn(async () => ({})), listMyAssignments: jest.fn(async () => [{ id: 'asg-line', assigned_by_coach_id: 'coach-sam' }]) },
}));
const mockQueue = jest.fn(async (..._saved: unknown[]) => ({ id: 'queued', alreadySynced: false }));
jest.mock('../offline', () => ({
  queueWorkout: (...saved: unknown[]) => mockQueue(...saved),
  settleQueuedWorkout: jest.fn(async () => undefined),
  releaseQueuedWorkout: jest.fn(async () => undefined),
  triggerSync: jest.fn(async () => undefined),
  workoutSyncEvents: { on: jest.fn(), off: jest.fn() },
}));
jest.mock('../services/api', () => ({
  __esModule: true,
  default: { get: (url: string) => (String(url).endsWith('/my-coaches')
    ? Promise.resolve({ data: [{ coach_id: 'coach-sam', name: 'Sam Rivers' }] })
    : Promise.reject(Object.assign(new Error('HTTP 404'), { response: { status: 404 } }))) },
  workoutApi: { getAll: jest.fn(async () => ({ data: mockWorld.history })), createRoutine: (body: unknown) => mockWorld.routine(body) },
}));
jest.mock('expo-keep-awake', () => ({ activateKeepAwakeAsync: jest.fn(async () => undefined), deactivateKeepAwake: jest.fn(async () => undefined) }));
const mockAlert = jest.fn(async (..._alert: unknown[]) => 'rest-alert');
jest.mock('expo-notifications', () => ({
  getPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  scheduleNotificationAsync: (...alert: unknown[]) => mockAlert(...alert),
  cancelScheduledNotificationAsync: jest.fn(async () => undefined),
  SchedulableTriggerInputTypes: { TIME_INTERVAL: 'timeInterval' },
}));

import ActiveWorkoutScreen from '../screens/client/ActiveWorkoutScreen';

/** The list knows the first two; it says that a Push-up is body weight. */
export const SQUAT = { id: 'seed:legs-001', name: 'Goblet Squat', weight: 35 };
export const ROW = { id: 'seed:pull-004', name: 'Dumbbell Row', weight: 40 };
export const PUSH = { id: 'seed:push-003', name: 'Push-up', weight: 0 };
export interface LineRow { id: string; name: string; weight?: number | null; sets?: number; reps?: number; rest?: number; unit?: 'seconds'; note?: string; superset?: string }

/** A stand-in: every exercise has a clip, unless a test takes it away. */
const CLIP: LineDraw = { kind: 'clip', draw: () => null };
export const world = mockWorld;
/** Every write of the workout under way to this phone, the finished ones in the queue, the alerts set. */
export const writes = { saved: mockSave, queued: mockQueue, alerts: mockAlert };
type Library = Pick<typeof import('@testing-library/react-native'), 'act' | 'cleanup' | 'fireEvent' | 'render' | 'screen' | 'waitFor'>;
let lib: Library;
let qc: QueryClient;
/** Each test begins a day after the last one: the frame takes two taps close together as one, whichever test they are in. */
let day = 1_800_000_000_000;
let app: Array<(state: AppStateStatus) => void> = [];

export function begin(library: Library): void {
  lib = library;
  jest.clearAllMocks();
  Object.assign(mockWorld, { clip: CLIP, history: [], saved: null, params: {}, catalog: [], needsCoach: false, server: null, routine: jest.fn(async () => ({ data: { id: 'routine' } })) });
  app = [];
  day += 86_400_000;
  const window = { width: 393, height: 852, scale: 3, fontScale: 1 };
  Dimensions.set({ window, screen: window });
  jest.useFakeTimers({ now: day, doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_type: string, listener: (state: AppStateStatus) => void) => {
    app.push(listener);
    return { remove: () => { app = app.filter((one) => one !== listener); } };
  }) as never);
}
export async function end(): Promise<void> {
  await lib.cleanup();
  qc.clear();
  jest.restoreAllMocks();
  jest.useRealTimers();
}

/** `own`: a workout of the client's own; no coach assigned it. With no rows it is a free one (FREE-WORKOUT). */
export async function open(rows: LineRow[], own = false): Promise<void> {
  const exercises = buildActiveWorkoutExercises({ exercises: rows.map((r, i) => ({
    exercise_external_id: r.id, order: i + 1, sets: r.sets ?? 2, reps_or_duration_seconds: r.reps ?? 10, unit: r.unit, weight_lbs: r.weight ?? null,
    rest_seconds: r.rest ?? 0, superset_group_id: r.superset ?? null, notes: r.note ?? null,
  })) as never }).map((e, i) => ({ ...e, exerciseName: rows[i].name, ...(rows[i].unit ? { unit: rows[i].unit } : {}), ...(own ? { planOrder: undefined } : {}) }));
  mockWorld.params = { routineName: own && !rows.length ? 'Your own workout' : 'Session A', assignmentId: own ? undefined : 'asg-line', exercises: JSON.stringify(exercises) };
  await lib.render(<QueryClientProvider client={qc}><ActiveWorkoutScreen /></QueryClientProvider>);
  await lib.waitFor(() => expect(lib.screen.queryByTestId('line-waiting')).toBeNull());
  await wait(20);
}
/** The phone's clock goes on, and what waits for it happens. */
export const wait = (ms: number) => lib.act(async () => { await jest.advanceTimersByTimeAsync(ms); });
/** One tap, a second after what came before it. */
export async function tap(testID: string, later = 1000): Promise<void> {
  if (later) await wait(later);
  await lib.fireEvent.press(lib.screen.getByTestId(testID, { includeHiddenElements: true }));
}
export const typeIn = async (field: 'weight' | 'reps', text: string) => { await lib.fireEvent.changeText(lib.screen.getByTestId(`line-${field}-field`), text); };
/** The app goes away and comes back; while it is away its clocks stand still, the phone's does not. */
export const move = (state: AppStateStatus) => lib.act(async () => { [...app].forEach((tell) => tell(state)); await jest.advanceTimersByTimeAsync(0); });
export const away = (ms: number) => { jest.setSystemTime(Date.now() + ms); };

export const button = () => lib.screen.getByTestId('line-button').props.accessibilityLabel as string;
export const page = () => ['now', 'pair', 'rest', 'done', 'menu', 'list', 'sets', 'notes', 'add-page', 'free-done'].filter((name) => lib.screen.queryByTestId(`line-${name}`)).join();
/** Answers the question that was asked last. */
export const answer = (text: string) => lib.act(async () => {
  const [, , buttons] = (Alert.alert as jest.Mock).mock.calls.at(-1) as [string, string, Array<{ text: string; onPress?: () => void }>];
  buttons.find((one) => one.text === text)!.onPress?.();
});
/** Every question so far, by its title. */
export const asked = () => (Alert.alert as jest.Mock).mock.calls.map(([title]) => title as string);
/** One of the list of exercises. */
export const choose = async (name: string) => { await wait(20); await lib.fireEvent.press(lib.screen.getByText(name)); await wait(20); };
/** The app is closed, and the workout opened again from what this phone kept of it. */
export async function reopen(rows: LineRow[], own = false): Promise<void> {
  await wait(600);
  const kept = mockSave.mock.calls.at(-1)![1] as object;
  await lib.cleanup();
  mockWorld.saved = { isStale: false, session: { ...(JSON.parse(JSON.stringify(kept)) as object), version: 1, updatedAtMs: Date.now() } };
  await open(rows, own);
}
/** The number fields that were told to come into use, in order; `props` are what each holds now. */
export const told = () => (TextInput as unknown as { prototype: { focus: jest.Mock } }).prototype.focus.mock.instances as Array<{ props: { testID: string; value: string } }>;
export const focused = () => told().map((field) => field.props.testID);
/** The workout as it was last written to this phone. Home counts the movements done from it (RINGS-TODAY-M). */
export async function onThisPhone(): Promise<SessionExercise[]> {
  await wait(600);
  const session = mockSave.mock.calls.at(-1)?.find((one) => !!(one as PersistedActiveWorkoutSession)?.sessionExercises) as PersistedActiveWorkoutSession;
  return session.sessionExercises;
}
export const lastTime = (name: string, weight: number, reps: number, unit?: string) => [{ id: 'last', exercises: [{
  exercise_name: name, muscle_group: 'legs', asked_unit: unit, sets_completed: 3, weight_per_set: [weight, weight, weight], reps_per_set: [reps, reps, reps],
}] }];
