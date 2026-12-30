/**
 * COMMUNITY-MENTIONS-M (#ALM-E88, D89 op 2): the pure half of a mention in a space chat, from the box to the row.
 *
 * A tag is picked, never typed: "@" at a word start opens the list of people who can read the space, and a pick puts
 * "@Name " in the box as one tag tied to that person's id. The same words typed by hand name no one.
 *
 * Places are UTF-16 code units (String length and indexOf, never Array.from) on the body as sent, after
 * String.prototype.trim, which is how the server (growth-project-backend#1288) reads them; an emoji before a tag counts
 * two. A send carries at most MENTIONS_MAX places; a read is drawn only where a place fits the words, so a place the
 * phone cannot fit is plain words and never a throw.
 *
 * NAMES-OPT-IN: a message's own words hold the first name; a tag is drawn with the name the server gives this reader for
 * that person now (`name`), so it follows the person's choice, and a coach always reads who is meant.
 *
 * CONTRACT: the send's `mentions: [{ user_id, start, length }]` (only when there is one); the read's
 * `mentions: [{ id, name, places: [{ start, length }] }]`, absent or malformed read as none.
 */

/** At most this many places go with one message. */
export const MENTIONS_MAX = 20;

/** A tag in the box: who was picked, the name its words show (tagName), and where its "@" is in the box's words. */
export interface MentionTag { user_id: string; name: string; start: number }
/** One place a send carries: who, and where on the trimmed body. */
export interface SentMention { user_id: string; start: number; length: number }
export interface MentionPlace { start: number; length: number }
/** One person a read names: the server's name for them and every place. */
export interface ReadMention { id: string; name: string; places: MentionPlace[] }
/** The "@" the cursor is in and the letters typed after it. */
export interface MentionQuery { start: number; query: string }
/** A piece of a row's words: plain, or a tag naming someone (`mine`: the reader). */
export interface MentionPiece { text: string; mention?: { id: string; name: string; mine: boolean } }

/** The words a tag shows: "@" and its name (tagName: the name the space's members see). */
export const tagLabel = (name: string): string => `@${name}`;
/** The server's MEMBER_NAME_FALLBACK (growth-project-backend member-display-name.ts:13): the name when none is stored. */
export const MEMBER_NAME_FALLBACK = 'Member';
/**
 * FIX-1076-1 (OR-1210-10): the name a tag gets when it is picked: in a 'clients' space the name as the server lists it
 * (a client's first name, or the full name of a person who agreed to show it; the coach's list has full names), else the
 * first whitespace-separated word, MEMBER_NAME_FALLBACK when none. No or an unknown visibility reads as the first-name rule.
 */
export function tagName(name: string, visibility?: unknown): string {
  const full = name.trim();
  return (visibility === 'clients' ? full : full.split(/\s+/)[0]) || MEMBER_NAME_FALLBACK;
}
const tagEnd = (t: MentionTag): number => t.start + tagLabel(t.name).length;
const byStart = <T extends { start: number }>(a: T, b: T): number => a.start - b.start;
const LETTER = /^[\p{L}\p{M}]$/u;
const SPACE = /^\s$/;

/** Where one edit happened: the first unit that differs, and where the change ends in the old and the new words. */
function changed(prev: string, next: string): { from: number; oldEnd: number; newEnd: number } {
  const most = Math.min(prev.length, next.length);
  let from = 0;
  while (from < most && prev.charCodeAt(from) === next.charCodeAt(from)) from += 1;
  let same = 0;
  while (same < most - from && prev.charCodeAt(prev.length - 1 - same) === next.charCodeAt(next.length - 1 - same)) same += 1;
  return { from, oldEnd: prev.length - same, newEnd: next.length - same };
}

/** Where the cursor stands after `prev` became `next` (the end of what changed); the phone's own selection wins after. */
export function cursorAfter(prev: string, next: string): number {
  return changed(prev, next).newEnd;
}

/**
 * The box's tags after its words went from `prev` to `next`: a tag after the edit stays, one before it moves with it.
 * A backspace at a tag's end takes the whole tag (`removed`, so it can be said); any other edit inside one leaves the
 * words as typed and the tag plain.
 */
