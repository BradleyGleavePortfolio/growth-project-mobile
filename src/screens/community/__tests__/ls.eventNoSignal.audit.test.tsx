/**
 * LS seat, round 1 on growth-project-mobile#1174: one event with no signal, and what an iPhone's reader hears there.
 * Real: React Navigation, the page, its hooks, the app's own rules for reading again. Stood in: HTTP and the rest that
 * communityPagesStyleC stands in for.
 */
import React from 'react';
import { AccessibilityInfo, Text } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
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

import CommunityEventDetailScreen from '../CommunityEventDetailScreen';
import { StatusBarBand } from '../../../components/StatusBarBand';

jest.setTimeout(60_000); // the first page of a run loads every module

const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const WS = uuid(1);
const ME = mockUser.id;
const COACH = mockUser.coach_id;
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
      <Stack.Screen name="CommunityEventDetail" component={CommunityEventDetailScreen} />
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


const offline = () => Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' });
const ONE = `/community/events/${uuid(62)}`;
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

const open = async () => { reads[ONE] = () => event(); const view = await mount(); await go('CommunityEventDetail', { eventId: uuid(62) }); await view.findByText('Sunday walk along the river'); return view; };
it('E-A1 no signal: Going is refused, and six seconds later the sentence, the event and its buttons still stand there', async () => {
  const view = await open();
  reads[ONE] = () => { throw offline(); };
  mockPost.mockImplementation(async () => { throw offline(); });
  await fireEvent.press(view.getByTestId('community-event-rsvp-going'));
  await view.findByTestId('community-event-rsvp-error');
  const refused = { sentence: 'Check your connection and try again.', title: true, gonePage: false, buttons: ['going', 'maybe', 'declined'] };
  expect(say(view)).toEqual(refused);
  await settle(6000); // the read after the answer is tried three times, as the app does, and fails
  expect(say(view)).toEqual(refused);
});
it('E-A2 an answer that is saved, then no signal for the read after it: the event still stands there', async () => {
  const view = await open();
  reads[ONE] = () => { throw offline(); };
  mockPost.mockImplementation(async () => ({ data: { rsvp: { event_id: uuid(62), user_id: ME, status: 'going', created_at: AT, updated_at: AT } } }));
  await fireEvent.press(view.getByTestId('community-event-rsvp-going'));
  await settle(6000);
  expect(say(view)).toMatchObject({ title: true, gonePage: false });
  expect(view.getByText('You\u2019re going')).toBeTruthy();
});
it.each([403, 404, 410])('E-A3 an event that the server no longer gives (%i) leaves the page, as today', async (status) => {
  const view = await open();
  reads[ONE] = () => { throw failed(status); };
  mockPost.mockImplementation(async () => { throw failed(status); });
  await fireEvent.press(view.getByTestId('community-event-rsvp-going'));
  await settle(6000);
  expect(say(view)).toMatchObject({ title: false, gonePage: true });
});
it('E-A4 while the event loads an iPhone\'s reader has something to stop at that says so', async () => {
  reads[ONE] = () => never();
  const view = await mount(); await go('CommunityEventDetail', { eventId: uuid(62) });
  const inside = (el: Element): Element[] => [el, ...el.children.flatMap((c) => (typeof c === 'string' ? [] : inside(c as Element)))];
  expect(inside(view.getByTestId('community-event-detail-loading')).filter((n) => n.props.accessible && !n.props.accessibilityElementsHidden).map((n) => n.props.accessibilityLabel)).toContain('Loading event');
});
it('E-A5 a refused answer is said on an iPhone, which reads no live region', async () => {
  const told = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  const view = await open();
  mockPost.mockImplementation(async () => { throw offline(); });
  await fireEvent.press(view.getByTestId('community-event-rsvp-going'));
  await view.findByTestId('community-event-rsvp-error');
  expect(told).toHaveBeenCalledWith('Check your connection and try again.');
});
// Green at the reviewed head: no other test holds it (a refused Withdraw with no sentence stayed green in every suite).
it('E-G1 going, then Withdraw is refused: still going, and the sentence stands between the tick and the two buttons', async () => {
  reads[ONE] = () => event({ viewer_rsvp_status: 'going' });
  const view = await mount(); await go('CommunityEventDetail', { eventId: uuid(62) });
  mockPost.mockImplementation(async () => { throw failed(503); });
  await fireEvent.press(await view.findByTestId('community-event-rsvp-declined'));
  expect(await view.findByTestId('community-event-rsvp-error')).toHaveTextContent(/could not be confirmed/);
  expect(view.getByTestId('community-event-rsvp-going-state')).toBeTruthy();
  expect(say(view).buttons).toEqual(['maybe', 'declined']);
});
