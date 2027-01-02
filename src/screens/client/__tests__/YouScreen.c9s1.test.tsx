/** C9-S1: the You home (MOCK-C9 Style C) behind featureFlags.youTabV2. Every tap lands on a registered route, coachless
 * clients get every row, the Your plans row never promises a charge the plans no longer back. */
import React from 'react';
import * as fs from 'fs';
import * as path from 'path';
import { Alert, Platform } from 'react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

const mockNavigate = jest.fn();
const mockParentNavigate = jest.fn();
let mockFocus: (() => void) | null = null;
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, getParent: () => ({ navigate: mockParentNavigate }) }),
  useFocusEffect: (cb: () => void) => { mockFocus = cb; }, // the test calls it when You comes back into view
}));
const mockFlags: Record<string, boolean> = {};
jest.mock('../../../config/featureFlags', () => ({
  featureFlags: new Proxy({}, { get: (_t, k: string) => mockFlags[k] ?? false }),
}));
let mockHealthConnect = false;
jest.mock('../../../config/healthConnect', () => ({ isAndroidHealthConnectEnabled: () => mockHealthConnect }));
jest.mock('../../../theme/ThemeProvider', () => ({
  useTheme: () => ({ semanticColors: jest.requireActual('../../../theme/tokens').lightTokens }),
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../components/tutorial/TutorialTarget', () => ({ children }: { children: React.ReactNode }) => children);
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn() } }));
jest.mock('../../../utils/haptics', () => ({ warningTap: jest.fn() }));
let mockUser: Record<string, unknown> | null = null;
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../lib/userCache', () => ({ readUserCacheSync: () => null }));
let mockNeedsCoach = false;
jest.mock('../../../components/coachless/JoinCoachState', () => ({ useClientNeedsCoach: () => mockNeedsCoach }));
let mockAssignments: Array<{ scheduled_for: string; completed_at: string | null }> = [];
jest.mock('../../../hooks/useWorkoutBuilder', () => ({ useMyWorkoutAssignments: () => ({ data: mockAssignments }) }));
const mockGet = jest.fn();
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: (...a: unknown[]) => mockGet(...a) } }));
let mockPlans: unknown[] = [];
const mockListPlans = jest.fn();
jest.mock('../../../lib/packagePayment', () => ({
  ...jest.requireActual('../../../lib/packagePayment'),
  listClientPlans: () => mockListPlans(),
}));
jest.mock('../../../services/queryClient', () => {
  const { QueryClient } = jest.requireActual('@tanstack/react-query');
  return { queryClient: new QueryClient({ defaultOptions: { queries: { retry: false } } }) };
});
const mockConfirm = jest.fn();
const mockSignOut = jest.fn();
jest.mock('../../../services/authActions', () => ({
  prepareSignOutConfirm: (...a: unknown[]) => mockConfirm(...a),
  signOut: (...a: unknown[]) => mockSignOut(...a),
}));
let mockSheet: Record<string, () => void> | null = null;
jest.mock('../../../components/coachless/CoachCodeSheet', () => (props: Record<string, () => void>) => {
  mockSheet = props;
  return require('react').createElement(require('react-native').Text, { testID: 'coach-code-sheet' }, 'sheet');
});
let mockRing: { segments: string[]; label: string } | null = null;
jest.mock('../../../ui/charts', () => ({
  SegmentedRing: ({ segments, label, children }: { segments: string[]; label: string; children: React.ReactNode }) => {
    mockRing = { segments, label };
    const { View: V } = require('react-native');
    return require('react').createElement(V, { accessible: true, accessibilityLabel: label }, children);
  },
}));

import YouScreen, { nextCharge, weekSegments } from '../YouScreen';
import { planDate } from '../../../lib/planActions';
import { clearPendingJoin } from '../../../lib/joinPackage';
import { plansChanged } from '../../../lib/packagePayment';
import { queryClient as client } from '../../../services/queryClient';