export function editTags(prev: string, next: string, tags: readonly MentionTag[]): { text: string; tags: MentionTag[]; removed?: MentionTag } {
  const { from, oldEnd, newEnd } = changed(prev, next);
  const delta = next.length - prev.length;
  let text = next;
  let cut = 0;
  let removed: MentionTag | undefined;
  const kept: MentionTag[] = [];
  for (const t of [...tags].sort(byStart)) {
    if (!prev.startsWith(tagLabel(t.name), t.start)) continue;
    const end = tagEnd(t);
    if (oldEnd <= t.start) kept.push({ ...t, start: t.start + delta - cut });
    else if (from >= end) kept.push(t);
    else if (newEnd === from && oldEnd === end && from > t.start && !removed) {
      text = next.slice(0, t.start) + next.slice(from);
      cut = from - t.start;
      removed = t;
    } else if (t.start + delta >= 0 && next.slice(t.start + delta) === prev.slice(t.start)) {
      // OR-1218-7 F1: an "@" typed, pasted, cut or deleted right before a tag reads as an edit inside it (the tag's own
      // "@" matches), yet the tag and every unit after it are unchanged, only moved: the tag moves with them.
      kept.push({ ...t, start: t.start + delta - cut });
    }
  }
  return { text, tags: kept, ...(removed ? { removed } : {}) };
}

/** The cursor never rests inside a tag: it goes to the tag's end. */
export function snapCursor(sel: { start: number; end: number }, tags: readonly MentionTag[]): { start: number; end: number } {
  const snap = (i: number) => tags.find((t) => i > t.start && i < tagEnd(t));
  const s = snap(sel.start);
  const e = snap(sel.end);
  if (!s && !e) return sel;
  const start = s ? tagEnd(s) : sel.start;
  return { start, end: Math.max(start, e ? tagEnd(e) : sel.end) };
}

/** The "@" the cursor is in: at a word start, before the cursor, with only letters after it, and not inside a tag. */
export function mentionQuery(text: string, cursor: number, tags: readonly MentionTag[]): MentionQuery | null {
  const to = Math.max(0, Math.min(cursor, text.length));
  let i = to;
  while (i > 0 && LETTER.test(text[i - 1])) i -= 1;
  const at = i - 1;
  if (at < 0 || text[at] !== '@' || (at > 0 && !SPACE.test(text[at - 1]))) return null;
  if (tags.some((t) => at >= t.start && at < tagEnd(t))) return null;
  return { start: at, query: text.slice(i, to) };
}

/** A pick: the typed "@" and letters become the person's tag and a space, and the cursor goes after them. */
export function pickTag(
  text: string, tags: readonly MentionTag[], q: MentionQuery, cursor: number, person: { user_id: string; display_name: string },
): { text: string; cursor: number; tags: MentionTag[] } {
  const label = tagLabel(person.display_name);
  const to = Math.max(q.start, Math.min(cursor, text.length));
  const delta = label.length + 1 - (to - q.start);
  const moved = tags.map((t) => (t.start >= to ? { ...t, start: t.start + delta } : t));
  return {
    text: `${text.slice(0, q.start)}${label} ${text.slice(to)}`,
    cursor: q.start + label.length + 1,
    tags: [...moved, { user_id: person.user_id, name: person.display_name, start: q.start }].sort(byStart),
  };
}

/** The tags whose words are still in the box where they were put. */
export function tagsIn(text: string, tags: readonly MentionTag[]): MentionTag[] {
  return tags.filter((t) => text.startsWith(tagLabel(t.name), t.start));
}

/** What a send carries: each tag still whole in the words, placed on the trimmed body, in order, at most MENTIONS_MAX. */
export function placesFor(field: string, tags: readonly MentionTag[]): SentMention[] {
  const body = field.trim();
  const lead = field.length - field.trimStart().length;
  const out: SentMention[] = [];
  let free = 0;
  for (const t of [...tags].sort(byStart)) {
    if (out.length === MENTIONS_MAX) break;
    const label = tagLabel(t.name);
    const start = t.start - lead;
    if (!field.startsWith(label, t.start) || start < free || start + label.length > body.length) continue;
    out.push({ user_id: t.user_id, start, length: label.length });
    free = start + label.length;
  }
  return out;
}

const whole = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n);

