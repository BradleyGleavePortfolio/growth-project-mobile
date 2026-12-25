/** LS round 2: every place of the row, by the phone's own hit test. Throwaway: prints facts, compared outside. */
import React from 'react';
import { Dimensions, ScrollView, StyleSheet } from 'react-native';
import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import { onPhone, type Part, type Placed } from '../testSupport/phoneScreen';

jest.mock('@expo/vector-icons', () => {
  const R = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  return { Ionicons: ({ name, size }: { name: string; size: number }) => R.createElement(View, { testID: `icon-${name}`, style: { width: size, height: size } }) };
});
jest.mock('../services/api', () => ({ __esModule: true, default: { get: jest.fn(async () => ({ data: {} })) } }));

import { ExerciseCard } from '../screens/client/active-workout/ExerciseCard';
import { ExerciseCard as MainCard } from '../screens/client/active-workout/MainExerciseCard';
import { makeStyles } from '../screens/client/active-workout/styles';
import { makeStyles as mainStyles } from '../screens/client/active-workout/mainStyles';
import type { SessionSet } from '../screens/client/active-workout/types';

jest.setTimeout(560000);
const colors = new Proxy({}, { get: () => '#101010' }) as never;
const realWindow = Dimensions.get('window');
afterEach(() => Dimensions.set({ window: realWindow }));
const s = (weight: number, reps: number, more: Partial<SessionSet> = {}): SessionSet => ({ weight, reps, completed: false, ...more });
const right = (q: Placed) => q.x + q.width;
const foot = (q: Placed) => q.y + q.height;
type Slop = Partial<Record<'top' | 'bottom' | 'left' | 'right', number>>;

type Info = { q?: Placed; kids: Part[]; mode: string; clip: boolean; text: boolean; h: { top: number; bottom: number; left: number; right: number } };
const cache = new WeakMap<Placed[], { of: Map<Part, Info>; root: Part }>();
function read(all: Placed[]) {
  const had = cache.get(all); if (had) return had;
  const of = new Map<Part, Info>();
  const place = new Map(all.map((q) => [q.part, q]));
  const add = (part: Part) => {
    const style = (StyleSheet.flatten(part.props?.style as object) ?? {}) as Record<string, unknown>;
    const kids = (part.children ?? []).filter((k): k is Part => typeof k !== 'string');
    of.set(part, { q: place.get(part), kids: part.type === 'Text' ? [] : [...kids].reverse(), mode: (part.props?.pointerEvents ?? style.pointerEvents ?? 'auto') as string,
      clip: /ScrollView/.test(part.type) || style.overflow === 'hidden' || style.overflow === 'scroll', text: part.type === 'Text', h: { top: 0, bottom: 0, left: 0, right: 0, ...(part.props?.hitSlop as Slop | undefined) } });
    kids.forEach(add);
  };
  const root = all.find((q) => /ScrollView/.test(q.part.type))!.part;
  add(root);
  const made = { of, root }; cache.set(all, made); return made;
}
/** RCTViewComponentView betterHitTest / TouchTargetHelper.kt: the part drawn last under the finger, button or not, then its parents. */
function path(all: Placed[], x: number, y: number): Part[] {
  const { of, root } = read(all);
  const go = (part: Part): Part[] | null => {
    const { q, kids, mode, clip, h } = of.get(part)!;
    if (mode === 'none') return null;
    const inside = !!q && x >= q.x - h.left && x < right(q) + h.right && y >= q.y - h.top && y < foot(q) + h.bottom;
    if (mode !== 'box-only') {
      if (!inside && clip) return null;
      for (const k of kids) { const got = go(k); if (got) { got.push(part); return got; } }
    }
    return inside && mode !== 'box-none' ? [part] : null;
  };
  return go(root) ?? [];
}
function who(all: Placed[], x: number, y: number): string {
  for (const part of path(all, x, y)) {
    const p = part.props as { accessibilityRole?: string; accessibilityLabel?: string; testID?: string };
    if (/TextInput/.test(part.type)) return /weight/.test(String(p.testID)) ? 'W' : 'R';
    if (p.accessibilityRole === 'button' || p.accessibilityRole === 'checkbox') {
      const id = String(p.testID ?? '');
      if (/^Use previous/.test(String(p.accessibilityLabel))) return 'prev';
      return id.startsWith('set-done') ? 'done' : id.startsWith('set-value') ? 'num' : id.startsWith('remove-set') ? 'bin' : String(p.accessibilityLabel);
    }
  }
  return '-';
}

