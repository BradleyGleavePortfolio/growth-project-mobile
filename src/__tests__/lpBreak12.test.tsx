/**
 * LOGGER-PREVIOUS-M: a person with a bar in the hands hits what they aim at and nothing else. In a set's row of the live
 * logger: under "As planned" the set is done, only the words "Previous 135 x 8" give last time's numbers, and the empty rest
 * gives nothing. Laid out by the phone's own engine at every width and text size, with the app's real icons. The finger is
 * given to the part drawn last under it, with its reach (hitSlop), its pointerEvents and its zIndex, as React Native's
 * betterHitTest (iPhone) and TouchTargetHelper (Android) do. The cases of btest/LS-1235-r2 are among these.
 */
import React from 'react';
import { Dimensions, ScrollView, StyleSheet } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { onPhone, type Part, type Placed } from '../testSupport/phoneScreen';

jest.mock('expo-font', () => ({ isLoaded: () => true }));
jest.mock('../services/api', () => ({ __esModule: true, default: { get: jest.fn(async () => ({ data: {} })) } }));

import { ExerciseCard, type ExerciseCardProps } from '../screens/client/active-workout-b12/ExerciseCard';
import { SupersetCard } from '../screens/client/active-workout-b12/SupersetCard';
import { makeStyles } from '../screens/client/active-workout-b12/styles';
import type { SessionSet } from '../screens/client/active-workout-b12/types';

jest.setTimeout(300000);
const colors = new Proxy({}, { get: () => '#101010' }) as never;
const realWindow = Dimensions.get('window');
afterEach(() => Dimensions.set({ window: realWindow }));
const SIZES = [320, 360, 375, 390, 440].flatMap((width) => [1, 1.12, 1.3, 1.35, 2, 2.35, 3.1].map((scale) => ({ width, scale })));
const EPS = 0.34; // a third of a point is one pixel of the phone
const [right, foot] = [(q: Placed) => q.x + q.width, (q: Placed) => q.y + q.height];
const todo = (weight: number, reps: number, more: Partial<SessionSet> = {}): SessionSet => ({ weight, reps, completed: false, ...more });

type Row = { sets: SessionSet[]; previous: SessionSet[]; at: number; open?: boolean; superset?: boolean; props?: Partial<ExerciseCardProps>; timed?: boolean };
const LATER: Row = { sets: [todo(135, 8), todo(140, 8)], previous: [todo(135, 8), todo(135, 8)], at: 1 };
const LONG: Row = { sets: [todo(1002.5, 12), todo(1002.5, 12)], previous: [todo(1000, 10), todo(1000, 10)], at: 1 };
const SHUT: Record<string, Row> = {
  'a later set': LATER,
  'long numbers': LONG,
  'long numbers of last time': { ...LONG, sets: [todo(100, 8), todo(100, 8)], previous: [todo(1002.5, 10), todo(1002.5, 10)] },
  'body weight': { sets: [todo(0, 12), todo(0, 12)], previous: [todo(0, 10), todo(0, 10)], at: 1, props: { bodyWeight: true } },
  'a timed set': { sets: [todo(20, 60), todo(20, 60)], previous: [todo(20, 45), todo(20, 45)], at: 1, timed: true },
  'a superset': { ...LATER, superset: true },
  'a card that is not in progress': { ...LATER, props: { active: false } },
  'the next set, as the page gives it': { ...LATER, at: 0, previous: [todo(130, 8), todo(135, 8)], props: { onRemoveSet: undefined } },
};
const OPEN: Record<string, Row> = {
  'an open set, the bin beside the line': { ...LATER, open: true },
  'an open set with long numbers': { ...LONG, open: true },
  'an open set of a superset': { ...LATER, open: true, superset: true },
};

