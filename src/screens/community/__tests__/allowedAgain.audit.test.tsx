/**
 * AUDIT LS round 3 on growth-project-mobile#1174: what a refused read leaves behind for a person who IS let in and only
 * had a bad moment (one event, Messages, Direct messages of the coach, the card of the former coach), and what could still
 * bring a refused answer back. Real: React Navigation, the pages, the hooks, the query client. Stood in: HTTP, the theme,
 * icons, storage, realtime, the signed-in person. Fictional people.
 */
import React from 'react';
import { Text } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider, dehydrate, hydrate } from '@tanstack/react-query';
import { CommonActions, createNavigationContainerRef, NavigationContainer, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

const mockGet = jest.fn();
const mockPost = jest.fn();
const mockGetClients = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a), patch: jest.fn(), put: jest.fn(), delete: jest.fn() },
  coachApi: { getClients: (...a: unknown[]) => mockGetClients(...a) },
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
const mockClient = { id: '00000010-0000-4000-8000-000000000000', role: 'student', name: 'Jordan Lee', firstName: 'Jordan', coach_id: '00000020-0000-4000-8000-000000000000' as string | null };
const mockCoach = { id: '00000020-0000-4000-8000-000000000000', role: 'coach', name: 'Sam Carter', firstName: 'Sam', coach_id: null as string | null };
const mockWho = { user: mockClient };
jest.mock('../../../hooks/useCurrentUser', () => ({ ...jest.requireActual('../../../hooks/useCurrentUser'), useCurrentUser: () => mockWho.user }));

import CommunityDmListScreen from '../CommunityDmListScreen';
import CommunityEventDetailScreen from '../CommunityEventDetailScreen';
import CommunityTabScreen from '../CommunityTabScreen';
import CoachDmListScreen from '../coach-dm/CoachDmListScreen';
import CoachDmEntry from '../coach-dm/CoachDmEntryRow';
import { queryClient, serializePersistedClient, settleAndClearQueryCache } from '../../../services/queryClient';
import { refreshDmReadsIn } from '../../../services/dmReads';

jest.setTimeout(60_000);

const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const [WS, COACH, OTHER, EVENT] = [uuid(1), mockCoach.id, uuid(33), uuid(62)];
const AT = '2026-12-20T10:00:00.000Z';
const says = (status: number, code?: string) => () => { throw Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data: code ? { code } : {} } }); };
const noSignal = () => { throw Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' }); };

const nav = createNavigationContainerRef<ParamListBase>();
const Stack = createNativeStackNavigator();
let client: QueryClient;
let reads: Record<string, () => unknown>;
const mount = () => render(
  <QueryClientProvider client={client}>
    <NavigationContainer ref={nav}>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="CommunityTab">{() => (mockWho.user === mockCoach ? <CoachDmEntry /> : <Text testID="community-home">home</Text>)}</Stack.Screen>
        <Stack.Screen name="CoachCommunityDmList" component={CoachDmListScreen} />
        <Stack.Screen name="CommunityEventDetail" component={CommunityEventDetailScreen} />
        <Stack.Screen name="CommunityDmList" component={CommunityDmListScreen} />
        <Stack.Screen name="CommunitySpaces" component={CommunityTabScreen} />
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
  mockWho.user = mockClient;
  mockGetClients.mockReset().mockImplementation(async () => ({ data: [{ id: OTHER, name: 'Riley Park', archived_at: null }, { id: uuid(34), name: 'Maya Chen', archived_at: null }] }));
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

const RETRY = 'community-event-detail-retry';
/** What of the event stands on the page. */
const seen = (view: View) => ({ title: !!view.queryByText('Sunday walk along the river'), link: !!view.queryByTestId('community-event-detail-link'), didNotLoad: !!view.queryByTestId(RETRY), going: !!view.queryByTestId('community-event-rsvp-going-state') });
const SHUT = { title: false, link: false, didNotLoad: true, going: false };
const OPEN = { title: true, link: true, didNotLoad: false, going: false };
const GOING = { ...OPEN, going: true };
const openEvent = async () => { const view = await mount(); await go('CommunityEventDetail', { eventId: EVENT }); expect(seen(view)).toEqual(OPEN); return view; };
/** A read or an answer that is out until the test lets it end. */
type End = { ok: (v: unknown) => void; no: (status: number, code?: string) => void; lost: () => void };
const held = () => {
  const end: End[] = [];
  const read = () => new Promise((ok, fail) => {
    const as = (f: () => unknown) => { try { f(); } catch (e) { fail(e); } };
    end.push({ ok, no: (st, code) => as(says(st, code)), lost: () => as(noSignal) });
  });
  return { end, read };
};
const calls = (url: string) => mockGet.mock.calls.filter(([u]) => String(u).split('?')[0] === url).length;
const rsvp = (status: string) => ({ rsvp: { event_id: EVENT, user_id: mockClient.id, status, created_at: AT, updated_at: AT } });
/** The app is closed and started again: what the phone saved is what the next start has. */
const restart = () => {
  const saved = JSON.parse(serializePersistedClient({ buster: 'b', timestamp: Date.now(), clientState: dehydrate(client, { shouldDehydrateQuery: () => true }) }));
  client.clear();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000 }, mutations: { retry: false } } });
  hydrate(client, saved.clientState);
};

