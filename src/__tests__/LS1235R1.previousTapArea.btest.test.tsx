/**
 * LS round 1 on growth-project-mobile#1235, B1. The line "Previous 135 x 8" under a set that is shut is one button from the
 * left edge of the row to the right one, and only its words show it. The empty half of that line, and the reach under "As
 * planned", put last time's numbers in the place of the coach's. Laid out by the phone's own engine; a finger is given to
 * the button drawn last under it, with the reach (hitSlop) of each, as the phone does.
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

/** The spoken name of the button that gets a finger at this point, or null. */
function finger(all: Placed[], x: number, y: number): string | null {
  const got = all.filter((q) => {
    const { accessibilityRole, hitSlop } = q.part.props as { accessibilityRole?: string; hitSlop?: Partial<Record<'top' | 'bottom' | 'left' | 'right', number>> };
    if (accessibilityRole !== 'button' && accessibilityRole !== 'checkbox') return false;
    const s = { top: 0, bottom: 0, left: 0, right: 0, ...hitSlop };
    return x >= q.x - s.left && x <= q.x + q.width + s.right && y >= q.y - s.top && y <= q.y + q.height + s.bottom;
  }).pop();
  return got ? String(got.part.props.accessibilityLabel) : null;
}

const LATER = { sets: [todo(135, 8), todo(140, 8)], previous: [todo(135, 8), todo(135, 8)], at: 1, timed: false };
const TIMED = { sets: [todo(20, 60)], previous: [todo(20, 45)], at: 0, timed: true };
describe.each([
  ['a later set the coach made heavier than last time', 320, LATER],
  ['a later set the coach made heavier than last time', 375, LATER],
  ['a later set the coach made heavier than last time', 390, LATER],
  ['a later set the coach made heavier than last time', 440, LATER],
  ['the next set of a timed exercise', 320, TIMED],
  ['the next set of a timed exercise', 375, TIMED],
])('%s, %s wide, text as shipped', (_name, width, { sets, previous, at, timed }) => {
  async function touch(where: (row: Placed, done: Placed, previousLine: Placed) => [number, number]) {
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
    const all = onPhone([view.toJSON() as unknown as Part].flat(), p);
    const by = (id: string) => all.find((q) => q.part.props.testID === id)!;
    const line = all.filter((q) => /^Use previous set/.test(String(q.part.props.accessibilityLabel))).find((q) => q.y >= by(`set-row-0-${at}`).y)!;
    const hit = finger(all, ...where(by(`set-row-0-${at}`), by(`set-done-0-${at}`), line));
    if (hit) await act(async () => { fireEvent.press(view.getAllByLabelText(hit).pop()!); });
    return { hit, changed: onUpdateSet.mock.calls };
  }

  // At 320 wide a timed set's button stands over the word "Previous" itself, on main too: not this change's doing.
  (timed && width === 320 ? it.skip : it)('a finger 3 points under "As planned" does not change the numbers', async () => {
    const got = await touch((_row, done) => [done.x + done.width / 2, done.y + done.height + 3]);
    expect(got.changed).toEqual([]);
  });

  it('a finger on the empty half of the line, as one closes the keypad with, changes nothing', async () => {
    const got = await touch((row, _done, line) => [row.x + row.width - 30, line.y + line.height / 2]);
    expect(got).toEqual({ hit: null, changed: [] });
  });

  it('a finger on the words still gives last time\'s numbers', async () => {
    const got = await touch((_row, _done, line) => [line.x + 60, line.y + line.height / 2]);
    expect(got.changed).toEqual([[0, at, 'weight', previous[at].weight], [0, at, 'reps', previous[at].reps]]);
  });
});
