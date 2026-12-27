/**
 * LINE-NOW-M: Now and Rest as a phone's own engine lays them out, with the contents the drawing is measured with (its
 * measure.js: 27 of "now" without a hold, 13 of "rest") on five phones at normal text and at 130 percent. The numbers keep
 * to one line, nothing is cut, no gap is under its least, and there is one pause at most.
 */
import React from 'react';
import { Dimensions, Platform, StyleSheet, type TextStyle } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { onPhone, type Part, type Placed } from '../../../../../testSupport/phoneScreen';
import { NOTE as SHORT, PHONES, type LinePhone } from '../../../../../testSupport/linePages';
import type { SessionExercise } from '../../types';
import type { LineDraw } from '../LinePage';
import type { LineEngine } from '../lineModel';
import { foot, gap, leftEdge } from '../lineRules';
import { LineNow } from '../LineNow';
import { LineRest } from '../LineRest';

jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_500Medium_Italic: 1, useFonts: () => [true] }));
let mockClip: LineDraw | null = null;
jest.mock('../clipSlot', () => ({ useClipSlot: () => mockClip }));
let mockLead: string | undefined;
jest.mock('../lineWords', () => {
  const real = jest.requireActual('../lineWords');
  return { ...real, numbersLine: (n: { weight: number }) => (mockLead && n.weight !== 30 ? mockLead : real.numbersLine(n)) };
});

type Frame = 'wide' | 'square' | 'may' | null;
interface Now { name?: string; weight?: number; reps?: number; /** Words that a set of whole numbers does not make yet: a range, "each side". */ lead?: string; last?: boolean; note?: string; clip?: Frame; sets?: number; exercises?: number }
const SLOW = 'Slow on the way down.';
const LONG = `${SHORT} If your left shoulder pinches, go down 20 lb and keep the last three slow. Feet stay flat, breathe out on the way up, and rest a full two minutes before the next one.`;
const PRESS = 'Smith Machine Incline Bench Press';
const STRETCH = "World's Greatest Stretch";
const all = { last: true, note: SLOW };
const NOW: Now[] = [
  { weight: 5, reps: 1, ...all }, { weight: 225, reps: 100, ...all }, { weight: 0, reps: 100, ...all }, { lead: '185\u00a0lb, 8\u00a0to\u00a010\u00a0times', ...all },
  { weight: 12.5, reps: 12, ...all }, { lead: '10\u00a0times\u00a0each\u00a0side', ...all }, { lead: '35\u00a0lb, 10\u00a0times\u00a0each\u00a0side', ...all },
  { name: 'Romanian Deadlift', lead: '135\u00a0lb, 10\u00a0to\u00a012\u00a0times', ...all },
  {}, { note: SLOW }, { last: true }, { clip: 'wide' }, { note: SLOW, clip: 'wide' }, { ...all, clip: 'wide' }, { clip: 'square' },
  { name: STRETCH, weight: 0, reps: 5, note: SLOW }, { name: STRETCH, weight: 0, reps: 5, clip: null },
  { weight: 225, reps: 12, ...all, clip: null }, { lead: '12.5\u00a0lb, 10\u00a0times\u00a0each\u00a0side', last: true, note: LONG, clip: null },
  { name: PRESS, clip: null }, { last: true, note: LONG }, { name: PRESS, weight: 225, reps: 12, last: true, note: LONG },
  { name: PRESS, weight: 225, reps: 12, ...all, clip: 'square' }, { name: 'Single-Arm Dumbbell Bulgarian Split Squat', last: true, note: LONG.slice(0, 140) },
  { name: PRESS, weight: 225, reps: 12, last: true, note: LONG.slice(0, 137), clip: 'wide' },
  { ...all, exercises: 1 }, { ...all, exercises: 20 },
];
interface Rest { seconds?: number; name?: string; weight?: number; reps?: number; clip?: Frame; done?: number }
const REST: Rest[] = [
  ...[90, 60, 59, 120, 180, 240, 300, 600, 720].map((seconds) => ({ seconds })),
  { name: PRESS, weight: 225, reps: 12 }, { clip: 'square' }, { clip: 'wide' }, { done: 10 },
];

const nothing = () => undefined;
const clipOf = (frame: Frame | undefined): LineDraw | null => (frame === null ? null
  : { kind: 'clip', shape: frame === 'square' ? 'square' : 'wide', sidesMayGo: frame !== 'wide' && frame !== 'square', draw: () => null });
