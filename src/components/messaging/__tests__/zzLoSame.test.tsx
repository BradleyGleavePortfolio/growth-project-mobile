/** LO: the chat is as it was for every message that is no check-in, and for a check-in where the page hands no action over. */
import React from 'react';
import { View } from 'react-native';
import { render } from '@testing-library/react-native';
let mockFlags: Record<string, boolean> = {};
jest.mock('../../../config/featureFlags', () => ({ get featureFlags() { return mockFlags; } }));
jest.mock('../../../theme/ThemeProvider', () => ({ useTheme: () => ({ semanticColors: jest.requireActual('../../../theme/tokens').lightTokens }) }));
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn() } }));
jest.mock('@expo/vector-icons', () => {
  const { View: Box } = jest.requireActual('react-native');
  return { Ionicons: ({ size, name }: { size: number; name: string }) => <Box testID={`icon-${name}`} style={{ width: size, height: size }} /> };
});
jest.mock('../../roman/RomanAvatar', () => () => null);
import NowOld from '../MessageBubble';
import { StyleBBubble as NowB } from '../StyleBThread';
import * as nowV2 from '../threadV2';
import MainOld from '../zzMainMessageBubble';
import { StyleBBubble as MainB } from '../zzMainStyleBThread';
import * as mainV2 from '../zzMainThreadV2';
import { onPhone, type Part } from '../../../testSupport/phoneScreen';
import { reached, type Drawn } from '../../../testSupport/voiceOver';

const AT = '2027-03-07T17:00:00.000Z';
const CHECK = { card_type: 'check_in', ref_id: 'p1', snapshot: { title: 'Check-in', note: null } };
const SHARE = { card_type: 'share', ref_id: null, snapshot: { kind: 'recent_best', value: 225, words: 'Back squat', to: '2027-03-06' } };
const PHOTO = { card_type: 'photo', snapshot: { photos: [{ url: null, width: 600, height: 800 }], words: true, expires_at: AT } };
const OFFER = { card_type: 'time_offer', ref_id: 'o', snapshot: { times: [AT] } };
const row = (o: object) => ({ id: 'm', sender_id: 'k1', body: 'Good work on Friday.', created_at: AT, card: null, ...o }) as Record<string, unknown>;
const ROWS: Record<string, Record<string, unknown>> = {
  text: row({}), deleted: row({ deleted: true, body: '' }), 'a deleted check-in': row({ deleted: true, body: '', card: CHECK }), edited: row({ edited_at: AT, pinned_at: AT }),
  quote: row({ reply_to: { id: 'q', sender_id: 'k1', kind: 'text', preview: 'How did this week go?' } }), drafted: row({ ai_draft_id: 'd' }), share: row({ card: SHARE, body: '' }),
  photo: row({ card: PHOTO }), 'photo without words': row({ card: { ...PHOTO, snapshot: { ...PHOTO.snapshot, words: false } }, body: 'Photo' }), offer: row({ card: OFFER }), workout: row({ card: { card_type: 'workout', ref_id: 'w', snapshot: {} } }),
};
const ctx = { coach: 'Kim', client: 'Maya', isSender: false };
const plain = (u: { toJSON: () => unknown }) => JSON.stringify(u.toJSON());
const fn = () => undefined;
type Mod = { readThreadV2Fields: typeof nowV2.readThreadV2Fields; bubbleV2Fields: typeof nowV2.bubbleV2Fields };
const message = (raw: Record<string, unknown>, v2: Mod) => ({ id: 'm', body: String(raw.body), created_at: AT, ...v2.bubbleV2Fields(v2.readThreadV2Fields(raw), 'c1', null) });

