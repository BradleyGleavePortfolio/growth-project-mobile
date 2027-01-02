/**
 * CHAT-PHOTO-SEE-M: the photos of a message in the bubble both one-to-one chats share: what is read from the server's row,
 * how it stands on a phone (laid out by the phone's own engine), what a tap, a hold and a screen reader do.
 */
import React from 'react';
import { Keyboard, Platform, StyleSheet, View } from 'react-native';
import { act, fireEvent, render, userEvent } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

const mockWindow = { width: 390, height: 844, scale: 3, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));
jest.mock('../../../theme/ThemeProvider', () => ({ useTheme: () => ({
  colors: new Proxy({}, { get: () => '#000000' }),
  semanticColors: jest.requireActual('../../../theme/tokens').lightTokens,
}) }));
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn() } }));
jest.mock('expo-status-bar', () => ({ StatusBar: ({ style }: { style: string }) =>
  jest.requireActual('react').createElement(jest.requireActual('react-native').View, { testID: `clock-${style}` }) })); // it takes no room

import { StyleBBubble, type StyleBBubbleProps } from '../StyleBThread';
import { ThreadV2Menus } from '../ThreadV2Parts';
import MessageBubble from '../MessageBubble';
import { bubbleV2Fields, readThreadV2Fields } from '../threadV2';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { featureFlags } from '../../../config/featureFlags';
import { colors, forestPop, radius, withAlpha } from '../../../theme/tokens';
import { onPhone, type Part } from '../../../testSupport/phoneScreen';
import { reached, type Drawn } from '../../../testSupport/voiceOver';

const AT = '2026-12-24T12:40:00.000Z';
const ENDS = '2026-12-24T12:55:00.000Z';
type Shot = { url: unknown; width: unknown; height: unknown };
const shot = (i: number, width = 1536, height = 2048): Shot => ({ url: `https://files.example.com/${i}?token=t${i}`, width, height });
const some = (n: number) => Array.from({ length: n }, (_x, i) => shot(i));
const card = (photos: unknown, words: unknown = true, expires_at: unknown = ENDS) => ({ card_type: 'photo', ref_id: null, snapshot: { photos, expires_at, words } });
const BODY = 'Is this deep enough?';
const row = (photos: unknown, o: Record<string, unknown> = {}) => ({ id: 'm1', sender_id: 'client-1', body: BODY, created_at: AT, card: card(photos), ...o });
const silent = (photos: Shot[], o: Record<string, unknown> = {}) => row(photos, { body: photos.length > 1 ? `${photos.length} photos` : 'Photo', card: card(photos, false), ...o });
const ANSWERED = { reply_to: { id: 'q', sender_id: 'coach-9', kind: 'text', preview: 'Send me your squat' } };

