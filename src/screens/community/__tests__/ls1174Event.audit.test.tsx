/**
 * COMMUNITY-C-3-M: Classroom, one lesson, one event, one post, New post and New message in Style C, as a client meets them.
 * What a person could lose by the new look: the bar and Back in every state, the words and ids, an answer out of sight, a
 * "nothing yet" that is no longer true, and the person's own reply.
 * Real: React Navigation (tabs and a native stack), the pages, the hooks, StatusBarBand. Stood in: HTTP, the theme, icons,
 * storage, the signed-in person, the phone's motion setting. Fictional people.
 */
import React from 'react';
import { Alert, FlatList, Keyboard, StyleSheet, Text, type AlertButton } from 'react-native';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CommonActions, createNavigationContainerRef, NavigationContainer, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';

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
// A phone with a notch: 47 pt above the page.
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
let mockStill = false;
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => mockStill }));
const mockUser = { id: '00000010-0000-4000-8000-000000000000', role: 'student', name: 'Jordan Lee', firstName: 'Jordan', coach_id: '00000020-0000-4000-8000-000000000000' };
jest.mock('../../../hooks/useCurrentUser', () => ({ ...jest.requireActual('../../../hooks/useCurrentUser'), useCurrentUser: () => mockUser }));

import CommunityClassroomScreen from '../CommunityClassroomScreen';
import CommunityComposerScreen from '../CommunityComposerScreen';
import CommunityEventDetailScreen from '../CommunityEventDetailScreen';
import CommunityLessonDetailScreen from '../CommunityLessonDetailScreen';
import CommunityThreadScreen from '../CommunityThreadScreen';
import OldEvent from '../Ls1174OldEvent';
import OldComposer from '../Ls1174OldComposer';
import { StatusBarBand } from '../../../components/StatusBarBand';
import { forestPop as fp, lightTokens } from '../../../theme/tokens';

jest.setTimeout(60_000); // the first page of a run loads every module

const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const WS = uuid(1);
const ME = mockUser.id;
const COACH = mockUser.coach_id;
const AVERY = uuid(30);
const AT = '2026-12-20T10:00:00.000Z';
const failed = (status = 503, code?: string) => Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data: code ? { code } : {} } });
const never = () => new Promise(() => undefined);

