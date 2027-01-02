/**
 * COACH-CHAT-WHITE-M: the client's chat with the coach as drawn (S2_c08_dm): green on top, white below. The owner: "every
 * page white" (#DYN-E101), and the chat "keeps its bubbles" (#203-E74). The real page in a real stack under a notch, the
 * strip behind the clock beside it; only the server is stood in. Places are laid out by the phone's own engine (phoneScreen).
 */
import React from 'react';
import { ActionSheetIOS, DeviceEventEmitter, Platform, StyleSheet, Text } from 'react-native';
import { act, cleanup, fireEvent, render, within, type RenderResult } from '@testing-library/react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import api from '../../../services/api';
import { queryClient } from '../../../services/queryClient';
import { STATUS_BAR_BONE, StatusBarBand } from '../../../components/StatusBarBand';
import MessageBubble from '../../../components/messaging/MessageBubble';
import { StyleBBubble, StyleBLoading, StyleBQueued, dayB, timeB, type StyleBBubbleProps } from '../../../components/messaging/StyleBThread';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
import { colors, forestPop as fp, gold, neutral } from '../../../theme/tokens';
import MessagesScreen from '../MessagesScreen';

const mockServer = { rows: [] as object[], headers: {} as object, read: async (): Promise<void> => undefined };
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(async () => ({ data: {} })), put: jest.fn(), patch: jest.fn(), delete: jest.fn() },
  messagesApi: {
    list: async () => { await mockServer.read(); return { data: { messages: mockServer.rows }, headers: mockServer.headers }; },
    coachReview: async () => ({ data: { coachReviewedAt: null } }), send: jest.fn(), markRead: async () => ({ data: {} }),
  },
}));
jest.mock('../../../services/realtime', () => ({ subscribeToMessages: () => () => undefined }));
const mockMe = { id: 'client-1', role: 'student', name: 'Jordan Blake', firstName: 'Jordan', coach_id: 'coach-9' };
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockMe }));
jest.mock('../../../lib/userCache', () => ({ ...jest.requireActual('../../../lib/userCache'), readUserCacheSync: () => mockMe }));
jest.mock('../../../hooks/useFeatureFlags', () => { const flags = { messaging_core_v2: true }; return { useFeatureFlags: () => ({ flags }) }; });
jest.mock('../../../hooks/useBlockedUsersHydration', () => ({ useBlockedUsersHydration: () => ({ serverHydrationComplete: true }), readBlockList: async () => undefined }));
jest.mock('../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, c3StyleB: true, romanDraftMark: true, shareSendV1: true } };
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

const mockWindow = { width: 390, height: 844, scale: 3, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));

