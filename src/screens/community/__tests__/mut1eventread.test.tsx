/**
 * COMMUNITY-C-3-M: Classroom, one lesson, one event, one post, New post and New message in Style C, as a client meets them.
 * What a person could lose by the new look: the bar and Back in every state, the words and ids, an answer out of sight, a
 * "nothing yet" that is no longer true, and the person's own reply.
 * Real: React Navigation (tabs and a native stack), the pages, the hooks, StatusBarBand. Stood in: HTTP, the theme, icons,
 * storage, the signed-in person, the phone's motion setting. Fictional people.
 */
import React from 'react';
import { AccessibilityInfo, Alert, FlatList, Keyboard, Platform, StyleSheet, Text, type AlertButton } from 'react-native';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CommonActions, createNavigationContainerRef, NavigationContainer, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';

jest.mock('../../../hooks/useCommunityEvents', () => jest.requireActual('../../../hooks/useCommunityEvents.mut1eventread'));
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
import { StatusBarBand } from '../../../components/StatusBarBand';
import { settleAndClearQueryCache } from '../../../services/queryClient';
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
const noSignal = () => Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' });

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
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000 }, mutations: { retry: false } } }); // stale as in the app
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

describe('COMMUNITY-C-3-M: one post with its replies', () => {
  const POST = uuid(70);
  const READ = `/community/posts/${POST}`;
  const REPLIES = `${READ}/comments`;
  const DID_NOT_LOAD = 'This post did not load. Check your connection, then try again.';
  const NO_REPLIES = 'Replies did not load. Check your connection, then try again.';
  const post = (extra: object = {}) => ({ post: {
    id: POST, workspace_id: WS, cohort_id: null, author_user_id: AVERY, author_name: 'Avery', title: 'Week three', body: 'Two short walks count as one long one.',
    scope: 'hall', type: 'text', pinned: false, created_at: AT, updated_at: AT, deleted: false, reactions: [], ...extra,
  } });
  const reply = (n: number, extra: object = {}) => ({ id: uuid(80 + n), post_id: POST, author_user_id: uuid(50 + n), author_name: `Maya ${n}`, body: `Reply ${n}`, created_at: AT, ...extra });
  const replies = (...rows: object[]) => () => ({ comments: rows });
  const removed = { title: null, body: null, deleted: true, removed_at: AT, removed_by: { role: 'coach', user_id: COACH, name: 'Sam' } };
  const refused = () => { throw failed(404, 'community.post.not_found'); };
  const open = async () => { const view = await mount(); await go('CommunityFind'); await go('CommunityThread', { postId: POST }); return view; };
  const list = (view: View) => view.getByTestId('community-thread-replies');
  /** How many waits stand in `el`. */
  const busy = (el: Element): number => (el.props.accessibilityState?.busy ? 1 : 0) + el.children.reduce((sum, c) => sum + (typeof c === 'string' ? 0 : busy(c as Element)), 0);
  beforeEach(() => { reads[READ] = () => post(); reads[REPLIES] = replies(reply(1), reply(2)); });

  it.each<[string, () => void, (view: View) => Promise<unknown>]>([
    ['open', () => undefined, (v) => v.findByText('Reply 2')],
    ['on its way', () => { reads[READ] = never; reads[REPLIES] = never; }, async (v) => v.getByText('Loading replies…')],
    ['did not load', () => { reads[READ] = () => { throw failed(); }; }, (v) => v.findByText(DID_NOT_LOAD)],
    ['no replies yet', () => { reads[REPLIES] = replies(); }, (v) => v.findByTestId('community-thread-empty')],
    ['removed by the coach', () => { reads[READ] = () => post(removed); reads[REPLIES] = replies(); }, (v) => v.findByTestId('community-thread-post-removed')],
    ['closed to this person', () => { reads[READ] = refused; reads[REPLIES] = refused; }, (v) => v.findByTestId('community-thread-closed')],
  ])('P1 %s: the green bar says Post, with Back one page back', async (_state, arrange, reached) => {
    arrange();
    const view = await open();
    expect(await reached(view)).toBeTruthy();
    await expectBar(view, 'community-thread', 'Post');
  });

  it('P2 opened from a link with nothing beneath it, Back goes to Community home', async () => {
    const view = await mount();
    await openBare('CommunityThread', { postId: POST });
    await fireEvent.press(view.getByTestId('community-thread-back'));
    await settle();
    expect(routes()).toEqual(['CommunityTab']);
  });

  it('P3 the post is the first part of the list and scrolls with the replies, its own title a header in it', async () => {
    const view = await open();
    const scroll = (el: Element) => parentOf(el, (n) => /ScrollView$/.test(String(n.type)));
    const words = await view.findByText('Two short walks count as one long one.');
    expect(scroll(words)?.props.testID).toBe('community-thread-replies');
    expect(scroll(view.getByText('Reply 2'))?.props.testID).toBe('community-thread-replies');
    expect(within(list(view)).getByTestId('community-thread-header').props).toMatchObject({ children: 'Week three', accessibilityRole: 'header' });
    expect(within(list(view)).getByTestId('community-thread-reactions')).toBeTruthy();
    // One tap reaches a reaction, the three dots or Try again while the keyboard is up, as when they stood over the list.
    expect(list(view).props.keyboardShouldPersistTaps).toBe('handled');
  });

  it('P4 a post without a title, or still on its way, has none on the page: the bar says Post', async () => {
    reads[READ] = never;
    const view = await open();
    expect(view.queryByTestId('community-thread-header')).toBeNull();
    expect(view.getAllByText('Post')).toHaveLength(1);
    // It waits in the place of its card, over the replies that are here, and says nothing.
    expect(busy(list(view))).toBe(1);
    expect(view.queryAllByRole('progressbar')).toHaveLength(0);
  });

  it('P5 the tile takes its letter from a sent name alone, the coach\'s is forest, and no reader hears it', async () => {
    reads[READ] = () => post({ author_user_id: COACH, author_name: 'Sam Carter' });
    reads[REPLIES] = replies(reply(1, { author_name: 'Noah' }), reply(2, { author_user_id: COACH, author_name: null }), reply(3, { author_user_id: ME, author_name: null }));
    const view = await open();
    await view.findByText('Reply 3');
    expect(view.getByTestId('community-thread-post-meta')).toHaveTextContent(/^Sam Carter, your coach · /);
    const letter = view.getByText('S', HIDDEN);
    expect(css(letter).color).toBe(fp.onDeep);
    expect(css(letter.parent as Element).backgroundColor).toBe(fp.forest);
    expect(css(view.getByText('N', HIDDEN).parent as Element).backgroundColor).toBe(fp.sage);
    expect(view.queryByText('Y', HIDDEN)).toBeNull(); // "Your coach" and "You" are not names
    for (const hidden of ['S', 'N']) expect(view.queryByText(hidden)).toBeNull();
  });

  it('P6 a post that did not load says so, and Try again reads the post and its replies', async () => {
    reads[READ] = () => { throw failed(); };
    const view = await open();
    expect(await view.findByText(DID_NOT_LOAD)).toBeTruthy();
    reads[READ] = () => post();
    const before = asked(REPLIES);
    await fireEvent.press(view.getByTestId('community-thread-post-retry'));
    expect(await view.findByText('Two short walks count as one long one.')).toBeTruthy();
    expect(view.getByText('Reply 1')).toBeTruthy();
    expect(asked(REPLIES)).toBe(before + 1);
    expect(view.queryByText(DID_NOT_LOAD)).toBeNull();
  });

  it('P7 no signal at all: one sentence for the post and its replies, and one button for both', async () => {
    reads[READ] = () => { throw failed(); };
    reads[REPLIES] = () => { throw failed(); };
    const view = await open();
    expect(await view.findByText(DID_NOT_LOAD)).toBeTruthy();
    expect(view.queryByText(NO_REPLIES)).toBeNull();
    expect(view.getAllByLabelText('Try again')).toHaveLength(1);
    reads[READ] = () => post();
    reads[REPLIES] = replies(reply(1));
    await fireEvent.press(view.getByTestId('community-thread-retry'));
    expect(await view.findByText('Reply 1')).toBeTruthy();
    expect(view.getByText('Week three')).toBeTruthy();
    expect(view.getByTestId('community-thread-composer-field')).toBeTruthy();
  });

  it('P8 a post this person may not read is closed, never "did not load"', async () => {
    reads[READ] = refused;
    reads[REPLIES] = () => { throw failed(); };
    const view = await open();
    expect(await view.findByTestId('community-thread-closed')).toBeTruthy();
    expect(view.queryByText(DID_NOT_LOAD)).toBeNull();
    expect(view.queryByText(NO_REPLIES)).toBeNull();
    expect(view.queryByLabelText('Try again')).toBeNull();
  });

  it('P9 "No replies yet" is read again when the page comes back to the front, and not said meanwhile; the reply box stays', async () => {
    reads[REPLIES] = replies();
    const view = await open();
    expect(await view.findByText('No replies yet')).toBeTruthy();
    let answer: (rows: object) => void = () => undefined;
    reads[REPLIES] = () => new Promise((r) => { answer = r; });
    await leaveAndComeBack();
    expect(view.queryByText('No replies yet')).toBeNull();
    expect(view.getByText('Loading replies…')).toBeTruthy();
    expect(view.getByTestId('community-thread-composer-field')).toBeTruthy();
    await act(async () => { answer({ comments: [reply(1)] }); });
    expect(await view.findByText('Reply 1')).toBeTruthy();
    const before = asked(REPLIES);
    await leaveAndComeBack();
    expect(asked(REPLIES)).toBe(before); // replies that are there are never taken away for this
    expect(view.getByText('Reply 1')).toBeTruthy();
  });

  it('P10 "No replies yet", then no signal on the way back: the page says that the replies did not load', async () => {
    reads[REPLIES] = replies();
    const view = await open();
    expect(await view.findByText('No replies yet')).toBeTruthy();
    reads[REPLIES] = () => { throw failed(); };
    await leaveAndComeBack();
    expect(await view.findByText(NO_REPLIES)).toBeTruthy();
    expect(view.queryByText('No replies yet')).toBeNull();
    expect(view.getByTestId('community-thread-retry')).toBeTruthy();
  });

  it.each([[false, true], [true, false]])('P11 the reply just sent is brought into view (reduced motion %s: animated %s); a reply of someone else moves nothing', async (still, animated) => {
    mockStill = still;
    // The scroll view's own end, not the list's guess at it (it does not know the height of a row it has not drawn).
    const toEnd = jest.fn();
    jest.spyOn(FlatList.prototype, 'getNativeScrollRef').mockReturnValue({ scrollToEnd: toEnd } as never);
    const view = await open();
    await view.findByText('Reply 2');
    await fireEvent(list(view), 'contentSizeChange', 390, 1400);
    expect(toEnd).not.toHaveBeenCalled();
    mockPost.mockImplementation(never);
    await fireEvent.changeText(view.getByTestId('community-thread-composer-field'), 'Mine');
    await fireEvent.press(view.getByTestId('community-thread-composer-send'));
    expect(await view.findByText('Mine')).toBeTruthy();
    await fireEvent(list(view), 'contentSizeChange', 390, 1500);
    expect(toEnd).toHaveBeenLastCalledWith({ animated });
    // The person scrolls away: the list is left alone from then on.
    const calls = toEnd.mock.calls.length;
    await fireEvent(list(view), 'scrollBeginDrag');
    await fireEvent(list(view), 'contentSizeChange', 390, 1600);
    expect(toEnd).toHaveBeenCalledTimes(calls);
  });

  it('P13 a drag puts the keyboard away; the page\'s own way to the reply just sent leaves it up, and Send takes the first tap', async () => {
    const toEnd = jest.fn();
    jest.spyOn(FlatList.prototype, 'getNativeScrollRef').mockReturnValue({ scrollToEnd: toEnd } as never);
    const away = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined);
    const view = await open();
    await view.findByText('Reply 2');
    // The phone's own rule: away when a finger begins to drag, never for a scroll that the page asks for (ScrollView.js, _handleScrollBeginDrag).
    expect(list(view).props.keyboardDismissMode).toBe('on-drag');
    mockPost.mockImplementation(never);
    const send = view.getByTestId('community-thread-composer-send');
    expect(parentOf(send, (n) => /ScrollView$/.test(String(n.type)))).toBeNull(); // no list over it that could keep the first tap
    await fireEvent.changeText(view.getByTestId('community-thread-composer-field'), 'Mine');
    await fireEvent.press(send);
    expect(await view.findByText('Mine')).toBeTruthy();
    await fireEvent(list(view), 'contentSizeChange', 390, 1500);
    expect(toEnd).toHaveBeenCalled();
    expect(away).not.toHaveBeenCalled();
    expect(view.getByTestId('community-thread-composer-field')).toBeTruthy(); // the same box, ready for the next words
  });

  it('P14 a tap on the post or on a reply puts the keyboard away; a hold opens the menu, as before', async () => {
    const away = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined);
    const view = await open();
    for (const words of ['Two short walks count as one long one.', 'Week three', 'Reply 1', 'Reply 2']) {
      away.mockClear();
      await fireEvent.press(await view.findByText(words));
      expect([words, away.mock.calls.length]).toEqual([words, 1]);
    }
    away.mockClear();
    await fireEvent(view.getByText('Reply 1'), 'longPress');
    expect(view.getByTestId(`comment-safety-${uuid(81)}-report`)).toBeTruthy();
    expect(away).not.toHaveBeenCalled();
  });

  it('P15 replies that are refused before the post has answered: the closed line alone, no waiting rows over it', async () => {
    reads[READ] = never;
    reads[REPLIES] = refused;
    const view = await open();
    expect(await view.findByTestId('community-thread-closed')).toBeTruthy();
    expect(busy(list(view))).toBe(0);
  });

  it('P16 opened again at once, "No replies yet" is not read a second time; coming back to the page reads it', async () => {
    reads[REPLIES] = replies();
    const view = await open();
    expect(await view.findByText('No replies yet')).toBeTruthy();
    await fireEvent.press(view.getByTestId('community-thread-back'));
    await settle();
    const before = asked(REPLIES);
    await go('CommunityThread', { postId: POST });
    expect(view.getByText('No replies yet')).toBeTruthy();
    expect(asked(REPLIES)).toBe(before);
    await leaveAndComeBack();
    expect(asked(REPLIES)).toBe(before + 1);
  });

  it('P17 after its writer is blocked the page goes one page back', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const view = await open();
    await view.findByText('Week three');
    expect(routes()).toEqual(['CommunityTab', 'CommunityFind', 'CommunityThread']);
    await fireEvent.press(view.getByTestId('community-thread-post-safety'));
    const gone = parentOf(view.getByTestId('community-thread-post-safety-sheet'), (n) => typeof n.props.onDismiss === 'function')?.props.onDismiss as () => void;
    await fireEvent.press(view.getByTestId('community-thread-post-safety-block'));
    await act(async () => { gone(); }); // the sheet has closed: the phone asks
    mockPost.mockImplementation(async () => { reads[READ] = refused; reads[REPLIES] = refused; return { data: { blocked_user_id: AVERY, blocked: true } }; });
    await act(async () => { await (alert.mock.calls[0][2] as AlertButton[]).find((b) => b.text === 'Block')?.onPress?.(); });
    await settle();
    expect(routes()).toEqual(['CommunityTab', 'CommunityFind']);
  });

  it('P12 the open menu of the three dots stays open while the post is read again', async () => {
    const view = await open();
    await view.findByText('Week three');
    await fireEvent.press(view.getByTestId('community-thread-post-safety'));
    expect(view.getByTestId('community-thread-post-safety-report')).toBeTruthy();
    reads[READ] = () => post({ reactions: [{ emoji: '\u{1F44D}', count: 4, reacted_by_me: false }] });
    await act(async () => { await client.invalidateQueries({ queryKey: ['community', 'post', POST] }); });
    expect(view.getByTestId('community-thread-post-safety-report')).toBeTruthy();
  });
});

