/**
 * AUDIT LS round 2 on growth-project-mobile#1174: the server says no, and after that the signal goes. What the server took
 * away from this person must not come back out of the phone's memory: one event, and the list in Messages in both forms.
 * Real: React Navigation, the pages, the hooks, the query client. Stood in: HTTP, the theme, icons, storage, realtime, the
 * signed-in person. Fictional people.
 */
import React from 'react';
import { AccessibilityInfo, Platform, StyleSheet, Text } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CommonActions, createNavigationContainerRef, NavigationContainer, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a), patch: jest.fn(), put: jest.fn(), delete: jest.fn() },
  coachApi: {},
}));
jest.mock('../../../config/featureFlags', () => {
  const actual = jest.requireActual('../../../config/featureFlags');
  const on: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(actual.featureFlags)) on[k] = typeof v === 'boolean' ? true : v;
  return { ...actual, featureFlags: on };
});
const mockTheme = () => {
  const tokens = jest.requireActual('../../../theme/tokens');
  return { colors: jest.requireActual('../../../constants/colors').default, tokens: tokens.default, semanticColors: tokens.lightTokens, colorScheme: 'light', isDark: false };
};
jest.mock('../../../theme/useTheme', () => ({ useTheme: () => mockTheme() }));
jest.mock('../../../theme/ThemeProvider', () => ({ useTheme: () => mockTheme() }));
jest.mock('react-native-safe-area-context', () => {
  const mock = require('react-native-safe-area-context/jest/mock').default;
  return { ...mock, useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) };
});
jest.mock('@expo/vector-icons', () => {
  const Icon = () => null;
  return { Ionicons: Icon, MaterialIcons: Icon, Feather: Icon };
});
const mockRows = new Map<string, string>();
jest.mock('../../../storage/mmkv', () => ({
  cacheStorage: {
    getString: () => undefined, getStringAsync: async (k: string) => mockRows.get(k), set: async (k: string, v: string) => { mockRows.set(k, v); },
    delete: async (k: string) => { mockRows.delete(k); }, getAllKeys: async () => [...mockRows.keys()],
  },
  prefsStorage: { getString: () => undefined, getStringAsync: async () => undefined, set: () => undefined },
}));
jest.mock('../../../api/communityRealtime', () => new Proxy({ __esModule: true }, {
  get: (target, key) => (key in target ? target[key as keyof typeof target] : () => () => undefined),
}));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
const mockUser = { id: '00000010-0000-4000-8000-000000000000', role: 'student', name: 'Jordan Lee', firstName: 'Jordan', coach_id: '00000020-0000-4000-8000-000000000000' };
jest.mock('../../../hooks/useCurrentUser', () => ({ ...jest.requireActual('../../../hooks/useCurrentUser'), useCurrentUser: () => mockUser }));

import CommunityComposerScreen from '../CommunityComposerScreen';
import CommunityDmListScreen from '../CommunityDmListScreen';
import CommunityEventDetailScreen from '../CommunityEventDetailScreen';
import CommunityTabScreen from '../CommunityTabScreen';
import { settleAndClearQueryCache } from '../../../services/queryClient';
import { lightTokens } from '../../../theme/tokens';
import AuditMainEvent from '../AuditMainEvent'; // LANE ONLY
import AuditMainDmList from '../AuditMainDmList'; // LANE ONLY

jest.setTimeout(60_000);

