/**
 * The coach Home (spec #688 6295886580, Style A; coachHomeV11, only with coachTabsV2: PK-2a): wins, tiles, alerts and rings
 * from b#1123's `home`, the overview alone without it; Needs you as the list counts it; ask-first Roman drafts; the wins
 * list; Reach-outs from the at-risk set the ring counts; a re-read on each return and after Send.
 */
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { AppState, StyleSheet, type TextStyle, type ViewStyle } from 'react-native';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import {
  parseHomeDay, ringSpecs, ringsCaption, winLine, winsHeadline, type HomeWin,
} from '../screens/coach/home-v11/homeDay';
import { ROMAN_DISCLOSURE, ROMAN_DISCLOSURE_LINES } from '../components/roman/romanVoice';
import { needsAndSteady } from '../screens/coach/home-v11/useCoachHomeV11';
import { heardOfRoman } from '../testSupport/whatRomanIs';
import { useBlockedUsersStore } from '../store/blockedUsersStore';
import { prefsStorage } from '../storage/mmkv';

const [mockNavigate, mockGet, mockPost, mockUnreadCounts, mockApprove, mockReject, mockUnread, mockDrafts] = Array.from({ length: 8 }, () => jest.fn());
const mockFocus = { current: true };
const mockHomeTab = { onTap: new Set<() => void>(), inFront: true };
const mockWindow = { width: 390, height: 844, scale: 3, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    navigate: mockNavigate,
    isFocused: () => mockHomeTab.inFront,
    addListener: (event: string, on: () => void) => {
      if (event === 'tabPress') mockHomeTab.onTap.add(on);
      return () => mockHomeTab.onTap.delete(on);
    },
  }),
  useIsFocused: () => mockFocus.current,
}));
jest.mock('react-native-safe-area-context', () => {
  const insets = { top: 47, bottom: 34, left: 0, right: 0 };
  return { useSafeAreaInsets: () => insets, SafeAreaInsetsContext: jest.requireActual('react').createContext(insets) };
});
jest.mock('react-native-svg', () => {
  const R = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  const El = ({ children, testID }: { children?: React.ReactNode; testID?: string }) => R.createElement(View, { testID }, children);
  return { __esModule: true, default: El, Circle: El };
});
jest.mock('@expo/vector-icons', () => {
  const R = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  const Icon = ({ name, color }: { name: string; color?: string }) => R.createElement(View, { testID: `icon-${name}`, ...{ iconColor: color } });
  return { Ionicons: Icon, MaterialIcons: Icon, MaterialCommunityIcons: Icon, Feather: Icon };
});
const mockHaptics = { softImpact: jest.fn(), mediumImpact: jest.fn(), selection: jest.fn(), lightImpact: jest.fn() };
jest.mock('../ui/haptics/haptics.service', () => ({ HapticService: mockHaptics }));
jest.mock('../services/commandCenterApi', () => ({
  ...jest.requireActual('../services/commandCenterApi'),
  __USING_MOCK_DATA: false,
  commandCenterApi: { getOverview: jest.fn() },
}));
jest.mock('../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a) },
  coachApi: { getUnreadCounts: () => mockUnreadCounts() },
}));
jest.mock('../api/coachAiExecutionApi', () => ({
  coachAiExecutionApi: { approveDraft: (id: string) => mockApprove(id), rejectDraft: (id: string) => mockReject(id) },
}));
const mockStore = { clients: [] as unknown[], filterStatus: 'active', loadError: null as string | null, loadClients: jest.fn() };
jest.mock('../store/coachStore', () => {
  const useCoachStore = (sel: (s: typeof mockStore) => unknown) => sel(mockStore);
  useCoachStore.getState = () => mockStore;
  return { useCoachStore };
});
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach' }) }));
jest.mock('../services/notificationsApi', () => ({ fetchUnreadCount: () => mockUnread() }));
jest.mock('../hooks/usePendingAiDrafts', () => ({ usePendingAiDrafts: () => mockDrafts() }));
const mockFlags = { coachHomeV11: true, romanChat: true, coachBrief: false, coachBriefGate: false, coachTabsV2: true, clientPathCopilot: false };
jest.mock('../config/featureFlags', () => ({ featureFlags: mockFlags }));
jest.mock('../screens/coach/command-center/CoachHomeCards', () => {
  const R = jest.requireActual<typeof import('react')>('react');
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return { __esModule: true, default: ({ part = 'all', brief = true }: { part?: string; brief?: boolean }) => R.createElement(Text, { testID: `cards-${part}` }, brief ? 'brief' : 'no brief') };
});
const mockScreen = (testID: string) => {
  const R = jest.requireActual<typeof import('react')>('react');
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return { __esModule: true, default: () => R.createElement(Text, { testID }, testID) };
};
jest.mock('../screens/coach/command-center/OverviewScreen', () => mockScreen('today-overview'));
jest.mock('../screens/coach/command-center/ActionQueueScreen', () => mockScreen('action-queue'));
jest.mock('../screens/coach/command-center/AtRiskScreen', () => mockScreen('at-risk'));
jest.mock('../screens/coach/command-center/WinStreaksScreen', () => mockScreen('win-streaks'));
jest.mock('../screens/coach/command-center/InboxScreen', () => mockScreen('inbox'));
const mockSources = { monthSoFar: jest.fn(), nextPayout: jest.fn(), ltv: jest.fn(), atRisk: jest.fn(), actionQueue: jest.fn(), pathChangeDrafts: jest.fn() };
jest.mock('../screens/coach/command-center/coachHomeSources', () => ({ get coachHomeSources() { return mockSources; } }));

// Required after the mocks above exist (an import would be hoisted above them).
// eslint-disable-next-line @typescript-eslint/no-var-requires
const CommandCenterScreen = require('../screens/coach/command-center/CommandCenterScreen').default as React.ComponentType;

const day = (offset: number) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const client = (id: string, firstName: string, lastName: string, activity: Record<string, unknown> | null) => ({
  id, firstName, lastName, email: `${id}@x.co`, role: 'client', status: 'active', createdAt: '2026-01-01T00:00:00Z', activity,
});
const overview = (roster: number) => ({
  roster_size: roster, active_today: roster ? 21 : 0, check_in_rate_7day: 0.82, open_alerts: 3,
  at_risk_count: roster ? 2 : 0, win_streak_count: 9, unread_messages: 1, pending_actions: 0,
});
const draft = (id: string) => ({ capability: 'draft.coach_message', subject_user_id: id, message: 'Write a short congratulations.' });
const win = (n: number): HomeWin => ({
  id: `w${n}`, kind: 'checkin_streak', client_id: `c${n}`, client_name: `Client${n} Last`, at: '2026-10-20T10:00:00Z',
  streak_days: 7, draft: draft(`c${n}`) as HomeWin['draft'],
});
const rings = (goal = 5) => ({ check_ins: { reviewed: 5, submitted: 9 }, replies: { answered: 1, received: 1 }, reach_outs: { contacted: 2, goal } });
const home = (wins: unknown[], count = wins.length, goal = 5) => ({ wins: { count, items: wins }, rings: rings(goal) });
const risk = (id: string, display_name: string, top_factor: string) => ({ user_id: id, display_name, bucket: 'red', risk_score: null, last_active_at: null, top_factor, days_since_checkin: 5 });
const summary = (netCents: number) => ({ currency: 'usd', changeCents: null, totals: { netCents, chargeCount: netCents ? 3 : 0 } });
const overviewReads = () => mockGet.mock.calls.filter(([url]) => url === '/coach/command-center/overview').length;