/** `el` and every part inside it, in reading order. */
const partsOf = (el: Element): Element[] => [el, ...el.children.flatMap((c) => (typeof c === 'string' ? [] : partsOf(c as Element)))];
/** The parts of it painted as a card. */
const cards = (el: Element) => partsOf(el).filter((n) => css(n)?.backgroundColor === lightTokens.bgSurface);
/** The page's own title stands on the bar's green, in the part that scrolls, and a pull or a bounce shows that green over it, never sand. */
const expectGreenTop = (title: Element) => {
  const ground = parentOf(title, (n) => css(n)?.backgroundColor === fp.deep) as Element;
  const scroll = parentOf(ground, (n) => /ScrollView$/.test(String(n.type)));
  expect(scroll).toBeTruthy();
  const over = (ground.parent as Element).children.find((c) => typeof c !== 'string' && css(c as Element)?.position === 'absolute') as Element;
  expect(css(over)).toMatchObject({ backgroundColor: fp.deep, left: 0, right: 0 });
  expect(Number(css(over).top) + Number(css(over).height)).toBe(0);
  expect(title.props).toMatchObject({ accessibilityRole: 'header' });
  expect(title.props.numberOfLines).toBeUndefined();
};
const lesson = (extra: object = {}) => ({
  id: uuid(60), workspace_id: WS, cohort_id: null, coach_id: COACH, title: 'How to breathe under a heavy bar', body_markdown: 'Breathe out as you stand up.', status: 'published',
  pinned: false, pinned_order: null, release_at: null, release_locked: false, published_at: AT, created_at: AT, updated_at: AT, media: [], ...extra,
});
const media = (n: number, extra: object = {}) => ({
  id: uuid(90 + n), post_id: uuid(60), kind: 'video', url: 'https://example.com/v', duration_sec: 184, bytes: null, mime_type: null, width: null, height: null, created_at: AT, ...extra,
});

