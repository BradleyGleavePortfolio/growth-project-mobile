/**
 * COMMUNITY-C-M: a client in a space chat has a Back (DECISION 7961868379 on m#1132: no Back, no tab bar and no row for
 * Community home). First in the bar, 44 pt, one page back in the Community stack; with nothing beneath it, Community home.
 * The space list button and the coach's bar stay as they were, and the space's name still takes whole words.
 * The same Back on the three pages of this stack that had none (the routes table of m#1132): one lesson, one challenge and
 * one event, in every state, under the shared deep bar.
 * Real: React Navigation (tabs and a native stack), the pages, the hooks, StatusBarBand. Stood in: HTTP, the theme, icons,
 * storage, realtime, the signed-in person. Fictional people.
 */
import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CommonActions, createNavigationContainerRef, NavigationContainer, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';

const mockGet = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a), post: jest.fn(async () => ({ data: { ok: true } })), patch: jest.fn(), put: jest.fn(), delete: jest.fn() },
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
const mockWindow = { width: 390, height: 844, scale: 3, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));
const mockUser = { id: '00000010-0000-4000-8000-000000000000', role: 'student', name: 'Jordan Lee', firstName: 'Jordan', coach_id: '00000020-0000-4000-8000-000000000000' };
jest.mock('../../../hooks/useCurrentUser', () => ({ ...jest.requireActual('../../../hooks/useCurrentUser'), useCurrentUser: () => mockUser }));

import CommunityChallengeDetailScreen from '../CommunityChallengeDetailScreen';
import CommunityEventDetailScreen from '../CommunityEventDetailScreen';
import CommunityLessonDetailScreen from '../CommunityLessonDetailScreen';
import CommunitySpaceChatScreen from '../CommunitySpaceChatScreen';
import { STATUS_BAR_BONE, StatusBarBand } from '../../../components/StatusBarBand';
import { forestPop as fp } from '../../../theme/tokens';

jest.setTimeout(60_000); // the first page of a run loads every module

const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const WS = uuid(1);
const COACH = mockUser.coach_id;
const SPACE = uuid(40);
const space = (extra: object = {}) => ({
  id: SPACE, workspace_id: WS, name: 'Everyone', description: null, is_default: true, kind: 'default', visibility: 'clients',
  posting_policy: 'all', replies_enabled: true, member_count: 24, my_role: 'client', status: 'active', left_at: null, ...extra,
});
const message = {
  id: uuid(50), cohort_id: SPACE, sender_user_id: COACH, body: 'Week 3 starts Monday.', kind: 'text', created_at: '2026-12-20T10:00:00.000Z',
  updated_at: '2026-12-20T10:00:00.000Z', edited: false, deleted: false, parent_message_id: null, voice_note: null,
  sender: { id: COACH, name: 'Sam Carter', avatar_url: null, is_coach: true },
};
const failed = (status = 503) => Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data: {} } });
const never = () => new Promise(() => undefined);

type Read = () => unknown;
let reads: Record<string, Read>;

