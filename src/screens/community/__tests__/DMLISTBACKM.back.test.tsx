/**
 * DM-LIST-BACK-M: the client's message list, opened from Community home, has a title and a Back button in every state
 * (loading, both failed reads, empty, the coach alone, the coach and others, a former coach, no coach), in the shared
 * deep bar of the voice note page; Back returns to Community home. Embedded in a tab it draws no bar. The same for the two more
 * pages of this stack that had no Back at all: New message and Classroom.
 * Real: React Navigation (tabs and a native stack), the pages, ThreadHeader, StatusBarBand, communityApi and the
 * react-query hooks. Stood in: HTTP, the theme, icons, storage, realtime, the signed-in person. Fictional people.
 */
import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CommonActions, createNavigationContainerRef, NavigationContainer, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';

const mockGet = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a), post: jest.fn(), patch: jest.fn(), put: jest.fn(), delete: jest.fn() },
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
jest.mock('../../../api/communityRealtime', () => new Proxy({ __esModule: true }, {
  get: (target, key) => (key in target ? target[key as keyof typeof target] : () => () => undefined),
}));
let mockUser: Record<string, unknown> | null = null;
jest.mock('../../../hooks/useCurrentUser', () => ({ ...jest.requireActual('../../../hooks/useCurrentUser'), useCurrentUser: () => mockUser }));

import CommunityClassroomScreen from '../CommunityClassroomScreen';
import CommunityComposerScreen from '../CommunityComposerScreen';
import CommunityDmListScreen from '../CommunityDmListScreen';
import { ThreadHeader } from '../../../components/community';
import { STATUS_BAR_BONE, StatusBarBand } from '../../../components/StatusBarBand';
import { forestPop as fp } from '../../../theme/tokens';

const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const WS = uuid(1);
const CLIENT = uuid(10);
const COACH = uuid(20);
const FORMER = uuid(21);
const MEMBER = uuid(30);
const thread = (other: string) => ({
  thread_id: `${WS}:${other}`, workspace_id: WS, other_user_id: other,
  created_at: '2026-12-01T10:00:00.000Z', last_message_at: '2026-12-20T10:00:00.000Z',
});
const failed = () => Object.assign(new Error('HTTP 503'), { isAxiosError: true, response: { status: 503, data: {} } });
const never = () => new Promise(() => undefined);

type Read = () => unknown;
let me: Read;
let dms: Read;
let classroom: Read;
let messages: Read;
let formerDms: unknown[];

const nav = createNavigationContainerRef<ParamListBase>();
const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();
function CommunityStack() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="CommunityTab">{() => <Text testID="community-home">home</Text>}</Stack.Screen>
      <Stack.Screen name="CommunityDmList" component={CommunityDmListScreen} />
      <Stack.Screen name="CommunityComposer" component={CommunityComposerScreen} />
      <Stack.Screen name="CommunityClassroom" component={CommunityClassroomScreen} />
    </Stack.Navigator>
  );
}
let client: QueryClient;
const mount = () => render(
  <QueryClientProvider client={client}>
    <NavigationContainer ref={nav}>
      <Tab.Navigator initialRouteName="CommunityStack" screenOptions={{ headerShown: false }}>
        <Tab.Screen name="Home">{() => <Text testID="home-tab">home tab</Text>}</Tab.Screen>
        <Tab.Screen name="CommunityStack" component={CommunityStack} />
      </Tab.Navigator>
    </NavigationContainer>
    <StatusBarBand />
  </QueryClientProvider>,
);
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
/** Opened as the client opens it: over Community home. */
const open = async (name: string, params?: object) => {
  const view = await mount();
  await act(async () => { nav.dispatch(CommonActions.navigate(name, params)); });
  await settle();
  return view;
};
type View = Awaited<ReturnType<typeof mount>>;
const routes = () => {
  const tabs = nav.getRootState();
  const tab = tabs.routes[tabs.index ?? 0] as { name: string; state?: { routes: { name: string }[] } };
  return [tab.name, ...(tab.state?.routes ?? []).map((r) => r.name)];
};
const css = (el: { props: { style?: unknown } }) => StyleSheet.flatten(
  (typeof el.props.style === 'function' ? el.props.style({ pressed: false }) : el.props.style) as never,
) as Record<string, unknown>;
const band = (view: View) => css(view.getByTestId('status-bar-band')).backgroundColor;

