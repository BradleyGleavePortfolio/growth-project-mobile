/**
 * COACH-CHAT-C-M: the coach's chat with one client wears the forest bar of Style C over the bubbles of the client's own
 * Style B chat. The real page in a real stack under a 47 pt notch, the strip behind the clock beside it; only the server
 * is stood in. What a phone does with the bar, the box and the keyboard is laid out by its own engine (phoneScreen).
 */
import React from 'react';
import { ActionSheetIOS, DeviceEventEmitter, StyleSheet, Text } from 'react-native';
import { act, cleanup, fireEvent, render, within, type RenderResult } from '@testing-library/react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import api from '../../../services/api';
import { queryClient } from '../../../services/queryClient';
import { useBlockedUsersStore } from '../../../store/blockedUsersStore';
import { STATUS_BAR_BONE, StatusBarBand } from '../../../components/StatusBarBand';
import { MuteBell } from '../../../components/messaging/ThreadV2Parts';
import { THREAD_PAGE } from '../../../components/messaging/threadPage';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
import { colors, gold, lightTokens as sc } from '../../../theme/tokens';
import ClientMessagesScreen from '../ClientMessagesScreen';
import MainScreen from '../MainClientMessagesScreen';

const mockServer = { ping: (): void => undefined, asked: [] as object[], v2: true, rows: [] as object[], blocked: [] as object[], headers: {} as object, read: async (): Promise<void> => undefined, blocks: async (): Promise<void> => undefined };
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(async () => ({ data: {} })), put: jest.fn(), patch: jest.fn(), delete: jest.fn() },
  coachApi: {
    getClientMessages: async (_id: string, q: { before?: string; limit: number }) => { mockServer.asked.push(q); await mockServer.read(); const all = mockServer.rows as Array<{ created_at: string }>; const old = q.before ? all.filter((r) => r.created_at < (q.before as string)) : all; return { data: { messages: old.slice(-q.limit) }, headers: mockServer.headers }; },
    markClientThreadRead: jest.fn(async () => ({ data: {} })),
    sendClientMessage: jest.fn(),
  },
}));
jest.mock('../../../services/realtime', () => ({ subscribeToMessages: (_id: string, ping: () => void) => { mockServer.ping = ping; return () => undefined; } }));
jest.mock('../../../hooks/useCurrentUser', () => {
  const me = { id: 'coach-1', role: 'coach', name: 'Kim Ellis' };
  return { useCurrentUser: () => me };
});
jest.mock('../../../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ flags: { messaging_core_v2: mockServer.v2 } }) }));
jest.mock('../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, romanDraftMark: true, shareSendV1: true } };
});
jest.mock('../../../storage/mmkv', () => {
  const store = { getString: () => undefined, getStringAsync: async () => undefined, set: async () => undefined, delete: async () => undefined };
  return { prefsStorage: store, cacheStorage: store };
});
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => undefined) }));
jest.mock('expo-status-bar', () => ({ StatusBar: ({ style }: { style: string }) =>
  jest.requireActual('react').createElement(jest.requireActual('react-native').Text, null, `clock-${style}`) }));
// An icon as the phone draws it: one letter of its own font, as wide as it is high. Its name is its test id.
jest.mock('@expo/vector-icons', () => ({ Ionicons: ({ name, size, color }: { name: string; size: number; color: string }) =>
  jest.requireActual('react').createElement(jest.requireActual('react-native').Text, { testID: `icon-${name}`, style: { fontFamily: 'ionicons', fontSize: size, color } }, '\ue000') }));

