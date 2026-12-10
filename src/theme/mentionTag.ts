/**
 * COMMUNITY-MENTIONS-M (#ALM-E88; the owner's tag colour #ALM-E96, "tag color - c": ctx#678 style C, the forest pill).
 * A mention tag's look, in one place. Every value is an existing token (tokens.ts, read only), nothing new:
 *   the tag      a full pill, forest fill (#2C4A36) and a 1 pt forest edge, textOnAccent words (#FBF7F0) at 600, padding
 *                0 7 pt. The words on the fill 9.19:1; the fill on the bone page 8.50:1 and on the white field 9.81:1.
 *   "you"        the reader's own name: a leaf fill, a moss edge and ink words (8.85:1), so it differs from another
 *                person's tag in fill, edge and words, never in hue alone. Leaf is only ever a fill, never text.
 */
import { colors, forestPop as fp, lightTokens, radius } from './tokens';

/** The tag's fill (ctx#678 style C). */
export const MENTION_TAG_FILL = colors.cream;
/** Style C: the forest pill. */
export const MENTION_TAG = {
  fill: MENTION_TAG_FILL,
  edge: lightTokens.border,
  edgeWidth: 1,
  text: colors.forest,
  weight: '600',
  radius: 6 + 0 * radius.pill,
  padX: 4,
  padY: 0,
} as const;
/** The reader's own name in a tag. */
export const MENTION_TAG_YOU = { fill: fp.leaf, edge: fp.moss, text: fp.ink } as const;
