/**
 * LAST-MENDS-1: while a client with a yes among the health questions waits for the physician's OK, every button that starts a
 * workout says so as Home does: the plan page's line, the button in outline, "I have the OK". Nothing is locked, and one tap
 * is enough for all pages. The real pages beside a pretend server. Today is Wednesday 2026-11-25.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

const mockNavigate = jest.fn();
let mockParams: Record<string, unknown> = {};
jest.mock('@react-navigation/native', () => {
  const R = jest.requireActual('react');
  const navigation = { navigate: (...a: unknown[]) => mockNavigate(...a), setParams: jest.fn(), goBack: jest.fn(), isFocused: () => true, addListener: () => () => undefined, getParent: () => ({ navigate: (...a: unknown[]) => mockNavigate(...a) }) };
  return {
    ...jest.requireActual('@react-navigation/native'),
    useNavigation: () => navigation,
    useRoute: () => ({ key: 'page', params: mockParams }),
    useFocusEffect: (cb: () => void | (() => void)) => { R.useEffect(() => cb(), [cb]); },
  };
});
jest.mock('../../../config/featureFlags', () => ({ featureFlags: { clientTrainV2: true, clientTutorial: false, romanChat: false } }));
const mockUser = { id: 'client-a', role: 'client', coach_id: 'sam', profile: {} };
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../hooks/useCoachlessClient', () => ({ useCoachlessClient: () => false }));
jest.mock('../../../hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: [{ coach_id: 'sam', name: 'Sam Rivera' }] }) }));
const mockState = jest.fn();
const mockPost = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: async (url: string) => (url === '/me/onboarding' ? { data: await mockState() } : { data: {} }), post: async (url: string) => mockPost(url) },
  workoutApi: { getRoutines: async () => ({ data: [] }), getAll: async () => ({ data: [] }), getVolume: async () => ({ data: [] }) },
}));
const mockRows = jest.fn();
jest.mock('../../../api/workoutBuilderApi', () => ({
  workoutBuilderApi: { listMyAssignments: async () => mockRows(), getMyAssignment: async (id: string) => ({ data: mockRows().find((r: { id: string }) => r.id === id) }) },
}));
jest.mock('../../../hooks/useExerciseNames', () => ({ useExerciseNames: () => ({ names: { squat: 'Back squat' }, loading: false }) }));
jest.mock('../../../components/workout/WorkoutSyncCards', () => () => null);
jest.mock('../../../components/FadeInView', () => ({ children }: { children: React.ReactNode }) => children);
jest.mock('../../../components/tour/TourTip', () => () => null);
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(), lightImpact: jest.fn() } }));
jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_400Regular_Italic: 1, CormorantGaramond_500Medium_Italic: 2, useFonts: () => [true] }));

import { QueryClientProvider } from '@tanstack/react-query';
import { clearUserCache, setUserCache } from '../../../lib/userCache';
import { queryClient } from '../../../services/queryClient';
import { saveActiveWorkoutSession } from '../../../storage/activeWorkoutSession';
import { lightTokens } from '../../../theme/tokens';
import { buildActiveWorkoutExercises } from '../../../utils/workout/buildActiveWorkout';
import { routineSessionExercises } from '../../../utils/workout/workoutLogging';
import OwnWorkoutScreen from '../own/OwnWorkoutScreen';
import WorkoutAssignmentDetailScreen from '../WorkoutAssignmentDetailScreen';
import WorkoutScreen from '../WorkoutScreen';

const LINE = 'Start once your physician gives you the OK.';
const OK = 'I have the OK';
const YES = { answers: { P1: 'no', P2: 'yes', P3: 'no' }, completed: true };
const NO = { answers: { P1: 'no', P2: 'no', P3: 'no' }, completed: true };
const secure = (SecureStore as unknown as { __store: Map<string, string> }).__store;
const exercises = [{ exercise_external_id: 'squat', order: 1, sets: 3, reps_or_duration_seconds: 8, unit: 'reps', weight_lbs: 35, rest_seconds: 60, superset_group_id: null, notes: null }];
const day = (id: string, date: string, name: string) => ({
  id, workout_plan_id: `p-${id}`, client_id: 'client-a', assigned_by_coach_id: 'sam', scheduled_for: `${date}T00:00:00.000Z`, completed_at: null, skipped_at: null,
  post_rpe: null, post_notes: null, snapshot_source: true, roman_adjusted_sets: [], snapshot: { plan_name: name, plan_type: 'strength' },
  workout_plan: { id: `p-${id}`, name, type: 'strength', duration_estimate_minutes: 40, exercises: [] }, exercises,
});
const MISSED = day('mon', '2026-11-23', 'Session A');
const TODAY = day('wed', '2026-11-25', 'Session B');

const settle = () => act(async () => { await jest.advanceTimersByTimeAsync(50); });
const open = async (...pages: React.ReactElement[]) => {
  await render(<QueryClientProvider client={queryClient}>{pages.map((page, i) => <React.Fragment key={i}>{page}</React.Fragment>)}</QueryClientProvider>);
  await settle();
};
const train = (...rows: unknown[]) => { mockRows.mockReturnValue(rows); return open(<WorkoutScreen />); };
const press = async (testID: string) => { await act(async () => { fireEvent.press(screen.getByTestId(testID)); jest.setSystemTime(Date.now() + 600); }); await settle(); };
const fill = (testID: string) => StyleSheet.flatten(screen.getByTestId(testID).props.style).backgroundColor;
/** The dark page's button (line-button) draws its outline beside itself. */
const outlined = () => screen.queryByTestId('line-edge') !== null;
const asks = () => [screen.queryAllByText(LINE).length, screen.queryAllByText(OK).length];

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date('2026-11-25T12:00:00') });
  mockNavigate.mockReset();
  mockState.mockReset().mockResolvedValue(YES);
  mockParams = {};
  secure.clear();
  queryClient.clear();
  await AsyncStorage.clear();
});
afterEach(async () => { await cleanup(); queryClient.clear(); jest.useRealTimers(); });