describe('COMMUNITY-C-3-M: Classroom and one lesson', () => {
  const FEED = `/community/workspaces/${WS}/classroom`;
  const ONE = `/community/classroom/${uuid(60)}`;
  const feed = (...posts: object[]) => () => ({ posts, next_cursor: null });

  it('L1 "No lessons yet" is read again when the page comes back to the front, and not said meanwhile', async () => {
    reads[FEED] = feed();
    const view = await mount();
    await go('CommunityClassroom');
    expect(await view.findByTestId('community-classroom-empty')).toBeTruthy();
    let answer: (rows: object) => void = () => undefined;
    reads[FEED] = () => new Promise((r) => { answer = r; });
    await leaveAndComeBack();
    expect(view.queryByText('No lessons yet')).toBeNull();
    expect(view.getByLabelText('Loading lessons')).toBeTruthy();
    await act(async () => { answer(feed(lesson())()); });
    expect(await view.findByText('How to breathe under a heavy bar')).toBeTruthy();
    const before = asked(FEED);
    await leaveAndComeBack();
    expect(asked(FEED)).toBe(before);
  });

  it('L2 "No lessons yet", then no signal on the way back: the page says that it did not load', async () => {
    reads[FEED] = feed();
    const view = await mount();
    await go('CommunityClassroom');
    expect(await view.findByTestId('community-classroom-empty')).toBeTruthy();
    reads[FEED] = () => { throw failed(); };
    await leaveAndComeBack();
    expect(await view.findByText('The classroom did not load. Check your connection, then try again.')).toBeTruthy();
    expect(view.queryByText('No lessons yet')).toBeNull();
  });

  it('L3 one lesson: its whole name on the green, which a pull never parts from the bar; its media are read, not pressed', async () => {
    reads[ONE] = () => ({ post: lesson({ media: [media(1), media(2, { kind: 'pdf', url: null, duration_sec: null })] }) });
    const view = await mount();
    await go('CommunityLessonDetail', { postId: uuid(60) });
    expectGreenTop(await view.findByText('How to breathe under a heavy bar'));
    expect(view.getByTestId('community-lesson-body')).toHaveTextContent('Breathe out as you stand up.');
    expect(view.getByTestId('community-lesson-media-0')).toHaveTextContent('Video · 3:04');
    expect(view.getByTestId('community-lesson-media-1').props.accessibilityState).toEqual({ disabled: true });
    expect(within(view.getByTestId('community-lesson-scroll')).queryAllByRole('button')).toHaveLength(0);
    expect(cards(view.getByTestId('community-lesson-scroll'))).toHaveLength(2);
  });

  it.each([['nothing but a name', {}, 0], ['locked until later', { release_locked: true, release_at: AT, media: [media(1)] }, 1]])('L4 a lesson with %s has no empty card', async (_name, extra, count) => {
    reads[ONE] = () => ({ post: lesson({ body_markdown: '', ...extra }) });
    const view = await mount();
    await go('CommunityLessonDetail', { postId: uuid(60) });
    await view.findByText('How to breathe under a heavy bar');
    expect(cards(view.getByTestId('community-lesson-scroll'))).toHaveLength(count);
    expect(view.queryByTestId('community-lesson-media')).toBeNull();
  });
});