type Case = { sets: SessionSet[]; previous: Array<SessionSet | undefined>; at: number; timed?: boolean; bw?: boolean; needs?: boolean; open?: boolean };
const tail = s(150, 8);
const CASES: Record<string, Case> = {
  later: { sets: [s(135, 8), s(140, 8), tail], previous: [s(135, 8), s(130, 8), s(130, 8)], at: 1 },
  laterLong: { sets: [s(135, 8), s(140, 10), tail], previous: [s(135, 8), s(137.5, 10), s(130, 8)], at: 1 },
  laterOpen: { sets: [s(135, 8), s(140, 8), tail], previous: [s(135, 8), s(130, 8), s(130, 8)], at: 1, open: true },
  laterLongOpen: { sets: [s(135, 8), s(140, 10), tail], previous: [s(135, 8), s(137.5, 10), s(130, 8)], at: 1, open: true },
  next: { sets: [s(140, 8), tail], previous: [s(130, 8), s(130, 8)], at: 0 },
  nextShort: { sets: [s(50, 5), tail], previous: [s(45, 5), s(45, 5)], at: 0 },
  laterShort: { sets: [s(50, 5), s(50, 5), tail], previous: [s(50, 5), s(45, 5), s(45, 5)], at: 1 },
  timedNext: { sets: [s(20, 60), s(20, 60)], previous: [s(20, 45), s(20, 45)], at: 0, timed: true },
  timedNextOpen: { sets: [s(20, 60), s(20, 60)], previous: [s(20, 45), s(20, 45)], at: 0, timed: true, open: true },
  timedLater: { sets: [s(20, 60), s(20, 60)], previous: [s(20, 60), s(20, 45)], at: 1, timed: true },
  bwLater: { sets: [s(0, 12, { prescribedZero: true }), s(0, 12, { prescribedZero: true })], previous: [s(0, 12), s(0, 10)], at: 1, bw: true },
  bigLater: { sets: [s(1000, 12), s(1002.5, 12)], previous: [s(1000, 12), s(1000, 10)], at: 1 },
  asksWeight: { sets: [s(0, 8), s(0, 8)], previous: [undefined, undefined], at: 0, needs: true },
};
type Look = 'head' | 'main' | 'old' | 'cure';
const flatStyles = makeStyles(colors);
const LOOKS: Record<Look, { Card: typeof ExerciseCard; styles: typeof flatStyles }> = {
  head: { Card: ExerciseCard, styles: flatStyles },
  main: { Card: MainCard as never, styles: mainStyles(colors) as never },
  old: { Card: ExerciseCard, styles: { ...flatStyles, previousOwnLine: { flexBasis: '100%' }, previousBesideBin: { flexGrow: 1, flexShrink: 1 } } as never },
  cure: { Card: ExerciseCard, styles: { ...flatStyles, previousOwnLine: { ...StyleSheet.flatten(flatStyles.previousOwnLine), pointerEvents: 'box-none' } } as never },
};

