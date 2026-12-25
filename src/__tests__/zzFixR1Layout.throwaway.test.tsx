/** FIX-WALK-MENDS-M-1, a proof run only, never committed: does anything of a set's row move with the repair of round 1? */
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

jest.setTimeout(900000);
const colors = new Proxy({}, { get: () => '#101010' }) as never;
const S = makeStyles(colors);
// The row at c35ac4f3, and the row with the repair, whatever the file of this run says.
const THEN = { ...S, previousOwnLine: { flexBasis: '100%' }, previousBesideBin: { flexGrow: 1, flexShrink: 1 } } as typeof S;
const NOW = S; // the file as it is committed
// A shut row as main 5ca5f62a draws it (its button stands in a wrapper without a style).
const MAIN = { ...S, setLineMain: { flexDirection: 'row', alignItems: 'center', flexShrink: 1, columnGap: 4 }, setLineValue: { flexDirection: 'row', alignItems: 'center', flexShrink: 1 },
  previousLine: { flexBasis: '100%', flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingLeft: 40 }, previousOwnLine: {} } as unknown as typeof S;
type Set1 = { weight: number; reps: number; completed: boolean; prescribedZero?: boolean };
const todo = (weight: number, reps: number, more: Partial<Set1> = {}): Set1 => ({ weight, reps, completed: false, ...more });
const P = todo(130, 8);
const LONG = todo(1002.5, 100);
const NUMBERS: [number, number][] = [[5, 1], [45, 12], [135, 8], [137.5, 10], [137.5, 100], [1000, 1000], [102.25, 10], [12345, 12345]];
type Case = { name: string; sets: Set1[]; at: number; props: Record<string, unknown>; timed?: boolean; open: boolean };
const CASES: Case[] = [
  ...NUMBERS.flatMap(([w, r]): Case[] => [
    { name: `${w} x ${r} open, Previous and the bin`, sets: [todo(w, r), todo(w, r)], at: 0, props: { previous: [P, P] }, open: true },
    { name: `${w} x ${r} open, a long Previous and the bin`, sets: [todo(w, r), todo(w, r)], at: 0, props: { previous: [LONG, LONG] }, open: true },
    { name: `${w} x ${r} open, no bin`, sets: [todo(w, r)], at: 0, props: { previous: [P], onRemoveSet: undefined }, open: true },
    { name: `${w} x ${r} next, shut`, sets: [todo(w, r)], at: 0, props: { previous: [LONG] }, open: false },
    { name: `${w} x ${r} later, shut`, sets: [todo(w, r), todo(w, r)], at: 1, props: { previous: [P, P] }, open: false },
    { name: `${w} x ${r} done, opened again`, sets: [todo(w, r, { completed: true }), todo(w, r)], at: 0, props: { previous: [P, P] }, open: true },
  ]),
  { name: 'nothing typed, last time shows', sets: [todo(0, 0)], at: 0, props: { previous: [todo(137.5, 12)] }, open: true },
  { name: 'body weight x 12', sets: [todo(0, 12, { prescribedZero: true })], at: 0, props: { bodyWeight: true, previous: [todo(0, 10)] }, open: true },
  { name: 'body weight 3600 sec', sets: [todo(0, 3600, { prescribedZero: true })], at: 0, props: { bodyWeight: true, previous: [todo(0, 3600)] }, timed: true, open: true },
  { name: '20 for 60 sec, shut', sets: [todo(20, 60)], at: 0, props: { previous: [todo(20, 45)] }, timed: true, open: false },
  { name: '20 for 60 sec, open', sets: [todo(20, 60), todo(20, 60)], at: 0, props: { previous: [todo(20, 45), todo(20, 45)] }, timed: true, open: true },
];
const real = Dimensions.get('window');
afterEach(() => Dimensions.set({ window: real }));
const [right, foot] = [(q: Placed) => q.x + q.width, (q: Placed) => q.y + q.height];

async function lay(styles: typeof S, c: Case, p: { width: number; height: number; fontScale: number }) {
  const view = await render(
    <ScrollView>
      <ExerciseCard exercise={{ exerciseId: 'bench', exerciseName: 'Bench press', sets: c.sets, ...(c.timed ? { unit: 'seconds' as const } : {}) } as never} exIdx={0} active
        onUpdateSet={jest.fn()} onToggleSetComplete={jest.fn()} onAddSet={jest.fn()} onRemoveSet={jest.fn()} onRemoveExercise={jest.fn()} onOpenExerciseDetail={jest.fn()}
        colors={colors} styles={styles} {...c.props} />
    </ScrollView>,
  );
  const shut = view.queryByTestId(`set-value-0-${c.at}`);
  if (c.open && shut) await act(async () => { fireEvent.press(shut); });
  const all = onPhone([view.toJSON() as unknown as Part].flat(), p);
  await view.unmount();
  return all;
}
const isPrevious = (q: Placed) => /^Use previous set/.test(String(q.part.props.accessibilityLabel));
const f = (q: Placed) => `${q.x.toFixed(1)},${q.y.toFixed(1)} ${q.width.toFixed(1)}x${q.height.toFixed(1)}`;