it("Train: the day's workout has the line, the outline and the way out, once on the page, and still starts", async () => {
  await train(TODAY);
  expect(asks()).toEqual([1, 1]);
  expect(screen.getByTestId('train-physician-line')).toBeTruthy();
  expect(fill('train-start')).toBe('transparent');
  await press('train-start');
  expect(mockNavigate).toHaveBeenCalledWith('WorkoutAssignmentDetail', { assignmentId: 'wed' });
  await press('train-physician-ok');
  expect(asks()).toEqual([0, 0]);
  expect(fill('train-start')).toBe(lightTokens.accent);
  expect(secure.get('physician_ok_by') ?? [...secure.values()].join()).toContain('client-a');
});

it('Train without a workout of the coach: the own workout has them, and writing down what was done stays as it is', async () => {
  await train();
  expect(screen.getByTestId('own-physician-line')).toBeTruthy();
  expect(asks()).toEqual([1, 1]);
  expect(fill('own-start')).toBe('transparent');
  await press('own-start');
  expect(mockNavigate).toHaveBeenCalledWith('OwnWorkout', expect.objectContaining({ live: true }));
});

it('Train on a day with only a later workout: the quiet way to an own workout has the line', async () => {
  await train(day('fri', '2026-11-27', 'Session C'));
  expect(screen.getByTestId('own-physician-line')).toBeTruthy();
  expect(asks()).toEqual([1, 1]);
});

it('the missed day, which "Log it" opens, has the line too', async () => {
  await train(MISSED, TODAY);
  expect(screen.getByTestId('missed-physician-line')).toBeTruthy();
  expect(screen.getByTestId('train-physician-line')).toBeTruthy();
  await press('missed-physician-ok');
  expect(asks()).toEqual([0, 0]);
});

it('the page before the workout has them; the OK said there is known on Train at once, and is asked for no more', async () => {
  mockRows.mockReturnValue([TODAY]);
  mockParams = { assignmentId: 'wed' };
  await open(<WorkoutScreen />, <WorkoutAssignmentDetailScreen />);
  expect(screen.getByTestId('line-physician-line')).toBeTruthy();
  expect(screen.getByTestId('train-physician-line')).toBeTruthy();
  expect(outlined()).toBe(true);
  expect(mockState).toHaveBeenCalledTimes(1);
  await press('line-button');
  expect(mockNavigate).toHaveBeenCalledWith('WorkoutTab', expect.objectContaining({ screen: 'ActiveWorkout' }));
  await press('line-physician-ok');
  expect(asks()).toEqual([0, 0]);
  expect(outlined()).toBe(false);
  expect(fill('train-start')).toBe(lightTokens.accent);
  await cleanup();
  await open(<WorkoutScreen />);
  expect(asks()).toEqual([0, 0]);
});

