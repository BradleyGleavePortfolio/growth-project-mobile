/** LO seat, round 2, growth-project-mobile#1235: what a finger does on every point of the set rows, this head beside main. Throwaway. */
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
import { ExerciseCard as MainCard } from '../screens/client/zz-main-row/ExerciseCard';
import { makeStyles as mainStyles } from '../screens/client/zz-main-row/styles';
import type { SessionSet } from '../screens/client/active-workout/types';

jest.setTimeout(600000);
const colors = new Proxy({}, { get: () => '#101010' }) as never;
const realWindow = Dimensions.get('window');
afterEach(() => Dimensions.set({ window: realWindow }));
const todo = (weight: number, reps: number, more: Partial<SessionSet> = {}): SessionSet => ({ weight, reps, completed: false, ...more });

/** What the hit test needs of a part, read once: its frame with its reach, and the frame of all under it. */
type Box = { l: number; t: number; r: number; b: number };
type Node = { part: Part; way: string; clip: boolean; own: Box | null; all: Box; kids: Node[] };
function node(part: Part, at: Map<Part, Placed>): Node {
  const p = at.get(part);
  const props = part.props as { pointerEvents?: string; hitSlop?: Partial<Record<'top' | 'bottom' | 'left' | 'right', number>> };
  const style = (StyleSheet.flatten(part.props.style as object) ?? {}) as { pointerEvents?: string; overflow?: string };
  const s = { top: 0, bottom: 0, left: 0, right: 0, ...props.hitSlop };
  const own = p ? { l: p.x - s.left, t: p.y - s.top, r: p.x + p.width + s.right, b: p.y + p.height + s.bottom } : null;
  const kids = part.type === 'Text' ? [] : (part.children ?? []).filter((c): c is Part => typeof c !== 'string').map((c) => node(c, at));
  const boxes = [...(own ? [own] : []), ...kids.map((k) => k.all)];
  const all = { l: Math.min(...boxes.map((q) => q.l)), t: Math.min(...boxes.map((q) => q.t)), r: Math.max(...boxes.map((q) => q.r)), b: Math.max(...boxes.map((q) => q.b)) };
  return { part, way: props.pointerEvents ?? style.pointerEvents ?? 'auto', clip: style.overflow === 'hidden', own, all, kids };
}
const holds = (q: Box | null, x: number, y: number) => !q || (x >= q.l && x < q.r && y >= q.t && y < q.b);
/** The phone's own hit test (RCTViewComponentView.betterHitTest, TouchTargetHelper.kt): the last child first, a box without a child under the finger takes it itself. */
function target(n: Node, x: number, y: number, path: Part[]): Part[] | null {
  if (n.way === 'none' || !holds(n.all, x, y)) return null;
  const inside = holds(n.own, x, y);
  if (!inside && n.clip) return null;
  const here = [...path, n.part];
  if (n.way !== 'box-only') for (let i = n.kids.length - 1; i >= 0; i--) { const hit = target(n.kids[i], x, y, here); if (hit) return hit; }
  return inside && n.way !== 'box-none' ? here : null;
}
function does(path: Part[] | null): string {
  for (const part of [...(path ?? [])].reverse()) {
    const { accessibilityRole: role, accessibilityLabel: label, testID } = part.props as Record<string, string | undefined>;
    if (/TextInput/.test(part.type)) return `field:${testID}`;
    if (role !== 'button' && role !== 'checkbox') continue;
    if (/^Use previous set/.test(label ?? '')) return `previous:${/set (\d+)/.exec(label!)![1]}`;
    return testID ?? label ?? 'add';
  }
  return '-';
}