/** One row on a phone of that size: its parts, and what a finger meets. */
async function draw({ width, scale }: { width: number; scale: number }, { sets, previous, at, open, superset, props, timed }: Row) {
  const phone = { width, height: 1600, fontScale: scale };
  Dimensions.set({ window: { width, height: 1600, scale: 3, fontScale: scale } });
  const [update, toggle] = [jest.fn(), jest.fn()];
  const card = (exIdx: number, name: string, more: Partial<ExerciseCardProps> = {}): ExerciseCardProps => ({
    exercise: { exerciseId: name, exerciseName: name, sets, ...(timed ? { unit: 'seconds' as const } : {}) }, exIdx, previous, colors, styles: makeStyles(colors),
    onUpdateSet: update, onToggleSetComplete: toggle, onAddSet: jest.fn(), onRemoveSet: jest.fn(), onRemoveExercise: jest.fn(), onOpenExerciseDetail: jest.fn(), ...more,
  });
  const view = await render(<ScrollView>{superset
    ? <SupersetCard cards={[card(0, 'Pull-up'), card(1, 'Push-up')]} letter="A" next={{ block: 0, exercise: 0, set: 0 }} active foldable={false} notStarted={false} onChangeRest={jest.fn()} />
    : <ExerciseCard {...card(0, 'Bench press', { active: true, ...props })} />}</ScrollView>);
  if (open) await act(async () => { fireEvent.press(view.getByTestId(`set-value-0-${at}`)); });
  const lay = () => onPhone([view.toJSON() as unknown as Part].flat(), phone);
  // The phone tells each part that asks (onLayout) where it stands in its parent, and draws again what changed by it.
  const told = lay();
  const asks: [(e: object) => void, number][] = [];
  const tell = (part: Part, from: number) => {
    const x = told.find((q) => q.part === part)?.x ?? from;
    if (part.type === 'View' && part.props.onLayout) asks.push([part.props.onLayout as (e: object) => void, x - from]);
    (part.children ?? []).forEach((c) => { if (typeof c !== 'string') tell(c, x); });
  };
  tell(told.find((q) => /ScrollView/.test(q.part.type))!.part, 0);
  await act(async () => { asks.forEach(([ask, x]) => ask({ nativeEvent: { layout: { x, y: 0, width: 0, height: 0 } } })); });
  const all = lay();
  const place = new Map(all.map((q) => [q.part, q]));
  const style = (part: Part) => (StyleSheet.flatten(part.props.style as object) ?? {}) as { zIndex?: number; pointerEvents?: string };
  /** The parts that can take a finger, the one drawn last at the end. */
  const drawn: Placed[] = [];
  const walk = (part: Part) => {
    const mode = part.props.pointerEvents ?? style(part).pointerEvents ?? 'auto';
    if (mode === 'none') return;
    if (mode !== 'box-none' && place.has(part)) drawn.push(place.get(part)!);
    if (part.type === 'Text') return;
    const inner = (part.children ?? []).filter((c): c is Part => typeof c !== 'string');
    [...inner].sort((a, b) => (style(a).zIndex ?? 0) - (style(b).zIndex ?? 0)).forEach(walk);
  };
  walk(all.find((q) => /ScrollView/.test(q.part.type))!.part);
  const under = (part: Part, top: Part): boolean => part === top || (top.children ?? []).some((c) => typeof c !== 'string' && under(part, c));
  const id = (name: string) => all.find((q) => q.part.props.testID === `${name}-0-${at}`);
  const [row, done, bin] = [id('set-row')!, id('set-done')!, id('remove-set')];
  const line = all.find((q) => /use previous set/i.test(String(q.part.props.accessibilityLabel)) && under(q.part, row.part))!;
  const words = all.filter((q) => q.part.type === 'Text' && (line?.part.children ?? []).includes(q.part));
  const numbers = [id('set-value'), id('set-weight'), id('set-reps')].filter((q): q is Placed => !!q);
  const NAMES: [string, Placed | undefined][] = [['done', done], ['bin', bin], ['previous', line], ...numbers.map((q): [string, Placed] => ['numbers', q])];
  const reach = new Map(all.map((q) => {
    const s = { top: 0, bottom: 0, left: 0, right: 0, ...(q.part.props.hitSlop as object | undefined) };
    return [q, [q.x - s.left, right(q) + s.right, q.y - s.top, foot(q) + s.bottom]];
  }));
  const inside = (q: Placed, x: number, y: number) => { const [l, r, t, b] = reach.get(q)!; return x >= l && x < r && y >= t && y < b; };
  const owner = new Map(drawn.map((q) => [q, NAMES.find(([, b]) => b && under(q.part, b.part))?.[0] ?? 'nothing']));
  const met = (x: number, y: number) => { for (let i = drawn.length - 1; i >= 0; i--) if (inside(drawn[i], x, y)) return drawn[i]; return null; };
  const finger = (x: number, y: number) => { const q = met(x, y); return q ? owner.get(q)! : 'nothing'; };
  /** What that finger does: the changes of the numbers, and the sets marked done. */
  const tap = async (x: number, y: number) => {
    const hit = NAMES.find(([name]) => name === finger(x, y))?.[1];
    if (hit) await act(async () => { fireEvent.press(view.getByLabelText(String(hit.part.props.accessibilityLabel))); });
    return { changed: update.mock.calls.length, done: toggle.mock.calls };
  };
  // The words and numbers of the line, and no less than 44 high.
  const [top, bottom] = [Math.min(...words.map((q) => q.y)), Math.max(...words.map(foot))];
  const half = Math.max(44, bottom - top) / 2;
  const hull = { left: Math.min(...words.map((q) => q.x)), right: Math.max(...words.map(right)), top: (top + bottom) / 2 - half, bottom: (top + bottom) / 2 + half };
  return { row, done, bin, line, words, numbers, hull, all, met, finger, tap, inside, unmount: view.unmount, under: done.y >= Math.max(...numbers.map(foot)) - EPS };
}
/** Every size; what is wrong at each, by name. */
async function everywhere(rows: Record<string, Row>, look: (d: Awaited<ReturnType<typeof draw>>) => string[]) {
  const bad: string[] = [];
  for (const [name, r] of Object.entries(rows)) for (const size of SIZES) {
    const d = await draw(size, r);
    bad.push(...look(d).map((b) => `${name}, ${size.width} wide at ${Math.round(size.scale * 100)}: ${b}`));
    await d.unmount(); // else each new size draws every page before it again
  }
  return bad;
}
const one = (name: string) => ({ [name]: { ...SHUT, ...OPEN }[name] });

