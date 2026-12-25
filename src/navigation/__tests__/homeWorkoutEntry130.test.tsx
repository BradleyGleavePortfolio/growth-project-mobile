// B1 / B-524-SOL-129-1: keep the lazy tab roots below Home's workout targets.
// Real ClientNavigator, Home, assignment detail and ActiveWorkout; other leaves are shallow.
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { Alert, Text } from 'react-native';
import {
  createNavigationContainerRef,
  NavigationContainer,
  type ParamListBase,
} from '@react-navigation/native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { loadActiveWorkoutSession, saveActiveWorkoutSession } from '../../storage/activeWorkoutSession';
import { getTodayString } from '../../utils/date';
import type { EntitlementStatus } from '../../entitlements/EntitlementProvider';

const mockUser = { id: 'home-entry-client', role: 'client', coach_id: 'coach', profile: {} };
const mockAssignments = jest.fn();
const mockAssignment = {
  id: 'pending-assignment', completed_at: null, post_rpe: null,
  workout_plan: {
    id: 'plan-130', name: 'Foundations', type: 'strength', duration_estimate_minutes: 30,
    exercises: [{
      id: 'prescribed-push', exercise_external_id: 'push', order: 1, sets: 3,
      reps_or_duration_seconds: 8, weight_lbs: null, rest_seconds: 60, notes: null,
    }],
  },
};
let mockDetail: unknown = mockAssignment;
const mockDay = {
  foodLogs: [], dailyTotals: {}, waterOz: 0, isLoading: false, loadError: null,
  selectedDate: getTodayString(), hasLoadedDay: true,
  loadDayData: jest.fn(), loadProfile: jest.fn(),
};
const mockEntitlement = {
  entitlementActive: true,
  confirmedActive: true,
  status: 'active' as EntitlementStatus,
};
jest.mock('../../entitlements/EntitlementProvider', () => ({
  useEntitlement: () => mockEntitlement,
}));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../config/featureFlags', () => ({
  featureFlags: { clientCalendar: true, communityTab: true, romanChat: false },
}));
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: undefined }) }));
jest.mock('../../hooks/useMacroTargets', () => ({ useMacroTargets: () => null }));
jest.mock('../../hooks/useAiWithdrawalDrain', () => ({ useAiWithdrawalDrain: () => {} }));
jest.mock('../../hooks/useCommunity', () => ({ useCommunityBadge: () => ({ total: 0 }) }));
const mockSend = jest.fn();
jest.mock('../../hooks/useApi', () => ({ useCreateWorkout: () => ({ mutate: mockSend }) }));
jest.mock('../../hooks/useWorkoutBuilder', () => ({
  useMyWorkoutAssignment: () => ({
    data: mockDetail, isLoading: false, isError: false, isRefetching: false, refetch: jest.fn(),
  }),
}));
jest.mock('../../hooks/useExerciseNames', () => ({
  useExerciseNames: () => ({ names: { push: 'Push-up' }, loading: false }),
}));
jest.mock('../../store/clientStore', () => ({ useClientStore: () => mockDay }));
jest.mock('../../macros/macroDisplayStore', () => ({ useMacroDisplayMode: () => 'full' }));
let mockDone: unknown[] = [];
jest.mock('../../services/api', () => ({ workoutApi: { getAll: async () => ({ data: mockDone }) } }));
jest.mock('../../api/workoutBuilderApi', () => ({
  workoutBuilderApi: { listMyAssignments: () => mockAssignments(), completeMyAssignment: jest.fn() },
}));
jest.mock('../../db/workoutDb', () => ({ getAllExercises: async () => [] }));
jest.mock('../../offline', () => ({
  queueWorkout: jest.fn(), settleQueuedWorkout: jest.fn(),
  releaseQueuedWorkout: jest.fn(), triggerSync: jest.fn(),
}));
jest.mock('../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../lib/profileCompletion', () => ({
  getProfileCompletion: () => ({ isComplete: true, missing: [], percentComplete: 100 }),
  summarizeMissing: () => '',
}));
jest.mock('../../components/tutorial/TutorialHost', () => ({ children }: { children: React.ReactNode }) => children);
jest.mock('../../entitlements/withProtectedScreen', () => ({ withProtectedScreen: (screen: unknown) => screen }));
jest.mock('../../components/community/CommunityTermsGate', () => ({ withCommunityTerms: (screen: unknown) => screen }));
jest.mock('../../components/community/UnreadBadge', () => () => null);
jest.mock('../../entitlements/dunning/UpdateCardScreen', () => function UpdateCard() { return null; });
jest.mock('../../entitlements/dunning/DunningBanner', () => ({ DunningBanner: () => null }));
jest.mock('../../components/home/HomeHeaderActions', () => () => null);
jest.mock('../../components/home/HolisticInsightsTile', () => () => null);
jest.mock('../../components/home/PushPermissionCard', () => () => null);
jest.mock('../../components/home/CoachIntroductionBanner', () => () => null);
jest.mock('../../components/home/FullMacrosIntroCard', () => () => null);
jest.mock('../../components/coachless/CoachlessHomeSlot', () => () => null);
jest.mock('../../components/tutorial/TutorialHomeSlot', () => () => null);
jest.mock('../../components/PendingInviteBanner', () => () => null);
jest.mock('../../ui/haptics/haptics.service', () => ({
  HapticService: {
    selection: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(),
    heavyImpact: jest.fn(), warning: jest.fn(), success: jest.fn(), error: jest.fn(),
  },
}));

