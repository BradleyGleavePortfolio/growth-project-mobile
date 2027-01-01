/**
 * PACKAGE-DAYS-M: the client's first name in a message or a check-in of a package. A coach reads {first name}, the server
 * keeps {first_name}, the client reads the name. The rules are those of the server, src/packages/message-words.ts, one for
 * one: what is refused there is refused here first, and the preview reads as the sent message will. A broadcast and a check-in
 * asked of several have the same mark and the same rules, with room of their own (`max`).
 */

/** What a coach sees for the name, and what is saved for it; both have the same length. */
export const NAME = '{first name}';
const KEPT = '{first_name}';
export const MESSAGE_MAX = 2000;

/** {any word}, {{any word}} or [any word]. The look behind keeps a long row of brackets quick to read. */
const BRACKETS = /(?<!\{)\{+([^{}]*)\}+|\[([^[\]{}]*)\]/g;
/** The ways a coach writes it, in any letter case, with a space, a line, a dash or nothing between the words. */
const FIRST_NAME = new Set(['firstname', 'name', 'clientname', 'clientfirstname']);

/** The word in a pair of brackets, without what stands between its parts. */
const bareOf = (word = '') => word.replace(/[\s_-]/g, '').toLowerCase();

function keepOneWay(text: string, other: (typed: string, word: string) => string): string {
  return text.replace(BRACKETS, (typed: string, curly?: string, square?: string) => {
    const word = bareOf(curly ?? square);
    if (FIRST_NAME.has(word)) return KEPT;
    return curly === undefined || !word ? typed : other(typed, `{${curly}}`);
  });
}

/** What is saved for the words a coach typed, or why they cannot be: `wrong` is the sentence for the coach. */
export function wordsToKeep(typed: string, max = MESSAGE_MAX): { kept: string; wrong: string | null } {
  let wrong: string | null = null;
  const kept = keepOneWay(typed.trim(), (as, word) => {
    wrong ??= `${word} cannot be filled in. Write ${NAME} for the client's name, or take the brackets out.`;
    return as;
  });
  const over = kept.length - max;
  if (!wrong && over > 0) wrong = `Too long by ${over} ${over === 1 ? 'character' : 'characters'}. Shorten the message.`;
  return { kept, wrong };
}

/** CHECKIN-ASKS-M: in a question nothing is filled in. The first word in brackets that looks as if it were, the first name too. */
export function wordInBrackets(text: string): string | null {
  for (const [typed, curly, square] of text.matchAll(BRACKETS)) {
    const word = bareOf(curly ?? square);
    if (FIRST_NAME.has(word) || (curly !== undefined && word)) return curly === undefined ? typed : `{${curly}}`;
  }
  return null;
}

/** Saved words as the box and the list show them. */
export const wordsToShow = (kept: string) => keepOneWay(kept, (as) => as).split(KEPT).join(NAME);

/**
 * What a client with this first name reads (null: one without a name), in pieces: every second one is the name. Null when
 * the words hold no name. A word that nobody can fill in stands as typed.
 */
export function wordsToRead(typed: string, name: string | null): string[] | null {
  const kept = keepOneWay(typed.trim(), (as) => as);
  if (!kept.includes(KEPT)) return null;
  const first = name && Array.from(name).slice(0, 60).join('');
  return first ? kept.split(KEPT).flatMap((words, i) => (i ? [first, words] : [words])) : [withoutName(kept)];
}

/** No name: "there" after a greeting. Elsewhere the name goes with its comma, and a sentence that began with it keeps its capital. */
function withoutName(text: string): string {
  const bare = text
    .replace(/\{first_name\}['\u2019]s\b/gi, KEPT)
    .replace(/\b(hi|hey|hello|good morning)( +)\{first_name\}/gi, '$1$2there')
    .replace(/, *\{first_name\}/g, '')
    .replace(
      /((?:^|[.!?\n])[^\p{L}\p{N}{.!?\n]*)\{first_name\}[\s,.!?:;\u2013\u2014-]*([^\p{L}\p{N}{]*)(\p{L}?)/gu,
      (_all, before: string, between: string, next: string) => before + between + next.toUpperCase(),
    )
    .replace(/([^\p{L}\p{N}\s] *)\{first_name\},? */gu, '$1')
    .replace(/(?<! ) *\{first_name\}/g, '');
  return /\p{L}/u.test(bare) ? bare : text.split(KEPT).join('there');
}

/** {first name} put in at the cursor, which goes behind it; null when the box would grow too long. */
export function putName(text: string, start: number, end: number): { text: string; at: number } | null {
  let [from, to] = [start, end].map((at) => Math.min(at, text.length));
  // No word in brackets is broken: a cursor inside one goes behind it, and a part of one that is marked goes with the whole.
  text.replace(BRACKETS, (word: string, _curly: unknown, _square: unknown, at: number) => {
    const behind = at + word.length;
    if (at < to && to < behind) to = behind;
    if (at < from && from < behind) from = start === end ? behind : at;
    return word;
  });
  const before = text.slice(0, from);
  const put = `${before}${/[^\s([{"'\u201c\u2018]$/.test(before) ? ' ' : ''}${NAME}`;
  const next = put + text.slice(to);
  return next.length > MESSAGE_MAX ? null : { text: next, at: put.length };
}

const size = (words: string) => Array.from(words).length;
const FIRST = 40;

/** The name of a text in the list, the two sheets that send and the question on removing: its first words, 40 characters at most. */
export function firstWords(kept: string): string {
  const all: string[] = wordsToShow(kept).match(/(?:\{first name\}|\S)+/g) ?? [];
  if (size(all.join(' ')) <= FIRST) return all.join(' ');
  let words = Array.from(all[0]).slice(0, FIRST - 3).join('');
  for (const word of all.slice(1)) {
    if (size(`${words} ${word}`) > FIRST - 3) break;
    words += ` ${word}`;
  }
  return `${words.replace(/[\s.,]+$/, '')}...`;
}

/** The same for a screen reader: without the brackets. */
export const spoken = (words: string) => words.replace(/[{}[\]]/g, '');
