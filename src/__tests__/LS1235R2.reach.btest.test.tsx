/**
 * LS round 2 on growth-project-mobile#1235. The line of "Previous 130 x 8" is as wide as the row, and only its words are a
 * button. What stands over the 6 points of reach under "As planned" (SetLogger.tsx, hitSlop) must hand them on, as on main:
 * a finger there marks the set done. And where the text is so large that the words stand on two lines, the empty rest beside
 * them must not put last time's numbers in the place of the coach's. Laid out by the phone's own engine; a finger is given
 * to the part drawn last under it, button or not, as RCTViewComponentView.mm (betterHitTest) and TouchTargetHelper.kt do.
 */
import React from 'react';
import { Dimensions, ScrollView, StyleSheet } from 'react-native';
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

/** The spoken name of the button that answers a finger at this point, or null. */
function finger(all: Placed[], x: number, y: number): string | null {
  const place = new Map(all.map((q) => [q.part, q]));
  const go = (part: Part | string): Part[] | null => {
    if (typeof part === 'string') return null;
    const q = place.get(part);
    const style = (StyleSheet.flatten(part.props.style as object) ?? {}) as Record<string, unknown>;
    const mode = (part.props.pointerEvents ?? style.pointerEvents ?? 'auto') as string;
    if (mode === 'none') return null;
    const reach = { top: 0, bottom: 0, left: 0, right: 0, ...(part.props.hitSlop as object | undefined) };
    const inside = !!q && x >= q.x - reach.left && x < right(q) + reach.right && y >= q.y - reach.top && y < foot(q) + reach.bottom;
    if (part.type !== 'Text') for (const child of [...(part.children ?? [])].reverse()) { const got = go(child); if (got) return [...got, part]; }
    return inside && mode !== 'box-none' ? [part] : null;
  };
  const touched = go(all.find((q) => /ScrollView/.test(q.part.type))!.part) ?? [];
  const button = touched.find((part) => part.props.accessibilityRole === 'button' || part.props.accessibilityRole === 'checkbox');
  return button ? String(button.props.accessibilityLabel) : null;
}

const LATER = { sets: [todo(135, 8), todo(140, 8)], previous: [todo(135, 8), todo(135, 8)], at: 1, timed: false };
const TIMED = { sets: [todo(20, 60)], previous: [todo(20, 45)], at: 0, timed: true };
async function draw(width: number, fontScale: number, { sets, previous, at, timed }: typeof LATER) {
  const p = { width, height: 1600, fontScale };
  Dimensions.set({ window: { ...p, scale: 3 } });
  const [update, toggle] = [jest.fn(), jest.fn()];
  const view = await render(
    <ScrollView>
      <ExerciseCard exercise={{ exerciseId: 'bench', exerciseName: 'Bench press', sets, ...(timed ? { unit: 'seconds' as const } : {}) }} exIdx={0} active previous={previous}
        onUpdateSet={update} onToggleSetComplete={toggle} onAddSet={jest.fn()} onRemoveSet={jest.fn()} onRemoveExercise={jest.fn()} onOpenExerciseDetail={jest.fn()}
        colors={colors} styles={makeStyles(colors)} />
    </ScrollView>,
  );
  const all = onPhone([view.toJSON() as unknown as Part].flat(), p);
  const row = all.find((q) => q.part.props.testID === `set-row-0-${at}`)!;
  const done = all.find((q) => q.part.props.testID === `set-done-0-${at}`)!;
  const line = all.filter((q) => /^Use previous set/.test(String(q.part.props.accessibilityLabel))).find((q) => q.y >= row.y)!;
  const words = all.filter((q) => q.part.type === 'Text' && (line.part.children ?? []).includes(q.part));
  const touch = async (x: number, y: number) => {
    const hit = finger(all, x, y);
    if (hit) await act(async () => { fireEvent.press(view.getAllByLabelText(hit).pop()!); });
    return { changed: update.mock.calls, done: toggle.mock.calls };
  };
  return { row, done, line, words, touch };
}

describe('the reach under "As planned", text as shipped', () => {
  it.each([[320, LATER], [375, LATER], [390, LATER], [440, LATER], [375, TIMED]] as const)('%s wide: a finger 3 points under the button marks the set done, as on main', async (width, c) => {
    const { done, touch } = await draw(width, 1, c as typeof LATER);
    expect(await touch(done.x + done.width / 2, foot(done) + 3)).toEqual({ changed: [], done: [[0, c.at]] });
  });
});

describe('the words on two lines', () => {
  it.each([[320, 2], [375, 3.1], [390, 3.1], [440, 3.1]])('%s wide, text at %s: a finger on the empty rest beside them changes nothing', async (width, scale) => {
    const { row, line, words, touch } = await draw(width, scale, LATER);
    expect(words[1].y).toBeGreaterThan(words[0].y);
    expect(right(row) - 12).toBeGreaterThan(Math.max(...words.map(right)) + 12);
    expect((await touch(right(row) - 12, line.y + line.height / 2)).changed).toEqual([]);
  });
});
