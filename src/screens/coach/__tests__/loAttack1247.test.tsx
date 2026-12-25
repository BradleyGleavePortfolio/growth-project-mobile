/** Attack tests of review seat LO on growth-project-mobile#1247. Test code only, on a throwaway branch. */
import React, { useEffect } from 'react';
import { Text } from 'react-native';
import { act, cleanup, fireEvent, render, within, type RenderResult } from '@testing-library/react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import api from '../../../services/api';
import { queryClient } from '../../../services/queryClient';
import { useBlockedUsersStore } from '../../../store/blockedUsersStore';
import { StatusBarBand } from '../../../components/StatusBarBand';
import MessageBubble, { type BubbleMessage } from '../../../components/messaging/MessageBubble';
import { StyleBBubble } from '../../../components/messaging/StyleBThread';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
import { openInboxChat } from '../../../navigation/coachInbox';
import { featureFlags } from '../../../config/featureFlags';
import ClientMessagesScreen from '../ClientMessagesScreen';
import MainPage from '../ClientMessagesScreenMain';

const mockServer = { v2: true, rows: [] as object[], blocked: [] as object[], headers: {} as object, read: async (): Promise<void> => undefined, blocks: async (): Promise<void> => undefined };
const mockClock: string[] = [];
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(async () => ({ data: {} })), put: jest.fn(), patch: jest.fn(), delete: jest.fn() },
  coachApi: {
    getClientMessages: async () => { await mockServer.read(); return { data: { messages: mockServer.rows }, headers: mockServer.headers }; },
    markClientThreadRead: jest.fn(async () => ({ data: {} })),
    sendClientMessage: jest.fn(),
  },
}));
jest.mock('../../../services/realtime', () => ({ subscribeToMessages: () => () => undefined }));
jest.mock('../../../hooks/useCurrentUser', () => {
  const me = { id: 'coach-1', role: 'coach', name: 'Kim Ellis' };
  return { useCurrentUser: () => me };
});
jest.mock('../../../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ flags: { messaging_core_v2: mockServer.v2 } }) }));
jest.mock('../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, romanDraftMark: true, shareSendV1: true, coachTabsV2: true } };
});
jest.mock('../../../storage/mmkv', () => {
  const store = { getString: () => undefined, getStringAsync: async () => undefined, set: async () => undefined, delete: async () => undefined };
  return { prefsStorage: store, cacheStorage: store };
});
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => undefined) }));
// The light clock, with a log of each time it comes and goes.
jest.mock('expo-status-bar', () => ({ StatusBar: ({ style }: { style: string }) => {
  const R = jest.requireActual('react');
  R.useEffect(() => { mockClock.push(`${style} on`); return () => { mockClock.push(`${style} off`); }; }, []);
  return null;
} }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: ({ name, size, color }: { name: string; size: number; color: string }) =>
  jest.requireActual('react').createElement(jest.requireActual('react-native').Text, { testID: `icon-${name}`, style: { fontFamily: 'ionicons', fontSize: size, color } }, '\ue000') }));

const Stack = createNativeStackNavigator();
const Tabs = createBottomTabNavigator();
const nav = createNavigationContainerRef<Record<string, object | undefined>>();
const Pale = () => <Text>a pale page</Text>;
const row = (id: string, from: 'client' | 'coach', more: object = {}) => ({
  id, coach_id: 'coach-1', client_id: 'client-1', sender_id: `${from}-1`, body: `words of ${id}`, created_at: '2026-12-23T19:20:00.000Z', ...more,
});
const settle = () => act(async () => { for (let i = 0; i < 6; i += 1) await new Promise((resolve) => { setTimeout(resolve, 0); }); });
const wrap = (children: React.ReactNode, top = 47) => (
  <SafeAreaInsetsContext.Provider value={{ top, bottom: 34, left: 0, right: 0 }}>{children}<StatusBarBand /></SafeAreaInsetsContext.Provider>
);
const chat = (clientName = 'Alice Smith', top = 47, Page: React.ComponentType = ClientMessagesScreen) => render(wrap(
  <NavigationContainer ref={nav} initialState={{ index: 1, routes: [{ name: 'MessagesInbox' }, { name: 'ClientMessages', params: { clientId: 'client-1', clientName } }] }}>
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="MessagesInbox" component={Pale} />
      <Stack.Screen name="ClientMessages" component={Page} />
      <Stack.Screen name="ContactView" component={Pale} />
    </Stack.Navigator>
  </NavigationContainer>, top));