it('an own workout of before: "Do this again" has them', async () => {
  const rounds = [{ x: 'Push-up', n: 8, lb: null }];
  mockParams = { live: false, past: [], open: { key: 'k', id: 'w1', day: '2026-11-20', savedAt: null, live: false, from: null, min: 20, rounds, words: '' } };
  await open(<OwnWorkoutScreen />);
  expect(screen.getByTestId('own-again-physician-line')).toBeTruthy();
  expect(outlined()).toBe(true);
});

it('a workout under way goes on without the line, as on Home', async () => {
  const exercisesJson = JSON.stringify(buildActiveWorkoutExercises({ exercises } as never));
  await saveActiveWorkoutSession('client-a', {
    startedAtMs: Date.now() - 60_000, routineName: 'Session B', assignmentId: 'wed', exercisesJson, idempotencyKey: 'one', workoutNotes: '',
    sessionExercises: routineSessionExercises(exercisesJson).map((e) => ({ ...e, sets: e.sets.map((set) => ({ ...set, completed: true })) })),
  } as never);
  await train(TODAY);
  expect(screen.getByText('Resume workout')).toBeTruthy();
  expect(asks()).toEqual([0, 0]);
  expect(fill('train-start')).toBe(lightTokens.accent);
});

it('a no to all health questions: no line, the full green button', async () => {
  mockState.mockResolvedValue(NO);
  await train(MISSED, TODAY);
  expect(asks()).toEqual([0, 0]);
  expect(fill('train-start')).toBe(lightTokens.accent);
});

it('the health answers did not load: in outline without the line, asked for again by itself', async () => {
  mockState.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(YES);
  await train(TODAY);
  expect(asks()).toEqual([0, 0]);
  expect(fill('train-start')).toBe('transparent');
  await act(async () => { await jest.advanceTimersByTimeAsync(5_100); });
  expect(asks()).toEqual([1, 1]);
});

// OK-SEND: the OK goes to the server too. Whatever comes of it, every page is drawn as by the version that sent nothing.
it('the OK on its way to the server changes no page: the same picture when it is sent, refused, unanswered or not sent at all', async () => {
  const pictures = async (sends: boolean, server: () => Promise<unknown>) => {
    await cleanup();
    secure.clear();
    await clearUserCache();
    mockPost.mockReset().mockImplementation(server);
    if (sends) {
      await setUserCache({ id: 'client-a', email: 'a@example.test' });
      secure.set('supabase_token', 'made-up');
    }
    mockRows.mockReturnValue([MISSED, TODAY]);
    mockParams = { assignmentId: 'wed' };
    const seen: string[] = [];
    // All of every element that can differ in the picture or for a screen reader; not React's own objects (an icon's context).
    const look = () => seen.push(JSON.stringify(screen.toJSON(), (key, value) => (key === 'Provider' || key === 'Consumer' || key.startsWith('_') ? undefined : value)));
    jest.setSystemTime(new Date('2026-11-25T12:00:00'));
    await open(<WorkoutScreen />, <WorkoutAssignmentDetailScreen />);
    look();
    await press('line-physician-ok');
    look();
    await cleanup();
    await open(<WorkoutScreen />, <WorkoutAssignmentDetailScreen />);
    look();
    return { seen, sent: mockPost.mock.calls.map(([url]) => url) };
  };
  const nobody = { sends: false, server: async () => ({ data: {} }) };
  const before = await pictures(nobody.sends, nobody.server);
  expect(before.sent).toEqual([]);
  expect(before.seen[0]).toContain(LINE);
  expect(before.seen[1]).not.toContain(LINE);
  const URL = '/me/onboarding/physician-ok';
  const sent = await pictures(true, async () => ({ data: { physician_ok_at: '2026-11-25T12:00:00.000Z' } }));
  const noRoute = await pictures(true, async () => { throw Object.assign(new Error('404'), { response: { status: 404 } }); });
  const noSignal = await pictures(true, async () => { throw new Error('Network Error'); });
  expect([sent.sent, noRoute.sent, noSignal.sent]).toEqual([[URL], [URL], [URL, URL]]);
  for (const other of [sent, noRoute, noSignal]) expect(other.seen).toEqual(before.seen);
});

