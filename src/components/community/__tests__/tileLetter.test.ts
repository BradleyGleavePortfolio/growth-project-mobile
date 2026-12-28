/** COACH-COMMUNITY-NAME-M: the one sign of a community's name that its tile draws. Never half a flag or half a picture. */
import { tileLetter } from '../tileLetter';

it.each([
  ['a plain name', "Sam's Strength Club", 'S'],
  ['a small letter', 'north side', 'N'],
  ['a letter with its accent in two parts', 'e\u0301lan', 'E\u0301'],
  ['a digit first', '7 Days', '7'],
  ['a quote first', '"Strong" Club', 'S'],
  ['another script', '\uac15\ud55c \ud074\ub7fd', '\uac15'],
  ['a vowel sign that belongs to its letter', '\u0915\u093f\u0924\u093e\u092c', '\u0915\u093f'],
  ['a letter that would grow to two', '\u00dfeta', '\u00df'],
  ['a flag, then a name', '\u{1F1FA}\u{1F1F8} Sam\'s Club', 'S'],
  ['a picture, then a name', '\u{1F4AA} lift club', 'L'],
])('%s: the first letter or digit', (_what, name, sign) => {
  expect(tileLetter(name)).toBe(sign);
});

it.each([
  ['a flag of two letters', '\u{1F1FA}\u{1F1F8}\u{1F1E9}\u{1F1EA}', '\u{1F1FA}\u{1F1F8}'],
  ['a flag spelled in tags', '\u{1F3F4}\u{E0067}\u{E0062}\u{E0073}\u{E0063}\u{E0074}\u{E007F}!', '\u{1F3F4}\u{E0067}\u{E0062}\u{E0073}\u{E0063}\u{E0074}\u{E007F}'],
  ['a joined flag', '\u{1F3F3}\uFE0F\u200D\u{1F308}\u{1F4AA}', '\u{1F3F3}\uFE0F\u200D\u{1F308}'],
  ['a joined picture', '\u{1F469}\u200D\u{1F469}\u200D\u{1F467}\u{1F4AA}', '\u{1F469}\u200D\u{1F469}\u200D\u{1F467}'],
  ['a skin tone', '\u{1F4AA}\u{1F3FD}\u{1F4AA}', '\u{1F4AA}\u{1F3FD}'],
  ['a skin tone in a joined picture', '\u{1F3CB}\u{1F3FD}\u200D\u2640\uFE0F\u{1F4AA}', '\u{1F3CB}\u{1F3FD}\u200D\u2640\uFE0F'],
  ['one picture', '\u{1F4AA}\u{1F4AA}', '\u{1F4AA}'],
  ['signs alone', '++', '+'],
])('no letter in it, %s: the whole first sign', (_what, name, sign) => {
  expect(tileLetter(name)).toBe(sign);
});

it('nothing for no name', () => {
  expect(['', '   '].map(tileLetter)).toEqual(['', '']);
});