const NAV = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'navigation', 'ClientNavigator.tsx'), 'utf8');
const stackRoutes = (v: string) => Array.from(NAV.matchAll(new RegExp(`<${v}\\.Screen\\s+name="(\\w+)"`, 'g')), (m) => m[1]);

const COACHED = { id: 'u1', email: 'jordan@example.test', name: 'Jordan Lee', role: 'student', coach_id: 'c1' };
const NEXT = '2026-11-14T12:00:00Z';
const ACTIVE_PLAN = {
  purchaseId: 'p1', packageId: 'k1', packageName: 'Strength', state: 'active', entitlementActive: true, amountCents: 14900,
  currency: 'usd', interval: 'month', intervalCount: 1, nextChargeAt: NEXT, cancelAtPeriodEnd: false, accessEndsAt: null,
  trialEndsAt: null, canCancel: true, canResume: false, checkoutState: null,
};
const RENEWS = `Next charge of $149.00 a month on ${planDate(NEXT)}.`;

const REAL_OS = Platform.OS;
const setOS = (os: string) => Object.defineProperty(Platform, 'OS', { configurable: true, value: os });
afterAll(() => setOS(REAL_OS));

function draw() {
  client.clear(); // the app's client, the one plansChanged outdates
  return render(<QueryClientProvider client={client}><YouScreen /></QueryClientProvider>);
}

beforeEach(() => {
  jest.clearAllMocks();
  for (const k of Object.keys(mockFlags)) delete mockFlags[k];
  mockUser = COACHED;
  mockNeedsCoach = false;
  mockAssignments = [];
  mockPlans = [];
  mockListPlans.mockImplementation(async () => mockPlans);
  mockFocus = null;
  mockSheet = null;
  mockRing = null;
  mockHealthConnect = false;
  setOS('ios');
  mockGet.mockResolvedValue({ data: { id: 'c1', name: 'Sam Rivera', avatar_url: null } });
});

describe('week ring and plan line', () => {
  it('one segment per session this week (Monday to Sunday), in date order', () => {
    const now = new Date(2026, 9, 14, 12); // Wednesday
    const at = (d: number, h = 9) => new Date(2026, 9, d, h).toISOString();
    expect(weekSegments([
      { scheduled_for: at(16), completed_at: null },
      { scheduled_for: at(12), completed_at: at(12, 10) },
      { scheduled_for: at(13), completed_at: null },
      { scheduled_for: at(14, 18), completed_at: null },
      { scheduled_for: at(11), completed_at: null },
      { scheduled_for: at(19), completed_at: null },
    ], now)).toEqual(['done', 'missed', 'planned', 'planned']);
  });

  // The server lists the newest purchase first; the line names the charge that comes first, in Your plans' words.
  const SOONER = { ...ACTIVE_PLAN, purchaseId: 'p0', amountCents: 4900, nextChargeAt: '2026-10-30T12:00:00Z' };
  const TRIAL = { ...SOONER, purchaseId: 'p2', state: 'trialing', nextChargeAt: '2026-10-24T12:00:00Z', trialEndsAt: '2026-10-24T12:00:00Z' };
  const LATE_TRIAL = { ...TRIAL, nextChargeAt: '2026-11-20T12:00:00Z', trialEndsAt: '2026-11-20T12:00:00Z' };
  const trialLine = (at: string) => `Free trial until ${planDate(at)}, then $49.00 a month.`;
  const PAUSED = { ...SOONER, nextChargeAt: null, billingPaused: true };
  const PAUSED_LINE = 'Billing is paused. Nothing is charged.';
  it.each<[string, unknown[], string | null, string | null]>([
    ['one renewing plan', [ACTIVE_PLAN], RENEWS, 'Active'],
    ['an ending plan', [{ ...ACTIVE_PLAN, cancelAtPeriodEnd: true, nextChargeAt: null }], null, null],
    ['no plans', [], null, null],
    ['payment overdue or still confirming', [{ ...ACTIVE_PLAN, state: 'past_due' }, { ...ACTIVE_PLAN, state: 'confirming' }], null, null],
    ['two renewals, the older one sooner', [ACTIVE_PLAN, SOONER], `Next charge of $49.00 a month on ${planDate(SOONER.nextChargeAt)}.`, 'Active'],
    ['a trial only', [TRIAL], trialLine(TRIAL.trialEndsAt), null],
    ['a trial that bills before the active plan', [ACTIVE_PLAN, TRIAL], trialLine(TRIAL.trialEndsAt), null],
    ['an active plan that bills before the trial', [LATE_TRIAL, ACTIVE_PLAN], RENEWS, 'Active'],
    ['a plan whose billing the coach paused', [PAUSED], PAUSED_LINE, null],
    ['a paused plan and one that renews', [PAUSED, ACTIVE_PLAN], RENEWS, 'Active'],
    ['a paused plan and one that ends', [PAUSED, { ...ACTIVE_PLAN, cancelAtPeriodEnd: true, nextChargeAt: null }], PAUSED_LINE, null],
    ['a paused plan and a payment still owed', [PAUSED, { ...ACTIVE_PLAN, state: 'past_due' }], null, null],
    ['an ended trial and an active plan', [{ ...TRIAL, cancelAtPeriodEnd: true }, ACTIVE_PLAN], RENEWS, 'Active'],
  ])('%s', (_what, plans, line, tag) => {
    expect(nextCharge(plans as never)).toEqual(line ? { line, tag } : null);
  });
});