beforeEach(() => {
  jest.clearAllMocks();
  Object.assign(mockFlags, { coachHomeV11: true, coachTabsV2: true, romanChat: true, clientPathCopilot: false });
  mockSources.actionQueue.mockResolvedValue([]);
  mockSources.pathChangeDrafts.mockResolvedValue([]);
  mockFocus.current = true;
  mockWindow.fontScale = 1;
  mockUnread.mockResolvedValue(2);
  mockGet.mockResolvedValue({ data: { ...overview(30), home: home([win(1), win(2), win(3), win(4)], 12) } });
  Object.assign(mockStore, { filterStatus: 'active', loadError: null });
  mockStore.clients = [
    client('c1', 'Maya', 'Ortiz', { lastActiveOn: day(-8), checkInsToReview: 0 }),
    client('c2', 'Ana', 'Ruiz', { lastActiveOn: day(0), checkInsToReview: 2 }),
    client('c3', 'Ben', 'Cole', { lastActiveOn: day(0), checkInsToReview: 0 }),
    client('c4', 'Dee', 'Fox', { lastActiveOn: day(-1), checkInsToReview: 0 }),
  ];
  mockStore.loadClients.mockResolvedValue(undefined);
  mockUnreadCounts.mockResolvedValue({ data: { total: 0, by_client: {} } });
  mockSources.ltv.mockResolvedValue({ active_client_count: 30, churn_rate_pct: 5, mrr_30d_ago_cents: 100000 });
  mockSources.monthSoFar.mockResolvedValue(summary(214000));
  mockSources.nextPayout.mockResolvedValue({ amountCents: 48600, currency: 'usd', arrivalDate: null });
  mockSources.atRisk.mockResolvedValue([risk('r1', 'Jordan Ellis', 'No check-in for 5 days'), risk('r2', 'Priya Nair', 'Food logging stopped')]);
  mockDrafts.mockReturnValue({
    data: { drafts: ['draft.assign_workout', 'draft.assign_workout', 'draft.send_notification', 'draft.coach_message'].map((capability, i) => ({ id: `d${i}`, capability })) },
    refetch: jest.fn(),
  });
  mockPost.mockResolvedValue({ data: { enabled: true, provider: 'anthropic', reply: 'Seven days straight, Client1. Proud of you.', approval: { required: true, status: 'pending', draft_id: 'dr-1' } } });
  mockApprove.mockResolvedValue({ ok: true });
  mockReject.mockResolvedValue({ ok: true });
});

async function renderHome() {
  const view = await render(<CommandCenterScreen />);
  await waitFor(() => expect(view.queryAllByTestId(/^home-(hero-zero|hero-wins|hero-today|tiles)$/).length).toBeGreaterThan(0)); // the overview is in
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  return view;
}
type View = Awaited<ReturnType<typeof renderHome>>;
const label = (v: View, id: string) => v.getByTestId(id).props.accessibilityLabel as string;
const press = (v: View, ...ids: string[]) => ids.reduce((p, id) => p.then(() => fireEvent.press(v.getByTestId(id))), Promise.resolve());

it('BRIEF-OPENS: the day\u2019s brief comes up over this Home, only with Concept A on', async () => {
  const hours = jest.spyOn(Date.prototype, 'getHours').mockReturnValue(7);
  AppState.currentState = 'active';
  const base = mockGet.getMockImplementation()!;
  const brief = { id: 'b-1', brief_date: day(0), status: 'generated', summary: { date: day(0), brief_mode: 'solo_coach', generated_by: 'ai', narrative: 'Good morning.', action_items: [] } };
  mockGet.mockImplementation((url: string, ...rest: unknown[]) => (url === '/coach/brief/today' ? Promise.resolve({ data: brief }) : base(url, ...rest)));
  const opened = () => mockNavigate.mock.calls.filter(([tab, to]) => tab === 'SettingsStack' && to?.screen === 'CoachBrief').length;
  try {
    Object.assign(mockFlags, { coachBrief: true, coachBriefGate: false });
    await (await renderHome()).unmount();
    expect(opened()).toBe(0);
    Object.assign(mockFlags, { coachBriefGate: true });
    await renderHome();
    await waitFor(() => expect(opened()).toBe(1));
  } finally {
    Object.assign(mockFlags, { coachBrief: false, coachBriefGate: false });
    hours.mockRestore();
  }
});

