/**
 * FIRST-WEEK-HOME: "Your first week" on the real Home. Seven days from the sign-up a heading over Home's one button says which
 * day it is and the one thing of that day. On a day without a workout the button asks for one new thing, once; the tile with
 * the same words is away meanwhile, so nothing is said twice. The phone's own engine lays the page out.
 */
import React from 'react';
import { Dimensions } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { onPhone, type Part } from '../../../testSupport/phoneScreen';
import { getTodayString } from '../../../utils/date';

const mockNavigate = jest.fn();
const mockHistory = jest.fn();
const mockAssignments = jest.fn();
const mockSaved = jest.fn();
const mockState = jest.fn();
let mockWeighIns: unknown[] | undefined = [];
let mockHabitRows: unknown[] | undefined = [];
let mockCheckIn: unknown = null;
const mockUser: { id: string; coach_id: string; profile: Record<string, unknown> } = { id: 'u1', coach_id: '', profile: {} };
const mockDay = {
  foodLogs: [], dailyTotals: { calories: 0, protein: 0, carbs: 0, fat: 0 }, waterOz: 0, selectedDate: '', hasLoadedDay: true,
  loadDayData: jest.fn(), loadProfile: jest.fn(), isLoading: false, loadError: null, logWater: jest.fn(async () => undefined),
};
jest.mock('../../../config/featureFlags', () => ({ featureFlags: { ...jest.requireActual('../../../config/featureFlags').featureFlags, clientHomeRings: true, romanChat: true } }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../hooks/useMacroTargets', () => ({ useMacroTargets: () => ({ calories: 1844, protein: 133, carbs: 200, fat: 60 }) }));
jest.mock('../../../hooks/useClientUnreadCount', () => ({ useClientUnreadCount: () => 0 }));
jest.mock('../../../store/clientStore', () => ({ useClientStore: Object.assign(() => mockDay, { getState: () => mockDay }) }));
jest.mock('../../../hooks/useWearableSamples', () => ({ useWearableSamples: () => ({ data: undefined, isSuccess: true, isError: false, refetch: jest.fn() }) }));
jest.mock('../../../hooks/useHolisticInsights', () => ({ useHolisticInsights: () => ({ data: undefined }) }));
jest.mock('../../../hooks/useWearableConnections', () => ({ useWearableConnections: () => ({ isSuccess: true, data: [], refetch: jest.fn() }) }));
jest.mock('../../../hooks/useDeviceHealthOnOpen', () => ({ useDeviceHealthOnOpen: jest.fn() }));
const mockRead = (data: unknown) => ({ data, isSuccess: data !== undefined, isError: false, refetch: jest.fn() });
jest.mock('../../../hooks/useApi', () => ({
  ...jest.requireActual('../../../hooks/useApi'),
  useTodayCheckIn: () => mockRead(mockCheckIn),
  useHabits: () => mockRead(mockHabitRows),
  useHabitLogs: () => mockRead([]),
}));
jest.mock('../progress/weightReads', () => ({ useOneWeightAtHome: () => ({ line: mockWeighIns ?? null, whole: true, askTyped: jest.fn(), again: jest.fn() }) }));
jest.mock('../../../entitlements/EntitlementProvider', () => ({ useEntitlement: () => ({ entitlementActive: true, confirmedActive: true, status: 'active' }) }));
jest.mock('../../../macros/macroDisplayStore', () => ({ useMacroDisplayMode: () => 'simple' }));
const mockFocus = new Set<() => void>();
jest.mock('@react-navigation/native', () => ({
  NavigationContext: require('react').createContext(undefined),
  useNavigation: () => ({ navigate: mockNavigate, getParent: () => ({ getState: () => undefined }) }),
  useFocusEffect: (cb: () => void) => {
    const R = jest.requireActual('react');
    const [visit, setVisit] = R.useState(0);
    R.useEffect(() => { const again = () => setVisit((n: number) => n + 1); mockFocus.add(again); return () => { mockFocus.delete(again); }; }, []);
    R.useEffect(cb, [cb, visit]);
  },
}));
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: async (url: string) => (url === '/me/onboarding' ? { data: await mockState() } : { data: url.includes('unread') ? { total: 0 } : { name: 'Jordan Lee' } }) },
  workoutApi: { getAll: () => mockHistory() },
  fastingApi: { getHistory: async () => ({ data: [] }) },
}));
jest.mock('../../../api/workoutBuilderApi', () => ({ workoutBuilderApi: { listMyAssignments: () => mockAssignments() } }));
jest.mock('../../../storage/activeWorkoutSession', () => ({ loadActiveWorkoutSession: () => mockSaved() }));
jest.mock('../../../offline', () => ({ listUnsentCompletions: async () => [], listSentAssignments: async () => [], workoutSyncEvents: { on: jest.fn(), off: jest.fn() } }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
// The slot's own suite is CoachlessHomeSlot.test; here only what it draws for a client with no coach.
jest.mock('../../../components/coachless/CoachlessHomeSlot', () => ({
  __esModule: true,
  default: () => (mockUser.coach_id ? null : require('react').createElement(require('../../../components/coachless/JoinCoachBanner').default, { onJoin: jest.fn() })),
}));
jest.mock('../../../components/home/ProfileNudge', () => () => null);
jest.mock('../../../entitlements/dunning/DunningBanner', () => ({ DunningBanner: () => null }));
jest.mock('../../../components/home/PushPermissionCard', () => () => null);
jest.mock('../../../components/home/CoachIntroductionBanner', () => () => null);
jest.mock('../../../components/home/FullMacrosIntroCard', () => () => null);
jest.mock('../../../components/tutorial/TutorialHomeSlot', () => () => null);
jest.mock('../../../components/PendingInviteBanner', () => () => null);
jest.mock('../../../components/join/FinishJoining', () => () => null);
import HomeScreen from '../HomeScreen';
import { queryClient } from '../../../services/queryClient';
import { allAnswered } from '../../../testSupport/answers';
import { prefsStorage } from '../../../storage/mmkv';
import { firstWeekKey } from '../../../components/home/firstWeek/useFirstWeek';

const DAY = (n: number) => `2027-01-${String(3 + n).padStart(2, '0')}`;
const realTimers = ['nextTick', 'setImmediate', 'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout',
  'queueMicrotask', 'hrtime', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback'] as const;
/** Day n of the week that began with the sign-up on Monday, January 4, at nine in the morning; only the date is played. */
const on = (n: number, time = '09:10') => {
  jest.useFakeTimers({ now: new Date(`${DAY(n)}T${time}:00`), advanceTimers: true, doNotFake: [...realTimers] });
  mockDay.selectedDate = getTodayString();
};
afterAll(() => jest.useRealTimers());

const SIGNED_UP = new Date('2027-01-04T18:30:00').toISOString();
const settle = () => allAnswered(queryClient);
const home = async () => { const page = await render(<HomeScreen />); await screen.findByTestId('home-tiles'); await settle(); return page; };
const reopen = async () => { await act(async () => { mockFocus.forEach((again) => again()); }); await settle(); };
const heading = () => screen.queryByTestId('home-week-heading');
const says = () => screen.queryByTestId('home-week-say')?.props.children ?? null;
const session = (day: string, over: object = {}) => ({ id: 'a1', client_id: 'u1', scheduled_for: day, completed_at: null, workout_plan: { name: 'Session A' }, exercises: [], ...over });
/** What this phone keeps of the week. */
const week = async (asked: object = {}, more: object = {}) => prefsStorage.set(firstWeekKey('u1'), JSON.stringify({ from: DAY(1), asked, ...more }));
/** The button that is there, by what it says. */
const buttons = () => ['home-continue-cta', 'home-explore-cta', 'home-week-cta'].map((id) => screen.queryByTestId(id)).filter(Boolean).map((b) => b!.props.accessibilityLabel);

beforeEach(async () => {
  jest.clearAllMocks();
  queryClient.clear();
  await prefsStorage.clearNamespace();
  mockUser.id = 'u1'; mockUser.coach_id = '';
  mockWeighIns = []; mockHabitRows = []; mockCheckIn = null;
  mockDay.foodLogs = [];
  mockHistory.mockResolvedValue({ data: [] });
  mockSaved.mockResolvedValue(null);
  mockAssignments.mockResolvedValue([]);
  mockState.mockResolvedValue({ answers: { P1: 'no' }, completed: true, completed_at: SIGNED_UP });
  on(1);
});

describe('the seven days', () => {
  it.each([[1, 'Your first week, day 1 of 7'], [7, 'Your first week, day 7 of 7']])('day %i says so over the button', async (n, words) => {
    on(n);
    await home();
    expect(heading()!.props.accessibilityLabel).toBe(words);
  });

  it.each<[string, () => unknown]>([
    ['on the eighth day', () => on(8)],
    ['for a client who signed up long ago', () => mockState.mockResolvedValue({ answers: {}, completed: true, completed_at: '2026-10-01T12:00:00Z' })],
    ['for a client whose sign-up has no date', () => mockState.mockResolvedValue({ answers: {}, completed: true })],
    ['when the sign-up cannot be read', () => mockState.mockRejectedValue(new Error('offline'))],
  ])('%s Home is as it was', async (_when, arrange) => {
    arrange();
    await home();
    expect([heading(), says(), buttons()]).toEqual([null, null, ['Log breakfast']]);
    expect(screen.getByTestId('home-tile-weight')).toBeTruthy();
  });

  it('once it is over, or once the day is known, the server is not asked for it again', async () => {
    on(8);
    const page = await home();
    await page.unmount();
    expect(await prefsStorage.getStringAsync(firstWeekKey('u1'))).toBe('over');
    on(3);
    await home();
    expect(heading()).toBeNull();
  });
});

describe('one thing a day', () => {
  it('the first day: one meal, with the button Home has anyway; a meal logged is the step done', async () => {
    const page = await home();
    expect([says(), buttons()]).toEqual(['Today, one meal.', ['Log breakfast']]);
    expect(screen.queryByTestId('home-week-off')).toBeNull();
    mockDay.foodLogs = [{ id: 'f1', mealType: 'breakfast' }] as never;
    await page.rerender(<HomeScreen />);
    await settle();
    expect([says(), buttons()]).toEqual(["Today's step is done.", ['Log lunch']]);
  });

  it('a workout day: the workout, and nothing new beside it', async () => {
    on(2);
    mockAssignments.mockResolvedValue([session(DAY(2))]);
    await home();
    expect([says(), buttons()]).toEqual(['Today, your workout.', ['Start Session A']]);
    expect(screen.getByTestId('home-tile-weight')).toBeTruthy();
  });

  it("the workout done: the step is done, and the button goes on to the meals", async () => {
    on(2);
    mockAssignments.mockResolvedValue([session(DAY(2), { completed_at: `${DAY(2)}T12:00:00Z`, started_at: `${DAY(2)}T11:00:00Z` })]);
    mockHistory.mockResolvedValue({ data: [{ id: 'w1', date: DAY(2), exercises: [] }] });
    await home();
    expect([says(), buttons()]).toEqual(["Today's step is done.", ['Log breakfast']]);
  });

  it.each([
    ['weight', 'Today, one weigh-in.', 'Log weight', 'weight', ['Progress', { logWeightAt: expect.any(Number) }]],
    ['checkin', 'Today, a short check-in.', 'Check in', 'checkin', ['Habits', { initialTab: 'checkin' }]],
    ['connect', 'Today, one connection.', 'Connect sleep and steps', 'connect', ['Connections']],
    ['habits', 'Today, one small habit.', 'Choose a habit', 'habits', ['Habits']],
  ])('%s: the one green button asks for it and opens its page; the tile with the same words is away', async (thing, words, button, tile, to) => {
    on(5);
    const before = ['meal', 'weight', 'checkin', 'connect', 'habits'];
    await week(Object.fromEntries(before.slice(0, before.indexOf(thing)).map((t, i) => [t, DAY(i + 1)])));
    await home();
    expect([says(), buttons()]).toEqual([words, [button]]);
    expect(screen.queryByTestId(`home-tile-${tile}`)).toBeNull();
    expect(screen.getByTestId('home-tile-water')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('home-week-cta'));
    expect(mockNavigate.mock.calls).toEqual([to]);
  });

  it('done: the words say so, the button is the meal again and the tile is back with the number', async () => {
    on(2);
    await week({ meal: DAY(1) });
    await home();
    expect(buttons()).toEqual(['Log weight']);
    mockWeighIns = [{ id: 'w1', weight: 171.8, date: DAY(2) }];
    await reopen();
    expect([says(), buttons()]).toEqual(["Today's step is done.", ['Log breakfast']]);
    expect(screen.getByTestId('home-tile-weight').props.accessibilityLabel).toBe('Weight, 171.8 lb');
  });

  it('"Not now" gives the day back to the meals, also after a new start; the next day asks the next thing, never this one again', async () => {
    on(2);
    await week({ meal: DAY(1) });
    const page = await home();
    await fireEvent.press(screen.getByTestId('home-week-off'));
    await settle();
    const calm = [null, ['Log breakfast']];
    expect([says(), buttons()]).toEqual(calm);
    expect(screen.getByTestId('home-tile-weight').props.accessibilityLabel).toBe('Weight, Log weight');
    await page.unmount();
    const again = await home();
    expect([says(), buttons()]).toEqual(calm);
    await again.unmount();
    on(3);
    await home();
    expect([says(), buttons()]).toEqual(['Today, a short check-in.', ['Check in']]);
  });

  it('what the client has already is not asked: a weigh-in made at the sign-up leads on to the check-in', async () => {
    on(2);
    mockWeighIns = [{ id: 'w1', weight: 172, date: DAY(1) }];
    await week({ meal: DAY(1) });
    await home();
    expect(buttons()).toEqual(['Check in']);
  });

  it('a read that never answers holds the button for three seconds at most', async () => {
    on(2);
    await week({ meal: DAY(1) });
    mockWeighIns = undefined;
    jest.useFakeTimers({ now: new Date(`${DAY(2)}T09:10:00`) });
    await render(<HomeScreen />);
    await act(async () => { await jest.advanceTimersByTimeAsync(2_000); });
    expect([heading() !== null, buttons()]).toEqual([true, []]);
    await act(async () => { await jest.advanceTimersByTimeAsync(1_500); });
    expect(buttons()).toEqual(['Check in']);
  });

  it("before the physician's OK the plan's own line stands alone over the workout", async () => {
    on(2);
    mockState.mockResolvedValue({ answers: { P2: 'yes' }, completed: true, completed_at: SIGNED_UP });
    mockAssignments.mockResolvedValue([session(DAY(2))]);
    await home();
    expect(screen.getByTestId('home-physician-line')).toBeTruthy();
    expect([heading() !== null, says()]).toEqual([true, null]);
  });

  it('two people on one phone each have a week of their own', async () => {
    on(2);
    await week({ meal: DAY(1) });
    const page = await home();
    await page.unmount();
    mockUser.id = 'u2';
    mockState.mockResolvedValue({ answers: {}, completed: true, completed_at: new Date(`${DAY(2)}T08:00:00`).toISOString() });
    await home();
    expect([heading()!.props.accessibilityLabel, says()]).toEqual(['Your first week, day 1 of 7', 'Today, one meal.']);
  });
});

describe('on the phones', () => {
  const real = Dimensions.get('window');
  afterEach(() => Dimensions.set({ window: real, screen: real }));
  const TAB_BAR = 64;
  it.each([
    [320, 568, 20, 0, [1]], [360, 640, 24, 0, [1, 1.3]], [375, 667, 20, 0, [1, 1.3]],
    [360, 780, 24, 0, [1, 1.3, 2]], [375, 812, 44, 34, [1, 1.3, 2]], [390, 844, 47, 34, [1, 1.3, 2]], [393, 852, 59, 34, [1, 1.3, 2]], [412, 915, 24, 48, [1, 1.3, 2]],
  ])('%i by %i: the day, its one thing and the whole button stand over the tab bar, with and without a coach', async (width, height, top, bottom, letters) => {
    on(2);
    // The longest words there are are the check-in's.
    for (const asked of [{ meal: DAY(1) }, { meal: DAY(1), weight: DAY(1) }]) {
      for (const coach of ['', 'c1']) {
        mockUser.coach_id = coach;
        for (const fontScale of letters) {
          await week(asked);
          const phone = { width, height, scale: 2, fontScale };
          Dimensions.set({ window: phone, screen: phone });
          const insets = { top, bottom, left: 0, right: 0 };
          const page = await render(<SafeAreaInsetsContext.Provider value={insets}><HomeScreen /></SafeAreaInsetsContext.Provider>);
          await screen.findByTestId('home-week-cta');
          await settle();
          const all = onPhone([page.toJSON() as unknown as Part].flat(), { width, height, fontScale, insets });
          const box = (id: string) => all.find((p) => p.part.props.testID === id)!;
          const [head, say, button, off] = [box('home-week-heading'), box('home-week-say'), box('home-week-cta'), box('home-week-off')];
          expect([says(), coach, fontScale, button.y + button.height <= height - bottom - TAB_BAR]).toEqual([says(), coach, fontScale, true]);
          expect([head.y + head.height <= say.y, say.y + say.height <= button.y, off.y >= button.y + button.height, off.height >= 44]).toEqual([true, true, true, true]);
          await page.unmount();
        }
      }
    }
    // A workout that waits for the physician's OK: its line and the whole button fit under the heading too.
    mockState.mockResolvedValue({ answers: { P2: 'yes' }, completed: true, completed_at: SIGNED_UP });
    mockAssignments.mockResolvedValue([session(DAY(2))]);
    for (const coach of ['', 'c1']) {
      mockUser.coach_id = coach;
      for (const fontScale of letters) {
        const phone = { width, height, scale: 2, fontScale };
        Dimensions.set({ window: phone, screen: phone });
        const insets = { top, bottom, left: 0, right: 0 };
        const page = await render(<SafeAreaInsetsContext.Provider value={insets}><HomeScreen /></SafeAreaInsetsContext.Provider>);
        await screen.findByTestId('home-physician-line');
        await settle();
        const button = onPhone([page.toJSON() as unknown as Part].flat(), { width, height, fontScale, insets }).find((p) => p.part.props.testID === 'home-continue-cta')!;
        expect([heading() !== null, coach, fontScale, button.y + button.height <= height - bottom - TAB_BAR]).toEqual([true, coach, fontScale, true]);
        await page.unmount();
      }
    }
  });
});