const COACH_ADDED = { name: 'week with more weight', sets: [todo(140, 8), todo(140, 8), todo(140, 8)], previous: [todo(135, 8), todo(135, 8), todo(135, 8)] };
const CASES: Array<{ name: string; sets: SessionSet[]; previous?: SessionSet[]; open?: number; timed?: boolean; bodyWeight?: boolean }> = [
  COACH_ADDED,
  { ...COACH_ADDED, name: 'the same, set 2 open', open: 1 },
  { name: 'half pounds, ten and twelve', sets: [todo(142.5, 10), todo(142.5, 12), todo(1005, 12)], previous: [todo(137.5, 10), todo(137.5, 12), todo(1002.5, 12)] },
  { name: 'timed', sets: [todo(20, 60), todo(20, 60)], previous: [todo(20, 45), todo(20, 45)], timed: true },
  { name: 'body weight', sets: [todo(0, 12, { prescribedZero: true }), todo(0, 12, { prescribedZero: true })], previous: [todo(0, 10), todo(0, 10)], bodyWeight: true },
  { name: 'one done, the last plain', sets: [todo(140, 8, { completed: true }), todo(140, 8), todo(135, 8)], previous: [todo(135, 8), todo(135, 8), todo(135, 8)] },
];
type Styles = ReturnType<typeof makeStyles>;
const head = makeStyles(colors);
const VARIANTS: Record<string, { Card: typeof ExerciseCard; styles: Styles }> = {
  main: { Card: MainCard as never, styles: mainStyles(colors) as never },
  r1: { Card: ExerciseCard, styles: { ...head, previousOwnLine: { flexBasis: '100%' }, previousBesideBin: { flexGrow: 1, flexShrink: 1 } } as never },
  head: { Card: ExerciseCard, styles: head },
  mend: { Card: ExerciseCard, styles: { ...head, previousOwnLine: { ...StyleSheet.flatten(head.previousOwnLine), pointerEvents: 'box-none' } } as never },
};

async function draw(which: string, c: (typeof CASES)[number], width: number, fontScale: number) {
  const phone = { width, height: 2400, fontScale };
  Dimensions.set({ window: { ...phone, scale: 3 } });
  const { Card, styles } = VARIANTS[which];
  const saved = jest.fn(); const done = jest.fn(); const bin = jest.fn();
  const view = await render(
    <ScrollView>
      <Card exercise={{ exerciseId: 'bench', exerciseName: 'Bench press', sets: c.sets, ...(c.timed ? { unit: 'seconds' as const } : {}) }} exIdx={0} active previous={c.previous} bodyWeight={c.bodyWeight}
        onUpdateSet={saved} onToggleSetComplete={done} onAddSet={jest.fn()} onRemoveSet={bin} onRemoveExercise={jest.fn()} onOpenExerciseDetail={jest.fn()} colors={colors} styles={styles} />
    </ScrollView>,
  );
  if (c.open != null) await act(async () => { fireEvent.press(view.getByTestId(`set-value-0-${c.open}`)); });
  const tree = [view.toJSON() as unknown as Part].flat();
  const placed = onPhone(tree, phone);
  const at = new Map(placed.map((q) => [q.part, q]));
  const by = (id: string) => placed.find((q) => q.part.props.testID === id);
  const rows = c.sets.map((_, i) => by(`set-row-0-${i}`)!);
  const nodes = tree.map((t) => node(t, at)).reverse();
  const finger = (x: number, y: number) => { for (const t of nodes) { const hit = target(t, x, y, []); if (hit) return does(hit); } return '-'; };
  return { view, placed, by, rows, finger, saved, done, bin };
}
const buttonsOf = (placed: Placed[]) => placed.filter((q) => ['button', 'checkbox'].includes(String(q.part.props.accessibilityRole)) && /^(Use previous|As planned|Remove set|Set \d|Mark set)/.test(String(q.part.props.accessibilityLabel)));
const out: string[] = [];
afterAll(() => { console.log(`LOMAP\n${out.join('\n')}\nLOEND`); });