describe('one event: a person who is let in, and had a bad moment', () => {
  it.each([[401], [403], [404], [410]])('V1 one read with the tries of the app, refused once (%i), then given: the event is there again without a tap', async (status) => {
    const view = await openEvent();
    client.setDefaultOptions({ queries: { retry: 2, retryDelay: 100, staleTime: 30_000 } });
    let n = 0;
    reads[ONE] = () => { n += 1; return n === 1 ? says(status)() : event()(); };
    await back();
    await act(async () => { await client.invalidateQueries({ queryKey: ['communityEvents'] }); });
    await go('CommunityEventDetail', { eventId: EVENT });
    const between = seen(view);
    await settle(300);
    expect([n, between, seen(view)]).toEqual([2, SHUT, OPEN]);
  });

  it.each([[400], [403], [404], [409], [429], [500], [0]])('V2 "Going" alone fails (%i, 0 is no signal), the event is still given: it stays, with the old answer, and with no signal after it too', async (status) => {
    const view = await openEvent();
    mockPost.mockImplementation(async () => (status ? says(status)() : noSignal()));
    await press(view, 'community-event-rsvp-going');
    await settle(80);
    const at = [seen(view), !!view.queryByTestId('community-event-rsvp-error')];
    reads[ONE] = noSignal;
    await again('communityEvents');
    expect([...at, seen(view)]).toEqual([OPEN, true, OPEN]);
  });

  it('V3 "Going" with no signal at all, then the signal is back and it is tapped again: the answer stands', async () => {
    const view = await openEvent();
    reads[ONE] = noSignal;
    await press(view, 'community-event-rsvp-going');
    const without = seen(view);
    mockPost.mockImplementation(async () => ({ data: rsvp('going') }));
    reads[ONE] = event({ viewer_rsvp_status: 'going' });
    await press(view, 'community-event-rsvp-going');
    await settle(80);
    expect([without, seen(view)]).toEqual([OPEN, GOING]);
  });

  it('V4 a read is refused once while "Going" is on its way, the answer is taken: the event is back with it, or with Try again', async () => {
    const view = await openEvent();
    const [read, answer] = [held(), held()];
    reads[ONE] = read.read;
    mockPost.mockImplementation(answer.read);
    await act(async () => { void client.refetchQueries({ queryKey: ['communityEvents'] }); });
    await press(view, 'community-event-rsvp-going');
    await act(async () => { read.end[0].no(404); });
    await settle();
    const refused = seen(view);
    reads[ONE] = noSignal;
    await act(async () => { answer.end[0].ok({ data: rsvp('going') }); });
    await settle();
    const lost = seen(view);
    reads[ONE] = event({ viewer_rsvp_status: 'going' });
    await press(view, RETRY);
    expect([refused, lost, seen(view)]).toEqual([SHUT, SHUT, GOING]);
  });

  it.each([[503], [429], [0]])('V5 refused (404), then %i (0 is no signal), Back and in again: it stays away; the first good answer opens it, and no signal after that leaves it', async (status) => {
    const view = await openEvent();
    reads[ONE] = says(404);
    await again('communityEvents');
    reads[ONE] = status ? says(status) : noSignal;
    await press(view, RETRY);
    const at = [seen(view)];
    await back();
    await go('CommunityEventDetail', { eventId: EVENT });
    at.push(seen(view));
    reads[ONE] = event();
    await press(view, RETRY);
    at.push(seen(view));
    reads[ONE] = noSignal;
    await again('communityEvents');
    at.push(seen(view));
    expect(at).toEqual([SHUT, SHUT, OPEN, OPEN]);
  });

  it('V6 (late) an older read, given up for "Going", is refused after a newer one was good: the event stays', async () => {
    const view = await openEvent();
    const old = held();
    reads[ONE] = old.read;
    await act(async () => { void client.refetchQueries({ queryKey: ['communityEvents'] }); });
    mockPost.mockImplementation(async () => ({ data: rsvp('going') }));
    await settle(10);
    reads[ONE] = event({ viewer_rsvp_status: 'going' });
    await press(view, 'community-event-rsvp-going');
    await settle(80);
    expect(seen(view)).toEqual(GOING);
    await act(async () => { old.end[0].no(404); });
    await settle();
    expect(seen(view)).toEqual(GOING);
  });

  it('V7 (late) the read of the person before is refused after the next one signed in and opened the event: it stays', async () => {
    const view = await openEvent();
    const old = held();
    reads[ONE] = old.read;
    await act(async () => { void client.refetchQueries({ queryKey: ['communityEvents'] }); });
    await settle(10);
    await back();
    await act(async () => { await settleAndClearQueryCache(client); });
    reads[ONE] = event();
    await go('CommunityEventDetail', { eventId: EVENT });
    expect(seen(view)).toEqual(OPEN);
    await act(async () => { old.end[0].no(401); });
    await settle();
    expect(seen(view)).toEqual(OPEN);
  });

  it('V9 how often it asks, by the rule of the app: a refused event three times in one read, and never again by itself', async () => {
    const view = await openEvent();
    const ask = queryClient.getDefaultOptions().queries?.retry as (n: number, e: unknown) => boolean;
    client.setDefaultOptions({ queries: { retry: ask, retryDelay: 20, staleTime: 30_000 } });
    await back(); await go('CommunityEventDetail', { eventId: EVENT });
    const before = calls(ONE);
    reads[ONE] = says(404, 'community.event.not_found');
    await act(async () => { await client.refetchQueries({ queryKey: ['communityEvents'] }); });
    await settle(1200);
    expect([calls(ONE) - before, seen(view)]).toEqual([3, SHUT]);
  });

  it('V8 refused, the app closed and started again without a signal: it stays away; not refused: it is there', async () => {
    let view = await openEvent();
    await view.unmount(); restart();
    reads[ONE] = noSignal;
    view = await mount();
    await go('CommunityEventDetail', { eventId: EVENT });
    const kept = seen(view);
    reads[ONE] = says(404);
    await again('communityEvents');
    await view.unmount(); restart();
    reads[ONE] = noSignal;
    view = await mount();
    await go('CommunityEventDetail', { eventId: EVENT });
    expect([kept, seen(view)]).toEqual([OPEN, SHUT]);
  });
});