/** A kept send's places read back from the device: a malformed value is none (undefined); the row keeps its words. */
export function cleanSent(value: unknown): SentMention[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const ok = value.every((m) => !!m && typeof m === 'object' && typeof (m as SentMention).user_id === 'string'
    && whole((m as SentMention).start) && (m as SentMention).start >= 0 && whole((m as SentMention).length) && (m as SentMention).length > 0);
  return ok ? (value as SentMention[]).slice(0, MENTIONS_MAX).map(({ user_id, start, length }) => ({ user_id, start, length })) : undefined;
}

/** A read's list as this build can use it: each well-formed person, the rest left out (never a failed page). */
export function cleanRead(value: unknown): ReadMention[] {
  if (!Array.isArray(value)) return [];
  const out: ReadMention[] = [];
  for (const m of value) {
    const v = m as Partial<ReadMention> | null;
    if (!v || typeof v !== 'object' || typeof v.id !== 'string' || typeof v.name !== 'string' || !Array.isArray(v.places)) continue;
    if (!v.places.every((p) => !!p && typeof p === 'object' && typeof p.start === 'number' && typeof p.length === 'number')) continue;
    out.push({ id: v.id, name: v.name, places: v.places.map(({ start, length }) => ({ start, length })) });
  }
  return out;
}

/** A row still on the phone draws the tags it was sent with, named as typed. */
export function sentAsRead(sent: readonly SentMention[] | null | undefined, body: string): ReadMention[] {
  const out: ReadMention[] = [];
  for (const s of sent ?? []) {
    if (s.start < 0 || s.start + s.length > body.length) continue;
    const words = body.slice(s.start, s.start + s.length);
    const name = words.startsWith('@') ? words.slice(1) : words;
    const had = out.find((m) => m.id === s.user_id);
    if (had) had.places.push({ start: s.start, length: s.length });
    else out.push({ id: s.user_id, name, places: [{ start: s.start, length: s.length }] });
  }
  return out;
}

/** True when `i` falls between the two halves of one emoji or other astral character. */
const splits = (body: string, i: number): boolean => {
  const lo = body.charCodeAt(i);
  const hi = body.charCodeAt(i - 1);
  return i > 0 && i < body.length && lo >= 0xdc00 && lo <= 0xdfff && hi >= 0xd800 && hi <= 0xdbff;
};

/**
 * A row's words in pieces, each tag a piece of its own, or null when no place fits (the row draws as today). A place
 * that is not whole units, runs off the words, splits a character or overlaps an earlier one is drawn plain.
 */
export function mentionPieces(body: string, list: unknown, viewerId: string | null | undefined): MentionPiece[] | null {
  const places = cleanRead(list)
    .flatMap((m) => m.places.map((p) => ({ ...p, id: m.id, name: m.name })))
    .sort(byStart);
  const out: MentionPiece[] = [];
  let at = 0;
  let count = 0;
  for (const p of places) {
    if (count === MENTIONS_MAX) break;
    const end = p.start + p.length;
    if (!whole(p.start) || !whole(p.length) || p.start < at || p.length <= 0 || end > body.length) continue;
    if (splits(body, p.start) || splits(body, end)) continue;
    if (p.start > at) out.push({ text: body.slice(at, p.start) });
    out.push({ text: tagLabel(p.name), mention: { id: p.id, name: p.name, mine: !!viewerId && p.id === viewerId } });
    at = end;
    count += 1;
  }
  if (!count) return null;
  if (at < body.length) out.push({ text: body.slice(at) });
  return out;
}

/**
 * What a row with tags says (SpaceChatRow's one label): each person named once, in the order named ("mentions you" for
 * the reader), then the words with each tag read as its name without "@"; a tag that opens the words is said only once.
 */
export function spokenMentions(pieces: readonly MentionPiece[]): { named: string; words: string } {
  const seen = new Set<string>();
  const named: string[] = [];
  for (const p of pieces) {
    if (!p.mention || seen.has(p.mention.id)) continue;
    seen.add(p.mention.id);
    named.push(p.mention.mine ? 'mentions you' : `mentions ${p.mention.name}`);
  }
  const words = pieces.map((p, i) => (p.mention ? (i === 0 ? '' : p.text.replace(/^@/, '')) : p.text)).join('').trim();
  return { named: named.join(', '), words };
}
