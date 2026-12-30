/**
 * TOUR-STEP5-M: Roman's tour can be finished on the new Home (clientHomeRings).
 *
 * Step 5 ("Your daily targets") waited for the older Home's targets card, which the new Home never draws, so the
 * tour stopped there and only Skip got out. These cases walk the REAL step list (tutorialSteps) over the REAL Home
 * and the REAL overlay. Where the card holds the way out (Begin, Continue, Take me there, Got it) the walk taps it, so
 * taking it away turns the walk red. A gate met on another screen is left by that screen's route (BY_ROUTE) or by the signal
 * of its save (SAVED_ELSEWHERE); the tabs themselves are tapped in navigation/__tests__/tourReopen.test.tsx.
 */
import React from 'react';
import { Dimensions } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { getTodayString } from '../../../utils/date';

let mockRings = true;
jest.mock('../../../config/featureFlags', () => {
  const flags = {
    ...jest.requireActual('../../../config/featureFlags').featureFlags,
    clientTutorial: true, romanChat: true, communityTab: true, clientCalendar: true, c3StyleB: false, consultationOnboarding: false,
  };
  Object.defineProperty(flags, 'clientHomeRings', { get: () => mockRings });
  return { featureFlags: flags };
});
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 20, bottom: 34, left: 0, right: 0 }),
}));
const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  NavigationContext: require('react').createContext(undefined),
  useNavigation: () => ({ navigate: mockNavigate }),
  useFocusEffect: (cb: () => void) => jest.requireActual('react').useEffect(cb, [cb]),
}));
const mockUser: { id: string; name: string; firstName: string; coach_id: string | null; profile: Record<string, unknown> } = {
  id: 'u1', name: 'Maya Hart', firstName: 'Maya', coach_id: 'c1', profile: { workout_days_per_week: 3 },
};
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
const mockTargets = { calories: 1789, protein: 150, carbs: 185, fat: 50 };
let mockHasTargets = true;
let mockChatClosed = false;
jest.mock('../../../hooks/useMacroTargets', () => ({ useMacroTargets: () => (mockHasTargets ? mockTargets : null) }));
jest.mock('../../../hooks/useMacros', () => ({ useCurrentMacrosForSelf: () => ({ data: undefined }) }));
jest.mock('../../../hooks/useClientUnreadCount', () => ({ useClientUnreadCount: () => 0 }));
const mockDay = {
  foodLogs: [], dailyTotals: { calories: 320, protein: 24, carbs: 40, fat: 9 }, waterOz: 8, selectedDate: getTodayString(),
  hasLoadedDay: true, loadDayData: jest.fn(async () => undefined), loadProfile: jest.fn(async () => undefined), isLoading: false,
  loadError: null as string | null, logWater: jest.fn(async () => undefined),
};
jest.mock('../../../store/clientStore', () => ({ useClientStore: Object.assign(() => mockDay, { getState: () => mockDay }) }));
const mockRead = (data: unknown) => ({ data, isSuccess: true, isError: false, refetch: jest.fn() });
jest.mock('../../../hooks/useWearableSamples', () => ({ useWearableSamples: () => mockRead(undefined) }));
jest.mock('../../../hooks/useWearableConnections', () => ({ useWearableConnections: () => mockRead([]) }));
jest.mock('../../../hooks/useDeviceHealthOnOpen', () => ({ useDeviceHealthOnOpen: jest.fn() }));
jest.mock('../../../hooks/useHolisticInsights', () => ({ useHolisticInsights: () => ({ data: undefined }) }));
jest.mock('../../../hooks/useApi', () => ({
  ...jest.requireActual('../../../hooks/useApi'),
  useTodayCheckIn: () => mockRead(null), useWeightHistory: () => mockRead({ logs: [] }),
  useHabits: () => mockRead([]), useHabitLogs: () => mockRead([]),
}));
jest.mock('../../../entitlements/EntitlementProvider', () => ({
  useEntitlement: () => ({ entitlementActive: true, confirmedActive: true, status: 'active' }),
}));
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: async (url: string) => ({
    data: url === '/v1/clients/me/coach' ? { name: 'Sam Carter' } : [],
    headers: mockChatClosed && url === '/messages?limit=1' ? { 'x-conversation-closed': 'blocked_by_them' } : {},
  }) },
  workoutApi: { getAll: async () => ({ data: [] }) },
  usersApi: { updatePushToken: jest.fn(async () => undefined) },
}));
jest.mock('../../../services/pushNotifications', () => ({ registerForPushNotifications: jest.fn(async () => ({ token: null })) }));
jest.mock('expo-notifications', () => ({ getPermissionsAsync: async () => ({ status: 'undetermined', canAskAgain: true }) }));
jest.mock('../../../api/workoutBuilderApi', () => ({ workoutBuilderApi: { listMyAssignments: async () => [] } }));
jest.mock('../../../storage/activeWorkoutSession', () => ({ loadActiveWorkoutSession: async () => null }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../ui/haptics/haptics.service', () => ({
  HapticService: { selection: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(), success: jest.fn(), warning: jest.fn(), error: jest.fn() },
}));
// Home sections with their own reads and tests; the tour's two (TutorialHomeSlot on the older Home, PushPermissionCard) stay real.
jest.mock('../../../components/coachless/CoachlessHomeSlot', () => () => null);
jest.mock('../../../components/home/ProfileNudge', () => () => null);
jest.mock('../../../entitlements/dunning/DunningBanner', () => ({ DunningBanner: () => null }));
jest.mock('../../../components/renewal/RenewalHome', () => () => null);
jest.mock('../../../components/home/HolisticInsightsTile', () => () => null);
jest.mock('../../../components/home/CoachIntroductionBanner', () => () => null);
jest.mock('../../../components/home/FullMacrosIntroCard', () => () => null);
jest.mock('../../../components/PendingInviteBanner', () => () => null);
jest.mock('../../../components/join/FinishJoining', () => () => null);