const ROWS = [`dm-row-${WS}:t0`, `dm-row-${WS}:t1`];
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
describe.each(['CommunityDmList', 'CommunitySpaces'])('Messages, %s', (form) => {
  it('D1 /community/me refused, then a fault, too many requests, a wrong shape, no signal: closed; the first good answer opens it, and no signal after that leaves it', async () => {
    const view = await openList(form);
    const at: object[] = [];
    for (const read of [says(403, 'community.workspace.no_access'), says(503), says(429), () => ({ nonsense: true }), noSignal]) { reads[ME] = read; await again('community', 'me'); at.push(list(view)); }
    reads[ME] = me(); await again('community', 'me'); at.push(list(view));
    reads[ME] = noSignal; await again('community', 'me'); at.push(list(view));
    expect(at).toEqual([...Array(5).fill(CLOSED), ALL, ALL]);
  });

  it('D2 (told) refused with the tries of the app still to come, a ping reads again, and there is no signal', async () => {
    const view = await openList(form);
    client.setDefaultOptions({ queries: { retry: 2, retryDelay: 150, staleTime: 30_000 } });
    let n = 0;
    reads[ME] = () => { n += 1; return n === 1 ? says(401)() : noSignal(); };
    await back(); await go(form); if (form === 'CommunitySpaces') await press(view, 'space-tab-dms');
    await act(async () => { void client.refetchQueries({ queryKey: ['community', 'me'] }); });
    await settle(40);
    await act(async () => { void client.invalidateQueries({ queryKey: ['community', 'me'] }); });
    await settle(800);
    expect([n > 1, list(view)]).toEqual([true, CLOSED]);
  });

  it('D3 refused, the app closed and started again without a signal: closed; the first good answer opens it', async () => {
    let view = await openList(form);
    reads[ME] = says(403);
    await again('community', 'me');
    await view.unmount(); restart();
    reads[ME] = noSignal; reads[DMS] = noSignal;
    view = await openList(form);
    const at = [list(view)];
    reads[ME] = me(); reads[DMS] = threads(COACH, OTHER);
    await again('community');
    at.push(list(view));
    expect(at).toEqual([CLOSED, ALL]);
  });

  it('D4 the list closed once, and the person is let in: a message that comes in opens it by itself; so does Try again, with one read', async () => {
    const view = await openList(form);
    const at: object[] = [];
    reads[DMS] = says(404, 'community.dm.not_found'); await again('community', 'dms'); at.push(list(view));
    reads[DMS] = threads(COACH, OTHER);
    await act(async () => { refreshDmReadsIn(client); }); await settle(80); at.push(list(view));
    reads[DMS] = says(404, 'community.dm.not_found'); await again('community', 'dms'); at.push(list(view));
    reads[DMS] = threads(COACH, OTHER);
    const before = [calls(DMS), calls(ME)];
    await press(view, 'community-dmlist-threads-retry'); await settle(80); at.push(list(view));
    expect([at, calls(DMS) - before[0], calls(ME) - before[1]]).toEqual([[CLOSED, ALL, CLOSED, ALL], 1, 0]);
  });

  it('D5 how often it asks, by the rule of the app: a closed answer once, without a signal once, given once; the list closed once; never in a circle', async () => {
    const view = await openList(form);
    const ask = (error: unknown, count: number) => (queryClient.getDefaultOptions().queries?.retry as (n: number, e: unknown) => boolean)(count, error);
    client.setDefaultOptions({ queries: { retry: (n, e) => ask(e, n), retryDelay: 1, staleTime: 30_000 } });
    await back(); await go(form); if (form === 'CommunitySpaces') await press(view, 'space-tab-dms');
    const asked: number[] = [];
    for (const read of [says(403, 'community.workspace.no_access'), noSignal, me()]) {
      const before = calls(ME); reads[ME] = read;
      await act(async () => { await client.refetchQueries({ queryKey: ['community', 'me'] }); }); await settle(200);
      asked.push(calls(ME) - before);
    }
    const before = calls(DMS); reads[DMS] = says(404, 'community.dm.not_found');
    await act(async () => { await client.refetchQueries({ queryKey: ['community', 'dms'] }); }); await settle(200);
    asked.push(calls(DMS) - before);
    expect([asked, list(view)]).toEqual([[1, 1, 1, 1], CLOSED]);
  });
});