const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const [WS, COACH, OTHER, EVENT] = [uuid(1), mockUser.coach_id, uuid(33), uuid(62)];
const AT = '2026-12-20T10:00:00.000Z';
const says = (status: number, code?: string) => () => { throw Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data: code ? { code } : {} } }); };
const noSignal = () => { throw Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' }); };

const EVENTS: Record<string, React.ComponentType> = { 'this head': CommunityEventDetailScreen, main: AuditMainEvent };
const LISTS: Record<string, React.ComponentType> = { 'this head': CommunityDmListScreen, main: AuditMainDmList };
let which = 'this head';
const nav = createNavigationContainerRef<ParamListBase>();
const Stack = createNativeStackNavigator();
let client: QueryClient;
let reads: Record<string, () => unknown>;
const mount = () => render(
  <QueryClientProvider client={client}>
    <NavigationContainer ref={nav}>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="CommunityTab">{() => <Text testID="community-home">home</Text>}</Stack.Screen>
        <Stack.Screen name="CommunityEventDetail">{() => React.createElement(EVENTS[which])}</Stack.Screen>
        <Stack.Screen name="CommunityDmList">{() => React.createElement(LISTS[which])}</Stack.Screen>
        <Stack.Screen name="CommunitySpaces" component={CommunityTabScreen} />
        <Stack.Screen name="CommunityComposer" component={CommunityComposerScreen} />
        <Stack.Screen name="CommunityDmThread">{() => <Text>chat</Text>}</Stack.Screen>
      </Stack.Navigator>
    </NavigationContainer>
  </QueryClientProvider>,
);
type View = Awaited<ReturnType<typeof mount>>;
const settle = (ms = 40) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const go = async (name: string, params?: object) => { await act(async () => { nav.dispatch(CommonActions.navigate(name, params)); }); await settle(); };
const back = async () => { await act(async () => { nav.goBack(); }); await settle(); };
const press = async (view: View, id: string) => { await fireEvent.press(view.getByTestId(id)); await settle(); };
const again = async (...queryKey: string[]) => { await act(async () => { await client.refetchQueries({ queryKey }); }); await settle(); };

const ME = '/community/me', DMS = `/community/workspaces/${WS}/dms`, CHAT = `${DMS}/${COACH}/messages`, ONE = `/community/events/${EVENT}`;
const me = (extra: object = {}) => () => ({
  feature_flag_state: 'enabled', workspace_id: WS, former_coach_dms: [], membership: null,
  flags: { community_api: true, community_dm: true, community_realtime: true, community_push: true, community_telemetry: true },
  unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 }, ...extra,
});
const event = (extra: object = {}) => () => ({ event: {
  id: EVENT, workspace_id: WS, cohort_id: null, created_by_user_id: COACH, title: 'Sunday walk along the river', description: 'Meet at the bridge.', state: 'scheduled', starts_at: AT, ends_at: null,
  external_url: 'https://zoom.us/j/1234567890', reflected_at: null, canceled: false, rsvp_counts: { going: 3, maybe: 0, declined: 0, attended: 0, missed: 0 }, viewer_rsvp_status: null, created_at: AT, updated_at: AT, ...extra,
} });
const threads = (...others: string[]) => () => ({ threads: others.map((id, i) => ({ thread_id: `${WS}:t${i}`, workspace_id: WS, other_user_id: id, created_at: AT, last_message_at: AT })) });

beforeEach(() => {
  which = 'this head';
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000 }, mutations: { retry: false } } });
  reads = { [ME]: me(), '/v1/clients/me/coach': () => ({ id: COACH, name: 'Sam Carter' }), [CHAT]: () => ({ messages: [], next_cursor: null }), [DMS]: threads(COACH, OTHER), [ONE]: event() };
  mockGet.mockReset().mockImplementation(async (url: string) => {
    const read = reads[url.split('?')[0]];
    if (!read) return says(404)();
    return { data: await read(), headers: {} };
  });
  mockPost.mockReset().mockImplementation(async () => noSignal());
});
afterEach(() => { client.clear(); jest.restoreAllMocks(); });

const TITLE = 'Sunday walk along the river';
/** What of the event stands on the page. */
const seen = (view: View) => ({ title: !!view.queryByText(TITLE), words: !!view.queryByText('Meet at the bridge.'), link: !!view.queryByTestId('community-event-detail-link'), didNotLoad: !!view.queryByTestId('community-event-detail-retry') });
const SHUT = { title: false, words: false, link: false, didNotLoad: true };
const OPEN = { title: true, words: true, link: true, didNotLoad: false };
const openEvent = async () => { const view = await mount(); await go('CommunityEventDetail', { eventId: EVENT }); expect(seen(view)).toEqual(OPEN); return view; };

