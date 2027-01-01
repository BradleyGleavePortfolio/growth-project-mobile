/**
 * LINE-MENU-M: the pages behind the dots as a phone's own engine lays them out, on five phones at normal text and at 130 percent, with
 * long names and twenty exercises: every row is 48 or more, nothing is cut, nothing lies over another, and what is drawn on one
 * page of the drawing's phone stands on it whole.
 */
import React from 'react';
import { Dimensions, Platform, StyleSheet, type TextStyle } from 'react-native';
import { cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PHONES, type LinePhone } from '../../../../../testSupport/linePages';
import { onPhone, type Part, type Placed } from '../../../../../testSupport/phoneScreen';
import type { SessionExercise } from '../../types';
import { LineList } from '../LineList';
import { LineMenu } from '../LineMenu';
import { LineNotes } from '../LineNotes';
import type { LineEngine } from '../lineModel';

const nothing = () => undefined;
const LONG = 'Single-Arm Dumbbell Bulgarian Split Squat';
const exercise = (exerciseName: string, weight: number, done: number, sets = 3, more: Partial<SessionExercise> = {}): SessionExercise => ({
  exerciseId: exerciseName, exerciseName, restSec: 90, planOrder: 1, sets: Array.from({ length: sets }, (_, i) => ({ weight, reps: 10, completed: i < done })), ...more,
});
/** The day of the drawing, with one skipped. */
const DAY = [
  exercise('Wall Slide', 0, 1, 1), exercise('Goblet Squat', 35, 1), exercise('Dumbbell Row', 40, 0, 3, { superset: 1 }), exercise('Push-up', 0, 0, 3, { superset: 1 }),
  exercise('Romanian Deadlift', 95, 0), exercise('Side Plank', 0, 0, 2, { unit: 'seconds' }), exercise('Lat Pulldown', 90, 0), exercise('Calf Raise', 50, 0, 3, { skipped: true }),
];
const TWENTY = Array.from({ length: 20 }, (_, i) => exercise(i % 3 ? `Exercise ${i}` : LONG, 135, i % 4, 3, i % 5 ? {} : { skipped: true }));
const engineOf = (exercises: SessionExercise[], clock = '24:18'): LineEngine => ({
  exercises, name: 'Session A', notes: 'Slept badly', history: [], bodyWeight: { 'Wall Slide': true, 'Push-up': true, 'Side Plank': true }, needsWeight: () => false,
  totals: { done: 2, sets: 21 }, clock, inFront: () => true,
}) as unknown as LineEngine;
const zeros = { of: () => [], keep: nothing };
const menu = (exercises: SessionExercise[], clock?: string) => (
  <LineMenu engine={engineOf(exercises, clock)} at={{ exercise: 1, set: 1 }} block={[1]} onList={nothing} onSets={nothing} onNotes={nothing} onPick={nothing} onRemoved={nothing} onSwapped={nothing} onClose={nothing} />
);
const list = (exercises: SessionExercise[]) => <LineList engine={engineOf(exercises)} zeros={zeros} onPick={nothing} onClose={nothing} />;

const FIVE = Object.keys(PHONES) as LinePhone[];
async function lay(phone: LinePhone, scale: number, node: React.ReactElement, then?: () => Promise<unknown>): Promise<Placed[]> {
  const [width, height, top, bottom] = PHONES[phone];
  const window = { width, height, scale: 3, fontScale: scale };
  Dimensions.set({ window, screen: window });
  const insets = { top, bottom, left: 0, right: 0 };
  await render(<SafeAreaProvider initialMetrics={{ insets, frame: { x: 0, y: 0, width, height } }}>{node}</SafeAreaProvider>);
  await then?.();
  const json = screen.toJSON() as unknown as Part | Part[];
  return onPhone(Array.isArray(json) ? json : [json], { width, height, fontScale: scale, insets });
}
const words = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(words).join(''));
const has = (all: Placed[], testID: string) => all.find((one) => one.part.props.testID === testID);
/** Every row, chip and arrow is large enough; every text is inside the margins with room for its letters, and none lies over the next. */
function stands(all: Placed[], phone: LinePhone) {
  const [W] = PHONES[phone];
  const [middle, button] = [has(all, 'line-middle')!, has(all, 'line-button')];
  const texts0 = all.filter((one) => one.part.type === 'Text');
  const rows = all.filter((one) => ['button', 'radio'].includes(String(one.part.props.accessibilityRole)) && one !== button);
  for (const { part, height, width } of rows) {
    const { testID, hitSlop } = part.props as { testID: string; hitSlop?: { top: number; bottom: number } };
    const [high, wide] = /^line-(up|down)-/.test(testID) ? [43.5, 43.5] : [47.5, 43.5]; // 44 and 48; a phone sets each edge on a pixel
    expect([testID, height + (hitSlop ? hitSlop.top + hitSlop.bottom : 0) >= high, width >= wide]).toEqual([testID, true, true]);
  }
  for (const row of all.filter((one) => /^line-(how|swap|order|all|rest-row)$/.test(String(one.part.props.testID)))) {
    const inside = texts0.filter((one) => one.y >= row.y - 1 && one.y + one.height <= row.y + row.height + 1 && one.x >= row.x);
    const top = Math.min(...inside.map((one) => one.y));
    const end = Math.max(...inside.map((one) => one.y + one.height));
    expect([row.part.props.testID, Math.abs(top - row.y - (row.y + row.height - end)) < 1.5]).toEqual([row.part.props.testID, true]); // in the middle of it
  }
  const texts = all.filter((one) => one.part.type === 'Text' && (!button || one.y < button.y));
  for (const one of texts) {
    const { lineHeight } = StyleSheet.flatten(one.part.props.style as TextStyle) as { lineHeight: number };
    expect([words(one.part), one.x >= 22.5, one.x + one.width <= W - 24 + 0.5, one.height >= lineHeight - 0.5]).toEqual([words(one.part), true, true, true]);
    for (const other of texts) {
      const over = other !== one && one.x < other.x + other.width - 0.5 && other.x < one.x + one.width - 0.5 && one.y < other.y + other.height - 0.5 && other.y < one.y + one.height - 0.5;
      expect([words(one.part), words(other.part), over]).toEqual([words(one.part), words(other.part), false]);
    }
  }
  const foot = Math.max(...[...texts, ...rows].map((one) => one.y + one.height));
  return { rows, texts, scrolls: foot > middle.y + middle.height + 0.5 };
}
beforeEach(() => jest.replaceProperty(Platform, 'OS', 'ios'));
afterEach(() => jest.restoreAllMocks());