describe('the former coach on the list of conversations', () => {
  const [WS2, FORMER] = [uuid(2), uuid(21)];
  const DMS2 = `/community/workspaces/${WS2}/dms`;
  const oldThread = () => ({ threads: [{ thread_id: `${WS2}:t`, workspace_id: WS2, other_user_id: FORMER, created_at: AT, last_message_at: AT }] });
  const card = (view: View) => { const c = view.queryByTestId('dm-former-coach'); return [!!c, !!c?.props.accessibilityValue?.text]; };
  it('F1 closed once, then given: the card stands all the time, its time goes, and is back when Messages is opened again or a message comes', async () => {
    reads[ME] = me({ former_coach_dms: [{ workspace_id: WS2, coach_user_id: FORMER, coach_display_name: 'Alex Stone' }] });
    reads[DMS2] = oldThread;
    const view = await openList('CommunityDmList');
    const at = [card(view)];
    reads[DMS2] = says(404, 'community.dm.not_found'); await again('community', 'dms', WS2); at.push(card(view));
    reads[DMS2] = noSignal; await again('community', 'dms', WS2); at.push(card(view));
    reads[DMS2] = oldThread; await back(); await go('CommunityDmList'); await settle(); at.push(card(view));
    reads[DMS2] = says(404, 'community.dm.not_found'); await again('community', 'dms', WS2); at.push(card(view));
    reads[DMS2] = oldThread; await act(async () => { refreshDmReadsIn(client); }); await settle(80); at.push(card(view));
    reads[DMS2] = noSignal; await again('community', 'dms', WS2); at.push(card(view));
    expect(at).toEqual([[true, true], [true, false], [true, false], [true, true], [true, false], [true, true], [true, true]]);
  });
});

