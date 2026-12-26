/**
 * The coach Home (spec #688 6295886580, Style A; coachHomeV11, only with coachTabsV2: PK-2a): wins, tiles, alerts and rings
 * from b#1123's `home`, the overview alone without it; Needs you as the list counts it; ask-first Roman drafts; the wins
 * list; Reach-outs from the at-risk set the ring counts; a re-read on each return and after Send.
 */
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { StyleSheet, type TextStyle, type ViewStyle } from 'react-native';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import {
  parseHomeDay, ringSpecs, ringsCaption, winLine, winsHeadline, type HomeWin,
} from '../screens/coach/home-v11/homeDay';
import { needsAndSteady } from '../screens/coach/home-v11/useCoachHomeV11';
import { useBlockedUsersStore } from '../store/blockedUsersStore';
import { prefsStorage } from '../storage/mmkv';

const [mockNavigate, mockGet, mockPost, mockUnreadCounts, mockApprove, mockReject, mockUnread, mockDrafts] = Array.from({ length: 8 }, () => jest.fn());
const mockFocus = { current: true };
const mockWindow = { width: 390, height: 844, scale: 3, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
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
const mockFlags = { coachHomeV11: true, romanChat: true, coachBrief: false, coachTabsV2: true, clientPathCopilot: false };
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


const al = (alert_id: string, alert_type: string, client_name: string, created_at: string, dismissed_at: string | null = null) => ({
  alert_id, alert_type, client_id: `p-${alert_id}`, client_name, message: `${client_name} line.`, created_at, dismissed_at,
});
const world = [
  al('risk', 'high_churn_risk', 'Omar Reyes', '2026-12-26T11:00:00Z'),
  al('t1', 'community_text_safety', 'Jordan Lee', '2026-12-26T10:00:00Z'),
  al('r1', 'roman_crisis_reply', 'Sam Stone', '2026-12-25T10:00:00Z'),
  al('p1', 'community_photo_safety', 'Jordan Lee', '2026-12-19T10:00:00Z'),
  al('gone', 'community_photo_safety', 'Riley Fox', '2026-12-18T10:00:00Z', '2026-12-18T12:00:00Z'),
];
describe('LO lens, Home', () => {
  it('LO10 the newest safety alert leads, a community one over an older one of Roman and over a newer red risk; the numbers hold', async () => {
    mockSources.actionQueue.mockResolvedValue(world);
    const v = await renderHome();
    expect(label(v, 'home-needs')).toBe('Needs you, 6. Jordan Lee, Safety alert, and 5 more. Attention 5, Routine 1');
    expect(v.getByTestId('home-needs-ring')).toBeTruthy();
    await press(v, 'home-needs');
    expect(mockNavigate).toHaveBeenCalledWith('ClientsStack', { screen: 'ClientsList', params: { view: 'needs' }, pop: true });
  });
  it('LO11 with Clients left on Archived, and with a list that did not load, the alert still leads', async () => {
    mockSources.actionQueue.mockResolvedValue(world);
    mockStore.filterStatus = 'archived';
    const v = await renderHome();
    expect(label(v, 'home-needs')).toBe('Needs you. Jordan Lee, Safety alert');
    await v.unmount();
    Object.assign(mockStore, { filterStatus: 'active', loadError: 'x' });
    const w = await renderHome();
    expect(label(w, 'home-needs')).toBe('Needs you. Jordan Lee, Safety alert');
  });
  it('LO12 only dismissed ones: no gold', async () => {
    mockSources.actionQueue.mockResolvedValue([world[4]]);
    const v = await renderHome();
    expect(v.queryByTestId('home-needs-ring')).toBeNull();
  });
});
