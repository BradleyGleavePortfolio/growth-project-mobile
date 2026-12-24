/**
 * LO-1174 round 3: a person who IS let in and only had a bad moment gets the event, the rows and the card back with the
 * first good answer; and what the server took away stays away through a new start of the app and a fault of the server.
 * Real: the pages, the hooks, the app's query client library with the app's own rule for tries, the saved form of the
 * cache. Stood in: HTTP, the theme, icons, storage, the signed-in person. Fictional people.
 */
import React from 'react';
import { Text } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { dehydrate, hydrate, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CommonActions, createNavigationContainerRef, NavigationContainer, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

const mockGet = jest.fn();
const mockPost = jest.fn();
let mockRoster: unknown[] = [];
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a), patch: jest.fn(), put: jest.fn(), delete: jest.fn() },
  coachApi: { getClients: async () => ({ data: mockRoster }) },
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

import CommunityDmListScreen from '../CommunityDmListScreen';
import CommunityEventDetailScreen from '../CommunityEventDetailScreen';
import CommunityTabScreen from '../CommunityTabScreen';
import CoachDmListScreen from '../coach-dm/CoachDmListScreen';
import { queryClient as appClient, serializePersistedClient, settleAndClearQueryCache } from '../../../services/queryClient';

jest.setTimeout(60_000);
const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const [WS, COACH, EVENT, AT] = [uuid(1), mockUser.coach_id, uuid(62), '2026-12-20T10:00:00.000Z'];
const refused = (status: number, code?: string) => Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data: code ? { code } : {} } });
const NO_SIGNAL = Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' });
const throws = (e: Error) => () => { throw e; };
const [ME, ONE, DMS] = ['/community/me', `/community/events/${EVENT}`, `/community/workspaces/${WS}/dms`];

const nav = createNavigationContainerRef<ParamListBase>();
const Stack = createNativeStackNavigator();
/** The app's own rule for tries, without its seconds between them. */
const fresh = () => new QueryClient({ defaultOptions: { queries: { ...appClient.getDefaultOptions().queries, retryDelay: 1 }, mutations: { retry: false } } });
let client: QueryClient;
let calls: string[] = [];
let reads: Record<string, () => unknown>;
const mount = () => render(
  <QueryClientProvider client={client}>
    <NavigationContainer ref={nav}>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="CommunityTab">{() => <Text testID="community-home">home</Text>}</Stack.Screen>
        <Stack.Screen name="CommunityDmList" component={CommunityDmListScreen} />
        <Stack.Screen name="CommunitySpaces" component={CommunityTabScreen} />
        <Stack.Screen name="CoachDmList" component={CoachDmListScreen} />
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
  Object.assign(mockUser, { id: uuid(10), role: 'student', coach_id: uuid(20) });
  mockRoster = [];
  calls = [];
  client = fresh();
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
    [`/community/workspaces/${WS}/posts`]: () => ({ posts: [], next_before: null }),
  };
  mockGet.mockReset().mockImplementation(async (url: string) => {
    calls.push(url.split('?')[0]);
    const read = reads[url.split('?')[0]];
    if (!read) throw refused(404);
    return { data: await read(), headers: {} };
  });
  mockPost.mockReset().mockImplementation(async () => { throw NO_SIGNAL; });
});
afterEach(() => { client.clear(); });

const count = (url: string) => calls.filter((c) => c === url).length;
/** The app is closed and opened again: the memory is written as the app writes it, and read into a new client. */
const newStart = async (view: View) => {
  const saved = serializePersistedClient({ buster: '', timestamp: Date.now(), clientState: dehydrate(client, { shouldDehydrateQuery: () => true }) });
  await view.unmount();
  client.clear();
  client = fresh();
  hydrate(client, JSON.parse(saved).clientState);
};
const out = () => { let fail: (e: Error) => void = () => undefined; let ok: (v: unknown) => void = () => undefined; const p = new Promise((yes, no) => { ok = yes; fail = no; }); return { p, fail, ok }; };