const exercise = (name: string, weight: number, reps: number, done: number, sets: number, note?: string): SessionExercise => ({
  exerciseId: name, exerciseName: name, restSec: 60, ...(note ? { coachNote: note } : {}),
  sets: Array.from({ length: sets }, (_, i) => ({ weight, reps, completed: i < done })),
});
const engineOf = (exercises: SessionExercise[], last: number | null, seconds = 41): LineEngine => ({
  exercises, ready: true, needsWeight: () => false, bodyWeight: Object.fromEntries(exercises.map((e) => [e.exerciseId, e.sets[0].weight === 0])),
  history: last === null ? [] : [{ exercises: [{ exercise_name: exercises[0].exerciseName, sets_completed: 11, weight_per_set: Array(11).fill(last), reps_per_set: Array(11).fill(100) }] }],
  rest: { on: true, seconds, total: 90, add: nothing, end: nothing }, enter: nothing, toggle: nothing,
}) as unknown as LineEngine;

async function show(phone: LinePhone, scale: number, page: React.ReactElement): Promise<Placed[]> {
  const [width, height, top, bottom] = PHONES[phone];
  const window = { width, height, scale: 3, fontScale: scale };
  Dimensions.set({ window, screen: window });
  await render(<SafeAreaProvider initialMetrics={{ insets: { top, bottom, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height } }}>{page}</SafeAreaProvider>);
  return placed(phone, scale);
}
function placed(phone: LinePhone, scale: number): Placed[] {
  const [width, height, top, bottom] = PHONES[phone];
  const json = screen.toJSON() as unknown as Part | Part[];
  return onPhone(Array.isArray(json) ? json : [json], { width, height, fontScale: scale, insets: { top, bottom, left: 0, right: 0 } });
}
const now = (phone: LinePhone, scale: number, { name = 'Goblet Squat', weight = 35, reps = 10, lead, last, note, clip, sets = 3, exercises = 8 }: Now) => {
  mockClip = clipOf(clip);
  mockLead = lead;
  const list = [exercise(name, weight, reps, sets > 1 ? 1 : 0, sets, note), ...Array.from({ length: exercises - 1 }, (_, i) => exercise(`Exercise ${i}`, 20, 10, 0, 3))];
  return show(phone, scale, <LineNow engine={engineOf(list, last ? (weight ? 30 : 0) : null)} at={{ exercise: 0, set: sets > 1 ? 1 : 0 }} onDone={nothing} onMore={nothing} />);
};
const rest = (phone: LinePhone, scale: number, { seconds = 41, name = 'Goblet Squat', weight = 35, reps = 10, clip, done = 2 }: Rest) => {
  mockClip = clipOf(clip);
  mockLead = undefined;
  const list = [exercise(name, weight, reps, done, done + 1), ...Array.from({ length: 7 }, (_, i) => exercise(`Exercise ${i}`, 20, 10, 0, 3))];
  return show(phone, scale, <LineRest engine={engineOf(list, null, seconds)} at={{ exercise: 0, set: done }} last={{ exercise: 0, set: done - 1 }} onPick={nothing} onMore={nothing} />);
};