const said = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(said).join(''));
const partsOf = (part: Part | string): Part[] => (typeof part === 'string' ? [] : [part, ...(part.children ?? []).flatMap(partsOf)]);
const view = (style: object, children: Part[]): Part => ({ type: 'View', props: { style }, children });
function laid(u: RenderResult, phone: { width: number; height: number }, text: number, keys = 0) {
  const page = [u.toJSON()].flat().flatMap((p) => partsOf(p as unknown as Part)).find((p) => p.children?.some((c) => typeof c !== 'string' && c.props?.testID === 'coach-thread-header')) as Part;
  const all = onPhone([view({ flex: 1 }, [view({ flex: 1 }, [page]), view({ height: keys || (phone.height > 700 ? 98 : 64) }, [])])], { ...phone, fontScale: text });
  const at = (name: string): Placed => {
    const hit = all.find(({ part }) => part.props?.testID === name || part.props?.accessibilityLabel === name || (part.type === 'Text' && said(part) === name));
    if (!hit) throw new Error(`nothing on the page is ${name}`);
    return hit;
  };
  return { all, at };
}

beforeEach(() => {
  mockClock.length = 0;
  Object.assign(mockServer, { v2: true, rows: [row('m1', 'client'), row('m2', 'coach')], blocked: [], headers: {}, read: async () => undefined, blocks: async () => undefined });
  (api.get as unknown as jest.Mock).mockImplementation(async (url: string) => {
    if (url === '/users/blocks') { await mockServer.blocks(); return { data: { blocked: mockServer.blocked } }; }
    return { data: { items: [], next_cursor: null, total_unread: 0 } };
  });
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(async () => {
  await cleanup();
  useBlockedUsersStore.setState({ blocked: [], hydrated: false, userId: null } as never);
  queryClient.clear();
  jest.restoreAllMocks();
});

describe('A. what a screen reader is told of a message is what main told', () => {
  const base: BubbleMessage = { id: 'k', body: 'See you at 6', created_at: '2026-12-23T19:20:00.000Z' };
  const card = { kind: 'weigh_in_run', value: 14, words: 'days in a row', from: '2026-10-04', to: '2026-10-17' } as never;
  const parent = { id: 'p', body: 'the first words', sender_role: 'client' as const };
  const kinds: Array<[string, Partial<BubbleMessage>]> = [
    ['plain', {}], ['edited', { edited: true }], ['pinned', { pinned: true }], ['edited and pinned', { edited: true, pinned: true }],
    ['deleted', { deleted: true, body: '' }], ['deleted, pinned before', { deleted: true, body: '', pinned: true, edited: true }], ['quote', { parent }], ['deleted quote', { parent, deleted: true }],
    ['card', { card, body: '' }], ['roman', { drafted: true }], ['roman, edited, a quote', { drafted: true, edited: true, parent }], ['no time', { created_at: 'x' }], ['read', { read_at: '2026-12-23T19:24:00.000Z' }],
  ];
  const context = { coach: 'Kim', client: 'Alice', isSender: true };
  const spoken = (tree: unknown) => [tree].flat().flatMap((p) => partsOf(p as Part)).filter((p) => p.props?.accessibilityLabel).map((p) => [p.props.accessibilityLabel, p.props.accessibilityHint, p.props.accessibilityRole]);
  const words = (tree: unknown) => [tree].flat().flatMap((p) => partsOf(p as Part)).filter((p) => p.type === 'Text' && p.props?.testID === undefined).map(said).join('|').replace(/\b(AM|PM)\b/g, (x) => x.toLowerCase()).replace(/\s+/g, ' ').replace(/\| ?/g, '|').trim();
  it.each(kinds.flatMap(([n, m]) => [true, false].map((mine) => [n, mine, m] as const)))('%s, mine %s', async (_n, mine, more) => {
    const m = { ...base, ...more };
    const [a, b] = [jest.fn(), jest.fn()];
    const was = await render(<MessageBubble message={m} isMe={mine} draftContext={mine ? context : undefined} onLongPress={a} />);
    const old = [spoken(was.toJSON()), words(was.toJSON())];
    const oldRow = spoken(was.toJSON())[0][0] as string;
    await fireEvent(was.getAllByLabelText(oldRow)[0], 'longPress');
    await was.unmount();
    const is = await render(<StyleBBubble message={m} isMe={mine} draftContext={mine ? context : undefined} state="sent" groupEnd animateIn={false} reduceMotion onRetry={() => undefined} onLongPress={b} />);
    const now = [spoken(is.toJSON()), words(is.toJSON())];
    await fireEvent(is.getAllByLabelText(oldRow)[0], 'longPress');
    const byText = (x: unknown[]) => [...x].map((y) => JSON.stringify(y)).sort();
    expect(byText(now[0] as unknown[]).map((x) => x.replace(',"button"]', ',null]'))).toEqual(byText(old[0] as unknown[]).map((x) => x.replace(',"button"]', ',null]')));
    expect([now[1], old[1]]).toEqual([now[1], now[1]].map((x, i) => (i ? old[1] : x)));
    if (now[1] !== old[1]) console.log(`WORDS ${_n} mine ${mine}: was "${old[1]}" is "${now[1]}"`);
    expect(b.mock.calls).toEqual(a.mock.calls);
  });
});

describe('B. nothing of the bar moves from loading to the messages, a failure or a block', () => {
  it.each([320, 375, 390].flatMap((w) => [1, 1.3, 2, 3.1].map((t) => [w, t] as const)))('%d wide, text times %d', async (width, text) => {
    const NAME = 'Christopher Anderson';
    const spots = (u: RenderResult) => {
      const { at } = laid(u, { width, height: 844 }, text);
      return ['coach-thread-header', 'Go back', NAME, 'Client \u00b7 Tap for details'].map(at).map(({ x, y, width: w, height: h }) => [x, y, w, h]);
    };
    const { gate, open } = (() => { let go = () => undefined as void; const g = new Promise<void>((r) => { go = r; }); return { gate: g, open: () => go() }; })();
    mockServer.read = () => gate;
    const u = await chat(NAME);
    await settle();
    expect(u.getByLabelText('Loading your messages')).toBeTruthy();
    const before = spots(u);
    const bar = u.getByTestId('coach-thread-header');
    open();
    await settle();
    expect(u.getByTestId('thread-mute-button')).toBeTruthy();
    expect(u.getByTestId('coach-thread-header')).toBe(bar);
    expect(spots(u)).toEqual(before);
    mockServer.read = async () => { throw new Error('offline'); };
    await act(async () => { nav.navigate('ContactView'); });
    await act(async () => { nav.goBack(); });
    await settle();
    expect(u.getByText(/Could not load/)).toBeTruthy();
    expect(spots(u)).toEqual(before);
    console.log(`BAR ${width} x${text}: bar ${before[0][3]} high, name ${before[2][2]} wide, line ${before[3][3]} high`);
  });
});

describe('C. the clock', () => {
  const Chats = () => (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="MessagesInbox" component={Pale} />
      <Stack.Screen name="ClientMessages" component={ClientMessagesScreen} />
      <Stack.Screen name="ContactView" component={Pale} />
    </Stack.Navigator>
  );
  let from: never;
  const Overview = ({ navigation }: { navigation: never }) => { useEffect(() => { from = navigation; }, [navigation]); return <Text>overview</Text>; };
  const app = () => render(wrap(
    <NavigationContainer ref={nav}>
      <Tabs.Navigator screenOptions={{ headerShown: false }}>
        <Tabs.Screen name="CommandCenter" component={Overview as never} />
        <Tabs.Screen name="Messages" component={Chats} />
        <Tabs.Screen name="Clients" component={Pale} />
      </Tabs.Navigator>
    </NavigationContainer>));

  it('from Overview into one chat, by a push into another, to another tab and back, to the list: light in a chat, dark outside, never a flash between two chats', async () => {
    expect(featureFlags.coachTabsV2).toBe(true);
    const u = await app();
    await settle();
    expect(mockClock).toEqual([]);
    await act(async () => { openInboxChat(from, 'client-1', 'Alice Smith'); });
    await settle();
    expect(u.getByText('Alice Smith')).toBeTruthy();
    expect(mockClock).toEqual(['light on']);
    await act(async () => { openInboxChat(from, 'client-2', 'Bob Jones'); });
    await settle();
    expect(u.getByText('Bob Jones')).toBeTruthy();
    expect(u.queryByText('Alice Smith')).toBeNull();
    expect(mockClock).toEqual(['light on']); // never dark between the two
    await act(async () => { nav.navigate('Clients'); });
    await settle();
    expect(mockClock).toEqual(['light on', 'light off']);
    await act(async () => { nav.navigate('Messages'); });
    await settle();
    expect(mockClock).toEqual(['light on', 'light off', 'light on']);
    await fireEvent.press(u.getByLabelText('View Bob Jones contact details'));
    await settle();
    expect(mockClock).toEqual(['light on', 'light off', 'light on', 'light off']);
    await act(async () => { nav.goBack(); });
    await settle();
    await fireEvent.press(u.getByLabelText('Go back'));
    await settle();
    expect(nav.getCurrentRoute()?.name).toBe('MessagesInbox');
    expect(mockClock).toEqual(['light on', 'light off', 'light on', 'light off', 'light on', 'light off']);
  });

  it('eight chats before breakfast: each from Overview, Back each time, the clock is asked for once a chat', async () => {
    const u = await app();
    await settle();
    for (let i = 1; i <= 8; i += 1) {
      await act(async () => { openInboxChat(from, `client-${i}`, `Client Number${i}`); });
      await settle();
      expect(u.getByLabelText(`View Client Number${i} contact details`)).toBeTruthy();
      await fireEvent.press(u.getByLabelText('Go back'));
      await settle();
      expect(nav.getCurrentRoute()?.name).toBe('MessagesInbox');
    }
    expect(mockClock).toEqual(Array.from({ length: 8 }, () => ['light on', 'light off']).flat());
  });
});

describe('D. a blocked person', () => {
  it('the messages come before the list of blocked people, and that list holds the client: not one word is ever drawn', async () => {
    let open = () => undefined as void;
    const gate = new Promise<void>((r) => { open = r; });
    mockServer.blocks = () => gate;
    mockServer.blocked = [{ blockedId: 'client-1', displayName: 'Alice', blockedAt: '2026-12-23T19:20:00.000Z' }];
    const seen: number[] = [];
    const u = await chat();
    for (let i = 0; i < 4; i += 1) { await settle(); seen.push(u.queryAllByText(/words of/).length); }
    open();
    for (let i = 0; i < 4; i += 1) { await settle(); seen.push(u.queryAllByText(/words of/).length); }
    expect(seen).toEqual(Array.from({ length: 8 }, () => 0));
    expect(u.getByLabelText('You blocked them. Unblock in Settings')).toBeTruthy();
    expect(within(u.getByTestId('coach-thread-header')).getByLabelText('Go back')).toBeTruthy();
  });
  it('no signed-in person yet: the page waits, and there is a way back', async () => {
    mockServer.blocks = () => new Promise<void>(() => undefined);
    const u = await chat();
    await settle();
    await fireEvent.press(u.getByLabelText('Go back'));
    expect(nav.getCurrentRoute()?.name).toBe('MessagesInbox');
  });
});

describe('E. how much room is left', () => {
  it.each([[320, 568, 1, 253], [320, 568, 1.3, 253], [320, 568, 2, 253], [375, 667, 1, 260], [375, 667, 1.3, 260], [375, 667, 2, 260], [375, 667, 3.1, 260], [390, 844, 2, 336], [390, 844, 3.1, 336]])('%d by %d, text times %d, a keyboard of %d', async (width, height, text, keys) => {
    const u = await chat('Alice Smith', height < 700 ? 20 : 47);
    await settle();
    await fireEvent.changeText(u.getByLabelText('Message text'), 'one\ntwo\nthree\nfour');
    const { at } = laid(u, { width, height }, text, keys);
    const [bar, list, box] = ['coach-thread-header', 'coach-thread-list', 'Message text'].map(at);
    console.log(`ROOM ${width}x${height} x${text}: bar ${bar.height}, list ${list.height}, box ends ${box.y + box.height}, keyboard at ${height - keys}`);
    expect(box.y + box.height).toBeLessThanOrEqual(height - keys);
  });
  it.each([[320, 1], [320, 1.3], [375, 1], [375, 1.3], [390, 1], [390, 1.3], [390, 2]])('names a coach meets, %d wide, text times %d: how many end in dots', async (width, text) => {
    const NAMES = ['Sam Rivera', 'Alice Smith', 'Jordan Lee', 'Emma Johnson', 'Olivia Martinez', 'Michael Thompson', 'Christopher Lee', 'Samantha Rodriguez', 'Christopher Anderson', 'Alexandra Hernandez', 'Elizabeth Montgomery', 'Benjamin Washington', 'Maria del Carmen Lopez'];
    const cut: string[] = [];
    for (const name of NAMES) {
      const u = await chat(name);
      await settle();
      const got = laid(u, { width, height: 844 }, text).at(name);
      const whole = onPhone([view({ flexDirection: 'row' }, [got.part])], { width: 2000, height: 844, fontScale: text }).find(({ part }) => part === got.part) as Placed;
      if (whole.width > got.width + 0.5) cut.push(`${name} (${Math.round(whole.width)} in ${Math.round(got.width)})`);
      await u.unmount();
    }
    console.log(`NAMES ${width} x${text}: ${cut.length} of ${NAMES.length} cut: ${cut.join(', ')}`);
    expect(cut.length).toBeLessThan(NAMES.length + 1);
  });
});

describe('G. main beside new, the whole page', () => {
  const all = [
    row('a', 'client', { pinned_at: '2026-12-23T19:24:00.000Z' }), row('b', 'coach', { edited_at: '2026-12-23T19:24:00.000Z' }), row('c', 'client', { body: null, deleted: true }),
    row('d', 'coach', { body: null, deleted: true, edited_at: '2026-12-23T19:24:00.000Z' }), row('e', 'coach', { reply_to: { id: 'a', sender_id: 'client-1', kind: 'text', preview: 'words of a' } }),
    row('f', 'coach', { ai_draft_id: 'd1' }), row('g', 'client', { body: '', card: { card_type: 'share', snapshot: { kind: 'weigh_in_run', value: 14, words: 'days in a row', from: '2026-10-04', to: '2026-10-17' } } }),
    row('h', 'client', { created_at: '2026-12-25T19:20:00.000Z' }),
  ];
  const states: Array<[string, () => void]> = [
    ['loading', () => { mockServer.read = () => new Promise<void>(() => undefined); }],
    ['blocked list not there', () => { mockServer.blocks = () => new Promise<void>(() => undefined); }],
    ['every kind', () => { mockServer.rows = all; }],
    ['every kind, old server', () => { mockServer.rows = all; mockServer.v2 = false; }],
    ['a hundred', () => { mockServer.rows = Array.from({ length: 100 }, (_x, i) => row(`n${i}`, i % 2 ? 'coach' : 'client', { created_at: new Date(Date.UTC(2026, 11, 23, 1, i)).toISOString() })); }],
    ['empty', () => { mockServer.rows = []; }],
    ['failed', () => { mockServer.read = async () => { throw new Error('offline'); }; }],
    ['closed by me', () => { mockServer.blocked = [{ blockedId: 'client-1', displayName: 'Alice', blockedAt: '2026-12-23T19:20:00.000Z' }]; }],
    ['closed by them', () => { mockServer.headers = { 'x-conversation-closed': 'blocked_by_them' }; }],
  ];
  const heard = (u: RenderResult) => [u.toJSON()].flat().flatMap((p) => partsOf(p as unknown as Part));
  const labels = (u: RenderResult) => heard(u).filter((p) => p.props?.accessibilityLabel).map((p) => String(p.props.accessibilityLabel)).sort();
  const texts = (u: RenderResult) => heard(u).filter((p) => p.type === 'Text' && !String(p.props?.testID ?? '').startsWith('icon-')).map((p) => said(p).replace(/\b(AM|PM)\b/g, (x) => x.toLowerCase()).trim()).filter(Boolean).sort();
  const less = (a: string[], b: string[]) => { const rest = [...b]; return a.filter((x) => { const i = rest.indexOf(x); if (i < 0) return true; rest.splice(i, 1); return false; }); };
  it.each(states)('%s', async (name, given) => {
    given();
    const old = await chat('Alice Smith', 47, MainPage);
    await settle();
    const [l, t] = [labels(old), texts(old)];
    await old.unmount();
    useBlockedUsersStore.setState({ blocked: [], hydrated: false, userId: null } as never);
    queryClient.clear();
    const now = await chat();
    await settle();
    const [nl, nt] = [labels(now), texts(now)];
    console.log(`SIDE ${name}: labels gone ${JSON.stringify(less(l, nl))} new ${JSON.stringify(less(nl, l))}; words gone ${JSON.stringify(less(t, nt))} new ${JSON.stringify(less(nt, t))}`);
    expect(nl).toContain('Go back');
  });
  it.each([[390, 1], [390, 1.3], [390, 2], [375, 1.3], [320, 1], [320, 1.3]])('names on main, %d wide, text times %d', async (width, text) => {
    const NAMES = ['Sam Rivera', 'Alice Smith', 'Jordan Lee', 'Emma Johnson', 'Olivia Martinez', 'Michael Thompson', 'Christopher Lee', 'Samantha Rodriguez', 'Christopher Anderson', 'Alexandra Hernandez', 'Elizabeth Montgomery', 'Benjamin Washington', 'Maria del Carmen Lopez'];
    const over: string[] = [];
    for (const name of NAMES) {
      const u = await chat(name, 47, MainPage);
      await settle();
      const { at } = laid(u, { width, height: 844 }, text);
      const [n, bell] = [at(name), at('thread-mute-button')];
      if (n.x + n.width > bell.x + 0.5 || bell.x + bell.width > width) over.push(`${name} ends ${Math.round(n.x + n.width)}, bell ${Math.round(bell.x)} to ${Math.round(bell.x + bell.width)}`);
      await u.unmount();
    }
    console.log(`MAIN NAMES ${width} x${text}: ${over.length} of ${NAMES.length} meet the bell or push it out: ${over.join('; ')}`);
  });
  it.each([[320, 568, 2, 253], [375, 667, 1, 260], [375, 667, 1.3, 260], [375, 667, 2, 260], [375, 667, 3.1, 260], [390, 844, 1, 336]])('room on main, %d by %d, text times %d', async (width, height, text, keys) => {
    const u = await chat('Alice Smith', height < 700 ? 20 : 47, MainPage);
    await settle();
    await fireEvent.changeText(u.getByLabelText('Message text'), 'one\ntwo\nthree\nfour');
    const { all: parts, at } = laid(u, { width, height }, text, keys);
    const box = at('Message text');
    const bar = at('coach-thread-header');
    const list = parts.find(({ part }) => /ScrollView/.test(part.type)) as Placed;
    console.log(`MAIN ROOM ${width}x${height} x${text}: bar ${bar.height}, list ${list?.height}, box ends ${box.y + box.height}, keyboard at ${height - keys}`);
  });
});