const CREAM = '#F1E8D5';
const Stack = createNativeStackNavigator();
const nav = createNavigationContainerRef<Record<string, object | undefined>>();
const Pale = () => <Text>a page with a top of its own</Text>;
const chat = (top = 47, under = [{ name: 'Home' }]) => render(
  <SafeAreaInsetsContext.Provider value={{ top, bottom: 34, left: 0, right: 0 }}>
    <NavigationContainer ref={nav} initialState={{ index: under.length, routes: [...under, { name: 'Messages' }] }}>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="Home" component={Pale} />
        <Stack.Screen name="Messages" component={MessagesScreen} />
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
const settle = () => act(async () => { for (let i = 0; i < 6; i += 1) await new Promise((resolve) => { setTimeout(resolve, 0); }); });
/** Hold a message and choose Reply in the iPhone's own menu. */
const answer = async (u: RenderResult, words: RegExp) => {
  jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation((asked, press) => press(asked.options.indexOf('Reply')));
  await fireEvent(u.getByLabelText(words), 'longPress');
  await settle();
};
const corners = (node: Host) => {
  const f = flat(node);
  return ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft'].map((c) => f[`border${c}Radius`] ?? f.borderRadius);
};
const partsOf = (part: Part | string): Part[] => (typeof part === 'string' ? [] : [part, ...(part.children ?? []).flatMap(partsOf)]);
const drawn = (u: { toJSON: RenderResult['toJSON'] }) => [u.toJSON()].flat().flatMap((p) => partsOf(p as unknown as Part));
/** Every colour of a drawn page: grounds, edges and words. */
const coloursOf = (u: { toJSON: RenderResult['toJSON'] }) => [...new Set(drawn(u).flatMap((p) => Object.entries(StyleSheet.flatten(p.props?.style as never) ?? {})
  .filter(([key, value]) => /color$/i.test(key) && typeof value === 'string').map(([, value]) => String(value).toUpperCase())))];
/** The page itself, from its bar to its box, without the stack it stands in. */
const page = (u: RenderResult) => drawn(u).filter((p) => (p.children ?? []).some((c) => typeof c !== 'string' && c.props?.testID === 'c3b-header'));
const end = (p: Placed) => p.y + p.height;
const right = (p: Placed) => p.x + p.width;

// One day for the whole suite: over midnight the app rightly turns to the new day, and what is worked out here is then yesterday.
// Only the date is played, and it goes on; every timer is real.
const oneDay = () => jest.useFakeTimers({ now: new Date('2026-11-05T12:00:00'), advanceTimers: true, doNotFake: ['nextTick', 'setImmediate',
  'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'queueMicrotask', 'performance',
  'requestAnimationFrame', 'cancelAnimationFrame'] });
oneDay();
beforeEach(() => { oneDay(); }); // a case with a clock of its own ends with the real one
const NOON = new Date(); NOON.setHours(12, 0, 0, 0);
const at = (days: number, minutes = 0) => { const d = new Date(NOON); d.setDate(d.getDate() + days); d.setMinutes(minutes); return d.toISOString(); };
const row = (id: string, from: 'coach' | 'client', more: object = {}) => ({
  id, coach_id: 'coach-9', client_id: 'client-1', sender_id: from === 'coach' ? 'coach-9' : 'client-1', body: `words of ${id}`, created_at: at(-3), ...more,
});
const SHARED = { card_type: 'share', snapshot: { kind: 'weigh_in_run', value: 14, words: 'days in a row', from: '2026-10-04', to: '2026-10-17' } };
const PHOTO = { card_type: 'photo', snapshot: { photos: [{ url: 'https://photos.example.org/1.jpg', width: 900, height: 1200 }], words: true } };
const CHECK_IN = { card_type: 'check_in', ref_id: null, snapshot: { title: 'Check-in', note: null } };
const QUOTE = { reply_to: { id: 'm0', sender_id: 'client-1', kind: 'text', preview: 'the words answered' } };

const bubble = (more: Partial<StyleBBubbleProps> = {}, message: Partial<StyleBBubbleProps['message']> = {}) => (
  <StyleBBubble isMe={false} state="sent" groupEnd animateIn={false} reduceMotion onLongPress={jest.fn()} onRetry={jest.fn()} {...more}
    message={{ id: 'm1', body: 'words', created_at: at(-3), ...message }} />
);

const os = Platform.OS;
const onA = (phone: 'ios' | 'android') => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => phone });
beforeEach(() => {
  onA('ios');
  Object.assign(mockWindow, { width: 390, height: 844, fontScale: 1 });
  Object.assign(mockServer, { rows: [row('a', 'coach'), row('b', 'client')], headers: {}, read: async () => undefined });
  (api.get as unknown as jest.Mock).mockImplementation(async (url: string) => (url === '/v1/clients/me/coach'
    ? { data: { id: 'coach-9', name: 'Sam Carter', avatar_url: null } } : { data: { items: [], next_cursor: null, total_unread: 0 } }));
});
afterEach(async () => {
  await cleanup();
  queryClient.clear();
  onA(os as 'ios');
  jest.restoreAllMocks();
});