describe('one event', () => {
  const [TITLE, SHUT, RETRY, GOING, SAID, WAIT] = ['Sunday walk along the river', 'This event did not load. Check your connection and try again.', 'community-event-detail-retry', 'community-event-rsvp-going', 'community-event-rsvp-error', 'community-event-detail-loading'];
  const sees = (view: View) => [!!view.queryByText(TITLE), !!view.queryByText(SHUT), !!view.queryByTestId(WAIT), !!view.queryByText('This event is gone')];
  const [THERE, GONE] = [[true, false, false, false], [false, true, false, false]];
  const open = async () => { const view = await mount(); await go('CommunityEventDetail', { eventId: EVENT }); return view; };

  it.each([401, 403, 404, 408])('A1 let in, a bad moment: a read is refused (%i) while Going is out and Going fails too; the next good answer brings the event back with no tap', async (status) => {
    const view = await open();
    const [good, read, answer] = [reads[ONE], out(), out()];
    let first = true;
    reads[ONE] = () => { if (first) { first = false; return read.p; } throw refused(status); };
    mockPost.mockImplementation(() => answer.p);
    await act(async () => { void client.refetchQueries({ queryKey: ['communityEvents'] }); });
    await press(view, GOING);
    await act(async () => { read.fail(refused(status)); });
    await settle();
    expect(sees(view)).toEqual(GONE);
    reads[ONE] = good; // the signal is back
    await act(async () => { answer.fail(NO_SIGNAL); });
    await settle();
    expect([sees(view), !!view.queryByTestId(GOING), !!view.queryByTestId('community-event-rsvp-going-state'), view.queryAllByTestId(SAID).length]).toEqual([THERE, true, false, 1]);
  });

  it('A2 the same with no signal after it: shut with Try again; left and opened with a signal: there, with no tap', async () => {
    const view = await open();
    const [good, answer] = [reads[ONE], out()];
    mockPost.mockImplementation(() => answer.p);
    await press(view, GOING);
    reads[ONE] = throws(refused(401));
    await again('communityEvents');
    reads[ONE] = throws(NO_SIGNAL);
    await act(async () => { answer.fail(NO_SIGNAL); });
    await settle();
    expect([sees(view), view.getByTestId(RETRY).props.accessibilityState?.disabled]).toEqual([GONE, false]);
    await back();
    reads[ONE] = good;
    await go('CommunityEventDetail', { eventId: EVENT });
    await settle();
    expect(sees(view)).toEqual(THERE);
  });

  it('A3 Going was taken by the server while a read was refused: the event is back with "going"', async () => {
    const view = await open();
    const answer = out();
    mockPost.mockImplementation(() => answer.p);
    await press(view, GOING);
    const good = reads[ONE]() as { event: object };
    reads[ONE] = throws(refused(401));
    await again('communityEvents');
    expect(sees(view)).toEqual(GONE);
    reads[ONE] = () => ({ event: { ...good.event, viewer_rsvp_status: 'going' } });
    await act(async () => { answer.ok({ data: { rsvp: { event_id: EVENT, user_id: uuid(10), status: 'going', created_at: AT, updated_at: AT } } }); });
    await settle();
    expect([sees(view), !!view.queryByTestId('community-event-rsvp-going-state')]).toEqual([THERE, true]);
  });

  it('A4 Going fails with no refusal at all and no signal after it: the old answer is put back, the buttons are the old ones', async () => {
    const view = await open();
    const answer = out();
    mockPost.mockImplementation(() => answer.p);
    await press(view, GOING);
    expect(!!view.queryByTestId('community-event-rsvp-going-state')).toBe(true);
    reads[ONE] = throws(NO_SIGNAL);
    await act(async () => { answer.fail(NO_SIGNAL); });
    await settle();
    expect([sees(view), !!view.queryByTestId(GOING), !!view.queryByTestId('community-event-rsvp-going-state'), view.queryAllByTestId(SAID).length]).toEqual([THERE, true, false, 1]);
  });

  it('A5 refused, then a fault of the server or too many requests: it stays away', async () => {
    const view = await open();
    reads[ONE] = throws(refused(403));
    await again('communityEvents');
    for (const next of [refused(500), refused(503), refused(429), NO_SIGNAL]) {
      reads[ONE] = throws(next);
      await press(view, RETRY);
      expect(sees(view)).toEqual(GONE);
    }
  });

  it('A6 the app is closed and opened again after a refusal, no signal: it stays away; the first good answer brings it', async () => {
    let view = await open();
    const good = reads[ONE];
    reads[ONE] = throws(refused(404));
    await again('communityEvents');
    await newStart(view);
    reads[ONE] = throws(NO_SIGNAL);
    view = await open();
    expect(sees(view)).toEqual(GONE);
    reads[ONE] = good;
    await press(view, RETRY);
    expect(sees(view)).toEqual(THERE);
  });

  it('A7 how often it asks: a refused read is three tries, as before, and none after; the same for a tap on Try again', async () => {
    const view = await open();
    reads[ONE] = throws(refused(404));
    calls = [];
    await again('communityEvents');
    await settle(80);
    const first = count(ONE);
    await press(view, RETRY);
    await settle(80);
    expect([first, count(ONE)]).toEqual([3, 6]);
  });

  it('A10 one event is refused: another one in the phone\'s memory is still there without a signal', async () => {
    const [OTHER, NAME] = [uuid(63), 'Evening stretch'];
    const one = (reads[ONE]() as { event: object }).event;
    reads[`/community/events/${OTHER}`] = () => ({ event: { ...one, id: OTHER, title: NAME } });
    const view = await open();
    await go('CommunityEventDetail', { eventId: OTHER });
    expect(view.queryByText(NAME)).toBeTruthy();
    reads[ONE] = throws(refused(404));
    reads[`/community/events/${OTHER}`] = throws(NO_SIGNAL);
    await again('communityEvents');
    expect(view.queryByText(NAME)).toBeTruthy();
  });

  it('A8 (note) a read that Going had taken back is refused late, after a newer good answer: the good answer stays', async () => {
    const view = await open();
    const [good, late] = [reads[ONE], out()];
    reads[ONE] = () => late.p;
    mockPost.mockImplementation(async () => { throw NO_SIGNAL; });
    await act(async () => { void client.refetchQueries({ queryKey: ['communityEvents'] }); });
    reads[ONE] = good;
    await press(view, GOING);
    expect(sees(view)).toEqual(THERE);
    await act(async () => { late.fail(refused(401)); });
    await settle();
    expect(sees(view)).toEqual(THERE);
  });

  it('A9 (note) the read of the person before is refused late, when the next person has the same event open: it stays', async () => {
    const view = await open();
    const [good, late] = [reads[ONE], out()];
    reads[ONE] = () => late.p;
    await act(async () => { void client.refetchQueries({ queryKey: ['communityEvents'] }); });
    await back();
    await act(async () => { await settleAndClearQueryCache(client); });
    reads[ONE] = good;
    await go('CommunityEventDetail', { eventId: EVENT });
    expect(sees(view)).toEqual(THERE);
    await act(async () => { late.fail(refused(401)); });
    await settle();
    expect(sees(view)).toEqual(THERE);
  });
});