describe('point 1: under "As planned" the set is marked done', () => {
  it.each(Object.keys(SHUT))('%s: each point from 1 to 6 below the pill', async (name) => {
    expect(await everywhere(one(name), ({ done, finger }) => [1, 2, 3, 4, 5, 5.9].flatMap((y) => [done.x + 1, done.x + done.width / 2, right(done) - 1]
      .filter((x) => finger(x, foot(done) + y) !== 'done').map((x) => `${y} below, ${Math.round(x - done.x)} from its left: ${finger(x, foot(done) + y)}`)))).toEqual([]);
  });
  it.each([320, 360, 375, 390, 440])('%s wide, text as shipped: the finger there marks set 2 done and changes no number', async (width) => {
    const { done, tap } = await draw({ width, scale: 1 }, LATER);
    expect(await tap(done.x + done.width / 2, foot(done) + 3)).toEqual({ changed: 0, done: [[0, 1]] });
  });
});

describe('point 2: only the words and numbers of "Previous" give last time\'s numbers', () => {
  it.each([[320, 2, false], [320, 3.1, false], [360, 3.1, false], [375, 3.1, false], [390, 3.1, false], [440, 3.1, false], [320, 2, true], [360, 3.1, true], [375, 3.1, true], [390, 3.1, true], [440, 3.1, true]])(
    '%s wide at %s, open %s: two lines from the left, and a finger beside them changes nothing', async (width, scale, open) => {
      const { row, bin, line, words, tap } = await draw({ width, scale }, { ...LATER, open });
      const most = Math.max(...words.map(right));
      expect({ below: words[1].y >= foot(words[0]), left: words[1].x - words[0].x, wide: Math.abs(line.width - most + words[0].x) < EPS }).toEqual({ below: true, left: 0, wide: true });
      expect((await tap(((bin && open ? bin.x : right(row)) + most) / 2, line.y + line.height / 2)).changed).toBe(0);
    });
  it.each(Object.keys({ ...SHUT, ...OPEN }))('%s: the words turn onto two lines only where one does not hold them', async (name) => {
    expect(await everywhere(one(name), ({ row, bin, words, hull }) => {
      const [needs, room] = [words[0].width + 6 + words[1].width, (bin ? bin.x : right(row) - 6) - hull.left];
      return words[1].y > words[0].y && needs < room * 0.96 ? [`${needs.toFixed(0)} in ${room.toFixed(0)}`] : [];
    })).toEqual([]);
  });
  it.each([320, 375])('%s wide: a finger on the words still gives them, one left of the words does not', async (width) => {
    const { hull, line, tap } = await draw({ width, scale: 1 }, LATER);
    expect((await tap(hull.left - 4, line.y + 22)).changed).toBe(0);
    expect((await tap(hull.left + 20, line.y + 22)).changed).toBe(2);
  });
});

it.each([[375, 1.12], [320, 1.3]])('point 3: 1002.5 x 12 planned, 1000 x 10 last time, %s wide at %s: one line, whole, inside the card', async (width, scale) => {
  const { row, words, all } = await draw({ width, scale }, LONG);
  const texts = all.filter((q) => q.part.type === 'Text' && q.y >= row.y && foot(q) <= foot(row) + EPS);
  expect(words[0].y).toBe(words[1].y);
  expect(words.map((q) => q.height < 13 * 1.21 * scale + 1)).toEqual([true, true]);
  expect(texts.filter((q) => q.x < row.x || right(q) > right(row) - 6 + EPS)).toEqual([]);
});