describe('"every page white" (#DYN-E101): no cream in the chat', () => {
  it('a talk with a quote and a shared card, and the box under it', async () => {
    mockServer.rows = [row('a', 'coach'), row('q', 'coach', QUOTE), row('c', 'client', { body: '', card: SHARED }), row('mine', 'client', QUOTE)];
    const u = await chat();
    await settle();
    expect(u.getAllByLabelText('Replying to: the words answered')).toHaveLength(2);
    expect(u.getByLabelText(/^Shared progress: /)).toBeTruthy();
    expect(coloursOf(u)).not.toContain(CREAM);
  });

  // COACH-CHAT-BOX-M: the strip over the box stood on cream while a person wrote an answer.
  it('writing an answer: the strip over the box is the page\'s white with a sage line', async () => {
    const u = await chat();
    await settle();
    await answer(u, /^Message: words of a/);
    expect(flat(u.getByLabelText(/^Replying to /))).toMatchObject({ backgroundColor: colors.bone, borderTopWidth: 1, borderTopColor: fp.sageLine });
    expect(coloursOf(u)).not.toContain(CREAM);
  });

  it.each([
    ['the first message', () => { mockServer.rows = []; }, 'Say hello to Sam Carter'],
    ['closed', () => { mockServer.headers = { 'x-conversation-closed': 'blocked_by_them' }; }, 'Sam Carter has blocked you'],
  ])('%s', async (_name, given, proof) => {
    given();
    const u = await chat();
    await settle();
    expect(u.getByText(proof)).toBeTruthy();
    expect(coloursOf(u)).not.toContain(CREAM);
  });

  it.each([
    ['waiting', bubble({ isMe: true, state: 'waiting' }, { parent: { id: 'p', body: 'before', sender_role: 'coach' } })],
    ['failed', bubble({ isMe: true, state: 'failed' }, { parent: { id: 'p', body: 'before', sender_role: 'coach' } })],
    ['a quote over a photo', bubble({}, { photos: { items: [], expiresAt: '', words: false }, parent: { id: 'p', body: 'before', sender_role: 'client' } })],
    ['a question for a check-in', bubble({ onCheckIn: jest.fn() }, { checkIn: { ref: null } })],
    ['the pill of two that wait', <StyleBQueued key="q" count={2} />],
    ['still loading', <StyleBLoading key="l" />],
  ])('%s', async (_name, part) => {
    const u = await render(part);
    expect(drawn(u).length).toBeGreaterThan(1);
    expect(coloursOf(u)).not.toContain(CREAM);
  });
});

it.each([true, false])('COACH-CHAT-BOX-M: a shared card in the older bubble is white with the sage line (own %s)', async (isMe) => {
  const card = { kind: 'weigh_in_run', value: 14, words: 'days in a row', from: '2026-10-04', to: '2026-10-17' };
  const u = await render(<MessageBubble isMe={isMe} message={{ id: 'm1', body: '', created_at: at(-3), card } as never} onLongPress={jest.fn()} />);
  const look = flat(u.getByLabelText(/days in a row/) as never);
  expect(look).toMatchObject({ backgroundColor: neutral[0], borderWidth: 1, borderColor: fp.sageLine });
});