const nav = createNavigationContainerRef<ParamListBase>();
const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();
const page = (id: string) => () => <Text testID={id}>{id}</Text>;
function CommunityStack() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="CommunityTab">{page('community-home')}</Stack.Screen>
      <Stack.Screen name="CommunityFind">{page('search')}</Stack.Screen>
      <Stack.Screen name="CommunitySpaceChat" component={CommunitySpaceChatScreen} />
      <Stack.Screen name="CommunityClassroom">{page('classroom')}</Stack.Screen>
      <Stack.Screen name="CommunityLessonDetail" component={CommunityLessonDetailScreen} />
      <Stack.Screen name="CommunityChallengeDetail" component={CommunityChallengeDetailScreen} />
      <Stack.Screen name="CommunityEventDetail" component={CommunityEventDetailScreen} />
    </Stack.Navigator>
  );
}
function CoachStack() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="CoachCommunityHome">{page('coach-home')}</Stack.Screen>
      <Stack.Screen name="CoachCommunityCohortDetail">{page('space-settings')}</Stack.Screen>
      <Stack.Screen name="CommunitySpaceChat" component={CommunitySpaceChatScreen} />
    </Stack.Navigator>
  );
}
let client: QueryClient;
const mount = (Community: () => React.ReactElement = CommunityStack) => render(
  <QueryClientProvider client={client}>
    <NavigationContainer ref={nav}>
      <Tab.Navigator initialRouteName="CommunityStack" screenOptions={{ headerShown: false }}>
        <Tab.Screen name="Home">{page('home-tab')}</Tab.Screen>
        <Tab.Screen name="CommunityStack" component={Community} />
      </Tab.Navigator>
    </NavigationContainer>
    <StatusBarBand />
  </QueryClientProvider>,
);
/** An answer held back until it is let go. */
const held = () => {
  let open: () => void = () => undefined;
  const until = new Promise<void>((resolve) => { open = resolve; });
  return { until, letGo: async () => { open(); await settle(); } };
};
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
const go = async (name: string, params?: object) => {
  await act(async () => { nav.dispatch(CommonActions.navigate(name, params)); });
  await settle();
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
/** Back is the first button of the page, 44 by 44, on the green; a tap lands on `lands`. */
async function expectBack(view: View, lands: string[], reached: string) {
  expect(band(view)).toBe(fp.deep);
  const back = view.getByLabelText('Back');
  expect(back.props.accessibilityRole).toBe('button');
  expect(css(back)).toMatchObject({ width: 44, height: 44 });
  expect(view.getAllByRole('button')[0].props.accessibilityLabel).toBe('Back');
  await fireEvent.press(back);
  await settle();
  expect(routes()).toEqual(['CommunityStack', ...lands]);
  expect(view.getByTestId(reached)).toBeTruthy();
  expect(band(view)).toBe(STATUS_BAR_BONE);
}

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  reads = {
    '/community/me': () => ({
      feature_flag_state: 'enabled', workspace_id: WS, former_coach_dms: [], membership: null,
      flags: { community_api: true, community_dm: true, community_realtime: true, community_push: true, community_telemetry: true },
      unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 },
    }),
    '/community/cohorts': () => ({ feature_flag_state: 'enabled', cohorts: [space()] }),
    [`/community/cohorts/${SPACE}/messages`]: () => ({ messages: [message], next_before: null }),
    [`/community/cohorts/${SPACE}/read`]: () => ({ last_read_at: null, last_read_message_id: null }),
  };
  mockGet.mockReset().mockImplementation(async (url: string) => {
    const read = reads[url.split('?')[0]];
    if (!read) throw failed(404);
    return { data: await read(), headers: {} };
  });
});
afterEach(() => client.clear());