describe('coach Home, flag on, with home (b#1123) and on an older server without it', () => {
  it('the row over Streaks, Inbox and Actions has no "At risk" (#CABO-E75); its first tab comes back to the Home', async () => {
    const v = await renderHome();
    await press(v, 'home-row-streaks');
    expect(v.getAllByTestId(/^command-center-tab-/).map((t) => t.props.accessibilityLabel)).toEqual(['Home tab', 'Streaks tab', 'Inbox tab', 'Actions tab']);
    await press(v, 'command-center-tab-overview');
    expect(v.getByTestId('home-row-streaks')).toBeTruthy();
  });
  it('asks for include=home and draws the wins hero with one win, tiles and rings, and no Open alerts row', async () => {
    const v = await renderHome();
    expect(mockGet).toHaveBeenCalledWith('/coach/command-center/overview', { params: { include: 'home' } });
    expect(v.getByText('12')).toBeTruthy();
    expect(v.getByText('wins this week')).toBeTruthy();
    expect(['w1', 'w2', 'w3', 'w4'].map((w) => !!v.queryByTestId(`home-win-${w}`))).toEqual([true, false, false, false]);
    expect(v.queryByTestId('home-tile-checkins')).toBeNull();
    expect(v.getByText('REACH-OUTS').props.numberOfLines).toBeUndefined();
    expect(v.getByText("Approve Roman's drafts\u00a0→").props.numberOfLines).toBeUndefined();
    expect(Object.fromEntries(['home-tile-active', 'home-tile-stayed', 'home-ring-check_ins', 'home-ring-replies', 'home-ring-reach_outs', 'home-wins-all'].map((id) => [id, label(v, id)]))).toEqual({
      'home-tile-active': '21 of 30 checked in today', 'home-tile-stayed': '95% stayed · this month',
      'home-ring-check_ins': 'Check-ins, 5 of 9', 'home-ring-replies': 'Replies, 1 of 1',
      'home-ring-reach_outs': 'Reach-outs, 2 of 5', 'home-wins-all': '12 wins this week. See all',
    });
    expect([!!v.getByText('The day is in motion. Close the rings as you go.'), v.getByText('5/9').props]).toEqual([true, expect.objectContaining({ numberOfLines: 1, maxFontSizeMultiplier: 1 })]); // 112/140 fits (LO B2; FitText.test)
    expect(v.queryByTestId('command-center-settings')).toBeNull(); // no tab row on the Home itself
    expect(v.queryByTestId('home-alerts')).toBeNull(); // alerts fold into Needs you (#197-E5)
    expect(v.getByTestId('cards-setup')).toBeTruthy(); // the setup checklist on the hero, the push ask and brief under it
    expect(v.queryByTestId('cards-all')).toBeNull();
    expect(v.getByTestId('cards-below').props.children).toBe('brief');
  });
  it('counts Needs you as the list does, names the most urgent, and opens the list', async () => {
    const v = await renderHome();
    // Maya: last logged 8 days ago (nudge); Ana: 2 check-ins to review. Ben and Dee are steady.
    expect(label(v, 'home-needs')).toMatch(/^Needs you, 2\. /);
    await press(v, 'home-needs');
    expect(mockNavigate).toHaveBeenCalledWith('ClientsStack', { screen: 'ClientsList', params: { view: 'needs' }, pop: true });
    expect([label(v, 'home-row-steady'), label(v, 'home-row-all'), label(v, 'home-row-streaks')]).toEqual(['Steady, 2, 1 logged today', 'All 30 clients, Open Clients', 'Streaks, 9']);
  });
  it("leaves a client blocked earlier on this phone out of Needs you on a cold start, as the list does (LO m#866 B2)", async () => {
    const KEY = 'blocked_user_ids_v1:coach-1';
    useBlockedUsersStore.setState({ blocked: [], hydrated: false, userId: null }); // app start: nothing read yet
    await prefsStorage.set(KEY, JSON.stringify([{ id: 'c1', displayName: 'Maya Ortiz', role: 'client', blockedAt: '2026-10-20T10:00:00Z' }]));
    // The server's list names her too: GET /users/blocks's answer replaces this phone's copy (FX-872).
    const base = mockGet.getMockImplementation()!;
    mockGet.mockImplementation((url: string, ...rest: unknown[]) => (url === '/users/blocks'
      ? Promise.resolve({ data: { blocked: [{ blockedId: 'c1', displayName: 'Maya Ortiz', blockedAt: '2026-10-20T10:00:00Z' }] } }) : base(url, ...rest)));
    try {
      const v = await renderHome();
      // Maya would get Nudge (8 days quiet); blocked, she has no action, so she is steady, as on the Needs you list.
      await waitFor(() => expect(label(v, 'home-needs')).toBe('Needs you, 1. Ana Ruiz, 2 check-ins to review. Attention 0, Routine 1'));
      expect(label(v, 'home-row-steady')).toBe('Steady, 3, 1 logged today');
    } finally {
      await prefsStorage.delete(KEY);
      useBlockedUsersStore.setState({ blocked: [], hydrated: false, userId: null });
    }
  });
  it("reads the coach's block list once on a Home mount: the Plan ended list takes the Home's read (LO m#866 C1)", async () => {
    const blockReads = () => mockGet.mock.calls.filter(([url]) => url === '/users/blocks').length;
    await renderHome();
    await waitFor(() => expect(blockReads()).toBeGreaterThan(0));
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(blockReads()).toBe(1);
  });
  describe('UNPAID-CHOICE-M: the card of the unpaid plans', () => {
    const waits = (id: string, client_name: string, state = 'waiting') => ({
      id, client_id: id, client_name, plan_name: 'Strength Coaching', amount_cents: 7900, currency: 'usd', unpaid_since: '2026-12-18T17:00:00.000Z',
      closed_since: '2026-12-28T17:00:00.000Z', plan_ended: false, free_plan_names: ['Getting started'], state,
    });
    const unpaid = (answer: () => Promise<unknown>) => {
      const base = mockGet.getMockImplementation()!;
      mockGet.mockImplementation((url: string, ...rest: unknown[]) => (url === '/v1/coach/unpaid-choices' ? answer() : base(url, ...rest)));
    };
    const cards = (v: View) => v.getByTestId('home-page').children.map((c) => (typeof c === 'string' ? c : c.props.testID));
    it('point 1: right under Needs you, above everything else; point 3: Needs you, its number and its list as before', async () => {
      const before = cards(await renderHome());
      expect(before[0]).toBe('home-needs');
      unpaid(async () => ({ data: { total: 2, items: [waits('c3', 'Riley Hart'), waits('c4', 'Jordan Lee', 'removing')] } }));
      const v = await renderHome();
      await waitFor(() => expect(v.getByTestId('home-unpaid')).toBeTruthy());
      expect(cards(v)).toEqual(['home-needs', 'home-unpaid', ...before.slice(1)]);
      expect(label(v, 'home-unpaid')).toBe("Riley's plan is unpaid. Choose what happens next");
      expect(label(v, 'home-needs')).toMatch(/^Needs you, 2\. /);
      expect(v.getByTestId('home-needs').props.accessibilityLabel).not.toMatch(/unpaid|Riley/);
      await press(v, 'home-unpaid');
      expect(mockNavigate).toHaveBeenCalledWith('ClientsStack', { screen: 'UnpaidChoices', params: { from: 'home' }, initial: false });
    });
    it.each([
      ['an older server (404)', () => Promise.reject({ response: { status: 404 } })],
      ['an assistant coach (403)', () => Promise.reject({ response: { status: 403 } })],
      ['nobody waits', async () => ({ data: { total: 0, items: [] } })],
    ])('point 2, attack e: %s: the Home as it is today', async (_, answer) => {
      const before = cards(await renderHome());
      unpaid(answer);
      const v = await renderHome();
      expect([cards(v), v.queryByTestId('home-unpaid')]).toEqual([before, null]);
    });
    it('point 2: a pull on the Home reads it again', async () => {
      const answer = jest.fn(async () => ({ data: { total: 0, items: [] as unknown[] } }));
      unpaid(answer);
      const v = await renderHome();
      expect(answer).toHaveBeenCalledTimes(1);
      answer.mockResolvedValue({ data: { total: 1, items: [waits('c3', 'Riley Hart')] } });
      type Host = { props: { refreshControl?: { props: { onRefresh: () => void } } }; children: (Host | string)[] };
      const pull = (n: Host): Host['props']['refreshControl'] => n.props.refreshControl ?? n.children.map((c) => (typeof c === 'string' ? undefined : pull(c))).find(Boolean);
      const soon = mockGet.getMockImplementation()!; // as on a phone, the spinner is drawn before the overview is there
      mockGet.mockImplementation((url: string, ...rest: unknown[]) => (url === '/coach/command-center/overview' ? new Promise((r) => setTimeout(r, 20)).then(() => soon(url, ...rest)) : soon(url, ...rest)));
      await act(async () => { pull(v.container as unknown as Host)!.props.onRefresh(); });
      await waitFor(() => expect(v.getByTestId('home-unpaid')).toBeTruthy());
      expect(answer).toHaveBeenCalledTimes(2);
    });
  });
  it.each([
    ['home-drafts', 'ClientsStack', { screen: 'PendingAiDrafts', initial: false }],
    ['home-ask-roman', 'SettingsStack', { screen: 'RomanChat', initial: false }],
    ['home-bell', 'ClientsStack', { screen: 'NotificationCenter', initial: false }],
    ['home-gear', 'SettingsStack', { screen: 'SettingsHome', pop: true }],
    ['home-month', 'MoneyStack', { screen: 'CoachMoney', pop: true }],
  ])('%s opens %s', async (id, stack, params) => {
    const v = await renderHome();
    await press(v, id);
    expect(mockNavigate).toHaveBeenCalledWith(stack, params);
  });
  it.each([[1, 'Ask,Workouts,Approve', true], [1.3, 'Approve,Workouts,Ask', false]])('orders the Roman card for the first screen at %sx text, the win line only at 1x (LS B2)', async (scale, order, winLine) => {
    mockWindow.fontScale = scale;
    const v = await renderHome();
    const seen = v.getAllByText(/^(Approve Roman|Ask Roman)|Workouts$/).map((n) => /^(Approve|Ask|Workouts)/.exec(String(n.props.children))?.[1]); // screen order
    expect([[...new Set(seen.filter(Boolean))].join(), !!v.queryByTestId('home-win-w1'), label(v, 'home-wins-all')]).toEqual([order, winLine, '12 wins this week. See all']);
  });
  it.each([[1, 0], [1.3, 0], [2, 0], [1, 3], [1.3, 3]])('what Roman is stands on the Roman card with Ask Roman, at %sx text with %s drafts, and is heard with it, before the tap, once (ROMAN-NOTICE-M)', async (scale, drafts) => {
    mockWindow.fontScale = scale;
    if (!drafts) mockDrafts.mockReturnValue({ data: { drafts: [] }, refetch: jest.fn() });
    const v = await renderHome();
    const card = within(v.getByTestId('home-roman'));
    expect(!!card.queryByTestId('home-drafts')).toBe(drafts > 0);
    expect(card.getByTestId('home-ask-roman')).toBeTruthy();
    const line = card.getByText(ROMAN_DISCLOSURE_LINES);
    // Beside the words that are tapped, in the row that was there: no height. With large text, or with drafts, on lines of its own.
    expect((StyleSheet.flatten((line.parent as unknown as { props: { style?: ViewStyle } }).props.style) as ViewStyle).flexDirection === 'row').toBe(scale === 1 && !drafts);
    expect(heardOfRoman(v)).toEqual([`Ask Roman. ${ROMAN_DISCLOSURE}`]);
    expect(label(v, 'home-ask-roman')).toBe(heardOfRoman(v)[0]);
  });
  it("labels Roman's drafts", async () => {
    const v = await renderHome();
    expect(label(v, 'home-drafts')).toBe("Approve Roman's drafts, 3");
  });
  it("asks first before Roman writes to a win's client, cannot close while Roman writes, sends only on Send, then re-reads", async () => {
    let answer: (v: unknown) => void = () => undefined;
    mockPost.mockReturnValueOnce(new Promise((r) => { answer = r; }));
    const v = await renderHome();
    await press(v, 'home-wins-all', 'home-list-w1');
    expect(v.getByText('Ask Roman to write to Client1?')).toBeTruthy();
    expect(mockPost).not.toHaveBeenCalled();
    await press(v, 'home-draft-ask');
    expect(mockPost).toHaveBeenCalledWith('/ai/gateway/invoke', draft('c1'));
    await fireEvent.press(v.getAllByLabelText('Close').slice(-1)[0]); // the scrim, while Roman writes
    expect(v.getByTestId('home-draft-sheet')).toBeTruthy();
    await act(async () => answer({ data: { enabled: true, provider: 'anthropic', reply: 'Proud of you.', approval: { required: true, draft_id: 'dr-1' } } }));
    await waitFor(() => expect(v.getByTestId('home-draft-text')).toBeTruthy());
    expect(mockApprove).not.toHaveBeenCalled();
    const before = overviewReads();
    await press(v, 'home-draft-send');
    expect(mockApprove).toHaveBeenCalledWith('dr-1');
    expect(v.getByText('Sent to Client1')).toBeTruthy();
    await waitFor(() => expect(overviewReads()).toBe(before + 1)); // the rings move after Send
  });
  it('turns a written draft down on Not now, so nothing waits to be sent', async () => {
    const v = await renderHome();
    await press(v, 'home-wins-all', 'home-list-w2', 'home-draft-ask');
    await waitFor(() => expect(v.getByTestId('home-draft-text')).toBeTruthy());
    await press(v, 'home-draft-close');
    expect(mockReject).toHaveBeenCalledWith('dr-1');
    expect(mockApprove).not.toHaveBeenCalled();
    expect(v.queryByTestId('home-draft-sheet')).toBeNull();
  });
  it('says nothing was sent when Roman is off, and offers no Send', async () => {
    mockPost.mockResolvedValue({ data: { enabled: false, provider: 'stub', reply: '', approval: { required: false, draft_id: null } } });
    const v = await renderHome();
    await press(v, 'home-wins-all', 'home-list-w1', 'home-draft-ask');
    expect(v.getByText('Roman cannot write this now. Nothing was sent.')).toBeTruthy();
    expect([v.queryByTestId('home-draft-send'), label(v, 'home-draft-ask')]).toEqual([null, 'Try again']); // says what it shows (LO C1)
  });
  it("opens the wins list from the headline, and a win's ask-first draft in that same sheet, back to the list (B3, LO B1)", async () => {
    const v = await renderHome();
    await press(v, 'home-wins-all');
    expect(v.getByText('Wins this week')).toBeTruthy();
    expect(['w1', 'w2', 'w3', 'w4'].map((w) => label(v, `home-list-${w}`))).toEqual([1, 2, 3, 4].map((n) => `Client${n} hit a 7-day check-in streak. Ask Roman to congratulate Client${n}`));
    await press(v, 'home-list-w4');
    expect([!!v.getByText('Ask Roman to write to Client4?'), v.getAllByLabelText('Close').length, mockPost.mock.calls.length]).toEqual([true, 1, 0]);
    await press(v, 'home-draft-close');
    expect([!!v.queryByTestId('home-draft-sheet'), !!v.queryByTestId('home-list-w4')]).toEqual([false, true]);
    await press(v, 'home-list-close');
    expect(v.queryByTestId('home-list-sheet')).toBeNull();
  });
  it('lists the at-risk clients the Reach-outs ring counts, with the server reason, ask-first (B1)', async () => {
    const v = await renderHome();
    await press(v, 'home-ring-reach_outs');
    expect([label(v, 'home-list-r1'), label(v, 'home-list-r2')]).toEqual(['Reach out to Jordan Ellis?', 'Reach out to Priya Nair?']);
    expect(v.getByText('No check-in for 5 days')).toBeTruthy();
    expect(v.queryByTestId('home-list-c1')).toBeNull(); // the Needs you list's rule is not this ring's
    expect(v.queryByTestId('home-list-mark-r1')).toBeNull(); // an older server sends no contacted_ids: no row is marked
    await press(v, 'home-list-r1');
    expect(v.getByText('Ask Roman to write to Jordan?')).toBeTruthy();
    await press(v, 'home-draft-ask');
    expect(mockPost).toHaveBeenCalledWith('/ai/gateway/invoke', expect.objectContaining({ capability: 'draft.coach_message', subject_user_id: 'r1' }));
    expect(mockPost.mock.calls[0][1].message).toMatch(/For you only, never say it to them: No check-in for 5 days\./); // LO C4
  });
  it('marks the Reach-outs rows the coach already reached today, and only those (REACHED-TODAY)', async () => {
    const r = rings();
    mockGet.mockResolvedValue({ data: { ...overview(30), home: { ...home([win(1)], 1), rings: { ...r, reach_outs: { ...r.reach_outs, contacted_ids: ['r2', 'moved-away'] } } } } });
    const v = await renderHome();
    await press(v, 'home-ring-reach_outs');
    expect([label(v, 'home-list-r1'), label(v, 'home-list-r2')]).toEqual(['Reach out to Jordan Ellis?', 'Reach out to Priya Nair? Reached out today']);
    expect([!!v.queryByTestId('home-list-mark-r1'), !!v.queryByTestId('home-list-mark-r2')]).toEqual([false, true]);
    expect(v.getAllByText('Reached out today')).toHaveLength(1);
  });
  it.each([
    ['the ring has no goal', () => mockGet.mockResolvedValue({ data: { ...overview(30), home: home([win(1)], 1, 0) } })],
    ['the at-risk list is empty', () => mockSources.atRisk.mockResolvedValue([])],
    ['the at-risk read fails', () => mockSources.atRisk.mockRejectedValue(new Error('down'))],
  ])('draws Reach-outs as not tappable when %s', async (_, arrange) => {
    arrange();
    const v = await renderHome();
    expect(v.getByTestId('home-ring-reach_outs').props.accessibilityRole).not.toBe('button');
  });
  it('re-reads the day, roster and at-risk list on each return to the Home, not on blur (B2), and stops the win turn on blur (LO C2)', async () => {
    const [run, stop, v] = [jest.spyOn(global, 'setInterval'), jest.spyOn(global, 'clearInterval'), await renderHome()]; const turns = () => run.mock.results.filter((r, i) => run.mock.calls[i][1] === 6000 && !stop.mock.calls.some(([id]) => id === r.value)).length;
    expect([overviewReads(), turns()]).toEqual([1, 1]);
    mockFocus.current = false;
    await act(async () => v.rerender(<CommandCenterScreen />));
    expect([overviewReads(), turns()]).toEqual([1, 0]);
    mockFocus.current = true;
    await act(async () => v.rerender(<CommandCenterScreen />));
    await waitFor(() => expect(overviewReads()).toBe(2));
    expect(mockSources.atRisk).toHaveBeenCalledTimes(2);
    expect(mockStore.loadClients).toHaveBeenCalledTimes(2); // mount and the return, not twice on mount (LO C1)
  });
  it("draws the overview's own figure and tiles and no rings or wins (no invented number)", async () => {
    mockGet.mockResolvedValue({ data: overview(30) });
    const v = await renderHome();
    expect(v.getByText('CHECKED IN TODAY')).toBeTruthy();
    expect(['home-hero-today', 'home-hero-wins', 'home-rings', 'home-tile-active', 'home-tile-checkins'].map((id) => !!v.queryByTestId(id))).toEqual([true, false, false, false, false]);
  });
  it('leaves Stayed out when there is no real base', async () => {
    mockSources.ltv.mockResolvedValue({ active_client_count: 0, churn_rate_pct: 0, mrr_30d_ago_cents: 0 });
    expect((await renderHome()).queryByTestId('home-tile-stayed')).toBeNull();
  });
});

