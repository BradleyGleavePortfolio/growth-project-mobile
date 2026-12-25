/**
 * COACH-DAY-M: one day of the coach's calendar by the hour (sheet 42b), as plain functions: what the day holds, where
 * each piece stands and which words have room. A place is minutes after midnight on the phone's own clock; only the size
 * of the text turns it into points. The coach's note on time off is private: it is drawn and said, never logged.
 */
import type { CoachCalendar, CoachingSession } from '../../../api/schedulingApi';
import { calendarDateInZone } from '../../../calendar/calendarTime';
import { clock, dayAt, dayName, dated, holds, ofToday, sameDay, spoken, todayWords, type Placed } from './calendarWeek';
import { DOT } from './requestWords';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 1440;
/** What the page knows of a stretch; `held` lies in the hours and has no word. Any other kind draws nothing. */
const KINDS: Record<string, 'open' | 'break' | 'off' | 'outside' | 'held' | undefined> = {
  open: 'open', break: 'break', time_off: 'off', outside_hours: 'outside', not_bookable: 'held' };

export interface Piece { kind: 'open' | 'break' | 'off' | 'outside' | 'held'; start: Date; end: Date; from: number; to: number; note: string | null }
export interface Block { p: Placed; from: number; to: number }
export interface DayFacts {
  day: Date;
  /** The line under the title, a part a fact. */
  facts: string[];
  /** The sessions and requests in order of start, and what lies around them and is not over. */
  blocks: Block[];
  pieces: Piece[];
  /** The first and the last whole hour of the grid; null: the day has none. */
  hours: [number, number] | null;
  /** Time off that takes the whole day, with the coach's note. */
  off: { note: string | null } | null;
  /** Today or later, and at the coach's own limit. */
  full: boolean;
  over: boolean;
  /** The line of now, while it lies in the hours; and what the page brings to its middle when it opens. */
  now: number | null;
  opens: number | null;
}

const long = (minutes: number) => [Math.floor(minutes / 60) && `${Math.floor(minutes / 60)}\u00A0h`, minutes % 60 && `${minutes % 60}\u00A0min`].filter(Boolean).join('\u00A0');
export const dayTitle = (day: Date) => `${dayName(day)}, ${dated(day)}`;

type Answer = Pick<CoachCalendar, 'timezone'> & { sessions: readonly CoachingSession[] } & Partial<Pick<CoachCalendar, 'from' | 'to' | 'stretches' | 'full_days'>>;

/**
 * Time off that takes the coach's own day at this noon, but for an hour at either end; past the week's answer it goes on.
 * The server joins time off that touches, so it may run on into a day it does not take. A session inside it counts through.
 */
function dayOff({ from: begins = '', to: ends = '', timezone, stretches = [], sessions }: Answer, noon: Date) {
  const busy = sessions.map((s) => [+new Date(s.start_at), +new Date(s.end_at)] as const).sort((a, b) => a[0] - b[0]);
  const runs: { from: number; to: number; note: string | null }[] = [];
  for (const s of stretches.filter((one) => KINDS[one.kind] === 'off')) {
    const [from, to, note] = [+new Date(s.start_at), +new Date(s.end_at), s.note?.trim() || null];
    const last = runs[runs.length - 1];
    if (last && last.note === note && busy.reduce((at, [a, b]) => (a <= at && b > at ? b : at), last.to) >= from) last.to = to;
    else runs.push({ from, to, note });
  }
  const date = (t: number) => calendarDateInZone(new Date(t), timezone);
  return runs.find((r) => r.from <= +noon && r.to > +noon && (r.from <= +new Date(begins) || date(r.from - HOUR) < date(+noon))
    && (r.to >= +new Date(ends) || date(r.to + HOUR) > date(+noon))) ?? null;
}

