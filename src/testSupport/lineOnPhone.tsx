/**
 * LINE-NOW-M, LINE-PAIR-M: a "Line by line" page as a phone's own engine lays it out, what the eye sees of it from top to
 * bottom, and the drawing's rules for it (its measure.js). Test code only: it stands beside the app's code, so the test hands
 * over its own testing library (declaredDependencies.test.ts).
 */
import React from 'react';
import { Dimensions, Platform, StyleSheet, type TextStyle } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { LineDraw } from '../screens/client/active-workout/line/LinePage';
import type { LineEngine } from '../screens/client/active-workout/line/lineModel';
import { foot, gap } from '../screens/client/active-workout/line/lineRules';
import type { SessionExercise } from '../screens/client/active-workout/types';
import { PHONES, type LinePhone } from './linePages';
import { onPhone, type Part, type Placed } from './phoneScreen';

export type Frame = 'wide' | 'square' | 'may' | null;
export const nothing = () => undefined;
export const NONE = { of: () => [], keep: nothing };
export const clipOf = (frame: Frame | undefined): LineDraw | null => (frame === null ? null
  : { kind: 'clip', shape: frame === 'square' ? 'square' : 'wide', sidesMayGo: frame !== 'wide' && frame !== 'square', draw: () => null });
export const exercise = (name: string, weight: number, reps: number, done: number, sets: number, note?: string): SessionExercise => ({
  exerciseId: name, exerciseName: name, restSec: 60, ...(note ? { coachNote: note } : {}),
  sets: Array.from({ length: sets }, (_, i) => ({ weight, reps, completed: i < done })),
});
export const engineOf = (exercises: SessionExercise[], last: number | null, seconds = 41): LineEngine => ({
  exercises, ready: true, needsWeight: () => false, bodyWeight: Object.fromEntries(exercises.map((e) => [e.exerciseId, e.sets[0].weight === 0])),
  history: last === null ? [] : [{ exercises: [{ exercise_name: exercises[0].exerciseName, sets_completed: 11, weight_per_set: Array(11).fill(last), reps_per_set: Array(11).fill(100) }] }],
  rest: { on: true, seconds, total: 90, add: nothing, end: nothing }, enter: nothing, toggle: nothing,
}) as unknown as LineEngine;

type Library = Pick<typeof import('@testing-library/react-native'), 'render' | 'screen'>;
export async function show(library: Library, phone: LinePhone, scale: number, page: React.ReactElement): Promise<Placed[]> {
  const [width, height, top, bottom] = PHONES[phone];
  const window = { width, height, scale: 3, fontScale: scale };
  Dimensions.set({ window, screen: window });
  await library.render(<SafeAreaProvider initialMetrics={{ insets: { top, bottom, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height } }}>{page}</SafeAreaProvider>);
  return placed(library, phone, scale);
}
/** The page as it stands now. (The library hands a new `screen` over with each render.) */
export function placed({ screen }: Library, phone: LinePhone, scale: number): Placed[] {
  const [width, height, top, bottom] = PHONES[phone];
  const json = screen.toJSON() as unknown as Part | Part[];
  return onPhone(Array.isArray(json) ? json : [json], { width, height, fontScale: scale, insets: { top, bottom, left: 0, right: 0 } });
}
export const named = (page: Placed[], testID: string) => page.filter((one) => one.part.props.testID === testID);
export const words = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(words).join(''));
export interface Ink { text: string; size: number; line: number; left: number; right: number; top: number; bottom: number; lines: number; kind: 'text' | 'time' | 'large' | 'clip' | 'box' | 'lit' }
/** What the eye sees in the middle, from top to bottom: letters from the tallest to the tail of a g, numbers to their green line. */
export function seen(page: Placed[]): Ink[] {
  const [middle] = named(page, 'line-middle');
  const [button] = named(page, 'line-button');
  const [chips] = named(page, 'line-chips');
  const marks = named(page, 'line-mark');
  const holds = [...named(page, 'line-weight'), ...named(page, 'line-reps')];
  const blocks = [...named(page, 'line-clip'), ...(chips ? [chips] : [])].map((one): Ink => ({
    text: '', size: 0, line: 0, left: one.x, right: one.x + one.width, top: one.y, bottom: one.y + one.height, lines: 1, kind: one === chips ? 'box' : 'clip',
  }));
  const texts = page.filter((one) => one.part.type === 'Text' && one.y + one.height > middle.y && one.y < button.y && !(chips && one.y > chips.y - 1 && one.y < chips.y + chips.height)).map((one): Ink => {
    const style = StyleSheet.flatten(one.part.props.style as TextStyle);
    const { fontSize: size, lineHeight: line, fontFamily } = style as { fontSize: number; lineHeight: number; fontFamily: string };
    const inter = fontFamily.startsWith('Inter');
    const pad = Number(style.paddingVertical ?? 0);
    const tall = 1.211 * size;
    const over = Platform.OS === 'ios' && line < tall ? tall - line : (tall - line) / 2;
    const top = one.y + pad - over;
    const lines = Math.round((one.height - 2 * pad) / line);
    const mark = marks.find((m) => m.y > one.y && m.y < one.y + 1.3 * size); // the numbers in one line share one height
    const high = String(style.fontVariant).includes('tabular');
    // A large number stands in its own tap area; the drawing takes it by that box, down to its green line.
    const box = high ? holds.filter((h) => page.indexOf(h) < page.indexOf(one)).at(-1) : undefined;
    const kind = box ? 'large' : high ? 'time' : fontFamily.includes('600') ? 'lit' : 'text';
    const foot = top + (lines - 1) * line + (inter ? 0.969 + 0.219 : high ? 0.924 + 0.016 : 0.924 + 0.281) * size;
    return {
      text: words(one.part), size, line, left: one.x, right: one.x + one.width, lines, kind,
      top: box ? box.y + Number(StyleSheet.flatten(box.part.props.style as TextStyle).paddingVertical) : top + (inter ? 0.235 : high ? 0.29 : 0.19) * size,
      bottom: box ? box.y + box.height - Number(StyleSheet.flatten(box.part.props.style as TextStyle).paddingVertical) : mark && kind === 'lit' ? mark.y + mark.height : foot,
    };
  });
  return [...blocks, ...texts].sort((a, b) => a.top - b.top);
}
/** What stands beside something else is one row with it. */
const rowsOf = (ink: Ink[]): Ink[] => ink.reduce<Ink[]>((rows, one) => {
  const before = rows[rows.length - 1];
  if (before && one.top < before.bottom - 3) { before.bottom = Math.max(before.bottom, one.bottom); before.right = Math.max(before.right, one.right); before.text += ` ${one.text}`; } else rows.push({ ...one });
  return rows;
}, []);