describe('green on top', () => {
  it.each([['ios', 47, 'chevron-back'], ['android', 24, 'arrow-back']] as const)('%s: the bar is deep and stands up behind the clock, which is light, from the first moment', async (phone, top, back) => {
    onA(phone);
    let open = (): void => undefined;
    const gate = new Promise<void>((resolve) => { open = resolve; });
    mockServer.read = () => gate;
    const u = await chat(top);
    const looks = () => {
      const bar = u.getByTestId('c3b-header');
      expect(flat(bar)).toMatchObject({ backgroundColor: fp.deep, paddingTop: top + 2, paddingBottom: 10 });
      expect(band(u)).toEqual([fp.deep, true]);
      expect(inkOf(within(bar).getByLabelText('Go back'), back)).toBe(fp.onDeep);
    };
    expect(u.getByLabelText('Loading your messages')).toBeTruthy();
    looks();
    open();
    await settle();
    expect(u.getByLabelText(/^Message: words of a\./)).toBeTruthy();
    looks();
    await fireEvent.press(u.getByLabelText('Go back'));
    expect([nav.getCurrentRoute()?.name, ...band(u)]).toEqual(['Home', STATUS_BAR_BONE, false]);
  });

  it('the square tile, the name, "Your coach" and the bell are the drawn ones', async () => {
    const u = await chat();
    await settle();
    const bar = within(u.getByTestId('c3b-header'));
    expect(flat(bar.getByText('Sam Carter'))).toMatchObject({ fontFamily: 'Inter_600SemiBold', fontSize: 17, color: fp.onDeep });
    expect(flat(bar.getByText('Your coach'))).toMatchObject({ fontFamily: 'Inter_400Regular', fontSize: 13, color: fp.onDeepMuted });
    expect(flat(bar.getByText('S'))).toMatchObject({ fontFamily: 'CormorantGaramond_600SemiBold', fontSize: 21, color: fp.gold });
    expect(flat(bar.getByText('S').parent as never)).toMatchObject({ width: 36, height: 36, borderRadius: 10, backgroundColor: fp.forest });
    expect(inkOf(bar.getByTestId('thread-mute-button'), 'notifications-outline')).toBe(fp.onDeep);
  });

  it.each([320, 360, 393, 440].flatMap((width) => [1, 1.3, 2].map((text) => [width, text] as const)))('%i wide, text times %d: nothing in the bar is cut or meets its neighbour', async (width, text) => {
    const u = await chat(24);
    await settle();
    const laid = onPhone(page(u), { width, height: 844, fontScale: text });
    const place = (is: (p: Part) => boolean) => laid.find(({ part }) => is(part)) as Placed;
    const labelled = (label: string) => place((p) => p.props?.accessibilityLabel === label);
    const [bar, back, who, bell] = [place((p) => p.props?.testID === 'c3b-header'), labelled('Go back'), labelled('View Sam Carter contact details'), place((p) => p.props?.testID === 'thread-mute-button')];
    for (const touch of [back, who, bell]) expect([touch.width >= 44, touch.height >= 44]).toEqual([true, true]);
    expect([bar.x, bar.y, bar.width, right(back) <= who.x, right(who) <= bell.x, right(bell) <= width]).toEqual([0, 0, width, true, true, true]);
    for (const words of ['Sam Carter', 'Your coach']) {
      const said = place((p) => p.type === 'Text' && (p.children ?? []).join('') === words);
      expect([said.y >= 26, end(said) <= end(bar) - 9.5, right(said) <= right(who)]).toEqual([true, true, true]);
    }
    if (text === 1) expect(bar.height).toBe(24 + 2 + 44 + 10);
  });
});