describe('coach Home at zero clients, at 1,000 and on failures', () => {
  it('says so at zero clients: no tiles, empty Needs you, Roman waits, no brief, no Clients rows', async () => {
    mockGet.mockResolvedValue({ data: { ...overview(0), home: home([], 0, 0) } });
    mockStore.clients = [];
    mockDrafts.mockReturnValue({ data: { drafts: [] }, refetch: jest.fn() });
    mockSources.monthSoFar.mockResolvedValue(summary(0));
    mockSources.nextPayout.mockResolvedValue(null);
    const v = await renderHome();
    expect(v.getByTestId('home-hero-zero')).toBeTruthy();
    expect(v.queryByTestId('home-tiles')).toBeNull();
    for (const t of ['Clients who need you show here, most urgent first.', 'Roman drafts replies and workout changes for you once clients join.', 'Your day fills in when your first client joins.', 'Nothing earned yet this month.']) {
      expect(v.getByText(t)).toBeTruthy();
    }
    expect(v.getByTestId('cards-below').props.children).toBe('no brief'); // OPERATOR RULING 6296068749
    expect(v.queryByTestId('home-clients')).toBeNull();
    expect(v.getByTestId('home-ring-reach_outs').props.accessibilityRole).not.toBe('button');
  });
  it('groups the thousands at 1,000 clients', async () => {
    mockGet.mockResolvedValue({ data: { ...overview(1000), active_today: 1000, home: home([win(1)]) } });
    const v = await renderHome();
    expect([label(v, 'home-tile-active'), label(v, 'home-row-all')]).toEqual(['1,000 of 1,000 checked in today', 'All 1,000 clients, Open Clients']);
  });
  // Owner 10-26 13:5x "4.) approve all wording": "Your 1 client" for one client only; every other count keeps "All {n} clients".
  it.each([
    [0, null],
    [1, 'Your 1 client, Open Clients'],
    [2, 'All 2 clients, Open Clients'],
  ] as const)('names the clients row for %i clients', async (n, want) => {
    mockGet.mockResolvedValue({ data: { ...overview(n), active_today: n, home: home(n ? [win(1)] : [], n ? 1 : 0) } });
    const v = await renderHome();
    if (want === null) {
      expect(v.queryByTestId('home-clients')).toBeNull();
      expect(v.queryByText(/All 0 clients|Your 0 client/)).toBeNull();
      return;
    }
    expect(label(v, 'home-row-all')).toBe(want);
    expect(within(v.getByTestId('home-row-all')).getByText(want.replace(', Open Clients', ''))).toBeTruthy();
    expect(v.queryByText(n === 1 ? 'All 1 clients' : 'Your 2 client')).toBeNull();
  });
  it('says so with Try again when the overview cannot load', async () => {
    mockGet.mockRejectedValue(new Error('down'));
    const v = await render(<CommandCenterScreen />);
    await waitFor(() => expect(v.getByTestId('home-retry')).toBeTruthy());
    mockGet.mockResolvedValue({ data: { ...overview(30), home: home([win(1)]) } });
    await press(v, 'home-retry');
    await waitFor(() => expect(v.getByTestId('home-hero-wins')).toBeTruthy());
  });
  it('tells a failed Needs you or drafts read from an empty one, with Try again', async () => {
    Object.assign(mockStore, { loadError: 'Clients did not load. Check the connection and try again.', clients: [] });
    mockDrafts.mockReturnValue({ data: undefined, isError: true, error: new Error('x'), refetch: jest.fn() });
    const v = await renderHome();
    expect(['home-needs-error', 'home-drafts-error', 'home-month'].map((id) => !!v.queryByTestId(id))).toEqual([true, true, true]);
  });
  it('says Needs you did not load on both first and cached unread failures, never "Nobody needs you" (LS B1)', async () => {
    mockStore.clients = [client('c3', 'Ben', 'Cole', { lastActiveOn: day(0), checkInsToReview: 0 })];
    mockUnreadCounts.mockRejectedValueOnce(new Error('down'));
    const v = await renderHome();
    expect([!!v.queryByTestId('home-needs-error'), !!v.queryByText('Nobody needs you right now.'), !!v.queryByTestId('home-row-steady')]).toEqual([true, false, false]);
    mockUnreadCounts.mockResolvedValue({ data: { total: 1, by_client: { c3: 1 } } });
    await press(v, 'home-needs-error-retry');
    await waitFor(() => expect(label(v, 'home-needs')).toMatch(/^Needs you, 1\. Ben Cole/));
    mockUnreadCounts.mockRejectedValueOnce(new Error('down'));
    for (const f of [false, true]) { mockFocus.current = f; await act(async () => v.rerender(<CommandCenterScreen />)); } // away and back
    await waitFor(() => expect(mockUnreadCounts).toHaveBeenCalledTimes(3));
    expect(v.queryByTestId('home-needs-error')).toBeTruthy();
    expect(v.queryByTestId('home-needs')).toBeNull(); // retained data is not a verified latest read
  });
  it('draws no Needs you count while the Clients list is on Archived', async () => {
    mockStore.filterStatus = 'archived';
    const v = await renderHome();
    expect(label(v, 'home-needs')).toBe('Needs you. Open the list');
    expect(mockStore.loadClients).not.toHaveBeenCalled();
  });
});

