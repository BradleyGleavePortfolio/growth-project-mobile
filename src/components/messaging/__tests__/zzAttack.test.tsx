/**
 * CHECKIN-BUTTON-M: a message of the coach that asks for a check-in carries the button "Check in", in both bubbles of the
 * chat. The numbers are the points of the order. The page around it is in src/__tests__/checkInButtonPage.test.tsx, the way
 * to the form and back in src/navigation/__tests__/backToOrigin.test.tsx.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';

let mockFlags: Record<string, boolean> = {};
jest.mock('../../../config/featureFlags', () => ({ get featureFlags() { return mockFlags; } }));
jest.mock('../../../theme/ThemeProvider', () => ({ useTheme: () => ({ semanticColors: jest.requireActual('../../../theme/tokens').lightTokens }) }));
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn() } }));
jest.mock('@expo/vector-icons', () => {
  const { View: Box } = jest.requireActual('react-native');
  return { Ionicons: ({ size, name }: { size: number; name: string }) => <Box testID={`icon-${name}`} style={{ width: size, height: size }} /> };
});
jest.mock('../../roman/RomanAvatar', () => () => null);

import MessageBubble, { type BubbleMessage } from '../MessageBubble';
import { StyleBBubble } from '../StyleBThread';
import { bubbleV2Fields, readThreadV2Fields } from '../threadV2';
import { lightTokens as sc, radius } from '../../../theme/tokens';
import { onPhone, type Part } from '../../../testSupport/phoneScreen';
import { reached, type Drawn } from '../../../testSupport/voiceOver';

const AT = '2027-03-07T17:00:00.000Z';
const WORDS = 'Hey Maya, how did this week go? Take a minute to check in.';
/** As the server writes them: a check-in of a package names its piece, one to many clients names nothing (cards.service.ts:98). */
const PACKAGE = { card_type: 'check_in', ref_id: 'piece-1', snapshot: { title: 'Check-in', note: null } };
const MANY = { card_type: 'check_in', ref_id: null, snapshot: { title: 'Check-in', note: 'Sunday' } };
const row = (o: Record<string, unknown> = {}) => ({ id: 'm1', sender_id: 'coach-1', body: WORDS, created_at: AT, card: PACKAGE, ...o });
const messageOf = (raw: Record<string, unknown>): BubbleMessage =>
  ({ id: String(raw.id), body: String(raw.body ?? ''), created_at: AT, ...bubbleV2Fields(readThreadV2Fields(raw), 'client-1', null) });

type Hand = { onCheckIn?: (m: BubbleMessage) => void; onLongPress?: (m: BubbleMessage) => void; isMe?: boolean; draftContext?: { coach: string; client: string; isSender: boolean } };
const BUBBLES: [string, (raw: Record<string, unknown>, more?: Hand) => React.ReactElement][] = [
  ['the bubble of Style B', (raw, more = {}) => (
    <StyleBBubble message={messageOf(raw)} isMe={false} state="sent" groupEnd animateIn={false} reduceMotion onLongPress={jest.fn()} onRetry={jest.fn()} {...more} />)],
  ['the older bubble', (raw, more = {}) => <MessageBubble message={messageOf(raw)} isMe={false} onLongPress={jest.fn()} {...more} />],
];
type U = Awaited<ReturnType<typeof render>>;
const buttons = (u: U) => u.queryAllByText('Check in').length;

beforeEach(() => { jest.clearAllMocks(); mockFlags = { c3StyleB: true, shareSendV1: false, romanDraftMark: true }; });

describe('what a row says', () => {
  it.each([true, false])('21: a check-in card is read with shareSendV1 %s, with the piece of the package or none', (shareSendV1) => {
    mockFlags.shareSendV1 = shareSendV1;
    expect([PACKAGE, MANY, { card_type: 'check_in' }, { card_type: 'check_in', ref_id: 7, snapshot: [1, 2] }, { card_type: 'check_in', ref_id: '', snapshot: 'x', questions: [{ id: 'q' }] }]
      .map((card) => readThreadV2Fields(row({ card })).checkIn)).toEqual([{ ref: 'piece-1' }, { ref: null }, { ref: null }, { ref: null }, { ref: null }]);
  });

  it('21: no other card and no broken one is a check-in', () => {
    const others = [undefined, null, 'check_in', 7, [], [PACKAGE], {}, { card_type: null }, { card_type: ['check_in'] }, { card_type: 'workout', ref_id: 'w1', snapshot: {} },
      { card_type: 'share', snapshot: { kind: 'recent_best', value: 225, words: 'Back squat', to: '2027-03-06' } }, { card_type: 'time_offer', ref_id: 'o1', snapshot: { times: [] } }];
    expect(others.map((card) => readThreadV2Fields(row({ card })).checkIn)).toEqual(others.map(() => undefined));
  });
});