const began = Date.now();
const SIZES = [320, 375, 390, 440].flatMap((w) => [1, 1.35, 2, 3.1].map((f) => [w, f] as const));
describe.each(SIZES)('%s wide, text x %s', (width, fontScale) => {
  it.each(CASES.map((c) => [c.name, c] as const))('%s', async (name, c) => {
    const drawn: Record<string, Awaited<ReturnType<typeof draw>>> = {};
    for (const v of Object.keys(VARIANTS)) { drawn[v] = await draw(v, c, width, fontScale); }
    const at = `${width} x${fontScale} ${name}`;
    // 1. Nothing moved from round 1 to this head but the width of "Previous".
    const [a, b] = [drawn.r1.placed, drawn.head.placed];
    const moved = a.filter((q, i) => {
      const o = b[i];
      const own = /^Use previous/.test(String(q.part.props.accessibilityLabel));
      return Math.abs(q.x - o.x) > 0.01 || Math.abs(q.y - o.y) > 0.01 || Math.abs(q.height - o.height) > 0.01 || (!own && Math.abs(q.width - o.width) > 0.01);
    });
    // 2. The map of the finger, row by row, each measured from the foot of its row's top.
    const map: Record<string, Record<string, { n: number; box: [number, number, number, number] }>> = {};
    const grew: string[] = [];
    drawn.head.rows.forEach((row, i) => {
      const base = drawn.main.rows[i];
      const same = Math.abs(row.height - base.height) < 0.01;
      for (let y = 0.5; y < row.height; y += 1) for (let x = 0.5; x < width; x += 4) {
        const got: Record<string, string> = {};
        for (const v of Object.keys(VARIANTS)) got[v] = drawn[v].finger(x, drawn[v].rows[i].y + y);
        if (/^previous/.test(got.head) && Number(got.head.split(':')[1]) !== i + 1) grew.push(`row ${i} gives ${got.head}`);
        for (const [one, two] of [['main', 'head'], ['main', 'r1'], ['main', 'mend'], ['r1', 'head'], ['head', 'mend']]) {
          if (got[one] === got[two] || (one === 'main' && !same)) continue;
          const k = `${one}>${two}`; const w = `row${i} ${got[one].replace(/-0-\d|:\S+/, '')} -> ${got[two].replace(/-0-\d|:\S+/, '')}`;
          const m = ((map[k] ??= {})[w] ??= { n: 0, box: [x, y, x, y] });
          m.n++; m.box = [Math.min(m.box[0], x), Math.min(m.box[1], y), Math.max(m.box[2], x), Math.max(m.box[3], y)];
        }
      }
      if (!same) (map['main>head'] ??= {})[`row${i} height ${base.height.toFixed(1)} -> ${row.height.toFixed(1)}`] = { n: 0, box: [0, 0, 0, 0] };
    });
    for (const k of Object.keys(map)) for (const [w, m] of Object.entries(map[k])) out.push(`${at} | ${k} | ${w} | ${m.n} pts x ${m.box[0]}-${m.box[2]} y ${m.box[1]}-${m.box[3]}`);
    // 3. Every button of a row does its own work in its middle, and is 44 high or more.
    const deaf = buttonsOf(drawn.head.placed).filter((q) => {
      const label = String(q.part.props.accessibilityLabel);
      const want = /^Use previous set (\d+)/.exec(label) ? `previous:${/^Use previous set (\d+)/.exec(label)![1]}` : String(q.part.props.testID);
      return drawn.head.finger(q.x + q.width / 2, q.y + q.height / 2) !== want || q.height < 43.9;
    }).map((q) => `${q.part.props.accessibilityLabel} ${q.width.toFixed(0)} x ${q.height.toFixed(0)}`);
    const wide = (v: string) => buttonsOf(drawn[v].placed).filter((q) => /^Use previous/.test(String(q.part.props.accessibilityLabel))).map((q) => `${q.x.toFixed(0)}-${(q.x + q.width).toFixed(0)}h${q.height.toFixed(0)}`).join(',');
    if (name === CASES[0].name) out.push(`${at} | seconds so far ${Math.round((Date.now() - began) / 1000)}`);
    out.push(`${at} | width of Previous | main ${wide('main')} | r1 ${wide('r1')} | head ${wide('head')}`);
    expect({ moved: moved.length, grew, deaf }).toEqual({ moved: 0, grew: [], deaf: [] });
  });
});

describe('the strip 1 to 6 points under "As planned", text as shipped', () => {
  it.each([375, 390, 440].flatMap((w) => ['main', 'head', 'mend'].map((v) => [w, v] as const)))('%s wide, %s: marks set 2 done', async (width, v) => {
    const d = await draw(v, COACH_ADDED, width, 1);
    const pill = d.by('set-done-0-1')!;
    const got = [1, 2, 3, 4, 5].map((n) => d.finger(pill.x + pill.width / 2, pill.y + pill.height + n));
    expect(got).toEqual(Array(5).fill('set-done-0-1'));
  });
});

describe('by hand: type in Set 1, close the pad beside "Previous" of Set 2', () => {
  it.each(['main', 'r1', 'head', 'mend'])('%s', async (v) => {
    const d = await draw(v, COACH_ADDED, 375, 1);
    await act(async () => { fireEvent.changeText(d.view.getByTestId('set-weight-0-0'), '145'); });
    const line = d.placed.filter((q) => /^Use previous set 2/.test(String(q.part.props.accessibilityLabel)))[0];
    const spots = [200, 240, 280, 320, 335].map((x) => d.finger(x, line.y + 22));
    expect(spots).toEqual(Array(5).fill('-'));
    expect(d.saved.mock.calls).toEqual([[0, 0, 'weight', 145]]);
  });
});
