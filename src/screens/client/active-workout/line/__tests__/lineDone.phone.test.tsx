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

/** The phones of the drawing, and the narrowest there is: an iPhone with an enlarged display. */
const ALL = { ...PHONES, '320x693': [320, 693, 47, 34] } as const;
type Phone = keyof typeof ALL;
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
    notes: alone ? own : '', setNotes: nothing, needsWeight: () => false, enter: nothing, toggle: nothing, addSet: nothing, removeSet: nothing, remove: nothing, skip: nothing,
    move: nothing, swap: nothing, add: nothing, setNote: nothing, setRest: nothing, setRun: nothing, howTo: nothing, finish: nothing, send: nothing, again: nothing,
    leave: nothing, saveForLater: nothing, inFront: () => true,
  };
}
function placed(phone: Phone, scale: number): Placed[] {
  const [width, height, top, bottom] = ALL[phone];
  const json = screen.toJSON() as unknown as Part | Part[];
  return onPhone(Array.isArray(json) ? json : [json], { width, height, fontScale: scale, insets: { top, bottom, left: 0, right: 0 } });
}
const page = (phone: Phone, content: Content) => {
  const [width, height, top, bottom] = ALL[phone];
  return (
    <SafeAreaProvider initialMetrics={{ insets: { top, bottom, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height } }}>
      <LineDone engine={engineOf(content)} coach={content.coach ?? 'Sam'} />
    </SafeAreaProvider>
  );
};
/** Tells the page what the phone laid out, as the phone does: the own words, then the room of the middle and what is in it. */
async function laidOut(phone: Phone, scale: number): Promise<Placed[]> {
  const own = by(placed(phone, scale), 'line-own');
  await act(async () => { fireEvent(screen.getByTestId('line-own'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: own.width, height: own.height } } }); });
  const { width, height } = by(placed(phone, scale), 'line-middle');
  await act(async () => { fireEvent(screen.getByTestId('line-middle'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width, height } } }); });
  const all = placed(phone, scale);
  const drawn = all[all.indexOf(by(all, 'line-middle')) + 1];
  await act(async () => { fireEvent(screen.getByTestId('line-middle'), 'contentSizeChange', drawn.width, drawn.height); });
  return placed(phone, scale);
}
async function open(phone: Phone, scale: number, content: Content): Promise<Placed[]> {
  const [width, height] = ALL[phone];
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

const SHOULDER = 'My left shoulder felt tight.';
/** measure.js, X, page "done", without the keyboard: what it shows in large, and what it is made of. */
const CONTENTS: Array<[string, string[], Content]> = [
  ['a long name with a large weight', [`${BENCH}, up\u00a0to`, '225\u00a0lb'], { up: [BENCH, 225] }],
  ['nothing went up', ['19\u00a0sets'], {}],
  ['two sets left out', ['17\u00a0of\u00a019\u00a0sets'], { left: 2 }],
  ['a workout of twenty exercises', ['20\u00a0sets'], { parts: 20 }],
  ['a coach with a long name', [`${SQUAT}, up\u00a0to`, '35\u00a0lb'], { up: [SQUAT, 35], coach: 'Maximilian' }],
  ['own words on one line', [`${SQUAT}, up\u00a0to`, '35\u00a0lb'], { up: [SQUAT, 35], own: SHOULDER }],
  ['own words on four lines', [`${SQUAT}, up\u00a0to`, '35\u00a0lb'], { up: [SQUAT, 35], own: OWN }],
  ['own words on eight lines', [`${SQUAT}, up\u00a0to`, '35\u00a0lb'], { up: [SQUAT, 35], own: `${OWN} ${OWN}` }],
  ['the longest of all', [`${BENCH}, up\u00a0to`, '225\u00a0lb'], { up: [BENCH, 225], own: `${OWN} ${OWN}` }],
];

describe.each(Object.keys(PHONES) as LinePhone[])('%s', (phone) => {
  it.each(CONTENTS)('%s: every line is whole and in its place, also at 130 percent text', async (called, said, content) => {
    for (const scale of [1, 1.3]) {
      const all = await open(phone, scale, content);
      // The drawing scrolls at this one place too, by 76.
      const scrolls = phone === '375x667' && scale > 1 && called === 'the longest of all';
      const page = stands(all, phone, scale, { scrolls });
      expect(page.said.map(({ part }) => words(part))).toEqual(['All done', ...said]);
      expect(text(all, `Send to ${content.coach ?? 'Sam'}`)).toBeTruthy();
      if (scale === 1) expect(page.lines).toBe(!content.own || content.own === SHOULDER ? 1 : content.own === OWN && ['LARGE', '412x915'].includes(phone) ? 3 : 4); // as drawn
      const wide = page.chips.map((chip) => chip.width);
      if (scale === 1) expect(Math.max(...wide) - Math.min(...wide)).toBeLessThan(NEAR); // three equal
      await cleanup();
    }
  });

  it('not sent: the title stays, under it what happened, and the button tries again', async () => {
    for (const scale of [1, 1.3]) {
      const all = await open(phone, scale, { up: [SQUAT, 35], status: 'notSent', effort: 9, own: OWN, coach: 'Maximilian' });
      // Four lines of words and a long name at 130 percent: only the two tallest phones have the room.
      const page = stands(all, phone, scale, { scrolls: scale > 1 && !['LARGE', '412x915'].includes(phone) });
      expect(page.said.map(({ part }) => words(part))).toEqual([
        'All done', 'Not sent to Maximilian yet', 'Your sets are safe on this phone. They go to Maximilian when the connection is back, or you can try now.',
      ]);
      expect(text(all, 'Try again')).toBeTruthy();
      await cleanup();
    }
  });

  it('a workout of the client\'s own: no chips, its own button', async () => {
    const all = await open(phone, 1, { alone: true, own: SHOULDER });
    const page = stands(all, phone, 1, { chips: false });
    expect(page.said.map(({ part }) => words(part))).toEqual(['All done', '19\u00a0sets']);
    expect(text(all, 'Finish workout')).toBeTruthy();
  });
});

it('an answer and words that come in are drawn: the chip is filled, the words stand in the field', async () => {
  const all = await open('MEDIUM', 1, { up: [SQUAT, 35], effort: 6, own: SHOULDER });
  const chips = all.filter(({ part }) => part.props.accessibilityRole === 'radio');
  const look = chips.map(({ part }) => { const { backgroundColor, borderColor, borderWidth } = StyleSheet.flatten(part.props.style as TextStyle); return [backgroundColor, borderColor, borderWidth]; });
  const { light } = lineColors;
  expect(look).toEqual([[undefined, light.edge, 1], [light.panel, light.fill, 1], [undefined, light.edge, 1]]);
  expect(chips.map(({ part }) => (part.props.accessibilityState as { checked: boolean }).checked)).toEqual([false, true, false]);
  expect(all.find(({ part }) => /TextInput/.test(part.type))!.part.props.value).toBe(SHOULDER);
});

it('at the largest text the chips still hold their words, and the page scrolls to its end', async () => {
  for (const phone of Object.keys(PHONES) as LinePhone[]) {
    const all = await open(phone, 2, { up: [BENCH, 225], own: OWN });
    const chips = all.filter(({ part }) => part.props.accessibilityRole === 'radio');
    chips.forEach((chip) => {
      const label = all[all.indexOf(chip) + 1];
      expect(label.x - chip.x).toBeGreaterThanOrEqual(10);
      expect(chip.x + chip.width).toBeLessThanOrEqual(PHONES[phone][0] - 23);
    });
    const [middle, field] = [by(all, 'line-middle'), by(all, 'line-own')];
    const content = all[all.indexOf(middle) + 1];
    if (content.height > middle.height + 1) expect(by(all, 'line-fade')).toBeTruthy();
    expect(foot(field)).toBeLessThanOrEqual(foot(content) - 40);
    await cleanup();
  }
});

it('on the narrowest phone with large text the three outlines stay inside the page, each around its whole word', async () => {
  for (const scale of [1, 1.3, 1.5, 1.6, 2]) {
    const all = await open('320x693', scale, { up: [SQUAT, 35] });
    const chips = all.filter(({ part }) => part.props.accessibilityRole === 'radio');
    expect([Math.round(chips[0].x), chips.length]).toEqual([24, 3]);
    chips.forEach((chip, i) => {
      if (i) expect(chip.x - chips[i - 1].x - chips[i - 1].width).toBeCloseTo(8, 0);
      const label = all[all.indexOf(chip) + 1];
      expect(label.height).toBeLessThan(40); // one line
      expect(label.x - chip.x).toBeGreaterThanOrEqual(4);
      expect(chip.x + chip.width - label.x - label.width).toBeGreaterThanOrEqual(4);
    });
    expect([scale, Math.round(chips[2].x + chips[2].width)]).toEqual([scale, 320 - 24]);
    await cleanup();
  }
});

/** How high the keyboard is on the drawing's phones, and at which contents the result stays over it: at normal text, at 130 percent. */
const KEYS: Record<LinePhone, [height: number, stays: string, larger: string]> = {
  MEDIUM: [336, '1000', '1000'], LARGE: [346, '1111', '1110'], '412x915': [320, '1111', '1110'], '360x780': [300, '1110', '1000'], '375x667': [260, '0000', '0000'],
};
/** measure.js: nothing written yet, words on four lines, on eight, and the long name. */
const TYPED: Content[] = [{ up: [SQUAT, 35] }, { up: [SQUAT, 35], own: OWN }, { up: [SQUAT, 35], own: `${OWN} ${OWN}` }, { up: [BENCH, 225], own: OWN }];
const field = () => screen.getByLabelText('Add your own words');
/** The phone's keyboard, as it reports itself: an iPhone before it moves, Android after. */
const keyboard = async (phone: LinePhone, up: boolean) => {
  const [width, H] = PHONES[phone];
  const height = up ? KEYS[phone][0] : 0;
  for (let n = screen.getByTestId('line-top').parent; n; n = n.parent) {
    if (n.type === 'View' && n.props.onLayout) await fireEvent(n as never, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width, height: H } }, persist: nothing });
  }
  const said = `keyboard${Platform.OS === 'ios' ? 'Will' : 'Did'}${up ? 'Show' : 'Hide'}`;
  await act(async () => { DeviceEventEmitter.emit(said, { endCoordinates: { screenX: 0, screenY: H - height, width, height }, duration: 0, easing: 'keyboard' }); });
};
const edge = (all: Placed[]) => StyleSheet.flatten(by(all, 'line-own').part.props.style as TextStyle).borderColor;