import HomeScreen from '../HomeScreen';
import TutorialHost from '../../../components/tutorial/TutorialHost';
import { currentGate, currentStep } from '../../../tutorial/tutorialMachine';
import { TUTORIAL_STEPS } from '../../../tutorial/tutorialSteps';
import { __resetTutorialStoreForTests, registerTutorialTarget, setTutorialRoute, startClientTutorial, useTutorialStore } from '../../../tutorial/tutorialStore';
import { loadTutorial, saveTutorial } from '../../../tutorial/tutorialStorage';
import { emitTutorialSignal } from '../../../tutorial/tutorialEvents';
import { queryClient } from '../../../services/queryClient';
import { prefsStorage } from '../../../storage/mmkv';
import { pushPrimerDismissedKey } from '../../../components/home/PushPermissionCard';
import type { OnboardingCompletePayload, TutorialSignal, TutorialState } from '../../../tutorial/types';

const PAYLOAD: OnboardingCompletePayload = {
  macros: { calories: 1789, protein_g: 150, carbs_g: 185, fat_g: 50 },
  program: { id: 'p1', name: 'Foundations', days_per_week: 3, weeks: 4, why: ['You are new to lifting.'] },
  spaces: [],
  coach: { id: 'c1', display_name: 'Sam' },
};
const TABS = ['Home', 'WorkoutTab', 'Log', 'CalendarTab', 'MoreTab', 'CommunityTab'];
/** Where each route of the step list sits (ClientNavigator); a route missing here has no way to reach it. */
const PATHS: Record<string, string[]> = {
  WorkoutMain: ['WorkoutTab', 'WorkoutMain'], WorkoutAssignmentDetail: ['MoreTab', 'WorkoutAssignmentDetail'],
  Log: ['Log'], HomeMain: ['Home', 'HomeMain'], Messages: ['Home', 'Messages'],
};
/** Signals sent by a save on another screen (completionDetection.test); any other one needs a control on Home. */
const SAVED_ELSEWHERE: readonly TutorialSignal[] = ['meal_logged', 'message_sent'];
/** Routes opened by a tab or from the plan card on Train, neither drawn here; any other one needs a control on the card. */
const BY_ROUTE: readonly string[] = ['WorkoutMain', 'WorkoutAssignmentDetail', 'Log', 'HomeMain'];