const Stack = createNativeStackNavigator();
const nav = createNavigationContainerRef<Record<string, object | undefined>>();
const Pale = () => <Text>a page with a top of its own</Text>;
const chat = (clientName = 'Alice Smith', Page: React.ComponentType = ClientMessagesScreen, top = 47) => render(
  <SafeAreaInsetsContext.Provider value={{ top, bottom: 34, left: 0, right: 0 }}>
    <NavigationContainer ref={nav} initialState={{ index: 1, routes: [{ name: 'MessagesInbox' }, { name: 'ClientMessages', params: { clientId: 'client-1', clientName } }] }}>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="MessagesInbox" component={Pale} />
        <Stack.Screen name="ClientMessages" component={Page} />
        <Stack.Screen name="ContactView" component={Pale} />
      </Stack.Navigator>
    </NavigationContainer>
    <StatusBarBand />
  </SafeAreaInsetsContext.Provider>,
);

type Host = { props: Record<string, unknown> };
const flat = (node: Host) => StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;
const inkOf = (part: Host, icon: string) => flat(within(part as never).getByTestId(`icon-${icon}`)).color;
const band = (u: RenderResult) => [flat(u.getByTestId('status-bar-band')).backgroundColor, !!u.queryByText('clock-light')];
const never = () => new Promise<void>(() => undefined);
/** A server that keeps its answer until `open`. */
const held = () => { let open = (): void => undefined; const gate = new Promise<void>((resolve) => { open = resolve; }); return { gate, open: () => open() }; };
const offline = async () => { throw new Error('offline'); };
const row = (id: string, from: 'client' | 'coach', more: object = {}) => ({
  id, coach_id: 'coach-1', client_id: 'client-1', sender_id: `${from}-1`, body: `words of ${id}`, created_at: '2026-12-23T19:20:00.000Z', ...more,
});
const LINE = 'Client \u00b7 Tap for details';
const ERROR = 'Could not load messages. Pull to retry.';
const settle = () => act(async () => { for (let i = 0; i < 6; i += 1) await new Promise((resolve) => { setTimeout(resolve, 0); }); });

const end = (p: Placed) => p.y + p.height;
const right = (p: Placed) => p.x + p.width;
const said = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(said).join(''));
const partsOf = (part: Part | string): Part[] => (typeof part === 'string' ? [] : [part, ...(part.children ?? []).flatMap(partsOf)]);
const sees = (part: Part, name: string) => part.props?.testID === name || part.props?.accessibilityLabel === name || (part.type === 'Text' && said(part) === name);
const view = (style: object, children: Part[]): Part => ({ type: 'View', props: { style }, children });
/** The drawn page over a tab bar, as the phone lays it out. `more` stands one more part at the left of the box's row. */
function laid(u: RenderResult, phone: { width: number; height: number }, text: number, more?: Part) {
  const page = [u.toJSON()].flat().flatMap((p) => partsOf(p as unknown as Part)).find((p) => p.children?.some((c) => typeof c !== 'string' && c.props?.testID === 'coach-thread-header')) as Part;
  const put = (part: Part): Part => ({ ...part, children: part.children && [...(more && part.children.some((c) => typeof c !== 'string' && c.props?.accessibilityLabel === 'Message text') ? [more] : []),
    ...part.children.map((c) => (typeof c === 'string' ? c : put(c)))] });
  const all = onPhone([view({ flex: 1 }, [view({ flex: 1 }, [put(page)]), view({ height: phone.height > 700 ? 98 : 64 }, [])])], { ...phone, fontScale: text });
  const at = (name: string) => {
    const hit = all.find(({ part }) => sees(part, name));
    if (!hit) throw new Error(`nothing on the page is ${name}`);
    return hit;
  };
  return { all, at };
}

beforeEach(() => {
  Object.assign(mockServer, { v2: true, rows: [row('m1', 'client'), row('m2', 'coach')], blocked: [], headers: {}, read: async () => undefined, blocks: async () => undefined });
  (api.get as unknown as jest.Mock).mockImplementation(async (url: string) => {
    if (url === '/users/blocks') { await mockServer.blocks(); return { data: { blocked: mockServer.blocked } }; }
    return { data: { items: [], next_cursor: null, total_unread: 0 } };
  });
  jest.spyOn(console, 'error').mockImplementation(() => undefined); // the page reports a failed read there
});
afterEach(async () => {
  await cleanup();
  useBlockedUsersStore.setState({ blocked: [], hydrated: false, userId: null } as never);
  queryClient.clear();
  jest.restoreAllMocks();
});