describe.only('mut1eventread COMMUNITY-C-3-M: one event', () => {
  const ONE = `/community/events/${uuid(62)}`;
  const RSVP = `${ONE}/rsvp`;
  const event = (extra: object = {}) => ({ event: {
    id: uuid(62), workspace_id: WS, cohort_id: null, created_by_user_id: COACH, title: 'Sunday walk along the river', description: 'Meet at the bridge.', state: 'scheduled', starts_at: AT, ends_at: null,
    external_url: null, reflected_at: null, canceled: false, rsvp_counts: { going: 3, maybe: 0, declined: 0, attended: 0, missed: 0 }, viewer_rsvp_status: null, created_at: AT, updated_at: AT, ...extra,
  } });
  const open = async (extra: object = {}) => {
    reads[ONE] = () => event(extra);
    const view = await mount();
    await go('CommunityEventDetail', { eventId: uuid(62) });
    return view;
  };

  it('E1 its state, whole name, day and answers stand on the green, which a pull never parts from the bar', async () => {
    const view = await open({ canceled: true });
    const title = await view.findByText('Sunday walk along the river');
    expectGreenTop(title);
    const ground = within(parentOf(title, (n) => css(n)?.backgroundColor === fp.deep) as Element);
    expect(ground.getByText('Canceled')).toBeTruthy();
    expect(ground.getByText('3 going')).toBeTruthy();
  });

  it('E2 an answer that failed says so in the card of the buttons, right over them, and is read out', async () => {
    const view = await open();
    mockPost.mockImplementation(async (url: string) => { if (url === RSVP) throw failed(); return { data: {} }; });
    await fireEvent.press(await view.findByTestId('community-event-rsvp-declined'));
    const sentence = await view.findByTestId('community-event-rsvp-error');
    const card = parentOf(sentence, (n) => css(n)?.backgroundColor === lightTokens.bgSurface);
    expect(card).toBeTruthy();
    expect(partsOf(card as Element).map((n) => n.props.testID).filter(Boolean)).toEqual(['community-event-rsvp-error', 'community-event-rsvp-going', 'community-event-rsvp-maybe', 'community-event-rsvp-declined']);
    expect(parentOf(sentence, (n) => n.props.accessibilityLiveRegion === 'polite')).toBeTruthy();
  });

  it.each([['without words or a link', { description: null }, 1], ['with words alone', {}, 2], ['with a link alone', { description: null, external_url: 'https://zoom.us/j/1234567890' }, 2]])('E3 an event %s has no empty card', async (_name, extra, count) => {
    const view = await open(extra);
    const title = await view.findByText('Sunday walk along the river');
    const scroll = parentOf(title, (n) => /ScrollView$/.test(String(n.type))) as Element;
    expect(within(scroll).getByText('Will you be there?')).toBeTruthy();
    expect(cards(scroll)).toHaveLength(count);
  });

  const DID_NOT_LOAD = 'This event did not load. Check your connection and try again.';
  const SENTENCE = 'community-event-rsvp-error';
  it.each<[string, () => Error, boolean]>([
    ['no signal', noSignal, true], ['the server has a fault (503)', () => failed(503), true],
    ['no longer let in (403)', () => failed(403), false], ['not there (404)', () => failed(404), false], ['gone (410)', () => failed(410), false],
  ])('E4 an answer refused, and the read after it fails too, %s: the event stays with the sentence and its buttons, or goes', async (_name, error, stays) => {
    const view = await open();
    reads[ONE] = () => { throw error(); };
    mockPost.mockImplementation(async () => { throw error(); });
    const before = asked(ONE);
    await fireEvent.press(await view.findByTestId('community-event-rsvp-going'));
    await settle();
    expect(asked(ONE)).toBe(before + 1);
    expect([view.queryByText('Sunday walk along the river'), view.queryByTestId(SENTENCE), view.queryByTestId('community-event-rsvp-going')].map(Boolean)).toEqual([stays, stays, stays]);
    expect(view.queryByText(DID_NOT_LOAD) === null).toBe(stays);
  });

  it('E5 an answer that is saved, then no signal for the read after it: "You\u2019re going" stays', async () => {
    const view = await open();
    reads[ONE] = () => { throw noSignal(); };
    mockPost.mockImplementation(async () => ({ data: { rsvp: { event_id: uuid(62), user_id: ME, status: 'going', created_at: AT, updated_at: AT } } }));
    await fireEvent.press(await view.findByTestId('community-event-rsvp-going'));
    await settle();
    expect(view.getByText('You\u2019re going')).toBeTruthy();
    expect(view.queryByText(DID_NOT_LOAD)).toBeNull();
  });

  it('E6 while the event loads an iPhone\'s reader has one thing to stop at, and it says so', async () => {
    reads[ONE] = never;
    const view = await mount();
    await go('CommunityEventDetail', { eventId: uuid(62) });
    const heard = partsOf(view.getByTestId('community-event-detail-loading')).filter((n) => n.props.accessible && !n.props.accessibilityElementsHidden);
    expect(heard.map((n) => n.props.accessibilityLabel)).toEqual(expect.arrayContaining(['Loading event']));
  });

  it('E7 a refused answer is said on an iPhone, which reads no live line', async () => {
    const told = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockClear().mockImplementation(() => undefined);
    const view = await open();
    mockPost.mockImplementation(async () => { throw noSignal(); });
    await fireEvent.press(await view.findByTestId('community-event-rsvp-going'));
    await view.findByTestId(SENTENCE);
    expect(told.mock.calls).toEqual([['Check your connection and try again.']]);
  });

  it('E8 going, then Withdraw is refused: still going, the sentence between the tick and the two buttons', async () => {
    const view = await open({ viewer_rsvp_status: 'going' });
    mockPost.mockImplementation(async () => { throw failed(); });
    await fireEvent.press(await view.findByTestId('community-event-rsvp-declined'));
    const card = parentOf(await view.findByTestId(SENTENCE), (n) => css(n)?.backgroundColor === lightTokens.bgSurface) as Element;
    expect(partsOf(card).map((n) => n.props.testID).filter(Boolean)).toEqual(['community-event-rsvp-going-state', SENTENCE, 'community-event-rsvp-maybe', 'community-event-rsvp-declined']);
  });

  it('E9 an event that the server took back: while it is read again the shared wait stands there, and there is no Try again to tap twice', async () => {
    const view = await open();
    reads[ONE] = () => { throw failed(404); };
    await act(async () => { await client.refetchQueries({ queryKey: ['communityEvents'] }); });
    await settle();
    const retry = 'community-event-detail-retry';
    expect((await view.findByTestId(retry)).props.accessibilityState).toMatchObject({ disabled: false });
    reads[ONE] = never;
    await fireEvent.press(view.getByTestId(retry));
    await settle();
    expect([view.queryByTestId('community-event-detail-loading'), view.queryByTestId(retry)].map(Boolean)).toEqual([true, false]);
  });

  // Fix round 2: what the server took away stays away without a signal, and is back with its first good answer.
  const RETRY = 'community-event-detail-retry';
  const [THERE, SHUT] = [[true, false], [false, true]];
  const shown = (view: View) => [view.queryByText('Sunday walk along the river'), view.queryByText(DID_NOT_LOAD)].map(Boolean);
  const again = async () => { await act(async () => { await client.refetchQueries({ queryKey: ['communityEvents'] }); }); await settle(); };
  const goBack = async () => { await act(async () => { nav.goBack(); }); await settle(); };
  const tryAgain = async (view: View) => { await fireEvent.press(view.getByTestId(RETRY)); await settle(); };

  it.each([401, 403, 404, 410])('E10 refused (%i), then no signal: neither Try again nor opening it anew brings the event back; the first good answer does', async (status) => {
    const view = await open();
    expect(shown(view)).toEqual(THERE);
    reads[ONE] = () => { throw failed(status); };
    await again();
    const seen = [shown(view)];
    reads[ONE] = () => { throw noSignal(); };
    await tryAgain(view);
    seen.push(shown(view));
    await goBack();
    await go('CommunityEventDetail', { eventId: uuid(62) });
    seen.push(shown(view));
    expect(seen).toEqual([SHUT, SHUT, SHUT]);
    reads[ONE] = () => event();
    await tryAgain(view);
    expect(shown(view)).toEqual(THERE);
  });

  it('E11 one read with the tries of the app: refused twice, then no signal: the event goes, and the page says so from the first refusal on', async () => {
    const view = await open();
    client.setDefaultOptions({ queries: { retry: 2, retryDelay: 1, staleTime: 30_000 } });
    const refusals = [failed(404), failed(404)];
    let last: () => void = () => undefined;
    reads[ONE] = () => { const no = refusals.pop(); if (no) throw no; return new Promise((_ok, fail) => { last = () => fail(noSignal()); }); };
    await goBack();
    await act(async () => { await client.invalidateQueries({ queryKey: ['communityEvents'] }); });
    await go('CommunityEventDetail', { eventId: uuid(62) });
    expect([refusals.length, shown(view), view.getByTestId(RETRY).props.accessibilityState]).toEqual([0, SHUT, expect.objectContaining({ disabled: true })]);
    await act(async () => { last(); });
    await settle();
    expect([shown(view), view.getByTestId(RETRY).props.accessibilityState]).toEqual([SHUT, expect.objectContaining({ disabled: false })]);
  });

  it('E12 Going is tapped while a read is out; the read is refused, then the answer, then there is no signal: the old event is not put back', async () => {
    const view = await open();
    const refuse: Record<string, () => void> = {};
    const out = (what: string) => () => new Promise((_ok, fail) => { refuse[what] = () => fail(failed(404)); });
    reads[ONE] = out('read');
    mockPost.mockImplementation(out('answer'));
    await act(async () => { void client.refetchQueries({ queryKey: ['communityEvents'] }); });
    await fireEvent.press(view.getByTestId('community-event-rsvp-going'));
    await settle();
    await act(async () => { refuse.read(); });
    await settle();
    expect(shown(view)).toEqual(SHUT);
    reads[ONE] = () => { throw noSignal(); };
    await act(async () => { refuse.answer(); });
    await settle();
    expect(shown(view)).toEqual(SHUT);
  });

  it('E13 refused, and the person signs in anew: the event is there with the first good answer', async () => {
    const view = await open();
    reads[ONE] = () => { throw failed(401); };
    await again();
    await goBack();
    await act(async () => { await settleAndClearQueryCache(client); });
    reads[ONE] = () => event();
    await go('CommunityEventDetail', { eventId: uuid(62) });
    expect(shown(view)).toEqual(THERE);
  });

  it('E14 a first read without a signal: "did not load", never "This event is gone"', async () => {
    reads[ONE] = () => { throw noSignal(); };
    const view = await mount();
    await go('CommunityEventDetail', { eventId: uuid(62) });
    expect([...shown(view), !!view.queryByText('This event is gone')]).toEqual([...SHUT, false]);
  });

  it('E15 Android is told a refused answer once: by the live line, not by the app as well', async () => {
    const real = Platform.OS;
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' });
    try {
      const told = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockClear().mockImplementation(() => undefined);
      const view = await open();
      mockPost.mockImplementation(async () => { throw noSignal(); });
      await fireEvent.press(await view.findByTestId('community-event-rsvp-going'));
      expect(parentOf(await view.findByTestId(SENTENCE), (n) => n.props.accessibilityLiveRegion === 'polite')).toBeTruthy();
      expect(told).not.toHaveBeenCalled();
    } finally { Object.defineProperty(Platform, 'OS', { configurable: true, get: () => real }); }
  });
});

