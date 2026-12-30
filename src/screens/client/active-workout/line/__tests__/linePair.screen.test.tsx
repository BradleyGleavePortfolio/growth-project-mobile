/**
 * LINE-PAIR-M: two and more exercises back to back on the real workout screen: what comes right after stands under the numbers,
 * the rest comes after the round only, and a swap, an uneven pair, a change from Rest and a blank keep the rounds as they are
 * (supersetRounds answers that; loggerSuperset.test.tsx holds it for today's page).
 */
import { Dimensions, StyleSheet } from 'react-native';
import * as library from '@testing-library/react-native';
import { fireEvent, screen } from '@testing-library/react-native';
import {
  PUSH, ROW, SQUAT, answer, begin, button, choose, end, lastTime, onThisPhone, open, page, tap, typeIn, wait, world, type LineRow,
} from '../../../../../testSupport/lineWorkout';
import type { LineEngine } from '../lineModel';

/** The menu is LINE-MENU-M's: here it only hands over the engine that its rows call, and its cross. */
let mockMenu: { engine: LineEngine; onClose: () => void };
jest.mock('../LineMenu', () => ({ LineMenu: (props: typeof mockMenu) => { mockMenu = props; return null; } }));

beforeEach(() => begin(library));
afterEach(end);

const pair = (...rows: LineRow[]): LineRow[] => rows.map((row) => ({ sets: 3, rest: 60, superset: 'g', ...row }));
const A = SQUAT;
const B = ROW;
const words = (part: ReturnType<typeof screen.toJSON> | string): string => (typeof part === 'string' ? part : Array.isArray(part) ? part.map(words).join(' ') : (part?.children ?? []).map((one) => words(one as never)).join(' '));
/** The page in front: its label, the exercise that is lit, and what stands under it. */
const front = () => {
  const all = words(screen.toJSON());
  const label = /(Round|Set) \d of \d/.exec(all)?.[0];
  const lit = [SQUAT, ROW, PUSH].find(({ name }) => screen.queryAllByText(name).length)?.name;
  const then = screen.queryByText(/^Then /);
  return { page: page(), label, lit, then: then ? String(then.props.children).replace(/\u00a0/g, ' ') : null, tie: !!screen.queryByTestId('line-tie') };
};
/** Behind the dots: one call to the engine, what the app asks then, and back. */
const behind = async (call: (engine: LineEngine) => void, answers: () => Promise<void> = async () => undefined) => {
  await tap('line-dots');
  await library.act(async () => { call(mockMenu.engine); });
  await answers();
  await library.act(async () => { mockMenu.onClose(); });
};
const bar = () => screen.getByTestId('line-bar').children.map((part) => StyleSheet.flatten((part as unknown as { children: Array<{ props: { style: object } }> }).children[0].props.style) as { width: string }).map(({ width }) => Math.round(parseFloat(width)));
/** The workout by nothing but the button; a rest is let run down. "A1 B1*": after B1 a rest. */
const play = async (most = 30): Promise<string> => {
  const out: string[] = [];
  for (let taps = 0; taps < most && page() !== 'done'; taps += 1) {
    const { label, lit } = front();
    out.push(`${lit === SQUAT.name ? 'A' : lit === ROW.name ? 'B' : 'C'}${label?.split(' ')[1]}`);
    await tap('line-button');
    if (page() === 'rest') { out[out.length - 1] += '*'; await wait(60_000); }
  }
  return out.join(' ');
};

