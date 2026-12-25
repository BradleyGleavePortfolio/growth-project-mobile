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
describe('1. the open set shows the whole number', () => {
  it.each(PHONES.map(named))('%s: every number stands whole, inside its row', async (_name, p) => {
    const bad: string[] = [];
    for (const [name, set, props] of NUMBERS) {
      const { view, onUpdateSet } = await card(p, [set], props);
      await open(view);
      bad.push(...faults(lay(view, p), p).map((f) => `${name}: ${f}`));
      expect(onUpdateSet).not.toHaveBeenCalled(); // looking at a set changes nothing of it
      await view.unmount();
    }
    expect(bad).toEqual([]);
  });

  it.each(PHONES.filter((p) => p.width !== 390).map(named))('%s: a done set opened, typed over, closed and opened again: whole each time', async (_name, p) => {
    setPhone(p);
    function Logger() {
      const [sets, setSets] = React.useState([todo(95, 8, { completed: true }), todo(135, 8)]);
      return (
        <ExerciseCard exercise={{ exerciseId: 'bench', exerciseName: 'Bench press', sets }} exIdx={0} active colors={colors} styles={makeStyles(colors)}
          onUpdateSet={(_ex: number, i: number, field: string, value: unknown) => setSets((all) => all.map((s, at2) => (at2 === i ? { ...s, [field]: value } : s)))}
          onToggleSetComplete={jest.fn()} onAddSet={jest.fn()} onRemoveSet={jest.fn()} onRemoveExercise={jest.fn()} onOpenExerciseDetail={jest.fn()} />
      );
    }
    const view = await render(<ScrollView><Logger /></ScrollView>);
    await open(view);
    await act(async () => { fireEvent.changeText(view.getByTestId('set-weight-0-0'), '137.5'); fireEvent.changeText(view.getByTestId('set-reps-0-0'), '100'); });
    expect(faults(lay(view, p), p)).toEqual([]);
    await act(async () => { fireEvent.press(view.getByTestId('set-done-0-0')); });
    expect(view.queryByTestId('set-weight-0-0')).toBeNull();
    await open(view);
    expect(view.getByTestId('set-weight-0-0').props.value).toBe('137.5');
    expect(faults(lay(view, p), p)).toEqual([]);
  });

  it('nobody touches the number: 135 is what "As planned" saves', async () => {
    const [p, onToggleSetComplete] = [{ ...GLASS[3], fontScale: 1.353 }, jest.fn()];
    const { view, onUpdateSet } = await card(p, [todo(135, 8)], { onToggleSetComplete });
    expect(view.getByTestId('set-weight-0-0').props.value).toBe('135');
    await act(async () => { fireEvent.press(view.getByTestId('set-done-0-0')); });
    expect(onToggleSetComplete).toHaveBeenCalledWith(0, 0);
    expect(onUpdateSet).not.toHaveBeenCalled();
  });

  it.each([[360, 135, 8], [375, 135, 8], [390, 135, 8], [440, 1000, 12]])('%s wide at the size the phone ships with, %s x %s: the button still stands beside the numbers', async (width, weight, reps) => {
    const p = { width, height: 800, fontScale: 1 };
    const { view } = await card(p, [todo(weight, reps)]);
    const all = lay(view, p);
    const [number, button] = [at(all, 'set-weight-0-0'), at(all, 'set-done-0-0')];
    expect({ beside: Math.abs(number.y + number.height / 2 - button.y - button.height / 2) < 1, clear: button.x >= right(at(all, 'set-reps-0-0')) - EPS }).toEqual({ beside: true, clear: true });
  });
});