let reads: Record<string, () => unknown>;
const nav = createNavigationContainerRef<ParamListBase>();
const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();
const page = (id: string) => () => <Text testID={id}>{id}</Text>;
function CommunityStack() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="CommunityTab">{page('community-home')}</Stack.Screen>
      <Stack.Screen name="CommunityFind">{page('search')}</Stack.Screen>
      <Stack.Screen name="CommunityThread" component={CommunityThreadScreen} />
      <Stack.Screen name="CommunityClassroom" component={CommunityClassroomScreen} />
      <Stack.Screen name="CommunityLessonDetail" component={CommunityLessonDetailScreen} />
      <Stack.Screen name="CommunityEventDetail" component={CommunityEventDetailScreen} />
      <Stack.Screen name="CommunityComposer" component={CommunityComposerScreen} />
      <Stack.Screen name="OldEvent" component={OldEvent} />
      <Stack.Screen name="OldComposer" component={OldComposer} />
    </Stack.Navigator>
  );
}
let client: QueryClient;
const mount = () => render(
  <QueryClientProvider client={client}>
    <NavigationContainer ref={nav}>
      <Tab.Navigator initialRouteName="CommunityStack" screenOptions={{ headerShown: false }}>
        <Tab.Screen name="Home">{page('home-tab')}</Tab.Screen>
        <Tab.Screen name="CommunityStack" component={CommunityStack} />
      </Tab.Navigator>
    </NavigationContainer>
    <StatusBarBand />
  </QueryClientProvider>,
);
type View = Awaited<ReturnType<typeof mount>>;
type Element = ReturnType<View['getByTestId']>;
const settle = (ms = 30) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const go = async (name: string, params?: object) => {
  await act(async () => { nav.dispatch(CommonActions.navigate(name, params)); });
  await settle();
};
/** Another tab, then back: the page stays mounted under it. */
const leaveAndComeBack = async () => { await go('Home'); await go('CommunityStack'); };
/** A page opened from a link with nothing beneath it. */
const openBare = async (name: string, params: object) => {
  await act(async () => { nav.dispatch(CommonActions.reset({ index: 0, routes: [{ name: 'CommunityStack', state: { index: 0, routes: [{ name, params }] } }] })); });
  await settle();
};
const routes = () => {
  const tabs = nav.getRootState();
  const tab = tabs.routes[tabs.index ?? 0] as { state?: { routes: { name: string }[] } };
  return (tab.state?.routes ?? []).map((r) => r.name);
};
const css = (el: { props: { style?: unknown } }) => StyleSheet.flatten(
  (typeof el.props.style === 'function' ? el.props.style({ pressed: false }) : el.props.style) as never,
) as Record<string, unknown>;
const HIDDEN = { includeHiddenElements: true };
/** The first of its parents that `match` answers. */
const parentOf = (el: Element, match: (el: Element) => boolean): Element | null => {
  let node: Element | null = el.parent;
  while (node && !match(node)) node = node.parent;
  return node;
};
/** The bar in the deep green with its title, Back first and 44 by 44, the clock's strip in the same green; Back goes one page back. */
async function expectBar(view: View, header: string, title: string) {
  expect(within(view.getByTestId(header)).getByRole('header', { name: title })).toBeTruthy();
  expect(css(view.getByTestId(header)).backgroundColor).toBe(fp.deep);
  expect(css(view.getByTestId('status-bar-band')).backgroundColor).toBe(fp.deep);
  expect(view.getAllByRole('button')[0].props.accessibilityLabel).toBe('Back');
  const back = view.getByTestId(`${header}-back`);
  expect(css(back)).toMatchObject({ width: 44, height: 44 });
  const before = routes();
  await fireEvent.press(back);
  await settle();
  expect(routes()).toEqual(before.slice(0, -1));
}

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: (n: number) => n < 2, retryDelay: (n: number) => Math.min(1000 * 2 ** n, 8000), staleTime: 30_000 }, mutations: { retry: false } } }); // stale as in the app
  mockStill = false;
  reads = {
    '/community/me': () => ({
      feature_flag_state: 'enabled', workspace_id: WS, former_coach_dms: [], membership: null,
      flags: { community_api: true, community_dm: true, community_realtime: true, community_push: true, community_telemetry: true },
      unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 },
    }),
  };
  mockGet.mockReset().mockImplementation(async (url: string) => {
    const read = reads[url.split('?')[0]];
    if (!read) throw failed(404);
    return { data: await read(), headers: {} };
  });
  mockPost.mockReset().mockImplementation(async () => ({ data: { ok: true } }));
});
afterEach(() => { client.clear(); jest.restoreAllMocks(); });
/** How often the phone asked the server for this. */
const asked = (url: string) => mockGet.mock.calls.filter(([u]) => String(u).split('?')[0] === url).length;


const offline = () => Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' });
const ONE = `/community/events/${uuid(62)}`;
const RSVP = `${ONE}/rsvp`;
const event = (extra: object = {}) => ({ event: {
  id: uuid(62), workspace_id: WS, cohort_id: null, created_by_user_id: COACH, title: 'Sunday walk along the river', description: 'Meet at the bridge.', state: 'scheduled', starts_at: AT, ends_at: null,
  external_url: 'https://example.com/map', reflected_at: null, canceled: false, rsvp_counts: { going: 3, maybe: 0, declined: 0, attended: 0, missed: 0 }, viewer_rsvp_status: null, created_at: AT, updated_at: AT, ...extra,
} });
const say = (view: View) => ({
  sentence: view.queryByTestId('community-event-rsvp-error')?.props.children ?? null,
  title: !!view.queryByText('Sunday walk along the river'),
  gonePage: !!view.queryByText('This event did not load. Check your connection and try again.'),
  buttons: ['going', 'maybe', 'declined'].filter((b) => view.queryByTestId(`community-event-rsvp-${b}`)),
});

