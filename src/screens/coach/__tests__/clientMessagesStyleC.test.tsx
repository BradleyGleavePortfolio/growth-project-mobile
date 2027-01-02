/**
 * COACH-CHAT-C-M: the coach's chat with one client wears the forest bar of Style C over the bubbles of the client's own
 * Style B chat. The real page in a real stack under a 47 pt notch, the strip behind the clock beside it; only the server
 * is stood in. What a phone does with the bar, the box and the keyboard is laid out by its own engine (phoneScreen).
 */
import React from 'react';
import { ActionSheetIOS, DeviceEventEmitter, StyleSheet, Text } from 'react-native';
import { act, cleanup, fireEvent, render, within, type RenderResult } from '@testing-library/react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import api from '../../../services/api';
import { queryClient } from '../../../services/queryClient';
import { useBlockedUsersStore } from '../../../store/blockedUsersStore';
import { STATUS_BAR_BONE, StatusBarBand } from '../../../components/StatusBarBand';
import { MuteBell } from '../../../components/messaging/ThreadV2Parts';
import { THREAD_PAGE } from '../../../components/messaging/threadPage';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
import { colors, forestPop as fp, gold, lightTokens as sc, neutral } from '../../../theme/tokens';
import ClientMessagesScreen from '../ClientMessagesScreen';

const mockServer = { v2: true, rows: [] as object[], blocked: [] as object[], headers: {} as object, read: async (): Promise<void> => undefined, blocks: async (): Promise<void> => undefined };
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
  jest.requireActual('react').createElement(jest.requireActual('react-native').Text, { testID: `icon-${name}`, allowFontScaling: false, style: { fontFamily: 'ionicons', fontSize: size, color } }, '\ue000') }));

const Stack = createNativeStackNavigator();
const nav = createNavigationContainerRef<Record<string, object | undefined>>();
const Pale = () => <Text>a page with a top of its own</Text>;
const mockWindow = { width: 390, height: 844, scale: 3, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));
const chat = (clientName = 'Alice Smith', under = [{ name: 'MessagesInbox' }]) => render(
  <SafeAreaInsetsContext.Provider value={{ ...(mockWindow.height < 700 ? { top: 20, bottom: 0 } /* an iPhone with no notch */ : { top: 47, bottom: 34 }), left: 0, right: 0 }}>
    <NavigationContainer ref={nav} initialState={{ index: under.length, routes: [...under, { name: 'ClientMessages', params: { clientId: 'client-1', clientName } }] }}>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="MessagesInbox" component={Pale} />
        <Stack.Screen name="ClientMessages" component={ClientMessagesScreen} />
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
const SHARED = { card_type: 'share', snapshot: { kind: 'weigh_in_run', value: 14, words: 'days in a row', from: '2026-10-04', to: '2026-10-17' } };
const PHOTO = { card_type: 'photo', snapshot: { photos: [{ url: 'https://photos.example.org/1.jpg', width: 900, height: 1200 }], words: false } };
const CHECK_IN = { card_type: 'check_in', ref_id: null, snapshot: { title: 'Check-in', note: null } };
const LINE = 'Client \u00b7 Tap for details';
const ERROR = 'Could not load messages. Pull to retry.';
const settle = () => act(async () => { for (let i = 0; i < 6; i += 1) await new Promise((resolve) => { setTimeout(resolve, 0); }); });
/** Hold a message and choose Reply in the iPhone's own menu. */
const answer = async (u: RenderResult, words: RegExp) => {
  jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation((asked, press) => press(asked.options.indexOf('Reply')));
  await fireEvent(u.getByLabelText(words), 'longPress');
  await settle();
};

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
  const all = onPhone([view({ flex: 1 }, [view({ flex: 1 }, [put(page)]), view({ height: 0 }, [])])], { ...phone, fontScale: text });
  const at = (name: string) => {
    const hit = all.find(({ part }) => sees(part, name));
    if (!hit) throw new Error(`nothing on the page is ${name}`);
    return hit;
  };
  return { all, at };
}

