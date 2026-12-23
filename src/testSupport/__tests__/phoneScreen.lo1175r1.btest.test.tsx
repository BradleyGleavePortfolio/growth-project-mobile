/**
 * LO lens, round 1 of growth-project-mobile#1175: three numbers phoneScreen.ts gives wrong without a word. The sum stands
 * beside each number, in the letters of phoneScreen.test.tsx: at size 20.48 "mm" is 35.88 wide and a space 5.76.
 * A helper that stops with the name of what it does not know passes too.
 */
import { onPhone, type Part } from '../phoneScreen';

jest.setTimeout(120000);
const PHONE = { width: 390, height: 844, fontScale: 1 };
const v = (style: object, ...children: Part[]): Part => ({ type: 'View', props: { style }, children });
const t = (style: object, words: string): Part => ({ type: 'Text', props: { style: { fontSize: 20.48, lineHeight: 20, ...style } }, children: [words] });
/** [x, y, width, height] of every part, or nothing when the helper stops with that name. */
const lay = (tree: Part, name: RegExp) => {
  try {
    return onPhone([tree], PHONE).slice(1).map((p) => [p.x, p.y, p.width, p.height]);
  } catch (e) {
    if (name.test(String((e as Error).message))) return null;
    throw e;
  }
};
const WORDS = 'mm mm mm mm mm mm';

describe('B1: a text that takes a second line because its room ends is as wide as that room (RCTTextLayoutManager.mm, textDidWrap; TextLayoutManager.kt, createLayout)', () => {
  it('the box beside a text that may not shrink is pushed out of the row, not drawn inside it', () => {
    // Four words are 160.80, five 202.44: two lines on 200. The phone gives the text all 200, so the box begins at 200.
    expect(lay(v({ width: 200, flexDirection: 'row' }, t({}, WORDS), v({ width: 30, height: 10 })), /wrap/)?.slice(1)).toEqual([[0, 0, 200, 40], [200, 0, 30, 10]]);
  });

  it('a name beside a long text at the right, as in the rows of the coach client list and of Assign a plan', () => {
    // The text at the right wraps and takes its most width, 110; the name has 240 - 10 - 110 = 120. It is
    // 3 x 35.88 + 17.94 + 3 x 5.76 = 142.86 wide: two lines, not one.
    const row = lay(v({ width: 240, flexDirection: 'row', gap: 10 }, t({ flex: 1 }, 'mm mm mm m'), t({ maxWidth: 110, textAlign: 'right' }, WORDS)), /wrap/);
    expect(row?.slice(1).map(([x, , width]) => [x, width])).toEqual([[0, 120], [130, 110]]);
    expect(lay(v({ width: 120 }, t({}, 'mm mm mm m')), /wrap/)?.[1][3]).toBe(40);
  });
});

describe('B2: alignItems baseline puts the letters on one line (ParagraphShadowNode.cpp, baseline), not the lower edges of the boxes', () => {
  // Without a lineHeight a line of Inter is 0.96875 of its size over the letters' line and 0.2412 under it.
  const big = t({ fontSize: 64, lineHeight: undefined }, 'mm');
  it('a small word beside a large figure', () => {
    // 64 x 0.96875 = 62 and 32 x 0.96875 = 31: the small one begins at 31.
    const row = lay(v({ flexDirection: 'row', alignItems: 'baseline' }, big, t({ fontSize: 32, lineHeight: undefined }, 'mm')), /baseline/);
    expect(Math.abs((row?.[2][1] ?? 31) - 31)).toBeLessThan(1);
  });

  it('a small text of two lines beside it: the row is as high as both need, and what is under it stands lower', () => {
    // "mm" is 56.06 at size 32, so "mm mm" takes two lines of 38.75 on 223 - 113 - 10 = 100. 31 + 77.5 = 108.5, not 77.5.
    const row = lay(v({ width: 223 }, v({ flexDirection: 'row', alignItems: 'baseline', gap: 10 }, big, t({ fontSize: 32, lineHeight: undefined, flexShrink: 1 }, 'mm mm')), v({ height: 5 })), /baseline/);
    expect(Math.abs((row?.[4][1] ?? 108.5) - 108.5)).toBeLessThan(1.5);
  });
});

describe('B3: every space is drawn', () => {
  it('three spaces between two words, as in the macros line of a day plan (DayPlanBuilderScreen)', () => {
    // 35.88 + 3 x 5.76 + 35.88 = 89.04, up to a whole point; on 80 it is two lines.
    expect(lay(v({ width: 300, flexDirection: 'row' }, t({}, 'mm   mm')), /space/)?.[1][2] ?? 90).toBeGreaterThanOrEqual(89);
    expect(lay(v({ width: 80 }, t({}, 'mm   mm')), /space/)?.[1][3] ?? 40).toBe(40);
  });
});
