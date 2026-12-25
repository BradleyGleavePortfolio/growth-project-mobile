/** LS attack on growth-project-mobile#1235, points 1 and 2: this change beside main, on the phone's own layout engine. */
import React from 'react';
import { Dimensions, ScrollView, StyleSheet } from 'react-native';
import { act, fireEvent, render, type RenderResult } from '@testing-library/react-native';
import { onPhone, type Part, type Placed } from '../testSupport/phoneScreen';

jest.mock('@expo/vector-icons', () => {
  const R = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  return { Ionicons: ({ name, size }: { name: string; size: number }) => R.createElement(View, { testID: `icon-${name}`, style: { width: size, height: size } }) };
});
jest.mock('../services/api', () => ({ __esModule: true, default: { get: jest.fn(async () => ({ data: {} })) } }));

import { ExerciseCard as Now } from '../screens/client/active-workout/ExerciseCard';
import { makeStyles as nowStyles } from '../screens/client/active-workout/styles';
import { ExerciseCard as Then } from '../screens/client/active-workout/lsMainExerciseCard';
import { makeStyles as thenStyles } from '../screens/client/active-workout/lsMainStyles';

jest.setTimeout(900000);
const colors = new Proxy({}, { get: () => '#101010' }) as never;
const EPS = 0.34;
type S = { weight: number; reps: number; completed: boolean; prescribedZero?: boolean };
const todo = (weight: number, reps: number, more: Partial<S> = {}): S => ({ weight, reps, completed: false, ...more });
type Case = { name: string; sets: S[]; at: number; previous?: (S | undefined)[]; timed?: boolean; bodyWeight?: boolean; needsWeight?: boolean; bin: boolean; open: boolean };
const P = todo(130, 8);
const base: Case[] = [
  { name: '5x1', sets: [todo(5, 1), todo(5, 1)], at: 0, bin: true, open: true },
  { name: '45x12', sets: [todo(45, 12), todo(45, 12)], at: 0, previous: [P, P], bin: true, open: true },
  { name: '135x8', sets: [todo(135, 8), todo(135, 8)], at: 0, previous: [P, P], bin: true, open: true },
  { name: '135x10', sets: [todo(135, 10), todo(135, 10)], at: 0, previous: [P, P], bin: true, open: true },
  { name: '135x12 no previous', sets: [todo(135, 12)], at: 0, bin: true, open: true },
  { name: '137.5x10', sets: [todo(137.5, 10), todo(137.5, 10)], at: 0, previous: [todo(137.5, 12), P], bin: true, open: true },
  { name: '225x100', sets: [todo(225, 100)], at: 0, previous: [todo(1002.5, 100)], bin: true, open: true },
  { name: '1000x8 no bin', sets: [todo(1000, 8)], at: 0, previous: [P], bin: false, open: true },
  { name: '1002.5x12', sets: [todo(1002.5, 12)], at: 0, previous: [P], bin: true, open: true },
  { name: '99999x1', sets: [todo(99999, 1)], at: 0, bin: true, open: true },
  { name: 'BWx8', sets: [todo(0, 8, { prescribedZero: true })], at: 0, previous: [todo(0, 8)], bodyWeight: true, bin: true, open: true },
  { name: 'BWx120sec', sets: [todo(0, 120, { prescribedZero: true })], at: 0, previous: [todo(0, 90)], bodyWeight: true, timed: true, bin: true, open: true },
  { name: '20x45sec', sets: [todo(20, 45), todo(20, 45)], at: 0, previous: [todo(20, 30), todo(20, 30)], timed: true, bin: true, open: true },
  { name: 'asks a weight', sets: [todo(0, 8)], at: 0, needsWeight: true, bin: true, open: true },
  { name: 'done set opened', sets: [todo(135, 12, { completed: true }), todo(135, 12)], at: 0, previous: [P, P], bin: true, open: true },
  { name: 'later set opened, typed away', sets: [todo(135, 8), todo(140, 12)], at: 1, previous: [P, P], bin: true, open: true },
  { name: 'shut next 135x8', sets: [todo(135, 8)], at: 0, previous: [P], bin: true, open: false },
  { name: 'shut next timed 20x60', sets: [todo(20, 60)], at: 0, previous: [todo(20, 45)], timed: true, bin: true, open: false },
  { name: 'shut, typed away 140x8', sets: [todo(135, 8), todo(140, 8), todo(135, 8)], at: 1, previous: [P, P, P], bin: true, open: false },
  { name: 'next, no remove', sets: [todo(135, 8), todo(135, 8)], at: 0, previous: [P, P], bin: false, open: true },
];
const real = Dimensions.get('window');
afterEach(() => Dimensions.set({ window: real }));
const right = (q: Placed) => q.x + q.width;
const foot = (q: Placed) => q.y + q.height;
const said = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(said).join(''));

