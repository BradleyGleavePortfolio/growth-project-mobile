/**
 * UI-4 (V1_1_UI_SPEC) — coach client lookup behind featureFlags.coachClientLookup. Every tap lands on a real
 * screen; a client the roster no longer returns (moved, owner 4) never shows, even from Opened recently.
 */
import React from 'react';
import fs from 'fs';
import path from 'path';
import { Dimensions, ScrollView, StyleSheet } from 'react-native';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';

const mockGetClients = jest.fn();
const mockUnread = jest.fn();
const mockSendNudge = jest.fn();
const mockPrefs = new Map<string, string>(); // this phone's saved block list (blockedUsersStore)
const mockListBlocked = jest.fn(); // GET /users/blocks
const mockCache = new Map<string, string>();
const mockHaptic = { success: jest.fn(), error: jest.fn(), warning: jest.fn(), selection: jest.fn() };
const mockRenders = { az: 0 }; // A to Z row renders (Opus B1: a scroll must not redraw the rows)
jest.mock('../../../services/api', () => ({
  coachApi: { getClients: (...a: unknown[]) => mockGetClients(...a), getUnreadCounts: () => mockUnread(), sendNudge: (...a: unknown[]) => mockSendNudge(...a) },
}));
jest.mock('../../../storage/mmkv', () => ({
  cacheStorage: { getStringAsync: async (k: string) => mockCache.get(k), set: async (k: string, v: string) => void mockCache.set(k, v) },
  prefsStorage: { getString: () => undefined, getStringAsync: async (k: string) => mockPrefs.get(k), set: async (k: string, v: string) => void mockPrefs.set(k, v), delete: async (k: string) => void mockPrefs.delete(k) },
}));
jest.mock('../../../api/messagesApi', () => ({ messagesModerationApi: { listBlocked: () => mockListBlocked() } }));
const mockQueue = jest.fn(); // GET .../action-queue: the open alerts the Needs you list groups (NEEDS-YOU-M)
jest.mock('../../../services/commandCenterApi', () => ({
  ...jest.requireActual('../../../services/commandCenterApi'),
  commandCenterApi: { getActionQueue: () => mockQueue() },
}));
jest.mock('../../../ui/haptics/haptics.service', () => ({ get HapticService() { return mockHaptic; } }));
let mockRole: string | undefined = 'coach';
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: mockRole }) }));
jest.mock('../../../theme/ThemeProvider', () => {
  const anyColor = new Proxy({}, { get: () => '#000000' });
  return { useTheme: () => ({ colors: anyColor, semanticColors: anyColor }) };
});
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../components/StatusBarBand', () => ({ ForestStatusBar: () => mockText('forest strip') })); // it needs a navigator; here a word says it is drawn
jest.mock('../../../components/HapticPressable', () => {
  const { Pressable } = jest.requireActual('react-native');
  const { createElement } = jest.requireActual('react');
  return (p: { testID?: string }) => { if (p.testID?.startsWith('lookup-az-')) mockRenders.az += 1; return createElement(Pressable, p); };
});
const mockText = (t: string) => React.createElement(jest.requireActual('react-native').Text, null, t);
let mockTop = 0; // the clock's strip; 0 also under the offline band, which covers it (ScreenArea)
jest.mock('../../../ui', () => ({ Overline: jest.requireActual('react-native').Text, useScreenInsets: () => ({ top: mockTop, bottom: 0, left: 0, right: 0 }) }));
jest.mock('../../../ui/states/QuietStates', () => ({ QuietLoading: () => mockText('Loading clients'), QuietError: (p: { message: string }) => mockText(p.message) }));
jest.mock('../../../ui/empty-states', () => ({ EmptyStateNoResults: () => mockText('No results') }));
// The peek sheet has its own tests (ClientPeekUI4); here a stub proves the lookup routes each of its taps.
type MockPeek = { client: { id: string } | null; onOpen: (c: unknown, t: unknown) => void; onNudge: (c: unknown) => void; children?: React.ReactNode };
jest.mock('../lookup/ClientPeekSheet', () => ({
  __esModule: true,
  default: (p: MockPeek) => {
    const { createElement: h } = jest.requireActual('react');
    const { Pressable, View } = jest.requireActual('react-native');
    const tap = (id: string, run: () => void) => h(Pressable, { testID: id, onPress: run });
    return p.client ? h(View, null, mockText(`peek ${p.client.id}`),
      tap('stub-logs', () => p.onOpen(p.client, { screen: 'ClientFood' })),
      tap('stub-pay', () => p.onOpen(p.client, { screen: 'ClientPayments' })),
      tap('stub-message', () => p.onOpen(p.client, { screen: 'chat' })),
      tap('stub-nudge', () => p.onNudge(p.client)), p.children) : null;
  },
}));
jest.mock('../../../components/home/PushPermissionCard', () => () => mockText('push-ask'));
jest.mock('../../../navigation/coachLanding', () => ({ coachLandingTab: () => 'ClientsStack' }));

import ClientLookupScreen from '../lookup/ClientLookupScreen';
import { CoachTeamEntryContext } from '../../../navigation/coachTeamEntry';
import { useCoachStore } from '../../../store/coachStore';
import { useBlockedUsersStore } from '../../../store/blockedUsersStore';
import { featureFlags } from '../../../config/featureFlags';
import { cacheStorage } from '../../../storage/mmkv';
import { layout } from '../../../theme/tokens';

// Pins EXPO_PUBLIC_FF_COACH_TABS_V2 off: this file opens chats over the Clients list (coachInbox.ts:18 sends them to Messages when on).
jest.replaceProperty(featureFlags, 'coachTabsV2', false);
import { dayWord, groupByLetter, lastLoggedWord, lookupReason, needsYouSentence, parseLookupQuery, recentFromRoster } from '../../../utils/coach/clientLookup';
import type { RosterClient } from '../../../utils/coach/clientRoster';
import { needsAndSteady } from '../home-v11/useCoachHomeV11';