const navSource = fs.readFileSync(path.join(__dirname, '..', 'ClientNavigator.tsx'), 'utf8');
for (const match of navSource.matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
  const modulePath = match[1];
  if (['/HomeScreen', '/ActiveWorkoutScreen', '/WorkoutAssignmentDetailScreen']
    .some((screen) => modulePath.endsWith(screen))) continue;
  jest.doMock(`../${modulePath}`, () => ({
    __esModule: true, default: function LeafScreen() { return <Text>{modulePath}</Text>; },
  }));
}
jest.doMock('../CommunityNavigator', () => ({
  __esModule: true, default: function Community() { return null; },
}));
const ClientNavigator = require('../ClientNavigator').default;

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  mockAssignments.mockResolvedValue([]);
  mockDetail = mockAssignment;
  mockDone = [];
  Object.assign(mockEntitlement, { entitlementActive: true, confirmedActive: true, status: 'active' });
});

// B1 (owner ruling 10-08 23:5x): no client is locked out of basic functions,
// so a coached client without a package goes from Home straight into Food.
it('inactive Home → Log a meal opens Food with no View access detour or gate', async () => {
  Object.assign(mockEntitlement, { entitlementActive: false, confirmedActive: false, status: 'inactive' });
  const view = await render(<NavigationContainer><ClientNavigator /></NavigationContainer>);
  await fireEvent.press(await view.findByLabelText('Log a meal'));
  expect(await view.findByText('../screens/client/LogScreen')).toBeTruthy();
  expect(view.queryByLabelText('View access')).toBeNull();
  expect(view.queryByText('Choose a Plan')).toBeNull();
  expect(mockAssignments).toHaveBeenCalled();
});

it('Resume → discard the untouched session by leaving → Train opens the workout list', async () => {
  // Main removed the separate Discard action: Leave releases an untouched session.
  // Exercise the real replacement handler rather than inventing a discarded UI path.
  await saveActiveWorkoutSession(mockUser.id, {
    routineName: 'Saved strength', exercisesJson: '[]', sessionExercises: [],
    startedAtMs: Date.now(), assignmentId: 'saved-assignment', idempotencyKey: 'saved-key',
  });
  const navigation = createNavigationContainerRef<ParamListBase>();
  const view = await render(<NavigationContainer ref={navigation}><ClientNavigator /></NavigationContainer>);
  expect(navigation.getRootState().routes.find((route) => route.name === 'WorkoutTab')?.state).toBeUndefined();

  await fireEvent.press(await view.findByLabelText('Resume workout'));
  expect(await view.findByTestId('live-set-count')).toBeTruthy(); // FR-917R3: C1 v2 header, no workout name
  await fireEvent.press(await view.findByLabelText('Leave workout'));
  await waitFor(async () => expect(await loadActiveWorkoutSession(mockUser.id)).toBeNull());
  await fireEvent.press(view.getByLabelText('Train'));

  await waitFor(() => expect(
    navigation.getRootState().routes.find((route) => route.name === 'WorkoutTab')?.state?.routes.map((route) => route.name),
  ).toEqual(['WorkoutMain']));
  expect(await view.findByText('../screens/client/WorkoutScreen')).toBeTruthy();
  expect(view.queryByLabelText('Leave workout')).toBeNull();
});