describe('coach Home off', () => {
  // PK-2a: never without its Money tab (coachTabsV2).
  it.each([[{ coachHomeV11: false }], [{ coachTabsV2: false }]])("keeps today's Overview with %o", async (flags) => {
    Object.assign(mockFlags, flags);
    const v = await render(<CommandCenterScreen />);
    expect(v.getByTestId('today-overview')).toBeTruthy();
    expect(v.queryByTestId('coach-home-v11')).toBeNull();
    expect(mockGet).not.toHaveBeenCalled();
  });
});

describe('homeDay, pure', () => {
  it('reads home, leaving out a malformed or unknown win and a draft about anyone else', () => {
    const h = parseHomeDay(home([
      win(1), { ...win(2), kind: 'mystery' }, { ...win(3), draft: draft('someone-else') },
      { id: 'w5', kind: 'lifting_best', client_id: 'c5', client_name: 'Rae Kim', at: 'x', exercise: 'Bench Press', weight_lbs: 205, reps: 3, draft: draft('c5') },
      { id: 'w6', kind: 'goal_weight', client_id: 'c6', client_name: 'Lou Park', at: 'x', weight_lbs: 179.6, goal_weight_lbs: 180, draft: draft('c6') },
    ], 9));
    expect(h?.wins.count).toBe(9);
    expect(h?.wins.items.map(winLine)).toEqual(['Client1 hit a 7-day check-in streak', 'Rae set a best: Bench Press, 205 lb for 3', 'Lou reached goal weight, 180 lb']);
  });
  it('is absent without a readable wins count, and draws no rings it cannot read', () => {
    expect([parseHomeDay(undefined), parseHomeDay({ wins: { count: -1, items: [] } })]).toEqual([null, null]);
    expect(parseHomeDay({ wins: { count: 2, items: [] }, rings: { check_ins: { reviewed: 1 } } })?.rings).toBeNull();
    const ids = (contacted_ids: unknown) => parseHomeDay({ wins: { count: 2, items: [] }, rings: { ...rings(), reach_outs: { contacted: 2, goal: 5, contacted_ids } } })?.rings?.reach_outs;
    expect([ids(['r1', 7, '', 'r2']), ids('r1'), ids(undefined)]).toEqual([
      { contacted: 2, goal: 5, contacted_ids: ['r1', 'r2'] }, { contacted: 2, goal: 5 }, { contacted: 2, goal: 5 },
    ]); // REACHED-TODAY: unreadable ids mark no row and never cost the rings
  });
  it('words the hero and captions the rings', () => {
    expect(winsHeadline(1)).toEqual({ value: '1', unit: 'win this week' });
    const zero = { reviewed: 0, submitted: 0 };
    expect([
      ringsCaption(ringSpecs({ check_ins: { reviewed: 2, submitted: 2 }, replies: { answered: 0, received: 0 }, reach_outs: { contacted: 5, goal: 5 } }), 10),
      ringsCaption(ringSpecs({ check_ins: zero, replies: { answered: 0, received: 0 }, reach_outs: { contacted: 0, goal: 0 } }), 10),
    ]).toEqual(['Every ring is closed for today.', 'Nothing to close yet today.']);
  });
  it('splits the roster into Needs you and Steady by the list rule, archived left out', () => {
    const rows = needsAndSteady([
      client('a', 'A', 'One', { lastActiveOn: day(0), checkInsToReview: 0 }),
      client('b', 'B', 'Two', { lastActiveOn: day(0), checkInsToReview: 0 }),
      { ...client('z', 'Z', 'Gone', null), status: 'archived' },
    ] as never, { b: 2 }, new Date());
    expect([rows.needs.map((r) => r.client.id), rows.needs[0].reason.text, rows.steady]).toEqual([['b'], '2 new messages', { count: 1, loggedToday: 1 }]);
    // A blocked client's Reply is no action (needsYouReason, the list's rule): steady, not Needs you (LO m#866 B2).
    const blocked = needsAndSteady([client('b', 'B', 'Two', { lastActiveOn: day(0), checkInsToReview: 0 })] as never, { b: 2 }, new Date(), new Set(['b']));
    expect([blocked.needs.length, blocked.steady.count]).toEqual([0, 1]);
  });
});