const pad = (n: number) => String(n).padStart(2, '0');
const day = (offset: number) => { const d = new Date(); d.setDate(d.getDate() + offset); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
type Act = { last?: string | null; review?: number; workout?: string };
const wire = (id: string, name: string, a: Act = {}, joined = day(-60)) => ({
  id, name, email: `${id}@example.com`, created_at: `${joined}T10:00:00.000Z`,
  activity: { shared: true, last_active_on: a.last ?? null, check_ins_to_review: a.review ?? 0, last_workout_on: a.workout ?? null },
});
const navigate = jest.fn();
let focused = true;
let onFocus: (() => void) | undefined;
const setParams = jest.fn();
let onTabBlur: (() => void) | undefined; // the Clients tab (the lookup's parent) losing focus
const parent = { navigate, addListener: (_e: string, cb: () => void) => ((onTabBlur = cb), () => { onTabBlur = undefined; }) };
const nav = { navigate, setParams, isFocused: () => focused, addListener: (_e: string, cb: () => void) => ((onFocus = cb), () => undefined), getParent: () => parent } as never;
// Six tabs off, a chat opens over the lookup through openInboxChat (the six-tab placement: navigation/__tests__/coachTabsV2.test.tsx).
const chatOverList = (clientId: string, clientName: string) => ['ClientsStack', { screen: 'ClientMessages', params: { clientId, clientName }, initial: false }];

async function mount(rows: ReturnType<typeof wire>[], unread: Record<string, number> = {}, archivedReply = async (_cursor?: string) => ({ data: [wire('z1', 'Zed Old')] }), route?: { params: { view: 'needs' } }) {
  mockGetClients.mockImplementation(async (status: string, cursor?: string) => (status === 'archived' ? archivedReply(cursor) : { data: rows }));
  mockUnread.mockResolvedValue({ data: { total: 0, by_client: unread } });
  await render(<CoachTeamEntryContext.Provider value><ClientLookupScreen navigation={nav} route={route as never} /></CoachTeamEntryContext.Provider>);
  await waitFor(() => expect(screen.getByTestId(route ? 'needs-list' : 'lookup-count')).toBeTruthy());
  await waitFor(() => expect(screen.queryByText('Loading clients')).toBeNull()); // this phone's block list is read first
  if (route) await waitFor(() => expect(screen.queryByText('Loading who needs you')).toBeNull());
}

const UNDER_15 = [wire('c1', 'Maya Brooks', { last: day(0), review: 2 }), wire('c2', 'Theo Grant', { last: day(0), workout: day(0) }), wire('c3', 'Priya Nair', {}, day(-2))];
const NAMES = ['Ana Lopez', 'Ava Price', 'Ben Carter', 'Bianca Shah', 'Chloe Dunn', 'Dev Patel', 'Elena Ruiz', 'Finn Walsh',
  'Grace Kim', 'Maya Brooks', 'Omar Haddad', 'Priya Nair', 'Sam Okafor', 'Theo Grant', 'Uma Reyes'];
const MANY = NAMES.map((n, i) => wire(`m${i}`, n, n === 'Ben Carter' ? { last: day(-5) } : n === 'Ava Price' ? {} : { last: day(-1) }));

beforeEach(() => {
  jest.clearAllMocks(); mockCache.clear(); useCoachStore.getState().reset(); focused = true; mockRole = 'coach'; onTabBlur = undefined; mockTop = 0;
  mockListBlocked.mockResolvedValue({ blocked: [] });
  mockQueue.mockResolvedValue({ data: { items: [] } });
});
// The store as the app leaves it once this coach's list is read (a block made a moment ago is in it), and the server's
// list, which names the block too: Block posts it first, and GET /users/blocks's answer replaces this phone's copy (FX-872).
const blockedNow = (id: string, displayName: string) => {
  mockListBlocked.mockResolvedValue({ blocked: [{ blockedId: id, displayName, blockedAt: '2026-10-20T10:00:00Z' }] });
  useBlockedUsersStore.setState({ blocked: [{ id, displayName, role: 'client', blockedAt: '2026-10-20T10:00:00Z' }], hydrated: true, userId: 'coach-1' });
};

describe('UI-4 helpers', () => {
  it('reads typed filter words and writes the Needs you sentence with number words', () => {
    expect(parseLookupQuery(' Review  messages ')).toEqual({ filters: ['review', 'messages'], text: '' });
    expect([needsYouSentence(2, 1), needsYouSentence(1, 0), needsYouSentence(0, 3)]).toEqual(['Two need you today. One is steady.', 'One needs you today.', 'Three are steady.']);
  });
  it('the sentence never prints a numeral: counts past Nineteen are spelled, and past 14 steady clients Everyone holds the number (LO-847 B1)', () => {
    expect([needsYouSentence(6, 94), needsYouSentence(0, 100), needsYouSentence(23, 77), needsYouSentence(5, 14), needsYouSentence(0, 15)]).toEqual([
      'Six need you today. Everyone else is steady.', 'Everyone is steady.', 'Twenty-three need you today. Everyone else is steady.',
      'Five need you today. Fourteen are steady.', 'Everyone is steady.',
    ]);
    expect([needsYouSentence(40, 0), needsYouSentence(106, 0), needsYouSentence(100, 0)]).toEqual(['Forty need you today.', 'One hundred and six need you today.', 'One hundred need you today.']);
    for (let n = 1; n < 1000; n += 1) expect(needsYouSentence(n, n)).not.toMatch(/\d/);
  });
  it('never shows an empty value: nothing logged says so', () => {
    const c = (a: Act) => ({ id: 'x', firstName: 'Ava', lastName: 'Price', email: '', createdAt: day(-30), activity: { lastActiveOn: a.last ?? null, checkInsToReview: 0 } }) as unknown as RosterClient;
    expect(lastLoggedWord(c({}))).toBe('Nothing logged yet');
    expect(lookupReason(c({ last: day(-1) }), { x: 3 }, 'recent')).toEqual({ text: '3 new messages', action: 'reply', ok: false });
    expect([dayWord(day(0)), dayWord(day(-1))]).toEqual(['Today', 'Yesterday']);
  });
  it('groups A to Z and keeps only recent ids the roster still returns (moved clients drop out)', () => {
    const roster = [{ id: 'a', firstName: 'Ana', lastName: 'L' }, { id: 'b', firstName: 'Ben', lastName: 'C' }] as RosterClient[];
    expect(groupByLetter(roster).map((g) => g.letter)).toEqual(['A', 'B']);
    expect(recentFromRoster(['moved', 'b'], roster).map((c) => c.id)).toEqual(['b']);
  });
  it('ships ON in the store profiles (ALL-ON-M): default false, switched on in production and every profile built from it', () => {
    // Pins EXPO_PUBLIC_FF_COACH_CLIENT_LOOKUP off: this test checks the shipped default.
    const saved = process.env.EXPO_PUBLIC_FF_COACH_CLIENT_LOOKUP;
    delete process.env.EXPO_PUBLIC_FF_COACH_CLIENT_LOOKUP;
    try {
      jest.isolateModules(() => expect(require('../../../config/featureFlags').featureFlags.coachClientLookup).toBe(false));
    } finally {
      if (saved !== undefined) process.env.EXPO_PUBLIC_FF_COACH_CLIENT_LOOKUP = saved;
    }
    type Profile = { extends?: string; env?: Record<string, string> };
    const eas = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '..', '..', 'eas.json'), 'utf8')) as { build: Record<string, Profile> };
    const store = (name?: string): boolean => name === 'production' || (!!name && store(eas.build[name].extends));
    const envOf = (name?: string): Record<string, string> => (name ? { ...envOf(eas.build[name].extends), ...(eas.build[name].env ?? {}) } : {});
    const seen = Object.keys(eas.build).map((name) => `${store(name) ? 'store' : 'other'}:${envOf(name).EXPO_PUBLIC_FF_COACH_CLIENT_LOOKUP}`);
    expect(seen.sort()).toEqual(['other:undefined', 'other:undefined', 'store:true', 'store:true', 'store:true', 'store:true']);
  });
});