describe('You home', () => {
  it('coached: masthead, ring, coach card and every row land on a real route', async () => {
    const at = (offset: number) => new Date(Date.now() + offset * 3600e3).toISOString();
    mockAssignments = [{ scheduled_for: at(0), completed_at: at(0) }];
    mockPlans = [ACTIVE_PLAN];
    await draw();
    expect(screen.getByText('You')).toBeTruthy();
    expect(screen.getByText('Your details, your coach and your account.')).toBeTruthy();
    expect(mockRing).toEqual({ segments: ['done'], label: 'This week, 1 of 1 done' });
    // The ring speaks the week; the line under the name is the same words, hidden from the reader.
    expect(screen.getByText('This week · 1 of 1 done', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByText('This week · 1 of 1 done')).toBeNull();
    await fireEvent.press(screen.getByLabelText('Jordan Lee, Edit'));
    expect(mockNavigate).toHaveBeenLastCalledWith('ProfileMain');

    expect(await screen.findByText('Sam Rivera')).toBeTruthy();
    expect(screen.getByText('Your coach')).toBeTruthy();
    await fireEvent.press(await screen.findByText('Message Sam'));
    expect(mockNavigate).toHaveBeenLastCalledWith('Messages');

    const plansLabel = `Your plans, ${RENEWS}, Active`;
    await fireEvent.press(await screen.findByLabelText(plansLabel));
    expect(mockNavigate).toHaveBeenLastCalledWith('ClientPackages');
    await fireEvent.press(screen.getByLabelText('Notifications, Coach messages, reminders and quiet hours'));
    expect(mockNavigate).toHaveBeenLastCalledWith('NotificationSettings');

    const more = stackRoutes('MoreStackNav');
    expect(more).toEqual(expect.arrayContaining(['ProfileMain', 'ClientPackages', 'NotificationSettings']));
    expect(stackRoutes('HomeStackNav')).toContain('Messages');
    const rows = screen.getAllByTestId(/^you-row-/).filter((r) => !/-(plans|notifications)$/.test(r.props.testID));
    expect(rows.map((r) => r.props.accessibilityLabel.split(',')[0])).toEqual([
      'Meal plan', 'Macro targets', 'Exercise library', 'Progress', 'Food this week', 'Habits and check-in', 'Timeline', 'Fasting', 'Report',
      'Membership', 'Settings', 'Shortcuts', 'Health and sleep', 'Connected devices', 'Community',
    ]);
    for (const r of rows) {
      mockNavigate.mockClear();
      mockParentNavigate.mockClear();
      await fireEvent.press(r);
      expect(more).toContain(mockNavigate.mock.calls[0]?.[0]);
      expect(mockParentNavigate).not.toHaveBeenCalled(); // no row leaves You (BACK-TO-ORIGIN-M-2)
    }
    expect(screen.queryByText('Profile')).toBeNull(); // Profile's home is Edit
  });

  it('LEARN-OFF-M: with learnHub off, coached or coachless, nothing on You says Learn, a lesson or a course', async () => {
    for (const coached of [true, false]) {
      mockUser = coached ? COACHED : { ...COACHED, coach_id: undefined };
      mockNeedsCoach = !coached;
      await draw();
      expect(screen.getByTestId('you-row-Report')).toBeTruthy();
      expect(screen.queryByTestId('you-row-Learn')).toBeNull();
      for (const words of [/learn/i, /lesson/i, /course/i]) expect(screen.queryByText(words)).toBeNull();
      await screen.unmount();
    }
  });

  // RECIPES-FOOD-M, GROCERY-FOOD-M (owner #CABO-E34, #CABO-E38): Recipes, the Grocery list and the Prep guide are under Food. You has no row and no word of them, by no switch.
  it.each([['coached', true], ['coachless', false]])('%s: no Recipes, no Grocery list, no Prep guide; every other row is at its place', async (_who, coached) => {
    mockUser = coached ? COACHED : { ...COACHED, coach_id: undefined };
    mockNeedsCoach = !coached;
    await draw();
    expect(screen.getAllByTestId(/^you-row-/).map((r) => r.props.accessibilityLabel.split(',')[0])).toEqual([
      'Meal plan', 'Macro targets', 'Exercise library', 'Progress', 'Food this week', 'Habits and check-in', 'Timeline', 'Fasting', 'Report',
      'Your plans', 'Membership', 'Notifications', 'Settings', 'Shortcuts', 'Health and sleep', 'Connected devices', 'Community',
    ]);
    expect(screen.queryByText(/recipe|grocery|prep/i)).toBeNull();
  });

  // STORE-ROWS-M (Apple 2.3.10): each phone reads only the health store it has. No cloud wearable can be connected in v1.
  it.each([
    ['ios', 'Apple Health', /Health Connect|Google|Android|wearable/i], ['android', 'Health Connect', /Apple|iPhone|wearable/i],
  ])('%s: Connected devices names %s alone, and no other phone is named on the page', async (os, own, foreign) => {
    setOS(os);
    mockHealthConnect = true;
    for (const healthPages of [false, true]) {
      mockFlags.healthPages = healthPages;
      await draw();
      expect(screen.getByTestId('you-row-Connections').props.accessibilityLabel).toBe(`Connected devices, ${own}`);
      expect(screen.getByText(own)).toBeTruthy();
      expect(screen.queryByText(foreign)).toBeNull();
      await screen.unmount();
    }
  });

  it('#SLEEP-PLACE op 2: Sleep and recovery leads Health and devices and opens Recovery; #TIMELINE-DOOR op 1: no Timeline row', async () => {
    mockFlags.healthPages = true;
    mockFlags.clientTimelineV2 = true;
    await draw();
    const rows = screen.getAllByTestId(/^you-row-/).map((r) => r.props.accessibilityLabel.split(',')[0]);
    expect(rows.slice(-3)).toEqual(['Sleep and recovery', 'Connected devices', 'Community']);
    expect(rows).not.toContain('Timeline');
    await fireEvent.press(screen.getByLabelText(/^Sleep and recovery,/));
    expect(mockNavigate).toHaveBeenLastCalledWith('Health', { bucket: 'recovery' });
  });

  it("coachless: Join a coach opens the coach-code sheet; every row stays", async () => {
    mockUser = { ...COACHED, coach_id: undefined };
    mockNeedsCoach = true;
    mockFlags.romanChat = true;
    await draw();
    expect(mockRing).toBeNull();
    expect(screen.queryByText(/This week/, { includeHiddenElements: true })).toBeNull();
    expect(screen.queryByText('Your coach')).toBeNull();
    expect(screen.getByText('Join a coach')).toBeTruthy();
    expect(screen.getByText('A coach builds your plan, checks in on you and unlocks Roman. Your own logging stays open.')).toBeTruthy();
    expect(screen.getByLabelText('Your plans')).toBeTruthy();
    expect(screen.getAllByTestId(/^you-row-/)).toHaveLength(17);
    await fireEvent.press(screen.getByText('Enter a coach code'));
    expect(screen.getByTestId('coach-code-sheet')).toBeTruthy();
    mockSheet?.onChoosePlan();
    expect(mockNavigate).toHaveBeenLastCalledWith('ClientPackages');
    mockSheet?.onMessageCoach();
    expect(mockNavigate).toHaveBeenLastCalledWith('Messages');
    expect(mockGet).not.toHaveBeenCalled();
  });

  // YOU-HEADINGS (BETTER-13, number 6). The store's switches; `under` reads the page from top to bottom, so each row is under the heading above it.
  const STORE = { youTabV2: true, clientPathCopilot: true, clientTimelineV2: true, healthPages: true, romanChat: true, communityTab: true };
  const under = (): Record<string, string[]> => {
    const groups: Record<string, string[]> = {};
    let last = '';
    for (const el of screen.getAllByText(/./)) {
      const said = String(el.props.children);
      if (el.props.accessibilityRole === 'header') { last = said; groups[last] = []; continue; }
      const row = screen.queryAllByTestId(/^you-row-/).find((r) => r.props.accessibilityLabel?.split(',')[0] === said);
      if (row && last) groups[last].push(said);
    }
    return groups;
  };
  const HEADINGS = {
    'Your plan': ['Your path', 'Meal plan', 'Macro targets', 'Exercise library'],
    'Your progress': ['Progress', 'Food this week', 'Habits and check-in', 'Fasting', 'Report'],
    Account: ['Your plans', 'Membership'],
    Settings: ['Notifications', 'Settings', 'Shortcuts'],
    'Health and devices': ['Sleep and recovery', 'Connected devices'],
    'Guidance and community': ['Community'],
  };
  it.each([['with a coach', false], ['with no coach', true]])('%s: every row stands under its own heading, in this order, and Sign out is under them all', async (_who, alone) => {
    mockUser = alone ? { ...COACHED, coach_id: undefined } : COACHED;
    mockNeedsCoach = alone;
    Object.assign(mockFlags, STORE);
    await draw();
    if (!alone) await screen.findByText('Sam Rivera');
    expect(Object.entries(under())).toEqual([['You', []], [alone ? 'Join a coach' : 'Your coach', []], ...Object.entries(HEADINGS)]);
    expect(screen.queryByText('Support')).toBeNull();
    const all = screen.getAllByText(/./).map((el) => String(el.props.children));
    expect(all.indexOf('Sign out')).toBeGreaterThan(all.indexOf('Community'));
  });

  it('with the older Timeline its row is under Your progress', async () => {
    Object.assign(mockFlags, STORE, { clientTimelineV2: false });
    await draw();
    expect(under()['Your progress']).toEqual(['Progress', 'Food this week', 'Habits and check-in', 'Timeline', 'Fasting', 'Report']);
  });

  it.each([['with a coach', false], ['with no coach', true]])('%s: no Roman row, by no switch: his door is on Home', async (_who, alone) => {
    mockUser = alone ? { ...COACHED, coach_id: undefined } : COACHED;
    mockNeedsCoach = alone;
    Object.assign(mockFlags, STORE);
    await draw();
    expect(screen.queryByTestId('you-row-RomanChat')).toBeNull();
    expect(screen.queryByLabelText(/^Roman\b/)).toBeNull();
  });

  it('coach error: says so, and Try again reads the coach again', async () => {
    mockGet.mockRejectedValueOnce(new Error('offline'));
    await draw();
    expect(await screen.findByText('Your coach did not load. Check the connection and try again.')).toBeTruthy();
    await fireEvent.press(screen.getByText('Try again'));
    expect(await screen.findByText('Sam Rivera')).toBeTruthy();
    expect(mockGet.mock.calls.filter(([u]) => u !== '/messages?limit=1')).toHaveLength(2); // FR-880R3: not the chat read
  });

  it('loading: the identity and coach wait, the rows are already there', async () => {
    mockUser = null;
    await draw();
    expect(screen.getAllByLabelText('Loading your account')).toHaveLength(2);
    expect(screen.getByLabelText('Your plans')).toBeTruthy();
  });

  it('Health and devices follows the wearable rule (hidden on Android without Health Connect)', async () => {
    setOS('android');
    await draw();
    expect(screen.queryByText('Health and devices')).toBeNull();
    expect(screen.queryByLabelText(/^Connected devices/)).toBeNull();
  });

  it("sign out uses today's confirm", async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    mockConfirm.mockResolvedValueOnce(null).mockResolvedValueOnce('Are you sure you want to sign out?');
    await draw();
    await fireEvent.press(screen.getByText('Sign out'));
    await waitFor(() => expect(mockConfirm).toHaveBeenCalledWith('u1'));
    expect(alert).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText('Sign out'));
    await waitFor(() => expect(alert).toHaveBeenCalled());
    const [title, message, buttons] = alert.mock.calls[0] as unknown as [string, string, Array<{ text: string; onPress?: () => void }>];
    expect([title, message, buttons.map((b) => b.text)]).toEqual(['Sign out', 'Are you sure you want to sign out?', ['Cancel', 'Sign out']]);
    buttons[1].onPress?.();
    expect(mockSignOut).toHaveBeenCalled();
    expect(screen.getByText('TGP Fitness v1.0.0')).toBeTruthy();
  });
});