const named = (page: Placed[], testID: string) => page.filter((one) => one.part.props.testID === testID);
const words = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(words).join(''));
interface Ink { text: string; size: number; line: number; left: number; right: number; top: number; bottom: number; lines: number; kind: 'text' | 'time' | 'large' | 'clip' | 'box' | 'lit' }
/** What the eye sees in the middle, from top to bottom: letters from the tallest to the tail of a g, numbers to their green line. */
function seen(page: Placed[]): Ink[] {
  const [middle] = named(page, 'line-middle');
  const [button] = named(page, 'line-button');
  const [chips] = named(page, 'line-chips');
  const marks = named(page, 'line-mark');
  const holds = [...named(page, 'line-weight'), ...named(page, 'line-reps')];
  const blocks = [...named(page, 'line-clip'), ...(chips ? [chips] : [])].map((one): Ink => ({
    text: '', size: 0, line: 0, left: one.x, right: one.x + one.width, top: one.y, bottom: one.y + one.height, lines: 1, kind: one === chips ? 'box' : 'clip',
  }));
  const texts = page.filter((one) => one.part.type === 'Text' && one.y + one.height > middle.y && one.y < button.y && !(chips && one.y > chips.y - 1 && one.y < chips.y + chips.height)).map((one): Ink => {
    const style = StyleSheet.flatten(one.part.props.style as TextStyle);
    const { fontSize: size, lineHeight: line, fontFamily } = style as { fontSize: number; lineHeight: number; fontFamily: string };
    const inter = fontFamily.startsWith('Inter');
    const pad = Number(style.paddingVertical ?? 0);
    const tall = 1.211 * size;
    const over = Platform.OS === 'ios' && line < tall ? tall - line : (tall - line) / 2;
    const top = one.y + pad - over;
    const lines = Math.round((one.height - 2 * pad) / line);
    const mark = marks.find((m) => m.y > one.y && m.y < one.y + 1.3 * size); // the numbers in one line share one height
    const high = String(style.fontVariant).includes('tabular');
    // A large number stands in its own tap area; the drawing takes it by that box, down to its green line.
    const box = high ? holds.filter((h) => page.indexOf(h) < page.indexOf(one)).at(-1) : undefined;
    const kind = box ? 'large' : high ? 'time' : fontFamily.includes('600') ? 'lit' : 'text';
    const foot = top + (lines - 1) * line + (inter ? 0.969 + 0.219 : high ? 0.924 + 0.016 : 0.924 + 0.281) * size;
    return {
      text: words(one.part), size, line, left: one.x, right: one.x + one.width, lines, kind,
      top: box ? box.y + Number(StyleSheet.flatten(box.part.props.style as TextStyle).paddingVertical) : top + (inter ? 0.235 : high ? 0.29 : 0.19) * size,
      bottom: box ? box.y + box.height - Number(StyleSheet.flatten(box.part.props.style as TextStyle).paddingVertical) : mark && kind === 'lit' ? mark.y + mark.height : foot,
    };
  });
  return [...blocks, ...texts].sort((a, b) => a.top - b.top);
}
/** What stands beside something else is one row with it. */
const rowsOf = (ink: Ink[]): Ink[] => ink.reduce<Ink[]>((rows, one) => {
  const before = rows[rows.length - 1];
  if (before && one.top < before.bottom - 3) { before.bottom = Math.max(before.bottom, one.bottom); before.right = Math.max(before.right, one.right); before.text += ` ${one.text}`; } else rows.push({ ...one });
  return rows;
}, []);

let clock = 1_800_000_000_000;
beforeEach(() => { jest.replaceProperty(Platform, 'OS', 'ios'); jest.spyOn(Date, 'now').mockImplementation(() => clock); });
afterEach(() => jest.restoreAllMocks());
const FIVE = Object.keys(PHONES) as LinePhone[];
const SCALES = [1, 1.3];

/** The drawing's rules (measure.js) for one page: `inside` counts the rows of the group with the name in it. */
function follows(phone: LinePhone, page: Placed[], what: string, group: { from: number; to: number }) {
  const [W, H, , bottomEdge] = PHONES[phone];
  const [middle] = named(page, 'line-middle');
  const content = page[page.indexOf(middle) + 1];
  const rows = rowsOf(seen(page));
  const scrolls = content.height > middle.height + 1;
  const bad: string[] = [];
  for (const row of seen(page)) {
    if (row.left < 24 - 0.09 * row.size - 0.6 || row.right > W - 24 + 12.5) bad.push(`"${row.text}" leaves the column: ${row.left} to ${row.right}`);
  }
  if (!scrolls && rows[rows.length - 1].bottom > middle.y + middle.height + 0.5) bad.push('something runs into the button');
  if (scrolls && !named(page, 'line-fade').length) bad.push('it scrolls and does not say so');
  const G = gap(W);
  const between: number[] = [];
  rows.forEach((row, i) => {
    if (!i) return;
    const room = row.top - rows[i - 1].bottom;
    if (i > group.from && i <= group.to) { if (room < 7 || room > 21.5) bad.push(`inside the group ${room} over "${row.text}"`); } else {
      between.push(room);
      if (room < 0.7 * G * (rows[i - 1].kind === 'time' ? 40 / G : rows[i - 1].kind === 'clip' && row.kind === 'text' && i === group.to ? 0.2 : 1) - 1.5) bad.push(`between two groups ${room} over "${row.text}"`);
    }
  });
  const [button] = named(page, 'line-button');
  expect(H - button.y - button.height).toBeCloseTo(foot(bottomEdge), 0);
  const above = button.y - rows[rows.length - 1].bottom;
  if (!scrolls && above < 29) bad.push(`${above} over the button`);
  const open = [...between, above].filter((room) => room > Math.max(65, G * 1.35));
  if (open.length > 1 && Math.max(...open) - Math.min(...open) > 3) bad.push(`more than one pause: ${open}`);
  expect([what, bad, bad.length ? rows.map((r) => [r.kind, r.text, r.top, r.bottom]) : 0]).toEqual([what, [], 0]);
  return { rows, scrolls };
}