describe.each(Object.keys(EVENTS))('one event, %s', (page) => {
  beforeEach(() => { which = page; });

  it.each([[404], [403], [410]])('R1 the server no longer gives the event (%i); then the signal goes and the person taps Try again: it does not come back', async (status) => {
    const view = await openEvent();
    reads[ONE] = says(status);
    await again('communityEvents');
    expect(seen(view)).toEqual(SHUT);
    reads[ONE] = noSignal;
    await press(view, 'community-event-detail-retry');
    await settle();
    expect(seen(view)).toEqual(SHUT);
  });

  it('R2 Going is refused because the event is gone; Back, no signal, and the event is opened again: it does not come back', async () => {
    const view = await openEvent();
    reads[ONE] = says(404, 'community.event.not_found');
    mockPost.mockImplementation(async () => says(404, 'community.event.not_found')());
    await press(view, 'community-event-rsvp-going');
    expect(seen(view)).toEqual(SHUT);
    await back();
    reads[ONE] = noSignal;
    await go('CommunityEventDetail', { eventId: EVENT });
    await settle();
    expect(seen(view)).toEqual(SHUT);
  });

  it('R3 one read, tried again as the app does: the server says no, then there is no signal: the event goes', async () => {
    const view = await openEvent();
    client.setDefaultOptions({ queries: { retry: 2, retryDelay: 1, staleTime: 30_000 } });
    let n = 0;
    reads[ONE] = () => { n += 1; return n < 3 ? says(404)() : noSignal(); };
    await back();
    await act(async () => { await client.invalidateQueries({ queryKey: ['communityEvents'] }); });
    await go('CommunityEventDetail', { eventId: EVENT });
    await settle(100);
    expect(n).toBe(3);
    expect(seen(view)).toEqual(SHUT);
  });

  it('R4 no signal, then refused, then given again: it goes with the refusal and is back with the server\'s yes', async () => {
    const view = await openEvent();
    reads[ONE] = noSignal;
    await again('communityEvents');
    const without = seen(view);
    reads[ONE] = says(404);
    await again('communityEvents');
    expect(seen(view)).toEqual(SHUT);
    reads[ONE] = event();
    await press(view, 'community-event-detail-retry');
    expect([seen(view), without]).toEqual([OPEN, page === 'main' ? SHUT : OPEN]);
  });

  it('R5 no signal, and another person signs in: nothing of the event is left', async () => {
    const view = await openEvent();
    reads[ONE] = noSignal;
    await again('communityEvents');
    await act(async () => { await settleAndClearQueryCache(client); });
    await back();
    await go('CommunityEventDetail', { eventId: EVENT });
    expect(seen(view)).toEqual(SHUT);
  });

  it('R6 (told, not judged) the whole Community is off at the server (503) or too many requests (429)', async () => {
    const view = await openEvent();
    const found: Record<string, boolean> = {};
    for (const status of [503, 429]) { reads[ONE] = says(status); await again('communityEvents'); found[status] = seen(view).title; }
    expect(found).toEqual(page === 'main' ? { 503: false, 429: false } : { 503: true, 429: false });
  });
});

describe('one event: said aloud', () => {
  it.each([['ios', 1], ['android', 0]] as const)('S1 a refused answer on %s: told %i times by the app, and it stands in a live line', async (os, times) => {
    const real = Platform.OS;
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
    const told = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockClear().mockImplementation(() => undefined);
    const view = await openEvent();
    await press(view, 'community-event-rsvp-going');
    await settle(100);
    let live = view.getByTestId('community-event-rsvp-error').parent; while (live && live.props.accessibilityLiveRegion !== 'polite') live = live.parent;
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => real });
    expect([told.mock.calls.length, !!live]).toEqual([times, true]);
  });
});

const ROWS = [`dm-row-${WS}:t0`, `dm-row-${WS}:t1`];
/** What of the list stands on the page. */
const list = (view: View) => ({ rows: ROWS.filter((id) => view.queryByTestId(id)).length, none: !!view.queryByText('No conversations yet'), didNotLoad: !!(view.queryByTestId('community-dmlist-prereq-retry') ?? view.queryByTestId('community-dmlist-threads-retry')) });
const ALL = { rows: 2, none: false, didNotLoad: false };
const CLOSED = { rows: 0, none: false, didNotLoad: true };
const openList = async (form: string) => {
  const view = await mount();
  await go(form);
  if (form === 'CommunitySpaces') await press(view, 'space-tab-dms');
  await settle();
  return view;
};
const FORMS = [['this head', 'CommunityDmList'], ['this head', 'CommunitySpaces'], ['main', 'CommunityDmList']] as const;