it('Start → Back → You retains the unopened You menu below the assignment', async () => {
  mockAssignments.mockResolvedValue([
    { id: 'pending-assignment', completed_at: null, workout_plan: { name: 'Foundations' } },
  ]);
  const navigation = createNavigationContainerRef<ParamListBase>();
  const view = await render(<NavigationContainer ref={navigation}><ClientNavigator /></NavigationContainer>);
  expect(navigation.getRootState().routes.find((route) => route.name === 'MoreTab')?.state).toBeUndefined();

  await fireEvent.press(await view.findByLabelText('Start Foundations'));
  expect(await view.findByTestId('assignment-start')).toBeTruthy();
  await act(async () => navigation.goBack()); // Native Back/gesture uses this same router action.
  await fireEvent.press(view.getByLabelText('Profile and more'));

  await waitFor(() => expect(
    navigation.getRootState().routes.find((route) => route.name === 'MoreTab')?.state?.routes.map((route) => route.name),
  ).toEqual(['MoreIndex']));
  expect(await view.findByText('../screens/client/MoreScreen')).toBeTruthy();
  expect(view.queryByTestId('assignment-start')).toBeNull();
});

it('K3FIX-SNAPSHOT: Home names the frozen workout, not a later rename of the plan', async () => {
  mockAssignments.mockResolvedValue([{ id: 'pending-assignment', completed_at: null,
    workout_plan: { name: 'Foundations v2' }, snapshot: { plan_name: 'Foundations' } }]);
  const view = await render(<NavigationContainer><ClientNavigator /></NavigationContainer>);
  expect(await view.findByLabelText('Start Foundations')).toBeTruthy();
  expect(view.queryByLabelText('Start Foundations v2')).toBeNull();
});

it('Home Start → real assignment Start → Leave → Train opens the workout list', async () => {
  mockAssignments.mockResolvedValue([mockAssignment]);
  const navigation = createNavigationContainerRef<ParamListBase>();
  const view = await render(<NavigationContainer ref={navigation}><ClientNavigator /></NavigationContainer>);
  expect(navigation.getRootState().routes.find((route) => route.name === 'WorkoutTab')?.state).toBeUndefined();

  await fireEvent.press(await view.findByLabelText('Start Foundations'));
  await fireEvent.press(await view.findByTestId('assignment-start'));
  expect(await view.findByText('Push-up')).toBeTruthy();
  await fireEvent.press(view.getByLabelText('Leave workout'));
  await waitFor(async () => expect(await loadActiveWorkoutSession(mockUser.id)).toBeNull());
  await fireEvent.press(view.getByLabelText('Train'));

  await waitFor(() => expect(
    navigation.getRootState().routes.find((route) => route.name === 'WorkoutTab')?.state?.routes.map((route) => route.name),
  ).toEqual(['WorkoutMain']));
  expect(await view.findByText('../screens/client/WorkoutScreen')).toBeTruthy();
  expect(view.queryByLabelText('Leave workout')).toBeNull();
});

// BACK-TO-ORIGIN-M: the page closes behind its workout, so no tab is left on a Start of a workout that is done by then.
it.each(['Home', 'CalendarTab', 'MoreTab'])('Start on the page opened in %s: the logger opens over Train, and that tab is on its first page again', async (tab) => {
  const navigation = createNavigationContainerRef<ParamListBase>();
  const view = await render(<NavigationContainer ref={navigation}><ClientNavigator /></NavigationContainer>);
  const stackOf = (name: string) => navigation.getRootState().routes.find((route) => route.name === name)?.state?.routes.map((route) => route.name);
  await act(async () => { navigation.navigate(tab, { screen: 'WorkoutAssignmentDetail', params: { assignmentId: 'pending-assignment' }, initial: false }); });
  expect(stackOf(tab)).toHaveLength(2);
  await fireEvent.press(await view.findByTestId('assignment-start'));
  expect(await view.findByLabelText('Leave workout')).toBeTruthy();
  expect(stackOf('WorkoutTab')).toEqual(['WorkoutMain', 'ActiveWorkout']);
  expect(stackOf(tab)).toEqual([{ Home: 'HomeMain', CalendarTab: 'CalendarHome', MoreTab: 'MoreIndex' }[tab]]);
});

