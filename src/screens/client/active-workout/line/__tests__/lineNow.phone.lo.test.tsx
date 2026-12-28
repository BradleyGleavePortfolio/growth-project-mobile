/**
 * LO-LINE-NOW-M-1: a finger on Now, as a phone lays the page out. The rule of LOGGER-PREVIOUS-M (growth-project-mobile#1300):
 * a person hits what they aim at and nothing else; only the words of last time give last time's numbers, the empty rest of
 * their line gives nothing.
 */
import React from 'react';
import { Dimensions, Platform } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { onPhone, type Part, type Placed } from '../../../../../testSupport/phoneScreen';
import type { SessionExercise } from '../../types';
import type { LineDraw } from '../LinePage';
import type { LineEngine } from '../lineModel';
import { LineNow } from '../LineNow';
import { LineRest } from '../LineRest';

jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_500Medium_Italic: 1, useFonts: () => [true] }));

const PHONES = [[390, 844, 47, 34], [393, 852, 59, 34], [412, 915, 24, 24], [360, 780, 24, 24], [375, 667, 20, 0], [320, 568, 20, 0]] as const;
const nothing = () => undefined;
const NONE = { of: () => [], keep: nothing };
const CLIP: LineDraw = { kind: 'clip', draw: () => null };
const exercise = (name: string, weight: number, reps: number, done: number, sets: number, note?: string): SessionExercise => ({
  exerciseId: name, exerciseName: name, restSec: 60, ...(note ? { coachNote: note } : {}),
  sets: Array.from({ length: sets }, (_, i) => ({ weight, reps, completed: i < done })),
});
const engineOf = (exercises: SessionExercise[], last: [number, number] | null): LineEngine => ({
  exercises, ready: true, needsWeight: () => false, bodyWeight: {},
  history: last ? [{ exercises: [{ exercise_name: exercises[0].exerciseName, sets_completed: 5, weight_per_set: Array(5).fill(last[0]), reps_per_set: Array(5).fill(last[1]) }] }] : [],
  rest: { on: true, seconds: 41, total: 90, add: nothing, end: nothing }, enter: nothing, toggle: nothing,
}) as unknown as LineEngine;

function placed([width, height, top, bottom]: readonly number[], scale: number): Placed[] {
  const json = screen.toJSON() as unknown as Part | Part[];
  return onPhone(Array.isArray(json) ? json : [json], { width, height, fontScale: scale, insets: { top, bottom, left: 0, right: 0 } });
}
async function show(phone: readonly number[], scale: number, page: React.ReactElement): Promise<Placed[]> {
  const [width, height, top, bottom] = phone;
  const window = { width, height, scale: 3, fontScale: scale };
  Dimensions.set({ window, screen: window });
  await render(<SafeAreaProvider initialMetrics={{ insets: { top, bottom, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height } }}>{page}</SafeAreaProvider>);
  return placed(phone, scale);
}
const named = (page: Placed[], testID: string) => page.filter((one) => one.part.props.testID === testID);
const words = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(words).join(''));

let clock = 1_800_000_000_000;
beforeEach(() => { jest.replaceProperty(Platform, 'OS', 'ios'); jest.spyOn(Date, 'now').mockImplementation(() => clock); });
afterEach(() => jest.restoreAllMocks());

const now = (note?: string, clip: LineDraw | null = CLIP, last: [number, number] | null = [30, 10], name = 'Goblet Squat', weight = 35) => (
  <LineNow engine={engineOf([exercise(name, weight, 10, 1, 3, note), exercise('Row', 20, 10, 0, 3)], last)} at={{ exercise: 0, set: 1 }} onDone={nothing} onMore={nothing} zeros={NONE} clip={clip} />
);

it.each(PHONES)('B: %s x %s: a finger beside the words "Last time 30 lb" gives nothing', async (...phone) => {
  for (const clip of [CLIP, null]) {
    const page = await show(phone, 1, now(undefined, clip));
    const [line] = named(page, 'line-last');
    const text = page.find((one) => one.part.type === 'Text' && words(one.part).startsWith('Last time'))!;
    const letters = 118; // "Last time 30 lb" in Inter 16
    const slop = (line.part.props.hitSlop ?? {}) as { top?: number; bottom?: number };
    const numbers = named(page, 'line-reps')[0];
    const seen = { words: letters, reach: line.width, over: line.y - (slop.top ?? 0), numbersEnd: numbers.y + numbers.height, text: text.width };
    console.log(phone.join(' '), clip ? 'clip' : 'large', JSON.stringify(seen));
    expect(line.width).toBeLessThan(phone[0] - 48 - 40);
    await screen.unmount();
  }
});

describe('320 wide with text at 200 percent, 360 at 130', () => {
  it.each([[PHONES[5], 2], [PHONES[3], 1.3], [PHONES[2], 1], [PHONES[4], 2]] as const)('%s at %s', async (phone, scale) => {
    const NOTE = 'Keep your shoulder blades back and down the whole time, touch low on the chest, and stop the set as soon as your elbows start to flare out.';
    for (const [name, page] of [
      ['now', now(NOTE)], ['now, large', now(NOTE, null)], ['long name', now(NOTE, CLIP, [225, 12], 'Smith Machine Incline Bench Press', 1002.5)],
      ['rest', <LineRest key="r" engine={engineOf([exercise('Smith Machine Incline Bench Press', 225, 12, 1, 3)], null)} at={{ exercise: 0, set: 1 }} last={{ exercise: 0, set: 0 }} onPick={nothing} onMore={nothing} zeros={NONE} clip={CLIP} />],
    ] as const) {
      const out = await show(phone, scale, page);
      const [middle] = named(out, 'line-middle');
      const content = out[out.indexOf(middle) + 1];
      const texts = out.filter((one) => one.part.type === 'Text').map((one) => `${words(one.part).slice(0, 40)} [${[one.x, one.x + one.width, one.y, one.y + one.height].map(Math.round)}]`);
      console.log(phone.join(' '), scale, name, `middle ${Math.round(middle.y)}..${Math.round(middle.y + middle.height)} content ${Math.round(content.height)}`, `\n${texts.join('\n')}`);
      out.filter((one) => one.part.type === 'Text').forEach((one) => expect([name, words(one.part), one.x + one.width <= phone[0] - 24 + 12.5]).toEqual([name, words(one.part), true]));
      if (name === 'now') {
        clock += 1000;
        await fireEvent.press(screen.getByTestId('line-reps'));
        const typing = placed(phone, scale);
        console.log(phone.join(' '), scale, 'typing', typing.filter((one) => one.part.type === 'Text' || one.part.type === 'TextInput').map((one) => `${one.part.type} ${words(one.part) || one.part.props.value} [${[one.x, one.x + one.width, one.y, one.y + one.height].map(Math.round)}]`).join('\n'));
      }
      await screen.unmount();
    }
  });
});
