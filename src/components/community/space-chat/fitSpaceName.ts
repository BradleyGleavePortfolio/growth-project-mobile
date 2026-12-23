/**
 * COMMUNITY-C-M: the space's name in a member's bar, which holds Back, the space list, the bell and Space info. On a
 * 360 pt phone that leaves 144 pt beside the hash, and "Announcements" at 19 pt is 151, so the word would break in two.
 * The name takes the largest size (19 pt before the phone's text size, 15 pt drawn at least) at which its words stay
 * whole on two lines; where that would be under 16 pt drawn, the hash gives up its place first.
 */
const FULL = 19;
const LEAST = 15;
const HASH = 20;
/** The bar's 6 pt sides, its four 44 pt buttons, its two 2 pt gaps and the name's 4 pt start. */
const SIDES = 12 + 4 * 44 + 4 + 4;

/** At least the width of `text` in Inter SemiBold, in em (its letters by class, each at the widest of its class). */
const em = (text: string): number => Array.from(text).reduce((sum, c) => sum
  + (/[ijlI ]/.test(c) ? 0.28 : /[frt1.,:;'!|()/-]/.test(c) ? 0.47 : /[mw]/.test(c) ? 0.91 : /[MWQ@%&]/.test(c) ? 1.03
    : /[a-z]/.test(c) ? 0.63 : c < '\u2E80' ? 0.78 : 1.1), 0);

/** The lines `name` takes in a line of `room` em, or Infinity when one word is wider than that. */
function linesIn(name: string, room: number): number {
  let lines = 1;
  let line = '';
  for (const word of name.trim().split(/\s+/)) {
    if (em(word) > room) return Infinity;
    const longer = line ? `${line} ${word}` : word;
    if (em(longer) > room) { lines += 1; line = word; } else line = longer;
  }
  return lines;
}

export function fitSpaceName(name: string, width: number, fontScale: number): { size: number; hash: boolean } {
  const largest = (room: number): number => {
    for (let drawn = FULL * fontScale; drawn > LEAST; drawn -= 0.5) if (linesIn(name, room / drawn) <= 2) return drawn;
    return LEAST;
  };
  const room = width - SIDES;
  const withHash = largest(room - HASH);
  const hash = withHash >= 16;
  return { size: (hash ? withHash : largest(room)) / fontScale, hash };
}
