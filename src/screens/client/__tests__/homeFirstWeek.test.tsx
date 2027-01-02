/**
 * FIRST-WEEK-M (#CABO-E27): Home in a client's first week, as drawn.
 *   5  without a coach the day's one button stands straight under the rings, the coach is offered once, under the tiles
 *   4  before the doctor's OK the plan's own line stands over the button, in outline, until the client says the OK is
 *      there; nothing is locked
 *   18 a tile with nothing in it says what a tap does
 * The pages are laid out by the phone's own engine (testSupport/phoneScreen.ts).
 */
import React from 'react';
import { Dimensions, StyleSheet } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';
import { onPhone, type Part } from '../../../testSupport/phoneScreen';
import { lightTokens } from '../../../theme/tokens';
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
import { SIGN_OUT_KEYS } from '../../../services/authActions';
import { workoutSyncEvents } from '../../../offline';
import { allAnswered } from '../../../testSupport/answers';

const LINE = 'Start once your physician gives you the OK.';
const OK = 'I have the OK';
/** The line over the day's button; the Fasting tile has the same words (FAST-OK). */
const OVER = 'home-physician-line';
const YES = { answers: { P1: 'no', P2: 'yes', P3: 'no' }, completed: true };
const NO = { answers: { P1: 'no', P2: 'no', P3: 'no' }, completed: true };
const START = 'Start Session A';
const kept = (SecureStore as unknown as { __store: Map<string, string> }).__store;
const flat = (el: { props: { style?: unknown } }) => StyleSheet.flatten(el.props.style as never) as Record<string, unknown>;
const settle = () => allAnswered(queryClient);
const reopen = async () => { await act(async () => { mockFocus.forEach((again) => again()); }); await settle(); };
/** Pulls Home down and lets it go: the day's read is held until the pull is on its way. */
const pull = async () => {
  let dayRead: () => void = () => undefined;
  mockDay.loadDayData.mockReturnValueOnce(new Promise<void>((done) => { dayRead = done; }));
  await act(async () => { void screen.getByTestId('home-scroll').props.refreshControl.props.onRefresh(); });
  await act(async () => { dayRead(); });
  await settle();
};
/** The queue on the phone has sent a workout: Home reads the workouts again. */
const sent = async () => {
  const synced = (workoutSyncEvents.on as jest.Mock).mock.calls.filter(([event]) => event === 'synced').pop()![1] as () => void;
  await act(async () => { synced(); });
  await settle();
};
const inOutline = () => ({ fill: flat(screen.getByLabelText(START)).backgroundColor, edge: flat(screen.getByLabelText(START)).borderColor });
const OUTLINE = { fill: 'transparent', edge: lightTokens.accent };

beforeEach(() => {
  jest.clearAllMocks();
  queryClient.clear();
  kept.clear();
  mockUser.id = 'u1'; mockUser.coach_id = '';
  mockWeighIns = []; mockHabitRows = []; mockCheckIn = null;
  mockDay.selectedDate = getTodayString();
  mockHistory.mockResolvedValue({ data: [] });
  mockSaved.mockResolvedValue(null);
  mockState.mockResolvedValue(NO);
  mockAssignments.mockResolvedValue([{ id: 'a1', client_id: 'u1', scheduled_for: getTodayString(), completed_at: null, workout_plan: { name: 'Session A' }, exercises: [] }]);
});

/** Every testID and every text of the page, from top to bottom. */
const down = (node: unknown): string[] => {
  if (typeof node === 'string') return [node];
  if (Array.isArray(node)) return node.flatMap(down);
  if (!node) return [];
  const { props, children } = node as { props: { testID?: string }; children: unknown };
  return [props.testID ?? '', ...down(children)];
};
const order = (page: { toJSON: () => unknown }, ids: string[]) => down(page.toJSON()).filter((part) => ids.includes(part));
const PARTS = ['home-dials', 'home-roman-line', 'home-roman-locked', 'home-continue-cta', 'home-tiles', 'coachless-join-banner', 'home-notice-slot'];

describe('5: one clear next step under the rings', () => {
  it('without a coach: the button, the tiles, the coach once', async () => {
    const page = await render(<HomeScreen />);
    await screen.findByLabelText(START);
    expect(order(page, PARTS)).toEqual(['home-dials', 'home-continue-cta', 'home-tiles', 'coachless-join-banner', 'home-notice-slot']);
    expect(screen.queryAllByText(/logging stays open/)).toHaveLength(1);
  });

  it("with a coach: Roman's line, the button and the tiles, as before", async () => {
    mockUser.coach_id = 'c1';
    const page = await render(<HomeScreen />);
    await screen.findByLabelText(START);
    expect(order(page, PARTS)).toEqual(['home-dials', 'home-roman-line', 'home-continue-cta', 'home-tiles', 'home-notice-slot']);
  });
});

