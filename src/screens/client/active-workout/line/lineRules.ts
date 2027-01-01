/**
 * LINE-FRAME-M: every measure of the "Line by line" pages, worked out from the phone's width and height and the size of its
 * text (SPEC.md: Frame, Gaps, Clip, Type, "When space is short", Colors). Nothing here draws and nothing here knows React:
 * LinePage draws what `steps` answers. All figures are points.
 */
import { lineWidth, usesPhoneLetters } from '../../../../ui/text/FitText';

const between = (low: number, value: number, high: number): number => Math.max(low, Math.min(value, high));
/** Up to the next whole point; 1.05 x 100 is 105, not a hair over it. */
const up = (value: number): number => Math.ceil(value - 1e-6);

// ---- Colors: the one table of these pages ----
const LIGHT = {
  page: '#FFFDF8', ink: '#1E2F25', soft: '#53665A', pale: '#64766A', track: '#DCE6DD', fill: '#2C4A36', panel: '#E1EAE2',
  button: '#1E2F25', onButton: '#FFFDF8', edge: '#8CA092', mark: '#A6C36F', tie: '#C9A961',
};
export type LineColors = typeof LIGHT;
export const lineColors: Record<'light' | 'dark', LineColors> = {
  light: LIGHT,
  dark: {
    ...LIGHT, page: '#1E2F25', ink: '#FFFDF8', soft: '#B4C4B8', pale: '#8CA092', track: '#3B5445', fill: '#A6C36F', panel: '#2C4A36',
    button: '#A6C36F', onButton: '#1E2F25', edge: '#6F8877',
  },
};

// ---- The frame ----
export const GUTTER = 24;
export const TOP_ROW = 48;
export const BUTTON = 60;
/** The last part of a page that scrolls fades out over the button. */
export const FADE = 24;
/** Under the button: the phone's own edge and 8, never under 16; over the keyboard 12. */
export const foot = (insetBottom: number, typing = false): number => (typing ? 12 : Math.max(16, insetBottom + 8));
/** 0 on the narrowest phone (360), 1 from 440 on. What grows with the phone grows by this and by nothing else. */
export const t = (W: number): number => between(0, (W - 360) / 80, 1);
/** "36 to 44 by t". */
const by = (W: number, small: number, large: number): number => Math.round(small + (large - small) * t(W));
/** Between two groups of a page. */
export const gap = (W: number): number => by(W, 47, 60);

/** The Type table. `scale` is the phone's text size: what may grow with it has grown, the lead is held to its line in `fitNumbers`. */
export function sizes(W: number, H: number, scale = 1) {
  const col = W - 2 * GUTTER;
  const small = Math.min(scale, 1.5); // labels, chips and buttons stop there
  return {
    col,
    title: by(W, 64, 74),
    end: Math.round(col * 0.29),
    time: Math.round(H / 5),
    figure: Math.round(col * 0.82),
    figures: Math.round(col * 0.42),
    lead: by(W, 56, 70) * scale,
    name: Math.round((36 + 8 * t(W)) * scale),
    nameTwo: Math.round((30 + 6 * t(W)) * scale),
    line: Math.round((26 + 5 * t(W)) * scale),
    long: Math.round((22 + 5 * t(W)) * scale),
    label: Math.round(16 * small),
    button: Math.round(19 * small),
  };
}
export type LineSizes = ReturnType<typeof sizes>;
/** An exercise in the list behind the dots: its name, and the small words under it and beside it. */
export const entrySizes = (scale = 1) => ({ entry: Math.round(26 * scale), small: Math.round(14 * Math.min(scale, 1.5)) });

/** The line height of a serif text (`tight`: 1.05 a title, 1.13 a name on two lines), of Inter 1.3, of own words 1.5. */
export const serifLine = (size: number, ratio = 1.25): number => up(size * ratio);
export const interLine = (size: number, ratio = 1.3): number => Math.round(size * ratio);