describe('COMMUNITY-C-M A: a client in a space chat has a Back', () => {
  const MESSAGES = `/community/cohorts/${SPACE}/messages`;
  it.each<[string, () => void, string]>([
    ['with messages', () => undefined, 'space-chat-list'],
    ['a new space, no message yet', () => { reads[MESSAGES] = () => ({ messages: [], next_before: null }); }, 'space-chat-empty'],
    ['Announcements, only the coach posts', () => { reads['/community/cohorts'] = () => ({ feature_flag_state: 'enabled', cohorts: [space({ kind: 'announcement', name: 'Announcements', posting_policy: 'coach' })] }); }, 'space-chat-hint'],
    ['still loading', () => { reads[MESSAGES] = never; }, 'space-chat-loading'],
    ['the messages did not load', () => { reads[MESSAGES] = () => { throw failed(); }; }, 'space-chat-error'],
    ['the space list did not load', () => { reads['/community/cohorts'] = () => { throw failed(); }; }, 'space-chat-error'],
    ['closed to this person', () => { reads[MESSAGES] = () => { throw failed(403); }; }, 'space-chat-no-access'],
    ['a space this person left', () => { reads['/community/cohorts'] = () => ({ feature_flag_state: 'enabled', cohorts: [space({ left_at: '2026-12-01T10:00:00.000Z' })] }); }, 'space-chat-left'],
  ])('A1 %s: Back returns to Community home', async (_name, arrange, reached) => {
    arrange();
    const view = await mount();
    await go('CommunitySpaceChat', { cohortId: SPACE });
    expect(await view.findByTestId(reached, {}, { timeout: 20_000 })).toBeTruthy();
    await expectBack(view, ['CommunityTab'], 'community-home');
  });

  it('A2 opened from a search result: Back returns to the results', async () => {
    const view = await mount();
    await go('CommunityFind');
    await go('CommunitySpaceChat', { cohortId: SPACE });
    await expectBack(view, ['CommunityTab', 'CommunityFind'], 'search');
  });

  it('A3 opened with nothing beneath it: Back goes to Community home, not to the last tab', async () => {
    const view = await mount();
    await act(async () => {
      nav.dispatch(CommonActions.reset({ index: 0, routes: [{ name: 'CommunityStack', state: { index: 0, routes: [{ name: 'CommunitySpaceChat', params: { cohortId: SPACE } }] } }] }));
    });
    await settle();
    await fireEvent.press(view.getByLabelText('Back'));
    await settle();
    expect(routes()).toEqual(['CommunityStack', 'CommunityTab']);
    expect(view.getByTestId('community-home')).toBeTruthy();
  });

  it.each([['from Community home', [] as string[]], ['from a search result', ['CommunityFind']]])('A4 two quick taps on Back, %s: one page back, never out of Community', async (_name, over) => {
    const view = await mount();
    for (const name of over) await go(name);
    await go('CommunitySpaceChat', { cohortId: SPACE });
    const back = view.getByLabelText('Back');
    await act(async () => { back.props.onClick?.({ stopPropagation: () => undefined }); back.props.onClick?.({ stopPropagation: () => undefined }); });
    await settle();
    expect(routes()).toEqual(['CommunityStack', 'CommunityTab', ...over]);
  });

  it('A5 the space list button is still there, right after Back, and opens the list', async () => {
    const view = await mount();
    await go('CommunitySpaceChat', { cohortId: SPACE });
    expect(view.getAllByRole('button').slice(0, 2).map((b) => b.props.accessibilityLabel)).toEqual(['Back', 'Open space list']);
    await fireEvent.press(view.getByLabelText('Open space list'));
    expect(view.getByTestId('space-list')).toBeTruthy();
  });

  it('A9 the space list button keeps its place in every state: the bell has its 44 pt beside it before it comes, and when it never does', async () => {
    /** The 44 pt places between the button and the end of the bar, each held by a view of its own. */
    const after = (view: View) => {
      let node = view.getByTestId('space-list-open');
      while (node.parent && node.parent.children.length === 1) node = node.parent;
      const row = node.parent!.children as (typeof node)[];
      return row.slice(row.indexOf(node) + 1).map((place) => css(place).width);
    };
    const messages = held();
    reads[MESSAGES] = async () => { await messages.until; return { messages: [message], next_before: null }; };
    const view = await mount();
    await go('CommunitySpaceChat', { cohortId: SPACE });
    expect(view.queryByTestId('space-chat-bell')).toBeNull();
    expect(after(view)).toEqual([44, 44]);
    await messages.letGo();
    expect(view.getByTestId('space-chat-bell')).toBeTruthy();
    expect(after(view)).toEqual([44, 44]);
    await view.unmount();
    client.clear();
    reads['/community/cohorts'] = () => ({ feature_flag_state: 'enabled', cohorts: [space({ left_at: '2026-12-01T10:00:00.000Z' })] });
    const left = await mount();
    await go('CommunitySpaceChat', { cohortId: SPACE });
    expect(left.queryByTestId('space-chat-bell')).toBeNull();
    expect(after(left)).toEqual([44, 44]);
  });

  it('A6 the coach\'s bar is as it was: Open space list first, no second Back', async () => {
    const view = await mount(CoachStack);
    await go('CommunitySpaceChat', { cohortId: SPACE });
    expect(view.queryByLabelText('Back')).toBeNull();
    await fireEvent.press(view.getByLabelText('Open space list'));
    await settle();
    expect(routes()).toEqual(['CommunityStack', 'CoachCommunityHome']);
  });
});