describe('coach Home flag wiring', () => {
  const ROOT = path.resolve(__dirname, '..', '..');
  const read = (...p: string[]) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
  it('adds no Money tab of its own, and names the first tab "Home" only with the new Home', () => {
    const nav = read('src', 'navigation', 'CoachNavigator.tsx');
    expect(nav.match(/name="MoneyStack"/g)).toHaveLength(1);
    expect(nav).toMatch(/const homeTabLabel = tabsV2 && featureFlags\.coachHomeV11 \? 'Home' : 'Overview';/);
  });
  it('is off by default in featureFlags.ts and on in every store profile built from production (ALL-ON-M)', () => {
    expect(read('src', 'config', 'featureFlags.ts')).toMatch(/coachHomeV11: readFlag\('EXPO_PUBLIC_FF_COACH_HOME_V11', false\)/);
    const eas = JSON.parse(read('eas.json')) as { build: Record<string, { extends?: string; env?: Record<string, string> }> };
    const store = (name?: string): boolean => name === 'production' || (!!name && store(eas.build[name].extends));
    const envOf = (name?: string): Record<string, string> => (name ? { ...envOf(eas.build[name].extends), ...(eas.build[name].env ?? {}) } : {});
    const seen = Object.keys(eas.build).map((name) => `${store(name) ? 'store' : 'other'}:${envOf(name).EXPO_PUBLIC_FF_COACH_HOME_V11}`);
    expect(seen.sort()).toEqual(['other:undefined', 'other:undefined', 'store:true', 'store:true', 'store:true', 'store:true']);
  });
});