/** What a text's box has over its tallest letter and under its lowest, taken away by two negative margins: a gap is what the eye sees. */
export type TrimKind = 'serif' | 'lit' | 'result' | 'time' | 'inter';
export function trim(kind: TrimKind, size: number, line: number): { top: number; bottom: number } {
  const inter = kind === 'inter';
  const air = ((inter ? 1.21 : 1.211) * size - line) / 2;
  if (kind === 'lit') return { top: air - 0.19 * size, bottom: -0.13 * size }; // ends at the green line
  const [top, bottom] = { serif: [0.19, 0.006], result: [0.19, 0.28], time: [0.29, 0.271], inter: [0.235, 0.022] }[kind];
  return { top: air - top * size, bottom: air - bottom * size };
}

/** The empty part in front of a figure of Cormorant 500 (figures of equal width), 0 to 9, in parts of its size. */
const BEFORE = [0.04, 0.083, 0.058, 0.077, 0.04, 0.072, 0.058, 0.07, 0.045, 0.052];
/** How far the time and the large numbers move left, so that their first figure and not its box meets the margin. */
export const leftEdge = (first: string, size: number): number => -(BEFORE[Number(first)] ?? 0.04) * size;

// ---- The clip ----
export type ClipShape = 'wide' | 'square';
/**
 * How high the frame of a clip may be: `max` with room to spare, `min` when the page is short, `low` the least that it still
 * fills. Under `low` it stands whole in the middle of the frame. `sidesMayGo`: marked as a clip that may lose its sides.
 */
export function clipLimits(shape: ClipShape, sidesMayGo: boolean, col: number): { min: number; max: number; low: number } {
  if (shape === 'square') return { min: col * 0.905, max: col * 0.905, low: col * 0.84 };
  return { min: col * 0.6667, max: col * (sidesMayGo ? 0.905 : 0.6667), low: (col * 9) / 16 };
}

// ---- What letters take ----
const CHARS = " 0123456789,.:/%$£€+-–—≈·'’()&ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz−\u00a0…";
/** In thousandths of the size, from the font files, with the high figures these pages draw (FitText's table is up to 28 percent
 *  off for them, and 12 percent for the italic). Upright: the wider of Cormorant 500 and 600. */
const UPRIGHT = [
  234, 501, 391, 446, 435, 472, 448, 493, 429, 493, 489, 222, 204, 204, 348, 574, 515, 505, 687, 398, 323, 515, 830, 513, 195, 147, 190, 309, 309, 709,
  711, 582, 684, 700, 547, 518, 725, 762, 339, 333, 653, 541, 850, 732, 766, 549, 766, 689, 507, 640, 701, 664, 925, 650, 616, 602,
  420, 514, 420, 512, 414, 305, 449, 505, 270, 261, 491, 265, 772, 523, 486, 512, 497, 374, 338, 338, 501, 438, 680, 440, 432, 405, 398, 234, 672,
];
const ITALIC = [
  234, 467, 352, 402, 392, 428, 410, 452, 396, 446, 452, 227, 200, 200, 305, 522, 460, 432, 588, 398, 305, 515, 830, 513, 203, 132, 186, 283, 283, 755,
  602, 534, 586, 620, 519, 484, 631, 672, 317, 292, 604, 499, 735, 652, 652, 512, 652, 620, 465, 553, 619, 595, 826, 579, 531, 550,
  437, 439, 346, 446, 347, 264, 382, 448, 247, 242, 415, 240, 679, 468, 401, 406, 417, 345, 306, 297, 468, 437, 621, 424, 446, 344, 398, 234, 668,
];
/** The wider of Inter 500 and 600 (FitText's table is the widest of all its figures and weights: up to 6 percent off). */
const INTER = [
  267, 660, 423, 623, 636, 666, 612, 640, 576, 640, 640, 319, 319, 319, 379, 1004, 650, 629, 679, 673, 465, 500, 1000, 673, 319, 326, 294, 373, 373, 663,
  728, 659, 737, 722, 605, 589, 749, 746, 277, 580, 703, 565, 922, 759, 769, 645, 773, 652, 650, 660, 740, 728, 1020, 720, 713, 652,
  574, 624, 583, 624, 591, 389, 626, 612, 262, 262, 569, 262, 900, 612, 609, 624, 624, 397, 549, 353, 612, 587, 839, 569, 588, 566, 673, 267, 956,
];
/** A figure of Cormorant 500 where all are of equal width. */
const EQUAL = 0.491;
export type Letters = 'upright' | 'figures' | 'italic' | 'inter';
/** The room a text takes on one line at a size of 1, with `spacing` after each letter. */
export function ems(text: string, letters: Letters, spacing = 0): number {
  const all = [...text];
  // The app's letters did not come: the phone draws its own, and FitText knows what those take at most.
  if (usesPhoneLetters()) return lineWidth([[text.replace(/\u00a0/g, ' ').replace(/…/g, '...'), { fontSize: 1 }]]) + spacing * all.length;
  const table = { upright: UPRIGHT, figures: UPRIGHT, italic: ITALIC, inter: INTER }[letters];
  return all.reduce((sum, ch) => sum + (letters === 'figures' && /\d/.test(ch) ? EQUAL : (table[CHARS.indexOf(ch)] ?? 1000) / 1000) + spacing, 0);
}