const bubbleOf = (raw: Record<string, unknown>) => ({ id: 'm1', body: String(raw.body), created_at: AT, ...bubbleV2Fields(readThreadV2Fields(raw), 'client-1', null) });
const chat = (raw: Record<string, unknown>, props: Partial<StyleBBubbleProps> = {}) => (
  <SafeAreaInsetsContext.Provider value={{ top: 47, bottom: 34, left: 0, right: 0 }}>
    <View style={{ paddingHorizontal: 16 }}>
      <StyleBBubble message={bubbleOf(raw)} isMe state="sent" groupEnd animateIn={false} reduceMotion onLongPress={jest.fn()} onRetry={jest.fn()} {...props} />
    </View>
  </SafeAreaInsetsContext.Provider>
);
const draw = (raw: Record<string, unknown>, props?: Partial<StyleBBubbleProps>) => render(chat(raw, props));
type View_ = Awaited<ReturnType<typeof draw>>;
/** Where each part stands on a phone that wide. */
const places = (u: View_, width: number, fontScale = 1) => {
  const laid = onPhone([u.toJSON() as unknown as Part], { width, height: 844, fontScale });
  const of = (is: (p: Part) => boolean) => laid.filter(({ part }) => is(part)).map(({ x, y, width: w, height }) => ({ x, y, w, h: height, right: x + w, end: y + height }));
  return {
    photos: of((p) => /^chat-photo-m1-/.test(String(p.props.testID))),
    bubble: of((p) => /Message: /.test(String(p.props.accessibilityLabel)))[0],
    text: (words: string) => of((p) => p.type === 'Text' && (p.children ?? []).join('') === words)[0],
    label: (words: string) => of((p) => p.props.accessibilityLabel === words)[0],
    id: (testID: string) => of((p) => p.props.testID === testID)[0],
    around: (words: string) => of((p) => (p.children ?? []).some((c) => typeof c !== 'string' && c.type === 'Text' && (c.children ?? []).join('') === words))[0],
  };
};
const near = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(0.6);
/** How many parts of photos are drawn (a number: a drawn part in a failed comparison is a circle no test worker can send). */
const parts = (u: View_) => u.queryAllByTestId(/^chat-photo/).length;
/** The link of each picture that is drawn, small or at full size; null: no picture there. */
const links = (u: View_, where: 'image-m1' | 'full') => [0, 1, 2].map((i) => u.queryByTestId(`chat-photo-${where}-${i}`)?.props.source.uri ?? null);
const says = (u: View_) => reached(u.container as unknown as Drawn).map((e) => e.says);

beforeEach(() => { jest.clearAllMocks(); Object.assign(mockWindow, { width: 390, height: 844 }); });
afterEach(() => jest.restoreAllMocks());

describe('what is read', () => {
  it('one to three sound photos, each with its link, its shape and whether words came along', () => {
    [1, 2, 3].forEach((n) => expect(readThreadV2Fields(row(some(n)))).toMatchObject({
      photos: { items: some(n), expiresAt: ENDS, words: true }, card: undefined,
    }));
    const unsigned = [{ url: null, width: 3, height: 4 }];
    expect(readThreadV2Fields(row(null, { card: card(unsigned, false) }))).toMatchObject({ photos: { items: unsigned, words: false } });
  });

  it.each<[string, unknown]>([
    ['no photo', card([])], ['four', card(some(4))], ['no list', card('x')], ['a photo that is none', card([shot(0), null])], ['a text for a width', card([{ ...shot(0), width: '9' }])],
    ['no height', card([{ url: 'https://files.example.com/a', width: 9 }])], ['a height of nothing', card([shot(0, 9, 0)])], ['no number', card([shot(0, NaN)])],
    ['a link that is none', card([{ ...shot(0), url: 7 }])], ['no snapshot', { card_type: 'photo' }], ['nothing in it', { card_type: 'photo', snapshot: null }],
    ['a kind this build does not know', { card_type: 'video', snapshot: { photos: some(1), words: true } }], ['a word', 'photo'], ['a list', [card(some(1))]], ['none', null],
  ])('%s: the words stand as plain text, nothing breaks', async (_name, bad) => {
    const raw = row(null, { card: bad });
    expect(readThreadV2Fields(raw).photos).toBeUndefined();
    const u = await draw(raw);
    expect([parts(u), !!u.getByText(BODY), says(u)[0]]).toEqual([0, true, `You. Message: ${BODY}. Long press for actions.`]);
  });

  it('a card that does not say whether there were words: what the person wrote is drawn, never left out', async () => {
    const u = await draw(row(null, { card: { card_type: 'photo', ref_id: null, snapshot: { photos: some(1), expires_at: ENDS } } }));
    expect([!!u.getByTestId('chat-photo-m1-0'), !!u.queryByText(BODY)]).toEqual([true, true]);
  });

  it('the older bubble shows the plain word', async () => {
    const u = await render(<MessageBubble message={bubbleOf(silent(some(2)))} isMe onLongPress={jest.fn()} />);
    expect([!!u.getByText('2 photos'), parts(u)]).toEqual([true, 0]);
  });
});

