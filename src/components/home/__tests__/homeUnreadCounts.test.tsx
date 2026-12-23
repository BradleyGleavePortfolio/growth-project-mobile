/**
 * The unread counts on the client's Home are whole on a phone (1 to 99, and 99+), up to the largest text they grow to.
 *
 * NotificationBadge is out of the flow and has no width of its own. On a phone the layout engine (Yoga, react-native
 * ReactCommon/yoga/yoga/algorithm/AbsoluteLayout.cpp, "constrain the absolute child to that size as well") gives such a
 * child no more room than its parent is wide when the parent is a column, but never less than its own minWidth. In a row
 * parent it is as wide as its words. A browser does not do this, so a web picture shows the count whole either way.
 * The rings Home hangs each count from a box of 1, 12 or 22 pt, so those boxes are rows.
 */
import React from 'react';
import { readFileSync } from 'fs';
import { StyleSheet } from 'react-native';
import { render } from '@testing-library/react-native';

let mockUnread = 0;
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn() }),
  useFocusEffect: (cb: () => void) => {
    const R = require('react');
    R.useEffect(() => cb(), [cb]);
  },
}));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'u1', coach_id: 'k1' }) }));
jest.mock('../../../hooks/useCoachChatClosed', () => ({ useCoachChatClosed: () => ({ closed: false, known: true }) }));
jest.mock('../../../hooks/useClientUnreadCount', () => ({ useClientUnreadCount: () => mockUnread }));
jest.mock('../../../config/featureFlags', () => ({ featureFlags: { romanChat: true, c3StyleB: true } }));
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: async (u: string) => ({ data: u === '/v1/clients/me/coach' ? { name: 'Sam Carter' } : { total: mockUnread } }) },
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

import HomeHeaderActions from '../HomeHeaderActions';

/** Widths of the digits in the font the badge uses, read from the font file itself. */
const font = readFileSync(require.resolve('@expo-google-fonts/inter/600SemiBold/Inter_600SemiBold.ttf'));
const tables: Record<string, number> = {};
for (let i = 0; i < font.readUInt16BE(4); i++) tables[font.toString('ascii', 12 + i * 16, 16 + i * 16)] = font.readUInt32BE(20 + i * 16);
const glyph = (code: number): number => {
  for (let i = 0; i < font.readUInt16BE(tables.cmap + 2); i++) {
    const sub = tables.cmap + font.readUInt32BE(tables.cmap + 8 + i * 8);
    if (font.readUInt16BE(sub) !== 4) continue;
    const n = font.readUInt16BE(sub + 6) / 2;
    for (let s = 0; s < n; s++) {
      if (code > font.readUInt16BE(sub + 14 + s * 2)) continue;
      const start = font.readUInt16BE(sub + 16 + n * 2 + s * 2);
      const offsetAt = sub + 16 + n * 6 + s * 2;
      const offset = font.readUInt16BE(offsetAt);
      const delta = font.readInt16BE(sub + 16 + n * 4 + s * 2);
      if (code < start) return 0;
      return offset === 0 ? (code + delta) & 0xffff : (font.readUInt16BE(offsetAt + offset + (code - start) * 2) + delta) & 0xffff;
    }
  }
  return 0;
};
const wordWidth = (word: string, size: number, spacing: number): number => [...word].reduce((sum, c) => {
  const last = font.readUInt16BE(tables.hhea + 34) - 1;
  const advance = font.readUInt16BE(tables.hmtx + Math.min(glyph(c.charCodeAt(0)), last) * 4);
  return sum + (advance / font.readUInt16BE(tables.head + 18)) * size + spacing;
}, 0);

type Node = { props: { style?: unknown; maxFontSizeMultiplier?: number }; parent: Node | null };
const flat = (n: Node) => (StyleSheet.flatten(n.props.style as never) ?? {}) as Record<string, number | string | undefined>;

/** The width the phone leaves for the badge's words, by the rule above. */
function room(badge: Node): number {
  const own = flat(badge);
  const parent = flat(badge.parent as Node);
  const pad = 2 * Number(own.paddingHorizontal ?? 0);
  if (own.width !== undefined) return Number(own.width) - pad;
  if (String(parent.flexDirection ?? 'column').startsWith('row') || parent.width === undefined) return Infinity;
  return Math.max(Number(own.minWidth ?? 0), Number(parent.width)) - pad;
}

describe.each([['the shipped Home', 'rings'], ['the older Home', 'classic']] as const)('unread counts on %s', (_name, layout) => {
  it.each([[3, '3'], [20, '20'], [48, '48'], [150, '99+']])('%i unread: both counts have room for their digits', async (count, words) => {
    mockUnread = count;
    const view = await render(<HomeHeaderActions layout={layout} />);
    await view.findByText('Message Sam');
    const badges = (await view.findAllByLabelText(`${words} unread notifications`)) as unknown as Node[];
    expect(badges).toHaveLength(2); // the Message row's and the bell's
    const text = view.getAllByText(words)[0] as unknown as Node;
    const style = flat(text);
    // The largest these digits grow with the phone's text size (the older Home sets no stop: read at normal size).
    const grown = text.props.maxFontSizeMultiplier ?? 1;
    const needed = wordWidth(words, Number(style.fontSize), Number(style.letterSpacing)) * grown;
    for (const badge of badges) expect(room(badge)).toBeGreaterThanOrEqual(needed);
  });
});