describe('COMMUNITY-C-M A: the space\'s name beside Back takes whole words', () => {
  // The widths of the longest word (or the longest pair that shares a line) in Inter SemiBold, in em, from the app's own font file.
  const names: [string, number][] = [['Announcements', 7.955], ['Everyone', 4.56], ['Weekly accountability', 6.877], ['Spring 8-week program', 7.11]];
  /** The name as drawn, and the room the bar leaves it: the page less the bar's 6 pt sides, four 44 pt buttons, 8 pt of gaps and the hash. */
  const drawn = async (name: string, width: number, fontScale: number) => {
    client.clear();
    Object.assign(mockWindow, { width, fontScale });
    reads['/community/cohorts'] = () => ({ feature_flag_state: 'enabled', cohorts: [space({ name })] });
    const view = await mount();
    await go('CommunitySpaceChat', { cohortId: SPACE });
    expect(view.getByLabelText('Back')).toBeTruthy();
    const size = css(await view.findByText(name)).fontSize as number;
    const hash = view.queryByTestId('space-chat-hash', { includeHiddenElements: true });
    const { fontSize: members, lineHeight } = css(view.getByText('24 members')) as { fontSize: number; lineHeight: number };
    await view.unmount();
    return { size, members, lineHeight, room: width - 12 - 4 * 44 - 8 - (hash ? 20 : 0) };
  };
  afterEach(() => { Object.assign(mockWindow, { width: 390, fontScale: 1 }); });

  it.each([[320, 1], [320, 1.3], [320, 3.1], [360, 1], [360, 1.3], [360, 2], [390, 1], [390, 1.3], [390, 3.1]])('A7 %d wide, text at %d: no word is broken, nothing is cut', async (width, scale) => {
    for (const [name, em] of names) {
      const { size, room } = await drawn(name, width, scale);
      expect(size * scale * em).toBeLessThanOrEqual(room);
      expect(size * scale).toBeGreaterThanOrEqual(15); // still a title
    }
  });
  it('A8 where there is room the name keeps its 19 pt', async () => {
    for (const [name] of names) expect((await drawn(name, 390, 1)).size).toBe(19);
  });
  it.each([[320, 1], [320, 1.3], [320, 3.1], [375, 2.35], [390, 1], [390, 2], [390, 3.1]])('A10 %d wide, text at %d: the member line is never larger than the name, and is 13 pt where it always was', async (width, scale) => {
    for (const [name] of names) {
      const { size, members, lineHeight } = await drawn(name, width, scale);
      expect(members).toBeLessThanOrEqual(size);
      expect(members).toBe(Math.min(13, size));
      expect(lineHeight).toBeCloseTo((members * 18) / 13);
    }
  });
});