describe("4: before the doctor's OK", () => {
  it("stands over the button in the plan page's own words; the button is in outline and still starts the workout", async () => {
    mockState.mockResolvedValue(YES);
    const page = await render(<HomeScreen />);
    expect((await screen.findByTestId(OVER)).props.children).toBe(LINE);
    expect(order(page, [OVER, 'home-continue-cta', OK])).toEqual([OVER, 'home-continue-cta', OK]);
    const button = screen.getByLabelText(START);
    expect(flat(button)).toMatchObject({ borderColor: lightTokens.accent, borderWidth: 1 });
    expect(flat(button).backgroundColor).not.toBe(lightTokens.accent);
    expect(button.props.accessibilityState).toMatchObject({ disabled: false });
    await fireEvent.press(button);
    expect(mockNavigate).toHaveBeenCalledWith('WorkoutAssignmentDetail', { assignmentId: 'a1' });
  });

  it('FAST-OK: the Fasting tile says it too and offers no start until the OK is there; the tile still opens the page', async () => {
    mockState.mockResolvedValue(YES);
    await render(<HomeScreen />);
    await screen.findByTestId(OVER);
    const tile = () => screen.getByTestId('home-tile-fasting');
    expect(tile().props.accessibilityLabel).toBe(`Fasting, ${LINE}`);
    expect(screen.queryByTestId('home-tile-fasting-start')).toBeNull();
    await fireEvent.press(tile());
    expect(mockNavigate).toHaveBeenCalledWith('Fast');
    await fireEvent.press(screen.getByLabelText(OK));
    await settle();
    expect(tile().props.accessibilityLabel).toBe('Fasting');
    expect(screen.getByTestId('home-tile-fasting-start')).toBeTruthy();
  });

  it('goes with "I have the OK": the button is the green one, and it stays so when Home is opened again', async () => {
    mockState.mockResolvedValue(YES);
    const page = await render(<HomeScreen />);
    await fireEvent.press(await screen.findByLabelText(OK));
    await settle();
    expect(screen.queryByTestId(OVER)).toBeNull();
    expect(screen.queryByText(OK)).toBeNull();
    expect(flat(screen.getByLabelText(START)).backgroundColor).toBe(lightTokens.accent);
    await page.unmount();
    mockState.mockClear();
    await render(<HomeScreen />);
    await screen.findByLabelText(START);
    await settle();
    expect(screen.queryByTestId(OVER)).toBeNull();
    expect(mockState).not.toHaveBeenCalled(); // the health answers are not asked for again
  });

  it("is one person's word: it is not kept in the open, leaves with the sign-out, and the next person on the phone is asked anew", async () => {
    mockState.mockResolvedValue(YES);
    const page = await render(<HomeScreen />);
    await fireEvent.press(await screen.findByLabelText(OK));
    await settle();
    expect(kept.size).toBe(1);
    expect(SIGN_OUT_KEYS).toContain([...kept.keys()][0]);
    await page.unmount();
    mockUser.id = 'u2';
    await render(<HomeScreen />);
    expect(await screen.findByTestId(OVER)).toBeTruthy();
  });

  it('PHYSICIAN-OFFLINE: started anew without a signal it still stands, in the same words over the same button', async () => {
    mockState.mockResolvedValue(YES);
    const page = await render(<HomeScreen />);
    await screen.findByTestId(OVER);
    await page.unmount();
    mockState.mockRejectedValue(new Error('offline'));
    const again = await render(<HomeScreen />);
    await screen.findByLabelText(START);
    await settle();
    expect(order(again, [OVER, 'home-continue-cta', OK])).toEqual([OVER, 'home-continue-cta', OK]);
    expect(inOutline()).toEqual(OUTLINE);
  });

  const MEAL = /^Log (breakfast|lunch|dinner)$/; // by the clock (HOME-NEXT-STEP)
  it.each<[string, () => void, string | RegExp]>([
    ['every health answer was no', () => undefined, START],
    ['the server holds no answers', () => { mockState.mockResolvedValue({ answers: null, completed: true }); }, START],
    ['there is no workout yet', () => { mockState.mockResolvedValue(YES); mockAssignments.mockResolvedValue([]); }, MEAL],
    ['the workout is done for today', () => { mockState.mockResolvedValue(YES); mockAssignments.mockResolvedValue([]); mockHistory.mockResolvedValue({ data: [{ id: 'w1', date: getTodayString(), exercises: [] }] }); }, MEAL],
  ])('does not stand there when %s', async (_why, arrange, button) => {
    arrange();
    await render(<HomeScreen />);
    await screen.findByLabelText(button);
    await settle();
    expect(flat(screen.getByLabelText(button)).backgroundColor).toBe(lightTokens.accent);
    expect(screen.queryByTestId(OVER)).toBeNull();
    expect(screen.queryByText(OK)).toBeNull();
  });

  // LO B1, LS C1 of growth-project-mobile#1385: an answer that is late or lost is never drawn as "no need to wait".
  it('while the answers are on their way the button is in outline with no line, starts the workout, and does not move when they are good', async () => {
    let answer: (state: unknown) => void = () => undefined;
    mockState.mockReturnValue(new Promise((done) => { answer = done; }));
    const page = await render(<HomeScreen />);
    await screen.findByLabelText(START);
    const box = () => {
      const { x, y, width, height } = onPhone([page.toJSON() as unknown as Part].flat(), { width: 393, height: 852, fontScale: 1, insets: { top: 59, bottom: 34, left: 0, right: 0 } })
        .find((p) => p.part.props.testID === 'home-continue-cta')!;
      return { x, y, width, height };
    };
    const before = box();
    expect(inOutline()).toEqual(OUTLINE);
    expect([screen.queryByTestId(OVER), screen.queryByText(OK)]).toEqual([null, null]);
    await fireEvent.press(screen.getByLabelText(START));
    expect(mockNavigate).toHaveBeenCalledWith('WorkoutAssignmentDetail', { assignmentId: 'a1' });
    await act(async () => { answer(NO); });
    await settle();
    expect(inOutline().fill).toBe(lightTokens.accent);
    expect(box()).toEqual(before);
  });

  it.each([['a pull', pull], ['a workout sent from the phone', sent], ['opening Home again', reopen]])('no signal at first: %s asks for the health answers with the workouts, and the line stands', async (_what, again) => {
    mockState.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(YES);
    mockHistory.mockRejectedValueOnce(new Error('offline'));
    mockAssignments.mockRejectedValueOnce(new Error('offline'));
    await render(<HomeScreen />);
    await screen.findByLabelText('Open Train');
    await again();
    expect(screen.getByTestId(OVER)).toBeTruthy();
    expect(inOutline()).toEqual(OUTLINE);
  });

  it('only the health answers are lost: the button waits in outline, and Home asks again by itself after a few seconds', async () => {
    jest.useFakeTimers();
    try {
      mockState.mockRejectedValue(new Error('timeout'));
      const page = await render(<HomeScreen />);
      await screen.findByLabelText(START);
      await act(async () => { await jest.advanceTimersByTimeAsync(1_000); });
      expect(inOutline()).toEqual(OUTLINE);
      expect(screen.queryByTestId(OVER)).toBeNull();
      mockState.mockResolvedValue(YES);
      await act(async () => { await jest.advanceTimersByTimeAsync(5_000); });
      expect(screen.getByTestId(OVER)).toBeTruthy();
      await page.unmount();
    } finally {
      jest.useRealTimers();
    }
  });

  it('the finger for "I have the OK" does not reach over the button above it', async () => {
    mockState.mockResolvedValue(YES);
    const page = await render(<HomeScreen />);
    await screen.findByTestId(OVER);
    const all = onPhone([page.toJSON() as unknown as Part].flat(), { width: 393, height: 852, fontScale: 1, insets: { top: 59, bottom: 34, left: 0, right: 0 } });
    const box = (id: string) => all.find((p) => p.part.props.testID === id)!;
    const reach = box('home-physician-ok').part.props.hitSlop as number | { top?: number };
    const up = typeof reach === 'number' ? reach : reach?.top ?? 0;
    const button = box('home-continue-cta');
    expect(box('home-physician-ok').y - up).toBeGreaterThanOrEqual(button.y + button.height);
  });

  it('is there for a client with a coach too', async () => {
    mockUser.coach_id = 'c1';
    mockState.mockResolvedValue(YES);
    await render(<HomeScreen />);
    expect(await screen.findByTestId(OVER)).toBeTruthy();
  });
});