const tour = () => useTutorialStore.getState().tutorial;
const stepId = () => currentStep(tour())?.id;
const line = () => String(screen.getByTestId('tutorial-line').props.children);
const go = (route: string) => act(async () => {
  const path = PATHS[route];
  if (!path) throw new Error(`The tour waits for ${route}, and this walk knows no way there`);
  setTutorialRoute(path);
});
const app = () => (
  <TutorialHost tabs={TABS} onNavigate={(t) => setTutorialRoute([t.tab, ...(t.screen ? [t.screen] : [])])}>
    <HomeScreen />
  </TutorialHost>
);
const open = async () => {
  await render(app());
  await waitFor(() => expect(useTutorialStore.getState().hydrated).toBe(true));
  await go('HomeMain');
};
/** The "not ready yet" line and then the done line sit over the next beat; a tap puts each away. */
const putAwayLines = async () => {
  for (const id of ['tutorial-notice-continue', 'tutorial-done-line']) {
    const shown = screen.queryByTestId(id);
    if (shown) await fireEvent.press(shown);
  }
};
/** The way out of a targets beat that the screen really offers: the card's button, or the older Home's own card. */
const wayOutOnHome = () => screen.queryByTestId('tutorial-ack') ?? screen.queryByLabelText('How to use these numbers');
const leaveGate = async () => {
  const gate = currentGate(tour());
  if (!gate) throw new Error('No gate to leave');
  if (gate.kind === 'route' && BY_ROUTE.includes(gate.routes[0])) return go(gate.routes[0]);
  if (gate.kind === 'signal' && SAVED_ELSEWHERE.includes(gate.signal)) return act(async () => emitTutorialSignal(gate.signal));
  const out = gate.kind === 'ack' ? screen.queryByLabelText(gate.cta)
    : gate.kind === 'route' ? screen.queryByLabelText('Take me there') : wayOutOnHome();
  expect({ step: stepId(), wayOut: out ? 'on screen' : 'none, only Skip' }).toEqual({ step: stepId(), wayOut: 'on screen' });
  return act(async () => { fireEvent.press(out!); });
};
/** Walks until `stop` (or the end of the tour) and returns the "Step n of 7" labels met on the way. */
const walk = async (stop?: string): Promise<string[]> => {
  const met: string[] = [];
  for (let i = 0; i < 24 && tour().status === 'active'; i++) {
    await putAwayLines();
    if (stop && stepId() === stop && currentGate(tour())?.kind !== 'route') break;
    if (stepId() !== 'complete') {
      const label = String(screen.getByTestId('tutorial-step-count').props.children);
      if (!met.includes(label)) met.push(label);
    }
    await leaveGate();
  }
  return met;
};
const start = (payload: OnboardingCompletePayload = PAYLOAD) => act(async () => { startClientTutorial(payload); });
/** What a phone keeps when the client closed the app on step 5 (or skipped there) before this fix. */
const savedOnStep5 = (over: Partial<TutorialState> = {}, payload: OnboardingCompletePayload | null = PAYLOAD) => saveTutorial('u1', {
  state: {
    version: 3, status: 'active', stepIndex: TUTORIAL_STEPS.findIndex((s) => s.id === 'macros'), gateIndex: 1,
    outcomes: { welcome: 'done', plan: 'done', first_exercise: 'done', first_meal: 'done' },
    startedAt: '2026-12-17T09:00:00.000Z', completedAt: null, updatedAt: '2026-12-17T09:05:00.000Z', ...over,
  },
  payload,
});

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  await prefsStorage.delete(pushPrimerDismissedKey('u1'));
  __resetTutorialStoreForTests();
  mockRings = true; mockHasTargets = true; mockChatClosed = false;
  mockUser.coach_id = 'c1';
  mockNavigate.mockImplementation((name: string) => { if (PATHS[name]) setTutorialRoute(PATHS[name]); });
});