describe.each([320, 375, 390])('how it stands on a phone %i wide', (width) => {
  const room = (width - 32) * 0.8;
  it.each([[1, true, true], [1, false, false], [2, true, false], [2, false, true], [3, true, true], [3, false, false]])('%i with words %s, own %s', async (n, words, isMe) => {
    const u = await draw((words ? row : silent)(some(n)), { isMe });
    const { photos, bubble, text } = places(u, width);
    const all = Math.min(n === 3 ? 288 : 240, room);
    const each = (all - 4 * (n - 1)) / n;
    expect(photos).toHaveLength(n);
    photos.forEach((p, i) => {
      near(p.w, each);
      near(p.h, n === 1 ? each / 0.75 : each);
      near(p.y, photos[0].y);
      if (i) near(p.x - photos[i - 1].right, 4);
    });
    near(isMe ? photos[n - 1].right : photos[0].x, isMe ? width - 16 : 16); // on the sender's side
    const time = text('12:40 pm') ?? text(u.getByText(/ [ap]m$/).props.children as string);
    if (words) {
      near(bubble.y - photos[0].end, 4);
      near(isMe ? bubble.right : bubble.x, isMe ? width - 16 : 16);
      expect(bubble.w).toBeLessThanOrEqual(room + 0.6);
      expect(time.y).toBeGreaterThanOrEqual(bubble.end);
    } else {
      expect([bubble, !!u.queryByText(/^Photo|photos$/)]).toEqual([undefined, false]);
      expect(time.y).toBeGreaterThanOrEqual(photos[0].end);
      expect(time.y - photos[0].end).toBeLessThan(6);
    }
  });

  it.each([['a panorama', 10000, 1000, 2], ['a very tall one', 1000, 10000, 0.75], ['one dot', 1, 1, 1], ['a usual one, lying', 2048, 1536, 4 / 3]])('%s is cut to a shape that fits', async (_name, w, h, shape) => {
    const [p] = places(await draw(row([shot(0, w, h)])), width).photos;
    near(p.w, Math.min(240, room));
    near(p.h, p.w / shape);
  });

  it('its place is the same before the picture came, without a link and after it failed: the list never jumps', async () => {
    const [there, none, lost] = [await draw(row(some(3))), await draw(row([shot(0), { ...shot(1), url: null }, shot(2)])), await draw(row(some(3)))];
    await fireEvent(lost.getByTestId('chat-photo-image-m1-0'), 'error', { nativeEvent: { error: 'x' } });
    const at = places(there, width);
    [none, lost].forEach((u) => expect(places(u, width)).toMatchObject({ photos: at.photos, bubble: at.bubble }));
    expect([there, none, lost].map((u) => [0, 1, 2].filter((i) => !u.queryByTestId(`chat-photo-image-m1-${i}`)))).toEqual([[], [1], [0]]); // the image sign stands there
  });

  it('a quote stands over the photos when there are no words, else in the bubble as today', async () => {
    const alone = places(await draw(silent(some(2), ANSWERED)), width);
    const quote = alone.label('Replying to: Send me your squat');
    near(alone.photos[0].y - quote.end, 4);
    near(quote.right, width - 16);
    const worded = places(await draw(row(some(2), ANSWERED)), width);
    expect(worded.label('Replying to: Send me your squat').y).toBeGreaterThan(worded.bubble.y);
  });

  it.each([[1, true], [1, false], [3, true], [3, false]])("%i with a short word under them, own %s: Roman's mark stands at the bubble as it does without photos", async (n, isMe) => {
    jest.replaceProperty(featureFlags, 'romanDraftMark', true);
    const stand = async (raw: Record<string, unknown>, groupEnd: boolean) => {
      const u = await draw({ ...raw, body: 'Yes.', ai_draft_id: 'd' }, { isMe, groupEnd, draftContext: { coach: 'Sam', client: 'Jordan', isSender: isMe } });
      const { photos, bubble, id } = places(u, width);
      const ring = id('roman-draft-ring');
      return { photos, bubble, ring, from: [ring.x - bubble.x, ring.y - bubble.y] };
    };
    // COACH-CHAT-WHITE-M: a last message without photos has its time inside its bubble; the one beside it here has none.
    const [plain, under] = [await stand(row(null, { card: null }), false), await stand(row(some(n)), true)];
    under.from.forEach((v, i) => near(v, plain.from[i]));
    near(under.ring.x, plain.ring.x);
    near(under.bubble.y - under.photos[0].end, 4);
    near(isMe ? under.photos[n - 1].right : under.photos[0].x, isMe ? width - 16 : 16);
  });

  it('words at 200 percent: photos and words keep their sides and never lie on each other', async () => {
    const u = await draw(row(some(3), { body: `${BODY} It felt fine until the last two, then my heels came up.` }));
    const { photos, bubble } = places(u, width, 2);
    near(bubble.y - photos[0].end, 4);
    expect(bubble.x).toBeGreaterThanOrEqual(width - 16 - room - 0.6);
  });
});