describe.each([[true, true], [true, false], [false, true], [false, false]])('shareSendV1 %s, mine %s', (shareSendV1, isMe) => {
  beforeEach(() => { mockFlags = { c3StyleB: true, shareSendV1, romanDraftMark: true }; });
  it.each(Object.keys(ROWS))('%s is drawn as on main, in both bubbles, in each state', async (name) => {
    const raw = ROWS[name];
    const now = message(raw, nowV2); const was = message(raw, mainV2 as unknown as Mod);
    for (const state of ['sent', 'failed', 'waiting'] as const) {
      const p = { isMe, state, groupEnd: true, readAt: null, showSent: isMe, animateIn: false, reduceMotion: true, onLongPress: fn, onRetry: fn, draftContext: ctx };
      const a = await render(<NowB message={now} {...p} onCheckIn={fn} />); const x = plain(a); await a.unmount();
      const b = await render(<MainB message={was as never} {...p} />); const y = plain(b); await b.unmount();
      expect(x).toEqual(y);
    }
    const c = await render(<NowOld message={now} isMe={isMe} onLongPress={fn} draftContext={ctx} onCheckIn={fn} />); const x = plain(c); await c.unmount();
    const d = await render(<MainOld message={was as never} isMe={isMe} onLongPress={fn} draftContext={ctx} />); const y = plain(d); await d.unmount();
    expect(x).toEqual(y);
  });
  it('a check-in without an action from the page (the coach) is drawn as on main', async () => {
    const raw = row({ card: CHECK, ai_draft_id: 'd' });
    const p = { isMe, state: 'sent' as const, groupEnd: true, animateIn: false, reduceMotion: true, onLongPress: fn, onRetry: fn, draftContext: ctx };
    const a = await render(<NowB message={message(raw, nowV2)} {...p} />); const x = plain(a); await a.unmount();
    const b = await render(<MainB message={message(raw, mainV2 as unknown as Mod) as never} {...p} />); const y = plain(b); await b.unmount();
    expect(x).toEqual(y);
  });
});

/** Shapes of a check-in the suite does not lay out: pinned and edited, marked by Roman, with a quote, last or not of its group. */
const KINDS: Record<string, Record<string, unknown>> = {
  plain: {}, 'pinned and edited': { pinned_at: AT, edited_at: AT }, 'drafted by Roman': { ai_draft_id: 'd' }, quote: { reply_to: { id: 'q', sender_id: 'c1', kind: 'text', preview: 'I slept badly on Sunday and Monday, and work was long.' } },
  'one link': { body: 'https://www.example.com/a-very-long-address-without-a-single-space-in-it-that-goes-on-and-on' },
};
const SIZES = [320, 360, 375, 390].flatMap((w) => [1, 1.3, 2, 3.12].map((t) => [w, t] as const));
describe.each(Object.keys(KINDS))('a check-in, %s', (kind) => {
  beforeEach(() => { mockFlags = { c3StyleB: true, shareSendV1: true, romanDraftMark: true }; });
  it.each(SIZES)('%i wide, text %d: the button is under all words, 44 or more, inside the page, its label whole', async (width, fontScale) => {
    const raw = row({ body: 'Hey Maya, how did this week go? Take a minute to check in.', card: CHECK, ...KINDS[kind] });
    for (const el of [
      <NowB key="b" message={message(raw, nowV2)} isMe={false} state="sent" groupEnd animateIn={false} reduceMotion onLongPress={fn} onRetry={fn} draftContext={ctx} onCheckIn={fn} />,
      <NowOld key="o" message={message(raw, nowV2)} isMe={false} onLongPress={fn} draftContext={ctx} onCheckIn={fn} />,
    ]) {
      const u = await render(<View style={{ paddingHorizontal: 16 }}>{el}</View>);
      const laid = onPhone([u.toJSON() as unknown as Part], { width, height: 200_000, fontScale });
      const button = laid.find((p) => p.part.props.accessibilityLabel === 'Check in')!;
      const label = laid.find((p) => p.part.type === 'Text' && (p.part.children ?? []).join('') === 'Check in')!;
      expect(button.height).toBeGreaterThanOrEqual(44);
      expect(button.width).toBeGreaterThanOrEqual(44);
      expect(button.x + button.width).toBeLessThanOrEqual(width - 16);
      expect([label.x >= button.x, label.x + label.width <= button.x + button.width, label.y >= button.y, label.y + label.height <= button.y + button.height]).toEqual([true, true, true, true]);
      // one line of the label at that size: what it needs is what it has
      const free = await render(<View style={{ flexDirection: 'row', alignSelf: 'flex-start' }}>{null}</View>); await free.unmount();
      for (const t of laid.filter((p) => p.part.type === 'Text' && p !== label && !/^\d/.test((p.part.children ?? []).join('')))) {
        if (t.y < button.y) expect(t.y + t.height).toBeLessThanOrEqual(button.y + 0.5);
      }
      const others = laid.filter((p) => p !== button && p.part.props.accessibilityRole === 'button');
      for (const o of others) {
        const meets = o.x < button.x + button.width && button.x < o.x + o.width && o.y < button.y + button.height - 0.5 && button.y < o.y + o.height - 0.5;
        expect([o.part.props.accessibilityLabel, meets]).toEqual([o.part.props.accessibilityLabel, false]);
      }
      const says = reached(u.container as unknown as Drawn).map((s) => s.says);
      expect(says.filter((s) => s === 'Check in')).toHaveLength(1);
      await u.unmount();
    }
  });
});