afterEach(async () => {
  await cleanup(); // unmount first, so a cleared cache does not start a new read
  queryClient.clear();
});

describe('the tour on the new Home', () => {
  it('walks all seven steps of the real list and ends on the notification question', async () => {
    await open();
    await start();
    expect(await walk()).toEqual([1, 2, 3, 4, 5, 6].map((n) => `Step ${n} of 7`));
    expect(tour().status).toBe('completed'); // step 7's "Got it"
    expect(tour().outcomes).toMatchObject({ macros: 'done', first_message: 'done', complete: 'done' });
    expect(screen.getByTestId('tutorial-push-priming')).toBeTruthy();
    await act(async () => { fireEvent.press(within(screen.getByTestId('tutorial-push-priming')).getByLabelText('Not now')); });
    expect(screen.queryByTestId('tutorial-overlay')).toBeNull();
  });

  it('walks all seven steps without a coach too', async () => {
    mockUser.coach_id = null;
    await open();
    await start({ ...PAYLOAD, coach: null });
    expect(await walk()).toEqual([1, 2, 3, 4, 5, 6].map((n) => `Step ${n} of 7`));
    expect(tour().status).toBe('completed');
    expect(tour().outcomes).toMatchObject({ macros: 'done', roman: 'done' });
  });

  it('step 5 says only what the new Home shows: the numbers, and no button that is not there', async () => {
    await open();
    await start();
    await walk('macros');
    expect(line()).toBe(
      'Here are your daily numbers: 1,789 calories, 150 grams of protein, 185 grams of carbohydrate and 50 grams of fat. Sam set these for you.',
    );
    expect(screen.queryByLabelText('How to use these numbers')).toBeNull();
    expect(screen.getByLabelText('Continue')).toBeTruthy();
  });

  it('step 5 points at the Calories dial, and only then', async () => {
    await open();
    expect(screen.queryByTestId('home-dial-calories-spot')).toBeNull();
    await start();
    await walk('macros');
    expect(screen.getByTestId('home-dial-calories-spot')).toBeTruthy();
    await leaveGate();
    expect(screen.queryByTestId('home-dial-calories-spot')).toBeNull();
  });

  it('large text on a small phone: the short line is used where the whole one would cover the dial', async () => {
    await open();
    await start();
    await walk('macros');
    const { height } = Dimensions.get('window');
    const dial = { x: 24, y: 158, width: 90, height: 170 };
    await act(async () => registerTutorialTarget('macro-card', dial));
    const room = height - 34 - 64 - 12 - (dial.y + dial.height + 8); // the phone's own bottom, the tab bar, the gap, the spot's edge
    const cardIs = (h: number) => fireEvent(screen.getByTestId('tutorial-card'), 'layout', { nativeEvent: { layout: { height: h } } });
    await cardIs(room);
    expect(line()).toMatch(/^Here are your daily numbers: 1,789 calories/); // it fits under the dial
    await cardIs(room + 1);
    expect(line()).toBe('Your daily numbers live on Home.');
    await cardIs(200); // the shorter card fits, and the line does not flip back
    expect(line()).toBe('Your daily numbers live on Home.');
    expect(screen.getByLabelText('Continue')).toBeTruthy();
  });

  it('large text on a small phone: a screen reader that goes back to the short line hears the whole one', async () => {
    await open();
    await start();
    await walk('macros');
    const label = () => screen.getByTestId('tutorial-line').props.accessibilityLabel;
    const whole = line();
    expect(label()).toBeUndefined(); // the whole line is on the card, and is read as it stands
    await act(async () => registerTutorialTarget('macro-card', { x: 24, y: 158, width: 90, height: 170 }));
    await fireEvent(screen.getByTestId('tutorial-card'), 'layout', { nativeEvent: { layout: { height: 5000 } } });
    expect(line()).toBe('Your daily numbers live on Home.');
    expect(label()).toBe(whole);
    expect(whole).toMatch(/^Here are your daily numbers: 1,789 calories.* Sam set these for you\.$/);
  });

  it('a tap on the Calories dial ends step 5 as well, and still opens Food', async () => {
    await open();
    await start();
    await walk('macros');
    await fireEvent.press(screen.getByTestId('home-dial-calories'));
    expect(mockNavigate).toHaveBeenCalledWith('Log', { screen: 'FoodDay', pop: true });
    expect(tour().outcomes.macros).toBe('done');
    expect(stepId()).toBe('first_message');
  });
});

