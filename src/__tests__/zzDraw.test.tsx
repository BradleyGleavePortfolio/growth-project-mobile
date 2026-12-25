/**
 * WALK-MENDS-M: what the first walk on the simulated iPhone showed and no web picture shows, laid out by the phone's own
 * layout engine (testSupport/phoneScreen.ts). A browser gives a button that may grow in a column no free height, and it
 * draws a number that is wider than its field; an iPhone does neither.
 */
import React from 'react';
import { Dimensions, ScrollView, StyleSheet } from 'react-native';
import { act, fireEvent, render, type RenderResult } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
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
import FoodSearchModal from '../components/log/FoodSearchModal';
import { QuantityPickerContent } from '../components/log/QuantityPickerModal';
import { lightTokens as sc } from '../theme/tokens';

jest.setTimeout(300000);
const colors = new Proxy({}, { get: () => '#101010' }) as never;
const EPS = 0.34; // a third of a point is one pixel of the phone
type Phone = { width: number; height: number; fontScale: number; insets?: { top: number; bottom: number; left: number; right: number } };
const GLASS = [{ width: 320, height: 568 }, { width: 375, height: 667 }, { width: 390, height: 844 }, { width: 440, height: 956 }];
// The sizes an iPhone hands out: as shipped, the last of the ordinary ones, and two of the accessibility ones, the last too.
const TEXT = [1, 1.353, 2.143, 3.571];
const PHONES: Phone[] = GLASS.flatMap((g) => TEXT.map((fontScale) => ({ ...g, fontScale })));
const named = (p: Phone): [string, Phone] => [`${p.width} wide, text at ${Math.round(p.fontScale * 100)} percent`, p];
const realWindow = Dimensions.get('window');
const setPhone = (p: Phone) => Dimensions.set({ window: { width: p.width, height: p.height, scale: 3, fontScale: p.fontScale } });
afterEach(() => Dimensions.set({ window: realWindow }));

const lay = (view: RenderResult, p: Phone) => onPhone([view.toJSON() as unknown as Part].flat(), p);
const at = (all: Placed[], id: string) => all.find((q) => q.part.props.testID === id)!;
const said = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(said).join(''));
const words = (all: Placed[], text: RegExp) => all.find((q) => q.part.type === 'Text' && text.test(said(q.part)))!;
const [right, foot] = [(q: Placed) => q.x + q.width, (q: Placed) => q.y + q.height];
/** How wide these words stand when nothing holds them. */
const alone = (style: unknown, text: string, p: Phone) => {
  const { fontFamily, fontSize, fontVariant } = StyleSheet.flatten(style as object) as Record<string, unknown>;
  const row = { type: 'View', props: { style: { width: 90000, flexDirection: 'row' } }, children: [{ type: 'Text', props: { style: { fontFamily, fontSize, fontVariant } }, children: [text] }] };
  return onPhone([row as Part], p).find((q) => q.part.type === 'Text')!.width;
};

type Props = Partial<React.ComponentProps<typeof ExerciseCard>> & { timed?: boolean; shut?: boolean };
const todo = (weight: number, reps: number, more: Partial<SessionSet> = {}): SessionSet => ({ weight, reps, completed: false, ...more });
async function card(p: Phone, sets: SessionSet[], { timed, shut: _shut, ...props }: Props = {}) {
  setPhone(p);
  const onUpdateSet = jest.fn();
  const view = await render(
    <ScrollView>
      <ExerciseCard exercise={{ exerciseId: 'bench', exerciseName: 'Bench press', sets, ...(timed ? { unit: 'seconds' as const } : {}) }} exIdx={0} active
        onUpdateSet={onUpdateSet} onToggleSetComplete={jest.fn()} onAddSet={jest.fn()} onRemoveSet={jest.fn()} onRemoveExercise={jest.fn()} onOpenExerciseDetail={jest.fn()}
        colors={colors} styles={makeStyles(colors)} {...props} />
    </ScrollView>,
  );
  return { view, onUpdateSet };
}
/** The set's row opened by a tap where the phone shows it as words (the next set on a narrow phone, and every other set). */
async function open(view: RenderResult, set = 0) {
  const shut = view.queryByTestId(`set-value-0-${set}`);
  if (shut) await act(async () => { fireEvent.press(shut); });
}
/** What is wrong with the numbers of an open set: a field narrower than its number, or a part outside the white row. */
function faults(all: Placed[], p: Phone, set = 0): string[] {
  const row = at(all, `set-row-0-${set}`);
  const bad: string[] = [];
  const fields = [`set-weight-0-${set}`, `set-reps-0-${set}`].map((id) => at(all, id));
  for (const field of fields) {
    const text = String(field.part.props.value || field.part.props.placeholder);
    const { paddingHorizontal } = StyleSheet.flatten(field.part.props.style as object) as { paddingHorizontal: number };
    const [room, needs] = [field.width - 2 * paddingHorizontal, alone(field.part.props.style, text, p)];
    if (room < needs - 0.01) bad.push(`"${text}" needs ${needs.toFixed(1)} and has ${room.toFixed(1)}`);
    if (field.x < row.x - EPS || right(field) > right(row) + EPS) bad.push(`"${text}" stands from ${field.x.toFixed(1)} to ${right(field).toFixed(1)}, the row from ${row.x} to ${right(row)}`);
  }
  const [weight, reps] = fields;
  if (Math.abs(weight.y - reps.y) < 1 && right(weight) > reps.x + EPS) bad.push('the two numbers stand over each other');
  return bad;
}

const NUMBERS: [string, SessionSet, Props][] = [
  ['135 x 8', todo(135, 8), {}],
  ['137.5 x 12', todo(137.5, 12), {}],
  ['1000 x 100', todo(1000, 100), {}],
  ['102.25 x 10', todo(102.25, 10), {}],
  ['body weight for 120 sec', todo(0, 120, { prescribedZero: true }), { bodyWeight: true, timed: true }],
];

it('draw', async () => {
  const last = todo(130, 8);
  for (const p of PHONES) for (const [name, sets, props] of [['plain', [todo(135, 8), todo(135, 8)], { previous: [last, last] }], ['long', [todo(137.5, 12), todo(1000, 100)], { previous: [last, last] }], ['timed', [todo(0, 120, { prescribedZero: true }), todo(20, 60)], { previous: [todo(0, 90), todo(20, 45)], timed: true, bodyWeight: true }]] as [string, SessionSet[], Props][]) {
    const { view } = await card(p, sets, props);
    await open(view, 0);
    const all = lay(view, p);
    const out = all.filter((q) => q.part.type === 'Text' || q.part.type === 'TextInput' || /^(set-row|set-done|remove-set|icon-)/.test(String(q.part.props.testID ?? '')))
      .map((q) => [q.part.type, q.part.props.testID ?? '', q.part.type === 'Text' ? said(q.part) : q.part.props.value ?? '', +q.x.toFixed(1), +q.y.toFixed(1), +q.width.toFixed(1), +q.height.toFixed(1), (StyleSheet.flatten(q.part.props.style as object) as { fontSize?: number })?.fontSize ?? 0]);
    process.stdout.write(`DRAW ${JSON.stringify({ phone: named(p)[0], w: p.width, s: p.fontScale, name, out })}\n`);
    await view.unmount();
  }
});