describe.each(FORMS)('Messages, %s, %s', (page, form) => {
  beforeEach(() => { which = page; });

  it.each([[401, undefined], [403, 'ACCOUNT_DELETED'], [403, 'community.workspace.no_access']])('M1 /community/me is refused (%i %s), and a minute later there is no signal: the list stays closed', async (status, code) => {
    const view = await openList(form);
    expect(list(view)).toEqual(ALL);
    reads[ME] = says(status, code);
    await again('community', 'me');
    expect(list(view)).toEqual(CLOSED);
    reads[ME] = noSignal;
    await again('community', 'me');
    expect(list(view)).toEqual(CLOSED);
  });

  it('M2 the server closes the list itself (removed from the space), then no signal at all, and Try again: it stays closed', async () => {
    const view = await openList(form);
    reads[DMS] = says(404, 'community.dm.not_found');
    await again('community', 'dms');
    expect(list(view)).toEqual(CLOSED);
    reads[DMS] = noSignal; reads[ME] = noSignal;
    await again('community', 'me');
    const retry = view.queryByTestId('community-dmlist-threads-retry') ?? view.getByTestId('community-dmlist-prereq-retry');
    await fireEvent.press(retry);
    await settle();
    expect(list(view)).toEqual(CLOSED);
  });

  it('M3 who the person is was read on another page, the list never was, and there is no signal: it says so, never an empty inbox', async () => {
    client.setQueryData(['community', 'me'], me()());
    reads[ME] = noSignal; reads[DMS] = noSignal;
    const view = await openList(form);
    await again('community', 'me');
    expect(list(view)).toEqual(CLOSED);
  });

  it('M4 no signal, the signal back, and gone again: the list stands all the time, once', async () => {
    const view = await openList(form);
    const at: object[] = [];
    for (const read of [noSignal, me(), noSignal, noSignal, me()]) { reads[ME] = read; await again('community', 'me'); at.push(list(view)); }
    expect(at).toEqual((page === 'main' ? [CLOSED, ALL, CLOSED, CLOSED, ALL] : Array(5).fill(ALL)));
  });

  it('M5 the space is taken from the person (/community/me: no space), then no signal: no row of it stands there', async () => {
    const view = await openList(form);
    reads[ME] = me({ workspace_id: null });
    await again('community', 'me');
    expect(list(view).rows).toBe(0);
    reads[ME] = noSignal; reads[DMS] = noSignal;
    await again('community', 'me');
    expect(list(view).rows).toBe(0);
  });

  it('M6 no signal, and another person signs in: nothing of the list is left, and it is no empty inbox', async () => {
    const view = await openList(form);
    reads[ME] = noSignal; reads[DMS] = noSignal;
    await again('community', 'me');
    await act(async () => { await settleAndClearQueryCache(client); });
    await back();
    await go(form);
    if (form === 'CommunitySpaces' && view.queryByTestId('space-tab-dms')) await press(view, 'space-tab-dms');
    await settle();
    expect(list(view)).toEqual(CLOSED);
  });
});

describe('New message and New post, the signal comes and goes', () => {
  const [BODY, RETRY, SUBMIT] = ['community-composer-body', 'community-composer-retry', 'community-composer-submit'];
  const SAYS = 'Community space did not load. Check your connection, then try again.';
  const WORDS = 'My knee feels fine again.';
  type El = ReturnType<View['getByTestId']>;
  const parts = (el: El): El[] => [el, ...el.children.flatMap((c) => (typeof c === 'string' ? [] : parts(c as El)))];
  const filled = (view: View) => new Set(parts(view.getByTestId('community-composer-screen')).filter((n) => n.props.accessibilityRole === 'button'
    && (StyleSheet.flatten((typeof n.props.style === 'function' ? n.props.style({ pressed: false }) : n.props.style) as never) as { backgroundColor?: string } | undefined)?.backgroundColor === lightTokens.accent).map((n) => n.props.testID));

  it.each(['dm', 'post'])('C1 %s: ten minutes without a signal, back, and gone again: the words, one line at most, one filled button', async (mode) => {
    reads[`/community/workspaces/${WS}/posts`] = () => ({ posts: [], next_before: null });
    const view = await mount();
    await go('CommunityComposer', mode === 'dm' ? { mode, recipientId: COACH } : { mode });
    if (mode === 'post') await fireEvent.changeText(await view.findByTestId('community-composer-title'), 'Knee');
    await fireEvent.changeText(await view.findByTestId(BODY), WORDS);
    const at: unknown[] = [];
    const look = () => at.push([view.queryByTestId(BODY)?.props.value, view.queryAllByText(SAYS).length, view.queryAllByTestId(RETRY).length > 0, [...filled(view)]]);
    const [off, on] = [[WORDS, 1, true, [SUBMIT]], [WORDS, 0, false, [SUBMIT]]];
    reads[ME] = noSignal; reads[CHAT] = noSignal; reads[`/community/workspaces/${WS}/posts`] = noSignal;
    for (let minute = 0; minute < 10; minute += 1) { await again('community'); look(); }
    await press(view, RETRY); look();
    reads[ME] = me(); await again('community', 'me'); look();
    reads[ME] = noSignal; await again('community', 'me'); look();
    expect(at).toEqual([...Array(11).fill(off), on, off]);
  });

  it('C2 closed while the signal was gone: with the signal back the server refuses, the field goes, and no Try again is left', async () => {
    const view = await mount();
    await go('CommunityComposer', { mode: 'dm', recipientId: COACH });
    await fireEvent.changeText(await view.findByTestId(BODY), WORDS);
    reads[ME] = noSignal; await again('community', 'me');
    reads[CHAT] = says(403, 'community.dm.blocked_by_them'); await again('community', 'dm');
    expect([!!view.queryByTestId(BODY), !!view.queryByTestId(RETRY), !!view.queryByTestId('community-composer-closed')]).toEqual([false, false, true]);
    reads[CHAT] = noSignal; await again('community');
    expect(view.queryByTestId(SUBMIT)).toBeNull(); // a refusal by the server, then no signal: no box to write to that person
  });
});