describe.each(FIVE.flatMap((phone) => [1, 1.3].map((scale) => [phone, scale] as const)))('%s, text %s', (phone, scale) => {
  it('More: the drawn rows; on the phone of the drawing the whole page without a scroll', async () => {
    const { rows, scrolls } = stands(await lay(phone, scale, menu(DAY)), phone);
    expect(rows.map((one) => one.part.props.testID)).toEqual([
      'line-cross', 'line-how', 'line-swap', 'line-change-set', 'line-add-set', 'line-remove-set', 'line-exercise-notes', 'line-rest-60', 'line-rest-90', 'line-rest-120', 'line-skip',
      'line-all', 'line-notes-row', 'line-later', 'line-finish',
    ]);
    if (scale === 1 && ['MEDIUM', 'LARGE', '412x915'].includes(phone)) expect(scrolls).toBe(false);
  });

  it('More with a long name, a fourth rest and a long workout', async () => {
    const long = DAY.map((e, i) => (i === 1 ? { ...e, exerciseName: LONG, restSec: 150 } : e));
    const { texts } = stands(await lay(phone, scale, menu(long, '1:24:18')), phone);
    expect(texts.map((one) => words(one.part))).toEqual(expect.arrayContaining([LONG, '60', '90', '120', '150', '1:24:18, 2\u00a0of\u00a021\u00a0sets']));
  });

  it.each([['the day of the drawing', DAY], ['twenty exercises', TWENTY]])('All exercises: %s, as a list and while the order is changed', async (_, exercises) => {
    const { rows, scrolls } = stands(await lay(phone, scale, list(exercises)), phone);
    expect(rows.filter((one) => /^line-entry-/.test(String(one.part.props.testID)))).toHaveLength(exercises === DAY ? 7 : 20);
    if (scale === 1 && exercises === DAY && ['MEDIUM', 'LARGE', '412x915'].includes(phone)) expect(scrolls).toBe(false);
    if (exercises === TWENTY) expect(scrolls).toBe(true);
    await cleanup();
    const order = stands(await lay(phone, scale, list(exercises), async () => fireEvent.press(screen.getByTestId('line-order'))), phone);
    expect(order.rows.filter((one) => /^line-(up|down)-/.test(String(one.part.props.testID)))).toHaveLength(exercises === DAY ? 14 : 40);
  });

  it('the sets of a done one, and a page for a note', async () => {
    const done = [exercise(LONG, 135, 12, 12), ...DAY];
    const { rows } = stands(await lay(phone, scale, list(done), async () => fireEvent.press(screen.getByTestId('line-entry-0'))), phone);
    expect(rows.filter((one) => /^line-set-/.test(String(one.part.props.testID)))).toHaveLength(12);
    await cleanup();
    // From the dots, half way: of the two together only what is done, each under its own name.
    const half = [exercise(LONG, 135, 2, 4, { superset: 1 }), exercise(`${LONG} left`, 135, 1, 4, { superset: 1 }), ...DAY];
    const some = stands(await lay(phone, scale, <LineList engine={engineOf(half)} zeros={zeros} only={[0, 1]} onPick={nothing} onClose={nothing} />), phone);
    expect(some.rows.map((one) => one.part.props.testID)).toEqual(['line-cross', 'line-set-0-0', 'line-set-0-1', 'line-set-1-0']);
    await cleanup();
    const all = await lay(phone, scale, <LineNotes engine={engineOf(done)} of={0} onClose={nothing} />);
    stands(all, phone);
    // However long the note is, the field ends over the button and the keyboard (they take less than half of any of the phones).
    const field = has(all, 'line-note-field')!;
    const { maxHeight } = StyleSheet.flatten(field.part.props.style as { maxHeight: number });
    expect(field.y + maxHeight).toBeLessThan(PHONES[phone][1] * (scale === 1 ? 0.5 : 0.56));
  });
});