describe('COMMUNITY-C-3-M: New post', () => {
  it('N1 "Post published." stands over the button, not at the end of the words, and is said politely', async () => {
    const told = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockClear().mockImplementation(() => undefined);
    const view = await mount();
    reads[`/community/workspaces/${WS}/posts`] = () => ({ posts: [], next_before: null });
    await go('CommunityComposer', { mode: 'post' });
    await fireEvent.changeText(await view.findByTestId('community-composer-title'), 'My first week');
    await fireEvent.changeText(view.getByTestId('community-composer-body'), 'Three walks and one early night.');
    mockPost.mockImplementation(async () => ({ data: { post: {
      id: uuid(71), workspace_id: WS, cohort_id: null, author_user_id: ME, title: 'My first week', body: 'Three walks and one early night.', scope: 'hall', type: 'text', pinned: false, created_at: AT, updated_at: AT, deleted: false,
    } } }));
    await fireEvent.press(view.getByTestId('community-composer-submit'));
    const said = await view.findByTestId('community-composer-confirmation');
    expect(said).toHaveTextContent('Post published.');
    expect(parentOf(said, (n) => /ScrollView$/.test(String(n.type)))).toBeNull();
    const foot = parentOf(said, (n) => n.children.length > 1 && within(n).queryByTestId('community-composer-submit') !== null) as Element;
    expect(foot.children).toHaveLength(2); // the line and the button, nothing between them
    expect(parentOf(said, (n) => n.props.accessibilityLiveRegion === 'polite') ?? said.props.accessibilityLiveRegion).toBeTruthy();
    expect(told.mock.calls).toEqual([['Post published.']]); // an iPhone reads no live line
    await settle(330);
    expect(routes()).toEqual(['CommunityTab']); // it leaves by itself, as before
  });

  it('N2 the field in use has a forest line, twice as wide; the other one has not', async () => {
    reads[`/community/workspaces/${WS}/posts`] = () => ({ posts: [], next_before: null });
    const view = await mount();
    await go('CommunityComposer', { mode: 'post' });
    await view.findByTestId('community-composer-title');
    const lines = () => ['title', 'body'].map((f) => { const { borderColor, borderWidth } = css(view.getByTestId(`community-composer-${f}`)); return [borderColor, borderWidth]; });
    const [quiet, used] = [[lightTokens.surface.sageLine, 1], [lightTokens.accent, 2]];
    expect(lines()).toEqual([quiet, quiet]);
    await fireEvent(view.getByTestId('community-composer-title'), 'focus');
    expect(lines()).toEqual([used, quiet]);
    await fireEvent(view.getByTestId('community-composer-title'), 'blur');
    await fireEvent(view.getByTestId('community-composer-body'), 'focus');
    expect(lines()).toEqual([quiet, used]);
  });
});