/** The bar in full: the deep forest band, the title a header, Back a 44 pt button before it, and Back goes to home. */
async function expectBarAndBack(view: View, header: string, title: string) {
  const bar = view.getByTestId(header);
  expect(css(bar).backgroundColor).toBe(fp.deep);
  expect(band(view)).toBe(fp.deep);
  expect(view.getByRole('header', { name: title })).toBeTruthy();
  expect(view.getAllByRole('button')[0].props.testID).toBe(`${header}-back`); // first in reading order
  const back = view.getByLabelText('Back');
  expect(back.props.accessibilityRole).toBe('button');
  expect(css(back)).toMatchObject({ width: 44, height: 44 });
  await fireEvent.press(back);
  await settle();
  expect(routes()).toEqual(['CommunityStack', 'CommunityTab']);
  expect(view.getByTestId('community-home')).toBeTruthy();
  expect(band(view)).toBe(STATUS_BAR_BONE);
}

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  mockUser = { id: CLIENT, role: 'student', name: 'Jordan Lee', firstName: 'Jordan', coach_id: COACH };
  formerDms = [];
  me = () => ({
    feature_flag_state: 'enabled', workspace_id: WS, former_coach_dms: formerDms, membership: null,
    flags: { community_api: true, community_dm: true, community_realtime: true, community_push: true, community_telemetry: true },
    unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 },
  });
  dms = () => ({ threads: [thread(COACH), thread(MEMBER)] });
  classroom = () => ({ posts: [], next_cursor: null });
  messages = () => ({ messages: [], next_cursor: null });
  mockGet.mockReset().mockImplementation(async (url: string) => {
    const key = url.split('?')[0];
    const wrap = async (read: Read) => ({ data: await read(), headers: {} });
    if (key === '/community/me') return wrap(me);
    if (key === '/v1/clients/me/coach') return wrap(() => ({ id: COACH, name: 'Sam Carter' }));
    if (key === `/community/workspaces/${WS}/dms`) return wrap(dms);
    if (key === `/community/workspaces/${WS}/classroom`) return wrap(classroom);
    if (key.endsWith('/messages')) return wrap(messages);
    throw Object.assign(new Error('HTTP 404'), { isAxiosError: true, response: { status: 404, data: { error: 'not_found' } } });
  });
});
afterEach(() => client.clear());