describe('writing the own words', () => {
  it.each(Object.keys(PHONES) as LinePhone[])('%s: the button, the words and the chips stand over the keyboard, nothing is cut in half, and all of it comes back', async (phone) => {
    const [, H] = PHONES[phone];
    const [keys, ...stays] = KEYS[phone];
    for (const [size, scale] of [1, 1.3].entries()) for (const [i, content] of TYPED.entries()) {
      const before = await open(phone, scale, content);
      const mine = field();
      await act(async () => { fireEvent(mine, 'focus'); });
      expect(placed(phone, scale).map(({ y }) => y)).toEqual(before.map(({ y }) => y)); // a keyboard of its own on the table: nothing moves
      await keyboard(phone, true);
      const all = await laidOut(phone, scale);
      expect(field() === mine).toBe(true); // the field in use is never another one, so the keyboard stays

      const [button, own, middle] = [by(all, 'line-button'), by(all, 'line-own'), by(all, 'line-middle')];
      expect(H - keys - foot(button)).toBeCloseTo(12, 0);
      const over = button.y - foot(own);
      expect(over).toBeGreaterThanOrEqual(24 * 0.7 - NEAR);
      expect(over).toBeLessThanOrEqual(24 + NEAR);
      const chips = all.filter(({ part }) => part.props.accessibilityRole === 'radio');
      expect(chips).toHaveLength(3);
      expect(own.y - foot(chips[0])).toBeGreaterThanOrEqual(12 * 0.8 - NEAR);
      expect(own.y - foot(chips[0])).toBeLessThanOrEqual(12 + NEAR);
      expect(edge(all)).toBe(lineColors.light.fill);
      const said = texts(all).filter((one) => one.y < chips[0].y - 1).map(({ part }) => words(part));
      const [name, weight] = content.up!;
      expect([phone, scale, i, said]).toEqual([phone, scale, i, stays[size][i] === '1' ? [`${name}, up\u00a0to`, `${weight}\u00a0lb`] : []]);
      const inside = all[all.indexOf(middle) + 1];
      expect(inside.height).toBeLessThanOrEqual(middle.height + 1);

      await keyboard(phone, false);
      const after = await laidOut(phone, scale);
      expect(after.map(({ y }) => Math.round(y))).toEqual(before.map(({ y }) => Math.round(y)));
      expect(edge(after)).toBe(lineColors.light.edge);
      expect(field() === mine).toBe(true);
      await cleanup();
    }
  });

  it('the words grow to their fourth line: the result steps aside in the middle of a sentence and the field stays', async () => {
    await open('MEDIUM', 1, TYPED[0]);
    const mine = field();
    await act(async () => { fireEvent(mine, 'focus'); });
    await keyboard('MEDIUM', true);
    expect(text(await laidOut('MEDIUM', 1), '35\u00a0lb')).toBeTruthy();
    await screen.rerender(page('MEDIUM', TYPED[1]));
    await laidOut('MEDIUM', 1);
    expect(screen.queryByText('35\u00a0lb')).toBeNull();
    expect(field() === mine).toBe(true);
  });

  it('Android closes the keyboard and leaves the field in use: the page comes back all the same', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await open('412x915', 1, TYPED[1]);
    await keyboard('412x915', true); // another field's keyboard
    expect(screen.getByText('All done')).toBeTruthy();
    await act(async () => { fireEvent(field(), 'focus'); });
    expect(screen.queryByText('All done')).toBeNull();
    await keyboard('412x915', false);
    expect(screen.getByText('All done')).toBeTruthy();
    await keyboard('412x915', true);
    expect(screen.queryByText('All done')).toBeNull();
    await act(async () => { fireEvent(field(), 'blur'); });
    expect(screen.getByText('All done')).toBeTruthy();
  });
});