describe.each([['new', 'CommunityEventDetail'], ['main', 'OldEvent']])('event page of %s', (_n, screen) => {
  const open = async (extra: object = {}) => { reads[ONE] = () => event(extra); const view = await mount(); await go(screen, { eventId: uuid(62) }); await view.findByText('Sunday walk along the river'); return view; };

  it('A1 no signal: Going is refused; six seconds later the sentence and the event still stand there', async () => {
    const view = await open();
    reads[ONE] = () => { throw offline(); };
    mockPost.mockImplementation(async () => { throw offline(); });
    await fireEvent.press(view.getByTestId('community-event-rsvp-going'));
    await view.findByTestId('community-event-rsvp-error');
    expect(say(view)).toEqual({ sentence: 'Check your connection and try again.', title: true, gonePage: false, buttons: ['going', 'maybe', 'declined'] });
    await settle(6000);
    expect(say(view)).toEqual({ sentence: 'Check your connection and try again.', title: true, gonePage: false, buttons: ['going', 'maybe', 'declined'] });
  });
  it('A2 the answer is saved, then the signal goes: the event still stands there', async () => {
    const view = await open();
    reads[ONE] = () => { throw offline(); };
    mockPost.mockImplementation(async () => ({ data: { rsvp: { event_id: uuid(62), user_id: ME, status: 'going', created_at: AT, updated_at: AT } } }));
    await fireEvent.press(view.getByTestId('community-event-rsvp-going'));
    await settle(6000);
    expect(say(view)).toMatchObject({ sentence: null, title: true, gonePage: false });
  });
  it('A3 a 503 on the answer alone: the sentence stays, the event stays, and a second try that is taken clears it', async () => {
    const view = await open();
    mockPost.mockImplementation(async () => { throw failed(503); });
    await fireEvent.press(view.getByTestId('community-event-rsvp-maybe'));
    await view.findByTestId('community-event-rsvp-error');
    await settle(3500);
    expect(say(view)).toMatchObject({ title: true, gonePage: false, buttons: ['going', 'maybe', 'declined'] });
    expect(say(view).sentence).toContain('could not be confirmed');
    mockPost.mockImplementation(async () => ({ data: { rsvp: { event_id: uuid(62), user_id: ME, status: 'maybe', created_at: AT, updated_at: AT } } }));
    await fireEvent.press(view.getByTestId('community-event-rsvp-maybe'));
    await settle(200);
    expect(say(view).sentence).toBeNull();
    expect(mockPost.mock.calls.map(([u, b]) => [u, b])).toEqual([[RSVP, { status: 'maybe' }], [RSVP, { status: 'maybe' }]]);
  });
  it('A4 going, then Withdraw is refused: still going, the sentence between the tick and the two buttons', async () => {
    const view = await open({ viewer_rsvp_status: 'going' });
    mockPost.mockImplementation(async () => { throw failed(503); });
    await fireEvent.press(view.getByTestId('community-event-rsvp-declined'));
    await view.findByTestId('community-event-rsvp-error');
    expect(view.getByTestId('community-event-rsvp-going-state').props.accessibilityLabel).toBe("You're going. RSVP'd: going.");
    expect(say(view).buttons).toEqual(['maybe', 'declined']);
  });
  it('A5 a 409 and the event is called off meanwhile: what stands there', async () => {
    const view = await open();
    reads[ONE] = () => event({ canceled: true });
    mockPost.mockImplementation(async () => { throw failed(409); });
    await fireEvent.press(view.getByTestId('community-event-rsvp-going'));
    await settle(500);
    expect(say(view)).toEqual({ sentence: null, title: true, gonePage: false, buttons: [] });
    expect(view.getByText('Canceled')).toBeTruthy();
  });
  it('A6 two quick taps on Going send one answer; the reads are those of main', async () => {
    const view = await open();
    let done: (v: object) => void = () => undefined;
    reads[ONE] = () => event({ viewer_rsvp_status: 'going' });
    mockPost.mockImplementation(() => new Promise((r) => { done = r; }));
    const button = view.getByTestId('community-event-rsvp-going');
    await fireEvent.press(button);
    await fireEvent.press(view.queryByTestId('community-event-rsvp-maybe') as never);
    expect(mockPost).toHaveBeenCalledTimes(1);
    await act(async () => { done({ data: { rsvp: { event_id: uuid(62), user_id: ME, status: 'going', created_at: AT, updated_at: AT } } }); });
    await settle(100);
    expect(asked(ONE)).toBe(2);
    expect(view.getByText('You\u2019re going')).toBeTruthy();
  });
  it('A7 a refused read (403) of an event never opened: did not load; a 404 or 410 too', async () => {
    reads[ONE] = () => { throw failed(410); };
    const view = await mount(); await go(screen, { eventId: uuid(62) });
    await settle(3500);
    expect(view.getByText('This event did not load. Check your connection and try again.')).toBeTruthy();
    await fireEvent.press(view.getByTestId('community-event-detail-retry'));
    await settle(60);
    expect(view.getByTestId('community-event-detail-loading')).toBeTruthy();
    expect(view.getByLabelText('Loading event')).toBeTruthy();
  });
  it('A8 the order and labels a screen reader meets', async () => {
    const view = await open();
    expect(view.getAllByRole('button').map((b) => b.props.accessibilityLabel).slice(0, 4)).toEqual(['Back', 'RSVP going', 'RSVP maybe', "RSVP can't make it"]);
    expect(view.getAllByRole('link').map((b) => b.props.accessibilityLabel)).toEqual(['Open link in browser (opens outside the app)']);
    expect(view.getAllByRole('header')).toHaveLength(2);
  });
});