describe("coach Home's Business glance and Clients card in Style A (FR-863R6; a.py `.sec`, `.mon`, `.dol`, `.mv2`, `.ls`)", () => {
  const flat = (node: { props: { style?: unknown } }): ViewStyle & TextStyle => StyleSheet.flatten(node.props.style as ViewStyle) ?? {};
  it('draws the Clients card flush, so its rows keep their own 16 at the sides (Opus B1)', async () => {
    const v = await renderHome();
    expect(flat(v.getByTestId('home-clients-card'))).toMatchObject({ paddingVertical: 0, paddingHorizontal: 0 });
    for (const id of ['home-row-all', 'home-row-steady', 'home-row-streaks']) expect(flat(v.getByTestId(id))).toMatchObject({ paddingHorizontal: 16, paddingVertical: 8, minHeight: 56 });
  });
  it("keeps eight figures of a month's money whole on the narrowest phone, at a size the app works out (HOME-NUMBERS-M)", async () => {
    mockSources.monthSoFar.mockResolvedValue(summary(1234567800));
    mockWindow.width = 320;
    const amount = within((await renderHome()).getByTestId('home-month')).getByText('$12,345,678');
    mockWindow.width = 390;
    const { fontSize, letterSpacing } = flat(amount) as TextStyle;
    // Inter SemiBold: the eleven letters take 6.63 of their size. The page's sides, the card's, the mark, the arrow and two gaps take 165.
    expect(6.63 * fontSize! + 11 * letterSpacing!).toBeLessThanOrEqual(320 - 165);
    expect(amount.props.adjustsFontSizeToFit).toBeUndefined();
  });
  it('draws the count of clients who need the coach at its own 28/34, not at a size the phone picks (HOME-NUMBERS-M)', async () => {
    const count = within((await renderHome()).getByTestId('home-needs')).getByText('2');
    expect(flat(count)).toMatchObject({ fontSize: 28, lineHeight: 34 });
    expect(count.props.adjustsFontSizeToFit).toBeUndefined();
  });
  it('draws the glance as A: 14 and 16 inside, gap 12, a 40-point deep mark, a 26/30 amount and three 13/18 graphite lines', async () => {
    const v = await renderHome();
    const card = v.getByTestId('home-month');
    expect(flat(card)).toMatchObject({ paddingVertical: 14, paddingHorizontal: 16, gap: 12 });
    expect(flat(within(card).getByTestId('home-month-mark'))).toMatchObject({ width: 40, height: 40, borderRadius: 12, backgroundColor: '#1C3023' });
    expect(flat(within(card).getByText('$')).color).toBe('#A3C46A');
    expect(flat(within(card).getByText(/^\$2,140/))).toMatchObject({ fontFamily: 'Inter_600SemiBold', fontSize: 26, lineHeight: 30, letterSpacing: -0.5, color: '#142019' });
    const lines = [within(card).getByText('Earnings · this month'), within(card).getByText(/ so far · /), within(card).getByText(/^Next payout /)];
    for (const line of lines) expect(flat(line)).toMatchObject({ fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 18, color: '#2C2C2C' });
    expect(within(card).getByTestId('icon-chevron-forward').props.iconColor).toBe('#4F5D54');
  });
  it('sets BUSINESS and CLIENTS 22 under the card above (page gap 10 + 12) and 8 over their own card', async () => {
    const v = await renderHome();
    expect(flat(v.getByTestId('home-page')).gap).toBe(10);
    for (const t of ['BUSINESS', 'CLIENTS']) expect(flat(v.getByText(t))).toMatchObject({ marginTop: 12, marginBottom: 8 });
  });
});

describe('Needs you in the client-wins style (NEEDS-YOU-M, GOAL planning/MOCKUP3/NEEDS-YOU-R2, owner #197-E5)', () => {
  const queued = (alert_id: string, alert_type: string, client_name: string, dismissed_at: string | null = null) => ({
    alert_id, alert_type, client_id: `x-${alert_id}`, client_name, message: `${client_name} crossed into the red risk band (82%).`,
    created_at: '2026-11-04T10:00:00Z', sent_at: '2026-11-04T10:00:00Z', dismissed_at, quote: null,
  });
  const flat = (n: { props: { style?: unknown } }) => StyleSheet.flatten(n.props.style as ViewStyle);
  const order = (v: View) => v.getAllByTestId(/^home-(needs|roman|month)$/).map((n) => n.props.testID as string);
  it('sits first under the masthead, above Roman, with the Attention and Routine split', async () => {
    const v = await renderHome();
    expect(order(v)).toEqual(['home-needs', 'home-roman', 'home-month']);
    // Maya (8 days quiet, Nudge) is Attention; Ana (2 check-ins) is Routine.
    expect(label(v, 'home-needs')).toBe('Needs you, 2. Maya Ortiz, Last logged 8 days ago, and 1 more. Attention 1, Routine 1');
    expect(v.queryByTestId('home-needs-ring')).toBeNull();
  });
  it('folds an open safety alert in: gold edge and ring, the client named with Safety alert, every open alert counted once; Home to the alert, tap 1 of 2', async () => {
    mockSources.actionQueue.mockResolvedValue([queued('a2', 'risk_red', 'Hana Kim'), queued('a1', 'roman_crisis_reply', 'Avery Cole'), queued('a3', 'risk_red', 'Old One', '2026-11-01T00:00:00Z')]);
    const v = await renderHome();
    await waitFor(() => expect(label(v, 'home-needs')).toBe('Needs you, 4. Avery Cole, Safety alert, and 3 more. Attention 3, Routine 1'));
    expect(flat(v.getByTestId('home-needs'))).toMatchObject({ borderColor: '#6B4F1A', borderWidth: 2, backgroundColor: '#FFF8EC' });
    expect(flat(v.getByTestId('home-needs-ring'))).toMatchObject({ borderColor: '#6B4F1A' });
    expect(v.getByTestId('home-needs-safety')).toBeTruthy();
    // Two taps to the alert: this card opens the list, whose first row is the safety alert (ClientLookupUI4).
    await press(v, 'home-needs');
    expect(mockNavigate).toHaveBeenCalledWith('ClientsStack', { screen: 'ClientsList', params: { view: 'needs' }, pop: true });
  });
  it('leads with another alert when no safety alert is open, with no gold', async () => {
    mockSources.actionQueue.mockResolvedValue([queued('a2', 'risk_red', 'Hana Kim')]);
    const v = await renderHome();
    await waitFor(() => expect(label(v, 'home-needs')).toBe('Needs you, 3. Hana Kim, Crossed into the red risk band, and 2 more. Attention 2, Routine 1'));
    expect(v.queryByTestId('home-needs-ring')).toBeNull();
  });
  it('says the alerts did not load without claiming a complete Needs count', async () => {
    mockSources.actionQueue.mockRejectedValue(new Error('down'));
    const v = await renderHome();
    await waitFor(() => expect(v.getByTestId('home-needs-alerts-error')).toBeTruthy());
    expect(v.queryByTestId('home-needs')).toBeNull();
    expect(v.queryByText(/^Needs you, \d/)).toBeNull();
  });
  it("puts workout-change approvals in Roman's drafts as a tile, counted there once and never in Needs you", async () => {
    mockFlags.clientPathCopilot = true;
    mockSources.pathChangeDrafts.mockResolvedValue([{ id: 'p1' }, { id: 'p2' }]);
    const v = await renderHome();
    await waitFor(() => expect(label(v, 'home-drafts')).toBe("Approve Roman's drafts, 5"));
    expect(v.getByText('Suggested changes')).toBeTruthy();
    expect(label(v, 'home-needs')).toMatch(/^Needs you, 2\. /);
  });
  it('flag off: no workout-change read and no tile', async () => {
    const v = await renderHome();
    expect([mockSources.pathChangeDrafts.mock.calls.length, v.queryByText(/Suggested change/)]).toEqual([0, null]);
  });
});