async function look(which: 'now' | 'main', c: Case, p: { width: number; height: number; fontScale: number }) {
  const [Card, make] = which === 'now' ? [Now, nowStyles] : [Then as typeof Now, thenStyles as typeof nowStyles];
  const view: RenderResult = await render(
    <ScrollView>
      <Card exercise={{ exerciseId: 'bench', exerciseName: 'Bench press', sets: c.sets, ...(c.timed ? { unit: 'seconds' as const } : {}) } as never} exIdx={0} active
        bodyWeight={!!c.bodyWeight} needsWeight={!!c.needsWeight} previous={c.previous as never}
        onUpdateSet={jest.fn()} onToggleSetComplete={jest.fn()} onAddSet={jest.fn()} onRemoveSet={c.bin ? jest.fn() : undefined} onRemoveExercise={jest.fn()} onOpenExerciseDetail={jest.fn()}
        colors={colors} styles={make(colors)} />
    </ScrollView>,
  );
  const shut = view.queryByTestId(`set-value-0-${c.at}`);
  if (c.open && shut) await act(async () => { fireEvent.press(shut); });
  const all = onPhone([view.toJSON() as unknown as Part].flat(), p);
  await view.unmount();
  const by = (id: string) => all.find((q) => q.part.props.testID === id);
  const row = by(`set-row-0-${c.at}`)!;
  const next = by(`set-row-0-${c.at + 1}`);
  const inside = (q: Placed) => { for (let k = all.indexOf(q); k >= 0; k--) if (all[k] === row) return true; return false; };
  const rowKids = new Set<Part>(); const walk = (x: Part | string) => { if (typeof x === 'string') return; rowKids.add(x); (x.children ?? []).forEach(walk); }; walk(row.part);
  const mine = all.filter((q) => rowKids.has(q.part) && inside(q));
  const text = (re: RegExp) => mine.find((q) => q.part.type === 'Text' && re.test(said(q.part)));
  const parts: Record<string, Placed | undefined> = {
    label: text(/^Set \d/), weight: by(`set-weight-0-${c.at}`), unit: text(/^(lb )?×$/), reps: by(`set-reps-0-${c.at}`), sec: text(/^sec$/), value: by(`set-value-0-${c.at}`),
    pill: by(`set-done-0-${c.at}`), word: text(/^(As planned|Add weight)$/), previous: mine.find((q) => /^Use previous set/.test(String(q.part.props.accessibilityLabel))),
    prevWord: text(/^Previous$/), prevValue: mine.filter((q) => q.part.type === 'Text' && / × /.test(said(q.part)) && !/ lb /.test(said(q.part))).pop(), bin: by(`remove-set-0-${c.at}`),
  };
  if (!parts.previous) { parts.prevValue = undefined; }
  return { row, next, parts, all };
}
/** Who gets a tap `down` pt under the pill: the last drawn button that holds the point, then the pill's own 6 pt reach (React Native's order). */
function under(l: Awaited<ReturnType<typeof look>>, down: number, share: number) {
  const { pill, previous, bin } = l.parts;
  const [x, y] = [pill!.x + pill!.width * share, foot(pill!) + down];
  const has = (q?: Placed) => !!q && x >= q.x && x <= right(q) && y >= q.y && y <= foot(q);
  if (has(bin)) return 'bin';
  if (has(previous)) return 'Previous';
  const slop = (pill!.part.props.hitSlop as { bottom: number } | undefined)?.bottom ?? 0;
  return down <= slop ? 'done' : 'nothing';
}
const over = (a: Placed, b: Placed) => Math.min(right(a), right(b)) - Math.max(a.x, b.x) > EPS && Math.min(foot(a), foot(b)) - Math.max(a.y, b.y) > EPS;
function faults(l: Awaited<ReturnType<typeof look>>): string[] {
  const bad: string[] = []; const { row, next, parts } = l;
  const f = (n: number) => n.toFixed(1);
  for (const [name, q] of Object.entries(parts)) {
    if (!q) continue;
    if (q.x < row.x - EPS || right(q) > right(row) + EPS) bad.push(`${name} x ${f(q.x)}..${f(right(q))} row ${f(row.x)}..${f(right(row))}`);
    if (q.y < row.y - EPS || foot(q) > foot(row) + EPS) bad.push(`${name} y ${f(q.y)}..${f(foot(q))} row ${f(row.y)}..${f(foot(row))}`);
  }
  const solid = ['label', 'weight', 'unit', 'reps', 'sec', 'value', 'pill', 'previous', 'bin'].map((k) => [k, parts[k]] as const).filter(([, q]) => q) as [string, Placed][];
  for (let i = 0; i < solid.length; i++) for (let j = i + 1; j < solid.length; j++) if (over(solid[i][1], solid[j][1])) bad.push(`${solid[i][0]} over ${solid[j][0]}`);
  if (next && foot(row) > next.y + EPS) bad.push('reaches into the next set');
  for (const k of ['weight', 'reps'] as const) {
    const q = parts[k]; if (!q) continue;
    const s = StyleSheet.flatten(q.part.props.style as object) as { fontSize: number }; const t = String(q.part.props.value || q.part.props.placeholder);
    const W: Record<string, number> = { '.': 0.3189, B: 0.6592, W: 1.0201 };
    const need = [...t].reduce((n, ch) => n + (W[ch] ?? 0.64698), 0) * s.fontSize * Dimensions.get('window').fontScale;
    if (q.width - 4 < need) bad.push(`${k} "${t}" needs ${f(need)} has ${f(q.width - 4)}`);
  }
  return bad;
}
const WIDTHS = [320, 360, 375, 390, 412, 440];
const TEXT = [0.823, 1, 1.118, 1.3, 1.353, 2, 3.143, 3.571];
it('coordinates', async () => {
  const out: string[] = [];
  for (const [width, fontScale, name] of [[320, 3.143, '135x8'], [375, 3.571, '135x8'], [390, 3.571, '135x10'], [390, 3.571, 'done set opened'], [440, 3.571, '137.5x10'], [390, 3.571, 'shut next timed 20x60'], [375, 3.571, 'shut, typed away 140x8'], [375, 2.643, '135x8'], [320, 2.643, '135x8'], [375, 1, 'shut, typed away 140x8'], [375, 1, 'shut next timed 20x60']] as const) {
    const p = { width, height: 844, fontScale };
    Dimensions.set({ window: { ...p, scale: 3 } });
    for (const which of ['now', 'main'] as const) {
      const l = await look(which, base.find((c) => c.name === name)!, p);
      out.push(`${which} ${width}/${fontScale} ${name}: row ${l.row.x},${l.row.y.toFixed(1)} ${l.row.width}x${l.row.height.toFixed(1)}; ` + Object.entries(l.parts).filter(([, q]) => q).map(([k, q]) => `${k} x${(q!.x - l.row.x).toFixed(1)}..${(right(q!) - l.row.x).toFixed(1)} y${(q!.y - l.row.y).toFixed(1)}..${(foot(q!) - l.row.y).toFixed(1)}`).join('; '));
    }
  }
  console.log(['LSXY', ...out].join('\nLSXY '));
});
it.skip.each(WIDTHS)('%s wide', async (width) => {
  const out: string[] = []; const worse: string[] = []; const taps: string[] = []; const wraps: string[] = [];
  for (const fontScale of TEXT) {
    const p = { width, height: 844, fontScale };
    Dimensions.set({ window: { ...p, scale: 3 } });
    for (const c of base) {
      const [now, then] = [await look('now', c, p), await look('main', c, p)];
      const [a, b] = [faults(now), faults(then)];
      const at = `${width}/${Math.round(fontScale * 100)} ${c.name}`;
      if (a.length) out.push(`NOW ${at}: ${a.join('; ')}${b.length ? ` (main: ${b.length} faults)` : ' (main: none)'}`);
      const beside = (l: typeof now) => { const { pill, reps, value } = l.parts; const q = (reps ?? value)!; return Math.abs(pill!.y + pill!.height / 2 - q.y - q.height / 2) < 3; };
      if (beside(now) !== beside(then)) wraps.push(`WRAP ${at}: main ${beside(then) ? 'beside' : 'under'}, now ${beside(now) ? 'beside' : 'under'}`);
      const hits = (l: typeof now) => [1, 3, 5, 8].map((d) => [0.1, 0.5, 0.9].map((x) => under(l, d, x)).join('/')).join(' | ');
      if (hits(now) !== hits(then)) taps.push(`TAP ${at}: now ${hits(now)} <> main ${hits(then)} (rows ${now.row.height.toFixed(0)} / ${then.row.height.toFixed(0)}; previous x ${now.parts.previous ? `${now.parts.previous.x.toFixed(0)}..${right(now.parts.previous).toFixed(0)}` : '-'} / ${then.parts.previous ? `${then.parts.previous.x.toFixed(0)}..${right(then.parts.previous).toFixed(0)}` : '-'})`);
    }
  }
  console.log([`LSOUT ${width}`, ...out, ...wraps, ...taps, ...worse].join('\nLSOUT '));
  expect(out.length).toBeGreaterThanOrEqual(0);
});