// FR-880R3 (operator ruling, agent 173, two-way; Opus C3): You follows Home's rule. While the coaching chat is closed
// (either person's block) the coach card offers no "Message {coach}", and it waits for the answer, as Home does.
describe('a closed coaching chat', () => {
  const { COACH_CHAT_KEY } = jest.requireActual('../../../hooks/useCoachChatClosed');
  const { useBlockedUsersStore } = jest.requireActual('../../../store/blockedUsersStore');
  const thread = { closed: true };
  beforeEach(() => {
    thread.closed = true;
    mockGet.mockImplementation(async (u: string) =>
      u === '/messages?limit=1'
        ? { data: [], headers: thread.closed ? { 'x-conversation-closed': 'blocked_by_them' } : {} }
        : { data: { id: 'c1', name: 'Sam Rivera', avatar_url: null } });
  });
  afterEach(() => useBlockedUsersStore.setState({ blocked: [] }));

  it('the coach blocked me: the card keeps the coach, no Message button; a read that says open brings it back', async () => {
    await draw();
    expect(await screen.findByText('Sam Rivera')).toBeTruthy();
    expect(screen.queryByText('Message Sam')).toBeNull();
    await waitFor(() => expect(client.getQueryData([...COACH_CHAT_KEY, 'c1'])).toBe(true));
    expect(screen.queryByText('Message Sam')).toBeNull();
    expect(screen.queryByTestId('you-message-coach')).toBeNull();
    expect(screen.getByText('Your coach')).toBeTruthy();
    thread.closed = false;
    await act(async () => { await client.invalidateQueries({ queryKey: COACH_CHAT_KEY }); });
    await fireEvent.press(await screen.findByText('Message Sam'));
    expect(mockNavigate).toHaveBeenLastCalledWith('Messages');
  });

  it('I block my coach: the button leaves at once; my unblock brings it back', async () => {
    thread.closed = false;
    await draw();
    expect(await screen.findByText('Message Sam')).toBeTruthy();
    await act(async () => useBlockedUsersStore.setState({ blocked: [{ id: 'c1', displayName: 'Sam', blockedAt: '2026-10-24T00:00:00Z' }] }));
    expect(screen.queryByTestId('you-message-coach')).toBeNull();
    expect(screen.getByText('Sam Rivera')).toBeTruthy();
    await act(async () => useBlockedUsersStore.setState({ blocked: [] }));
    expect(await screen.findByText('Message Sam')).toBeTruthy();
  });
});