describe('B-TEST LO-934 B2 (Opus lens, m#934 @ 98258c2b): Roman never says nothing waits while the workout-change read failed', () => {
  it("a failed workout-change read with no other drafts does not say 'Nothing to approve right now.'", async () => {
    mockFlags.clientPathCopilot = true;
    mockDrafts.mockReturnValue({ data: { drafts: [] }, refetch: jest.fn() });
    mockSources.pathChangeDrafts.mockRejectedValue(new Error('timeout'));
    const v = await renderHome();
    await waitFor(() => expect(mockSources.pathChangeDrafts).toHaveBeenCalled());
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(v.queryByText('Nothing to approve right now.')).toBeNull();
  });
});

describe('NEW-CLIENTS: who is stuck in the first seven days', () => {
  const week = (over: Record<string, unknown> = {}) => ({ day: 3, signedUp: true, plan: true, workout: true, meal: true, stuck: null, messagedOn: null, ...over });
  const fresh = (id: string, first: string, firstWeek: unknown) => ({ ...client(id, first, 'New', { lastActiveOn: day(0), checkInsToReview: 0 }), firstWeek });
  const open = async (card: string) => { const v = await renderHome(); expect(label(v, 'home-new')).toBe(card); await press(v, 'home-new'); return v; };

  it('no card on a server without it, and none when nobody is new', async () => {
    expect((await renderHome()).queryByTestId('home-new')).toBeNull();
    mockStore.clients = [fresh('c1', 'Maya', null)];
    expect((await renderHome()).queryByTestId('home-new')).toBeNull();
  });
  it('the card names the one stuck longest; the list has each with the reason, the marks and the message', async () => {
    mockStore.clients = [
      fresh('n1', 'Jordan', week({ day: 5, workout: false, stuck: 'workout' })), fresh('n2', 'Avery', week({ meal: null, workout: false, stuck: 'workout' })),
      fresh('n3', 'Priya', week({ day: 2 })), fresh('n4', 'Omar', week({ day: 6, workout: false })),
    ];
    const v = await open('New clients, 2 stuck. Jordan New, No workout done yet, day 5, and 1 more');
    const list = within(v.getByTestId('new-list'));
    expect(list.getByText('2 of 4 are stuck in the first seven days')).toBeTruthy();
    expect(label(v, 'new-row-n1')).toBe('Jordan New, No workout done yet, day 5. Done: Signed up, Program, First meal. Not yet: First workout');
    expect(label(v, 'new-row-n2')).toBe('Avery New, No workout done yet, day 3. Done: Signed up, Program. Not yet: First workout'); // the meal is not known: left out
    expect(list.queryByText('Priya New')).toBeNull();
    await press(v, 'new-row-n1');
    expect(mockNavigate).toHaveBeenLastCalledWith('ClientsStack', { screen: 'ClientDetail', params: { clientId: 'n1', clientName: 'Jordan New', from: 'home' }, initial: false });
    mockNavigate.mockClear();
    await press(v, 'new-message-n1');
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate.mock.calls[0]).toEqual(['Messages', expect.objectContaining({ screen: 'ClientMessages', params: expect.objectContaining({
      clientId: 'n1', clientName: 'Jordan New', initialDraft: expect.stringMatching(/^Hi Jordan, how is your first week going\?/),
    }) })]);
    expect(mockPost).not.toHaveBeenCalled(); // only the coach sends
  });
  it('who has no program gets "Give program" in place of Message: the app\'s own "Give a program", for that client alone', async () => {
    mockStore.clients = [fresh('n1', 'Ravi', week({ day: 2, plan: false, workout: false, meal: false, stuck: 'plan' }))];
    const v = await open('New clients, 1 stuck. Ravi New, No program yet, day 2');
    expect([v.queryByTestId('new-message-n1'), label(v, 'new-give-n1'), !!v.getByText('Give program')]).toEqual([null, 'Give Ravi New a program', true]);
    await press(v, 'new-give-n1');
    expect(mockNavigate.mock.calls).toEqual([['ClientsStack', { screen: 'SeveralChoose', params: { kind: 'program', ids: ['n1'], from: 'home' }, initial: false }]]);
    expect(mockPost).not.toHaveBeenCalled();
  });
  it('the others are one quiet line; a tap shows them with day and marks, without a reason or a message', async () => {
    mockStore.clients = [fresh('n1', 'Jordan', week({ stuck: 'meal', meal: false })), fresh('n4', 'Omar', week({ day: 6, workout: false }))];
    const v = await open('New clients, 1 stuck. Jordan New, No meal logged yet, day 3');
    expect(v.queryByTestId('new-row-n4')).toBeNull();
    await press(v, 'new-quiet');
    expect(label(v, 'new-row-n4')).toBe('Omar New, Day 6. Done: Signed up, Program, First meal. Not yet: First workout');
    expect(v.queryByTestId('new-message-n4')).toBeNull();
  });
  it('a tap on the Home tab leads back to the Home: from the list itself, and from another tab', async () => {
    mockStore.clients = [fresh('n1', 'Jordan', week({ stuck: 'meal', meal: false }))];
    const v = await renderHome();
    const before = mockHomeTab.onTap.size;
    for (const inFront of [true, false]) {
      await press(v, 'home-new');
      expect(v.getByTestId('new-list')).toBeTruthy();
      mockHomeTab.inFront = inFront;
      await act(async () => mockHomeTab.onTap.forEach((tap) => tap()));
      if (inFront) await waitFor(() => expect(v.queryByTestId('new-list')).toBeNull()); // it slides out
      else expect(v.queryByTestId('new-list')).toBeNull(); // the Home stands there at once
      mockHomeTab.inFront = true;
    }
    expect(mockHomeTab.onTap.size).toBe(before);
    expect(mockNavigate).not.toHaveBeenCalled();
  });
  it('nobody stuck: one calm sentence, and the others stand there without a tap', async () => {
    mockStore.clients = [fresh('n4', 'Omar', week({ day: 6, workout: false }))];
    const v = await open('New clients. Your new client is on the way.');
    expect([!!v.getByTestId('new-row-n4'), v.queryByTestId('new-quiet'), !!within(v.getByTestId('new-list')).getByText('Your new client is on the way.')]).toEqual([true, null, true]);
  });
});