void MuteBell; void gold; void ERROR; void held; void right; void colors;
const out: string[] = [];
const note = (line: string) => { out.push(line); };
afterAll(() => { process.stdout.write(`\nLSNOTE ${out.join('\nLSNOTE ')}\n`); });
type Node = { type?: string; props?: Record<string, unknown>; children?: Array<Node | string> | null };
const walk = (n: Node | string | null | Array<Node | string>, f: (p: Node) => void): void => {
  if (!n || typeof n === 'string') return;
  if (Array.isArray(n)) { n.forEach((c) => walk(c, f)); return; }
  f(n); (n.children ?? []).forEach((c) => walk(c, f));
};
const labels = (u: RenderResult) => { const all: string[] = []; walk(u.toJSON() as never, (p) => { if (p.props?.accessibilityLabel) all.push(String(p.props.accessibilityLabel)); }); return all; };
const words = (u: RenderResult) => { const all: string[] = []; walk(u.toJSON() as never, (p) => { if (p.type === 'Text' && !String(p.props?.testID ?? '').startsWith('icon-')) all.push(said(p as never)); }); return all; };
const PAGES: Array<[string, React.ComponentType]> = [['main', MainScreen], ['new', ClientMessagesScreen]];

describe('LS every kind against main', () => {
  const card = { card_type: 'share', snapshot: { kind: 'weigh_in_run', value: 14, words: 'days in a row', from: '2026-10-04', to: '2026-10-17' } };
  const at = '2026-12-23T19:24:00.000Z';
  const KINDS: Array<[string, object]> = [
    ['plain client', row('k', 'client')], ['plain coach', row('k', 'coach', { read_at: at })],
    ['teammate', row('k', 'coach', { sender_id: 'coach-2' })],
    ['edited', row('k', 'coach', { edited_at: at })], ['pinned', row('k', 'client', { pinned_at: at })],
    ['edited and pinned', row('k', 'client', { edited_at: at, pinned_at: at })],
    ['deleted client', row('k', 'client', { body: null, deleted: true, deleted_at: at })],
    ['deleted coach', row('k', 'coach', { body: null, deleted: true, deleted_at: at })],
    ['edited then deleted', row('k', 'coach', { body: null, deleted: true, deleted_at: at, edited_at: at })],
    ['quote', row('k', 'coach', { reply_to: { id: 'm1', sender_id: 'client-1', kind: 'text', preview: 'words of m1' } })],
    ['quote in client', row('k', 'client', { reply_to: { id: 'm1', sender_id: 'coach-1', kind: 'text', preview: 'words of m1' } })],
    ['quote of a deleted one', row('k', 'coach', { reply_to: { id: 'm1', sender_id: 'client-1', kind: 'deleted', preview: '' } })],
    ['quote hidden', row('k', 'coach', { reply_to: { id: 'm1', sender_id: null, kind: 'unavailable', preview: '' } })],
    ['quote of a photo', row('k', 'coach', { reply_to: { id: 'm1', sender_id: 'client-1', kind: 'text', preview: '', has_image: true } })],
    ['card client', row('k', 'client', { body: '', card })], ['card coach', row('k', 'coach', { body: '', card })],
    ['card pinned', row('k', 'client', { body: '', card, pinned_at: at })],
    ['roman', row('k', 'coach', { ai_draft_id: 'd1' })], ['roman by a teammate', row('k', 'coach', { sender_id: 'coach-2', ai_draft_id: 'd1' })],
    ['roman edited, answers', row('k', 'coach', { ai_draft_id: 'd1', edited_at: at, reply_to: { id: 'm1', sender_id: 'client-1', kind: 'text', preview: 'words of m1' } })],
    ['no words at all', row('k', 'client', { body: null })],
    ['a bad date', row('k', 'client', { created_at: 'nonsense' })],
  ];
  it.each(KINDS)('%s: spoken the same and written the same as on main', async (name, message) => {
    const seen: Record<string, { l: string[]; w: string[] }> = {};
    for (const [which, Page] of PAGES) {
      mockServer.rows = [message];
      const u = await chat('Alice Smith', Page);
      await settle();
      const l = labels(u).filter((x) => !['Text input'].includes(x));
      const w = words(u).filter((t) => t !== 'clock-light').map((t) => t.replace(/\s+/g, ' ').trim()).filter(Boolean).map((t) => t.replace(/(AM|PM)$/, (m) => m.toLowerCase())).map((t) => t.replace(/\u202f/g, ' '));
      seen[which] = { l, w };
      await u.unmount();
    }
    if (JSON.stringify(seen.new) !== JSON.stringify(seen.main)) note(`KIND ${name} | main: ${seen.main.w.slice(3).join(' / ')} | new: ${seen.new.w.slice(3).join(' / ')} | labels main ${seen.main.l.join(' ; ')} | new ${seen.new.l.join(' ; ')}`);
    expect(seen.new.l).toEqual(seen.main.l);
    expect(seen.new.w).toEqual(seen.main.w);
  });

  it('a long press opens the same menu for my own, the client\'s and a deleted one', async () => {
    const got: Record<string, unknown[]> = {};
    for (const [which, Page] of PAGES) {
      mockServer.rows = [row('a', 'client'), row('b', 'coach', { created_at: new Date().toISOString() }), row('c', 'client', { body: null, deleted: true })];
      const u = await chat('Alice Smith', Page);
      await settle();
      const menu = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation((o, cb) => cb(o.cancelButtonIndex as number));
      for (const l of [/^Message: words of a/, /^Message: words of b/, /^Message deleted/]) { await fireEvent(u.getByLabelText(l), 'longPress'); await settle(); }
      got[which] = menu.mock.calls.map(([o]) => [o.title, o.options]);
      menu.mockRestore();
      await u.unmount();
    }
    note(`MENUS ${JSON.stringify(got.new)}`);
    expect(got.new).toEqual(got.main);
  });

  it('Roman: the mark opens its line, and the line its sheet', async () => {
    mockServer.rows = [row('k', 'coach', { ai_draft_id: 'd1' })];
    const u = await chat();
    await settle();
    await fireEvent.press(u.getByLabelText('Roman helped draft this message. You sent it.'));
    await fireEvent.press(u.getByLabelText('Drafted by Roman'));
    await settle();
    const all = words(u); note(`ROMAN SHEET ${all.slice(-6).join(' / ')}`);
    expect(all.join(' ')).toMatch(/Roman/);
  });
});

