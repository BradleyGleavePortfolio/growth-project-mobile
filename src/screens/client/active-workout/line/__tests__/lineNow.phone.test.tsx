/**
 * LINE-NOW-M: Now and Rest as a phone's own engine lays them out, with the contents the drawing is measured with (its
 * measure.js: 27 of "now" without a hold, 13 of "rest") on five phones at normal text and at 130 percent. The numbers keep
 * to one line, nothing is cut, no gap is under its least, and there is one pause at most.
 */
import React from 'react';
import { Platform, StyleSheet, type TextStyle } from 'react-native';
import * as library from '@testing-library/react-native';
import { fireEvent, screen } from '@testing-library/react-native';
import { NOTE as SHORT, PHONES, type LinePhone } from '../../../../../testSupport/linePages';
import {
  FIVE, NONE, SCALES, clipOf, engineOf, exercise, follows, named, nothing, placed, seen, show, words, type Frame,
} from '../../../../../testSupport/lineOnPhone';
import { leftEdge } from '../lineRules';
import { LineNow } from '../LineNow';
import { LineRest } from '../LineRest';

jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_500Medium_Italic: 1, useFonts: () => [true] }));
let mockLead: string | undefined;
jest.mock('../lineWords', () => {
  const real = jest.requireActual('../lineWords');
  return { ...real, numbersLine: (n: { weight: number }) => (mockLead && n.weight !== 30 ? mockLead : real.numbersLine(n)) };
});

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

const now = (phone: LinePhone, scale: number, { name = 'Goblet Squat', weight = 35, reps = 10, lead, last, note, clip, sets = 3, exercises = 8 }: Now) => {
  mockLead = lead;
  const list = [exercise(name, weight, reps, sets > 1 ? 1 : 0, sets, note), ...Array.from({ length: exercises - 1 }, (_, i) => exercise(`Exercise ${i}`, 20, 10, 0, 3))];
  return show(library, phone, scale, <LineNow engine={engineOf(list, last ? (weight ? 30 : 0) : null)} at={{ exercise: 0, set: sets > 1 ? 1 : 0 }} onDone={nothing} onMore={nothing} zeros={NONE} clip={clipOf(clip)} />);
};
const rest = (phone: LinePhone, scale: number, { seconds = 41, name = 'Goblet Squat', weight = 35, reps = 10, clip, done = 2 }: Rest) => {
  mockLead = undefined;
  const list = [exercise(name, weight, reps, done, done + 1), ...Array.from({ length: 7 }, (_, i) => exercise(`Exercise ${i}`, 20, 10, 0, 3))];
  return show(library, phone, scale, <LineRest engine={engineOf(list, null, seconds)} at={{ exercise: 0, set: done }} last={{ exercise: 0, set: done - 1 }} onPick={nothing} onMore={nothing} zeros={NONE} clip={clipOf(clip)} />);
};

let clock = 1_800_000_000_000;
beforeEach(() => { jest.replaceProperty(Platform, 'OS', 'ios'); jest.spyOn(Date, 'now').mockImplementation(() => clock); });
afterEach(() => jest.restoreAllMocks());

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

  it.each(FIVE)('%s: a coach who writes a list gets four lines at least, and a tap opens it', async (phone) => {
    const list = 'Feet flat\nChest up\nKnees out\nSlow down\nFast up\nBreathe';
    const page = await now(phone, 1, { note: list, last: true });
    const cut = seen(page).at(-1)!;
    if (cut.text.replace(/\s/g, ' ') === list.replace(/\n/g, ' ')) return; // all of it, there is room
    expect([cut.lines >= 4, cut.text]).toEqual([true, expect.stringMatching(/^Feet flat\nChest up\nKnees out\nSlow[^]*\u2026 Read\u00a0all$/)]);
    clock += 1_000;
    await fireEvent.press(screen.getByTestId('line-coach'));
    expect(seen(placed(library, phone, 1)).at(-1)!.text).toBe(list);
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
      const page = placed(library, phone, scale);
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