/** How many lines a text takes in this room; it turns between its words, and where it has a line break of its own. */
export function linesOf(text: string, letters: Letters, size: number, room: number, spacing = 0): number {
  if (text.includes('\n')) return text.split(/\r?\n/).reduce((sum, part) => sum + linesOf(part, letters, size, room, spacing), 0);
  const space = ems(' ', letters, spacing) * size;
  let lines = 1;
  let used = 0;
  for (const word of text.split(' ')) {
    const wide = ems(word, letters, spacing) * size;
    if (used && used + space + wide > room) { lines += 1; used = wide; } else used += (used ? space : 0) + wide;
  }
  return lines;
}

/** The size at which this many ems fit the room; the size itself when they do. */
const fit = (wide: number, size: number, room: number): number => (wide * size > room ? Math.floor(room / wide) : size);
/** Lit numbers and the result: always one line, as large as the phone's text size asks and the column allows. */
export const fitNumbers = (text: string, size: number, col: number): number => Math.floor(fit(ems(text, 'upright', -0.012) - 0.02, size, col));
/** A workout's name: its widest word fits the column. */
export const fitTitle = (text: string, size: number, col: number): number => fit(Math.max(...text.split(' ').map((w) => ems(w, 'upright', -0.015))) - 0.03, size, col);
/** The time, or one large figure without a clip, in the room its unit leaves. */
export const fitFigure = (text: string, size: number, room: number): number => fit(ems(text, 'figures', -0.02) - (BEFORE[Number(text[0])] ?? 0.04) - 0.02, size, room);
/** The button's words: 20 inside left and right, one line, down to 16. */
export const fitButton = (text: string, size: number, col: number): number => Math.max(16, fit(ems(text, 'inter'), size, col - 40));
/** "12.5 lb" as its figure and its unit: they are drawn side by side in two sizes. */
export const figureOf = (text: string): [figure: string, unit: string] => {
  const [, figure = text, unit = ''] = /^([\d.,:]+(?:\sto\s[\d.,]+)?)\s*(.*)$/.exec(text) ?? [];
  return [figure, unit];
};
/** Whole words, then three dots, in at most `most` lines: as many words as fit, found by halving. */
export function cut(text: string, most: number, lines: (words: string) => number): string {
  if (lines(text) <= most) return text;
  const ends = [...text.matchAll(/[ \r\n\t]+/g)].map((gap) => gap.index);
  const short = (words: number) => `${text.slice(0, ends[words]).replace(/[,.;]$/, '')}…`;
  let [fits, over] = [0, ends.length];
  while (over - fits > 1) {
    const half = Math.floor((fits + over) / 2);
    if (lines(short(half)) <= most) fits = half; else over = half;
  }
  return ends.length ? short(fits) : text;
}
/** A sentence that says when to stop, what to leave out, or when to tell the coach. */
const STOP = /\b(stop|skip|omit|pain|hurt|dizz|tell|ask|message)/i;
/** The end of a note that was cut: it says what a tap does. */
export const READ_ALL = 'Read\u00a0all';
/**
 * A coach's note in at most `most` lines (FIRST-WEEK-M). All of it when it fits. Else its words go from the end, in the order
 * they were typed, but never a sentence that says stop; and the end says that a tap opens the note as it was typed.
 */
