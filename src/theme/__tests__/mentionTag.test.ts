/**
 * COMMUNITY-MENTIONS-M (#ALM-E88), T16: a mention tag's words stay readable. The tag fill is one value in one file
 * (theme/mentionTag.ts), so TAG-COLOR-MOCK's pick changes one line; its words (forest) clear 4.5:1 on it, and the
 * viewer's own tag (ink on leaf, the "you" look) clears 4.5:1 too.
 */
import { colors, forestPop as fp } from '../tokens';

function lum(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const ratio = (a: string, b: string) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe('COMMUNITY-MENTIONS-M T16: the tag colours', () => {
  it('T16: the tag fill is one exported value, a #RRGGBB colour', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const tag = require('../mentionTag') as Record<string, unknown>;
    expect(tag).toEqual({ MENTION_TAG_FILL: colors.forest, MENTION_TAG: { fill: colors.forest, edge: colors.forest, edgeWidth: 1, text: fp.onDeep, weight: '600', radius: 999, padX: 7, padY: 0 }, MENTION_TAG_YOU: { fill: fp.leaf, edge: fp.moss, text: fp.ink } });
    expect(tag.MENTION_TAG_FILL).toMatch(/^#[0-9A-F]{6}$/i);
  });

  it('T16: forest words on the tag fill, and ink on leaf (the "you" tag), clear 4.5:1', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { MENTION_TAG_FILL } = require('../mentionTag') as { MENTION_TAG_FILL: string };
    expect([ratio(fp.onDeep, MENTION_TAG_FILL) >= 4.5, ratio(MENTION_TAG_FILL, colors.bone) >= 3]).toEqual([true, true]);
    expect(ratio(fp.ink, fp.leaf)).toBeGreaterThanOrEqual(4.5);
  });
});