describe('UI-4 Needs you (under 15 clients)', () => {
  it('matches the mockup: count, sentence, Review / Say hello, and the steady row', async () => {
    await mount(UNDER_15);
    for (const t of ['3 active clients', 'Two need you today. One is steady.', '2 check-ins to review', 'Logged today, workout done', 'New, no logs yet', 'Add your next client', 'Archived', 'push-ask']) expect(screen.getByText(t)).toBeTruthy();
    expect(screen.queryByTestId('lookup-search')).toBeNull();
  });
  it('every button opens a real screen', async () => {
    await mount(UNDER_15);
    await fireEvent.press(screen.getByTestId('lookup-act-c1'));
    expect(navigate).toHaveBeenLastCalledWith('ClientDetail', { clientId: 'c1', clientName: 'Maya Brooks', initialTab: 'timeline' });
    await fireEvent.press(screen.getByTestId('lookup-act-c3'));
    expect(navigate).toHaveBeenLastCalledWith(...chatOverList('c3', 'Priya Nair')); // Say hello
    await fireEvent.press(screen.getByTestId('lookup-row-c2'));
    expect(screen.getByText('peek c2')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('stub-logs'));
    // The food over the client's file, so Back leads there.
    expect(navigate.mock.calls.slice(-2)).toEqual([['ClientDetail', { clientId: 'c2', clientName: 'Theo Grant' }], ['ClientFood', { clientId: 'c2', clientName: 'Theo Grant' }]]);
    expect(screen.queryByText('peek c2')).toBeNull();
    await fireEvent.press(screen.getByTestId('lookup-row-c2'));
    await fireEvent.press(screen.getByTestId('stub-pay'));
    expect(navigate).toHaveBeenLastCalledWith('ClientPayments', { clientId: 'c2', clientName: 'Theo Grant' });
    await fireEvent.press(screen.getByTestId('lookup-row-c2'));
    await fireEvent.press(screen.getByTestId('stub-message')); // Message {first}
    expect(navigate).toHaveBeenLastCalledWith(...chatOverList('c2', 'Theo Grant'));
    expect(screen.queryByText('peek c2')).toBeNull();
    await fireEvent.press(screen.getByTestId('lookup-row-c2'));
    await fireEvent.press(screen.getByTestId('stub-nudge'));
    expect(screen.getByText('peek c2')).toBeTruthy(); // the nudge form opens over the sheet
    expect(screen.getByText('Nudge Theo')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('lookup-share-code'));
    expect(navigate).toHaveBeenLastCalledWith('InviteCodes');
    await fireEvent.press(screen.getByTestId('lookup-invite'));
    expect(navigate).toHaveBeenLastCalledWith('InviteCodes');
    await fireEvent.press(screen.getByTestId('lookup-team-entry')); // COACHTABS: Team opens from Clients
    expect(navigate).toHaveBeenLastCalledWith('TeamStack');
    await fireEvent.press(screen.getByTestId('lookup-archived-link'));
    await waitFor(() => expect(screen.getByText('1 archived client')).toBeTruthy());
  });
  it.each([['3 active clients', UNDER_15], ['15 active clients', null]])('a failed pull-to-refresh keeps "%s" and says it did not refresh (Opus B3)', async (count, rows) => {
    await mount(rows ?? MANY);
    mockGetClients.mockRejectedValue(new Error('offline'));
    await act(async () => { await screen.getByTestId('lookup-scroll').props.refreshControl.props.onRefresh(); });
    expect(screen.getByText('Clients did not refresh. Pull down to try again.')).toBeTruthy();
    expect(screen.getByText(count)).toBeTruthy();
    expect(screen.getAllByText('Maya Brooks').length).toBeGreaterThan(0); // the last list stays
  });
  it('a failed switch to Archived does not count the active list as archived', async () => {
    await mount(MANY, {}, async () => { throw new Error('offline'); });
    await fireEvent.press(screen.getByTestId('lookup-chip-archived'));
    await waitFor(() => expect(screen.getByText('Clients did not refresh. Pull down to try again.')).toBeTruthy());
    expect(screen.queryByText(/archived clients/)).toBeNull();
  });
  it('view "needs" (the coach Home Needs you card) shows the Needs you list at 15 or more, only clients with an action (NEEDS-YOU-M)', async () => {
    const rows = [...NAMES.slice(0, 14).map((n, i) => wire(`m${i}`, n, { last: day(-1) })), wire('n1', 'Nina Cole', { last: day(0), review: 1 })];
    await mount(rows, {}, undefined, { params: { view: 'needs' } });
    expect([screen.getByTestId('needs-title').props.children, screen.queryByTestId('lookup-search')]).toEqual(['Needs you, 1', null]);
    expect(screen.getByText('Alerts and clients from your 15, grouped by what they need')).toBeTruthy();
    // Attention is empty, so the list opens on Routine (ND-10).
    expect([screen.getByTestId('needs-switch-routine').props.accessibilityState, !!screen.getByTestId('needs-act-n1')]).toEqual([{ selected: true }, true]);
    expect(screen.queryByTestId('needs-row-m0')).toBeNull(); // steady clients stay on the full list
    await fireEvent.press(screen.getByTestId('needs-back'));
    expect(navigate).toHaveBeenLastCalledWith('CommandCenter');
  });
  it('view "needs" at 60 clients: Needs you, 17, all of them Routine', async () => {
    const rows = Array.from({ length: 60 }, (_, i) => wire(`p${i}`, `Pat ${String.fromCharCode(65 + (i % 26))}${i}`, i < 17 ? { last: day(0), review: 1 } : { last: day(-1) }));
    await mount(rows, {}, undefined, { params: { view: 'needs' } });
    expect([screen.getByTestId('needs-title').props.children, !!screen.getByLabelText('Attention, 0 clients'), !!screen.getByLabelText('Routine, 17 clients')]).toEqual(['Needs you, 17', true, true]);
    expect(screen.queryAllByTestId(/^needs-row-/)).toHaveLength(17);
  });
  it('view "needs" ends when Clients loses the tab, so the tab reopens on the full list; with no one waiting it says so', async () => {
    await mount([wire('s1', 'Ava Price', { last: day(0) }), wire('s2', 'Ben Carter', { last: day(-1) })], {}, undefined, { params: { view: 'needs' } });
    expect([!!screen.getByText('Nobody needs you right now.'), screen.queryByTestId('needs-search'), screen.queryByTestId('needs-row-s1')]).toEqual([true, null, null]);
    expect(screen.getByText('Safety alerts, other alerts and clients who need you show here, most urgent first.')).toBeTruthy();
    await act(async () => onTabBlur?.());
    expect(setParams).toHaveBeenCalledWith({ view: undefined });
  });
  it('pins an open safety alert first in Attention in gold; it opens the safety alert (Home to the alert, tap 2 of 2), another alert opens Actions (NEEDS-YOU-M)', async () => {
    const alert = (alert_id: string, alert_type: string, client_id: string, client_name: string, message: string, dismissed_at: string | null = null) => ({
      alert_id, alert_type, client_id, client_name, message, created_at: new Date().toISOString(), sent_at: new Date(Date.now() - 2 * 3_600_000).toISOString(), dismissed_at, quote: null,
    });
    mockQueue.mockResolvedValue({ data: { items: [
      alert('a2', 'risk_red', 'c2', 'Theo Grant', 'Theo Grant crossed into the red risk band (82%).'),
      alert('a1', 'roman_crisis_reply', 'c9', 'Avery Cole', 'x'),
      alert('a3', 'missed_checkins', 'c1', 'Maya Brooks', 'gone', '2026-10-01T00:00:00Z'), // dismissed: not here
    ] } });
    await mount(UNDER_15, { c1: 3 }, undefined, { params: { view: 'needs' } });
    // Attention: Avery's safety alert, Theo's alert and Priya (new); Routine: Maya, whose message leads (ND-9).
    expect([screen.getByTestId('needs-title').props.children, screen.getByLabelText('Attention, 3 clients, safety alert open').props.accessibilityState]).toEqual(['Needs you, 4', { selected: true }]);
    const ids = screen.getAllByTestId(/^needs-(group|safety|alert|row)-/).map((n) => n.props.testID);
    expect(ids).toEqual(['needs-group-safety', 'needs-safety-a1', 'needs-group-alerts', 'needs-alert-a2', 'needs-group-new-this-week', 'needs-row-c3']);
    expect(screen.getByLabelText('Safety alert. Avery Cole. Sent 2 h ago. Roman sent Avery a crisis safety reply. Please check in with them today.')).toBeTruthy();
    expect(StyleSheet.flatten(screen.getByTestId('needs-card-safety').props.style)).toMatchObject({ borderColor: '#6B4F1A', backgroundColor: '#FFF8EC' });
    await fireEvent.press(screen.getByTestId('needs-safety-a1'));
    expect(navigate).toHaveBeenLastCalledWith('CoachSafetyAlert', expect.objectContaining({ alertType: 'roman_crisis_reply', clientId: 'c9', clientName: 'Avery Cole' }));
    await fireEvent.press(screen.getByTestId('needs-alert-a2'));
    expect(navigate).toHaveBeenLastCalledWith('CommandCenter', { tab: 'action-queue' });
    await fireEvent.press(screen.getByTestId('needs-switch-routine'));
    expect([!!screen.getByText('3 new messages'), !!screen.getByText('Also 2 check-ins to review'), screen.getByTestId('needs-act-c1').props.accessibilityLabel]).toEqual([true, true, 'Reply, Maya Brooks']);
    await fireEvent.changeText(screen.getByTestId('needs-search'), 'zzz');
    expect(screen.queryAllByTestId(/^needs-row-/)).toHaveLength(0);
  });
  it('says the alerts did not load, and still lists the clients', async () => {
    mockQueue.mockRejectedValue(new Error('down'));
    await mount(UNDER_15, {}, undefined, { params: { view: 'needs' } });
    expect([!!screen.getByText('Alerts did not load. Pull down to try again.'), screen.getByTestId('needs-title').props.children]).toEqual([true, 'Needs you']);
    expect(screen.getByTestId('needs-act-c1')).toBeTruthy();
    expect(screen.queryByTestId('needs-search')).toBeNull();
  });
  it('the full list never listens for the tab and shows no Everyone link', async () => {
    await mount(UNDER_15);
    expect(onTabBlur).toBeUndefined();
    expect(screen.queryByTestId('lookup-everyone-link')).toBeNull();
  });
  it.each(['coach', 'owner'])('LEFT-OVERS: %s: Clients has Invite and no button At risk; Needs you names who is quiet', async (role) => {
    mockRole = role;
    await mount(MANY);
    expect(screen.getByText('Bianca Shah').props.numberOfLines).toBe(2); // the A to Z name wraps, never an ellipsis
    expect([screen.getAllByTestId('lookup-invite').length, screen.queryAllByText('At risk').length, screen.queryAllByLabelText('Clients at risk').length]).toEqual([1, 0, 0]);
  });
  it('Invite and Archived are 44 pt targets with no hitSlop (LO-690-695 C3)', async () => {
    await mount(UNDER_15);
    for (const id of ['lookup-invite', 'lookup-share-code', 'lookup-archived-link']) {
      const el = screen.getByTestId(id);
      expect(StyleSheet.flatten(el.props.style).minHeight).toBeGreaterThanOrEqual(44);
      expect(el.props.hitSlop ?? null).toBeNull();
    }
  });
  it('every Needs you control is a 44 pt target with no hitSlop, and names wrap to two lines (LO-690-695 C3, C4)', async () => {
    await mount(UNDER_15, {}, undefined, { params: { view: 'needs' } });
    await fireEvent.press(screen.getByTestId('needs-switch-routine'));
    for (const id of ['needs-back', 'needs-switch-attention', 'needs-switch-routine', 'needs-act-c1', 'needs-row-c1']) {
      const el = screen.getByTestId(id);
      expect(StyleSheet.flatten(el.props.style).minHeight).toBeGreaterThanOrEqual(44);
      expect(el.props.hitSlop ?? null).toBeNull();
    }
    expect(screen.getByText('Maya Brooks').props.numberOfLines).toBe(2);
    expect(screen.getByText('2 check-ins to review').props.numberOfLines).toBe(3); // the reason beside an action button
  });
  it.each([[true, 0], [false, 1]])('mounted focused %s: the first focus reloads the roster and side counts %s times (Sol B2: Clients mounts unseen)', async (seen, reloads) => {
    focused = seen;
    await mount(UNDER_15);
    expect(screen.queryByText('2 new messages')).toBeNull();
    const [rosterReads, unreadReads] = [mockGetClients.mock.calls.length, mockUnread.mock.calls.length];
    mockUnread.mockResolvedValue({ data: { total: 2, by_client: { c2: 2 } } });
    await act(async () => onFocus?.()); // the first visit
    expect([mockGetClients.mock.calls.length - rosterReads, mockUnread.mock.calls.length - unreadReads]).toEqual([2 * reloads, reloads]);
    expect(screen.queryAllByText('2 new messages')).toHaveLength(reloads); // Theo's row: Reply
  });
  it.each(['full first page', 'failed read'])('Archived stays reachable when its count is unknown (%s); the chip returns to Active', async (mode) => {
    let reads = 0; // the first archived read is the count
    await mount(UNDER_15, {}, async (cursor) => {
      if (reads++ === 0 && mode === 'failed read') throw new Error('offline');
      return { data: cursor ? [] : Array.from({ length: 50 }, (_, i) => wire(`z${i}`, `Zed Old ${i}`)) };
    });
    await waitFor(() => expect(reads).toBeGreaterThan(0));
    await fireEvent.press(screen.getByTestId('lookup-archived-link'));
    await waitFor(() => expect(screen.getByText('50 archived clients')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('lookup-chip-archived'));
    await waitFor(() => expect(screen.getByText('3 active clients')).toBeTruthy());
  });
});

describe('UI-4 Search first (15 or more)', () => {
  it('shows the search, chips with counts, A to Z sections and the tip', async () => {
    await mount(MANY, { m3: 2 });
    expect(screen.getByText('15 active clients')).toBeTruthy();
    expect(screen.getByTestId('lookup-search').props.placeholder).toBe('Name, email or a filter');
    expect(['messages', 'quiet'].map((f) => screen.getByTestId(`lookup-chip-${f}`).props.accessibilityLabel)).toEqual(['New messages, 1', 'Quiet 3+ days, 2']);
    expect(screen.getByText('Nothing logged yet')).toBeTruthy();
    expect(screen.getByTestId('lookup-letter-A')).toBeTruthy();
    expect(screen.getByText(/filters combine with typing/)).toBeTruthy();
  });
  it('"quiet ben" finds Ben Carter, and a chip narrows the list', async () => {
    await mount(MANY);
    await fireEvent.changeText(screen.getByTestId('lookup-search'), 'quiet ben');
    expect(screen.getByText('1 result')).toBeTruthy();
    expect(screen.getByText('Ben Carter')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('lookup-search'), '');
    await fireEvent.press(screen.getByTestId('lookup-chip-quiet'));
    expect(screen.getByText('2 results')).toBeTruthy();
    expect(screen.getByText('Ava Price')).toBeTruthy();
  });
  it('a client this coach blocked gets no messaging on any row (owner, b#1141): no Say hello, Reply, Message or Nudge; Review and the row stay', async () => {
    blockedNow('c3', 'Priya Nair');
    try {
      await mount(UNDER_15);
      expect([screen.queryByTestId('lookup-act-c3'), !!screen.getByTestId('lookup-row-c3'), !!screen.getByTestId('lookup-act-c1')]).toEqual([null, true, true]);
      expect(screen.getByText('One needs you today. Two are steady.')).toBeTruthy(); // Priya's Say hello is not counted
    } finally {
      useBlockedUsersStore.setState({ blocked: [] });
    }
  });
  it('the same on the 15+ list: a blocked client keeps the row with no Message or Nudge; an unblocked one keeps both', async () => {
    blockedNow('m2', 'Ben Carter');
    try {
      await mount(MANY);
      await fireEvent.changeText(screen.getByTestId('lookup-search'), 'ben');
      expect([!!screen.getByTestId('lookup-row-m2'), screen.queryByTestId('lookup-message-m2'), screen.queryByTestId('lookup-nudge-m2')]).toEqual([true, null, null]);
      await fireEvent.changeText(screen.getByTestId('lookup-search'), 'bianca');
      expect([!!screen.getByTestId('lookup-message-m3'), !!screen.getByTestId('lookup-nudge-m3')]).toEqual([true, true]); // control: not blocked
    } finally {
      useBlockedUsersStore.setState({ blocked: [] });
    }
  });
  describe('on a cold start (LO m#866 B1): the lookup reads the block list itself, before any chat screen has', () => {
    const KEY = 'blocked_user_ids_v1:coach-1';
    const PRIYA = { id: 'c3', displayName: 'Priya Nair', role: 'client', blockedAt: '2026-10-20T10:00:00Z' };
    const appStart = () => useBlockedUsersStore.setState({ blocked: [], hydrated: false, userId: null }); // nothing read yet
    beforeEach(() => { mockPrefs.clear(); appStart(); });
    afterEach(() => { mockPrefs.clear(); appStart(); });
    it("a client blocked earlier on this phone (its saved list; the server down) gets no Say hello and no count", async () => {
      mockPrefs.set(KEY, JSON.stringify([PRIYA]));
      mockListBlocked.mockRejectedValue(new Error('Network Error'));
      await mount(UNDER_15);
      expect([screen.queryByTestId('lookup-act-c3'), !!screen.getByTestId('lookup-row-c3'), !!screen.getByTestId('lookup-act-c1')]).toEqual([null, true, true]);
      expect(screen.getByText('One needs you today. Two are steady.')).toBeTruthy();
    });
    it('a client GET /users/blocks names (blocked on another phone) loses Message and Nudge on the 15+ list', async () => {
      mockListBlocked.mockResolvedValue({ blocked: [{ blockedId: 'm2', displayName: 'Ben Carter', blockedAt: '2026-10-20T10:00:00Z' }] });
      await mount(MANY);
      await fireEvent.changeText(screen.getByTestId('lookup-search'), 'ben');
      await waitFor(() => expect(screen.queryByTestId('lookup-message-m2')).toBeNull());
      expect([!!screen.getByTestId('lookup-row-m2'), screen.queryByTestId('lookup-nudge-m2')]).toEqual([true, null]);
    });
    it('shows no row with an action until the saved list is read', async () => {
      mockListBlocked.mockResolvedValue({ blocked: [{ blockedId: 'c3', displayName: 'Priya Nair', blockedAt: PRIYA.blockedAt }] }); // the server's list names her too
      let done: (v: string | undefined) => void = () => undefined;
      const read = jest.requireMock('../../../storage/mmkv').prefsStorage;
      const was = read.getStringAsync;
      read.getStringAsync = (k: string) => (k === KEY ? new Promise((r) => { done = r; }) : was(k));
      try {
        mockGetClients.mockImplementation(async (status: string) => (status === 'archived' ? { data: [] } : { data: UNDER_15 }));
        mockUnread.mockResolvedValue({ data: { total: 0, by_client: {} } });
        await render(<CoachTeamEntryContext.Provider value><ClientLookupScreen navigation={nav} /></CoachTeamEntryContext.Provider>);
        await waitFor(() => expect(screen.getByTestId('lookup-count')).toBeTruthy());
        expect([!!screen.getByText('Loading clients'), screen.queryByTestId('lookup-act-c1'), screen.queryByTestId('lookup-act-c3')]).toEqual([true, null, null]);
        await act(async () => { done(JSON.stringify([PRIYA])); });
        await waitFor(() => expect(screen.getByTestId('lookup-act-c1')).toBeTruthy());
        expect(screen.queryByTestId('lookup-act-c3')).toBeNull();
      } finally { read.getStringAsync = was; }
    });
  });
  it("the Home's Needs you tile counts what this list shows, a blocked client with an action left out of both (LO m#866 B2)", async () => {
    blockedNow('c3', 'Priya Nair'); // Priya, new this week, would get Say hello
    try {
      await mount(UNDER_15, {}, undefined, { params: { view: 'needs' } });
      const listed = screen.queryAllByTestId(/^needs-row-/).length;
      const blockedIds = new Set(useBlockedUsersStore.getState().blocked.map((b) => b.id));
      const tile = needsAndSteady(useCoachStore.getState().clients, {}, new Date(), blockedIds).needs.length;
      expect([listed, tile]).toEqual([1, 1]);
      expect(needsAndSteady(useCoachStore.getState().clients, {}, new Date()).needs.length).toBe(2); // control: unblocked, Priya counts
    } finally {
      useBlockedUsersStore.setState({ blocked: [] });
    }
  });
  it('message and bell open the thread and the nudge form; a sent nudge gives the success haptic', async () => {
    mockSendNudge.mockResolvedValue({});
    await mount(MANY);
    await fireEvent.changeText(screen.getByTestId('lookup-search'), 'ben');
    await fireEvent.press(screen.getByTestId('lookup-message-m2'));
    expect(navigate).toHaveBeenLastCalledWith(...chatOverList('m2', 'Ben Carter'));
    await fireEvent.press(screen.getByTestId('lookup-nudge-m2'));
    await fireEvent.press(screen.getByLabelText('Write your own'));
    await fireEvent.changeText(screen.getByPlaceholderText('Write a short message...'), 'How is the week going');
    await fireEvent.press(screen.getByLabelText('Send nudge'));
    expect(mockSendNudge).toHaveBeenCalledWith('m2', { title: 'From your coach', body: 'How is the week going' });
    expect(mockHaptic.success).toHaveBeenCalled();
  });
  it('Opened recently lists only clients still on the roster, and opening one records it', async () => {
    mockCache.set('coach_lookup_recent:coach-1', JSON.stringify(['moved-away', 'm9']));
    await mount(MANY);
    await waitFor(() => expect(screen.getByText('Opened recently')).toBeTruthy());
    expect(screen.getAllByText('Maya Brooks').length).toBe(2);
    expect(screen.queryByTestId('lookup-row-moved-away')).toBeNull();
    await fireEvent.press(screen.getByTestId('lookup-az-m0'));
    expect(screen.getByText('peek m0')).toBeTruthy();
    await waitFor(() => expect(JSON.parse(mockCache.get('coach_lookup_recent:coach-1') ?? '[]')).toEqual(['m0', 'moved-away', 'm9']));
  });
  it('CALM-LOAD: the list comes with Opened recently in it, and a client opened now joins it only once the coach has left the page', async () => {
    mockCache.set('coach_lookup_recent:coach-1', JSON.stringify(['m9']));
    const heard: Record<string, (() => void)[]> = {};
    const page = { ...(nav as object), addListener: (e: string, cb: () => void) => ((heard[e] ??= []).push(cb), () => undefined) } as never;
    mockGetClients.mockImplementation(async (status: string) => ({ data: status === 'archived' ? [] : MANY }));
    mockUnread.mockResolvedValue({ data: { total: 0, by_client: {} } });
    let answer: () => void = () => undefined;
    const held = new Promise<void>((r) => { answer = r; });
    const recent = (k: string) => k === 'coach_lookup_recent:coach-1'; // the page reads other keys of this phone too
    const read = jest.spyOn(cacheStorage, 'getStringAsync').mockImplementation(async (k) => { if (recent(k)) await held; return mockCache.get(k); });
    await render(<ClientLookupScreen navigation={page} />);
    await waitFor(() => expect(screen.getByTestId('lookup-count')).toBeTruthy());
    expect([read.mock.calls.filter(([k]) => recent(k)).length, !!screen.queryByTestId('lookup-everyone'), !!screen.queryByText('Loading clients')]).toEqual([1, false, true]);
    await act(async () => answer());
    expect([!!screen.queryByTestId('lookup-everyone'), !!screen.queryByTestId('lookup-row-m9')]).toEqual([true, true]);
    await fireEvent.press(screen.getByTestId('lookup-az-m0'));
    await waitFor(() => expect(JSON.parse(mockCache.get('coach_lookup_recent:coach-1') ?? '[]')).toEqual(['m0', 'm9']));
    expect(!!screen.queryByTestId('lookup-row-m0')).toBe(false); // nothing moved under the finger
    await act(async () => heard.blur.forEach((cb) => cb()));
    expect(screen.getByTestId('lookup-row-m0')).toBeTruthy();
  });
  it('the side index appears once Everyone is near the top; a touch, a slide or a screen reader step jumps to a letter', async () => {
    await mount(MANY);
    await fireEvent(screen.getByTestId('lookup-everyone'), 'layout', { nativeEvent: { layout: { y: 600, height: 20 } } });
    for (const [l, y] of [['A', 0], ['B', 140], ['C', 260]] as const) await fireEvent(screen.getByTestId(`lookup-letter-${l}`), 'layout', { nativeEvent: { layout: { y, height: 120 } } });
    expect(screen.queryByTestId('lookup-index')).toBeNull(); // not over the header, search or chips
    await fireEvent.scroll(screen.getByTestId('lookup-scroll'), { nativeEvent: { contentOffset: { y: 600 } } });
    const index = () => screen.getByTestId('lookup-index');
    expect(index().props).toMatchObject({ accessibilityRole: 'adjustable', accessibilityLabel: 'A to Z' });
    expect(StyleSheet.flatten(index().props.style).width).toBeGreaterThanOrEqual(44); // one 44 pt wide control, not 26 small taps
    const scrollTo = (ScrollView.prototype as unknown as { scrollTo: jest.Mock }).scrollTo;
    scrollTo.mockClear();
    await fireEvent(index(), 'layout', { nativeEvent: { layout: { height: 260 } } }); // 10 pt a letter
    await fireEvent(index(), 'responderGrant', { nativeEvent: { locationY: 15 } }); // touch B
    expect(index().props.accessibilityValue).toEqual({ text: 'B' });
    expect(scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ animated: true }));
    await fireEvent(index(), 'responderMove', { nativeEvent: { locationY: 25 } }); // slide to C
    expect(index().props.accessibilityValue).toEqual({ text: 'C' });
    expect(scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ animated: false }));
    await fireEvent(index(), 'accessibilityAction', { nativeEvent: { actionName: 'decrement' } }); // VoiceOver swipe down
    expect(index().props.accessibilityValue).toEqual({ text: 'B' });
    expect(mockHaptic.selection).toHaveBeenCalledTimes(3);
  });
  it.each([15, 300])('a scroll redraws no client row at %s clients (Opus B1)', async (n) => {
    const rows = n === 15 ? MANY : Array.from({ length: n }, (_, i) => wire(`r${i}`, `${String.fromCharCode(65 + (i % 26))}lex Person${i}`, { last: day(-1) }));
    await mount(rows);
    await fireEvent(screen.getByTestId('lookup-everyone'), 'layout', { nativeEvent: { layout: { y: 600, height: 20 } } });
    const before = mockRenders.az;
    for (const y of [0, 120, 380, 420, 900, 2400, 300, 5000]) await fireEvent.scroll(screen.getByTestId('lookup-scroll'), { nativeEvent: { contentOffset: { y } } });
    expect(mockRenders.az - before).toBe(0);
    expect(screen.getByTestId('lookup-index')).toBeTruthy(); // the index still follows the scroll
  });
  it('every filter chip and Archived is a 44 pt target around a 36 pt pill (Opus B2, Sol B3)', async () => {
    await mount(MANY);
    for (const id of ['review', 'messages', 'quiet', 'new', 'archived']) {
      expect(StyleSheet.flatten(screen.getByTestId(`lookup-chip-${id}`).props.style).minHeight).toBeGreaterThanOrEqual(44);
    }
  });
  it('a cancelled nudge stays with its client: A, Cancel, B opens a clean form; A again keeps A\'s words (Sol B1)', async () => {
    mockSendNudge.mockResolvedValue({});
    await mount(MANY);
    await fireEvent.changeText(screen.getByTestId('lookup-search'), 'ben');
    await fireEvent.press(screen.getByTestId('lookup-nudge-m2'));
    await fireEvent.press(screen.getByLabelText('Write your own'));
    await fireEvent.changeText(screen.getByPlaceholderText('Write a short message...'), 'For Ben only');
    await fireEvent.press(screen.getByLabelText('Cancel'));
    await fireEvent.press(screen.getByTestId('lookup-nudge-m2')); // same client: the draft is kept
    // Send and Cancel stay above the keyboard (the test renderer keeps host views only, so this reads the form's source).
    // ANDROID-KEYBOARD-M: the app's one keyboard view, which holds both phones' rules.
    const form = fs.readFileSync(path.join(__dirname, '..', 'client-detail', 'NudgeModal.tsx'), 'utf8');
    expect(form).toMatch(/import \{ KeyboardAvoidingView \} from '[./]+\/ui\/layout\/KeyboardAvoidingView';/);
    expect(form).toMatch(/<KeyboardAvoidingView style=\{styles\.nudgeModalOverlay\}>/);
    for (const l of ['Cancel', 'Send nudge']) expect(StyleSheet.flatten(screen.getByLabelText(l).props.style).minHeight).toBeGreaterThanOrEqual(44);
    expect(screen.getByPlaceholderText('Write a short message...').props.value).toBe('For Ben only');
    await fireEvent.press(screen.getByLabelText('Cancel'));
    await fireEvent.changeText(screen.getByTestId('lookup-search'), 'theo');
    await fireEvent.press(screen.getByTestId('lookup-nudge-m13')); // another client: a clean form
    expect([screen.queryByPlaceholderText('Write a short message...'), screen.queryByDisplayValue('For Ben only')]).toEqual([null, null]);
    await fireEvent.press(screen.getByLabelText('Write your own'));
    await fireEvent.changeText(screen.getByPlaceholderText('Write a short message...'), 'For Theo');
    await fireEvent.press(screen.getByLabelText('Send nudge'));
    expect(mockSendNudge).toHaveBeenCalledTimes(1);
    expect(mockSendNudge).toHaveBeenCalledWith('m13', { title: 'From your coach', body: 'For Theo' });
  });
});