export function cutNote(text: string, most: number, lines: (words: string) => number): string {
  if (lines(text) <= most) return text;
  // Its sentences and lines, each with the space behind it, and where the words end that may go. The "1." of a list belongs to its
  // line, and words with a space that must not break ("effort 2 to 3 of 10") are one.
  const all = (text.match(/(?:\d+[.)]\s+)?[^]+?(?:[.!?](?=\s|$)|\n|$)\s*/g) ?? [])
    .map((one) => ({ one, ends: STOP.test(one) ? [] : [...one.matchAll(/(?:^\d+[.)]\s+)?[^ \r\n\t]+/g)].map((word) => word.index + word[0].length) }));
  const total = all.reduce((sum, { ends }) => sum + ends.length, 0);
  const show = (words: number) => {
    let left = words;
    const kept = all.map(({ one, ends }, i) => {
      const some = Math.min(left, ends.length);
      left -= some;
      // Whole. The last line of a list that is shown ends in dots, as no full stop ends it.
      if (some === ends.length && (left || !some || !all[i + 1]?.ends.length || /[.!?]\s*$/.test(one))) return one;
      return some ? `${one.slice(0, ends[some - 1]).replace(/[,.;]$/, '')}… ` : '';
    });
    return `${kept.join('').trimEnd()} ${READ_ALL}`;
  };
  const least = all.some(({ ends }) => !ends.length) ? 0 : 1;
  if (total <= least) return text; // all of it says stop, or it is one word
  let [fits, over] = [least, total];
  while (over - fits > 1) {
    const half = Math.floor((fits + over) / 2);
    if (lines(show(half)) <= most) fits = half; else over = half;
  }
  return show(fits);
}

// ---- A page as groups of pieces, and what gives way when space is short ----
export type LinePageName = 'start' | 'now' | 'rest' | 'pair' | 'done';
/**
 * What a line is. `end` is the title of the last page, `figure` a large number without a clip, `result` the lead of the last
 * page, `then` the second of a pair, `last` "Last time", `box` anything of a set height (chips, own words).
 */
export type PieceKind = 'title' | 'end' | 'time' | 'figure' | 'lead' | 'result' | 'name' | 'line' | 'then' | 'coach' | 'label' | 'last' | 'clip' | 'box';
export interface LinePiece {
  kind: PieceKind;
  text?: string;
  /** A box: how high it is. */
  height?: number;
  /** A clip: its shape, and whether it is marked as one that may lose its sides. */
  shape?: ClipShape;
  sidesMayGo?: boolean;
}

/** How each kind of text is set: its letters, the room between them, what is trimmed, and how far it moves left. */
const LOOK: Record<Exclude<PieceKind, 'clip' | 'box'>, readonly [letters: Letters, spacing: number, trimmed: TrimKind, left: number]> = {
  title: ['upright', -0.015, 'serif', -0.03], end: ['upright', -0.015, 'serif', 0], time: ['figures', -0.02, 'time', 0], figure: ['figures', -0.02, 'time', 0],
  lead: ['upright', -0.012, 'lit', -0.02], result: ['upright', -0.012, 'result', -0.02], name: ['upright', -0.005, 'serif', -0.02],
  line: ['upright', 0, 'serif', 0], then: ['upright', 0, 'serif', 0], coach: ['italic', 0, 'serif', 0], label: ['inter', 0, 'inter', 0], last: ['inter', 0, 'inter', 0],
};
export const lookOf = (kind: Exclude<PieceKind, 'clip' | 'box'>) => LOOK[kind];

/** One strip of the middle, from top to bottom: a gap, or a piece with the measures it is drawn in. */
export interface LineRow<P extends LinePiece = LinePiece> {
  key: string;
  piece?: P;
  group: number;
  /** Where it starts and how high it stands (a text: from its tallest letter to its lowest). */
  y: number;
  height: number;
  /** What it may close to, open to, and its share of the room that is left. */
  min: number;
  max: number;
  grow: number;
  /** A text: the words shown (a long note is cut), and how they are set. */
  text?: string;
  size?: number;
  line?: number;
  lines?: number;
  top?: number;
  bottom?: number;
  left?: number;
  /** A clip that stands whole in its frame: how wide it is drawn. */
  film?: number;
}
export interface LineFit<P extends LinePiece = LinePiece> {
  rows: LineRow<P>[];
  /** The step of "When space is short" it stopped at: 1 the clip gives height back, 2 the gaps close, 3 the clip gets smaller
   *  still, 4 "Last time" goes, 5 type steps down, 6 the coach's note is cut, 7 the middle scrolls. */
  step: 1 | 2 | 3 | 4 | 5 | 6 | 7;
}

