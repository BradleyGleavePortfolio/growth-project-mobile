/**
 * LINE-PAIR-M: two exercises back to back, and a hold, as a phone's own engine lays them out, with the contents the drawing is
 * measured with (its measure.js: 7 of "pair", the 4 holds of "now") on five phones at normal text and at 130 percent. The gold
 * line runs from the top of the first name to the foot of the second, and nothing moves while the seconds count down.
 */
import React from 'react';
import { Platform, StyleSheet, type TextStyle } from 'react-native';
import * as library from '@testing-library/react-native';
import { fireEvent, screen } from '@testing-library/react-native';
import { NOTE, PHONES, type LinePhone } from '../../../../../testSupport/linePages';
import { FIVE, NONE, SCALES, clipOf, engineOf, exercise, follows, named, nothing, placed, seen, show, words, type Frame } from '../../../../../testSupport/lineOnPhone';
import type { SessionExercise } from '../../types';
import { LineNow } from '../LineNow';
import { LinePair } from '../LinePair';
import { gap } from '../lineRules';
import type { Hold } from '../useHold';

jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_500Medium_Italic: 1, useFonts: () => [true] }));

const SLOW = 'Slow on the way down.';
const PRESS = 'Smith Machine Incline Bench Press';
/** LO's note, of 89 letters. */
const EIGHTY_NINE = 'Keep your chest up, drive through the heels, and stop if your lower back starts to round.';
type Lift = readonly [name: string, weight: number, reps: number];
interface Pair { first?: Lift; second?: Lift; clip?: Frame; note?: string; last?: boolean; /** The second one is lit. */ lit?: 1; hold?: Hold }
const FIRST: Lift = ['Dumbbell Row', 40, 10];
const PUSH: Lift = ['Push-up', 0, 8];
/** measure.js, line 22 and 23. */
const PAIR: Pair[] = [
  { second: ['Goblet Squat', 35, 10] }, { second: ['Single-Arm Dumbbell Row on Bench', 40, 10], first: [PRESS, 225, 12] },
  { second: ['Chest Supported Dumbbell Row', 40, 10], first: ["World's Greatest Stretch", 0, 5] },
  { second: ['Chest Supported Row', 40, 10], first: ['Dumbbell Bench Press', 40, 10] },
  { second: ['Dumbbell Shoulder Press', 25, 10], first: ['Lat Pulldown', 90, 10] }, { clip: 'wide' }, { clip: 'square' },
];
/** What the drawing does not have, and a phone does. */
const MORE: Pair[] = [
  { clip: null }, { clip: null, first: [PRESS, 225, 12], second: [PRESS, 225, 12] }, { last: true }, { last: true, clip: null }, { last: true, clip: 'square' },
  { note: SLOW }, { note: SLOW, clip: 'wide', last: true }, { note: SLOW, clip: null }, { note: NOTE }, { note: NOTE, clip: null, last: true },
  { lit: 1 }, { lit: 1, note: SLOW, clip: 'wide' }, { lit: 1, clip: null },
];
/** The phone tells the page where it put the two that the gold line joins. */
const told = async (phone: LinePhone, scale: number) => {
  const page = placed(library, phone, scale);
  const content = page[page.indexOf(named(page, 'line-middle')[0]) + 1];
  for (const id of ['line-tie-name', 'line-tie-then']) {
    const [one] = named(page, id);
    if (one) await fireEvent(screen.getByTestId(id), 'layout', { nativeEvent: { layout: { y: one.y - content.y, height: one.height } } });
  }
  return placed(library, phone, scale);
};
const pair = async (phone: LinePhone, scale: number, { first = FIRST, second = PUSH, clip, note, last, lit, hold }: Pair) => {
  const both = [exercise(...first, lit ? 1 : 0, 3, lit ? undefined : note), exercise(...second, 0, 3, lit ? note : undefined)].map((e): SessionExercise => ({ ...e, superset: 0 }));
  if (hold) both[0].unit = 'seconds';
  const list = [...both, ...Array.from({ length: 6 }, (_, i) => exercise(`Exercise ${i}`, 20, 10, 0, 3))];
  await show(library, phone, scale, <LinePair engine={engineOf(list, last ? (first[1] ? 30 : 0) : null)} at={{ exercise: lit ?? 0, set: 0 }} onDone={nothing} onMore={nothing} zeros={NONE} clip={clipOf(clip)} hold={hold} />);
  return told(phone, scale);
};
/** The empty part in front of a figure, 0 to 9 (lineRules; held to the font's own file by lineRules' test). */
const BEFORE = [0.04, 0.083, 0.058, 0.077, 0.04, 0.072, 0.058, 0.07, 0.045, 0.052];
/** measure.js, line 20: the four holds. */
const HOLDS = [{ name: 'Side Plank', seconds: 30, note: SLOW }, { name: 'Dead Hang', seconds: 120, clip: null }, { name: 'L-Sit', seconds: 5, clip: null }, { name: PRESS, seconds: 45, clip: null, note: NOTE.slice(0, 137) }] as const;
/** A hold of a minute or more counts as a clock. */
const saysOf = (total: number, left: number) => (total < 60 ? String(left) : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);
const still = (total: number, left: number | null): Hold => ({ total, left, start: nothing, end: () => 1 });
const plank = (phone: LinePhone, scale: number, { name, seconds, note, clip }: { name: string; seconds: number; note?: string; clip?: null }, left: number | null) => show(
  library, phone, scale,
  <LineNow engine={engineOf([{ ...exercise(name, 0, seconds, 1, 3, note), unit: 'seconds' }], null)} at={{ exercise: 0, set: 1 }} onDone={nothing} onMore={nothing} zeros={NONE} clip={clipOf(clip)} hold={still(seconds, left)} />,
);