describe('18: what a tap does, in place of a dash', () => {
  it.each([
    ['weight', 'Weight, Log weight', ['Progress', { logWeightAt: expect.any(Number) }]],
    ['habits', 'Habits, Start with one', ['Habits']],
    ['checkin', 'Check-in, Check in', ['Habits', { initialTab: 'checkin' }]],
  ])('%s', async (id, label, to) => {
    await render(<HomeScreen />);
    const tile = await screen.findByTestId(`home-tile-${id}`);
    expect(tile.props.accessibilityLabel).toBe(label);
    // The look of "Connect" on Sleep and Steps: green words, no number.
    const words = screen.getByText(label.split(', ')[1]!);
    expect(flat(words)).toMatchObject({ color: lightTokens.accentText, fontSize: 15 });
    await fireEvent.press(tile);
    expect(mockNavigate.mock.calls).toEqual([to]);
  });

  it('a read that has not answered stays a dash', async () => {
    mockWeighIns = undefined; mockHabitRows = undefined; mockCheckIn = undefined;
    await render(<HomeScreen />);
    await screen.findByTestId('home-tiles');
    expect(['weight', 'habits', 'checkin'].map((id) => screen.getByTestId(`home-tile-${id}`).props.accessibilityLabel)).toEqual(['Weight, —', 'Habits, —', 'Check-in, —']);
  });

  it('with a weigh-in there the tile opens Progress alone', async () => {
    mockWeighIns = [{ id: 'w1', weight: 168.4, date: getTodayString() }];
    await render(<HomeScreen />);
    await fireEvent.press(await screen.findByLabelText('Weight, 168.4 lb'));
    expect(mockNavigate.mock.calls).toEqual([['Progress']]);
  });
});