/** All of one day out of the week's answer. `rows` are its sessions as the page places them; `out` was cancelled or has gone, and is not counted. */
export function dayOf(answer: Answer, rows: Placed[], day: Date, now: Date, out: string | null = null): DayFacts {
  const next = dayAt(day, 1);
  const minute = (t: Date) => (t <= day ? 0 : t >= next ? DAY : t.getHours() * 60 + t.getMinutes());
  const today = sameDay(day, now);
  const over = next <= now;
  const list = today ? ofToday(rows, now) : rows.filter((p) => sameDay(p.start, day));
  // It begins at its clock time and is as high as it is long, also on the day the clocks change; it ends at midnight.
  const blocks = list.map((p) => {
    const from = minute(p.start);
    return { p, from, to: Math.min(DAY, from + Math.max(0, Math.min(+p.end, +next) - Math.max(+p.start, +day)) / MIN) };
  });
  const noon = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 12);
  // A day with anything open, a break or a time that is held is not off, whatever else lies in it.
  const works = (answer.stretches ?? []).some((s) => ['open', 'break', 'held'].includes(KINDS[s.kind] ?? '') && new Date(s.start_at) < next && new Date(s.end_at) > day);
  const off = works ? null : dayOff(answer, noon);
  const at = new Date(Math.floor(+now / MIN) * MIN);
  const all = (answer.stretches ?? []).flatMap((s) => {
    const [kind, start, end] = [KINDS[s.kind], new Date(s.start_at), new Date(s.end_at)];
    if (!kind || !(start < next && end > day) || (kind === 'off' && off && +start < off.to && +end > off.from)) return [];
    const [a, b] = [start > day ? start : day, end < next ? end : next];
    return [{ kind, start: a, end: b, from: minute(a), to: minute(b), note: s.note?.trim() || null, whole: (+end - +start) / MIN }];
  });
  // What is outside the hours never makes the grid longer; long time off only where the day has nothing else.
  const counted = [...blocks, ...all.filter((s) => s.kind !== 'outside' && (s.kind !== 'off' || s.whole < 8 * 60))];
  const things = counted.length ? counted : all.filter((s) => s.kind === 'off');
  const start = Math.min(...things.map((t) => t.from));
  // Of a morning off that lasts until then the last half hour or more is seen: enough for its words.
  const first = Math.floor((all.some((s) => s.kind === 'off' && s.to === start) ? Math.max(0, start - 30) : start) / 60) * 60;
  const hours: DayFacts['hours'] = things.length && (blocks.length || !over) ? [first, Math.max(first + 60, Math.ceil(Math.max(...things.map((t) => t.to)) / 60) * 60)] : null;
  const pieces = all.filter((s) => s.end > at && s.kind !== 'held').map((s) => (s.kind === 'open' && s.start < at ? { ...s, start: at, from: minute(at) } : s));
  const full = !over && (answer.full_days ?? []).some((f) => f.date === calendarDateInZone(noon, answer.timezone));
  const open = pieces.reduce((sum, s) => sum + (s.kind === 'open' ? Math.round((+s.end - +s.start) / MIN) : 0), 0);
  const lead = off ? 'Day off' : full ? 'Full' : null;
  const held = holds(list.filter((p) => p.s.id !== out)) || (lead ? null : 'No sessions');
  const is = minute(now);
  return {
    day, blocks, pieces, hours, off, full, over,
    facts: [lead, ...(held?.split(DOT) ?? []), open ? `${long(open)}\u00A0open` : null].filter((f): f is string => !!f),
    now: today && hours && is >= hours[0] && is <= hours[1] ? is : null,
    opens: !hours ? null : !today ? blocks[0]?.from ?? null : is < hours[0] ? null : Math.min(is, hours[1]),
  };
}

/** Hundredths of the letters' size that Inter needs for each letter from the space to "~", rounded up: words that fit by this fit on the phone. */
const EM = [
  29, 31, 50, 64, 65, 100, 66, 32, 37, 37, 53, 67, 31, 47, 31, 37, 65, 42, 62, 63, 66, 61, 63, 58, 63, 63, 31, 32, 67, 67, 67, 53,
  99, 71, 66, 74, 73, 61, 60, 75, 75, 28, 58, 69, 57, 92, 76, 77, 65, 77, 65, 65, 66, 75, 71, 101, 71, 70, 65, 37, 37, 37, 48, 47,
  34, 57, 62, 58, 62, 59, 38, 62, 61, 26, 26, 56, 26, 89, 61, 61, 62, 62, 39, 54, 35, 61, 58, 83, 56, 58, 56, 45, 35, 45, 67];
export const wide = (words: string, size: number) =>
  (size / 100) * Array.from(words.replace(/\u00A0/g, ' ')).reduce((sum, c) => sum + (EM[c.charCodeAt(0) - 32] ?? (c === '\u00B7' ? 32 : 138)), 0);
/** Parts laid into lines as a phone does it, each line as full as it goes: as many as the phone needs, or one more. */
const linesWith = (glue: string, parts: string[], size: number, room: number) => parts.reduce<string[]>((lines, part) => {
  const longer = lines.length ? `${lines[lines.length - 1]}${glue}${part}` : part;
  return lines.length && wide(longer, size) > room ? [...lines, part] : [...lines.slice(0, -1), longer];
}, []);
const linesOf = (words: string, size: number, room: number) => {
  const lines = linesWith(' ', words.split(' '), size, room);
  return lines.some((line) => wide(line, size) > room) ? Infinity : lines.length; // a word that is wider breaks anywhere
};
/** Facts on as few lines as they need, the dot between two of one line: no line begins or ends with it. */
export const inLines = (facts: string[], size: number, room: number) => linesWith(DOT, facts, size, room).join('\n');