describe('point 4: 6 points between "As planned" and "Previous" where the pill stands under the numbers', () => {
  it.each(Object.keys({ ...SHUT, ...OPEN }))('%s: 6 there; beside the numbers nothing moves', async (name) => {
    expect(await everywhere(one(name), ({ done, line, numbers, under, bin }) => {
      const gap = line.y - (under ? foot(done) : Math.max(foot(done), ...numbers.map(foot)));
      const want = under || bin ? 6 : 0;
      // An open set is as it was: its 6 are rounded twice, to a third of a point each time.
      return Math.abs(gap - want) > (bin ? 2 * EPS : EPS) && !(bin && gap > want) ? [`${gap.toFixed(1)} with the pill ${under ? 'under' : 'beside'}`] : [];
    })).toEqual([]);
  });
  it('a row without "Previous" is as it was: no gap under its numbers', async () => {
    const { line, done, numbers, under } = await draw({ width: 375, scale: 1.35 }, { ...LATER, previous: LATER.sets });
    expect({ line, under, gap: Math.abs(done.y - foot(numbers[0])) < EPS }).toEqual({ line: undefined, under: true, gap: true });
  });
  it.each([[375, 1.35, true], [320, 1.12, true], [375, 1, false], [390, 1, false], [320, 1, false]])('%s wide at %s: under the numbers is %s', async (width, scale, under) => {
    expect((await draw({ width, scale }, LATER)).under).toBe(under);
  });
});

it('point 5: the spoken label names the set whose numbers are offered, after a swap too', async () => {
  const label = async (row: Row) => (await draw({ width: 390, scale: 1 }, row)).line.part.props.accessibilityLabel;
  expect(await label({ ...LATER, superset: true, at: 0, sets: [todo(140, 8, { round: 1 })] })).toBe('Pull-up, use previous set 1: 135 pounds, 8 reps');
  expect(await label({ ...LATER, superset: true })).toBe('Pull-up, use previous set 2: 135 pounds, 8 reps');
  expect(await label(LATER)).toBe('Use previous set 2: 135 pounds, 8 reps');
});

it('point 6: in a superset "Previous" begins where the numbers do', async () => {
  const { numbers, words } = await draw({ width: 390, scale: 1 }, { ...LATER, superset: true });
  expect(words[0].x).toBe(numbers[0].x);
});

describe('point 6: the part under the finger, over the whole row', () => {
  it.each(Object.keys({ ...SHUT, ...OPEN }))('%s: at five widths and seven text sizes', async (name) => {
    expect(await everywhere(one(name), ({ row, done, bin, numbers, hull, met, finger, inside, line }) => {
      const wrong = new Set<string>();
      for (let y = row.y + 0.5; y < foot(row); y += 3) for (let x = row.x + 0.5; x < right(row); x += 4) {
        const want = inside(done, x, y) ? 'done' : bin && inside(bin, x, y) ? 'bin' : numbers.some((q) => inside(q, x, y)) ? 'numbers'
          : x >= hull.left && x < hull.right && y >= hull.top && y < hull.bottom ? 'previous' : 'nothing';
        const [q, got] = [met(x, y), finger(x, y)];
        // A pixel of rounding at an edge is no fault.
        const edge = [hull.left, hull.right].some((e) => Math.abs(e - x) < 0.7) || [hull.top, hull.bottom].some((e) => Math.abs(e - y) < 0.7);
        if (got !== want && !edge) wrong.add(`${got} where ${want} is drawn`);
        // The empty rest of the line is the row itself: no wrapper lies over it.
        if (!bin && want === 'nothing' && y > line.y && y < foot(line) && q !== row) wrong.add('a part without a name lies over the row');
      }
      return [...wrong];
    })).toEqual([]);
  });
});

it.each([375, 390])('point 7: %s wide, text as shipped: every part stands where it stood', async (width) => {
  const found: Record<string, string> = {};
  for (const [name, r] of Object.entries({ shut: LATER, open: { ...LATER, open: true } })) {
    const { row, done, bin, numbers, words } = await draw({ width, scale: 1 }, r);
    const at = (q?: Placed) => (q ? [q.x - row.x, q.y - row.y, q.width, q.height].map((n) => Math.round(n * 10) / 10).join(' ') : '-');
    found[name] = [row, done, bin, ...numbers, ...words].map(at).join(' | ');
  }
  expect(found).toEqual(PLACES[width]);
});
/** Measured on phone main 2f16c14b, before the change: the row, the pill, the bin, the numbers, "Previous" and its numbers. */
const PLACES: Record<number, Record<string, string>> = {
  375: {
    shut: '0 0 315 96 | 215 4 94 44 | - | 62 4 89 44 | 56 62 54 16 | 116 62 50 16',
    open: '0 0 315 102 | 215 4 94 44 | 265 54 44 44 | 62 4 42 44 | 141 4 28 44 | 56 68 54 16 | 116 68 50 16',
  },
  390: {
    shut: '0 0 330 96 | 230 4 94 44 | - | 62 4 89 44 | 56 62 54 16 | 116 62 50 16',
    open: '0 0 330 102 | 230 4 94 44 | 280 54 44 44 | 62 4 42 44 | 141 4 28 44 | 56 68 54 16 | 116 68 50 16',
  },
};
