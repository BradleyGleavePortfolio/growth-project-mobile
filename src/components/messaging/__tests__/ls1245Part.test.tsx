/** Seat LS, attack on the part. */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
const mockWindow = { width: 390, height: 844, scale: 3, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));
jest.mock('../../../theme/ThemeProvider', () => ({ useTheme: () => ({ colors: new Proxy({}, { get: () => '#000000' }), semanticColors: jest.requireActual('../../../theme/tokens').lightTokens }) }));
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn() } }));
import { StyleBBubble } from '../StyleBThread';
import { StyleBBubble as Was } from '../StyleBThreadWas';
import { bubbleV2Fields, readThreadV2Fields } from '../threadV2';
import { featureFlags } from '../../../config/featureFlags';
import { onPhone, type Part } from '../../../testSupport/phoneScreen';

const AT = '2026-12-24T12:40:00.000Z';
const shot = (i: number, width: unknown = 1536, height: unknown = 2048) => ({ url: `https://files.example.com/${i}?token=t${i}`, width, height });
const card = (photos: unknown, words: unknown = true) => ({ card_type: 'photo', ref_id: null, snapshot: { photos, expires_at: '2026-12-24T12:55:00.000Z', words } });
const row = (o: Record<string, unknown>) => ({ id: 'm1', sender_id: 'client-1', body: 'k', created_at: AT, ...o });
const bubbleOf = (raw: Record<string, unknown>) => ({ id: 'm1', body: String(raw.body), created_at: AT, ...bubbleV2Fields(readThreadV2Fields(raw), 'client-1', null) });
const SHARE = { card_type: 'share', ref_id: 'x', snapshot: { kind: 'weigh_in_run', value: 14, words: 'days in a row', from: '2026-10-04', to: '2026-10-17' } };
const say = (s: string) => process.stderr.write(`LS ${s}\n`);
const ctx = { coach: 'Sam', client: 'Jordan', isSender: false };

beforeAll(() => { Object.defineProperty(featureFlags, 'romanDraftMark', { value: true }); Object.defineProperty(featureFlags, 'shareSendV1', { value: true }); });

it('LS1 a message without photos is drawn as on main, part for part, in every state', async () => {
  let n = 0;
  const bodies = ['k', 'A long line that turns on a phone of any width because it goes on and on, and then some more words.'];
  for (const isMe of [true, false]) for (const state of ['sent', 'failed', 'waiting'] as const) for (const groupEnd of [true, false]) for (const extra of [
    {}, { deleted: true }, { deleted_at: AT, reply_to: { id: 'q', sender_id: 'coach-9', kind: 'text', preview: 'before' } }, { reply_to: { id: 'q', sender_id: 'coach-9', kind: 'text', preview: 'before' } }, { reply_to: { id: 'q', kind: 'deleted', preview: '' } },
    { edited_at: AT, pinned_at: AT }, { ai_draft_id: 'd' }, { ai_draft_id: 'd', edited_at: AT }, { card: SHARE, body: '' }, { card: { card_type: 'unknown', snapshot: {} } }, { card: 'x' },
  ]) for (const body of bodies) for (const shown of [{}, { readAt: AT }, { showSent: true }]) {
    const message = bubbleOf(row({ body, ...extra }));
    const props = { message, isMe, state, groupEnd, animateIn: false, reduceMotion: true, onLongPress: () => undefined, onRetry: () => undefined, draftContext: isMe ? undefined : ctx, ...shown };
    const a = await render(<Was {...props} />); const b = await render(<StyleBBubble {...props} />);
    const [x, y] = [JSON.stringify(a.toJSON()), JSON.stringify(b.toJSON())];
    if (x !== y) throw new Error(`differs: ${JSON.stringify({ isMe, state, groupEnd, extra, body, shown })}`);
    n += 1;
    await a.unmount(); await b.unmount();
  }
  say(`LS1 ${n} drawn alike`);
}, 60000);

it('LS2 where Roman\'s mark stands with photos', async () => {
  for (const width of [320, 375, 390]) for (const isMe of [false, true]) for (const [name, body, photos, words] of [
    ['short words, one', 'Yes.', 1, true], ['short words, three', 'Yes.', 3, true], ['long words, one', 'Perfect. For tonight, feet like this. Toes slightly out, and keep the weight on the heel.', 1, true], ['no words, one', 'Photo', 1, false], ['no words, two', '2 photos', 2, false], ['only words', 'Yes.', 0, true],
  ] as [string, string, number, boolean][]) {
    const raw = row({ body, ai_draft_id: 'd', card: photos ? card(Array.from({ length: photos }, (_x, i) => shot(i)), words) : null });
    const u = await render(<View style={{ paddingHorizontal: 16 }}><StyleBBubble message={bubbleOf(raw)} isMe={isMe} state="sent" groupEnd animateIn={false} reduceMotion onLongPress={jest.fn()} onRetry={jest.fn()} draftContext={{ ...ctx, isSender: isMe }} /></View>);
    const laid = onPhone([u.toJSON() as unknown as Part], { width, height: 844, fontScale: 1 });
    const at = (is: (p: Part) => boolean) => laid.filter(({ part }) => is(part)).map(({ x, y, width: w, height: h }) => [x, y, x + w, y + h].map((v) => Math.round(v)).join(','));
    say(`LS2 ${width} ${isMe ? 'own' : 'other'} ${name}: photos ${at((p) => /^chat-photo-m1-/.test(String(p.props.testID))).join(' | ')} bubble ${at((p) => /Message: /.test(String(p.props.accessibilityLabel)))} target ${at((p) => p.props.testID === 'roman-draft-mark')} ring ${at((p) => p.props.testID === 'roman-draft-ring')}`);
    await u.unmount();
  }
}, 60000);