describe('LS names', () => {
  it.each(['X', 'Wolfeschlegelsteinhausenbergerdorffmanns', 'Ana Maria Lopez Garcia', '\u{1F338} Rose Tyler', 'Rose \u{1F338}', '  Al  Bo  ', '', 'o\u2019neil', '\u738b\u5c0f\u660e', 'e\u0301lodie d\u0301'])('%j: whole letters in the ring', async (name) => {
    const u = await chat(name);
    await settle();
    let letters = ''; walk(u.toJSON() as never, (p) => { if (p.props?.maxFontSizeMultiplier === 1) letters = said(p as never); });
    note(`NAME ${JSON.stringify(name)} -> ${JSON.stringify(letters)}`);
    expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(letters)).toBe(false);
  });
});

describe('LS a long chat', () => {
  it('250 messages, Load older twice: the same rows, the same calls and the same place as on main', async () => {
    const got: Record<string, unknown> = {};
    for (const [which, Page] of PAGES) {
      mockServer.asked = [];
      mockServer.rows = Array.from({ length: 250 }, (_, i) => row(`m${i}`, i % 3 ? 'client' : 'coach', { created_at: new Date(Date.UTC(2026, 10, 1, 12) + i * 5 * 3600e3).toISOString() }));
      const u = await chat('Alice Smith', Page);
      await settle();
      const list = () => { let l: Node | null = null; walk(u.toJSON() as never, (p) => { if (!l && Array.isArray(p.props?.data)) l = p; }); return l as unknown as Node; };
      const steps: unknown[] = [];
      const step = () => { const p = list().props as Record<string, unknown>; const d = p.data as Array<{ id: string }>; steps.push([d.length, d[0].id, d[d.length - 1].id, new Set(d.map((x) => x.id)).size, p.maintainVisibleContentPosition, !!u.queryByLabelText('Load older messages')]); };
      step();
      for (let i = 0; i < 3; i += 1) { if (u.queryByLabelText('Load older messages')) { await fireEvent.press(u.getByLabelText('Load older messages')); await settle(); } step(); }
      mockServer.rows = [...mockServer.rows, row('new', 'client', { created_at: '2026-12-25T10:00:00.000Z' })];
      await act(async () => { mockServer.ping(); }); await settle(); step();
      got[which] = { steps, asked: mockServer.asked };
      await u.unmount();
    }
    note(`LONG ${JSON.stringify(got.new)}`);
    expect(got.new).toEqual(got.main);
    expect((got.new as { steps: unknown[][] }).steps[3][0]).toBe(250);
  });

  it('the day over the first row: how much it takes, main and new', async () => {
    for (const [which, Page] of PAGES) {
      mockServer.rows = [row('a', 'client'), row('b', 'client')];
      const u = await chat('Alice Smith', Page);
      await settle();
      try {
        const { all } = laid(u, { width: 390, height: 844 }, 1);
        const b = all.filter(({ part }) => String(part.props?.accessibilityLabel ?? '').startsWith('Message: words'));
        note(`DAY ${which} bubbles y ${b.map((x) => `${x.y}+${x.height}`).join(' ')}`);
      } catch (e) { note(`DAY ${which} ${(e as Error).message}`); }
      await u.unmount();
    }
  });
});