describe('a client who is not on the usual path', () => {
  it('no targets yet: step 5 says so once, then the tour goes on', async () => {
    mockHasTargets = false;
    await open();
    await start({ ...PAYLOAD, macros: null });
    await walk('first_message');
    expect(tour().outcomes.macros).toBe('pending');
    expect(stepId()).toBe('first_message');
    await walk();
    expect(tour().status).toBe('completed');
  });

  it('a phone already stuck on step 5 is freed when the app opens', async () => {
    await savedOnStep5();
    await open();
    expect(screen.getByTestId('tutorial-step-count').props.children).toBe('Step 5 of 7');
    expect(await walk()).toEqual(['Step 5 of 7', 'Step 6 of 7']);
    expect(tour().status).toBe('completed');
    expect((await loadTutorial('u1'))?.state.status).toBe('completed');
  });

  it('stuck on step 5, offline, and the numbers are not on the phone: a way out, and nothing claimed', async () => {
    mockHasTargets = false;
    await savedOnStep5({}, { ...PAYLOAD, macros: null });
    await open();
    expect(line()).toBe('Your daily numbers live on Home.');
    await leaveGate();
    expect(stepId()).toBe('first_message');
    expect(screen.queryByText('You know your numbers now.')).toBeNull();
    await walk('complete');
    expect(line()).not.toMatch(/numbers/);
  });

  it('skipped on step 5: it stays skipped, Home offers nothing, and "Show the tips again" leads to the end', async () => {
    await savedOnStep5({ status: 'paused' });
    await open();
    expect(screen.queryByTestId('tutorial-overlay')).toBeNull();
    // Home's own notification card is free again after a Skip; one notice at a time, so it goes first.
    await fireEvent.press(await screen.findByLabelText('Not now'));
    expect(screen.queryByText(/tour/i)).toBeNull(); // #203-E165: no line that brings it back
    await act(async () => { startClientTutorial(null, { restart: true }); }); // the row in Settings
    expect(await walk()).toEqual([1, 2, 3, 4, 5, 6].map((n) => `Step ${n} of 7`));
    expect(tour().status).toBe('completed');
  });

  it('the coaching chat is closed (either person blocked the other): the coach step leaves by itself, as Later', async () => {
    mockChatClosed = true;
    await open();
    await start();
    await walk('macros');
    await leaveGate();
    await waitFor(() => expect(tour().outcomes.first_message).toBe('deferred'));
    expect(stepId()).toBe('complete');
    expect(screen.queryByTestId('home-message-coach')).toBeNull();
  });
});

it('the older Home keeps its own step 5: the targets card, its words and no Continue', async () => {
  mockRings = false;
  await open();
  await start();
  await walk('macros');
  const whole = /Sam set these for you\. Tap How to use these numbers any time for what each one means\.$/;
  expect(line()).toMatch(whole);
  await act(async () => registerTutorialTarget('macro-card', { x: 24, y: 158, width: 300, height: 170 }));
  await fireEvent(screen.getByTestId('tutorial-card'), 'layout', { nativeEvent: { layout: { height: 5000 } } });
  expect(line()).toMatch(whole); // no short line here, at any text size
  expect(screen.queryByTestId('tutorial-ack')).toBeNull();
  expect(screen.queryByTestId('home-dial-calories-spot')).toBeNull();
  await fireEvent.press(screen.getByLabelText('How to use these numbers'));
  expect(tour().outcomes.macros).toBe('done');
  expect(screen.getByTestId('macro-explanation-body')).toBeTruthy();
});