/** What the steps have taken from the type so far. */
interface Short { last: boolean; title: number; two: number; note: number }
/** Room between two groups: how far it is open, the part of it that must stay, and its share of what is left. */
type Gap = readonly [open: number, stays: number, grow: number];

/** The space inside a group, by what stands over and under it. */
const inside = (over: PieceKind, under: PieceKind): Gap => {
  if (under === 'last') return [16, 0.94, 0];
  if (over === 'end') return [18, 0.8, 0];
  if (over === 'clip') return [16, 0.8, 0];
  if (under === 'figure' || (under === 'box' && ['lead', 'figure', 'last'].includes(over))) return [20, 0.8, 0];
  if (under === 'lead' || under === 'result') return [14, 0.8, 0];
  return [over === 'coach' || over === 'box' ? 12 : 10, 0.8, 0];
};

/** Shares the room out as a column of flexible boxes does (CSS Flexible Box 9.7): the clip first, then the gaps in equal parts. */
function share(rows: LineRow[], room: number): void {
  const held = (row: LineRow, height: number) => between(row.min, height, row.max);
  const open = new Map(rows.map((row) => [row, row.height]));
  const grows = rows.reduce((sum, row) => sum + held(row, row.height), 0) < room;
  const part = (row: LineRow) => (row.min === row.max ? 0 : grows ? row.grow : Math.max(1, row.grow) * open.get(row)!);
  let left = rows.filter((row) => {
    const basis = row.height;
    row.height = held(row, basis);
    return part(row) > 0 && (grows ? basis <= row.height : basis >= row.height);
  });
  while (left.length) {
    const free = room - rows.reduce((sum, row) => sum + (left.includes(row) ? open.get(row)! : row.height), 0);
    const parts = left.reduce((sum, row) => sum + part(row), 0);
    const wants = left.map((row) => open.get(row)! + (free * part(row)) / parts);
    left.forEach((row, i) => { row.height = held(row, wants[i]); });
    const off = left.reduce((sum, row, i) => sum + row.height - wants[i], 0);
    left = Math.abs(off) < 1e-6 ? [] : left.filter((row, i) => (off > 0 ? row.height <= wants[i] : row.height >= wants[i]));
  }
}

/**
 * The seven steps of "When space is short", in their order: it stops at the first that fits, and after each it tries the clip
 * at full height again. `room` is how high the middle is. `typing`: the keyboard is up, so a clip, a coach's note, the second
 * of a pair and "All done" step aside, and a result that has no room goes whole, never cut in half. `whole`: the client opened a long note.
 * `italic` false: the coach's letters have not come yet, upright ones stand in for them.
 */