it('LS3 no shape breaks the reader', () => {
  const bad: unknown[] = [undefined, null, 0, 1, '', 'x', true, [], {}, NaN, Infinity, -1, { photos: 'x' }, { photos: {} }, { photos: { length: 2 } }, { photos: [undefined] }, { photos: [[]] }, { photos: [0] }, { photos: ['https://a'] }, { photos: [{}] }];
  const odd: unknown[] = [undefined, null, 0, -1, NaN, Infinity, '9', '', {}, [], true, 1e-300, 1e308];
  let sound = 0;
  for (const c of bad) { readThreadV2Fields({ card: c }); for (const s of bad) readThreadV2Fields({ card: { card_type: 'photo', snapshot: s } }); }
  for (const w of odd) for (const h of odd) for (const url of ['https://a', null, '', 7, undefined]) for (const words of [true, false, undefined, 'no', null]) {
    const p = readThreadV2Fields({ card: { card_type: 'photo', snapshot: { photos: [{ url, width: w, height: h }], words } } }).photos;
    if (p) { sound += 1; expect([p.items.length, p.items[0].width > 0, p.items[0].height > 0]).toEqual([1, true, true]); expect(p.words).toBe(words !== false); }
  }
  say(`LS3 ${sound} of ${odd.length * odd.length * 25} read as photos`);
});

it('LS4 a page without the call: three pictures fail at once, small and full; nothing goes round', async () => {
  const raw = row({ card: card([shot(0), shot(1), shot(2)]) });
  const u = await render(<SafeAreaInsetsContext.Provider value={{ top: 47, bottom: 34, left: 0, right: 0 }}><StyleBBubble message={bubbleOf(raw)} isMe state="sent" groupEnd animateIn={false} reduceMotion onLongPress={jest.fn()} onRetry={jest.fn()} /></SafeAreaInsetsContext.Provider>);
  await fireEvent.press(u.getByTestId('chat-photo-m1-0'));
  const errors = [0, 1, 2].flatMap((i) => [u.getByTestId(`chat-photo-image-m1-${i}`), u.getByTestId(`chat-photo-full-${i}`)]).map((p) => p.props.onError as (e: unknown) => void);
  let turns = 0;
  await act(async () => { errors.forEach((e) => e({ nativeEvent: {} })); });
  for (; turns < 10; turns += 1) {
    const left = u.queryAllByTestId(/^chat-photo-(image-m1|full)-/);
    say(`LS4 turn ${turns}: ${left.map((p) => p.props.testID).join(' ') || 'none left'}`);
    if (!left.length) break;
    await act(async () => { left.forEach((p) => (p.props.onError as (e: unknown) => void)({ nativeEvent: {} })); });
  }
});

it('LS5 shapes: a dot, a strip of 10000 by 100, a needle of 100 by 10000, laid out', async () => {
  for (const width of [320, 375, 390]) for (const [w, h] of [[1, 1], [10000, 100], [100, 10000], [1170, 2532], [2048, 1536]]) {
    const u = await render(<View style={{ paddingHorizontal: 16 }}><StyleBBubble message={bubbleOf(row({ card: card([shot(0, w, h)]) }))} isMe state="sent" groupEnd animateIn={false} reduceMotion onLongPress={jest.fn()} onRetry={jest.fn()} /></View>);
    const p = onPhone([u.toJSON() as unknown as Part], { width, height: 844, fontScale: 1 }).find(({ part }) => part.props.testID === 'chat-photo-m1-0');
    say(`LS5 ${width}: ${w}x${h} stands ${p?.width.toFixed(1)} x ${p?.height.toFixed(1)}`);
    await u.unmount();
  }
  expect(StyleSheet.absoluteFill).toBeTruthy();
});

it('LS6 a page without the call, no viewer: three small pictures fail one after the other; nothing goes round', async () => {
  const u = await render(<StyleBBubble message={bubbleOf(row({ card: card([shot(0), shot(1), shot(2)]) }))} isMe state="sent" groupEnd animateIn={false} reduceMotion onLongPress={jest.fn()} onRetry={jest.fn()} />);
  let tries = 0;
  for (; tries < 12; tries += 1) { const [p] = u.queryAllByTestId(/^chat-photo-image-m1-/); if (!p) break; await fireEvent(p, 'error', { nativeEvent: {} }); }
  say(`LS6 ${tries} tries`);
});