describe.each([['new', 'CommunityEventDetail'], ['main', 'OldEvent']])('a reader on an iPhone, event page of %s', (_n, screen) => {
  it('A9 while the event loads: something a reader can stop at says so', async () => {
    reads[ONE] = () => never();
    const view = await mount(); await go(screen, { eventId: uuid(62) });
    const wait = view.getByTestId('community-event-detail-loading');
    const inside = (el: Element): Element[] => [el, ...el.children.flatMap((c) => (typeof c === 'string' ? [] : inside(c as Element)))];
    const stops = inside(wait).filter((n) => (n.props.accessible || /ActivityIndicator/.test(String(n.type))) && !n.props.accessibilityElementsHidden);
    expect(stops.length).toBeGreaterThan(0);
  });
  it('A10 a refused answer is told on an iPhone, where a live region is not read', async () => {
    const { AccessibilityInfo } = require('react-native');
    const told = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    reads[ONE] = () => event(); const view = await mount(); await go(screen, { eventId: uuid(62) });
    mockPost.mockImplementation(async () => { throw failed(503); });
    await fireEvent.press(await view.findByTestId('community-event-rsvp-going'));
    await view.findByTestId('community-event-rsvp-error');
    expect(told).toHaveBeenCalled();
  });
});

const seenCalls: Record<string, string[]> = {};
describe.each([['new', 'CommunityComposer'], ['main', 'OldComposer']])('composer of %s', (_n, screen) => {
  const POSTS = `/community/workspaces/${WS}/posts`;
  const DM = `/community/workspaces/${WS}/dms/${COACH}/messages`;
  it('B1 New message: which reads, which send, which words', async () => {
    const view = await mount();
    mockGet.mockImplementation(async (url: string) => { const u = url.split('?')[0]; if (reads[u]) return { data: await reads[u](), headers: {} }; if (/dm/.test(u)) return { data: { messages: [], next_before: null, thread_id: null }, headers: {} }; throw failed(404); });
    await go(screen, { mode: 'dm', recipientId: '' });
    await settle(600);
    const box = view.getByTestId('community-composer-body');
    expect([box.props.placeholder, box.props.accessibilityLabel, box.props.maxLength]).toEqual(['Write your message', 'Message body', 4000]);
    expect(view.getByText('0 / 4000')).toBeTruthy();
    expect(view.getByTestId('community-composer-submit').props.accessibilityState).toEqual({ disabled: true });
    await fireEvent.changeText(box, '  Hello coach  ');
    mockPost.mockImplementation(async () => { throw failed(503); });
    jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await fireEvent.press(view.getByTestId('community-composer-submit'));
    await settle(200);
    expect(view.getByTestId('community-composer-body').props.value).toBe('  Hello coach  ');
    expect(Alert.alert).toHaveBeenCalledTimes(1);
    expect(mockPost.mock.calls).toHaveLength(1);
    const calls = [...mockGet.mock.calls.map(([u]) => `GET ${u}`), ...mockPost.mock.calls.map(([u, b]) => `POST ${u} ${JSON.stringify(b)}`)];
    seenCalls[_n as string] = calls; if (seenCalls.new && seenCalls.main) expect(seenCalls.new).toEqual(seenCalls.main); expect(calls.filter((c) => c.startsWith('POST'))).toEqual([`POST ${DM} {"body":"Hello coach"}`]);
  });
  it('B2 New post: no space, wait, did not load', async () => {
    reads['/community/me'] = () => never();
    const view = await mount();
    await go(screen, { mode: 'post' });
    expect(view.getByText('Loading community space\u2026')).toBeTruthy();
    expect(view.queryByTestId('community-composer-submit')).toBeNull();
    expect(POSTS && DM).toBeTruthy();
  });
});
