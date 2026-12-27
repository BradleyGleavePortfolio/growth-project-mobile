/**
 * LINE-DONE-M: the last page laid out by the phone's own engine with the app's own letters, on the five phones of the drawing:
 * the contents its measure.js checks for "done", at normal text and at 130 percent, and what the drawing does not show: a
 * workout that is not sent yet and one of the client's own. Then the same pages with the keyboard, which comes and goes.
 */
import React from 'react';
import { DeviceEventEmitter, Dimensions, Platform, StyleSheet, type TextStyle } from 'react-native';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PHONES, type LinePhone } from '../../../../../testSupport/linePages';
import { onPhone, type Part, type Placed } from '../../../../../testSupport/phoneScreen';
import type { LoggedWorkout } from '../../sessionQuality';
import type { SessionExercise } from '../../types';
import { LineDone } from '../LineDone';
import type { LineEngine } from '../lineModel';
import { lineColors } from '../lineRules';

jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_500Medium_Italic: 1, useFonts: () => [true] }));
jest.mock('../../../../../components/share/ShareSheet', () => ({ __esModule: true, default: () => null }));

const nothing = () => undefined;
const SQUAT = 'Goblet Squat';
const BENCH = 'Smith Machine Incline Bench Press';
const OWN = 'My left shoulder felt a little tight on the last two rounds, so I went lighter on the push-ups and skipped the last one. Everything else felt good.';
const exercise = (exerciseName: string, weight: number, sets: number, left = 0): SessionExercise => ({
  exerciseId: exerciseName, exerciseName, sets: Array.from({ length: sets }, (_, i) => ({ weight, reps: 10, completed: i < sets - left })),
});
const before = (exercise_name: string, weight: number): LoggedWorkout => ({
  id: 'last', exercises: [{ exercise_name, muscle_group: 'legs', sets_completed: 1, weight_per_set: [weight], reps_per_set: [10] }],
});
interface Content { up?: [name: string, weight: number]; left?: number; parts?: number; coach?: string; own?: string; effort?: number; status?: LineEngine['finished']['status']; alone?: boolean }
/** A finished workout of 19 sets, or of one for each exercise: what the page is given. */
function engineOf({ up, left = 0, parts = 8, own = '', effort = null as never, status = 'open', alone = false }: Content): LineEngine {
  const sets = Math.max(19, parts);
  const rest = sets - (parts - 1);
  const [name, weight] = up ?? [SQUAT, 35];
  const exercises = [exercise(name, weight, rest, left), ...Array.from({ length: parts - 1 }, (_, i) => exercise(`Move ${i}`, 0, 1))];
  return {
    ready: true, name: 'Session A', assignmentId: alone ? undefined : 'a', exercises, blocks: exercises.map((_, i) => [i]),
    history: up ? [before(name, weight - 5)] : [], historyState: 'loaded', bodyWeight: {}, totals: { done: sets - left, sets }, clock: '40:00', minutes: 40,
    rest: { on: false, seconds: 0, total: 0, add: nothing, end: nothing },
    finished: { open: true, status, records: [], effort, note: alone ? '' : own, setEffort: nothing, setNote: nothing, close: nothing },
    notes: alone ? own : '', setNotes: nothing, needsWeight: () => false, enter: nothing, toggle: nothing, addSet: nothing, removeSet: nothing, remove: nothing,
    move: nothing, swap: nothing, add: nothing, setNote: nothing, setRest: nothing, howTo: nothing, finish: nothing, send: nothing, again: nothing,
    leave: nothing, saveForLater: nothing, inFront: () => true,
  };
}
function placed(phone: LinePhone, scale: number): Placed[] {
  const [width, height, top, bottom] = PHONES[phone];
  const json = screen.toJSON() as unknown as Part | Part[];
  return onPhone(Array.isArray(json) ? json : [json], { width, height, fontScale: scale, insets: { top, bottom, left: 0, right: 0 } });
}
const page = (phone: LinePhone, content: Content) => {
  const [width, height, top, bottom] = PHONES[phone];
  return (
    <SafeAreaProvider initialMetrics={{ insets: { top, bottom, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height } }}>
      <LineDone engine={engineOf(content)} coach={content.coach ?? 'Sam'} />
    </SafeAreaProvider>
  );
};
/** Tells the page what the phone laid out, as the phone does: the own words, then the room of the middle and what is in it. */
async function laidOut(phone: LinePhone, scale: number): Promise<Placed[]> {
  const own = by(placed(phone, scale), 'line-own');
  await act(async () => { fireEvent(screen.getByTestId('line-own'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: own.width, height: own.height } } }); });
  const { width, height } = by(placed(phone, scale), 'line-middle');
  await act(async () => { fireEvent(screen.getByTestId('line-middle'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width, height } } }); });
  const all = placed(phone, scale);
  const drawn = all[all.indexOf(by(all, 'line-middle')) + 1];
  await act(async () => { fireEvent(screen.getByTestId('line-middle'), 'contentSizeChange', drawn.width, drawn.height); });
  return placed(phone, scale);
}
async function open(phone: LinePhone, scale: number, content: Content): Promise<Placed[]> {
  const [width, height] = PHONES[phone];
  const window = { width, height, scale: 3, fontScale: scale };
  Dimensions.set({ window, screen: window });
  await render(page(phone, content));
  return laidOut(phone, scale);
}
const by = (all: Placed[], testID: string): Placed => {
  const found = all.find((one) => one.part.props.testID === testID);
  if (!found) throw new Error(`not on the page: ${testID}`);
  return found;
};
const words = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(words).join(''));
const texts = (all: Placed[]) => all.filter(({ part }) => part.type === 'Text');
const text = (all: Placed[], said: string): Placed => {
  const found = texts(all).find(({ part }) => words(part) === said);
  if (!found) throw new Error(`not on the page: "${said}"; it has ${texts(all).map(({ part }) => `"${words(part)}"`).join(', ')}`);
  return found;
};
const foot = (one: Placed) => one.y + one.height;
/** What the rounding of a phone can add up to, in points. */
const NEAR = 0.7;