describe('COACH-CLIENTS-C-M: the green top and the white cards', () => {
  const green = () => within(screen.getByTestId('lookup-masthead'));
  const start = async (clients: () => Promise<unknown>) => {
    mockGetClients.mockImplementation(async (status: string) => (status === 'archived' ? { data: [] } : clients()));
    mockUnread.mockResolvedValue({ data: { total: 0, by_client: {} } });
    await render(<CoachTeamEntryContext.Provider value><ClientLookupScreen navigation={nav} /></CoachTeamEntryContext.Provider>);
  };
  // Counts, not elements: a red line then names what is wrong instead of printing the whole page.
  const none = (...ids: string[]) => ids.map((id) => screen.queryAllByTestId(id).length);
  const top = () => [!!green().getByRole('header', { name: 'Clients' }), !!green().getByTestId('lookup-invite')];

  it('15 or more: the date, Clients, the pills, the count and the one search box are in the green; Team, the push ask and the chips are below it', async () => {
    await mount(MANY);
    expect(top()).toEqual([true, true]);
    expect(green().getByText(new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }))).toBeTruthy();
    expect(green().getByText('15 active clients')).toBeTruthy();
    expect([green().getAllByTestId('lookup-search').length, screen.getAllByTestId('lookup-search').length]).toEqual([1, 1]);
    expect([green().queryAllByTestId('lookup-team-entry').length, green().queryAllByText('push-ask').length, green().queryAllByTestId('lookup-chip-review').length]).toEqual([0, 0, 0]);
    expect([!!screen.getByTestId('lookup-team-entry'), !!screen.getByText('push-ask')]).toEqual([true, true]);
  });
  it('the box is the same one, with its words, through a search, a chip and a pull', async () => {
    await mount(MANY);
    const box = screen.getByTestId('lookup-search');
    await fireEvent.changeText(box, 'quiet ben');
    await fireEvent.press(screen.getByTestId('lookup-chip-quiet'));
    await act(async () => { await screen.getByTestId('lookup-scroll').props.refreshControl.props.onRefresh(); });
    expect(green().getByTestId('lookup-search') === box).toBe(true);
    expect([box.props.value, !!screen.getByText('1 result')]).toEqual(['quiet ben', true]);
  });
  it('under 15 there is no box; the archive has it in the green at any size', async () => {
    await mount(UNDER_15);
    expect([top(), none('lookup-search')]).toEqual([[true, true], [0]]);
    await fireEvent.press(screen.getByTestId('lookup-archived-link'));
    await waitFor(() => expect(green().getByText('1 archived client')).toBeTruthy());
    expect(green().getByTestId('lookup-search')).toBeTruthy();
  });
  it('while the first load runs, and when it fails with nothing to show, the green has the title and pills, no count and no box', async () => {
    let fail: (e: Error) => void = () => undefined;
    await start(() => new Promise((_, no) => { fail = no; }));
    expect([top(), !!screen.getByText('Loading clients'), none('lookup-count', 'lookup-search')]).toEqual([[true, true], true, [0, 0]]);
    await act(async () => { fail(new Error('offline')); });
    await waitFor(() => expect(screen.queryByText('Loading clients')).toBeNull());
    expect([top(), none('lookup-count', 'lookup-search')]).toEqual([[true, true], [0, 0]]);
  });
  it('the strip behind the clock is green on the list and on Needs you, by one owner each', async () => {
    await mount(UNDER_15);
    expect(green().getAllByText('forest strip')).toHaveLength(1);
    expect(screen.getAllByText('forest strip')).toHaveLength(1);
    await screen.unmount();
    await mount(UNDER_15, {}, undefined, { params: { view: 'needs' } });
    expect([screen.getAllByText('forest strip').length, none('lookup-masthead')]).toEqual([1, [0]]);
  });
  it("the A to Z index stays away until the green's foot has passed its top (72 under the clock)", async () => {
    await mount(MANY);
    const scrollTo = (y: number) => fireEvent.scroll(screen.getByTestId('lookup-scroll'), { nativeEvent: { contentOffset: { y } } });
    await fireEvent(screen.getByTestId('lookup-masthead'), 'layout', { nativeEvent: { layout: { y: 0, height: 700 } } });
    await fireEvent(screen.getByTestId('lookup-everyone'), 'layout', { nativeEvent: { layout: { y: 760, height: 20 } } });
    await scrollTo(600); // today's point (760 - 200) has passed; the foot is 100 down
    expect(none('lookup-index')).toEqual([0]);
    await scrollTo(628); // the foot is at the index's top
    expect(screen.getByTestId('lookup-index')).toBeTruthy();
  });
  it('on a narrow phone with large text the buttons go under the name, on both lists; else they stay beside it', async () => {
    const window = Dimensions.get('window');
    const across = (id: string) => StyleSheet.flatten(screen.getByTestId(id).parent?.parent?.props.style)?.flexDirection;
    try {
      for (const [width, fontScale, want] of [[320, 1.3, 'column'], [320, 1, 'row'], [390, 1.3, 'row']] as const) {
        await act(async () => { Dimensions.set({ window: { ...window, width, fontScale } }); });
        await mount(UNDER_15);
        expect([width, fontScale, across('lookup-row-c1')]).toEqual([width, fontScale, want]);
        await screen.unmount();
        useCoachStore.getState().reset();
        await mount(MANY);
        await fireEvent.changeText(screen.getByTestId('lookup-search'), 'ben');
        expect([width, fontScale, across('lookup-row-m2')]).toEqual([width, fontScale, want]);
        await screen.unmount();
        useCoachStore.getState().reset();
      }
      // A surname too long for the room beside the buttons is not cut: that one row puts its buttons under it.
      await act(async () => { Dimensions.set({ window: { ...window, width: 360, fontScale: 1 } }); });
      await mount([...MANY, wire('m99', 'Alexandria Konstantinopoulou', { last: day(-1) })]);
      await fireEvent.changeText(screen.getByTestId('lookup-search'), 'a');
      expect([across('lookup-row-m99'), across('lookup-row-m0')]).toEqual(['column', 'row']);
    } finally { await act(async () => { Dimensions.set({ window }); }); }
  });
  it('under 15 all rows are in one card, with their buttons; no clients, no card', async () => {
    await mount(UNDER_15);
    const card = within(screen.getByTestId('lookup-card'));
    expect([card.getAllByTestId(/^lookup-row-/).length, card.getAllByTestId(/^lookup-act-/).length]).toEqual([3, 2]);
    expect(card.queryByText('Add your next client')).toBeNull();
    await screen.unmount();
    useCoachStore.getState().reset();
    await mount([]);
    expect([none('lookup-card'), !!screen.getByText('0 active clients'), !!screen.getByText('Add your next client')]).toEqual([[0], true, true]);
  });
  it('in the shared card a thin line stands between the rows, never over the first', async () => {
    await mount(UNDER_15);
    const rows = within(screen.getByTestId('lookup-card')).getAllByTestId(/^lookup-row-/);
    expect(rows.map((r) => StyleSheet.flatten(r.parent?.parent?.props.style)?.borderTopWidth ?? 0)).toEqual([0, StyleSheet.hairlineWidth, StyleSheet.hairlineWidth]);
  });
  it('an archive that did not load has no search box, only the way to try again', async () => {
    await mount([], {}, async () => { throw new Error('offline'); });
    await fireEvent.press(screen.getByTestId('lookup-archived-link'));
    await waitFor(() => expect(screen.getByText('Clients did not load. Check the connection and try again.')).toBeTruthy());
    expect(none('lookup-search', 'lookup-count')).toEqual([0, 0]);
  });
  it('the search field is as high as its white box, so a tap near an edge of the box lands in the field', async () => {
    await mount(MANY);
    const field = screen.getByTestId('lookup-search');
    const box = StyleSheet.flatten(field.parent?.props.style);
    expect([box.minHeight, box.paddingVertical ?? 0, StyleSheet.flatten(field.props.style).minHeight]).toEqual([54, 0, 54]);
  });
  it('"On this phone" goes under "Opened recently" when it has no room beside it, instead of breaking inside a word', async () => {
    mockCache.set('coach_lookup_recent:coach-1', JSON.stringify(['m9']));
    await mount(MANY);
    await waitFor(() => expect(screen.getByText('On this phone')).toBeTruthy());
    expect(StyleSheet.flatten(screen.getByText('On this phone').parent?.props.style)).toMatchObject({ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' });
  });

  describe('the A to Z letters', () => {
    const window = Dimensions.get('window');
    afterEach(async () => { await act(async () => { Dimensions.set({ window }); }); });
    const at = (id: string, place: { y?: number; height: number }) => fireEvent(screen.getByTestId(id), 'layout', { nativeEvent: { layout: place } });
    const tellPage = (height: number) => fireEvent(screen.root!, 'layout', { nativeEvent: { layout: { height } } });
    const scrolledDown = async () => {
      await at('lookup-everyone', { y: 600, height: 20 });
      await fireEvent.scroll(screen.getByTestId('lookup-scroll'), { nativeEvent: { contentOffset: { y: 900 } } });
    };
    type Phone = { width: number; height: number; scale: number; top: number; bottom: number; band: Record<number, number> };
    // A phone's window, the clock's strip and the room under the tab bar; `band`: the offline band by text size (its words stop growing at 130 percent).
    const PHONES: Record<string, Phone> = {
      '375x667': { width: 375, height: 667, scale: 2, top: 20, bottom: 0, band: { 1: 56, 1.3: 85, 1.5: 85 } },
      '360x640': { width: 360, height: 640, scale: 3, top: 24, bottom: 24, band: { 1: 60, 1.3: 89, 1.5: 89 } },
      '360x800': { width: 360, height: 800, scale: 3, top: 24, bottom: 48, band: { 1: 60, 1.3: 89, 1.5: 89 } }, // three buttons
      '390x844': { width: 390, height: 844, scale: 3, top: 47, bottom: 34, band: { 1: 83, 1.3: 112, 1.5: 112 } },
      '320x568': { width: 320, height: 568, scale: 2, top: 20, bottom: 0, band: { 1: 74, 1.3: 85, 1.5: 85 } },
    };
    const hold = async ({ width, height, scale, top }: Phone, fontScale: number, offline = false) => {
      mockTop = offline ? 0 : top;
      await act(async () => { Dimensions.set({ window: { width, height, scale, fontScale } }); });
    };
    const pageOf = (p: Phone, fontScale: number, offline = false) => p.height - 60 - p.bottom - (offline ? p.band[fontScale] : 0); // the bar is 60 and the room under it
    const letter = () => StyleSheet.flatten(within(screen.getByTestId('lookup-index')).getByText('Q').props.style);
    /** Where the last letter ends. The phone draws each line at its own next whole pixel. */
    const foot = ({ scale }: Phone, fontScale: number) =>
      Number(StyleSheet.flatten(screen.getByTestId('lookup-index').props.style).top) + 26 * (Math.ceil(Number(letter().lineHeight) * fontScale * scale - 1e-6) / scale);

    it.each(Object.keys(PHONES))('on a %s phone all 26 end above the tab bar, online and under the offline band, with text at 100, 130 and 150 percent', async (name) => {
      const p = PHONES[name];
      await hold(p, 1);
      await mount(MANY);
      await scrolledDown();
      const over: string[] = [];
      for (const offline of [false, true]) for (const text of [1, 1.3, 1.5]) {
        await hold(p, text, offline);
        await tellPage(pageOf(p, text, offline));
        const past = foot(p, text) - pageOf(p, text, offline);
        if (past > 0) over.push(`${offline ? 'offline' : 'online'} at ${text}: ${past.toFixed(1)} under the bar`);
      }
      expect(over).toEqual([]);
    });
    it('online at 100 percent no letter moves when the page tells its height; on a 320x568 phone they stay as small as they were', async () => {
      await hold(PHONES['390x844'], 1);
      await mount(MANY);
      await scrolledDown();
      const seen: Record<string, unknown> = {};
      for (const [name, p] of Object.entries(PHONES)) {
        await hold(p, 1);
        await tellPage(0); // not told yet: the window's height, as before
        const before = letter();
        await tellPage(pageOf(p, 1));
        seen[name] = [Number(before.lineHeight).toFixed(2), letter().lineHeight === before.lineHeight && letter().fontSize === before.fontSize];
      }
      expect(seen).toEqual({ '375x667': ['17.00', true], '360x640': ['17.00', true], '360x800': ['17.00', true], '390x844': ['17.00', true], '320x568': ['14.46', true] });
    });
    it('the height the page told while it showed Needs you holds for the full list opened from there', async () => {
      const p = PHONES['375x667'];
      await hold(p, 1.3, true);
      await mount(MANY, {}, undefined, { params: { view: 'needs' } });
      await tellPage(pageOf(p, 1.3, true));
      await screen.rerender(<CoachTeamEntryContext.Provider value><ClientLookupScreen navigation={nav} /></CoachTeamEntryContext.Provider>);
      await scrolledDown();
      expect(foot(p, 1.3)).toBeLessThanOrEqual(pageOf(p, 1.3, true));
    });
    it("a pressed letter stops right under the clock's strip; Everyone and the letters are measured from the page itself", async () => {
      mockTop = 47;
      await mount(MANY);
      // Both stand in the scroll's own content. Inside another box their places would be counted from that box.
      const content = screen.getByTestId('lookup-everyone').parent;
      const letters = screen.getByTestId('lookup-letter-B').parent!;
      expect([content?.parent?.props.testID, letters.parent === content]).toEqual(['lookup-scroll', true]);
      await scrolledDown();
      await fireEvent(letters, 'layout', { nativeEvent: { layout: { y: 640, height: 2000 } } });
      await at('lookup-letter-B', { y: 140, height: 120 });
      await at('lookup-index', { height: 260 }); // 10 a letter
      const scrollTo = (ScrollView.prototype as unknown as { scrollTo: jest.Mock }).scrollTo;
      scrollTo.mockClear();
      await fireEvent(screen.getByTestId('lookup-index'), 'responderGrant', { nativeEvent: { locationY: 15 } }); // B
      expect(scrollTo).toHaveBeenLastCalledWith({ y: 640 + 140 - 47 - layout.statusBarGap, animated: true });
    });
  });
});