describe('LS a block and the signal while the page is open', () => {
  it('I block the client; the client blocks me: every message and the box go at once, the bar and Back stay', async () => {
    for (const how of ['mine', 'theirs']) {
      const u = await chat();
      await settle();
      expect(u.queryAllByLabelText(/^Message: /).length).toBe(2);
      if (how === 'mine') await act(async () => { useBlockedUsersStore.setState({ blocked: [{ id: 'client-1', displayName: 'Alice', blockedAt: 'x' }] } as never); });
      else { mockServer.headers = { 'x-conversation-closed': 'blocked_by_them' }; await act(async () => { mockServer.ping(); }); }
      await settle();
      note(`BLOCK ${how} ${words(u).join(' / ')}`);
      expect([u.queryAllByLabelText(/^Message: /).length, u.queryByLabelText('Message text'), !!u.queryByLabelText('Go back'), !!u.queryByTestId('client-messages-closed')]).toEqual([0, null, true, true]);
      await u.unmount();
      useBlockedUsersStore.setState({ blocked: [], hydrated: false, userId: null } as never);
      mockServer.headers = {};
      queryClient.clear();
    }
  });
  it('no signal at the first load, then again none, then it is back', async () => {
    mockServer.read = offline;
    const u = await chat();
    await settle();
    expect([!!u.queryByText(ERROR), u.queryByLabelText('Message text'), u.queryByText(/^Start a conv/)]).toEqual([true, null, null]);
    await fireEvent.press(u.getByTestId('coach-thread-error')); await settle();
    expect(!!u.queryByText(ERROR)).toBe(true);
    mockServer.read = async () => undefined;
    await fireEvent.press(u.getByTestId('coach-thread-error')); await settle();
    expect([u.queryByText(ERROR), u.queryAllByLabelText(/^Message: /).length, !!u.queryByLabelText('Message text')]).toEqual([null, 2, true]);
  });
  it('a chat over another chat over the contact page: the clock is light on each and right after each Back', async () => {
    const u = await chat();
    await settle();
    await act(async () => { nav.navigate('ContactView'); });
    expect(band(u)).toEqual([STATUS_BAR_BONE, false]);
    await act(async () => { nav.dispatch({ type: 'PUSH', payload: { name: 'ClientMessages', params: { clientId: 'client-2', clientName: 'Bo Li' } } }); });
    await settle();
    expect(band(u)).toEqual([sc.surface.masthead, true]);
    await act(async () => { nav.goBack(); }); expect(band(u)).toEqual([STATUS_BAR_BONE, false]);
    await act(async () => { nav.goBack(); }); await settle(); expect(band(u)).toEqual([sc.surface.masthead, true]);
    await act(async () => { nav.goBack(); }); expect(band(u)).toEqual([STATUS_BAR_BONE, false]);
  });
  it('under the offline band the room for the clock goes and the bar stays whole', async () => {
    const u = await chat('Alice Smith', ClientMessagesScreen, 0);
    await settle();
    expect(flat(u.getByTestId('coach-thread-header')).paddingTop).toBe(12);
  });
});