/** What stands on every one of these pages, whatever it says. `scrolls`: the last step of SPEC's "When space is short". */
function stands(all: Placed[], phone: LinePhone, scale: number, { chips = true, scrolls = false } = {}) {
  const [W, H, , bottom] = PHONES[phone];
  const button = by(all, 'line-button');
  expect(button).toMatchObject({ x: 24, width: W - 48, height: 60 });
  expect(H - foot(button)).toBeCloseTo(Math.max(16, bottom + 8), 0);
  const field = by(all, 'line-own');
  const size = Math.round(16 * Math.min(scale, 1.5));
  const line = Math.round(size * 1.5);
  expect([field.x, field.width]).toEqual([24, W - 48]);
  const lines = (field.height - 32) / line;
  expect(Math.abs(lines - Math.round(lines))).toBeLessThan(0.1);
  expect(Math.round(lines)).toBeGreaterThanOrEqual(1);
  expect(Math.round(lines)).toBeLessThanOrEqual(4);
  const input = all.find(({ part }) => /TextInput/.test(part.type))!;
  expect(StyleSheet.flatten(input.part.props.style as TextStyle)).toMatchObject({ fontFamily: 'Inter_400Regular', fontSize: size, lineHeight: line });
  const row = all.filter(({ part }) => part.props.accessibilityRole === 'radio');
  expect(row).toHaveLength(chips ? 3 : 0);
  row.forEach((chip, i) => {
    expect(chip.height).toBe(48);
    expect(chip.y).toBe(row[0].y);
    if (i) expect(chip.x - row[i - 1].x - row[i - 1].width).toBeCloseTo(8, 0);
    const label = all[all.indexOf(chip) + 1];
    expect(label.height).toBeLessThan(2 * line); // on one line, with 10 at least beside it
    expect(label.x - chip.x).toBeGreaterThanOrEqual(10);
    expect(chip.x + chip.width - label.x - label.width).toBeGreaterThanOrEqual(10);
  });
  if (chips) {
    expect([row[0].x, Math.round(row[2].x + row[2].width)]).toEqual([24, W - 24]);
    expect(Math.abs(row[0].width - row[2].width)).toBeLessThan(2);
    // 12, and a little less only where the page is short.
    expect(field.y - foot(row[0])).toBeGreaterThanOrEqual(12 * 0.8 - NEAR);
    expect(field.y - foot(row[0])).toBeLessThanOrEqual(12 + NEAR);
  }
  const middle = by(all, 'line-middle');
  const content = all[all.indexOf(middle) + 1];
  if (scrolls) expect(content.height).toBeGreaterThan(middle.height + 1);
  else expect(content.height).toBeLessThanOrEqual(middle.height + 1);
  expect(all.some((one) => one.part.props.testID === 'line-fade')).toBe(scrolls); // then it is plain that there is more
  // What it says stands over the chips, each line under the one before it, none at the top row or outside the margins.
  const top = by(all, 'line-top');
  const said = texts(all).filter((one) => one.y >= middle.y - 40 && one.y < (chips ? row[0].y : field.y) - 1);
  expect(said.length).toBeGreaterThan(1);
  for (const one of said) {
    expect(one.x + one.width).toBeLessThanOrEqual(W - 24 + 12 + NEAR); // a line that never turns has 12 to spare in the margin
    const style = StyleSheet.flatten(one.part.props.style as TextStyle);
    expect(one.y + Number(style.paddingVertical ?? 0)).toBeGreaterThan(foot(top) - 1);
  }
  expect(foot(said[said.length - 1])).toBeLessThan(button.y); // read without a scroll
  const end = scrolls ? foot(content) : button.y;
  expect(end - foot(field)).toBeGreaterThanOrEqual(64 * 0.7 - 1);
  expect(end - foot(field)).toBeLessThanOrEqual(65);
  return { field, lines: Math.round(lines), chips: row, said };
}
beforeEach(() => jest.replaceProperty(Platform, 'OS', 'ios'));
afterEach(async () => { await cleanup(); jest.restoreAllMocks(); });