describe('CLIENT-FRESH-READ-M: the logger stands open under Train, and the coach changes the day', () => {
  const push = mockAssignment.workout_plan.exercises[0];
  const dayOf = (sets: number) => ({ ...mockAssignment, workout_plan: { ...mockAssignment.workout_plan, exercises: [{ ...push, sets }] } });
  const coachHas = (sets: number) => { mockDetail = dayOf(sets); mockAssignments.mockResolvedValue([mockDetail]); };
  const saved = async () => (await loadActiveWorkoutSession(mockUser.id))?.session;
  const navigation = createNavigationContainerRef<ParamListBase>();
  /** The day with three sets is opened from Home, and left by the Home tab while the coach makes it `sets`. */
  const openAndLeave = async (sets: number, note = '') => {
    coachHas(3);
    const view = await render(<NavigationContainer ref={navigation}><ClientNavigator /></NavigationContainer>);
    await fireEvent.press(await view.findByLabelText('Start Foundations'));
    await fireEvent.press(await view.findByTestId('assignment-start'));
    expect(await view.findByLabelText('0 of 3 sets done')).toBeTruthy();
    if (note) await fireEvent.changeText(view.getByLabelText('Workout notes'), note);
    await waitFor(async () => expect((await saved())?.workoutNotes).toBe(note), { timeout: 3000 });
    coachHas(sets);
    await fireEvent.press(view.getByLabelText('Home'));
    return view;
  };
  const setsSaved = async () => {
    const s = await saved();
    return { began: JSON.parse(s?.exercisesJson ?? '[]').map((e: { sets: number }) => e.sets), rows: s?.sessionExercises.map((e) => e.sets.length) };
  };
  /** To the page and its button, as from Home or the Calendar. */
  const pressOnPage = async (view: Awaited<ReturnType<typeof render>>, label: string) => {
    await act(async () => { navigation.navigate('MoreTab', { screen: 'WorkoutAssignmentDetail', initial: false, params: { assignmentId: 'pending-assignment' } }); });
    const button = await view.findByTestId('assignment-start');
    await waitFor(() => expect(button.props.accessibilityLabel).toBe(label));
    await fireEvent.press(view.getByTestId('assignment-start'));
  };

  it('nothing entered: Home offers the day again, and Start brings the new exercises on a new clock and a new send key', async () => {
    const view = await openAndLeave(2);
    const { startedAtMs: before = 0, idempotencyKey: key } = (await saved()) ?? {};
    expect(key).toBeTruthy();
    expect(await view.findByLabelText('Start Foundations')).toBeTruthy();
    expect(view.queryByLabelText('Resume workout')).toBeNull();
    await pressOnPage(view, 'Start workout');
    expect(await view.findByLabelText('0 of 2 sets done')).toBeTruthy();
    await waitFor(async () => expect(await setsSaved()).toEqual({ began: [2], rows: [2] }), { timeout: 3000 });
    expect((await saved())?.startedAtMs).toBeGreaterThan(before);
    expect((await saved())?.idempotencyKey).toBeTruthy();
    expect((await saved())?.idempotencyKey).not.toBe(key);
  });

  it('nothing entered, opened for Monday: a Start of the day itself drops the missed day', async () => {
    const view = await openAndLeave(2);
    const exercises = (await saved())?.exercisesJson;
    const params = { routineName: 'Foundations', exercises, assignmentId: 'pending-assignment', logDay: '2026-11-23' };
    await act(async () => { navigation.navigate('WorkoutTab', { screen: 'ActiveWorkout', initial: false, params }); });
    await waitFor(async () => expect((await saved())?.logDay).toBe('2026-11-23'), { timeout: 3000 });
    await pressOnPage(view, 'Start workout');
    expect(await view.findByLabelText('0 of 2 sets done')).toBeTruthy();
    await waitFor(async () => expect(await setsSaved()).toEqual({ began: [2], rows: [2] }), { timeout: 3000 });
    expect((await saved())?.logDay).toBeUndefined();
  });

  it('while Finish is being sent a Start changes nothing: the same workout is sent, and kept if it was not', async () => {
    const view = await openAndLeave(2, 'Knee felt fine');
    const before = await saved();
    await pressOnPage(view, 'Resume workout');
    await fireEvent.press((await view.findAllByLabelText(/mark set 1 done$/i))[0]);
    const ask = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await fireEvent.press(view.getByLabelText('Finish workout'));
    await act(async () => { ask.mock.calls[0][2]?.find((b) => b.text === 'Finish')?.onPress?.(); });
    await waitFor(() => expect(mockSend).toHaveBeenCalledTimes(1));
    await act(async () => { navigation.navigate('WorkoutTab', { screen: 'ActiveWorkout', initial: false, params: { routineName: 'Leg day', exercises: '[]', assignmentId: 'other' } }); });
    expect(view.getByText('Push-up')).toBeTruthy();
    const [sent, answer] = mockSend.mock.calls[0];
    expect(sent).toMatchObject({ workout_name: 'Foundations', notes: 'Knee felt fine' });
    await act(async () => { answer.onError(new Error('no connection')); });
    await waitFor(async () => expect((await saved())?.sessionExercises[0].sets.map((s) => s.completed)).toEqual([true, false, false]), { timeout: 3000 });
    expect(await saved()).toMatchObject({ routineName: 'Foundations', assignmentId: 'pending-assignment', exercisesJson: before?.exercisesJson, startedAtMs: before?.startedAtMs });
    ask.mockRestore();
  });

  it('nothing entered and nothing changed: Home resumes it in one tap, with the clock running on', async () => {
    const view = await openAndLeave(3);
    const before = await saved();
    await fireEvent.press(await view.findByLabelText('Resume workout'));
    expect(await view.findByLabelText('0 of 3 sets done')).toBeTruthy();
    expect(await saved()).toMatchObject({ startedAtMs: before?.startedAtMs, idempotencyKey: before?.idempotencyKey });
  });

  it('something entered: Resume opens the exercises it began with, also the second time', async () => {
    const view = await openAndLeave(2, 'Knee felt fine');
    for (let time = 0; time < 2; time += 1) {
      await pressOnPage(view, 'Resume workout');
      expect(await view.findByLabelText('0 of 3 sets done')).toBeTruthy();
      await new Promise((r) => { setTimeout(r, 600); }); // the logger saves half a second after a change
      expect(await setsSaved()).toEqual({ began: [3], rows: [3] });
      await fireEvent.press(view.getByLabelText('Home'));
    }
  });

  it('something entered, then "Log it for Monday": the same workout, on that day', async () => {
    const view = await openAndLeave(3, 'Knee felt fine');
    const began = await saved();
    const params = { routineName: 'Foundations', exercises: began?.exercisesJson, assignmentId: 'pending-assignment', resume: true, logDay: '2026-11-23' };
    await act(async () => { navigation.navigate('WorkoutTab', { screen: 'ActiveWorkout', initial: false, params }); });
    await fireEvent.changeText(await view.findByLabelText('Workout notes'), 'Knee felt fine.');
    await waitFor(async () => expect((await saved())?.workoutNotes).toBe('Knee felt fine.'), { timeout: 3000 });
    expect(await saved()).toMatchObject({ logDay: '2026-11-23', startedAtMs: began?.startedAtMs, idempotencyKey: began?.idempotencyKey });
  });

  it('something entered: another workout never takes its sets, its name or its day', async () => {
    const view = await openAndLeave(2, 'Knee felt fine');
    const before = await saved();
    await act(async () => { navigation.navigate('WorkoutTab', { screen: 'ActiveWorkout', initial: false, params: { routineName: 'Quick workout', exercises: '[]' } }); });
    expect(await view.findByLabelText('0 of 3 sets done')).toBeTruthy();
    await act(async () => { await new Promise((r) => { setTimeout(r, 600); }); });
    expect(await saved()).toMatchObject({
      routineName: 'Foundations', assignmentId: 'pending-assignment', exercisesJson: before?.exercisesJson, workoutNotes: 'Knee felt fine',
    });
  });
});