describe('Direct messages of the coach', () => {
  const COACH_ROWS = [`coach-dm-row-${OTHER}`, `coach-dm-row-${uuid(34)}`];
  const coachList = (view: View) => ({ rows: COACH_ROWS.filter((id) => view.queryByTestId(id)).length, none: !!view.queryByText('No conversations yet'), didNotLoad: !!view.queryByTestId('coach-dm-list-retry'), wait: !!view.queryByTestId('coach-dm-list-loading') });
  const HAS = { rows: 2, none: false, didNotLoad: false, wait: false };
  const NOT = { rows: 0, none: false, didNotLoad: true, wait: false };
  const count = (view: View) => view.queryByTestId('coach-dm-entry-count')?.children.join('') ?? null;
  const openCoach = async () => {
    mockWho.user = mockCoach; reads[DMS] = threads(OTHER, uuid(34));
    const view = await mount(); await settle(); await go('CoachCommunityDmList'); await settle();
    expect(coachList(view)).toEqual(HAS);
    return view;
  };

  it('K1 no signal, a fault, too many requests, a 404 alone, on each of the three reads: the rows stay', async () => {
    const view = await openCoach();
    const at: object[] = [];
    for (const read of [noSignal, says(503), says(429), says(404)]) {
      reads[ME] = read; reads[DMS] = read; mockGetClients.mockImplementation(async () => read());
      await again('community'); await again('coach'); at.push(coachList(view));
    }
    expect(at).toEqual(Array(4).fill(HAS));
  });

  it('K2 closed once, and the coach is let in: "did not load" with Try again; one read brings the rows, and nothing else is asked', async () => {
    const view = await openCoach();
    reads[DMS] = says(404, 'community.dm.not_found'); await again('community', 'dms');
    const closed = coachList(view);
    reads[DMS] = threads(OTHER, uuid(34));
    const before = [calls(DMS), calls(ME), mockGetClients.mock.calls.length];
    await press(view, 'coach-dm-list-retry'); await settle(80);
    expect([closed, coachList(view), calls(DMS) - before[0], calls(ME) - before[1], mockGetClients.mock.calls.length - before[2]]).toEqual([NOT, HAS, 1, 0, 0]);
  });

  it('K3 closed, then no signal and Try again, Back and in again: never an empty inbox, never an endless wait; opened with a signal the rows are there without a tap', async () => {
    const view = await openCoach();
    reads[DMS] = says(404, 'community.dm.not_found'); await again('community', 'dms');
    reads[DMS] = noSignal;
    await press(view, 'coach-dm-list-retry'); await settle(80);
    const at = [coachList(view)];
    const row = [];
    await back(); row.push(count(view)); await go('CoachCommunityDmList'); await settle(80); at.push(coachList(view));
    await back(); reads[DMS] = threads(OTHER, uuid(34)); await go('CoachCommunityDmList'); await settle(80); at.push(coachList(view));
    await back(); row.push(count(view));
    expect([at, row]).toEqual([[NOT, NOT, HAS], [null, '2 conversations']]);
  });

  it('K4 closed once, then a message comes in: the rows are back by themselves', async () => {
    const view = await openCoach();
    reads[DMS] = says(404, 'community.dm.not_found'); await again('community', 'dms');
    const closed = coachList(view);
    reads[DMS] = threads(OTHER, uuid(34));
    await act(async () => { refreshDmReadsIn(client); }); await settle(80);
    expect([closed, coachList(view)]).toEqual([NOT, HAS]);
  });

  it('K5 /community/me refused, then no signal: the rows of the coach stay as before', async () => {
    const view = await openCoach();
    const at: object[] = [];
    for (const read of [says(403), noSignal]) { reads[ME] = read; await again('community', 'me'); at.push(coachList(view)); }
    expect(at).toEqual([HAS, HAS]);
  });
});