describe('three rounds', () => {
  it('the first one with the second under it, the second one alone, the rest after both', async () => {
    await open(pair(A, B));
    for (const round of [1, 2, 3]) {
      expect(front()).toEqual({ page: 'pair', label: `Round ${round} of 3`, lit: 'Goblet Squat', then: 'Then Dumbbell Row, 40 lb, 10 times', tie: true });
      expect(button()).toBe('Done');
      await tap('line-button');
      expect(front()).toEqual({ page: 'pair', label: `Round ${round} of 3`, lit: 'Dumbbell Row', then: null, tie: false });
      await tap('line-button');
      if (round < 3) {
        expect(page()).toBe('rest');
        expect([screen.getByText('Goblet Squat, 35\u00a0lb, 10\u00a0times'), screen.getByText(`Start set ${round + 1}`)]).toHaveLength(2);
        await wait(60_000);
      }
    }
    expect(page()).toBe('done');
    expect((await onThisPhone()).map((e) => e.sets.map((s) => s.completed))).toEqual([[true, true, true], [true, true, true]]);
  });

  it('both parts of the bar fill together, a third for each round', async () => {
    await open([...pair(A, B), { ...PUSH, sets: 2 }]);
    expect(bar()).toEqual([0, 0, 0]);
    await tap('line-button');
    expect(bar()).toEqual([0, 0, 0]);
    await tap('line-button');
    expect(bar()).toEqual([33, 33, 0]);
  });

  it.each<[string, LineRow[], string]>([
    ['two and two', pair(A, B).map((row) => ({ ...row, sets: 2 })), 'A1 B1* A2 B2'],
    ['three sets and four', pair(A, { ...B, sets: 4 }), 'A1 B1* A2 B2* A3 B3* B4'],
    ['four sets and three', pair({ ...A, sets: 4 }, B), 'A1 B1* A2 B2* A3 B3* A4'],
    ['three back to back', pair(A, B, PUSH).map((row) => ({ ...row, sets: 2 })), 'A1 B1 C1* A2 B2 C2'],
    ['between two alone', [{ ...A, sets: 1, rest: 60 }, ...pair(B, PUSH).map((row) => ({ ...row, sets: 2 }))], 'A1* B1 C1* B2 C2'],
  ])('%s', async (_what, rows, order) => {
    await open(rows);
    expect(await play()).toBe(order);
  });

  it('who has nothing after it in its round has nothing under it: the fourth set of an uneven pair', async () => {
    await open(pair({ ...A, sets: 2 }, { ...B, sets: 1 }));
    expect(front().then).toBe('Then Dumbbell Row, 40 lb, 10 times');
    await tap('line-button');
    await tap('line-button');
    await wait(60_000);
    expect(front()).toEqual({ page: 'pair', label: 'Round 2 of 2', lit: 'Goblet Squat', then: null, tie: false });
  });

  it('three back to back: always the one that comes next', async () => {
    await open(pair(A, B, PUSH));
    expect(front().then).toBe('Then Dumbbell Row, 40 lb, 10 times');
    await tap('line-button');
    expect(front()).toMatchObject({ lit: 'Dumbbell Row', then: 'Then Push-up, 10 times', tie: true });
    await tap('line-button');
    expect(front()).toMatchObject({ lit: 'Push-up', then: null, tie: false });
  });
});

describe('the numbers', () => {
  it('are read, changed and taken from last time as on the page of one set, and one that is typed stands in this round', async () => {
    world.history = lastTime('Goblet Squat', 30, 10);
    await open(pair(A, B));
    expect(screen.getByTestId('line-numbers').props.accessibilityLabel).toBe('35 pounds, 10 times. Change');
    await wait(600); // it takes no tap in the half second after the page opened
    await fireEvent.press(screen.getByText('Last time 30\u00a0lb'));
    expect(screen.getByTestId('line-numbers').props.accessibilityLabel).toBe('30 pounds, 10 times. Change');
    await tap('line-weight');
    await typeIn('weight', '45');
    expect([!!screen.queryByTestId('line-clip'), front().then, front().tie, button()]).toEqual([false, null, false, 'Done']);
    await tap('line-button');
    expect(front().lit).toBe('Dumbbell Row');
    expect(screen.queryByTestId('line-weight-field')).toBeNull();
    expect((await onThisPhone())[0].sets.map((s) => [s.weight, s.completed])).toEqual([[45, true], [35, false], [35, false]]);
  });

  it('what comes next says the numbers it will open with: last time\'s where the coach wrote none, seconds for a hold', async () => {
    world.history = lastTime('Dumbbell Row', 50, 10);
    await open(pair(A, { ...B, weight: null }, { id: 'seed:core-009', name: 'Side Plank', unit: 'seconds', reps: 30 }));
    const row = 'Then Dumbbell Row, 50 lb, 10 times';
    expect([front().then, screen.getByText(/^Then /).props.accessibilityLabel]).toEqual([row, 'Then Dumbbell Row, 50 pounds, 10 times']);
    await tap('line-button');
    expect([front().then, screen.getByText(/^Then /).props.accessibilityLabel]).toEqual(['Then Side Plank, 30 sec', 'Then Side Plank, 30 seconds']);
  });

  it('a weight that nobody knows is asked for once here too', async () => {
    await open(pair({ ...A, weight: null }, B));
    expect(button()).toBe('Add weight');
    await tap('line-button');
    await typeIn('weight', '20');
    await tap('line-button');
    expect(front().lit).toBe('Dumbbell Row');
  });

  it('without a clip they take its place, and what comes next stays under them', async () => {
    world.clip = null;
    await open(pair(A, B));
    expect([!!screen.queryByTestId('line-clip'), screen.getByTestId('line-weight').props.accessibilityLabel]).toEqual([false, '35 pounds, 10 times. Change']);
    expect(front()).toMatchObject({ page: 'pair', then: 'Then Dumbbell Row, 40 lb, 10 times', tie: true });
  });
});