async function draw(look: Look, c: Case, width: number, fontScale: number) {
  const p = { width, height: 2400, fontScale };
  Dimensions.set({ window: { ...p, scale: 3 } });
  const { Card, styles } = LOOKS[look];
  const view = await render(
    <ScrollView>
      <Card exercise={{ exerciseId: 'bench', exerciseName: 'Bench press', sets: c.sets, ...(c.timed ? { unit: 'seconds' as const } : {}) }} exIdx={0} active previous={c.previous as SessionSet[]}
        bodyWeight={c.bw} needsWeight={c.needs} onUpdateSet={jest.fn()} onToggleSetComplete={jest.fn()} onAddSet={jest.fn()} onRemoveSet={jest.fn()} onRemoveExercise={jest.fn()} onOpenExerciseDetail={jest.fn()}
        colors={colors} styles={styles} />
    </ScrollView>,
  );
  if (c.open) { const b = view.queryByTestId(`set-value-0-${c.at}`); if (b) await act(async () => { fireEvent.press(b); }); }
  const all = onPhone([view.toJSON() as unknown as Part].flat(), p);
  await cleanup();
  return all;
}
const r1 = (n: number) => Math.round(n * 10) / 10;
function facts(all: Placed[], at: number) {
  const by = (id: string) => all.find((q) => q.part.props.testID === id);
  const row = by(`set-row-0-${at}`)!;
  const done = by(`set-done-0-${at}`)!;
  const line = all.filter((q) => /^Use previous set/.test(String(q.part.props.accessibilityLabel))).find((q) => q.y >= row.y - 60 && q.y <= foot(row) + 60 && inRow(row, q.part));
  function inRow(r: Placed, part: Part): boolean { const seek = (x: Part | string): boolean => typeof x !== 'string' && (x === part || (x.children ?? []).some(seek)); return seek(r.part); }
  const words = line ? all.filter((q) => q.part.type === 'Text' && (line.part.children ?? []).includes(q.part)) : [];
  const box = words.length ? { x0: Math.min(...words.map((q) => q.x)), x1: Math.max(...words.map(right)), y0: Math.min(...words.map((q) => q.y)), y1: Math.max(...words.map(foot)) } : null;
  // 1. the reach round the drawn done button
  const mid = [0.1, 0.5, 0.9].map((f) => done.x + done.width * f);
  const under = [1, 3, 5].map((d) => mid.map((x) => who(all, x, foot(done) + d)).join(','));
  const over = [1, 3, 5].map((d) => mid.map((x) => who(all, x, done.y - d)).join(','));
  const side = [1, 3, 5].map((d) => [who(all, done.x - d, done.y + done.height / 2), who(all, right(done) + d, done.y + done.height / 2)].join(','));
  // 2. each drawn control answers over its whole box
  const deaf: Record<string, string> = {};
  const own: Array<[string, Placed | undefined, string]> = [['done', done, 'done'], ['num', by(`set-value-0-${at}`), 'num'], ['bin', by(`remove-set-0-${at}`), 'bin'], ['W', by(`set-weight-0-${at}`), 'W'], ['R', by(`set-reps-0-${at}`), 'R'], ...words.map((w, i) => [`word${i}`, w, 'prev'] as [string, Placed, string])];
  for (const [name, q, want] of own) {
    if (!q) continue;
    const bad = new Set<string>(); let n = 0;
    for (const fx of [0.02, 0.25, 0.5, 0.75, 0.98]) for (const fy of [0.02, 0.25, 0.5, 0.75, 0.98]) { const w = who(all, q.x + q.width * fx, q.y + q.height * fy); if (w !== want) { bad.add(w); n++; } }
    if (n) deaf[name] = `${n}/25:${[...bad].join('+')}`;
  }
  // 3. where "Previous" takes a finger with none of its words there
  let far = 0, farAt: number[] = []; let lowUnderDone = 0;
  if (box && line) for (let y = line.y + 0.5; y <= foot(line); y += 5) for (let x = line.x + 0.5; x <= right(line); x += 5) {
    if (who(all, x, y) !== 'prev') continue;
    const word = words.reduce((m, w) => Math.min(m, Math.hypot(Math.max(w.x - x, 0, x - right(w)), Math.max(w.y - y, 0, y - foot(w)))), 1e9);
    const fromIndent = x < box.x0;
    if (!fromIndent && word > far) { far = word; farAt = [r1(x), r1(y)]; }
    if (y > foot(done) && y < foot(done) + 6 && x > done.x) lowUnderDone++;
  }
  return { row: [r1(row.x), r1(row.y), r1(right(row)), r1(foot(row))], done: [r1(done.x), r1(done.y), r1(right(done)), r1(foot(done))],
    prev: line ? [r1(line.x), r1(line.y), r1(right(line)), r1(foot(line))] : null, words: words.map((w) => [r1(w.x), r1(w.y), r1(right(w)), r1(foot(w))]),
    under, over, side, deaf, far: r1(far), farAt, lowUnderDone };
}

const SCALES = [0.823, 1, 1.118, 1.235, 1.353, 1.5, 1.786, 2, 2.143, 2.643, 3.1, 3.571];
describe.each([320, 360, 375, 390, 440])('%s wide', (width) => {
  it.each(Object.keys(CASES))('%s', async (name) => {
    const c = CASES[name];
    for (const scale of SCALES) {
      const out: Record<string, unknown> = {};
      const drawn: Partial<Record<Look, Placed[]>> = {};
      for (const look of ['head', 'main', 'old', 'cure'] as Look[]) { drawn[look] = await draw(look, c, width, scale); if (look !== 'old') out[look] = facts(drawn[look]!, c.at); }
      // the places before and after the repair, part by part
      const [a, b] = [drawn.old!, drawn.head!];
      let moved = a.length === b.length ? 0 : -1; const what: string[] = [];
      if (!moved) a.forEach((q, i) => {
        const z = b[i]; const isPrev = /^Use previous set/.test(String(q.part.props.accessibilityLabel));
        if (Math.abs(q.x - z.x) > 0.01 || Math.abs(q.y - z.y) > 0.01 || Math.abs(q.height - z.height) > 0.01 || (!isPrev && Math.abs(q.width - z.width) > 0.01)) { moved++; what.push(`${q.part.type}:${String(q.part.props.testID ?? q.part.props.accessibilityLabel ?? (q.part.children ?? [])[0])}`.slice(0, 60)); }
      });
      process.stdout.write(`ATK ${JSON.stringify({ name, width, scale, moved, what: what.slice(0, 4), ...out })}\n`);
    }
    expect(true).toBe(true);
  });
});