describe.each(BUBBLES)('%s', (_name, bubble) => {
  it.each([[PACKAGE, true], [PACKAGE, false], [MANY, true], [MANY, false]])('21: the button stands under the words and hands its message over (%j, shareSendV1 %s)', async (card, shareSendV1) => {
    mockFlags.shareSendV1 = shareSendV1;
    const onCheckIn = jest.fn();
    const onLongPress = jest.fn();
    const u = await render(bubble(row({ card }), { onCheckIn, onLongPress }));
    expect(u.getByText(WORDS)).toBeTruthy(); // the coach's words stay as they are; the card adds none of its own
    expect(u.queryByText(/Sunday/)).toBeNull();
    const button = u.getByRole('button', { name: 'Check in' });
    expect(StyleSheet.flatten(button.props.style)).toMatchObject({ backgroundColor: sc.accent, borderRadius: radius.button });
    await fireEvent.press(button);
    expect(onCheckIn.mock.calls.map(([m]) => [m.id, m.checkIn])).toEqual([['m1', { ref: card.ref_id }]]);
    expect(onLongPress).not.toHaveBeenCalled();
  });

  it('21: no button when the page hands no action over: the coach reads the same words', async () => {
    const u = await render(bubble(row(), { isMe: true }));
    expect([u.getAllByText(WORDS).length, buttons(u)]).toEqual([1, 0]);
  });

  it('21: none on a deleted message, an ordinary one, a card of another type, or in a quote of a check-in', async () => {
    const quote = { reply_to: { id: 'm0', sender_id: 'coach-1', kind: 'text', preview: WORDS }, body: 'It went well.', sender_id: 'client-1', card: null };
    for (const raw of [row({ deleted: true, body: '' }), row({ deleted_at: AT }), row({ card: null }), row({ card: { card_type: 'workout', ref_id: 'w1', snapshot: {} } }), row(quote)]) {
      const u = await render(bubble(raw, { onCheckIn: jest.fn() }));
      expect([raw, buttons(u)]).toEqual([raw, 0]);
      await u.unmount();
    }
  });

  it('22: VoiceOver reaches the words, then the button, each by itself; the long press on the words keeps its menu', async () => {
    const onLongPress = jest.fn();
    const onCheckIn = jest.fn();
    const u = await render(bubble(row({ pinned_at: AT }), { onLongPress, onCheckIn }));
    const stops = reached(u.container as unknown as Drawn).filter((stop) => stop.role === 'button');
    expect(stops.map((stop) => stop.says)).toEqual([`Message: ${WORDS}. Pinned. Long press for actions.`, 'Check in']);
    await fireEvent(u.getByText(WORDS), 'longPress');
    expect([onLongPress.mock.calls.map(([m]) => m.id), onCheckIn.mock.calls]).toEqual([['m1'], []]);
  });

  it('22: Roman\'s mark on a drafted message does not lie over the button', async () => {
    const u = await render(<View style={{ paddingHorizontal: 16 }}>{bubble(row({ ai_draft_id: 'd1' }), { onCheckIn: jest.fn(), draftContext: { coach: 'Kim', client: 'Maya', isSender: false } })}</View>);
    const laid = onPhone([u.toJSON() as unknown as Part], { width: 320, height: 568, fontScale: 1.3 });
    const at = (is: (p: Part) => boolean) => laid.find(({ part }) => is(part))!;
    const button = at((p) => p.props.accessibilityLabel === 'Check in');
    expect(button.y + button.height).toBeLessThanOrEqual(at((p) => p.props.testID === 'roman-draft-mark').y);
  });

  const SIZES = ([[320, 3.12], [280, 2]] as [number, number][]).flatMap(([w, t]) => ['Hi', WORDS, 'Internationalisation '.repeat(95)].flatMap((b) => [20_000, 200_000].map((h) => [w, t, b.length, h, b] as const)));
  it.each(SIZES)('ATTACK %i wide, text %d times, %i letters, frame %i', async (width, text, _n, frame, body) => {
    {
      const u = await render(<View style={{ paddingHorizontal: 16 }}>{bubble(row({ body }), { onCheckIn: jest.fn() })}</View>);
      const laid = onPhone([u.toJSON() as unknown as Part], { width, height: frame, fontScale: text }); // a list gives a message all the height it asks for
      const at = (is: (p: Part) => boolean) => {
        const place = laid.find((p) => is(p.part))!;
        return { ...place, right: place.x + place.width, end: place.y + place.height };
      };
      const said = at((p) => p.type === 'Text' && (p.children ?? []).join('') === body);
      const button = at((p) => p.props.accessibilityLabel === 'Check in');
      const label = at((p) => p.type === 'Text' && (p.children ?? []).join('') === 'Check in');
      const press = at((p) => String(p.props.accessibilityLabel).startsWith('Message: '));
      const ground = at((p) => p.type === 'View' && (p.children ?? []).some((c) => typeof c !== 'string' && c.props.accessibilityLabel === 'Check in'));
      process.stdout.write(`\nMEASURE w${width} t${text} letters${body.length} frame${frame} said.end=${said.end} button=${button.y}..${button.end} ground=${ground.y}..${ground.end}\n`);
      expect(button.height).toBeGreaterThanOrEqual(44);
      expect(button.y).toBeGreaterThanOrEqual(press.end); // no area lies over another
      expect(button.y).toBeGreaterThanOrEqual(said.end);
      expect(Math.abs(button.x - said.x)).toBeLessThan(0.6);
      expect(button.right).toBeGreaterThanOrEqual(said.right - 0.6);
      expect([button.x >= ground.x, button.right <= ground.right, button.end <= ground.end]).toEqual([true, true, true]);
      expect(ground.right).toBeLessThanOrEqual(16 + (width - 32) * 0.8 + 0.6);
      expect([label.x >= button.x, label.right <= button.right, label.height <= button.height]).toEqual([true, true, true]);
      await u.unmount();
    }
  });
});