it('a photo has round corners of 16, no edge and no bubble, and is cut to fill; a sage shape waits under it', async () => {
  const u = await draw(silent(some(1)));
  const look = StyleSheet.flatten(u.getByTestId('chat-photo-m1-0').props.style);
  expect([look.borderRadius, look.borderWidth, look.overflow, look.backgroundColor]).toEqual([radius.card, undefined, 'hidden', forestPop.sage]);
  const picture = u.getByTestId('chat-photo-image-m1-0');
  expect([picture.props.resizeMode, picture.props.source]).toEqual(['cover', { uri: some(1)[0].url }]);
});

it('Pinned, Edited, the time, Read and Sent stay where they are; a deleted message shows no photo', async () => {
  const u = await draw(row(some(1), { pinned_at: AT, edited_at: AT }), { showSent: true });
  expect([!!u.getByText(/^Pinned Edited \d/), !!u.getByText('Sent')]).toEqual([true, true]);
  await u.rerender(chat(row(some(1), { deleted: true })));
  expect([parts(u), !!u.getByText('Message deleted')]).toEqual([0, true]);
});

it('a screen reader hears how many photos, then the message as today; each photo is a button', async () => {
  const first = async (raw: Record<string, unknown>) => says(await draw(raw)).slice(0, 5);
  const each = ['Photo 1 of 3', 'Photo 2 of 3', 'Photo 3 of 3'];
  expect(await first(row(some(1)))).toEqual(['Photo', `You. Photo. Message: ${BODY}. Long press for actions.`, expect.stringMatching(/ [ap]m$/)]);
  expect(await first(row(some(3), { pinned_at: AT }))).toEqual([...each, `You. 3 photos. Message: ${BODY}. Pinned. Long press for actions.`, expect.stringMatching(/^Pinned/)]);
  expect(await first(silent(some(3)))).toEqual(['You. 3 photos. Long press for actions.', ...each, expect.stringMatching(/ [ap]m$/)]);
  expect((await first(silent(some(1), ANSWERED))).slice(0, 3)).toEqual(['Replying to: Send me your squat', 'You. Photo. Long press for actions.', 'Photo']);
  const u = await draw(row([shot(0), { ...shot(1), url: null }]));
  const hint = (name: string) => u.getByRole('button', { name }).props.accessibilityHint;
  expect([hint('Photo 1 of 2'), hint('Photo 2 of 2')]).toEqual(['Opens the photo full size', undefined]);
});

it('a hold on a photo opens the menu of its message, with the same haptic, also where there is no picture', async () => {
  const onLongPress = jest.fn();
  const u = await draw(silent([shot(0), { ...shot(1), url: null }], ANSWERED), { onLongPress });
  for (const name of ['Photo 1 of 2', 'Photo 2 of 2', 'Replying to: Send me your squat', 'You. 2 photos. Long press for actions.']) await userEvent.setup().longPress(u.getByLabelText(name), { duration: 400 }); // a finger, not a handler found above it
  expect(onLongPress.mock.calls.map(([m]) => m.id)).toEqual(['m1', 'm1', 'm1', 'm1']);
  expect(HapticService.selection).toHaveBeenCalledTimes(4);
  expect(u.queryByTestId('chat-photo-viewer')).toBeNull();
});