describe('LS large text and the keyboard', () => {
  const CASES = [[320, 568, 253, 20], [375, 667, 260, 20], [390, 844, 336, 47]].flatMap((p) => [1, 1.3, 2, 3.1].map((t) => [...p, t] as [number, number, number, number, number]));
  it.each(CASES)('%d by %d, keyboard %d, top %d, text times %d', async (width, height, keys, top, text) => {
    const bad: string[] = [];
    for (const [which, Page] of PAGES) {
      const u = await chat('Alice Smith', Page, top);
      await settle();
      await fireEvent.changeText(u.getByLabelText('Message text'), 'one\ntwo\nthree\nfour');
      const host = u.getByTestId('coach-thread-header').parent as never as Host;
      const holds = ({ part }: Placed) => !!part.children?.some((c) => typeof c !== 'string' && c.props?.testID === 'coach-thread-header');
      const phone = { width, height };
      const { all, at } = laid(u, phone, text);
      const i = all.findIndex(holds);
      const [own, around] = [all[i], all[i - 1]];
      const rest = `bar ${Math.round(at('coach-thread-header').height)} box ${Math.round(at('Message text').y)}+${Math.round(at('Message text').height)}`;
      await act(async () => { (host.props.onLayout as (e: object) => void)({ nativeEvent: { layout: { x: 0, y: own.y - around.y, width: own.width, height: own.height } }, persist: () => undefined }); });
      await act(async () => { DeviceEventEmitter.emit('keyboardWillShow', { duration: 0, easing: 'keyboard', endCoordinates: { screenX: 0, screenY: height - keys, width, height: keys } }); });
      const up = laid(u, phone, text).at;
      const [bar, box, send] = ['coach-thread-header', 'Message text', 'Send message'].map(up);
      const seen = Math.round(box.y - 8 - end(bar));
      note(`KEYS ${width}x${height} text ${text} ${which}: rest ${rest}; keyboard at ${height - keys}: bar ends ${Math.round(end(bar))}, messages ${seen}, box ${Math.round(box.y)}-${Math.round(end(box))}, send ${Math.round(send.y)}-${Math.round(end(send))}`);
      if (which === 'new' && (end(send) > height - keys || end(box) > height - keys || box.y < end(bar))) bad.push(`${which} box ${box.y}-${end(box)} send ends ${end(send)} keyboard ${height - keys} bar ${end(bar)}`);
      await u.unmount();
    }
    expect(bad).toEqual([]);
  });
});