// BACK-TO-ORIGIN-M-2.
type Nav = ReturnType<typeof createNavigationContainerRef<ParamListBase>>;
const pages = (navigation: Nav, tab: string) =>
  navigation.getRootState().routes.find((route) => route.name === tab)?.state?.routes.map((route) => route.name);
const app = async () => {
  const navigation = createNavigationContainerRef<ParamListBase>();
  const view = await render(<NavigationContainer ref={navigation}><ClientNavigator /></NavigationContainer>);
  const go = (to: string, params?: object) => act(async () => { navigation.navigate(to, params); });
  return { navigation, view, go };
};
const PAGE = { screen: 'WorkoutAssignmentDetail', params: { assignmentId: 'pending-assignment' }, initial: false };

describe('"Open Train" on Home, when the workout of today is done', () => {
  const openTrain = async (left?: object) => {
    mockDone = [{ id: 'w1', date: getTodayString(), workout_name: 'Foundations' }];
    const { navigation, view, go } = await app();
    if (left) {
      await go('WorkoutTab', { initial: false, ...left });
      await go('Home');
    }
    await fireEvent.press(await view.findByLabelText('Open Train'));
    return { navigation, view };
  };

  it.each<[string, object | undefined]>([
    ['Train was never opened', undefined],
    ['the chat was left open over it', { screen: 'Messages' }],
    ['the page of a workout was left open over it', PAGE],
    ['the exercise library was left open over it', { screen: 'ExerciseLibrary' }],
  ])("leads to Train's first page (%s)", async (_name, left) => {
    const { navigation } = await openTrain(left);
    expect(navigation.getCurrentRoute()?.name).toBe('WorkoutMain');
    expect(pages(navigation, 'WorkoutTab')).toEqual(['WorkoutMain']);
  });

  it('leads to the live workout that is open there, which is not closed by it', async () => {
    const params = { routineName: 'Foundations', assignmentId: 'pending-assignment', exercises: '[{"exerciseId":"push","exerciseName":"Push-up","sets":3,"reps":8}]' };
    // Home has not read the saved workout yet: with it Home says "Resume workout".
    const unread = jest.spyOn(jest.requireActual<typeof import('../../storage/activeWorkoutSession')>('../../storage/activeWorkoutSession'), 'loadActiveWorkoutSession').mockResolvedValue(null);
    const { navigation, view } = await openTrain({ screen: 'ActiveWorkout', params });
    unread.mockRestore();
    expect(pages(navigation, 'WorkoutTab')).toEqual(['WorkoutMain', 'ActiveWorkout']);
    expect(navigation.getCurrentRoute()?.name).toBe('ActiveWorkout');
    expect(view.getByLabelText('Leave workout')).toBeTruthy();
  });

  it.each(['RoutineBuilder', 'WorkoutHistoryEdit'])('keeps what is half typed on %s, which has no copy of it anywhere else', async (page) => {
    const { navigation } = await openTrain({ screen: page, params: {} });
    expect(pages(navigation, 'WorkoutTab')).toEqual(['WorkoutMain', page]);
    expect(navigation.getCurrentRoute()?.name).toBe(page);
  });
});