describe('COMMUNITY-C-M B: one lesson, one challenge and one event have a title and a Back in every state', () => {
  const AT = '2026-12-20T10:00:00.000Z';
  const LONG = 'The twelve-week hundred thousand steps challenge for everyone who sits all day';
  const PAGES = {
    lesson: { route: 'CommunityLessonDetail', params: { postId: uuid(60) }, read: `/community/classroom/${uuid(60)}`, title: 'Lesson', header: 'community-lesson-header' },
    challenge: { route: 'CommunityChallengeDetail', params: { challengeId: uuid(61) }, read: `/community/challenges/${uuid(61)}`, title: 'Challenge', header: 'community-challenge-header' },
    event: { route: 'CommunityEventDetail', params: { eventId: uuid(62) }, read: `/community/events/${uuid(62)}`, title: 'Event', header: 'community-event-header' },
  };
  const lesson = (extra: object = {}) => ({ post: {
    id: uuid(60), workspace_id: WS, cohort_id: null, coach_id: COACH, title: LONG, body_markdown: 'Breathe out as you stand up.', status: 'published',
    pinned: false, pinned_order: null, release_at: null, release_locked: false, published_at: AT, created_at: AT, updated_at: AT, media: [], ...extra,
  } });
  const answers: Record<string, Read> = {
    [PAGES.lesson.read]: () => lesson(),
    [PAGES.challenge.read]: () => ({
      challenge: {
        id: uuid(61), workspace_id: WS, cohort_id: null, created_by_user_id: COACH, title: LONG, description: null, status: 'active', starts_at: null, ends_at: null,
        metric_key: 'steps', target_value: 100000, unit: 'steps', leaderboard_enabled: false, created_at: AT, updated_at: AT, archived: false,
      },
      participation: null,
    }),
    [`${PAGES.challenge.read}/comments`]: () => ({ comments: [], next_cursor: null }),
    [PAGES.event.read]: () => ({ event: {
      id: uuid(62), workspace_id: WS, cohort_id: null, created_by_user_id: COACH, title: LONG, description: null, state: 'scheduled', starts_at: AT, ends_at: null,
      external_url: null, reflected_at: null, canceled: false, rsvp_counts: { going: 3, maybe: 0, declined: 0, attended: 0, missed: 0 },
      viewer_rsvp_status: null, created_at: AT, updated_at: AT,
    } }),
  };
  type Page = keyof typeof PAGES;
  const open = async (which: Page, params: object = PAGES[which].params) => {
    const view = await mount();
    if (which === 'lesson') await go('CommunityClassroom');
    await go(PAGES[which].route, params);
    return view;
  };
  beforeEach(() => { Object.assign(reads, answers); });

  it.each<[Page, string, () => void, (view: View) => Promise<unknown>]>([
    ['lesson', 'open', () => undefined, (v) => v.findByText('Breathe out as you stand up.')],
    ['lesson', 'locked until later', () => { reads[PAGES.lesson.read] = () => lesson({ release_locked: true, release_at: AT }); }, (v) => v.findByTestId('community-lesson-locked-note')],
    ['lesson', 'still loading', () => { reads[PAGES.lesson.read] = never; }, (v) => v.findByTestId('community-lesson-loading')],
    ['lesson', 'did not load', () => { reads[PAGES.lesson.read] = () => { throw failed(); }; }, (v) => v.findByTestId('community-lesson-error')],
    ['challenge', 'open', () => undefined, (v) => v.findByTestId('community-challenge-primary-action')],
    ['challenge', 'still loading', () => { reads[PAGES.challenge.read] = never; }, (v) => v.findByTestId('community-challenge-loading')],
    ['challenge', 'did not load', () => { reads[PAGES.challenge.read] = () => { throw failed(); }; }, (v) => v.findByTestId('community-challenge-error')],
    ['event', 'open', () => undefined, (v) => v.findByTestId('community-event-rsvp-going')],
    ['event', 'still loading', () => { reads[PAGES.event.read] = never; }, (v) => v.findByTestId('community-event-detail-loading')],
    ['event', 'did not load', () => { reads[PAGES.event.read] = () => { throw failed(); }; }, (v) => v.findByTestId('community-event-detail-retry')],
  ])('B1 one %s, %s: the bar has its title and Back, and Back returns to the page before', async (which, _state, arrange, reached) => {
    arrange();
    const view = await open(which);
    expect(await reached(view)).toBeTruthy();
    expect(view.getByRole('header', { name: PAGES[which].title })).toBeTruthy();
    expect(css(view.getByTestId(PAGES[which].header)).backgroundColor).toBe(fp.deep);
    await expectBack(view, which === 'lesson' ? ['CommunityTab', 'CommunityClassroom'] : ['CommunityTab'], which === 'lesson' ? 'classroom' : 'community-home');
  });

  it.each<[Page]>([['lesson'], ['challenge'], ['event']])('B5 one %s: the page behind the clock is the green of the bar, for the moment before the band is painted', async (which) => {
    const view = await open(which);
    let node: ReturnType<View['getByTestId']> | null = view.getByTestId(PAGES[which].header);
    while (node && !node.props.edges) node = node.parent; // the page's safe area, which pads the clock's strip
    expect(css(node!).backgroundColor).toBe(fp.deep);
  });

  it('B2 an event that is gone keeps its own button and has the same Back', async () => {
    const view = await open('event', {});
    expect(await view.findByTestId('community-event-detail-empty-action')).toBeTruthy();
    await expectBack(view, ['CommunityTab'], 'community-home');
  });

  it.each<[Page]>([['lesson'], ['challenge'], ['event']])('B3 one %s with a long title shows all of it on the page, as a header, not cut in the bar', async (which) => {
    const view = await open(which);
    const title = await view.findByText(LONG);
    expect(title.props.numberOfLines).toBeUndefined();
    expect(title.props.accessibilityRole).toBe('header');
  });

  it.each<[Page]>([['lesson'], ['challenge'], ['event']])('B4 one %s opened with nothing beneath it: Back goes to Community home', async (which) => {
    const view = await mount();
    const { route, params } = PAGES[which];
    await act(async () => {
      nav.dispatch(CommonActions.reset({ index: 0, routes: [{ name: 'CommunityStack', state: { index: 0, routes: [{ name: route, params }] } }] }));
    });
    await settle();
    await fireEvent.press(view.getByLabelText('Back'));
    await settle();
    expect(routes()).toEqual(['CommunityStack', 'CommunityTab']);
  });
});