describe('COMMUNITY-C-3-M: New message with no signal', () => {
  const CHAT = `/community/workspaces/${WS}/dms/${COACH}/messages`;
  const DID_NOT_LOAD = 'Community space did not load. Check your connection, then try again.';
  const [BODY, RETRY] = ['community-composer-body', 'community-composer-retry'];
  const down = () => { throw noSignal(); };
  const filled = (view: View) => partsOf(view.getByTestId('community-composer-screen')).filter((n) => n.props.accessibilityRole === 'button' && css(n)?.backgroundColor === lightTokens.accent);

  it('N3 the read of the minute fails while a person writes: the words stay in the field, told under it; Try again asks for that read, and the line goes', async () => {
    reads[CHAT] = () => ({ messages: [], next_cursor: null });
    const view = await mount();
    await go('CommunityComposer', { mode: 'dm', recipientId: COACH });
    await fireEvent.changeText(await view.findByTestId(BODY), 'My knee feels fine again.');
    const me = reads['/community/me'];
    reads['/community/me'] = down;
    await act(async () => { await client.refetchQueries({ queryKey: ['community', 'me'] }); });
    await settle();
    expect(view.getByTestId(BODY).props.value).toBe('My knee feels fine again.');
    const ids = partsOf(view.getByTestId('community-composer-screen')).map((n) => n.props.testID);
    expect(ids.indexOf(RETRY)).toBeGreaterThan(ids.indexOf(BODY));
    expect(view.getByText(DID_NOT_LOAD)).toBeTruthy();
    expect(new Set(filled(view).map((n) => n.props.testID))).toEqual(new Set(['community-composer-submit']));
    reads['/community/me'] = me;
    const before = [asked('/community/me'), asked(CHAT)];
    await fireEvent.press(view.getByTestId(RETRY));
    await settle();
    expect([asked('/community/me'), asked(CHAT)]).toEqual([before[0] + 1, before[1]]);
    expect(view.queryByText(DID_NOT_LOAD)).toBeNull();
    expect(view.getByTestId(BODY).props.value).toBe('My knee feels fine again.');
  });

  it('N4 nothing to write into yet: the large state, and Try again asks for the read that failed, first who the person is, then the chat', async () => {
    reads['/community/me'] = down;
    const me = () => ({ feature_flag_state: 'enabled', workspace_id: WS, former_coach_dms: [], membership: null, unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 },
      flags: { community_api: true, community_dm: true, community_realtime: true, community_push: true, community_telemetry: true } });
    reads[CHAT] = down;
    const view = await mount();
    await go('CommunityComposer', { mode: 'dm', recipientId: COACH });
    expect(await view.findByText(DID_NOT_LOAD)).toBeTruthy();
    expect(view.queryByTestId(BODY)).toBeNull();
    reads['/community/me'] = me;
    await fireEvent.press(view.getByTestId(RETRY));
    await settle();
    expect([asked('/community/me'), asked(CHAT)]).toEqual([2, 1]);
    expect(view.getByText(DID_NOT_LOAD)).toBeTruthy();
    reads[CHAT] = () => ({ messages: [], next_cursor: null });
    await fireEvent.press(view.getByTestId(RETRY));
    await settle();
    expect([asked('/community/me'), asked(CHAT)]).toEqual([2, 2]);
    expect(view.getByTestId(BODY)).toBeTruthy();
    expect(view.queryByText(DID_NOT_LOAD)).toBeNull();
  });
});