export function steps<P extends LinePiece>({ page, groups, typing = false, W, H, room, scale = 1, italic = true, whole: open = false }: {
  page: LinePageName; groups: ReadonlyArray<ReadonlyArray<P>>; typing?: boolean; W: number; H: number; room: number; scale?: number; italic?: boolean; whole?: boolean;
}): LineFit<P> {
  const s = sizes(W, H, scale);
  const { col } = s;
  const G = gap(W);
  const aside = (piece: P) => typing && ['clip', 'coach', 'end', 'then'].includes(piece.kind);
  // A piece is named by its place before anything steps aside: a field in use stays the same field when the keyboard comes.
  let shown = groups.map((group, g) => group.map((piece, i) => ({ piece, key: `${g}-${i}-${piece.kind}` })).filter(({ piece }) => !aside(piece))).filter((group) => group.length);
  const all = shown.flat().map(({ piece }) => piece);
  const hasClip = all.some((piece) => piece.kind === 'clip');
  const saysStop = all.some((piece) => piece.kind === 'coach' && STOP.test(piece.text ?? ''));
  const numbers = all.find((piece) => piece.kind === 'lead' || piece.kind === 'result');
  const lead = numbers ? fitNumbers(numbers.text ?? '', s.lead, col) : 0;
  // The exercise name and the second of a pair stay clearly under the lit numbers.
  const cap = numbers ? Math.max(26, lead / 1.4) : Infinity;

  const textRow = (piece: P, kind: Exclude<PieceKind, 'clip' | 'box'>, short: Short): Partial<LineRow<P>> => {
    const [own, spacing, trimmed, moved] = LOOK[kind];
    const letters = own === 'italic' && !italic ? 'upright' : own;
    let text = piece.text ?? '';
    const count = (size: number) => (words: string) => linesOf(words, letters, size, col - moved * size, spacing);
    // A word that is wider than the column is set smaller, never broken.
    const widest = Math.max(...text.split(/[ \r\n]+/).map((word) => ems(word, letters, spacing))) + moved;
    const unbroken = (size: number) => fit(widest, Math.floor(Math.min(size, cap)), col);
    // The line under a clip and a note too, but not under their size at normal text: a web address is broken, as before.
    const stepped = (role: 'line' | 'long') => Math.max(fit(widest, s[role], col), Math.min(s[role], sizes(W, H)[role]));
    let ratio = 1.25;
    let size: number;
    if (kind === 'title' || kind === 'end') {
      size = Math.min(kind === 'title' ? fitTitle(text, s.title, col) : fit(ems(text, letters, spacing), s.end, col), short.title);
      ratio = 1.05;
    } else if (kind === 'time') size = fitFigure(text, s.time, col);
    else if (kind === 'lead' || kind === 'result') size = lead;
    else if (kind === 'name') {
      size = unbroken(s.name);
      if (count(size)(text) > 1) { size = Math.min(unbroken(s.nameTwo), short.two); ratio = 1.13; }
    } else if (kind === 'coach') {
      size = stepped('line');
      if (count(size)(text) > 2) { size = stepped('long'); text = (page === 'start' ? cut : cutNote)(text, short.note, count(size)); }
    } else size = letters === 'inter' ? s.label : kind === 'then' ? unbroken(s.line) : stepped('line');
    const line = letters === 'inter' ? interLine(size) : serifLine(size, ratio);
    const lines = ['time', 'lead', 'result', 'end'].includes(kind) ? 1 : count(size)(text);
    const { top, bottom } = trim(trimmed, size, line);
    return { text, size, line, lines, top, bottom, left: kind === 'time' ? leftEdge(text[0], size) : moved * size, height: lines * line + top + bottom };
  };
  // Without a clip the numbers take its place: each figure with 12 and its unit as wide as the column, all in the smallest size.
  const figures = all.filter((piece) => piece.kind === 'figure').map((piece) => figureOf(piece.text ?? ''));
  const large = Math.min(...figures.map(([figure, unit]) => fitFigure(figure, figures.length > 1 ? s.figures : s.figure, col - 12 - ems(unit, 'upright', -0.012) * s.name)));

  const lay = (short: Short): LineRow<P>[] => {
    const rows: LineRow<P>[] = [];
    const space = (group: number, [open, stays, grow]: Gap) => rows.push({
      key: `gap-${rows.length}`, group, y: 0, height: open, min: open * stays, max: grow ? Infinity : open, grow,
    });
    const first: Gap = page === 'start' ? [20, 0.7, 0] : page === 'rest' ? [24, 0.7, 0]
      : page === 'done' ? (typing ? [16, 0.7, 1] : [by(W, 64, 98), 0.7, 0]) : [by(W, 11, 16), 1, 0];
    const betweenGroups = (over: PieceKind, under: PieceKind): Gap => {
      if (page === 'rest' && over === 'time') return [40, 0.7, 0];
      if (page === 'pair' && under === 'then') return [G * 0.8, 0.8, 0];
      if (page === 'pair' || page === 'now') return [G, 0.7, over !== 'clip' && hasClip ? 1 : 0];
      // Without a clip the words close up, and the one pause is over the button.
      return [G, 0.7, hasClip || page === 'done' ? 1 : 0];
    };
    space(0, first);
    shown.forEach((pieces, group) => {
      if (group) space(group, betweenGroups(shown[group - 1][0].piece.kind, pieces[0].piece.kind));
      pieces.filter(({ piece }) => short.last || piece.kind !== 'last').forEach(({ piece, key }, at, kept) => {
        if (at) space(group, inside(kept[at - 1].piece.kind, piece.kind));
        const base = { key, piece, group, y: 0, grow: 0 };
        if (piece.kind === 'clip') {
          const { min, max } = clipLimits(piece.shape ?? 'wide', !!piece.sidesMayGo, col);
          rows.push({ ...base, height: col * 0.75, min, max, grow: 1000 });
          return;
        }
        const row = piece.kind === 'box' ? { height: piece.height ?? 0 }
          : piece.kind === 'figure' ? { text: piece.text, size: large, left: leftEdge((piece.text ?? '')[0], large), height: large * 0.65 + 17 }
            : textRow(piece, piece.kind, short);
        rows.push({ ...base, ...row, height: row.height!, min: row.height!, max: row.height! });
      });
    });
    space(shown.length - 1, page === 'done' ? [typing ? 24 : 64, 0.7, 0] : [G, 0.7, 1]);
    return rows;
  };

  const over = (rows: LineRow<P>[]) => rows.reduce((sum, row) => sum + row.min, 0) - room;
  const attempt = (short: Short): { rows: LineRow<P>[]; fits: boolean } => {
    const rows = lay(short);
    const much = over(rows);
    const clip = rows.find((row) => row.piece?.kind === 'clip');
    if (much > 0.01 && clip) {
      const { low } = clipLimits(clip.piece?.shape ?? 'wide', false, col);
      const ratio = clip.piece?.shape === 'square' ? 1 : 16 / 9;
      let height = Math.floor(clip.min - much);
      if (height < low) {
        height = Math.max(150, Math.min(height, Math.floor((col * 0.88) / ratio)));
        clip.film = Math.round(height * ratio);
      }
      Object.assign(clip, { height, min: height, max: height });
    }
    return { rows, fits: over(rows) <= 0.01 };
  };

  const whole: Short = { last: true, title: Infinity, two: Infinity, note: page === 'start' ? 4 : Infinity };
  // All of the note on an exercise while there is room for it beside a clip that still fills its frame; when there is not, as
  // many lines as there is room for, four at least.
  const roomy = () => { const { rows, fits } = attempt(whole); return fits && !rows.some((row) => row.film); };
  for (let most = 9; whole.note > 4 && !roomy(); most -= 1) whole.note = most;
  // The result with no room over the keyboard goes whole, with the gap under it.
  if (typing && shown.length > 1 && over(lay(whole)) > 0.01) shown = shown.filter((group) => !group.some(({ piece }) => piece.kind === 'result'));
  let short = whole;
  let now = attempt(short);
  const untouched = lay(short);
  const openAll = untouched.reduce((sum, row) => sum + (row.piece ? row.min : row.height), 0);
  let step: LineFit['step'] = over(untouched) > 0.01 ? 3 : openAll > room ? 2 : 1;
  const taken: ReadonlyArray<readonly [LineFit['step'], Partial<Short>]> = [
    [4, { last: false }], [5, { title: 72 }], [5, { title: 56 }], [5, { title: 48 }], [5, { title: 40 }], [5, { two: s.line }], [6, { note: 3 }], [6, { note: 2 }], [6, { note: 1 }],
  ];
  for (const [next, less] of taken) {
    if (now.fits) break;
    step = next;
    short = { ...short, ...less };
    now = attempt(short);
  }
  if (!now.fits) { step = 7; now = attempt({ ...short, note: saysStop && page !== 'start' ? 1 : 4 }); }
  if (open) { now = attempt({ ...short, note: Infinity }); if (!now.fits) step = 7; }
  // A pair is drawn without the coach's words: they stand there while they take nothing but room between the groups, and height
  // of a clip that still fills its frame (`film`: it does not).
  if (page === 'pair' && !open && (step > 3 || now.rows.some((row) => row.film)) && all.some((piece) => piece.kind === 'coach')) {
    return steps({ page, groups: groups.map((group) => group.filter((piece) => piece.kind !== 'coach')), typing, W, H, room, scale, italic });
  }
  share(now.rows, room);
  now.rows.reduce((y, row) => { row.y = y; return y + row.height; }, 0);
  return { rows: now.rows, step };
}
