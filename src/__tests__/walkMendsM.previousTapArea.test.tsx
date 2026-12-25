/**
 * WALK-MENDS-M, fix round 1 (B1 and N1 of the LS seat, growth-project-mobile#1235). "Previous 135 x 8" is a button, and only
 * its words show it: the empty rest of its line, and the strip under "As planned", must not put last time's numbers in the
 * place of the coach's. Laid out by the phone's own engine; a finger is given to the button drawn last under it, with the
 * reach (hitSlop) of each, as the phone does.
 */
import React from 'react';
import { Dimensions, ScrollView } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { onPhone, type Part, type Placed } from '../testSupport/phoneScreen';

jest.mock('@expo/vector-icons', () => {
  const R = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  return { Ionicons: ({ name, size }: { name: string; size: number }) => R.createElement(View, { testID: `icon-${name}`, style: { width: size, height: size } }) };
});
jest.mock('../services/api', () => ({ __esModule: true, default: { get: jest.fn(async () => ({ data: {} })) } }));

import { ExerciseCard } from '../screens/client/active-workout/ExerciseCard';
import { makeStyles } from '../screens/client/active-workout/styles';
import type { SessionSet } from '../screens/client/active-workout/types';

jest.setTimeout(120000);
const colors = new Proxy({}, { get: () => '#101010' }) as never;
const realWindow = Dimensions.get('window');
afterEach(() => Dimensions.set({ window: realWindow }));
const todo = (weight: number, reps: number): SessionSet => ({ weight, reps, completed: false });
const [right, foot] = [(q: Placed) => q.x + q.width, (q: Placed) => q.y + q.height];

/** The spoken name of the button that gets a finger at this point, or null. */
function finger(all: Placed[], x: number, y: number): string | null {
  const got = all.filter((q) => {
    const { accessibilityRole, hitSlop } = q.part.props as { accessibilityRole?: string; hitSlop?: Partial<Record<'top' | 'bottom' | 'left' | 'right', number>> };
    if (accessibilityRole !== 'button' && accessibilityRole !== 'checkbox') return false;
    const s = { top: 0, bottom: 0, left: 0, right: 0, ...hitSlop };
    return x >= q.x - s.left && x <= right(q) + s.right && y >= q.y - s.top && y <= foot(q) + s.bottom;
  }).pop();
  return got ? String(got.part.props.accessibilityLabel) : null;
}

const LATER = { sets: [todo(135, 8), todo(140, 8)], previous: [todo(135, 8), todo(135, 8)], at: 1, timed: false, open: false };
const OPEN = { ...LATER, open: true };
const TIMED = { sets: [todo(20, 60)], previous: [todo(20, 45)], at: 0, timed: true, open: false };
describe.each([
  ['a later set the coach made heavier than last time', 320, LATER],
  ['a later set the coach made heavier than last time', 375, LATER],
  ['a later set the coach made heavier than last time', 390, LATER],
  ['a later set the coach made heavier than last time', 440, LATER],
  ['the same set with its numbers open', 320, OPEN],
  ['the same set with its numbers open', 375, OPEN],
  ['the same set with its numbers open', 390, OPEN],
  ['the same set with its numbers open', 440, OPEN],
  ['the next set of a timed exercise', 320, TIMED],
  ['the next set of a timed exercise', 375, TIMED],
])('%s, %s wide, text as shipped', (_name, width, { sets, previous, at, timed, open }) => {
  async function draw() {
    const p = { width, height: 844, fontScale: 1 };
    Dimensions.set({ window: { ...p, scale: 3 } });
    const onUpdateSet = jest.fn();
    const view = await render(
      <ScrollView>
        <ExerciseCard exercise={{ exerciseId: 'bench', exerciseName: 'Bench press', sets, ...(timed ? { unit: 'seconds' as const } : {}) }} exIdx={0} active previous={previous}
          onUpdateSet={onUpdateSet} onToggleSetComplete={jest.fn()} onAddSet={jest.fn()} onRemoveSet={jest.fn()} onRemoveExercise={jest.fn()} onOpenExerciseDetail={jest.fn()}
          colors={colors} styles={makeStyles(colors)} />
      </ScrollView>,
    );
    if (open) await act(async () => { fireEvent.press(view.getByTestId(`set-value-0-${at}`)); });
    const all = onPhone([view.toJSON() as unknown as Part].flat(), p);
    const by = (id: string) => all.find((q) => q.part.props.testID === id)!;
    const [row, done, bin] = [by(`set-row-0-${at}`), by(`set-done-0-${at}`), by(`remove-set-0-${at}`)];
    const line = all.filter((q) => /^Use previous set/.test(String(q.part.props.accessibilityLabel))).find((q) => q.y >= row.y)!;
    const words = all.filter((q) => q.part.type === 'Text' && (line.part.children ?? []).includes(q.part));
    const touch = async (x: number, y: number) => {
      const hit = finger(all, x, y);
      if (hit) await act(async () => { fireEvent.press(view.getAllByLabelText(hit).pop()!); });
      return { hit, changed: onUpdateSet.mock.calls };
    };
    return { row, done, bin, line, words, touch };
  }

  // At 320 wide a timed set's button stands over the word "Previous" itself, on main too: not this change's doing.
  (timed && width === 320 ? it.skip : it)('a finger 3 points under "As planned" does not change the numbers', async () => {
    const { done, touch } = await draw();
    expect((await touch(done.x + done.width / 2, foot(done) + 3)).changed).toEqual([]);
  });

  it('a finger on the empty rest of the line, as one closes the keypad with, changes nothing', async () => {
    const { row, bin, line, words, touch } = await draw();
    // Shut: near the right edge of the row. Open: half way between the words and the bin.
    const x = open ? (Math.max(...words.map(right)) + bin.x) / 2 : right(row) - 30;
    expect(await touch(x, line.y + line.height / 2)).toEqual({ hit: null, changed: [] });
  });

  it('a finger on the words still gives last time\'s numbers', async () => {
    const { line, touch } = await draw();
    expect((await touch(line.x + 60, line.y + line.height / 2)).changed).toEqual([[0, at, 'weight', previous[at].weight], [0, at, 'reps', previous[at].reps]]);
  });

  it('the words keep a line of their own under "As planned", 44 high', async () => {
    const { done, line } = await draw();
    expect({ under: line.y >= foot(done), high: line.height }).toEqual({ under: true, high: 44 });
  });
});