describe.each(FIVE)('%s', (phone) => {
  const [W] = PHONES[phone];

  it.each(SCALES)('Now holds with all 27 contents at text size %s', async (scale) => {
    expect(NOW).toHaveLength(27);
    for (const what of NOW) {
      const page = await now(phone, scale, what);
      const said = `${phone} ${scale} ${JSON.stringify(what).slice(0, 90)}`;
      const clip = what.clip !== null;
      const numbers = seen(page).filter(({ kind }) => kind === 'lit' || kind === 'large');
      const from = clip ? 1 : 0;
      const last = named(page, 'line-last').length;
      const large = numbers.filter(({ kind }) => kind === 'large').length;
      follows(phone, page, said, { from, to: from + 1 + (large || 1) + last });
      // One line for the numbers, each figure on its green line, all of it in the column.
      const marks = named(page, 'line-mark');
      expect([said, marks.length]).toEqual([said, what.lead ? what.lead.split(', ').length : what.weight === 0 ? 1 : 2]);
      expect(numbers.every(({ lines }) => lines === 1)).toBe(true);
      if (clip) {
        expect(new Set(numbers.map(({ top }) => Math.round(top))).size).toBe(1);
        expect([said, Math.max(...numbers.map(({ right }) => right)) <= W - 24 + 0.6]).toEqual([said, true]);
      }
      const figures = page.filter((one) => one.part.type === 'Text' && /^[\d.]+(\sto\s\d+)?$/.test(words(one.part)) && marks.some((m) => m.y > one.y && m.y < one.y + 1.4 * one.height));
      marks.forEach((mark, i) => {
        const { x, width, part } = figures[i];
        const size = StyleSheet.flatten(part.props.style as TextStyle).fontSize!;
        const first = clip ? 0.02 * size : -leftEdge(words(part)[0], size);
        expect([said, Math.abs(mark.x - (x + first)) < 1.2, Math.abs(mark.x + mark.width - (x + width - (clip ? 0.02 : 0.01) * size)) < 0.03 * size + 1.2]).toEqual([said, true, true]);
      });
      // A finger finds each number: 48 high at least, and nothing lies over it.
      for (const id of what.weight === 0 || (what.lead && !what.lead.includes(',')) ? ['line-reps'] : ['line-weight', 'line-reps']) {
        expect([said, id, named(page, id)[0].height >= 48]).toEqual([said, id, true]);
      }
      await screen.unmount();
    }
  }, 600_000);

  it.each(SCALES)('Rest holds with all 13 contents at text size %s', async (scale) => {
    expect(REST).toHaveLength(13);
    for (const what of REST) {
      const page = await rest(phone, scale, what);
      const said = `${phone} ${scale} rest ${JSON.stringify(what)}`;
      const { rows, scrolls } = follows(phone, page, said, { from: 2, to: 3 });
      // The drawing itself moves here and nowhere else: the smallest phone, large text, the longest name.
      expect([said, scrolls]).toEqual([said, phone === '375x667' && scale === 1.3 && what.name === PRESS]);
      expect(rows.map(({ kind }) => kind)).toEqual(['time', 'box', 'clip', 'text']);
      const chips = [named(page, 'line-add')[0], named(page, 'line-change')[0]];
      for (const chip of chips) {
        const text = page[page.indexOf(chip) + 1];
        expect([said, chip.height, text.x - chip.x, chip.x + chip.width - text.x - text.width]).toEqual([said, 48, 20, 20].map((n) => (typeof n === 'number' ? expect.closeTo(n, 0) : n)));
        expect(chip.x + chip.width).toBeLessThanOrEqual(W - 24 + 0.5);
      }
      const [add, change] = chips;
      if (Math.abs(add.y - change.y) < 1) expect(change.x - add.x - add.width).toBeCloseTo(12, 0);
      else expect([change.x, change.y - add.y - add.height]).toEqual([24, expect.closeTo(12, 0)]);
      await screen.unmount();
    }
  }, 600_000);
});