describe('Messages', () => {
  const ROW = `dm-row-${WS}:u`, OWN = 'community-dmlist-prereq-retry', LIST = 'community-dmlist-threads-retry';
  const FORMS = ['CommunityDmList', 'CommunitySpaces'];
  const enter = async (view: View, route: string) => { await go(route); if (route === 'CommunitySpaces') await press(view, 'space-tab-dms'); await settle(); };
  const open = async (route: string) => { const view = await mount(); await enter(view, route); expect(await view.findByTestId(ROW)).toBeTruthy(); return view; };
  const sees = (view: View) => [!!view.queryByTestId(ROW), !!(view.queryByTestId(OWN) ?? view.queryByTestId(LIST)), !!view.queryByText('No conversations yet')];
  const [ROWS, SHUT] = [[true, false, false], [false, true, false]];

  it.each(FORMS)('B1 %s: /community/me refused, then a fault of the server, too many requests, no signal: closed each time; the good answer opens it with no tap', async (route) => {
    const view = await open(route);
    const good = reads[ME];
    for (const no of [refused(401), refused(403, 'community.workspace.no_access')]) {
      for (const next of [no, refused(500), refused(503), refused(429), NO_SIGNAL]) {
        reads[ME] = throws(next);
        await again('community', 'me');
        expect(sees(view)).toEqual(SHUT);
      }
      reads[ME] = good;
      await again('community', 'me');
      expect(sees(view)).toEqual(ROWS);
      for (const next of [refused(500), refused(429), NO_SIGNAL]) { // a good answer ends the refusal: alone these close nothing
        reads[ME] = throws(next);
        await again('community', 'me');
        expect(sees(view)).toEqual(ROWS);
      }
      reads[ME] = good;
      await again('community', 'me');
    }
  });

  it.each(FORMS)('B2 %s: the app is closed and opened again after a refusal of /community/me or of the list, no signal: closed; then the good answers', async (route) => {
    for (const [url, what, no] of [[ME, 'me', refused(401)], [DMS, 'dms', refused(404, 'community.dm.not_found')]] as const) {
      let view = await open(route);
      const good = { ...reads };
      reads[url] = throws(no);
      await again('community', what);
      expect(sees(view)).toEqual(SHUT);
      await newStart(view);
      reads[ME] = reads[DMS] = throws(NO_SIGNAL);
      view = await mount();
      await enter(view, route);
      expect([what, ...sees(view)]).toEqual([what, ...SHUT]);
      Object.assign(reads, good);
      await again('community', 'me');
      if (view.queryByTestId(LIST)) await press(view, LIST);
      expect(sees(view)).toEqual(ROWS);
      await view.unmount();
      client.clear();
    }
  });

  it('B3 the list refused by a bad moment that closes nothing (401, 403 and 404 alone, 500, 429, no signal): the rows stay', async () => {
    const view = await open('CommunityDmList');
    for (const next of [refused(401), refused(403), refused(404), refused(500), refused(429), NO_SIGNAL]) {
      reads[DMS] = throws(next);
      await again('community', 'dms');
      expect(sees(view)).toEqual(ROWS);
    }
  });

  it('B4 how often it asks: a closed no once, no signal after it once; 401 three times, as before', async () => {
    await open('CommunityDmList');
    const asked: number[] = [];
    for (const next of [refused(403, 'community.workspace.no_access'), NO_SIGNAL, refused(401), NO_SIGNAL]) {
      reads[ME] = throws(next);
      calls = [];
      await again('community', 'me');
      await settle(60);
      asked.push(count(ME));
    }
    expect(asked).toEqual([1, 1, 3, 3]);
  });

  it('B5 the list was closed; the page is back in front with a signal: the rows are there with no tap', async () => {
    const view = await open('CommunityDmList');
    const good = reads[DMS];
    reads[DMS] = throws(refused(404, 'community.dm.not_found'));
    await again('community', 'dms');
    expect(sees(view)).toEqual(SHUT);
    await go('CommunityEventDetail', { eventId: EVENT });
    reads[DMS] = good;
    await back();
    expect(sees(view)).toEqual(ROWS);
  });

  it('N1 (note) the list was closed, Try again is tapped and the read is out: something on the page says so', async () => {
    const view = await open('CommunityDmList');
    reads[DMS] = throws(refused(404, 'community.dm.not_found'));
    await again('community', 'dms');
    reads[DMS] = () => new Promise(() => undefined);
    await press(view, LIST);
    const words = view.queryAllByText(/./).map((t) => String(t.props.children)).filter((t) => !['home', 'Messages', 'Back'].includes(t));
    expect(words).not.toEqual([]);
  });

  it('C1 the former coach\'s card: a bad moment keeps its time, a closed answer takes the time and leaves the card; the next good answer brings the time', async () => {
    const [OLD, OLDWS] = [uuid(21), uuid(2)];
    const me = reads[ME]() as object;
    reads[ME] = () => ({ ...me, former_coach_dms: [{ workspace_id: OLDWS, coach_user_id: OLD, coach_display_name: 'Robin Hale' }] });
    const theirs = `/community/workspaces/${OLDWS}/dms`;
    const good = () => ({ threads: [{ thread_id: `${OLDWS}:t`, workspace_id: OLDWS, other_user_id: OLD, created_at: AT, last_message_at: AT }] });
    reads[theirs] = good;
    const view = await open('CommunityDmList');
    const card = () => [!!view.queryByTestId('dm-former-coach'), !!view.queryByTestId('dm-former-coach')?.props.accessibilityValue?.text];
    expect(card()).toEqual([true, true]);
    for (const next of [refused(401), refused(500), NO_SIGNAL]) {
      reads[theirs] = throws(next);
      await again('community', 'dms', OLDWS);
      expect([...card(), ...sees(view)]).toEqual([true, true, ...ROWS]);
    }
    reads[theirs] = throws(refused(404, 'community.dm.not_found'));
    await again('community', 'dms', OLDWS);
    expect([...card(), ...sees(view)]).toEqual([true, false, ...ROWS]);
    reads[theirs] = good;
    await back();
    await enter(view, 'CommunityDmList');
    expect(card()).toEqual([true, true]);
  });
});

