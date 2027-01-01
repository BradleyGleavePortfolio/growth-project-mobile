/**
 * The one sign a community's tile draws for its name (COACH-COMMUNITY-NAME-M): the first letter or digit, with its accents,
 * as a capital. A name of signs alone gives its first one whole: both halves of a flag, a joined picture, a skin tone.
 * Cutting at charAt(0) or Array.from(name)[0] would leave half of those.
 */
const LETTER = /[\p{L}\p{N}]\p{M}*/u;
const SIGN = /^(?:[\u{1F1E6}-\u{1F1FF}]{2}|.(?:\p{M}|[\u{1F3FB}-\u{1F3FF}\u{E0020}-\u{E007F}]|\u200D.)*)/u;

export function tileLetter(name: string): string {
  const own = name.trim();
  const letter = LETTER.exec(own)?.[0];
  if (letter === undefined) return SIGN.exec(own)?.[0] ?? '';
  const capital = letter.toUpperCase();
  return capital.length > letter.length ? letter : capital; // one sign never grows to two
}