export const FIVE = Object.keys(PHONES) as LinePhone[];
export const SCALES = [1, 1.3];

/** The drawing's rules (measure.js) for one page: `inside` counts the rows of the group with the name in it. */
export function follows(phone: LinePhone, page: Placed[], what: string, group: { from: number; to: number }) {
  const [W, H, , bottomEdge] = PHONES[phone];
  const [middle] = named(page, 'line-middle');
  const content = page[page.indexOf(middle) + 1];
  const rows = rowsOf(seen(page));
  const scrolls = content.height > middle.height + 1;
  const bad: string[] = [];
  for (const row of seen(page)) {
    if (row.left < 24 - 0.09 * row.size - 0.6 || row.right > W - 24 + 12.5) bad.push(`"${row.text}" leaves the column: ${row.left} to ${row.right}`);
  }
  if (!scrolls && rows[rows.length - 1].bottom > middle.y + middle.height + 0.5) bad.push('something runs into the button');
  if (scrolls && !named(page, 'line-fade').length) bad.push('it scrolls and does not say so');
  const G = gap(W);
  const between: number[] = [];
  rows.forEach((row, i) => {
    if (!i) return;
    const room = row.top - rows[i - 1].bottom;
    if (i > group.from && i <= group.to) { if (room < 7 || room > 21.5) bad.push(`inside the group ${room} over "${row.text}"`); } else {
      between.push(room);
      if (room < 0.7 * G * (rows[i - 1].kind === 'time' ? 40 / G : /^Then /.test(row.text) ? (0.8 * 0.8) / 0.7 : rows[i - 1].kind === 'clip' && row.kind === 'text' && i === group.to ? 0.2 : 1) - 1.5) bad.push(`between two groups ${room} over "${row.text}"`);
    }
  });
  const [button] = named(page, 'line-button');
  expect(H - button.y - button.height).toBeCloseTo(foot(bottomEdge), 0);
  const above = button.y - rows[rows.length - 1].bottom;
  if (!scrolls && above < 29) bad.push(`${above} over the button`);
  const open = [...between, above].filter((room) => room > Math.max(65, G * 1.35));
  if (open.length > 1 && Math.max(...open) - Math.min(...open) > 3) bad.push(`more than one pause: ${open}`);
  expect([what, bad, bad.length ? rows.map((r) => [r.kind, r.text, r.top, r.bottom]) : 0]).toEqual([what, [], 0]);
  return { rows, scrolls };
}