describe('the coach\'s Direct messages', () => {
  const [ROW, RETRY] = [`coach-dm-row-${uuid(31)}`, 'coach-dm-list-retry'];
  const sees = (view: View) => [!!view.queryByTestId(ROW), !!view.queryByTestId(RETRY), !!view.queryByTestId('coach-dm-list-empty'), !!view.queryByTestId('coach-dm-list-loading')];
  const [ROWS, SHUT] = [[true, false, false, false], [false, true, false, false]];
  beforeEach(() => {
    Object.assign(mockUser, { id: uuid(20), role: 'coach', coach_id: null });
    mockRoster = [{ id: uuid(31), name: 'Ana Ruiz' }];
    reads[DMS] = () => ({ threads: [{ thread_id: `${WS}:u`, workspace_id: WS, other_user_id: uuid(31), created_at: AT, last_message_at: AT }] });
  });
  const open = async () => { const view = await mount(); await go('CoachDmList'); await settle(); expect(sees(view)).toEqual(ROWS); return view; };

  it('D1 a coach with a bad moment, on the list or on /community/me, a refusal too: every row stays', async () => {
    const view = await open();
    const good = reads[DMS];
    for (const next of [refused(401), refused(403), refused(404), refused(408), refused(500), refused(503), refused(429), NO_SIGNAL]) {
      reads[DMS] = throws(next);
      await again('community', 'dms');
      expect(sees(view)).toEqual(ROWS);
    }
    reads[DMS] = good;
    for (const next of [refused(401), refused(403, 'community.workspace.no_access'), refused(500), NO_SIGNAL]) {
      reads[ME] = throws(next);
      await again('community', 'me');
      expect(sees(view)).toEqual(ROWS);
    }
  });

  it('D2 the list closed by the server: did not load, never an empty list; no signal after it the same; the first good answer brings the rows, by a tap and by coming back', async () => {
    const view = await open();
    const good = reads[DMS];
    for (const way of ['tap', 'coming back']) {
      reads[DMS] = throws(refused(404, 'community.dm.not_found'));
      await again('community', 'dms');
      expect([way, ...sees(view)]).toEqual([way, ...SHUT]);
      reads[DMS] = throws(NO_SIGNAL);
      await press(view, RETRY);
      expect([way, ...sees(view)]).toEqual([way, ...SHUT]);
      if (way === 'coming back') await back();
      reads[DMS] = good;
      if (way === 'tap') await press(view, RETRY); else await go('CoachDmList');
      await settle();
      expect([way, ...sees(view)]).toEqual([way, ...ROWS]);
    }
  });
});