describe('2. "Previous" and the bin stand inside the white card of the open set', () => {
  const last = todo(130, 8);
  const PLACES: [string, SessionSet[], number, Props][] = [
    ['the next set', [todo(135, 8), todo(135, 8)], 0, { previous: [last, last] }],
    ['the last set of the list', [todo(135, 8, { completed: true }), todo(135, 8)], 1, { previous: [last, last] }],
    ['the next set of a workout that keeps its last set', [todo(135, 8)], 0, { previous: [last], onRemoveSet: undefined }],
    ['a timed set', [todo(20, 60)], 0, { previous: [todo(20, 45)], timed: true }],
    ['a set typed away from last time, shut again', [todo(135, 8), todo(140, 8)], 1, { previous: [null, last] as never, shut: true }],
  ];
  it.each(PHONES.map(named))('%s: no empty band over them, nothing hangs out, the bin stays 6 under the button', async (_name, p) => {
    const bad: string[] = [];
    for (const [name, sets, i, props] of PLACES) {
      const { view } = await card(p, sets, props);
      if (!props.shut) await open(view, i);
      const all = lay(view, p);
      const [row, done, previous] = [at(all, `set-row-0-${i}`), at(all, `set-done-0-${i}`), words(all, /^Previous$/)];
      const button = all.find((q) => /^Use previous set/.test(String(q.part.props.accessibilityLabel)))!;
      const bin = all.find((q) => q.part.props.testID === `remove-set-0-${i}`);
      const over = Math.max(foot(done), foot(at(all, `set-${props.shut ? 'value' : 'reps'}-0-${i}`)));
      for (const [what, q] of [['Previous', previous], ['its button', button], ['the bin', bin]] as const) {
        if (q && (q.y < row.y - EPS || foot(q) > foot(row) - 4 + EPS)) bad.push(`${name}: ${what} stands from ${q.y.toFixed(1)} to ${foot(q).toFixed(1)}, the card from ${row.y.toFixed(1)} to ${foot(row).toFixed(1)}`);
      }
      if (button.y - over > 6 + EPS) bad.push(`${name}: ${(button.y - over).toFixed(1)} empty over Previous`);
      if (bin && bin.y - foot(done) < 6 - EPS) bad.push(`${name}: the bin starts ${(bin.y - foot(done)).toFixed(1)} under the button`);
      if (bin && right(button) > bin.x + EPS) bad.push(`${name}: Previous reaches over the bin`);
      const value = words(all, /^130 |^20 /);
      // On one line or, at the largest text, on two: the words stand level with their button and the bin.
      const middle = (previous.y + Math.max(foot(previous), foot(value))) / 2;
      for (const q of [button, bin]) {
        if (q && Math.abs(q.y + q.height / 2 - middle) > 0.5) bad.push(`${name}: the words of Previous stand at ${middle.toFixed(1)}, not level with ${(q.y + q.height / 2).toFixed(1)}`);
      }
      if (bin && value.y < foot(bin) && foot(value) > bin.y && right(value) > bin.x + EPS) bad.push(`${name}: the words of Previous run into the bin`);
      await view.unmount();
    }
    expect(bad).toEqual([]);
  });
});

describe('5. the cream of the portion sheet goes to the foot of the glass', () => {
  const nothing = () => undefined;
  const oats = { id: 'oats', name: 'Rolled oats', calories: 379, protein: 13, carbs: 68, fat: 6.5, serving_size_grams: 40, nutrient_basis: 'PER_100G' } as never;
  const sheet = (portion: boolean) => (
    <FoodSearchModal visible activeMealType="snack" onClose={nothing} searchQuery="" onSearchChange={nothing} onClearSearch={nothing} onRetrySearch={nothing} searching={false}
      showSlowMessage={false} searchError={null} searchResults={[]} didYouMean={[]} recentTab="recent" onRecentTabChange={nothing} recentFoods={[]} frequentFoods={[]} onSelectFood={nothing}
      manualMode={false} onEnterManualMode={nothing} onExitManualMode={nothing} manualFields={{ foodName: '', calories: '', protein: '', carbs: '', fat: '', quantity: '1', unit: 'serving' }}
      onManualFieldChange={nothing} onManualLog={nothing}
      portionPicker={portion ? <QuantityPickerContent inSheet mealLabel="Snack" selectedFood={oats} quantityInput="40" selectedUnit="g" onQuantityChange={nothing} onUnitChange={nothing} onConfirm={nothing} onCancel={nothing} /> : undefined} />
  );
  /** The colour a person sees there: of the parts under that point the last one drawn that has one. */
  const ground = (all: Placed[], x: number, y: number) => all.filter((q) => q.x <= x && right(q) >= x && q.y <= y && foot(q) >= y)
    .map((q) => (StyleSheet.flatten(q.part.props.style as object) as { backgroundColor?: string } | undefined)?.backgroundColor).filter((c) => c && c !== 'transparent').pop();
  const large = { top: 62, bottom: 34, left: 0, right: 0 };
  it.each([
    ['the large phone', true, { ...GLASS[3], fontScale: 1, insets: large }],
    ['the large phone with large text', true, { ...GLASS[3], fontScale: 1.353, insets: large }],
    ['the small phone', true, { ...GLASS[1], fontScale: 1, insets: { ...large, top: 20, bottom: 0 } }],
    ['the search before it stays white to the foot', false, { ...GLASS[3], fontScale: 1, insets: large }],
  ])('%s', async (_name, portion, p) => {
    setPhone(p);
    const view = await render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: p.width, height: p.height }, insets: p.insets }}>{sheet(portion)}</SafeAreaProvider>);
    const all = lay(view, p);
    const colour = portion ? sc.bgPrimary : sc.bgSurface;
    expect([100, 40, 20, 1].map((up) => ground(all, 1, p.height - up))).toEqual([colour, colour, colour, colour]);
  });
});