const LINE = 30; // pt at 100 percent: a block is never lower than one line of words with its room
const TOUCH = 44;
export const LEFT = 13; // pt from the left of a field or a block to its words
const SIDES = LEFT + 11; // and what stays free at the right
export const GAP = 4; // between two blocks side by side

/** `tall` and `press`: how many minutes of the grid the block and its press area take. */
export interface Laid extends Block { tall: number; press: number; col: number; cols: number }
/**
 * Blocks whose press areas would lie on each other stand side by side, each at its own hour, three at most. A fourth goes
 * back under the first of them, whose press area ends there. `points` a minute.
 */
export function sideBySide(blocks: Block[], points: number, least = LINE): Laid[] {
  const laid: Laid[] = [];
  let group: Laid[] = [];
  for (const b of blocks) {
    const tall = Math.max(b.to - b.from, least / points);
    const one = { ...b, tall, press: Math.max(tall, TOUCH / points), col: 0, cols: 1 };
    if (!group.some((g) => g.from + g.press > b.from)) group = [];
    const last = [0, 1, 2].map((col) => group.filter((g) => g.col === col).pop());
    const free = last.findIndex((g) => !g || g.from + g.press <= b.from);
    one.col = free < 0 ? last.reduce((to, g, col) => (g!.from < last[to]!.from ? col : to), 0) : free;
    if (free < 0) last[one.col]!.press = b.from - last[one.col]!.from;
    laid.push(one);
    group.push(one);
    const cols = Math.max(...group.map((g) => g.col)) + 1;
    for (const g of group) g.cols = cols;
  }
  return laid;
}

/** A piece of the ground in points, with the words that have room; `under`: the second stands under the first. */
export interface Field { p: Piece; top: number; height: number; words: string[]; under: boolean; lines: number; pad: number }
export interface DayLaid {
  /** How far the grid has grown with the text, and how far its hours. */
  k: number; c: number;
  /** The column of the hours, and the whole height. */
  col: number; height: number;
  y: (minute: number) => number;
  hours: { y: number; word: string | null; line: 'plain' | 'soft' | null }[];
  fields: Field[];
  blocks: Laid[];
}
const hourWord = (m: number) => `${(m / 60) % 12 || 12}\u00A0${m % DAY < 720 ? 'AM' : 'PM'}`;
export const timeOff = (note: string | null) => (note ? ['Time off', note] : ['Time off']);
export const rangeOf = (p: Piece) => `${clock(p.start)} to ${clock(p.end)}`;

/** Where everything stands in a page body `room` wide. */
export function layDay(d: DayFacts, room: number, fontScale: number): DayLaid {
  const k = Math.min(2, Math.max(1, fontScale));
  const c = Math.min(1.3, k);
  const [first, last] = d.hours ?? [0, 0];
  const y = (minute: number) => (minute - first) * k;
  const col = Math.round(46 + 40 * (c - 1));
  const inner = room - col - 3 - SIDES;
  const blocks = sideBySide(d.blocks, k, LINE * k);
  const now = d.now === null ? null : y(d.now);
  const fields = d.pieces.flatMap((p): Field[] => {
    const [from, to] = [Math.max(p.from, first), Math.min(p.to, last)];
    if (to <= from || p.kind === 'held') return [];
    // A short block is higher than it is long: what follows it begins under it. A block that lies on the field ends its room.
    const top = Math.max(y(from), ...blocks.filter((b) => b.from <= from).map((b) => y(b.from + b.tall)));
    const runs = d.now !== null && d.now > p.from && d.now < p.to;
    const start = runs ? Math.max(top, now! + 2) : top;
    const free = Math.min(y(to), ...blocks.filter((b) => b.from > from).map((b) => y(b.from))) - start;
    const pad = (lines: number) => start - top + Math.max(0, Math.min(5 * k, (free - 4 - lines * 20 * k) / 2));
    const field = { p, top, height: Math.max(0, y(to) - top), under: false, lines: 1, pad: pad(1) };
    const line = free >= 20 * k + 4;
    if (p.kind === 'open') {
      const range = rangeOf(p);
      const beside = wide('Open', 14 * k) + 10 + wide(range, 13 * k) <= inner;
      return [{ ...field, under: !beside, words: !line ? [] : beside || (free >= 48 * k && wide(range, 13 * k) <= inner) ? ['Open', range] : ['Open'] }];
    }
    if (p.kind === 'off') {
      const words = timeOff(p.note).join(DOT);
      const lines = linesOf(words, 14 * k, inner);
      return [free >= lines * 20 * k + 4 ? { ...field, lines, pad: pad(lines), words: [words] } : { ...field, words: line ? ['Time off'] : [] }];
    }
    const word = p.kind === 'break' ? 'Break' : 'Outside your hours';
    return runs || free < 28 * k || wide(word, 12 * k) > inner ? [] : [{ ...field, pad: 7 * k, words: [word] }];
  });
  const hours = Array.from({ length: (last - first) / 60 + 1 }, (_, i) => {
    const at = y(first + i * 60);
    const f = fields.find((one) => at > one.top && at < one.top + one.height);
    const above = f ? at - f.top - f.pad : 0; // how far under the upper edge of its words
    const through = f?.words.length && above > -5 * k && above < (f.words.length > 1 && f.under ? 43 : 20 * f.lines + 5) * k;
    return { y: at, word: now !== null && Math.abs(at - now) < 15 * c ? null : hourWord(first + i * 60), line: through ? null : f?.p.kind === 'open' ? 'soft' as const : 'plain' as const };
  });
  return { k, c, col, y, hours, fields, blocks, height: Math.max(y(last) + 12, ...blocks.map((b) => y(b.from + b.press))) };
}

