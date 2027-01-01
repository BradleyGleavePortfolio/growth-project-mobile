/**
 * LINE-ON-M: one workout from the first tap to the coach, on the pages the app ships. The real ClientNavigator, Train, the page
 * before a workout, the workout, its saved session, the queue and the requests; the network and the phone's database are the
 * stand-ins (Node's SQLite). A single exercise with a changed set, a pair and a hold; saved for later; the app closed and opened;
 * finished with no signal, twice; the signal comes back. The server hears of it once.
 */
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { Alert, Text } from 'react-native';
import { createNavigationContainerRef, NavigationContainer, type ParamListBase } from '@react-navigation/native';
import * as library from '@testing-library/react-native';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClientProvider } from '@tanstack/react-query';
import { clearUserCache, setUserCache } from '../../lib/userCache';
import { countQueuedWorkouts, triggerSync } from '../../offline';
import { __resetDatabaseForTests } from '../../offline/database';
import { answerWith, asked, type Answer } from '../../services/__fixtures__/phoneNetwork';
import { queryClient } from '../../services/queryClient';
import { loadActiveWorkoutSession } from '../../storage/activeWorkoutSession';
import { drawn } from '../../testSupport/answers';
import { loggerOf } from '../../testSupport/logger';
import { getTodayString } from '../../utils/date';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_400Regular_Italic: 1, CormorantGaramond_500Medium_Italic: 2, useFonts: () => [true] }));
jest.mock('expo-sqlite', () => require('../../offline/__fixtures__/phoneDatabase'));
jest.mock('../../config/featureFlags', () => {
  const actual = jest.requireActual('../../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, clientTrainV2: true, romanChat: false, clientTutorial: false } };
});
jest.mock('../../hooks/useAiWithdrawalDrain', () => ({ useAiWithdrawalDrain: () => {} }));
jest.mock('../../hooks/useCommunity', () => ({ useCommunityBadge: () => ({ total: 0 }) }));
jest.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('expo-keep-awake', () => ({ activateKeepAwakeAsync: jest.fn(async () => undefined), deactivateKeepAwake: jest.fn(async () => undefined) }));
jest.mock('../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../services/sentry', () => ({ captureError: jest.fn(), captureErrorWithoutPii: jest.fn(), setSentryUser: jest.fn(), addBreadcrumb: jest.fn() }));
jest.mock('../../entitlements/EntitlementProvider', () => ({
  useEntitlement: () => ({ entitlementActive: true, confirmedActive: true, status: 'active', messageCoach: jest.fn(), refreshEntitlement: jest.fn(async () => undefined) }),
}));
jest.mock('../../components/tutorial/TutorialHost', () => ({ children }: { children: React.ReactNode }) => children);
for (const part of ['tutorial/PlanExplanationCard', 'tutorial/TutorialHomeSlot', 'tour/TourTip', 'community/UnreadBadge', 'home/HomeHeaderActions', 'home/HolisticInsightsTile', 'home/PushPermissionCard',
  'home/CoachIntroductionBanner', 'home/FullMacrosIntroCard', 'coachless/CoachlessHomeSlot', 'PendingInviteBanner', 'join/FinishJoining', 'renewal/RenewalHome']) {
  jest.doMock(`../../components/${part}`, () => ({ __esModule: true, default: () => null }));
}
jest.mock('../../components/FadeInView', () => ({ children }: { children: React.ReactNode }) => children);
jest.mock('../../components/community/CommunityTermsGate', () => ({ withCommunityTerms: (page: unknown) => page }));
jest.mock('../../entitlements/withProtectedScreen', () => ({ withProtectedScreen: (page: unknown) => page }));
jest.mock('../../entitlements/dunning/UpdateCardScreen', () => () => null);
jest.mock('../../entitlements/dunning/DunningBanner', () => ({ DunningBanner: () => null }));
jest.mock('../../ui/haptics/haptics.service', () => ({
  HapticService: { selection: jest.fn(), softImpact: jest.fn(), lightImpact: jest.fn(), mediumImpact: jest.fn(), heavyImpact: jest.fn(), warning: jest.fn(), success: jest.fn(), error: jest.fn() },
}));

const REAL = ['/WorkoutScreen', '/ActiveWorkoutScreen', '/WorkoutAssignmentDetailScreen'];
for (const match of fs.readFileSync(path.join(__dirname, '..', 'ClientNavigator.tsx'), 'utf8').matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
  const modulePath = match[1];
  if (REAL.some((one) => modulePath.endsWith(one))) continue;
  jest.doMock(`../${modulePath}`, () => ({ __esModule: true, default: function LeafScreen() { return <Text>{modulePath}</Text>; } }));
}
jest.doMock('../CommunityNavigator', () => ({ __esModule: true, default: () => null }));
const ClientNavigator = require('../ClientNavigator').default;

const CLIENT = 'line-walk-client';
const [SQUAT, BENCH, ROW, PLANK] = ['seed:legs-001', 'seed:push-001', 'seed:pull-001', 'seed:core-001'];
const row = (id: string, order: number, sets: number, amount: number, more: object = {}) => ({
  exercise_external_id: id, order, sets, reps_or_duration_seconds: amount, unit: 'reps', weight_lbs: 100, rest_seconds: 60, superset_group_id: null, notes: null, ...more,
});
const day = () => ({
  id: 'walk', workout_plan_id: 'plan', client_id: CLIENT, assigned_by_coach_id: 'coach-1', scheduled_for: `${getTodayString()}T00:00:00.000Z`,
  completed_at: null as string | null, skipped_at: null, post_rpe: null, post_notes: null, completion_payload: null as unknown, snapshot_source: true, roman_adjusted_sets: [],
  snapshot: { plan_name: 'Full body A', plan_type: 'strength' }, workout_plan: { id: 'plan', name: 'Full body A', type: 'strength', duration_estimate_minutes: 40, exercises: [] },
  exercises: [
    row(SQUAT, 1, 2, 5, { weight_lbs: 185 }),
    row(BENCH, 2, 1, 8, { superset_group_id: 'pair' }), row(ROW, 3, 1, 8, { superset_group_id: 'pair' }),
    row(PLANK, 4, 1, 30, { unit: 'seconds', weight_lbs: null }),
  ],
});

/** The server: whether the phone reaches it, its one workout, and all that was saved there. */
let signal: boolean;
let today: ReturnType<typeof day>;
let more: ReturnType<typeof day>[]; // the coach's other days
/** The answer to the finish of the coach's day, held back until the test lets it go. */
let held: Promise<void> | null;
type Saved = { idempotency_key?: string; post_rpe?: number; exercises?: Array<{ exercise_name: string; weight_per_set: number[]; reps_per_set: number[] }> };
let posted: Saved[];
let completed: Saved[];
const reached = (answer: (body: unknown) => Answer | Promise<Answer>) => (body: unknown) => (signal ? answer(body) : null);
const serve = () => answerWith({
  'GET /workouts': reached(() => ({ data: posted })),
  'GET /routines': reached(() => ({ data: [] })),
  'GET /assignments/me': reached(() => ({ data: [today, ...more] })),
  'GET /assignments/walk': reached(() => ({ data: today })),
  'GET /scheduling/my-coaches': reached(() => ({ data: [{ coach_id: 'coach-1', name: 'Sam Rivera' }] })),
  'POST /workouts': reached((body) => {
    posted.push({ id: `w-${posted.length + 1}`, date: getTodayString(), ...(body as object) } as Saved);
    return { status: 201, data: posted.at(-1) };
  }),
  'PATCH /assignments/walk/complete': reached(async (body) => {
    if (held) await held;
    completed.push(body as Saved);
    today = { ...today, completed_at: new Date().toISOString() };
    return { data: today };
  }),
});

const navigation = createNavigationContainerRef<ParamListBase>();
const settled = () => drawn(queryClient);
const { page, button, tap, doneSet, typeNumber, soFar, saveForLater, finish } = loggerOf(library, async () => { await new Promise((r) => { setTimeout(r, 0); }); });
const at = (name: string) => waitFor(() => expect(page()).toBe(name));
const session = async () => (await loadActiveWorkoutSession(CLIENT))?.session;
/** The app is opened, and Train tapped. */
const openTrain = async () => {
  await render(<QueryClientProvider client={queryClient}><NavigationContainer ref={navigation}><ClientNavigator /></NavigationContainer></QueryClientProvider>);
  await fireEvent.press(screen.getByLabelText('Train'));
};
/** The phone lets go of the app: nothing it held in memory is left. */
const closeApp = async () => { await cleanup(); queryClient.clear(); };

beforeEach(async () => {
  await AsyncStorage.clear();
  await __resetDatabaseForTests();
  // One moment, at noon: only the clock is held, every timer runs.
  jest.useFakeTimers({ now: new Date(2026, 10, 25, 12), doNotFake: ['hrtime', 'nextTick', 'performance', 'queueMicrotask', 'requestAnimationFrame', 'cancelAnimationFrame',
    'requestIdleCallback', 'cancelIdleCallback', 'setImmediate', 'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] });
  signal = true; posted = []; completed = []; today = day(); more = []; held = null;
  serve();
  await setUserCache({ id: CLIENT, email: 'jordan@example.com', role: 'student', name: 'Jordan Lee', coach_id: 'coach-1' });
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(async () => { await closeApp(); await clearUserCache(); jest.useRealTimers(); jest.restoreAllMocks(); });

it('Train, Start, a changed set, a pair and a hold, saved for later, the app closed, on again, finished with no signal, and the signal is back: sent once', async () => {
  await openTrain();
  await waitFor(() => expect(screen.getByTestId('train-start')).toBeTruthy());
  await tap('train-start');
  await waitFor(() => expect(button()).toBe('Start'));
  await tap('line-button');
  await at('now');
  await typeNumber('weight', '195');
  await doneSet(true);
  expect(page()).toBe('rest'); // the second set of the squat comes after it
  await doneSet();
  expect(page()).toBe('pair');
  await saveForLater();
  expect(page()).toBe('');
  const key = (await session())?.idempotencyKey;
  expect(key).toBeTruthy();
  await closeApp();

  signal = false; // from here on the phone is in a gym without one
  await openTrain();
  await waitFor(() => expect(screen.getByTestId('workout-resume-card')).toBeTruthy());
  await tap('workout-resume-card');
  await at('pair');
  expect((await soFar())[1]).toBe('2 of 5 sets');
  await doneSet();
  await doneSet(); // both of the pair, back to back
  await at('now');
  expect(button()).toBe('Start'); // the hold, and the last set
  await tap('line-button');
  jest.setSystemTime(Date.now() + 90_000); // the phone counts it down by the clock
  await waitFor(() => expect(screen.getByTestId('line-numbers').props.accessibilityLabel).toBe('0 seconds'));
  await tap('line-button');
  await at('done');
  await act(async () => { fireEvent.press(screen.getByRole('radio', { name: 'Just right' })); });
  await finish();
  await waitFor(() => expect(button()).toBe('Try again'));
  expect(await countQueuedWorkouts(CLIENT)).toBe(1);
  const tries = () => asked.filter((request) => request === 'POST /workouts').length;
  const before = tries();
  await tap('line-button'); // still none
  await waitFor(() => expect(tries()).toBeGreaterThan(before));
  await waitFor(() => expect(button()).toBe('Try again'));
  expect([posted, completed]).toEqual([[], []]);
  await tap('line-cross');
  await waitFor(() => expect(page()).toBe(''));
  expect([await countQueuedWorkouts(CLIENT), await session()]).toEqual([1, undefined]);

  await closeApp();
  signal = true;
  await openTrain();
  await act(async () => { await triggerSync(); }); // what the signal starts
  await act(async () => { await triggerSync(); });
  await settled();
  expect([posted.length, completed.length, await countQueuedWorkouts(CLIENT)]).toEqual([1, 1, 0]);
  expect(completed[0]).toMatchObject({ idempotency_key: key, post_rpe: 6 });
  expect(posted[0].exercises?.map((one) => [one.weight_per_set, one.reps_per_set])).toEqual([[[195, 185], [5, 5]], [[100], [8]], [[100], [8]], [[0], [30]]]);
}, 60_000);

/** TRAIN-DONE: today's workout and tomorrow's with the same name, and only one set to do. What Train said from Send on. */
describe("today's workout is done, tomorrow's has the same name", () => {
  const seen = new Set<string>();
  const look = () => { for (const id of ['train-start', 'train-done', 'train-next']) if (screen.queryByTestId(id)) seen.add(id); };
  const lastSet = async () => {
    today = { ...today, exercises: [row(SQUAT, 1, 1, 5)] };
    more = [{ ...today, id: 'tomorrow', scheduled_for: '2026-11-26T00:00:00.000Z' }];
    await openTrain();
    await waitFor(() => expect(screen.getByTestId('train-start')).toBeTruthy());
    await tap('train-start');
    await waitFor(() => expect(button()).toBe('Start'));
    await tap('line-button');
    await at('now');
    await doneSet();
    await at('done');
    await act(async () => { fireEvent.press(screen.getByRole('radio', { name: 'Just right' })); });
    seen.clear();
  };
  const saysDone = () => {
    expect(screen.getByTestId('train-done-line').props.children).toBe('Done · 1 set');
    expect(screen.getByText('Next: tomorrow, Full body A')).toBeTruthy();
    expect(seen.has('train-start')).toBe(false);
  };

  it('the server answers the finish late: Train says done from the first moment', async () => {
    await lastSet();
    let letGo = () => {};
    held = new Promise((go) => { letGo = go; });
    await finish();
    await waitFor(() => { look(); expect(page()).toBe(''); expect(posted).toHaveLength(1); });
    await settled();
    look();
    expect(completed).toEqual([]); // the server still calls it open, and Train has read its list again
    saysDone();
    await act(async () => { letGo(); });
    await waitFor(() => { look(); expect(completed).toHaveLength(1); });
    await settled();
    look();
    saysDone();
  }, 60_000);

  it('no signal: done at once, done when the app is opened again, and the page of it offers no Start', async () => {
    await lastSet();
    signal = false;
    await finish();
    await waitFor(() => expect(button()).toBe('Try again'));
    await tap('line-cross');
    await waitFor(() => { look(); expect(page()).toBe(''); });
    saysDone();
    await tap('train-see');
    await waitFor(() => expect(screen.getByTestId('assignment-detail')).toBeTruthy());
    expect(screen.queryByTestId('line-button')).toBeNull();
    expect(screen.getByText('Completed · How hard: Just right')).toBeTruthy();
  }, 60_000);
});