describe('DM-LIST-BACK-M: the message list opened from Community home', () => {
  const states: [string, () => void, (view: View) => unknown][] = [
    ['the community is still loading', () => { me = never; }, (v) => v.getByTestId('community-dmlist-prereq-loading')],
    ['no signal: the community did not load', () => { me = () => { throw failed(); }; }, (v) => v.getByTestId('community-dmlist-prereq-error')],
    ['the conversations are still loading', () => { dms = never; }, (v) => v.getByTestId('community-dmlist-screen')],
    ['the conversations did not load', () => { dms = () => { throw failed(); }; }, (v) => v.getByTestId('community-dmlist-threads-error')],
    ['no thread yet', () => { dms = () => ({ threads: [] }); }, (v) => v.getByTestId('community-dmlist-empty')],
    ['the coach only', () => { dms = () => ({ threads: [thread(COACH)] }); }, (v) => v.getByTestId(`dm-row-${WS}:${COACH}`)],
    ['the coach and others', () => undefined, (v) => v.getByTestId(`dm-row-${WS}:${MEMBER}`)],
    ['a former coach', () => {
      formerDms = [{ coach_user_id: FORMER, coach_display_name: 'Alex Kim', workspace_id: uuid(2) }];
    }, (v) => v.getByText('Alex Kim')],
    ['no coach, no thread', () => { mockUser = { ...mockUser, coach_id: null }; dms = () => ({ threads: [] }); }, (v) => v.getByTestId('community-dmlist-empty')],
  ];
  it.each(states)('B1 %s: "Messages" and Back, and Back returns to Community home', async (_name, arrange, reached) => {
    arrange();
    const view = await open('CommunityDmList');
    expect(reached(view)).toBeTruthy();
    await expectBarAndBack(view, 'community-dmlist-header', 'Messages');
  });

  it('B2 the bar is the shared deep bar, as the voice note page draws it: same green, same Back, same size', async () => {
    const chat = await render(<ThreadHeader tone="deep" title="Messages" onBack={() => undefined} testID="chat" />);
    const wanted = [css(chat.getByTestId('chat')), css(chat.getByText('Messages')), css(chat.getByTestId('chat-back'))];
    await chat.unmount();
    const view = await open('CommunityDmList');
    expect([css(view.getByTestId('community-dmlist-header')), css(view.getByText('Messages')), css(view.getByLabelText('Back'))]).toEqual(wanted);
  });

  it('B3 the bar stays in place from loading to the list: it is the same bar, never drawn again', async () => {
    let answer: (v: unknown) => void = () => undefined;
    const real = me;
    me = () => new Promise((r) => { answer = r; });
    const view = await open('CommunityDmList');
    const before = view.getByTestId('community-dmlist-header');
    await act(async () => { answer(real()); });
    await waitFor(() => expect(view.getByTestId(`dm-row-${WS}:${MEMBER}`)).toBeTruthy());
    expect(view.getByTestId('community-dmlist-header') === before).toBe(true);
    expect(band(view)).toBe(fp.deep);
  });

  it('B4 opened with nothing beneath it, in a fresh app: Back still goes to Community home', async () => {
    const view = await mount();
    await act(async () => {
      nav.dispatch(CommonActions.reset({ index: 0, routes: [{ name: 'CommunityStack', state: { index: 0, routes: [{ name: 'CommunityDmList' }] } }] }));
    });
    await settle();
    expect(routes()).toEqual(['CommunityStack', 'CommunityDmList']);
    await fireEvent.press(view.getByLabelText('Back'));
    await settle();
    expect(routes()[0]).toBe('CommunityStack');
    expect(view.getByTestId('community-home')).toBeTruthy();
  });

  it('B5 embedded in a tab: no bar, no Back, no second title', async () => {
    const view = await render(
      <QueryClientProvider client={client}>
        <NavigationContainer>
          <CommunityDmListScreen embedded workspaceId={WS} />
        </NavigationContainer>
        <StatusBarBand />
      </QueryClientProvider>,
    );
    await settle();
    expect(view.getByTestId(`dm-row-${WS}:${MEMBER}`)).toBeTruthy();
    expect(view.queryByTestId('community-dmlist-header')).toBeNull();
    expect(view.queryByLabelText('Back')).toBeNull();
    expect(view.queryByText('Messages')).toBeNull();
    expect(band(view)).toBe(STATUS_BAR_BONE);
  });
});

describe('DM-LIST-BACK-M: the two more pages of this stack with no Back at all', () => {
  it.each<[string, () => void]>([
    ['ready to write', () => undefined],
    ['still loading', () => { me = never; }],
    ['did not load', () => { me = () => { throw failed(); }; }],
  ])('B6 New message, opened from the empty list, %s: Back returns to the list it came from', async (_name, arrange) => {
    arrange();
    const view = await open('CommunityDmList');
    await act(async () => { nav.dispatch(CommonActions.navigate('CommunityComposer', { mode: 'dm', recipientId: '' })); });
    await settle();
    expect(css(view.getByTestId('community-composer-header')).backgroundColor).toBe(fp.deep);
    expect(band(view)).toBe(fp.deep);
    expect(view.getByRole('header', { name: 'New message' })).toBeTruthy();
    await fireEvent.press(view.getByTestId('community-composer-header-back'));
    await settle();
    expect(routes()).toEqual(['CommunityStack', 'CommunityTab', 'CommunityDmList']);
  });

  it.each<[string, () => void, string]>([
    ['the community is still loading', () => { me = never; }, 'community-classroom-prereq-loading'],
    ['the community did not load', () => { me = () => { throw failed(); }; }, 'community-classroom-prereq-error'],
    ['the lessons are still loading', () => { classroom = never; }, 'community-classroom-loading'],
    ['the lessons did not load', () => { classroom = () => { throw failed(); }; }, 'community-classroom-error'],
    ['no lessons yet', () => undefined, 'community-classroom-empty'],
  ])('B7 Classroom, %s: Back returns to Community home', async (_name, arrange, reached) => {
    arrange();
    const view = await open('CommunityClassroom');
    expect(view.getByTestId(reached)).toBeTruthy();
    await expectBarAndBack(view, 'community-classroom-header', 'Classroom');
  });
});