describe('the chat "keeps its bubbles" (#203-E74)', () => {
  it('the coach\'s is white with a sage line and the corners 18 18 18 6, mine forest with 18 18 6 18; the letters are 15 on 22', async () => {
    const u = await chat();
    await settle();
    const [theirs, mine] = [u.getByLabelText(/^Message: words of a\./), u.getByLabelText(/^Message: words of b\./)];
    expect(flat(theirs)).toMatchObject({ backgroundColor: neutral[0], borderWidth: 1, borderColor: fp.sageLine, minHeight: 44, minWidth: 44 });
    expect(corners(theirs)).toEqual([18, 18, 18, 6]);
    expect([flat(mine).backgroundColor, flat(mine).borderWidth ?? 0]).toEqual([fp.forest, 0]);
    expect(corners(mine)).toEqual([18, 18, 6, 18]);
    expect(flat(u.getByText('words of a'))).toMatchObject({ fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 22, color: fp.ink });
    expect(flat(u.getByText('words of b'))).toMatchObject({ fontSize: 15, lineHeight: 22, color: fp.onDeep });
  });

  it('a group of three has one time, inside the last; mine stands at the right in the quiet light tone', async () => {
    mockServer.rows = [row('a', 'coach'), row('b', 'coach', { created_at: at(-3, 1) }), row('c', 'coach', { created_at: at(-3, 2) }), row('d', 'client', { created_at: at(-3, 3) })];
    const u = await chat();
    await settle();
    const time = (id: string) => within(u.getByLabelText(new RegExp(`^Message: words of ${id}\\.`))).queryByText(/\d (am|pm)$/);
    expect(['a', 'b', 'c', 'd'].map((id) => time(id)?.props.children ?? null)).toEqual([null, null, timeB(at(-3, 2)), timeB(at(-3, 3))]);
    expect(u.getAllByText(/\d (am|pm)$/)).toHaveLength(2);
    expect(flat(time('c') as never)).toMatchObject({ fontFamily: 'Inter_400Regular', fontSize: 11.5, color: colors.graphite });
    expect(flat(time('d') as never)).toMatchObject({ fontSize: 11.5, color: fp.onDeepMuted, textAlign: 'right' });
    expect(flat(u.getByText('Sent'))).toMatchObject({ color: colors.graphite });
  });

  it('a screen reader still hears the time, after the words', async () => {
    const u = await chat();
    await settle();
    expect(u.getByLabelText('Message: words of a. Long press for actions.').props.accessibilityValue.text).toBe(timeB(at(-3)));
  });

  it.each([
    ['a photo', { card: PHOTO }, /^Photo\. Message: /],
    ['a shared card', { body: '', card: SHARED }, /^Shared progress: /],
    ['a question for a check-in', { card: CHECK_IN }, /^Message: /],
  ])('%s keeps its time under it', async (_name, more, label) => {
    mockServer.rows = [row('k', 'coach', more)];
    const u = await chat();
    await settle();
    expect(within(u.getByLabelText(label)).queryByText(/\d (am|pm)$/)).toBeNull();
    expect(u.getByLabelText(label).props.accessibilityValue?.text).toBeUndefined();
    expect(u.getAllByText(timeB(at(-3)))).toHaveLength(1);
  });

  it('a question for a check-in: words and button stand in one white bubble with the line around both', async () => {
    const u = await render(bubble({ onCheckIn: jest.fn() }, { checkIn: { ref: null } }));
    const words = u.getByLabelText(/^Message: /);
    const edged = drawn(u).filter((p) => (StyleSheet.flatten(p.props?.style as never) as Record<string, unknown> | undefined)?.borderColor === fp.sageLine);
    expect(edged).toHaveLength(1);
    expect(partsOf(edged[0]).some((p) => p.props?.accessibilityLabel === 'Check in')).toBe(true);
    expect(corners(edged[0] as never)).toEqual([18, 18, 18, 6]);
    expect(flat(words).borderWidth ?? 0).toBe(0);
  });

  it('failed has the gold line and waiting the dashed one, both on white, and neither has a time', async () => {
    const failed = await render(bubble({ isMe: true, state: 'failed' }));
    expect(flat(failed.getByLabelText(/^Message: /))).toMatchObject({ backgroundColor: neutral[0], borderWidth: 1, borderColor: gold[700] });
    expect(failed.queryByText(/\d (am|pm)$/)).toBeNull();
    await failed.unmount();
    const waiting = await render(bubble({ isMe: true, state: 'waiting' }));
    expect(flat(waiting.getByLabelText(/^Message: /))).toMatchObject({ backgroundColor: neutral[0], borderWidth: 1, borderStyle: 'dashed' });
    expect(corners(waiting.getByLabelText(/^Message: /))).toEqual([18, 18, 6, 18]);
    expect(waiting.queryByText(/\d (am|pm)$/)).toBeNull();
  });

  it.each([false, true].flatMap((isMe) => [320, 360, 412].flatMap((width) => [1, 1.3, 2].map((text) => [isMe, width, text] as const))))("Roman's mark (own %s, %i wide, text times %d) lies over neither the words nor the time", async (isMe, width, text) => {
    for (const body of ['Ok', 'Nice work on Tuesday. How did the last set feel?']) {
      const u = await render(<>{bubble({ isMe, draftContext: { coach: 'Sam', client: 'Jordan', isSender: isMe } }, { body, drafted: true })}</>);
      const laid = onPhone([{ type: 'View', props: { style: { paddingHorizontal: 16 } }, children: [u.toJSON()].flat() as unknown as Part[] }], { width, height: 844, fontScale: text });
      const mark = laid.find(({ part }) => part.props?.testID === 'roman-draft-mark') as Placed;
      const whole = laid.find(({ part }) => /^Message: /.test(String(part.props?.accessibilityLabel))) as Placed;
      for (const words of [body, timeB(at(-3))]) {
        const said = laid.find(({ part }) => part.type === 'Text' && (part.children ?? []).join('') === words) as Placed;
        const over = said.x < right(mark) - 0.5 && right(said) > mark.x + 0.5 && said.y < end(mark) - 0.5 && end(said) > mark.y + 0.5;
        expect([body, words, over, end(said) <= end(whole)]).toEqual([body, words, false, true]);
      }
      await u.unmount();
    }
  });
});