it('a tap on a photo without a picture opens nothing', async () => {
  const u = await draw(row([shot(0), { ...shot(1), url: null }]));
  const tap = (i: number) => userEvent.setup().press(u.getByTestId(`chat-photo-m1-${i}`));
  await tap(1);
  expect([!!u.queryByTestId('chat-photo-viewer'), (HapticService.softImpact as jest.Mock).mock.calls.length]).toEqual([false, 0]);
  await tap(0);
  expect(!!u.queryByTestId('chat-photo-viewer')).toBe(true);
});

it.each([
  ['own photo without words', silent(some(1)), true, ['Reply', 'Pin', 'Delete for everyone']],
  ['own photo with words', row(some(1)), true, ['Reply', 'Copy', 'Edit', 'Pin', 'Delete for everyone']],
  ["the other person's, without words", silent(some(2)), false, ['Reply', 'Pin', 'Report Message']],
  ["the other person's, with words", row(some(2)), false, ['Reply', 'Copy', 'Pin', 'Report Message']],
])('the menu of %s', async (_name, raw, isMine, options) => {
  const os = Object.getOwnPropertyDescriptor(Platform, 'OS') as PropertyDescriptor;
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' }); // the app's own sheet; an iPhone gets the same list
  jest.spyOn(Date, 'now').mockReturnValue(Date.parse(AT));
  const target = { id: 'm1', body: String(raw.body), created_at: AT, v2: readThreadV2Fields(raw) };
  const menu = { target, isMine, thread: { muted: false, editing: null, busy: false }, muteOpen: false } as unknown as React.ComponentProps<typeof ThreadV2Menus>;
  const u = await render(<ThreadV2Menus {...menu} onClose={jest.fn()} onReply={jest.fn()} onCopy={jest.fn()} onReport={jest.fn()} onMuteClose={jest.fn()} />);
  expect(u.getAllByRole('button').map((b) => b.props.accessibilityLabel).filter((l: string) => !/^Close/.test(l) && l !== 'Cancel')).toEqual(options);
  Object.defineProperty(Platform, 'OS', os);
});

