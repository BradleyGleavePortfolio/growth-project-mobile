/** Attack of a review: what is not a check-in is drawn as on main, to the last style; the button in odd company. */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';

let mockFlags: Record<string, boolean> = {};
jest.mock('../../../config/featureFlags', () => ({ get featureFlags() { return mockFlags; } }));
let mockDark = false;
jest.mock('../../../theme/ThemeProvider', () => ({ useTheme: () => ({ semanticColors: jest.requireActual('../../../theme/tokens')[mockDark ? 'darkTokens' : 'lightTokens'] }) }));
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn() } }));
jest.mock('@expo/vector-icons', () => {
  const { View: Box } = jest.requireActual('react-native');
  return { Ionicons: ({ size, name }: { size: number; name: string }) => <Box testID={`icon-${name}`} style={{ width: size, height: size }} /> };
});
jest.mock('../../roman/RomanAvatar', () => () => null);

import MessageBubble, { type BubbleMessage } from '../MessageBubble';
import MainBubble from '../LsMainBubble';
import { StyleBBubble } from '../StyleBThread';
import { StyleBBubble as MainB } from '../LsMainStyleB';
import { bubbleV2Fields, readThreadV2Fields } from '../threadV2';
import { withAnswer } from '../threadPage';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
import { reached, type Drawn } from '../../../testSupport/voiceOver';

const AT = '2027-03-07T17:00:00.000Z';
const CARD = { card_type: 'check_in', ref_id: 'piece-1', snapshot: { title: 'Check-in', note: null } };
const SHARE = { card_type: 'share', snapshot: { kind: 'recent_best', value: 225, words: 'Back squat', to: '2027-03-06' } };
const photo = (words: boolean, n = 1) => ({ card_type: 'photo', snapshot: { words, expires_at: '2027-03-07T18:00:00.000Z', photos: Array.from({ length: n }, (_x, i) => ({ url: `https://x.example.com/${i}.jpg`, width: 300, height: 200 })) } });
const row = (o: Record<string, unknown> = {}) => ({ id: 'm1', sender_id: 'coach-1', body: 'Hey Maya', created_at: AT, card: null, ...o });
const messageOf = (raw: Record<string, unknown>): BubbleMessage =>
  ({ id: String(raw.id), body: String(raw.body ?? ''), created_at: AT, ...bubbleV2Fields(readThreadV2Fields(raw), 'client-1', null) });
const plain = (u: { toJSON: () => unknown }) => JSON.stringify(u.toJSON(), (_k, v) => (typeof v === 'function' ? 'f' : v));

beforeEach(() => { mockDark = false; mockFlags = { c3StyleB: true, shareSendV1: true, romanDraftMark: true }; });

const quote = { reply_to: { id: 'm0', sender_id: 'client-1', kind: 'text', preview: 'Before' } };
const ROWS: [string, Record<string, unknown>][] = [
  ['ordinary', row()], ['edited and pinned', row({ edited_at: AT, pinned_at: AT })], ['deleted', row({ deleted: true, body: '' })], ['deleted check-in', row({ deleted: true, body: '', card: CARD })],
  ['share', row({ body: '', card: SHARE })], ['photo', row({ body: 'Photo', card: photo(false) })], ['photos with words', row({ card: photo(true, 3) })], ['quote', row(quote)],
  ['unknown card', row({ card: { card_type: 'time_offer', ref_id: 'x', snapshot: { times: [1] } } })], ['workout card', row({ card: { card_type: 'workout', ref_id: 'x', snapshot: {} } })],
  ['drafted', row({ ai_draft_id: 'd' })], ['drafted deleted check-in', row({ ai_draft_id: 'd', deleted: true, card: CARD })], ['voice', row({ voice_url: 'https://x.example.com/a.m4a' })],
];
describe.each(ROWS)('as on main: %s', (_n, raw) => {
  it.each([[true, false], [false, false], [true, true], [false, true]])('isMe %s, shareSendV1 off %s', async (isMe, off) => {
    mockFlags.shareSendV1 = !off;
    const ctx = { coach: 'Kim', client: 'Maya', isSender: isMe };
    const hand = { onCheckIn: () => undefined };
    for (const dark of [false, true]) {
      mockDark = dark;
      for (const state of ['sent', 'failed', 'waiting'] as const) {
        const p = { message: messageOf(raw), isMe, state, groupEnd: true, animateIn: false, reduceMotion: true, readAt: isMe ? AT : null, onLongPress: () => undefined, onRetry: () => undefined, draftContext: ctx };
        const a = await render(<StyleBBubble {...p} {...hand} />); const x = plain(a); await a.unmount();
        const b = await render(<MainB {...(p as object as React.ComponentProps<typeof MainB>)} />); const y = plain(b); await b.unmount();
        expect(x).toBe(y);
      }
      const q = { message: { ...messageOf(raw), pending: isMe }, isMe, onLongPress: () => undefined, draftContext: ctx };
      const a = await render(<MessageBubble {...q} {...hand} />); const x = plain(a); await a.unmount();
      const b = await render(<MainBubble {...(q as object as React.ComponentProps<typeof MainBubble>)} />); const y = plain(b); await b.unmount();
      expect(x).toBe(y);
    }
  });
});