it('the committed file holds the repair', () => {
  expect([S.previousOwnLine, S.previousBesideBin]).toEqual([{ flexBasis: '100%', alignItems: 'flex-start' }, { flexGrow: 1, flexShrink: 1, alignItems: 'flex-start' }]);
});
it('how wide the button is at large text, shut: main, before the repair, now', async () => {
  const out: string[] = [];
  for (const width of [320, 375, 390, 440]) for (const fontScale of [1, 1.353, 2, 3.1]) {
    const p = { width, height: 844, fontScale };
    Dimensions.set({ window: { ...p, scale: 3 } });
    for (const c of CASES.filter((x) => /^(135 x 8 later, shut|20 for 60 sec, shut)$/.test(x.name))) {
      const ends: string[] = []; let words = 0;
      for (const styles of [MAIN, THEN, NOW]) {
        const all = await lay(styles, c, p);
        const row = all.find((q) => q.part.props.testID === `set-row-0-${c.at}`)!;
        const line = all.find((q) => isPrevious(q) && q.y >= row.y)!;
        words = Math.max(...all.filter((q) => (line.part.children ?? []).includes(q.part)).map(right));
        ends.push(`${line.x.toFixed(0)}-${right(line).toFixed(0)} (words to ${words.toFixed(0)}, ${line.height.toFixed(0)} high)`);
      }
      out.push(`WIDE ${width}/${Math.round(fontScale * 100)} ${c.name}: main ${ends[0]} | before ${ends[1]} | now ${ends[2]}`);
    }
  }
  console.log(['FIXR1', ...out].join('\nFIXR1 '));
});
it.each([320, 360, 375, 390, 412, 440])('%s wide: nothing moves, only the button is as wide as its words', async (width) => {
  const moved: string[] = []; const notes: string[] = []; let parts = 0; let rows = 0; let buttons = 0;
  for (const fontScale of [0.823, 1, 1.353, 2, 3.1, 3.571]) {
    const p = { width, height: 844, fontScale };
    Dimensions.set({ window: { ...p, scale: 3 } });
    for (const c of CASES) {
      const [a, b] = [await lay(THEN, c, p), await lay(NOW, c, p)];
      const at = `${width}/${Math.round(fontScale * 100)} ${c.name}`;
      rows += 1;
      if (a.length !== b.length) { moved.push(`${at}: ${a.length} parts, now ${b.length}`); continue; }
      a.forEach((was, i) => {
        const is = b[i];
        parts += 1;
        const same = ['x', 'y', 'height'].every((k) => Math.abs(was[k as 'x'] - is[k as 'x']) < 0.01);
        const what = String(was.part.props.testID ?? was.part.props.accessibilityLabel ?? JSON.stringify(was.part.children)?.slice(0, 40));
        if (isPrevious(was)) {
          buttons += 1;
          const words = b.filter((q) => (is.part.children ?? []).includes(q.part));
          const end = Math.max(...words.map(right));
          if (!same || is.width > was.width + 0.01) moved.push(`${at}: the button ${f(was)}, now ${f(is)}`);
          if (is.height < 44) moved.push(`${at}: the button is ${is.height} high`);
          if (end > right(is) + 0.4 || right(is) > end + 1.4) notes.push(`${at}: words end at ${end.toFixed(1)}, the button at ${right(is).toFixed(1)} (before ${right(was).toFixed(1)}), high ${is.height.toFixed(1)}`);
          if (fontScale === 1 && /^(135 x 8 (open, Previous and the bin|later, shut)|20 for 60 sec, shut)$/.test(c.name)) notes.push(`SAMPLE ${at}: the button ${was.x.toFixed(0)} to ${right(was).toFixed(0)}, now to ${right(is).toFixed(0)}, ${foot(is) - is.y} high`);
        } else if (!same || Math.abs(was.width - is.width) >= 0.01) moved.push(`${at}: ${what} ${f(was)}, now ${f(is)}`);
      });
    }
  }
  console.log([`FIXR1 ${width}: ${rows} rows twice, ${parts} parts beside each other, ${buttons} buttons, ${moved.length} moved`, ...moved.slice(0, 40), ...notes.slice(0, 400)].join('\nFIXR1 '));
  expect(moved).toEqual([]);
});