describe('at full size', () => {
  const open = async (n: number, tap: number) => {
    const dismiss = jest.spyOn(Keyboard, 'dismiss').mockClear();
    const u = await draw(row(some(n)));
    await fireEvent.press(u.getByTestId(`chat-photo-m1-${tap}`));
    expect(dismiss).toHaveBeenCalledTimes(1);
    return u;
  };

  it('a tap opens the photo that was tapped, a swipe goes to the next, Close is a full tap under the clock', async () => {
    const u = await open(3, 1);
    expect(u.getByText('2 of 3')).toBeTruthy();
    const pages = u.getByTestId('chat-photo-pages');
    expect(pages.props).toMatchObject({ horizontal: true, pagingEnabled: true, contentOffset: { x: 390, y: 0 } });
    await fireEvent.scroll(pages, { nativeEvent: { contentOffset: { x: 780, y: 0 } } });
    expect(u.getByText('3 of 3')).toBeTruthy();
    expect(u.getByTestId('chat-photo-pages').props.contentOffset).toEqual({ x: 390, y: 0 }); // a new one would pull the page from under the finger
    const full = u.getByTestId('chat-photo-full-2');
    expect([full.props.source, full.props.resizeMode, full.props.accessibilityLabel]).toEqual([{ uri: some(3)[2].url }, 'contain', 'Photo 3 of 3']);
    expect(u.getByTestId('chat-photo-page-2').props).toMatchObject({ maximumZoomScale: 3, minimumZoomScale: 1 });
    expect(u.getByTestId('chat-photo-viewer').props.accessibilityViewIsModal).toBe(true); // the chat behind is silent
    await fireEvent.press(u.getByRole('button', { name: 'Close photo' }));
    expect(u.queryByTestId('chat-photo-viewer')).toBeNull();
    await fireEvent.press(u.getByTestId('chat-photo-m1-0'));
    expect(u.getByText('1 of 3')).toBeTruthy(); // begins at the photo tapped, not where the last look ended
  });

  it.each([[320, 1], [390, 2]])('%i wide, words at %i: Close is 44 by 44 and the count beside it is whole', async (width, scale) => {
    Object.assign(mockWindow, { width });
    const u = await open(3, 0);
    const at = places(u, width, scale);
    const [close, count] = [at.label('Close photo'), at.text('1 of 3')];
    expect([close.w, close.h]).toEqual([44, 44]);
    expect(close.y).toBeGreaterThanOrEqual(47);
    near(count.x + count.w / 2, width / 2);
    expect(count.right).toBeLessThan(close.x);
  });

  it('one photo has no count; a turned phone lays the same photo out anew', async () => {
    const one = await open(1, 0);
    expect(one.queryByText(/ of /)).toBeNull();
    const u = await open(2, 1);
    Object.assign(mockWindow, { width: 844, height: 390 });
    await u.rerender(chat(row(some(2))));
    expect(u.getByTestId('chat-photo-pages').props.contentOffset).toEqual({ x: 844, y: 0 });
    expect(StyleSheet.flatten(u.getByTestId('chat-photo-full-1').props.style)).toMatchObject({ width: 844, height: 390 });
  });

  it('the clock is light while it is open, and Back on Android closes it', async () => {
    const u = await open(2, 0);
    const there = () => [!!u.queryByTestId('chat-photo-viewer'), !!u.queryByTestId('clock-light')];
    expect(there()).toEqual([true, true]);
    await fireEvent(u.getByTestId('chat-photo-viewer'), 'requestClose');
    expect(there()).toEqual([false, false]);
  });

  it('Close and the count have ink of their own under them; on the dark ground both look as drawn', async () => {
    const u = await open(2, 0);
    const look = (part: unknown) => StyleSheet.flatten((part as { props: { style: object } }).props.style) as Record<string, unknown>;
    const close = u.getByRole('button', { name: 'Close photo' });
    const count = u.getByText('1 of 2');
    expect(look(u.getByTestId('chat-photo-viewer')).backgroundColor).toBe(colors.ink);
    expect([look(close), look(close.children[0])]).toMatchObject([{ backgroundColor: colors.ink, borderRadius: radius.chip }, { backgroundColor: withAlpha(colors.bone, 0.16), borderRadius: radius.chip }]);
    expect([look(count).color, look(count.parent)]).toMatchObject([colors.bone, { backgroundColor: colors.ink, borderRadius: radius.chip }]);
    const at = places(u, 390);
    const [text, ground] = [at.text('1 of 2'), at.around('1 of 2')];
    near(ground.h, text.h);
    expect(ground.w).toBeGreaterThan(text.w + 8);
    near(ground.x + ground.w / 2, 195);
    near(ground.y + ground.h / 2, at.label('Close photo').y + 22);
  });

  it('a small spinner turns where the full size is still loading: gone when it is there or did not load, back for a new try', async () => {
    const u = await open(3, 0);
    const turning = () => [0, 1, 2].filter((i) => u.queryByTestId(`chat-photo-loading-${i}`));
    expect(turning()).toEqual([0, 1, 2]);
    const spinner = u.getByTestId('chat-photo-loading-0');
    expect([spinner.type, spinner.props.size, spinner.props.color]).toEqual(['ActivityIndicator', 'small', colors.bone]);
    const at = places(u, 390).id('chat-photo-loading-0');
    expect([at.x + at.w / 2, at.y + at.h / 2]).toEqual([195, 422]); // the middle of the photo
    await fireEvent(u.getByTestId('chat-photo-full-0'), 'load', { nativeEvent: {} });
    await fireEvent(u.getByTestId('chat-photo-full-1'), 'error', { nativeEvent: {} });
    expect(turning()).toEqual([2]);
    await u.rerender(chat(row([shot(4), shot(5), shot(6)]))); // a new link at minute 14: the photo that is there stays until the next one came
    expect(turning()).toEqual([1, 2]);
  });

  it('a full size that does not load shows the sign there alone: the small photo keeps the link it stands on until that one failed itself', async () => {
    const u = await open(3, 1);
    const [a, b, c] = some(3).map((p) => p.url);
    await fireEvent(u.getByTestId('chat-photo-full-1'), 'error', { nativeEvent: {} });
    expect([links(u, 'image-m1'), links(u, 'full')]).toEqual([[a, b, c], [a, null, c]]);
    await u.rerender(chat(row([shot(0), { ...shot(1), url: null }, shot(2)]))); // the page took the link out of its row and asks for the next one
    expect([links(u, 'image-m1'), links(u, 'full')]).toEqual([[a, b, c], [a, null, c]]);
    await u.rerender(chat(row([shot(0), shot(5), shot(2)]))); // on a weak signal the row comes and a picture does not: a new link would empty the small one
    expect([links(u, 'image-m1'), links(u, 'full')]).toEqual([[a, b, c], [a, shot(5).url, c]]);
    await fireEvent(u.getByTestId('chat-photo-full-1'), 'error', { nativeEvent: {} });
    expect([links(u, 'image-m1'), links(u, 'full')]).toEqual([[a, b, c], [a, null, c]]);
    await fireEvent(u.getByTestId('chat-photo-image-m1-1'), 'error', { nativeEvent: {} });
    expect(links(u, 'image-m1')).toEqual([a, shot(5).url, c]); // its own link failed: the one of the row
    await fireEvent(u.getByTestId('chat-photo-image-m1-1'), 'error', { nativeEvent: {} });
    await u.rerender(chat(row([shot(0), { ...shot(1), url: null }, shot(2)])));
    expect(links(u, 'image-m1')).toEqual([a, null, c]); // no older link comes back
  });

  it('it closes when the message is deleted by the other person', async () => {
    const u = await open(2, 0);
    await u.rerender(chat(row(some(2), { deleted: true })));
    expect(u.queryByTestId('chat-photo-viewer')).toBeNull();
  });
});