it('the coach page (no action): a live check-in is drawn as main draws it, with and without the mark', async () => {
  for (const raw of [row({ card: CARD }), row({ card: CARD, ai_draft_id: 'd', pinned_at: AT })]) for (const isMe of [true, false]) {
    const p = { message: messageOf(raw), isMe, state: 'sent' as const, groupEnd: true, animateIn: false, reduceMotion: true, onLongPress: () => undefined, onRetry: () => undefined, draftContext: { coach: 'Kim', client: 'Maya', isSender: true } };
    const a = await render(<StyleBBubble {...p} />); const x = plain(a); await a.unmount();
    const b = await render(<MainB {...(p as object as React.ComponentProps<typeof MainB>)} />); const y = plain(b); await b.unmount();
    expect(x).toBe(y);
  }
});

type More = Record<string, unknown>;
const BOTH: [string, (raw: Record<string, unknown>, more?: More) => React.ReactElement][] = [
  ['Style B', (raw, more = {}) => <StyleBBubble message={messageOf(raw)} isMe={false} state="sent" groupEnd animateIn={false} reduceMotion onLongPress={jest.fn()} onRetry={jest.fn()} onCheckIn={jest.fn()} {...more} />],
  ['older', (raw, more = {}) => <MessageBubble message={messageOf(raw)} isMe={false} onLongPress={jest.fn()} onCheckIn={jest.fn()} {...more} />],
];
const BODIES: [string, string][] = [
  ['one letter', 'k'], ['nothing', ''], ['a link of 300 letters', `https://example.com/${'a'.repeat(280)}`], ['twenty lines', Array.from({ length: 20 }, (_x, i) => `Line ${i}`).join('\n')], ['two words that just turn', 'Extraordinarily straightforward'],
];
describe.each(BOTH)('%s, the button in odd company', (_n, bubble) => {
  const DRAFTED = { draftContext: { coach: 'Kim', client: 'Maya', isSender: false } };
  it.each(BODIES)('%s: words, button and mark follow one another, nothing over the side, 44 and more', async (_what, body) => {
    for (const width of [320, 360, 375, 390, 430]) for (const fontScale of [1, 1.3, 2, 3.12]) for (const more of [{}, { ai_draft_id: 'd1', pinned_at: AT, edited_at: AT }, quote]) {
      const u = await render(<View style={{ paddingHorizontal: 16 }}>{bubble(row({ body, card: CARD, ...more }), 'ai_draft_id' in more ? DRAFTED : {})}</View>);
      const laid = onPhone([u.toJSON() as unknown as Part], { width, height: 60_000, fontScale });
      const at = (is: (p: Part) => boolean) => laid.find(({ part }) => is(part)) as Placed;
      const say = (t: string) => (p: Part) => p.type === 'Text' && (p.children ?? []).join('') === t;
      const button = at((p) => p.props.accessibilityLabel === 'Check in');
      const label = at(say('Check in'));
      const press = at((p) => String(p.props.accessibilityLabel).startsWith('Message: '));
      const ground = at((p) => p.type === 'View' && (p.children ?? []).some((c) => typeof c !== 'string' && c.props.accessibilityLabel === 'Check in'));
      const where = `${width} ${fontScale} ${JSON.stringify(more)}`;
      expect([where, button.height >= 44, button.width >= 44, button.y >= press.y + press.height - 0.01]).toEqual([where, true, true, true]);
      expect([where, ground.x >= 0, ground.x + ground.width <= width + 0.01, button.x >= ground.x, button.x + button.width <= ground.x + ground.width + 0.01, button.y + button.height <= ground.y + ground.height + 0.01]).toEqual([where, true, true, true, true, true]);
      // the label stands on one line inside the button (24 at each side), never cut
      expect([where, label.x >= button.x + 23.9, label.x + label.width <= button.x + button.width - 23.9, label.height <= 22 * 1.6 + 0.01]).toEqual([where, true, true, true]);
      const mark = at((p) => p.props.testID === 'roman-draft-mark');
      if (mark) expect([where, mark.y >= button.y + button.height - 0.01, mark.x + mark.width <= width]).toEqual([where, true, true]);
      await u.unmount();
    }
  }, 300_000);

  it('VoiceOver: words, button, mark, in this order, each a stop of its own; the button has no disabled or hidden state', async () => {
    const u = await render(bubble(row({ card: CARD, ai_draft_id: 'd1' }), DRAFTED));
    const stops = reached(u.container as unknown as Drawn).filter((s) => s.role === 'button').map((s) => s.says);
    expect(stops).toEqual(['Message: Hey Maya. Long press for actions.', 'Check in', 'Roman helped draft this message. Kim sent it.']);
    const b = u.getByRole('button', { name: 'Check in' });
    expect([b.props.accessible, b.props.accessibilityState, b.props.accessibilityHint, b.props.accessibilityElementsHidden, b.props.importantForAccessibility]).toEqual([true, expect.objectContaining({ disabled: false }), "Opens today's check-in.", undefined, undefined]);
    let up = b.parent; const above: unknown[] = [];
    while (up) { above.push(up.props?.accessible, up.props?.accessibilityElementsHidden, up.props?.pointerEvents); up = up.parent; }
    expect(above.filter((v) => v !== undefined && v !== null && v !== false)).toEqual([]);
  });

  it('the long press on the button is not the menu of the message, and the press goes out with haptics once', async () => {
    const onLongPress = jest.fn(); const onCheckIn = jest.fn();
    const u = await render(bubble(row({ card: CARD }), { onLongPress, onCheckIn }));
    const b = u.getByRole('button', { name: 'Check in' });
    expect(b.props.onLongPress).toBeUndefined();
    await fireEvent.press(b);
    expect([onLongPress.mock.calls.length, onCheckIn.mock.calls.length]).toEqual([0, 1]);
    expect(StyleSheet.flatten(b.props.style).minHeight).toBe(44);
  });
});

it('a pin, an edit or a delete of a check-in answers without its card: the button stays, and goes with the delete', () => {
  const have = { id: 'm1', sender_role: 'coach' as const, body: 'Hey Maya', created_at: AT, v2: readThreadV2Fields(row({ card: CARD })) };
  const answer = (o: object) => ({ ...have, v2: readThreadV2Fields({ id: 'm1', sender_id: 'coach-1', body: 'Hey Maya', created_at: AT, ...o }) });
  const pinned = withAnswer([have], answer({ pinned_at: AT }))[0];
  expect([pinned.v2.pinned_at, pinned.v2.checkIn]).toEqual([AT, { ref: 'piece-1' }]);
  const gone = withAnswer([have], answer({ deleted: true }))[0];
  expect(bubbleV2Fields(gone.v2, 'client-1', null)).toMatchObject({ deleted: true });
});