// PHYSICIAN-OFFLINE: a workout starts without a signal too. The phone keeps the last known answer, waits or does not wait, and nothing else.
describe('started anew without a signal', () => {
  const offline = () => mockState.mockRejectedValue(new Error('offline'));
  /** The app is closed and opened again. */
  const startAnew = async (...pages: React.ReactElement[]) => { await cleanup(); await open(...(pages.length ? pages : [<WorkoutScreen key="train" />])); };
  const waited = async () => { await train(TODAY); expect(asks()).toEqual([1, 1]); };
  afterEach(() => { mockUser.id = 'client-a'; jest.restoreAllMocks(); });

  it('a client who waits reads the same line on Train and on the page before the workout; no health answer is on the phone', async () => {
    await waited();
    expect([...secure]).toEqual([['physician_last', 'waits:client-a']]);
    offline();
    mockParams = { assignmentId: 'wed' };
    await startAnew(<WorkoutScreen />, <WorkoutAssignmentDetailScreen />);
    expect(screen.getByTestId('train-physician-line')).toBeTruthy();
    expect(screen.getByTestId('line-physician-line')).toBeTruthy();
    expect(asks()).toEqual([2, 2]);
    expect(fill('train-start')).toBe('transparent');
    expect(outlined()).toBe(true);
  });

  it('a client who need not wait has the full green button', async () => {
    mockState.mockResolvedValue(NO);
    await train(TODAY);
    offline();
    await startAnew();
    expect(asks()).toEqual([0, 0]);
    expect(fill('train-start')).toBe(lightTokens.accent);
  });

  it('the server is asked on, and its other answer takes the line away for good', async () => {
    await waited();
    offline();
    await startAnew();
    expect(asks()).toEqual([1, 1]);
    mockState.mockResolvedValue(NO);
    await act(async () => { await jest.advanceTimersByTimeAsync(5_100); });
    expect(asks()).toEqual([0, 0]);
    offline();
    await startAnew();
    expect(asks()).toEqual([0, 0]);
    expect(fill('train-start')).toBe(lightTokens.accent);
  });

  it('"I have the OK" said without a signal takes it away, also when the phone cannot keep the OK, and a late answer does not bring it back', async () => {
    await waited();
    let late: (state: unknown) => void = () => undefined;
    mockState.mockReturnValue(new Promise((done) => { late = done; }));
    await startAnew();
    jest.spyOn(SecureStore, 'setItemAsync').mockRejectedValue(new Error('full'));
    await press('train-physician-ok');
    jest.restoreAllMocks();
    await act(async () => { late(YES); });
    await settle();
    expect(asks()).toEqual([0, 0]);
    expect([...secure]).toEqual([]);
  });

  it('another account on the same phone never sees it', async () => {
    await waited();
    offline();
    mockUser.id = 'client-b';
    await startAnew();
    expect(asks()).toEqual([0, 0]);
    expect(fill('train-start')).toBe('transparent'); // nothing is known of this client: as before
  });

  it('a store that cannot be read does not stop the page: without a signal as before, with one the line stands', async () => {
    await waited();
    offline();
    jest.spyOn(SecureStore, 'getItemAsync').mockRejectedValue(new Error('unreadable'));
    jest.spyOn(SecureStore, 'setItemAsync').mockRejectedValue(new Error('unreadable'));
    await startAnew();
    expect(asks()).toEqual([0, 0]);
    expect(fill('train-start')).toBe('transparent');
    mockState.mockResolvedValue(YES);
    await act(async () => { await jest.advanceTimersByTimeAsync(5_100); });
    expect(asks()).toEqual([1, 1]);
  });
});
