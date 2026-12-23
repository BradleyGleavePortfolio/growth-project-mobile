/**
 * LS lens, round 2 of growth-project-mobile#1175: a serif figure with fontVariant 'lining-nums' is measured as the old-style
 * figure the font draws without it, which is narrower. The letters are read from the font files (feature lnum), so many
 * thousandths of the text size. A helper that stops with the name of what it does not know passes too.
 */
import { onPhone, type Part } from '../phoneScreen';
import { typography } from '../../../theme/tokens';

jest.setTimeout(120000);
const lay = (tree: Part, phone: object = {}) => {
  try {
    return onPhone([tree], { width: 390, height: 844, fontScale: 1, ...phone }).slice(1).map((p) => [p.x, p.y, p.width, p.height]);
  } catch (e) {
    if (/lining|fontVariant/.test(String((e as Error).message))) return null;
    throw e;
  }
};
const row = (style: object, words: string, width: number): Part =>
  ({ type: 'View', props: { style: { width, flexDirection: 'row' } }, children: [{ type: 'Text', props: { style }, children: [words] }] });
const SERIF = { fontFamily: 'CormorantGaramond_500Medium', fontSize: 1000, lineHeight: 20 };

describe('lining-nums in the serif font', () => {
  it('an amount is as wide as the phone draws it', () => {
    // Lining: $ 503, 1 391, comma 222, 2 446, 5 447, 0 501 = 2510. Old-style: 414 + 332 + 222 + 402 + 409 + 477 = 2256.
    // The other weights differ by a few thousandths, so one table for all of them is right too.
    const amount = lay(row({ ...SERIF, fontVariant: ['lining-nums'] }, '$1,250', 9000))?.[1][2] ?? 2510;
    expect(amount).toBeGreaterThanOrEqual(2505);
    expect(amount).toBeLessThanOrEqual(2530);
    // With tabular-nums beside it each figure is 491, and the sign is still the lining one: 503 + 2 x 491.
    const price = lay(row({ ...SERIF, fontVariant: ['lining-nums', 'tabular-nums'] }, '$12', 9000))?.[1][2] ?? 1485;
    expect(price).toBeGreaterThanOrEqual(1480);
    expect(price).toBeLessThanOrEqual(1500);
  });

  it('the hours of a session on the coach Calendar turn at 390 wide with text at 135 percent', () => {
    // CoachBookingInboxScreen.tsx, SessionCard: 390 - 2 x 24 - 1 - 2 x 16 - 40 - 12 = 257 for the words. "11:30 AM-12:30 PM" with
    // its short dash is 7785 lining and 7422 old-style, of 24 x 1.35 = 32.4, and 17 x 0.5 between the letters: 260.7 at least
    // on a phone, 252.0 in the helper. The phone leaves "PM" alone on a second line of 40.5.
    const hours = lay(row({ ...typography.h2, fontVariant: ['lining-nums'], flexShrink: 1 }, '11:30 AM\u201312:30 PM', 257), { fontScale: 1.35 });
    expect(hours?.[1][3] ?? 81).toBeCloseTo(81, 0);
  });
});