describe('B1: the Your plans line follows the plans', () => {
  const ENDING = { ...ACTIVE_PLAN, cancelAtPeriodEnd: true, nextChargeAt: null, accessEndsAt: NEXT, canCancel: false, canResume: true };
  const CHARGE = `Your plans, ${RENEWS}, Active`;
  const shows = (charge: boolean) => waitFor(() => expect(screen.getByLabelText(charge ? CHARGE : 'Your plans')).toBeTruthy());

  it.each<[string, unknown[], unknown[], 'back' | 'attached' | 'paid']>([
    ['ends the plan on Your plans, then comes Back', [ACTIVE_PLAN], [ENDING], 'back'],
    ['buys a renewing plan on Your plans, then comes Back', [], [ACTIVE_PLAN], 'back'],
    ['joins a coach whose code grants a plan, in the code sheet on You', [], [ACTIVE_PLAN], 'attached'],
    ['pays for a coach-code join in the package sheet over You', [], [ACTIVE_PLAN], 'paid'],
  ])('%s', async (_what, before, after, how) => {
    mockNeedsCoach = how !== 'back';
    if (mockNeedsCoach) mockUser = { ...COACHED, coach_id: undefined };
    mockPlans = [...before];
    await draw();
    if (how === 'attached') await fireEvent.press(screen.getByText('Enter a coach code'));
    await shows(before.length > 0);
    mockPlans = [...after];
    await act(async () => {
      if (how === 'back') mockFocus?.();
      else if (how === 'attached') mockSheet?.onAttached();
      else await clearPendingJoin(); // the paid join clears once the server shows the coach
    });
    await shows(after.includes(ACTIVE_PLAN));
  });

  it('a plan change (plansChanged: End, Keep, a purchase, a code join) outdates the line at once, before the new read answers', async () => {
    mockPlans = [ACTIVE_PLAN];
    await draw();
    await shows(true);
    let answer: (plans: unknown[]) => void = () => undefined;
    mockListPlans.mockImplementationOnce(() => new Promise((r) => { answer = r; }));
    await act(async () => plansChanged());
    await shows(false);
    await act(async () => answer([ENDING]));
    await shows(false);
  });

  it('a failed read promises no charge (the earlier line is not shown again)', async () => {
    mockPlans = [ACTIVE_PLAN];
    await draw();
    await shows(true);
    mockListPlans.mockRejectedValueOnce(new Error('offline'));
    await act(async () => mockFocus?.());
    await shows(false);
  });
});

describe('flag and tab', () => {
  it('youTabV2 is off by default; on, MoreIndex is You and the tab reader says You', () => {
    // Pins EXPO_PUBLIC_FF_YOU_TAB_V2 off: this test checks the shipped default.
    const saved = process.env.EXPO_PUBLIC_FF_YOU_TAB_V2;
    delete process.env.EXPO_PUBLIC_FF_YOU_TAB_V2;
    try {
      jest.isolateModules(() => expect(jest.requireActual('../../../config/featureFlags').featureFlags.youTabV2).toBe(false));
    } finally {
      if (saved !== undefined) process.env.EXPO_PUBLIC_FF_YOU_TAB_V2 = saved;
    }
    expect(NAV).toContain('name="MoreIndex"    component={featureFlags.youTabV2 ? YouScreen : MoreScreen}');
    expect(NAV).toContain("tabBarAccessibilityLabel: featureFlags.youTabV2 ? 'You' : 'Profile and more'");
  });
});