it('without the call of a page a picture that did not load still shows the sign, and comes with its next link', async () => {
  const u = await draw(row(some(1)));
  await fireEvent(u.getByTestId('chat-photo-image-m1-0'), 'error', { nativeEvent: {} });
  await act(async () => undefined);
  expect(u.queryByTestId('chat-photo-image-m1-0')).toBeNull();
  await u.rerender(chat(row([shot(9)])));
  expect(u.getByTestId('chat-photo-image-m1-0').props.source).toEqual({ uri: shot(9).url });
});

it('without the call of a page: three photos that fail together, small and at full size, end after one turn', async () => {
  const u = await draw(row(some(3)));
  await fireEvent.press(u.getByTestId('chat-photo-m1-0'));
  const there = () => u.queryAllByTestId(/^chat-photo-(image-m1|full)-/);
  let turns = 0;
  const all = (i: number) => [u.getByTestId(`chat-photo-image-m1-${i}`), u.getByTestId(`chat-photo-full-${i}`)];
  for (let pictures = [0, 1, 2].flatMap(all); pictures.length && turns < 10; pictures = there()) {
    const errors = pictures.map((p) => p.props.onError as (e: unknown) => void);
    await act(async () => errors.forEach((failed) => failed({ nativeEvent: {} }))); // as the phone says it: all of them in one breath
    turns += 1;
  }
  expect([turns, there().length]).toEqual([1, 0]);
});
