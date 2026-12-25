/**
 * COACH-CHAT-C-M: the coach's chat with one client wears the forest bar of Style C over the bubbles of the client's own
 * Style B chat. The real page in a real stack under a 47 pt notch, the strip behind the clock beside it; only the server
 * is stood in. What a phone does with the bar, the box and the keyboard is laid out by its own engine (phoneScreen).
 */
/* eslint-disable */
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
function laid(u: RenderResult, phone: { width: number; height: number }, text: number, more?: Part, cap = 0) {
  const capped = (part: Part): Part => ({ ...part, props: part.type === 'Text' ? { ...part.props, maxFontSizeMultiplier: (part.props.maxFontSizeMultiplier as number) ?? cap } : part.props, children: part.children && part.children.map((c) => (typeof c === 'string' ? c : capped(c))) });
  const page = [u.toJSON()].flat().flatMap((p) => partsOf(p as unknown as Part)).find((p) => p.children?.some((c) => typeof c !== 'string' && c.props?.testID === 'coach-thread-header')) as Part;
  const put = (part: Part): Part => ({ ...part, children: part.children && [...(more && part.children.some((c) => typeof c !== 'string' && c.props?.accessibilityLabel === 'Message text') ? [more] : []),
    ...part.children.map((c) => (typeof c === 'string' ? c : cap && c.props?.testID === 'coach-thread-header' ? capped(c) : put(c)))] });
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

describe('LS large text and the keyboard', () => {
  const CASES = [[320, 568, 253, 20], [320, 693, 280, 39], [375, 667, 260, 20], [390, 844, 336, 47]].flatMap((p) => [1, 1.353, 2, 2.143, 2.643, 3.143, 3.571].flatMap((t) => [false, true].map((r) => [...p, t, r] as [number, number, number, number, number, boolean])));
  it.each(CASES)('%d by %d, keyboard %d, top %d, text times %d, replying %s', async (width, height, keys, top, text, replying) => {
    const bad: string[] = [];
    for (const [which, Page, cap] of [['main', MainScreen, 0], ['new', ClientMessagesScreen, 0], ['new, bar capped at 1.6', ClientMessagesScreen, 1.6]] as Array<[string, React.ComponentType, number]>) {
      const u = await chat('Alice Smith', Page, top);
      await settle();
      if (replying) {
        const menu = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation((_o, cb) => cb(0));
        await fireEvent(u.getByLabelText(/^Message: words of m1/), 'longPress'); await settle(); menu.mockRestore();
        expect(u.getByLabelText('Replying to Alice Smith')).toBeTruthy();
      }
      await fireEvent.changeText(u.getByLabelText('Message text'), 'one\ntwo\nthree\nfour');
      const host = u.getByTestId('coach-thread-header').parent as never as Host;
      const holds = ({ part }: Placed) => !!part.children?.some((c) => typeof c !== 'string' && c.props?.testID === 'coach-thread-header');
      const phone = { width, height };
      const { all, at } = laid(u, phone, text, undefined, cap);
      const i = all.findIndex(holds);
      const [own, around] = [all[i], all[i - 1]];
      const rest = `bar ${Math.round(at('coach-thread-header').height)} box ${Math.round(at('Message text').y)}+${Math.round(at('Message text').height)}`;
      await act(async () => { (host.props.onLayout as (e: object) => void)({ nativeEvent: { layout: { x: 0, y: own.y - around.y, width: own.width, height: own.height } }, persist: () => undefined }); });
      await act(async () => { DeviceEventEmitter.emit('keyboardWillShow', { duration: 0, easing: 'keyboard', endCoordinates: { screenX: 0, screenY: height - keys, width, height: keys } }); });
      const up = laid(u, phone, text, undefined, cap).at;
      const [bar, box, send] = ['coach-thread-header', 'Message text', 'Send message'].map(up);
      const seen = Math.round(box.y - 8 - end(bar));
      note(`KEYS ${width}x${height} text ${text}${replying ? ' replying' : ''} ${which}: rest ${rest}; keyboard at ${height - keys}: bar ends ${Math.round(end(bar))}, messages ${seen}, box ${Math.round(box.y)}-${Math.round(end(box))}, send ${Math.round(send.y)}-${Math.round(end(send))}`);
      if (which !== 'main' && (end(send) > height - keys || end(box) > height - keys || box.y < end(bar))) bad.push(`${which} box ${box.y}-${end(box)} send ends ${end(send)} keyboard ${height - keys} bar ${end(bar)}`);
      await u.unmount();
    }
    expect(bad).toEqual([]);
  });
});