beforeEach(() => {
  Object.assign(mockWindow, { width: 390, height: 844, fontScale: 1 });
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

/** Every state of the page, and what each one draws: the proof that it is the state on show. */
const STATES: Array<[string, () => void, (u: RenderResult) => unknown]> = [
  ['the messages are still on their way', () => { mockServer.read = never; }, (u) => u.getByLabelText('Loading your messages')],
  ['the list of blocked people has not answered', () => { mockServer.blocks = never; }, (u) => u.getByLabelText('Loading your messages')],
  ['messages', () => undefined, (u) => u.getByLabelText(/^Message: words of m1\./)],
  ['messages, on a server without the newer messaging', () => { mockServer.v2 = false; }, (u) => u.getByLabelText(/^Message: words of m1\./)],
  ['empty', () => { mockServer.rows = []; }, (u) => u.getByText('Start a conversation with Alice')],
  ['a load that failed', () => { mockServer.read = offline; }, (u) => u.getByText(ERROR)],
  ['closed, I blocked them', () => { mockServer.blocked = [{ blockedId: 'client-1', displayName: 'Alice', blockedAt: '2026-12-23T19:20:00.000Z' }]; },
    (u) => u.getByLabelText('You blocked them. Unblock in Settings')],
  ['closed, they blocked me', () => { mockServer.headers = { 'x-conversation-closed': 'blocked_by_them' }; }, (u) => u.getByText('Alice Smith has blocked you')],
];

describe('the green bar', () => {
  it.each(STATES)('%s: one deep forest row up behind the clock, with Back, the monogram, the name and its line', async (name, given, proof) => {
    given();
    const u = await chat();
    await settle();
    expect(proof(u)).toBeTruthy();
    const bar = u.getByTestId('coach-thread-header');
    expect(flat(bar)).toMatchObject({ backgroundColor: sc.surface.masthead, borderBottomLeftRadius: 24, borderBottomRightRadius: 24, paddingTop: 59, flexDirection: 'row' });
    expect(flat(bar).borderBottomWidth ?? 0).toBe(0);
    expect(band(u)).toEqual([sc.surface.masthead, true]);
    const inBar = within(bar);
    expect(flat(inBar.getByText('Alice Smith'))).toMatchObject({ fontFamily: 'Inter_600SemiBold', fontSize: 19, color: sc.textOnAccent });
    expect(inBar.getByText('Alice Smith').props.numberOfLines).toBe(1);
    expect(flat(inBar.getByText(LINE))).toMatchObject({ color: sc.textOnMastheadMuted });
    expect(flat(inBar.getByText('AS'))).toMatchObject({ fontFamily: 'CormorantGaramond_400Regular', fontSize: 20, color: sc.textOnAccent });
    expect(flat(inBar.getByText('AS').parent as never)).toMatchObject({ width: 40, height: 40, borderRadius: 999, borderWidth: 1, backgroundColor: sc.surface.forestBand, borderColor: sc.surface.forestBandLine });
    // The bell stands there once the page is loaded, where the server has the newer messaging.
    expect(!!inBar.queryByTestId('thread-mute-button')).toBe(!/on their way|has not answered|without the newer/.test(name));
    expect(inkOf(inBar.getByLabelText('Go back'), 'chevron-back')).toBe(sc.textOnAccent);
    await fireEvent.press(inBar.getByLabelText('Go back'));
    expect(nav.getCurrentRoute()?.name).toBe('MessagesInbox');
    expect(band(u)).toEqual([STATUS_BAR_BONE, false]);
  });

  it('a tap on the monogram or the name opens the contact page with who it is; its clock is its own, and light again after Back', async () => {
    const u = await chat();
    await settle();
    expect(within(u.getByLabelText('View Alice Smith contact details')).getByText('AS')).toBeTruthy();
    await fireEvent.press(u.getByText('Alice Smith'));
    expect(nav.getCurrentRoute()).toMatchObject({ name: 'ContactView', params: { contactId: 'client-1', displayName: 'Alice Smith', role: 'client' } });
    expect(band(u)).toEqual([STATUS_BAR_BONE, false]);
    await act(async () => { nav.goBack(); });
    expect(band(u)).toEqual([sc.surface.masthead, true]);
  });

  it.each([['Cher', 'C'], ['Ana Maria Lopez Garcia', 'AM'], ['Wolfeschlegelsteinhausenbergerdorffmanns', 'W'], ['Maximiliana  Weatherby-Featherstonehaughs', 'MW']])('the monogram of %s is %s, on one line', async (name, letters) => {
    const u = await chat(name);
    await settle();
    expect(u.getByText(letters).props.numberOfLines).toBe(1);
  });

  it('the bell is light on the green and still opens its menu; without a colour it is the dark one of the client', async () => {
    const u = await chat();
    await settle();
    expect(inkOf(u.getByTestId('thread-mute-button'), 'notifications-outline')).toBe(sc.textOnAccent);
    const menu = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation(() => undefined);
    await fireEvent.press(u.getByLabelText('Mute or unmute this conversation'));
    expect(menu.mock.calls.map(([asked]) => asked.title)).toEqual(['Notifications for this conversation']);
    await u.unmount();
    const client = await render(<MuteBell muted onPress={jest.fn()} />);
    expect(inkOf(client.getByTestId('thread-mute-button'), 'notifications-off-outline')).toBe(sc.textPrimary);
  });
});

describe('the messages', () => {
  const card = { card_type: 'share', snapshot: { kind: 'weigh_in_run', value: 14, words: 'days in a row', from: '2026-10-04', to: '2026-10-17' } };
  const quote = { id: 'm1', sender_id: 'client-1', kind: 'text', preview: 'words of m1' };
  const KINDS: Array<[string, object, RegExp, string]> = [
    ['plain, from the client', row('k', 'client'), /^Message: words of k\. Long press for actions\.$/, neutral[0]],
    ['plain, from the coach', row('k', 'coach', { read_at: '2026-12-23T19:24:00.000Z' }), /^You\. Message: words of k\. Long press for actions\.$/, sc.accent],
    ['edited', row('k', 'coach', { edited_at: '2026-12-23T19:24:00.000Z' }), /^You\. Message: words of k\. Edited\. Long press for actions\.$/, sc.accent],
    ['pinned', row('k', 'client', { pinned_at: '2026-12-23T19:24:00.000Z' }), /^Message: words of k\. Pinned\. Long press for actions\.$/, neutral[0]],
    ['deleted', row('k', 'client', { body: null, deleted: true }), /^Message deleted\.$/, neutral[0]],
    ['an answer to another', row('k', 'coach', { reply_to: quote }), /^You\. Message: words of k\. Long press for actions\.$/, sc.accent],
    ['a shared card', row('k', 'client', { body: '', card }), /^Shared progress: 14 days in a row.* Long press for actions\.$/, neutral[0]],
    ['written with Roman', row('k', 'coach', { ai_draft_id: 'd1' }), /^You\. Message: words of k\. Long press for actions\.$/, sc.accent],
  ];
  // COACH-CHAT-WHITE-M: "every page white" (#DYN-E101); the client's words stood on cream.
  it.each(KINDS)('%s: the shared bubble with its label and its time, and no Read or Sent line', async (name, message, label, ground) => {
    mockServer.rows = [message];
    const u = await chat();
    await settle();
    const drawn = within(u.getByTestId('c3b-row-k'));
    expect(flat(drawn.getByLabelText(label)).backgroundColor).toBe(ground);
    expect(drawn.getByText(/^(Edited |Pinned )?\d{1,2}:\d\d (am|pm)$/)).toBeTruthy();
    expect(!!within(drawn.getByLabelText(label)).queryByText(/ (am|pm)$/)).toBe(name !== 'a shared card'); // inside the bubble; a card has it under
    expect(drawn.queryByText(/Read|Sent/)).toBeNull();
    expect(!!drawn.queryByLabelText('Replying to: words of m1')).toBe(name === 'an answer to another');
    expect(!!drawn.queryByLabelText('Roman helped draft this message. You sent it.')).toBe(name === 'written with Roman');
  });

  // COACH-CHAT-WHITE-M: the day is small Inter on both sides of the chat, as drawn; it was in the serif.
  it('each day is named once over its first message, in small Inter as drawn', async () => {
    mockServer.rows = [row('a', 'client'), row('b', 'coach'), row('c', 'coach', { created_at: '2026-12-25T19:20:00.000Z' })];
    const u = await chat();
    await settle();
    expect(u.getAllByText(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), Dec \d\d$/).map((t) => [t.props.children, flat(t).fontFamily])).toEqual([
      ['Wed, Dec 23', 'Inter_600SemiBold'], ['Fri, Dec 25', 'Inter_600SemiBold']]);
  });

  it('left open over midnight with no signal, "Today" turns to "Yesterday" by itself', async () => {
    const late = new Date(); late.setHours(23, 50, 0, 0);
    jest.useFakeTimers({ now: late });
    const pass = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
    try {
      mockServer.rows = [row('a', 'client', { created_at: new Date(late.getTime() - 3_600_000).toISOString() })];
      const u = await chat();
      await pass(2_000);
      mockServer.read = async () => { throw new Error('Network Error'); };
      await pass(9 * 60_000); // the page has said that it cannot read, long before the day turns
      expect(u.getByText('Today')).toBeTruthy();
      await pass(60_000);
      expect([!!u.queryByText('Yesterday'), !!u.queryByText('Today')]).toEqual([true, false]);
      await cleanup();
    } finally { jest.useRealTimers(); }
  });

  it('Load older: forest, 44 high, the same words', async () => {
    mockServer.rows = Array.from({ length: THREAD_PAGE }, (_, i) => row(`m${i}`, 'client'));
    const u = await chat();
    await settle();
    expect(flat(u.getByLabelText('Load older messages'))).toMatchObject({ minHeight: 44 });
    expect(flat(u.getByText('Load older'))).toMatchObject({ color: sc.accent });
  });

  it('nothing of the chat is drawn before the list of blocked people has answered, then all of it', async () => {
    const { gate, open } = held();
    mockServer.blocks = () => gate;
    const u = await chat();
    await settle();
    const drawn = () => [!!u.queryByTestId('c3b-loading'), u.queryAllByLabelText(/^(You\. )?Message: /).length, !!u.queryByLabelText('Message text')];
    expect(drawn()).toEqual([true, 0, false]);
    open();
    await settle();
    expect(drawn()).toEqual([false, 2, true]);
  });
});

describe('the quiet states', () => {
  it('empty: the chat sign in the warm tile over the serif sentence, in the middle, and not before the server has answered', async () => {
    const { gate, open } = held();
    mockServer.rows = [];
    const inbox = (api.get as unknown as jest.Mock).getMockImplementation() as (url: string) => Promise<unknown>;
    (api.get as unknown as jest.Mock).mockImplementation(async (url: string) => {
      if (url.startsWith('/coach/messages/inbox')) await gate;
      return inbox(url);
    });
    const u = await chat();
    await settle();
    expect([!!u.queryByTestId('c3b-loading'), u.queryByText(/^Start a conversation/)]).toEqual([false, null]);
    open();
    await settle();
    expect(flat(u.getByText('Start a conversation with Alice'))).toMatchObject({ fontFamily: 'CormorantGaramond_400Regular', fontSize: 26, color: sc.textPrimary, textAlign: 'center' });
    expect(flat(u.getByTestId('stylec-thumb', { includeHiddenElements: true }))).toMatchObject({ width: 96, height: 96 });
    const { at } = laid(u, { width: 390, height: 844 }, 1);
    const [list, tile, words] = [at('coach-thread-list'), at('stylec-thumb'), at('Start a conversation with Alice')];
    expect(tile.y - list.y).toBeGreaterThan(150);
    expect(Math.abs(tile.y - list.y - (end(list) - end(words)))).toBeLessThan(24);
  });

  it('a load that failed: a white card with a gold edge over the messages; the whole card loads again', async () => {
    const u = await chat();
    await settle();
    mockServer.read = offline;
    await act(async () => { nav.navigate('ContactView'); });
    await act(async () => { nav.goBack(); }); // back on the page it reads again
    await settle();
    const card = u.getByText(ERROR).parent as never as Host;
    expect(flat(card)).toMatchObject({ backgroundColor: sc.bgSurface, borderRadius: 16, borderLeftWidth: 3, borderLeftColor: gold[500] });
    expect(flat(u.getByText(ERROR))).toMatchObject({ fontSize: 15, color: sc.textPrimary });
    expect(u.getByLabelText(/^Message: words of m1\./)).toBeTruthy();
    const { at } = laid(u, { width: 390, height: 844 }, 1);
    expect([at(ERROR).x > 24, at('coach-thread-error').x, at('coach-thread-error').width]).toEqual([true, 24, 342]);
    expect(at('coach-thread-error').height).toBeGreaterThanOrEqual(44);
    expect(at('coach-thread-list').y - end(at('coach-thread-error'))).toBe(8); // no bubble is cut right at its edge
    mockServer.read = async () => undefined;
    await fireEvent.press(card as never);
    await settle();
    expect(u.queryByText(ERROR)).toBeNull();
  });

  it.each(STATES.slice(-2))('%s: the closed line, no message and no box', async (_name, given, proof) => {
    given();
    const u = await chat();
    await settle();
    expect(within(u.getByTestId('client-messages-closed')) && proof(u)).toBeTruthy();
    expect([u.queryAllByLabelText(/^(You\. )?Message: /).length, u.queryByLabelText('Message text'), u.queryByLabelText('Send message'), u.queryByText(/^Start a conversation/)]).toEqual([0, null, null, null]);
  });

  it('"every page white" (#DYN-E101): no cream on the page, with a photo, a shared card and a question for a check-in in the chat', async () => {
    mockServer.rows = [row('m1', 'client'), row('p', 'client', { body: '', card: PHOTO }), row('c', 'client', { body: '', card: SHARED }), row('q', 'coach', { card: CHECK_IN })];
    const u = await chat();
    await settle();
    expect([!!u.getByTestId('chat-photo-p-0'), !!u.getByLabelText(/^Shared progress: /)]).toEqual([true, true]);
    const fills = [u.toJSON()].flat().flatMap((p) => partsOf(p as unknown as Part)).map((p) => flat(p as never)?.backgroundColor);
    expect(fills).not.toContain(colors.cream);
  });

  it("COACH-CHAT-BOX-M: writing an answer, the strip over the box is the page's white with a sage line", async () => {
    mockServer.rows = [row('m1', 'client')];
    const u = await chat();
    await settle();
    await answer(u, /^Message: words of m1/);
    expect(flat(u.getByLabelText(/^Replying to /))).toMatchObject({ backgroundColor: colors.bone, borderTopWidth: 1, borderTopColor: fp.sageLine });
    const fills = [u.toJSON()].flat().flatMap((p) => partsOf(p as unknown as Part)).map((p) => flat(p as never)?.backgroundColor);
    expect(fills).not.toContain(colors.cream);
  });

  it("COACH-CHAT-BOX-M: the client's own box: a white pill with a sage line on a bar with one; Send is sage with nothing to send, then forest", async () => {
    const u = await chat();
    await settle();
    const box = u.getByLabelText('Message text');
    expect(flat(box)).toMatchObject({ backgroundColor: neutral[0], borderWidth: 1, borderColor: fp.sageLine, borderRadius: 22, fontSize: 15, lineHeight: 22, minHeight: 44, color: fp.ink });
    expect(box.props.placeholderTextColor).toBe(fp.n700);
    expect(flat(box.parent as never)).toMatchObject({ backgroundColor: sc.bgPrimary, borderTopWidth: 1, borderTopColor: fp.sageLine, paddingTop: 8 });
    const send = () => [flat(u.getByLabelText('Send message')).backgroundColor, inkOf(u.getByLabelText('Send message'), 'arrow-up')];
    expect(send()).toEqual([fp.sage, fp.brand400]);
    await fireEvent.changeText(box, '   ');
    expect(send()).toEqual([fp.sage, fp.brand400]);
    await fireEvent.changeText(box, 'See you at 6');
    expect(send()).toEqual([fp.forest, fp.onDeep]);
    expect(flat(u.getByLabelText('Send message'))).toMatchObject({ width: 44, height: 44, borderRadius: 999 });
  });

  // The bottom bar is away in the chat (chatTabBar.ts), so the page itself keeps clear of the home line.
  it.each([
    ['over the list', [{ name: 'MessagesInbox' }], 34],
    ['as the first page of its tab, with the bar under it', [], 0],
  ])('%s the box and the closed line end above the home line', async (_name, under, home) => {
    const u = await chat('Alice Smith', under);
    await settle();
    expect(flat(u.getByLabelText('Message text').parent as never).paddingBottom).toBe(8 + home);
    await u.unmount();
    queryClient.clear();
    mockServer.headers = { 'x-conversation-closed': 'blocked_by_them' };
    const closed = await chat('Alice Smith', under);
    await settle();
    expect(flat(closed.getByTestId('client-messages-closed')).paddingBottom).toBe(home ? 12 + home : 36);
  });
});

describe('as the phone lays it out', () => {
  const LONG = 'Wilhelmina Weatherby-Featherstonehaughs'; // the widest letters, and a name that no phone has room for
  it.each([320, 375, 390].flatMap((width) => [1, 1.3, 2].map((text) => [width, text] as const)))('%d wide, text times %d: nothing of the bar or the box is cut or meets its neighbour', async (width, text) => {
    mockWindow.fontScale = text;
    const u = await chat(LONG);
    await settle();
    await fireEvent.changeText(u.getByLabelText('Message text'), 'one\ntwo\nthree\nfour\nfive\nsix');
    const phone = { width, height: 844 };
    const { at } = laid(u, phone, text);
    const [bar, back, who, bell, letters, name, line, box, send] = ['coach-thread-header', 'Go back', `View ${LONG} contact details`, 'thread-mute-button', 'WW', LONG, LINE, 'Message text', 'Send message'].map(at);
    for (const touch of [back, who, bell, send]) expect([touch.width >= 44, touch.height >= 44]).toEqual([true, true]);
    expect([back.x, right(bell)]).toEqual([8, width - 8]); // their signs stand on the page's 24 pt margin
    expect([right(back) <= who.x, right(who) <= bell.x, bar.x, bar.width]).toEqual([true, true, 0, width]);
    // The letters, given all the room they ask for, stand whole in the ring: 40 less its edge.
    const asked = onPhone([view({ flexDirection: 'row' }, [letters.part])], { ...phone, fontScale: text }).find(({ part }) => part === letters.part) as Placed;
    expect([asked.width <= 38, asked.height, letters.width >= asked.width, letters.x >= who.x]).toEqual([true, 25, true, true]);
    expect(name.height).toBeCloseTo(24 * text, 0);
    expect(u.getByText(LINE).props.numberOfLines).toBeUndefined(); // it turns, it is never cut
    for (const words of [name, line]) expect([words.x > letters.x + 38, right(words) <= right(who), words.y >= 59, end(words) <= end(bar) - 12]).toEqual([true, true, true, true]);
    if (text === 1) expect([line.height, bar.height]).toEqual([18, 59 + 44 + 12]);
    expect([box.x, right(send), send.width, send.height, right(box) < send.x]).toEqual([16, width - 10, 44, 44, true]);
    expect([Math.round(box.height - Math.min(5 * 22 * text + 22, 844 / 4)), Math.round(end(box) - end(send)), Math.round(844 - end(box))]).toEqual([0, 0, 8 + 34]); // five of six lines, at most a quarter of the phone, over the home line
    // One more round button at its left: the box alone gives the room.
    const plus = { type: 'View', props: { testID: 'plus', style: { width: 44, height: 44 } }, children: null } as Part;
    const wider = laid(u, phone, text, plus).at;
    expect([wider('plus').width, wider('Send message').x, wider('Send message').width, box.width - wider('Message text').width]).toEqual([44, send.x, 44, 52]);
  });

  // 200 percent is an Android's largest text. COACH-SPACE-SMALL-M: the words of the strip and of the pinned bar stop at 130 percent.
  it.each([[375, 667, 2, false], [375, 667, 2, true], [375, 667, 2.75, true], [360, 640, 2, true]])('a small phone (%d by %d), text times %d, six lines in an answer (under a pinned message: %s): Send stays over the keyboard', async (width, height, fontScale, pinned) => {
    Object.assign(mockWindow, { width, height, fontScale });
    const { get } = api as unknown as { get: jest.Mock }; const read = get.getMockImplementation() as (url: string) => Promise<unknown>;
    if (pinned) get.mockImplementation(async (url: string) => (/pins/.test(url) ? { data: { items: [row('old0', 'client', { pinned_at: '2026-12-23T19:24:00.000Z' })] } } : read(url)));
    mockServer.rows = [...Array.from({ length: 8 }, (_, i) => row(`old${i}`, 'client')), row('m1', 'client', { body: 'words of m1 and a good deal more of them, so that the strip over the box has two lines to show' })];
    const u = await chat();
    await settle();
    await answer(u, /^Message: words of m1/);
    await fireEvent.changeText(u.getByLabelText('Message text'), 'one\ntwo\nthree\nfour\nfive\nsix');
    await act(async () => { DeviceEventEmitter.emit('keyboardDidShow', { duration: 0, easing: 'keyboard', endCoordinates: { screenX: 0, screenY: height - 260, width, height: 260 } }); });
    const left = height - 260; // the room over its keyboard
    const { all, at } = laid(u, { width, height: left }, fontScale);
    const strip = all.find(({ part }) => /^Replying to /.test(String(part.props?.accessibilityLabel))) as Placed;
    const [box, send] = ['Message text', 'Send message'].map(at);
    expect([end(send) <= left, end(box) <= left, box.y >= end(strip), box.height >= (pinned ? 44 : 2 * 22 + 22), all.some(({ part }) => sees(part, 'thread-pinned-bar'))]).toEqual([true, true, true, true, pinned]);
  });

  it('the place of the bell stays free where there is none: the name stands as it does beside one', async () => {
    const place = async (v2: boolean) => {
      mockServer.v2 = v2;
      const u = await chat(LONG);
      await settle();
      const { x, width } = laid(u, { width: 320, height: 844 }, 1).at(LONG);
      await u.unmount();
      return [x, width];
    };
    expect(await place(false)).toEqual(await place(true));
  });

  it.each([[390, 844, 336], [375, 667, 260]])('the keyboard of an iPhone of %d by %d: the box and its button end above it', async (width, height, keys) => {
    const u = await chat();
    await settle();
    await fireEvent.changeText(u.getByLabelText('Message text'), 'one\ntwo\nthree\nfour');
    // The phone tells the keyboard view its place from its parent, so a bar outside of it would go uncounted.
    const view = u.getByTestId('coach-thread-header').parent as never as Host;
    const { all } = laid(u, { width, height }, 1);
    const i = all.findIndex(({ part }) => part.children?.some((c) => typeof c !== 'string' && c.props?.testID === 'coach-thread-header'));
    const [own, around] = [all[i], all[i - 1]];
    await act(async () => { (view.props.onLayout as (e: object) => void)({ nativeEvent: { layout: { x: 0, y: own.y - around.y, width: own.width, height: own.height } }, persist: () => undefined }); });
    await act(async () => { DeviceEventEmitter.emit('keyboardWillShow', { duration: 0, easing: 'keyboard', endCoordinates: { screenX: 0, screenY: height - keys, width, height: keys } }); });
    const { at } = laid(u, { width, height }, 1);
    for (const part of ['Message text', 'Send message']) {
      expect(end(at(part))).toBeLessThanOrEqual(height - keys);
      expect(at(part).y).toBeGreaterThan(end(at('coach-thread-header')));
    }
    expect(Math.round(height - keys - end(at('Message text')))).toBe(8); // the room of the home line is not kept twice
  });
});

it("PAIR-MENDS-M 2: opened from a client's page, its own Back leads to that page; opened from Messages, to the list", async () => {
  const Tab = createBottomTabNavigator();
  const Messages = () => (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="MessagesInbox" component={Pale} /><Stack.Screen name="ClientMessages" component={ClientMessagesScreen} />
    </Stack.Navigator>
  );
  const u = await render(
    <SafeAreaInsetsContext.Provider value={{ top: 47, bottom: 34, left: 0, right: 0 }}>
      <NavigationContainer ref={nav}>
        <Tab.Navigator screenOptions={{ headerShown: false }}>
          <Tab.Screen name="ClientsStack" component={Pale} /><Tab.Screen name="Messages" component={Messages} />
        </Tab.Navigator>
      </NavigationContainer>
    </SafeAreaInsetsContext.Provider>,
  );
  for (const [from, lands] of [[{ from: 'file' }, 'ClientsStack'], [{}, 'MessagesInbox']] as const) {
    await act(async () => nav.navigate('Messages', { screen: 'ClientMessages', params: { clientId: 'client-1', clientName: 'Alice Smith', ...from }, initial: false }));
    await settle();
    await fireEvent.press(u.getByLabelText('Go back'));
    expect(nav.getCurrentRoute()?.name).toBe(lands);
  }
});