/** How high the keyboard is: measure.js estimates it. */
const KEYBOARD: Record<LinePhone, number> = { MEDIUM: 336, LARGE: 346, '360x780': 300, '375x667': 260, '412x915': 320 };

let clock = 1_800_000_000_000;
beforeEach(() => { jest.replaceProperty(Platform, 'OS', 'ios'); jest.spyOn(Date, 'now').mockImplementation(() => clock); });
afterEach(() => jest.restoreAllMocks());

/** The room between the numbers of a group is measured to the green line; a pair has one thing more under the group. */
const inGroup = (page: ReturnType<typeof placed>) => {
  const ink = seen(page);
  const from = named(page, 'line-clip').length;
  const large = ink.filter(({ kind }) => kind === 'large').length;
  return { from, to: from + 1 + (large || 1) + (ink.some(({ text }) => text.startsWith('Last time')) ? 1 : 0) };
};

describe.each(FIVE)('%s', (phone) => {
  const [W, , top] = PHONES[phone];

  it.each(SCALES)('Pair holds with the 7 contents of the drawing and with 13 more at text size %s', async (scale) => {
    expect(PAIR).toHaveLength(7);
    for (const what of [...PAIR, ...MORE]) {
      const page = await pair(phone, scale, what);
      const said = `${phone} ${scale} ${JSON.stringify(what).slice(0, 110)}`;
      const { rows, scrolls } = follows(phone, page, said, inGroup(page));
      // The drawing itself moves here and nowhere else, by 28 and by 46: the smallest phone, large text, the two longest pairs.
      // It has none without a clip; there it is the longest name twice.
      expect([said, scrolls]).toEqual([said, phone === '375x667' && scale === 1.3 && [PAIR[1], PAIR[2], MORE[1]].includes(what)]);
      const drawn = PAIR.includes(what);
      const then = rows.find(({ text }) => text.startsWith('Then '));
      const [tie] = named(page, 'line-tie');
      expect([said, !!then, !!tie]).toEqual([said, !what.lit, !what.lit]);
      if (then && tie) {
        const name = rows.find(({ text }) => text === (what.first ?? FIRST)[0])!;
        const foot = then.bottom - 0.281 * then.size; // the foot of its letters, without the tail of a g
        expect([said, tie.x, tie.width, tie.height >= 80]).toEqual([said, 11, 2, true]);
        expect([said, Math.abs(tie.y - name.top) < 1.5, Math.abs(tie.y + tie.height - foot) < 1.5]).toEqual([said, true, true]);
        // 0.8 of a gap over it, and never larger than the exercise that is lit.
        const over = then.top - rows[rows.indexOf(then) - 1].bottom;
        expect([said, over <= 0.8 * gap(W) + 1.5]).toEqual([said, true]);
        const lit = rows.find(({ kind }) => kind === 'lit' || kind === 'large')!;
        expect([said, then.size <= name.size, then.size <= Math.max(26, lit.size / 1.4)]).toEqual([said, true, true]);
      }
      if (drawn) { // the clip begins where it does on Now
        const now = await show(library, phone, scale, <LineNow engine={engineOf([exercise(...(what.first ?? FIRST), 0, 3)], null)} at={{ exercise: 0, set: 0 }} onDone={nothing} onMore={nothing} zeros={NONE} clip={clipOf(what.clip)} />);
        expect(named(page, 'line-clip')[0].y).toBeCloseTo(named(now, 'line-clip')[0].y, 1);
        expect(named(page, 'line-clip')[0].y).toBeCloseTo(top + 48 + (W === 440 ? 16 : named(now, 'line-clip')[0].y - top - 48), 0);
      }
      await screen.unmount();
    }
  }, 600_000);

  it.each(SCALES)('the four holds stand as drawn at text size %s, and nothing moves from "Start" to the last second', async (scale) => {
    for (const what of HOLDS) {
      const said = `${phone} ${scale} ${what.name}`;
      const page = await plank(phone, scale, what, null);
      const before = follows(phone, page, said, inGroup(page));
      expect([said, words(named(page, 'line-button')[0].part), named(page, 'line-mark').length]).toEqual([said, 'Start', 1]);
      const [box] = named(page, 'line-reps');
      const spot = (at: ReturnType<typeof placed>) => seen(at).filter(({ text }) => !/^[\d:]+$|^(sec|min)$/.test(text)).map(({ text, top: y, left }) => [text, Math.round(y), Math.round(left)]);
      const figure = (at: ReturnType<typeof placed>) => {
        const one = at.find((part) => part.part.type === 'Text' && /^[\d:]+$/.test(words(part.part)))!;
        const { fontSize } = StyleSheet.flatten(one.part.props.style as TextStyle) as { fontSize: number };
        // A large number is where its own first figure meets the margin; while it counts it is where a 0 does, so none passes it.
        const at0 = 'clip' in what && page !== at ? 24 - 0.04 * fontSize : 'clip' in what ? 24 - BEFORE[Number(saysOf(what.seconds, what.seconds)[0])] * fontSize : undefined;
        return [words(one.part), at0 === undefined ? Math.round(one.x) : Math.abs(one.x - at0) < 0.6, Math.round(one.y), fontSize];
      };
      const [, ...stands] = figure(page);
      await screen.unmount();
      for (const left of [what.seconds, 1, 0]) {
        const counts = await plank(phone, scale, what, left);
        expect([said, words(named(counts, 'line-button')[0].part), named(counts, 'line-mark').length]).toEqual([said, 'Done', 0]);
        expect([said, spot(counts)]).toEqual([said, spot(page)]);
        expect([said, figure(counts)]).toEqual([said, [saysOf(what.seconds, left), ...stands]]);
        const unit = counts.find((part) => part.part.type === 'Text' && /^(sec|min)$/.test(words(part.part)))!;
        expect([said, unit.x + unit.width <= W - 24 + 12.5]).toEqual([said, true]);
        await screen.unmount();
      }
      // The one long sentence that says when to stop is never cut: on the smallest phone it may be scrolled to.
      expect([said, before.scrolls, box.height >= 48]).toEqual([said, phone === '375x667' && scale === 1.3 && what.name === PRESS, true]);
    }
  }, 600_000);

  it.each(SCALES)('typing at text size %s: the exercise and its two fields stand over the keyboard, what comes next steps aside', async (scale) => {
    for (const what of [{ last: true }, PAIR[1]]) {
      await pair(phone, scale, what);
      clock += 1_000;
      await fireEvent.press(screen.getByTestId('line-reps'));
      const [, high] = PHONES[phone];
      const middle = high - top - 48 - 60 - 12 - KEYBOARD[phone];
      await fireEvent(screen.getByTestId('line-middle'), 'layout', { nativeEvent: { layout: { height: middle } } });
      const page = placed(library, phone, scale);
      expect([named(page, 'line-weight-field').length, named(page, 'line-reps-field').length, named(page, 'line-tie').length, named(page, 'line-fade').length]).toEqual([1, 1, 0, 0]);
      expect(seen(page).some(({ text }) => text.startsWith('Then '))).toBe(false);
      await screen.unmount();
    }
  });

  it.each(SCALES)('a hold in a pair without a clip, text size %s: none of its seconds reaches the gold line', async (scale) => {
    for (const total of [12, 30, 45, 120]) {
      for (const left of [total, 20, 9, 7, 3, 1, 0].filter((one) => one <= total)) {
        const page = await pair(phone, scale, { first: ['Side Plank', 0, total], clip: null, hold: still(total, left) });
        const large = seen(page).find(({ text }) => text === saysOf(total, left))!;
        const [tie] = named(page, 'line-tie');
        const inked = large.left + BEFORE[Number(saysOf(total, left)[0])] * large.size;
        expect([scale, total, left, inked >= 24 - 0.6, inked - tie.x - tie.width > 10]).toEqual([scale, total, left, true, true]);
        await screen.unmount();
      }
    }
  });

  it("the coach's words stand there while the clip still fills its frame, and go when it would not", async () => {
    const wide = phone === '412x915' || phone === '360x780' ? 1.3 : null;
    if (!wide) return;
    const page = await pair(phone, wide, { note: EIGHTY_NINE, clip: 'wide' });
    const [clip] = named(page, 'line-clip');
    const [W] = PHONES[phone];
    expect([phone, seen(page).some(({ text }) => text === EIGHTY_NINE), clip.height >= ((W - 48) * 9) / 16 - 0.6]).toEqual([phone, phone === '412x915', true]);
  });

  it('a hold that is lit in a pair keeps the second under it, and a note with no room opens at a tap on the name', async () => {
    const hold = await pair(phone, 1, { first: ['Side Plank', 0, 30], hold: still(30, 12) });
    follows(phone, hold, `${phone} hold in a pair`, inGroup(hold));
    expect([named(hold, 'line-tie').length, seen(hold).some(({ text }) => text === '12')]).toEqual([1, true]);
    await screen.unmount();
    clock += 1_000;
    const closed = await pair(phone, 1.3, { note: `${NOTE} ${NOTE}`, clip: 'square', last: true });
    expect(seen(closed).some(({ text }) => text.startsWith('Keep your'))).toBe(false);
    expect(named(closed, 'line-name')[0].height).toBeGreaterThan(20);
    await fireEvent.press(screen.getByTestId('line-name'));
    const opened = await told(phone, 1.3);
    expect(seen(opened).find(({ text }) => text.startsWith('Keep your'))!.text).toBe(`${NOTE} ${NOTE}`);
    expect([named(opened, 'line-fade').length, named(opened, 'line-tie').length]).toEqual([1, 1]);
  });

  it("the gold line goes with the first name when the coach's words open and close, before the phone has told where it put them", async () => {
    // The two as the phone put them: a long note pushes the second one under the button, where nobody sees it yet.
    const off = (page: ReturnType<typeof placed>) => {
      const [[tie], [name], [then]] = ['line-tie', 'line-tie-name', 'line-tie-then'].map((id) => named(page, id));
      const { fontSize } = StyleSheet.flatten(page[page.indexOf(then) + 1].part.props.style as TextStyle) as { fontSize: number };
      return [tie.y - name.y, tie.y + tie.height - (then.y + then.height - 0.274 * fontSize)].map((far) => Math.abs(far) < 1.5);
    };
    const nameAt = (page: ReturnType<typeof placed>) => named(page, 'line-tie-name')[0].y;
    const closed = await pair(phone, 1.3, { note: `${NOTE} ${NOTE}`, clip: 'square' });
    expect(off(closed)).toEqual([true, true]);
    for (const way of ['open', 'close']) {
      const before = nameAt(placed(library, phone, 1.3));
      clock += 1_000;
      await fireEvent.press(screen.getByTestId('line-name'));
      const page = placed(library, phone, 1.3);
      expect([way, Math.abs(nameAt(page) - before) > 40, ...off(page)]).toEqual([way, true, true, true]);
      expect([way, ...off(await told(phone, 1.3))]).toEqual([way, true, true]);
    }
  });
});
