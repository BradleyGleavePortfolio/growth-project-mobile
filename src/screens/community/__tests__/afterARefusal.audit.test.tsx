/**
 * LO-1174 round 2: what stays on a page with no signal is never what the server has just taken away.
 * Real: the pages, the hooks, the app's query client library. Stood in: HTTP, the theme, icons, storage, the signed-in person. Fictional people.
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
jest.mock('../../../storage/mmkv', () => ({
  cacheStorage: { getString: () => undefined, getStringAsync: async () => undefined, set: async () => undefined, delete: async () => undefined, getAllKeys: async () => [] },
  prefsStorage: { getString: () => undefined, getStringAsync: async () => undefined, set: () => undefined },
}));
jest.mock('../../../api/communityRealtime', () => new Proxy({ __esModule: true }, {
  get: (target, key) => (key in target ? target[key as keyof typeof target] : () => () => undefined),
}));
const mockUser = { id: '00000010-0000-4000-8000-000000000000', role: 'student', name: 'Jordan Lee', firstName: 'Jordan', coach_id: '00000020-0000-4000-8000-000000000000' };
jest.mock('../../../hooks/useCurrentUser', () => ({ ...jest.requireActual('../../../hooks/useCurrentUser'), useCurrentUser: () => mockUser }));

import CommunityComposerScreen from '../CommunityComposerScreen';
import CommunityDmListScreen from '../CommunityDmListScreen';
import CommunityEventDetailScreen from '../CommunityEventDetailScreen';
import CommunityTabScreen from '../CommunityTabScreen';
import { lightTokens } from '../../../theme/tokens';

jest.setTimeout(60_000);
const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const [WS, COACH, EVENT, AT] = [uuid(1), mockUser.coach_id, uuid(62), '2026-12-20T10:00:00.000Z'];
const refused = (status: number, code?: string) => Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data: code ? { code } : {} } });
const NO_SIGNAL = Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' });
const throws = (e: Error) => () => { throw e; };
const [ME, ONE, DMS, CHAT] = ['/community/me', `/community/events/${EVENT}`, `/community/workspaces/${WS}/dms`, `/community/workspaces/${WS}/dms/${COACH}/messages`];

const nav = createNavigationContainerRef<ParamListBase>();
const Stack = createNativeStackNavigator();
let client: QueryClient;
let reads: Record<string, () => unknown>;
const mount = () => render(
  <QueryClientProvider client={client}>
    <NavigationContainer ref={nav}>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="CommunityTab">{() => <Text testID="community-home">home</Text>}</Stack.Screen>
        <Stack.Screen name="CommunityDmList" component={CommunityDmListScreen} />
        <Stack.Screen name="CommunitySpaces" component={CommunityTabScreen} />
        <Stack.Screen name="CommunityComposer" component={CommunityComposerScreen} />
        <Stack.Screen name="CommunityEventDetail" component={CommunityEventDetailScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  </QueryClientProvider>,
);
type View = Awaited<ReturnType<typeof mount>>;
const settle = (ms = 30) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const go = async (name: string, params?: object) => { await act(async () => { nav.dispatch(CommonActions.navigate(name, params)); }); await settle(); };
const back = async () => { await act(async () => { nav.goBack(); }); await settle(); };
const again = async (...queryKey: string[]) => { await act(async () => { await client.refetchQueries({ queryKey }); }); await settle(); };
const press = async (view: View, id: string) => { await fireEvent.press(view.getByTestId(id)); await settle(); };

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000 }, mutations: { retry: false } } });
  reads = {
    [ME]: () => ({
      feature_flag_state: 'enabled', workspace_id: WS, former_coach_dms: [], membership: null,
      flags: { community_api: true, community_dm: true, community_realtime: true, community_push: true, community_telemetry: true },
      unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 },
    }),
    '/v1/clients/me/coach': () => ({ id: COACH, name: 'Sam Carter' }),
    [ONE]: () => ({ event: {
      id: EVENT, workspace_id: WS, cohort_id: null, created_by_user_id: COACH, title: 'Sunday walk along the river', description: 'Meet at the bridge.', state: 'scheduled', starts_at: AT, ends_at: null,
      external_url: null, reflected_at: null, canceled: false, rsvp_counts: { going: 3, maybe: 0, declined: 0, attended: 0, missed: 0 }, viewer_rsvp_status: null, created_at: AT, updated_at: AT,
    } }),
    [DMS]: () => ({ threads: [{ thread_id: `${WS}:t`, workspace_id: WS, other_user_id: COACH, created_at: AT, last_message_at: AT }, { thread_id: `${WS}:u`, workspace_id: WS, other_user_id: uuid(31), created_at: AT, last_message_at: AT }] }),
    [CHAT]: () => ({ messages: [], next_cursor: null }),
    [`/community/workspaces/${WS}/posts`]: () => ({ posts: [], next_before: null }),
  };
  mockGet.mockReset().mockImplementation(async (url: string) => {
    const read = reads[url.split('?')[0]];
    if (!read) throw refused(404);
    return { data: await read(), headers: {} };
  });
  mockPost.mockReset().mockImplementation(async () => { throw NO_SIGNAL; });
});
const realOS = Platform.OS;
afterEach(() => { client.clear(); jest.restoreAllMocks(); Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS }); });

describe('one event', () => {
  const TITLE = 'Sunday walk along the river', RETRY = 'community-event-detail-retry', SAID = 'community-event-rsvp-error';
  const there = (view: View) => [view.queryByText(TITLE), view.queryByTestId('community-event-rsvp-going')].map(Boolean);

  it('V1 with no signal it stays; then the server refuses it, or it is gone: it goes', async () => {
    for (const status of [403, 404, 410]) {
      const view = await mount();
      const one = reads[ONE];
      await go('CommunityEventDetail', { eventId: EVENT });
      reads[ONE] = throws(NO_SIGNAL);
      await again('communityEvents');
      expect(there(view)).toEqual([true, true]);
      reads[ONE] = throws(refused(status));
      await again('communityEvents');
      expect(there(view)).toEqual([false, false]);
      reads[ONE] = one;
      await view.unmount();
      client.clear();
    }
  });

  it.each([403, 404, 410])('C1 refused (%i), then "Try again" with no signal: the event does not come back', async (status) => {
    const view = await mount();
    await go('CommunityEventDetail', { eventId: EVENT });
    expect(there(view)).toEqual([true, true]);
    reads[ONE] = throws(refused(status));
    await again('communityEvents');
    expect(there(view)).toEqual([false, false]);
    reads[ONE] = throws(NO_SIGNAL);
    await press(view, RETRY);
    expect(there(view)).toEqual([false, false]);
  });

  it('C1 refused (404), the page left, opened again with no signal: the event does not come back', async () => {
    const view = await mount();
    await go('CommunityEventDetail', { eventId: EVENT });
    reads[ONE] = throws(refused(404));
    await again('communityEvents');
    await back();
    reads[ONE] = throws(NO_SIGNAL);
    await go('CommunityEventDetail', { eventId: EVENT });
    await settle(60);
    expect(there(view)).toEqual([false, false]);
  });

  it('V11 the first read finds no signal: "did not load", never "This event is gone"', async () => {
    reads[ONE] = throws(NO_SIGNAL);
    const view = await mount();
    await go('CommunityEventDetail', { eventId: EVENT });
    await settle(60);
    expect([view.queryByText('This event is gone'), view.queryByText('This event did not load. Check your connection and try again.')].map(Boolean)).toEqual([false, true]);
  });

  it('V2 the next person on this phone (the memory is emptied at sign-out) sees nothing of it with no signal', async () => {
    const view = await mount();
    await go('CommunityEventDetail', { eventId: EVENT });
    await back();
    await act(async () => { client.clear(); });
    reads[ONE] = throws(NO_SIGNAL);
    await go('CommunityEventDetail', { eventId: EVENT });
    await settle(60);
    expect(there(view)).toEqual([false, false]);
    expect(view.getByTestId(RETRY)).toBeTruthy();
  });

  it.each(['ios', 'android'])('V3 on %s a refused answer is said once, refused again once more', async (os) => {
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
    const told = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockClear().mockImplementation(() => undefined);
    const view = await mount();
    await go('CommunityEventDetail', { eventId: EVENT });
    for (const times of [1, 2]) {
      await press(view, 'community-event-rsvp-going');
      let line = view.getByTestId(SAID).parent; while (line && !line.props.accessibilityLiveRegion) line = line.parent;
      expect(line?.props.accessibilityLiveRegion).toBe('polite'); // Android reads this one
      expect(told).toHaveBeenCalledTimes(os === 'ios' ? times : 0);
    }
  });
});

describe('Messages', () => {
  const ROW = `dm-row-${WS}:u`, OWN = 'community-dmlist-prereq-retry', LIST = 'community-dmlist-threads-retry';
  const open = async (route: string) => { const view = await mount(); await go(route); if (route === 'CommunitySpaces') await press(view, 'space-tab-dms'); return view; };

  it.each(['CommunityDmList', 'CommunitySpaces'])('C1b %s: /community/me refused (403), then no signal a minute later: the conversations do not come back', async (route) => {
    const view = await open(route);
    expect(await view.findByTestId(ROW)).toBeTruthy();
    reads[ME] = throws(refused(403, 'community.workspace.no_access'));
    await again('community', 'me');
    expect(view.queryByTestId(ROW)).toBeNull();
    reads[ME] = throws(NO_SIGNAL);
    await again('community', 'me');
    expect(view.queryByTestId(ROW)).toBeNull();
  });

  it.each(['CommunityDmList', 'CommunitySpaces'])('C1c %s: the list itself refused, then no signal for both reads: the conversations do not come back', async (route) => {
    const view = await open(route);
    expect(await view.findByTestId(ROW)).toBeTruthy();
    reads[DMS] = throws(refused(403, 'community.workspace.no_access'));
    await again('community', 'dms');
    expect(view.queryByTestId(ROW)).toBeNull();
    reads[DMS] = throws(NO_SIGNAL);
    reads[ME] = throws(NO_SIGNAL);
    await again('community', 'me');
    await press(view, view.queryByTestId(OWN) ? OWN : LIST);
    expect(view.queryByTestId(ROW)).toBeNull();
  });

  it.each(['CommunityDmList', 'CommunitySpaces'])('V4 %s: both reads fail for want of a signal, ten times over, then come back: the rows stand all the time', async (route) => {
    const view = await open(route);
    expect(await view.findByTestId(ROW)).toBeTruthy();
    const [me, dms] = [reads[ME], reads[DMS]];
    for (let minute = 0; minute < 10; minute += 1) {
      reads[ME] = reads[DMS] = throws(NO_SIGNAL);
      await again('community', 'me'); await again('community', 'dms');
      expect(view.queryByTestId(ROW)).toBeTruthy();
    }
    [reads[ME], reads[DMS]] = [me, dms];
    await again('community', 'me'); await again('community', 'dms');
    expect(view.queryByTestId(ROW)).toBeTruthy();
  });

  it.each(['CommunityDmList', 'CommunitySpaces'])('V5 %s: the conversations were never read, no signal, who the person is known or not: "did not load", never "No conversations yet"', async (route) => {
    for (const known of [true, false]) {
      if (known) await act(async () => { client.setQueryData(['community', 'me'], reads[ME](), { updatedAt: 1 }); });
      const [me, dms] = [reads[ME], reads[DMS]];
      reads[ME] = reads[DMS] = throws(NO_SIGNAL);
      const view = await open(route);
      await settle(60);
      expect([known, view.queryByText('No conversations yet'), !!(view.queryByTestId(OWN) ?? view.queryByTestId(LIST))]).toEqual([known, null, true]);
      [reads[ME], reads[DMS]] = [me, dms];
      await view.unmount();
      client.clear();
    }
  });

  it('N1 the first read of the conversations is still out, /community/me has just failed: something says so', async () => {
    await act(async () => { client.setQueryData(['community', 'me'], reads[ME](), { updatedAt: 1 }); });
    reads[ME] = throws(NO_SIGNAL);
    reads[DMS] = () => new Promise(() => undefined);
    const view = await open('CommunityDmList');
    await settle(60);
    const words = view.queryAllByText(/./).map((t) => String(t.props.children)).filter((t) => t !== 'home');
    expect(words.filter((t) => t !== 'Messages' && t !== 'Back')).not.toEqual([]);
  });
});

describe('New message and New post', () => {
  const [BODY, RETRY, SEND] = ['community-composer-body', 'community-composer-retry', 'community-composer-submit'];
  const LINE = 'Community space did not load. Check your connection, then try again.';
  const css = (el: { props: { style?: unknown } }) => StyleSheet.flatten((typeof el.props.style === 'function' ? el.props.style({ pressed: false }) : el.props.style) as never) as Record<string, unknown> | undefined;
  const filled = (view: View) => [...new Set(view.getAllByRole('button').filter((n) => css(n)?.backgroundColor === lightTokens.accent).map((n) => n.props.testID))];

  it.each([['dm', { mode: 'dm', recipientId: '' }], ['post', { mode: 'post' }]])('V7 %s: no signal for ten minutes, back, gone again: the words stay, one line says so, one filled button', async (mode, params) => {
    const view = await mount();
    await go('CommunityComposer', params);
    if (mode === 'post') await fireEvent.changeText(view.getByTestId('community-composer-title'), 'My knee');
    await fireEvent.changeText(await view.findByTestId(BODY), 'My knee feels fine again.');
    const me = reads[ME];
    const now = () => [view.getByTestId(BODY).props.value, view.queryAllByText(LINE).length, view.queryAllByTestId(RETRY).length > 0, filled(view)];
    for (const round of [1, 2]) {
      reads[ME] = throws(NO_SIGNAL);
      for (let minute = 0; minute < 10; minute += 1) await again('community', 'me');
      expect([round, ...now()]).toEqual([round, 'My knee feels fine again.', 1, true, [SEND]]);
      await press(view, SEND); // sent with no signal: refused, the words stay
      expect([round, ...now()]).toEqual([round, 'My knee feels fine again.', 1, true, [SEND]]);
      reads[ME] = me;
      await again('community', 'me');
      expect([round, ...now()]).toEqual([round, 'My knee feels fine again.', 0, false, [SEND]]);
    }
  });

  it('V8 the chat read again fails too (after a send with no signal): the field and the words stay', async () => {
    const view = await mount();
    await go('CommunityComposer', { mode: 'dm', recipientId: '' });
    await fireEvent.changeText(await view.findByTestId(BODY), 'My knee feels fine again.');
    reads[ME] = reads[CHAT] = throws(NO_SIGNAL);
    await again('community');
    expect(view.getByTestId(BODY).props.value).toBe('My knee feels fine again.');
    expect(filled(view)).toEqual([SEND]);
  });

  it('V9 a first read that never comes: the wait, no field, no button', async () => {
    reads[ME] = () => new Promise(() => undefined);
    const view = await mount();
    await go('CommunityComposer', { mode: 'dm', recipientId: '' });
    expect([view.queryByTestId(BODY), view.queryByTestId(SEND), view.queryByTestId(RETRY)]).toEqual([null, null, null]);
    expect(view.getByText('Loading community space\u2026')).toBeTruthy();
  });

  it('V10 the chat is refused while the line of no signal stands: the field closes', async () => {
    const view = await mount();
    await go('CommunityComposer', { mode: 'dm', recipientId: '' });
    await fireEvent.changeText(await view.findByTestId(BODY), 'My knee feels fine again.');
    reads[ME] = throws(NO_SIGNAL);
    await again('community', 'me');
    reads[CHAT] = throws(refused(403, 'community.dm.blocked_by_them'));
    await again('community', 'dm');
    expect([view.queryByTestId(BODY), view.queryByTestId(SEND), view.queryByText(LINE)]).toEqual([null, null, null]);
  });
});