describe('the days', () => {
  // COACH-CHAT-BOX-M: as in the goal picture and on the coach's page; it stood at the foot.
  it.each([[360, 780, 1.3], [412, 915, 1]])('a short chat stands at the top, right under the bar (%i by %i, text times %d)', async (width, height, fontScale) => {
    const u = await chat(24);
    await settle();
    const laid = onPhone(page(u), { width, height, fontScale });
    const place = (is: (p: Part) => boolean) => laid.find(({ part }) => is(part)) as Placed;
    const bar = place((p) => p.props?.testID === 'c3b-header');
    const day = place((p) => p.type === 'Text' && /^[A-Z][a-z]{2}, /.test((p.children ?? []).join('')));
    expect(day.y - end(bar)).toBeGreaterThanOrEqual(0);
    expect(day.y - end(bar)).toBeLessThan(48);
  });

  it('left open over midnight with no signal, "Today" turns to "Yesterday" by itself', async () => {
    const late = new Date(); late.setHours(23, 50, 0, 0);
    jest.useFakeTimers({ now: late });
    const pass = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
    try {
      mockServer.rows = [row('a', 'coach', { created_at: new Date(late.getTime() - 3_600_000).toISOString() })];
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

  it('with no message yet the first card still fills the page, its words in the middle', async () => {
    mockServer.rows = [];
    const u = await chat(24);
    await settle();
    const first = onPhone(page(u), { width: 412, height: 915, fontScale: 1 }).find(({ part }) => part.props?.testID === 'c3b-first') as Placed;
    expect(first.height).toBeGreaterThan(500);
    expect(flat(u.getByTestId('c3b-first')).justifyContent).toBe('center');
  });

  it('"Today" and "Yesterday" by name, an older one by its date, in small Inter', async () => {
    mockServer.rows = [row('a', 'coach', { created_at: at(-3) }), row('b', 'coach', { created_at: at(-1) }), row('c', 'client', { created_at: at(0) })];
    const u = await chat();
    await settle();
    const older = new Date(at(-3)).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    expect([dayB(at(-3)), dayB(at(-1)), dayB(at(0))]).toEqual([older, 'Yesterday', 'Today']);
    for (const day of [older, 'Yesterday', 'Today']) {
      expect(flat(u.getByText(day))).toMatchObject({ fontFamily: 'Inter_600SemiBold', fontSize: 13, color: colors.graphite, textAlign: 'center' });
    }
  });
});

describe('the box and its button', () => {
  it('a white pill with a sage line on a bar with one; Send is sage with nothing to send, then forest', async () => {
    const u = await chat();
    await settle();
    const box = u.getByLabelText('Message text');
    expect(flat(box)).toMatchObject({ backgroundColor: neutral[0], borderWidth: 1, borderColor: fp.sageLine, borderRadius: 22, fontSize: 15, lineHeight: 22, color: fp.ink });
    expect(flat(box.parent as never)).toMatchObject({ borderTopWidth: 1, borderTopColor: fp.sageLine, paddingTop: 8 });
    const send = () => [flat(u.getByLabelText('Send message')).backgroundColor, inkOf(u.getByLabelText('Send message'), 'arrow-up')];
    expect(send()).toEqual([fp.sage, fp.brand400]);
    await fireEvent.changeText(box, '   ');
    expect(send()).toEqual([fp.sage, fp.brand400]);
    await fireEvent.changeText(box, 'See you at 6');
    expect(send()).toEqual([fp.forest, fp.onDeep]);
    expect(flat(u.getByLabelText('Send message'))).toMatchObject({ width: 44, height: 44 });
  });

  // COACH-CHAT-BOX-M: the bottom bar is away in the chat (chatTabBar.ts), so the page itself keeps clear of the home line.
  const foot = (u: RenderResult) => flat(u.getByLabelText('Message text').parent as never).paddingBottom;
  const keys = (says: 'Show' | 'Hide') => act(async () => { DeviceEventEmitter.emit(`keyboardDid${says}`, { duration: 0, easing: 'keyboard', endCoordinates: { screenX: 0, screenY: says === 'Show' ? 544 : 844, width: 390, height: says === 'Show' ? 300 : 0 } }); });
  it('over another page the box stands 8 above the home line, and 8 above the keyboard while it is up', async () => {
    const u = await chat();
    await settle();
    expect(foot(u)).toBe(8 + 34);
    await keys('Show');
    expect(foot(u)).toBe(8);
    await keys('Hide');
    expect(foot(u)).toBe(8 + 34);
  });

  it('as the first page of its tab the bar is under it and holds the home line: 8', async () => {
    const u = await chat(47, []);
    await settle();
    expect(foot(u)).toBe(8);
  });

  it('closed: the line keeps clear of the home line too', async () => {
    mockServer.headers = { 'x-conversation-closed': 'blocked_by_them' };
    const u = await chat();
    await settle();
    expect(flat(u.getByTestId('messages-closed'))).toMatchObject({ paddingBottom: 12 + 34 });
  });

  it.each([[360, 1], [360, 1.3], [412, 1], [412, 2]])('%i wide, text times %d: one line is 44 (more with larger text), five lines all show, a sixth scrolls', async (width, text) => {
    Object.assign(mockWindow, { width, fontScale: text });
    const u = await chat();
    await settle();
    const lay = async (lines: number) => {
      await fireEvent.changeText(u.getByLabelText('Message text'), Array.from({ length: lines }, (_, i) => `line ${i}`).join('\n'));
      const laid = onPhone(page(u), { width, height: 844, fontScale: text });
      const [box, send] = ['Message text', 'Send message'].map((label) => laid.find(({ part }) => part.props?.accessibilityLabel === label) as Placed);
      expect([box.x, right(box) < send.x, right(send) <= width - 10, Math.abs(end(box) - end(send)) < 1]).toEqual([16 + 44 + 8, true, true, true]); // after the plus (CHAT-PHOTO-M)
      return box.height;
    };
    const line = 22 * text;
    const edges = 22; // 10 over and under the words, and the line around them
    const heights = [await lay(1), await lay(5), await lay(6)];
    const five = Math.min(5 * line + edges, 844 / 4); // but never more than a quarter of the phone
    [line + edges, five, five].forEach((want, i) => expect(Math.abs(heights[i] - want)).toBeLessThan(1));
    expect(Math.round(heights[0])).toBeGreaterThanOrEqual(44);
  });

  it.each([[2, false], [3.1, true]])('a small iPhone, text times %d, six lines in an answer (under a pinned message: %s): Send stays over the keyboard', async (fontScale, pinned) => {
    Object.assign(mockWindow, { width: 375, height: 667, fontScale });
    const { get } = api as unknown as { get: jest.Mock }; const read = get.getMockImplementation() as (url: string) => Promise<unknown>;
    if (pinned) get.mockImplementation(async (url: string) => (/pins/.test(url) ? { data: { items: [row('old0', 'coach', { pinned_at: '2026-12-23T19:24:00.000Z' })] } } : read(url)));
    mockServer.rows = [...Array.from({ length: 8 }, (_, i) => row(`old${i}`, 'coach')), row('a', 'coach', { body: 'words of a and a good deal more of them, so that the strip over the box has two lines to show' })];
    const u = await chat(20);
    await settle();
    await answer(u, /^Message: words of a/);
    await fireEvent.changeText(u.getByLabelText('Message text'), 'one\ntwo\nthree\nfour\nfive\nsix');
    await keys('Show');
    const left = 667 - 260; // the room over its keyboard
    const laid = onPhone(page(u), { width: 375, height: left, fontScale });
    const [strip, box, send] = [/^Replying to /, /^Message text$/, /^Send message$/].map((name) => laid.find(({ part }) => name.test(String(part.props?.accessibilityLabel))) as Placed);
    expect([end(send) <= left, end(box) <= left, box.y >= end(strip), box.height >= 2 * 22 + 22, !!u.queryByTestId('thread-pinned-bar')]).toEqual([true, true, true, true, pinned]);
  });
});