// Phones the drawing does not have: an iPhone with "Larger Text" display, the old small one, a folded-out phone.
const MORE: Record<string, [number, number, number, number]> = { zoomed: [320, 693, 47, 34], small: [320, 568, 20, 0], wide: [673, 841, 24, 24] };
beforeAll(() => { Object.assign(PHONES as unknown as Record<string, unknown>, MORE); });
const LONG = 'Single Arm Half Kneeling Landmine Press With A Three Second Lowering And A Pause At The Bottom';
const report = (all: Placed[], W: number) => {
  const chips = all.filter(({ part }) => part.props.accessibilityRole === 'radio');
  const button = by(all, 'line-button');
  const middle = by(all, 'line-middle');
  const content = all[all.indexOf(middle) + 1];
  const out = texts(all).filter((one) => one.x < 0 || one.x + one.width > W).map(({ part, x, width }) => [words(part), Math.round(x), Math.round(width)]);
  return { chips: chips.map((c) => [Math.round(c.x), Math.round(c.x + c.width)]), off: out, scrolls: Math.round(content.height - middle.height), button: Math.round(button.y) };
};
it.each(['zoomed', 'small', 'wide', '360x780', '375x667', 'MEDIUM'])('B1 %s', async (phone) => {
  const lines: string[] = [];
  for (const scale of [1, 1.3, 1.6, 2, 3.1]) {
    for (const [called, content] of Object.entries({
      up: { up: [SQUAT, 35] }, long: { up: [LONG, 1225.5] }, notSent: { status: 'notSent', effort: 6, own: OWN, coach: 'Bartholomew-Alexander' }, big: { parts: 40, left: 39 },
    } as Record<string, Content>)) {
      const all = await open(phone as LinePhone, scale, content);
      lines.push(`${phone} ${scale} ${called} ${JSON.stringify(report(all, PHONES[phone as LinePhone][0]))}`);
      await cleanup();
    }
  }
  console.log(lines.join('\n'));
});