describe('changed on the way', () => {
  it('"Change set 1" on Rest opens the one just done, without what is behind it, and the rest runs on', async () => {
    await open(pair(A, B));
    await tap('line-button');
    await tap('line-button');
    expect(page()).toBe('rest');
    await tap('line-change');
    expect(front()).toEqual({ page: 'pair', label: 'Round 1 of 3', lit: 'Dumbbell Row', then: null, tie: false });
    await tap('line-reps');
    await typeIn('reps', '8');
    await tap('line-button');
    expect(page()).toBe('rest');
    await wait(60_000);
    expect(front()).toMatchObject({ label: 'Round 2 of 3', lit: 'Goblet Squat', then: 'Then Dumbbell Row, 40 lb, 10 times' });
    expect((await onThisPhone())[1].sets.map((s) => [s.reps, s.completed])).toEqual([[8, true], [10, false], [10, false]]);
  });

  it('the second is swapped after round one: the new one stands under the first in round two, and the rounds go on', async () => {
    world.catalog = [{ id: PUSH.id, name: PUSH.name, muscle: 'chest', equipment: 'body' }];
    await open(pair(A, B));
    await tap('line-button');
    await tap('line-button');
    await wait(60_000);
    await behind((engine) => engine.swap(1), async () => { await answer('Choose replacement'); await choose('Push-up'); });
    expect(front()).toMatchObject({ page: 'pair', label: 'Round 2 of 3', lit: 'Goblet Squat', then: expect.stringMatching(/^Then Push-up, /), tie: true });
    expect(bar()).toEqual([33, 33]);
    expect(await play()).toBe('A2 C2* A3 C3');
    expect((await onThisPhone()).map((e) => [e.exerciseName, e.sets.filter((s) => s.completed).length])).toEqual([['Goblet Squat', 3], ['Dumbbell Row', 1], ['Push-up', 2]]);
  });

  it('one of the two is taken out: the other goes on as one set at a time, with its own rest', async () => {
    await open(pair(A, { ...B, rest: 30 }));
    await behind((engine) => engine.remove(1));
    expect(front()).toEqual({ page: 'now', label: 'Set 1 of 3', lit: 'Goblet Squat', then: null, tie: false });
    expect(await play()).toBe('A1* A2* A3');
  });
});

describe("the coach's words", () => {
  const SLOW = 'Slow on the way down.';
  const LONG = 'Keep your shoulder blades back and down the whole time, touch low on the chest, and stop the set as soon as your elbows start to flare out. Breathe out on the way up.';
  const note = (text: string) => !!screen.queryByText(text);

  it('stand between the numbers and what comes next while the page has the room', async () => {
    await open(pair({ ...A, note: SLOW }, B));
    const all = words(screen.toJSON());
    expect(note(SLOW)).toBe(true);
    expect(all.indexOf('times')).toBeLessThan(all.indexOf(SLOW));
    expect(all.indexOf(SLOW)).toBeLessThan(all.indexOf('Then '));
    expect(screen.queryByTestId('line-name')).toBeNull();
  });

  it('have no room: a tap on the name opens them, one more closes them, and the name says them to a screen reader', async () => {
    const window = { width: 375, height: 667, scale: 2, fontScale: 1 };
    Dimensions.set({ window, screen: window });
    await open(pair({ ...A, note: LONG }, B));
    expect(note(LONG)).toBe(false);
    expect(screen.getByTestId('line-name').props.accessibilityLabel).toBe(`Goblet Squat. ${LONG}`);
    await tap('line-name');
    expect([note(LONG), screen.getByTestId('line-name').props.accessibilityLabel, front().then]).toEqual([true, 'Goblet Squat', 'Then Dumbbell Row, 40 lb, 10 times']);
    await tap('line-name');
    expect(note(LONG)).toBe(false);
    await tap('line-button');
    expect([front().lit, !!screen.queryByTestId('line-name')]).toEqual(['Dumbbell Row', false]);
  });
});
