/**
 * CHAT-PHOTO-SEE-M: the photos of a message in the bubble both one-to-one chats share: what is read from the server's row,
 * how it stands on a phone (laid out by the phone's own engine), what a tap, a hold and a screen reader do.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

const mockWindow = { width: 390, height: 844, scale: 3, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));
jest.mock('../../../theme/ThemeProvider', () => ({ useTheme: () => ({
  colors: new Proxy({}, { get: () => '#000000' }),
  semanticColors: jest.requireActual('../../../theme/tokens').lightTokens,
}) }));
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn() } }));

import { StyleBBubble, type StyleBBubbleProps } from '../StyleBThread';
import { bubbleV2Fields, readThreadV2Fields } from '../threadV2';
import { withLinks } from '../threadPage';
import { featureFlags } from '../../../config/featureFlags';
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
  };
};
const near = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(0.6);
/** How many parts of photos are drawn (a number: a drawn part in a failed comparison is a circle no test worker can send). */
const parts = (u: View_) => u.queryAllByTestId(/^chat-photo/).length;
const says = (u: View_) => reached(u.container as unknown as Drawn).map((e) => e.says);

beforeEach(() => { jest.clearAllMocks(); Object.assign(mockWindow, { width: 390, height: 844 }); });
afterEach(() => jest.restoreAllMocks());


const show = (o: unknown) => process.stdout.write(`LOSEE ${JSON.stringify(o)}\n`);
void says; void near; void silent;

describe.each([320, 375, 390])('LO at %i', (width) => {
  it('Roman\'s mark beside photos with few words, and without photos: where it stands from its bubble', async () => {
    jest.replaceProperty(featureFlags, 'romanDraftMark', true);
    const context = { coach: 'Kim', client: 'Sam', isSender: false };
    const at = async (raw: Record<string, unknown>) => {
      const u = await draw({ ...raw, ai_draft_id: 'd1' }, { isMe: false, draftContext: context });
      const laid = onPhone([u.toJSON() as unknown as Part], { width, height: 844, fontScale: 1 });
      const one = (is: (p: Part) => boolean) => { const f = laid.find(({ part }) => is(part)); return f && [f.x, f.y, f.width, f.height].map((v) => Math.round(v)); };
      return { mark: one((p) => p.props.testID === 'roman-draft-mark'), bubble: one((p) => /Message: /.test(String(p.props.accessibilityLabel))), photo: one((p) => p.props.testID === 'chat-photo-m1-0') };
    };
    show({ roman: width, words: await at(row(null, { card: null, body: 'Good' })), photos: await at(row(some(2), { body: 'Good' })), silent: await at(silent(some(2))) });
  });

  it('three from the coach, one of a plate from the client: every photo is a full tap, inside the phone', async () => {
    for (const isMe of [true, false]) for (const n of [1, 2, 3]) {
      const { photos } = places(await draw(row(some(n)), { isMe }), width);
      photos.forEach((p) => { expect(p.w).toBeGreaterThanOrEqual(44); expect(p.h).toBeGreaterThanOrEqual(44); expect(p.x).toBeGreaterThanOrEqual(15); expect(p.right).toBeLessThanOrEqual(width - 15); });
    }
  });

  it('the row is as high before, during and after, also with a quote, Pinned and Edited', async () => {
    const high = (u: View_) => Math.max(...onPhone([u.toJSON() as unknown as Part], { width, height: 844, fontScale: 1 }).map((b) => b.y + b.height));
    for (const make of [row, silent]) for (const n of [1, 2, 3]) {
      const more = { ...ANSWERED, pinned_at: AT, edited_at: AT };
      const none = some(n).map((p) => ({ ...p, url: null }));
      const lost = await draw(make(some(n), more));
      const was = high(lost);
      await fireEvent(lost.getByTestId(`chat-photo-image-m1-${n - 1}`), 'error', { nativeEvent: {} });
      expect([high(lost), high(await draw(make(none, more)))]).toEqual([was, was]);
    }
  });
});

it('the server PLAN to the letter, and shapes beside it', () => {
  const plan = { body: 'Is this deep enough?', card: { card_type: 'photo', ref_id: null, snapshot: { photos: [{ url: 'https://files.example.com/a', width: 1536, height: 2048 }], expires_at: ENDS, words: true } } };
  const read = (c: unknown) => readThreadV2Fields({ ...plan, card: c }).photos;
  expect(read(plan.card)).toEqual({ items: plan.card.snapshot.photos, expiresAt: ENDS, words: true });
  const snap = plan.card.snapshot;
  show({ reader: {
    noExpiry: read({ card_type: 'photo', snapshot: { ...snap, expires_at: undefined } }), noWords: read({ card_type: 'photo', snapshot: { ...snap, words: undefined } }),
    emptyUrl: read({ card_type: 'photo', snapshot: { ...snap, photos: [{ url: '', width: 1, height: 1 }] } }), undefinedUrl: read({ card_type: 'photo', snapshot: { ...snap, photos: [{ width: 1, height: 1 }] } }),
    minus: read({ card_type: 'photo', snapshot: { ...snap, photos: [{ url: null, width: -4, height: 3 }] } }), more: read({ card_type: 'photo', snapshot: { ...snap, more: 1, photos: [{ url: null, width: 4, height: 3, key: 'k' }] } }),
  } });
});

it('one read drawn by hand: a photo with its words, a panorama open at full size fits the phone', async () => {
  const u = await draw(row([shot(0, 9000, 900)]));
  await fireEvent.press(u.getByTestId('chat-photo-m1-0'));
  expect(StyleSheet.flatten(u.getByTestId('chat-photo-full-0').props.style)).toMatchObject({ width: 390, height: 844 });
  expect(parts(u)).toBeGreaterThan(0);
});

it('a page that hands in no call (the coach\'s page until CHAT-PHOTO-COACH-M): when a picture that failed once comes back', async () => {
  let now = Date.parse(AT);
  jest.spyOn(Date, 'now').mockImplementation(() => now);
  const read = (k: number) => ({ id: 'm1', sender_role: 'client' as const, created_at: AT, body: BODY, v2: readThreadV2Fields(row([{ ...shot(0), url: `https://files.example.com/a?token=${k}` }], { card: card([{ ...shot(0), url: `https://files.example.com/a?token=${k}` }], true, new Date(now + 900_000).toISOString()) })) });
  const page = (m: ReturnType<typeof read>) => (
    <StyleBBubble message={{ id: m.id, body: m.body, created_at: m.created_at, ...bubbleV2Fields(m.v2, 'client-1', null) }} isMe={false} state="sent" groupEnd animateIn={false} reduceMotion onLongPress={jest.fn()} onRetry={jest.fn()} />
  );
  let there = read(0);
  const u = await render(page(there));
  await fireEvent(u.getByTestId('chat-photo-image-m1-0'), 'error', { nativeEvent: {} });
  let back = -1;
  for (let minute = 1; minute <= 16 && back < 0; minute += 1) {
    now += 60_000;
    there = withLinks(there, read(minute));
    await u.rerender(page(there));
    if (u.queryByTestId('chat-photo-image-m1-0')) back = minute;
  }
  show({ coachPageWithoutCall: `comes back after ${back} minutes` });
  expect(back).toBeGreaterThan(0);
});