/** What a block says: whole, and with the kind gone; the line under it, or the one word at its right. `moved`: that it was moved, also in `line`. */
export interface BlockWords { title: string; short: string; name: string; start: string; line: string[]; right: string | null; label: string; moved?: string | null }
export function blockWords(p: Placed, name: string, next: boolean, now: Date, out = false): BlockWords {
  const { title, line, label, moved } = todayWords(p, name, next, now);
  const start = clock(p.start);
  const words = { title, short: p.is === 'request' ? `${name} asks` : name, name, start, moved: out ? null : moved };
  if (out) return { ...words, line: [start], right: start, label: spoken(start, title) };
  const [lead, ...more] = line?.split(DOT) ?? [start];
  if (moved) more.unshift(moved[0].toLowerCase() + moved.slice(1));
  // Only the next one within the hour and the one under way say how long; the others say when they begin.
  if (p.is !== 'coming' || lead.startsWith('In ')) return { ...words, line: [lead, ...more], right: lead, label };
  return { ...words, line: [start, ...more], right: more.includes('no call link yet') ? 'No call link yet' : start, label };
}

/** `word`: what stands at the right. */
export interface Shown { title: string; right: boolean; word: string | null; line: string | null; lines: number }
/**
 * What of it fits in a block `inner` wide and `tall` high. First goes what stands after the dot of the second line, then
 * the kind, then the word at the right (`action`: how wide "Mark done" is there). A name alone may end in the phone's dots.
 * A moved one takes the lines there are: its link goes first, then its start, at whose hour it stands; not how long it still is.
 */
export function fitWords(w: BlockWords, room: number, tall: number, k: number, side: boolean, action = 0): Shown {
  const inner = room - SIDES;
  const two = tall >= 38 * k + 4;
  const small = 13.13 * k;
  const fits = (title: string, more: number) => wide(title, 15 * k) + (more && more + 8) <= inner;
  const stood = w.line[0] === w.start;
  const word = w.moved && stood && fits(w.short, wide(w.moved, small)) ? w.moved : w.right;
  const beside = side ? 0 : action || (two || !word ? 0 : wide(word, 13 * k) * 1.01);
  const right = beside > 0 && fits(w.short, beside);
  // Beside another one: the name and the start ("Kim, 10:30"). A request on one line: "Nina asks", or the name alone.
  const [whole, short] = side ? [`${w.name}${DOT}${w.start.slice(0, -3)}`, w.name] : [two || w.short === w.name ? w.title : w.short, fits(w.short, 0) ? w.short : w.name];
  const parts = side ? w.line.filter((part) => part !== w.start) : w.line;
  const both = parts.join(DOT);
  const most = Math.floor((tall - 4 - 20 * k) / (18 * k));
  const told = !two || !w.moved ? undefined : [parts, parts.slice(0, -1), ...(stood ? [parts.slice(-2, -1)] : [])].map((facts) => linesWith(DOT, facts, small, inner))
    .map((on) => [on.join('\n'), on.reduce((n, one) => n + linesOf(one, small, inner), 0)] as const).find(([, n]) => n <= most);
  const [line, lines] = told ?? (!two || !both ? [null, 1] : wide(both, 13 * k) * 1.01 <= inner ? [both, 1] : [parts[0], linesOf(parts[0], small, inner)]);
  const stands = line !== null && (20 + 18 * lines) * k + 4 <= tall;
  return { title: fits(whole, right ? beside : 0) ? whole : short, right, word, line: stands ? line[0].toUpperCase() + line.slice(1) : null, lines };
}