describe('on the phones', () => {
  const real = Dimensions.get('window');
  afterEach(() => Dimensions.set({ window: real, screen: real }));
  const TAB_BAR = 64;
  // On the three small ones the largest letters leave no room for the line and the whole button.
  it.each([
    [320, 568, 20, 0, [1, 1.3]], [360, 640, 24, 0, [1, 1.3]], [375, 667, 20, 0, [1, 1.3]],
    [360, 780, 24, 0, [1, 1.3, 2]], [375, 812, 44, 34, [1, 1.3, 2]], [390, 844, 47, 34, [1, 1.3, 2]], [393, 852, 59, 34, [1, 1.3, 2]], [412, 915, 24, 48, [1, 1.3, 2]],
  ])('%i by %i: without a coach the button stands whole over the tab bar, with the line of the plan too', async (width, height, top, bottom, letters) => {
    for (const waits of [false, true]) {
      for (const fontScale of letters) {
        mockState.mockResolvedValue(waits ? YES : NO);
        const phone = { width, height, scale: 2, fontScale };
        Dimensions.set({ window: phone, screen: phone });
        const insets = { top, bottom, left: 0, right: 0 };
        const page = await render(<SafeAreaInsetsContext.Provider value={insets}><HomeScreen /></SafeAreaInsetsContext.Provider>);
        await screen.findByLabelText(START);
        if (waits) await waitFor(() => expect(screen.getByTestId(OVER)).toBeTruthy());
        const all = onPhone([page.toJSON() as unknown as Part].flat(), { width, height, fontScale, insets });
        const box = (id: string) => all.find((p) => p.part.props.testID === id)!;
        const button = box('home-continue-cta');
        expect([waits, fontScale, button.y + button.height <= height - bottom - TAB_BAR]).toEqual([waits, fontScale, true]);
        if (waits) expect([box('home-physician-line').y + box('home-physician-line').height <= button.y, box('home-physician-ok').y >= button.y + button.height, box('home-physician-ok').height >= 44]).toEqual([true, true, true]);
        await page.unmount();
      }
    }
  });

  // ROMAN-NOTICE-M's rule for the smallest phones counts the line of the plan too: Roman's own line goes under the button.
  it('360 by 640 with the three buttons of Android: with a coach the button stands whole under the line of the plan', async () => {
    const [width, height, top, bottom, fontScale] = [360, 640, 24, 48, 1];
    mockUser.coach_id = 'c1';
    mockState.mockResolvedValue(YES);
    const phone = { width, height, scale: 2, fontScale };
    Dimensions.set({ window: phone, screen: phone });
    const insets = { top, bottom, left: 0, right: 0 };
    const page = await render(<SafeAreaInsetsContext.Provider value={insets}><HomeScreen /></SafeAreaInsetsContext.Provider>);
    await screen.findByTestId(OVER);
    const all = onPhone([page.toJSON() as unknown as Part].flat(), { width, height, fontScale, insets });
    const button = all.find((p) => p.part.props.testID === 'home-continue-cta')!;
    expect(button.y + button.height).toBeLessThanOrEqual(height - bottom - TAB_BAR);
    expect(order(page, PARTS)).toEqual(['home-dials', 'home-continue-cta', 'home-roman-line', 'home-tiles', 'home-notice-slot']);
  });
});