it.each([['Home', ['HomeMain', 'Progress']], ['CalendarTab', ['CalendarHome', 'CalendarBook']], ['MoreTab', ['MoreIndex', 'ClientWorkoutViewer', 'YourWeeks']]])(
  'two taps on Start in one instant close the page of the workout in %s, and nothing under it', async (tab, below) => {
    const { navigation, view, go } = await app();
    await go(tab);
    for (const page of below.slice(1)) await go(tab, { screen: page });
    await go(tab, PAGE);
    const start = await view.findByTestId('assignment-start');
    await act(async () => { fireEvent.press(start); fireEvent.press(start); });
    expect(await view.findByLabelText('Leave workout')).toBeTruthy();
    expect(pages(navigation, tab)).toEqual(below);
    expect(pages(navigation, 'WorkoutTab')).toEqual(['WorkoutMain', 'ActiveWorkout']);
  });

it('Start on the page of a workout that was opened in Train keeps that page under the logger, and Leave leads back to it', async () => {
  const { navigation, view, go } = await app();
  await go('WorkoutTab', PAGE);
  await fireEvent.press(await view.findByTestId('assignment-start'));
  expect(await view.findByLabelText('Leave workout')).toBeTruthy();
  expect(pages(navigation, 'WorkoutTab')).toEqual(['WorkoutMain', 'WorkoutAssignmentDetail', 'ActiveWorkout']);
  await fireEvent.press(view.getByLabelText('Leave workout'));
  await waitFor(() => expect(pages(navigation, 'WorkoutTab')).toEqual(['WorkoutMain', 'WorkoutAssignmentDetail']));
});