describe('what the frame does for these pages', () => {
  it.each(FIVE)('%s: Rest without a clip has one pause, over the button', async (phone) => {
    for (const scale of SCALES) {
      const page = await rest(phone, scale, { clip: null });
      const { rows, scrolls } = follows(phone, page, `${phone} ${scale}`, { from: 2, to: 2 });
      expect([rows.map(({ kind }) => kind), scrolls]).toEqual([['time', 'box', 'text'], false]);
      const above = named(page, 'line-button')[0].y - rows[2].bottom;
      expect(above).toBeGreaterThan(Math.max(rows[1].top - rows[0].bottom, rows[2].top - rows[1].bottom));
      await screen.unmount();
    }
  });

  it.each(FIVE)('%s: a coach who writes a list gets at most four lines, and a tap opens it', async (phone) => {
    const list = 'Feet flat\nChest up\nKnees out\nSlow down\nFast up\nBreathe';
    const page = await now(phone, 1, { note: list, last: true });
    const cut = seen(page).at(-1)!;
    expect([cut.lines, cut.text]).toEqual([4, expect.stringMatching(/^Feet flat\nChest up\nKnees out\nSlow.*\u2026$/)]);
    clock += 1_000;
    await fireEvent.press(screen.getByText(cut.text));
    expect(seen(placed(phone, 1)).at(-1)!.text).toBe(list);
  });
});

describe('the page of the owner\'s own first exercise', () => {
  /** A stand-in for the owner's own note, which has three lines: this one is ours. */
  const WALL: Now = { name: 'Wall Slide', weight: 0, reps: 6, sets: 1, note: 'Back flat on the wall. Slide the arms up as far as you can without the ribs coming up, then slowly back down. Breathe out on the way up.' };

  it.each([[null], ['may']] as Frame[][])('Wall Slide, 6 times, a note of three lines: no scroll on 360 x 780 (clip %s)', async (clip) => {
    const page = await now('360x780', 1, { ...WALL, clip });
    const { rows, scrolls } = follows('360x780', page, 'Wall Slide', { from: clip ? 1 : 0, to: clip ? 3 : 2 });
    if (!clip) expect(named(page, 'line-reps')).toHaveLength(1);
    expect(scrolls).toBe(false);
    const note = rows[rows.length - 1];
    expect(note.text).toBe(WALL.note); // whole, not cut
    expect(note.lines).toBeLessThanOrEqual(4);
  });
});

describe('typing', () => {
  it.each(FIVE)('%s: both numbers are fields in one line, in the same letters at the same place, and long numbers shrink to fit', async (phone) => {
    const [W] = PHONES[phone];
    for (const scale of SCALES) for (const [weight, reps] of [[35, 10], [1000.5, 100], [0, 8]]) {
      const before = await now(phone, scale, { weight, reps, last: true });
      const [lit] = seen(before).filter(({ kind }) => kind === 'lit');
      clock += 1_000;
      await fireEvent.press(screen.getByTestId('line-reps'));
      const page = placed(phone, scale);
      const fields = [named(page, 'line-weight-field')[0], named(page, 'line-reps-field')[0]];
      const said = `${phone} ${scale} ${weight} x ${reps}`;
      const [a, b] = fields.map((one) => StyleSheet.flatten(one.part.props.style as TextStyle));
      expect([said, a.fontSize, a.fontFamily, fields[0].y]).toEqual([said, b.fontSize, 'CormorantGaramond_600SemiBold', fields[1].y]);
      if (weight) expect(a.fontSize).toBe(lit.size);
      expect(named(page, 'line-clip')).toHaveLength(0);
      expect(named(page, 'line-mark')).toHaveLength(2);
      // Each field lies over its own letters, which are not seen, with room for the cursor; the unit of the second ends in the column.
      fields.forEach((one, i) => {
        const letters = page[page.indexOf(one) - 2];
        expect([said, words(letters.part), one.x - letters.x, one.width - letters.width]).toEqual([said, String([weight, reps][i]), 0, expect.closeTo(4, 1)]);
        expect(StyleSheet.flatten(letters.part.props.style as TextStyle).opacity).toBe(0);
      });
      const unit = page.filter((one) => one.part.type === 'Text' && words(one.part) === 'times')[0];
      expect([said, unit.x + unit.width <= W - 24 + 0.6]).toEqual([said, true]);
      await screen.unmount();
    }
  });
});
