/** LO round 1 on growth-project-mobile#1235: the open set of a workout by the phone's own layout engine. */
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

import { ExerciseCard } from '../screens/client/active-workout/ExerciseCard';
import { makeStyles } from '../screens/client/active-workout/styles';
import type { SessionSet } from '../screens/client/active-workout/types';

jest.setTimeout(600000);
const colors = new Proxy({}, { get: () => '#101010' }) as never;
const EPS = 0.34;
type Phone = { width: number; height: number; fontScale: number };
const WIDE = [320, 375, 390, 440];
const realWindow = Dimensions.get('window');
const setPhone = (p: Phone) => Dimensions.set({ window: { width: p.width, height: p.height, scale: 3, fontScale: p.fontScale } });
afterEach(() => Dimensions.set({ window: realWindow }));
const lay = (view: RenderResult, p: Phone) => onPhone([view.toJSON() as unknown as Part].flat(), p);
const said = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(said).join(''));
const right = (q: Placed) => q.x + q.width;
const foot = (q: Placed) => q.y + q.height;
const flat = (q: Placed) => (StyleSheet.flatten(q.part.props.style as object) ?? {}) as Record<string, number | string>;
const alone = (q: Placed, text: string, p: Phone) => {
  const { fontFamily, fontSize, fontVariant } = flat(q);
  const row = { type: 'View', props: { style: { width: 90000, flexDirection: 'row' } }, children: [{ type: 'Text', props: { style: { fontFamily, fontSize, fontVariant } }, children: [text] }] };
  return onPhone([row as unknown as Part], p).find((x) => x.part.type === 'Text')!.width;
};
/** Is `part` inside `host`? */
const holds = (host: Part, part: Part): boolean => host === part || (host.children ?? []).some((c) => typeof c !== 'string' && holds(c, part));

type Case = { name: string; sets: SessionSet[]; i: number; props?: object; open?: boolean };
const todo = (weight: number, reps: number, more: Partial<SessionSet> = {}): SessionSet => ({ weight, reps, completed: false, ...more });
const prev = todo(130, 8);
const CASES: Case[] = [
  ...([[5, 1], [45, 12], [135, 8], [137.5, 100], [1000, 1000], [102.25, 10], [12345, 12345]] as const).flatMap(([w, r]) => [
    { name: `${w} x ${r}, Previous and the bin`, sets: [todo(w, r), todo(w, r)], i: 0, props: { previous: [prev, prev] }, open: true },
    { name: `${w} x ${r}, the bin alone`, sets: [todo(w, r), todo(w, r)], i: 0, open: true },
    { name: `${w} x ${r}, nothing under it`, sets: [todo(w, r)], i: 0, props: { onRemoveSet: undefined }, open: true },
    { name: `${w} x ${r}, not next, shut`, sets: [todo(w, r), todo(w, r)], i: 1, props: { previous: [prev, prev] } },
    { name: `${w} x ${r}, done, shut`, sets: [todo(w, r, { completed: true }), todo(w, r)], i: 0 },
  ]),
  { name: 'nothing typed, last time 137.5 x 12 shows', sets: [todo(0, 0)], i: 0, props: { previous: [todo(137.5, 12)] }, open: true },
  { name: 'body weight x 12', sets: [todo(0, 12, { prescribedZero: true })], i: 0, props: { bodyWeight: true, previous: [todo(0, 10)] }, open: true },
  { name: 'body weight 3600 sec', sets: [todo(0, 3600, { prescribedZero: true })], i: 0, props: { bodyWeight: true, timed: true, previous: [todo(0, 3600)] }, open: true },
  { name: '45 for 120 sec', sets: [todo(45, 120)], i: 0, props: { timed: true, previous: [todo(45, 90)] }, open: true },
  { name: 'asks for a weight', sets: [todo(0, 10)], i: 0, props: { needsWeight: true }, open: true },
];
async function draw(p: Phone, c: Case) {
  setPhone(p);
  const { timed, ...props } = (c.props ?? {}) as { timed?: boolean };
  const view = await render(
    <ScrollView>
      <ExerciseCard exercise={{ exerciseId: 'bench', exerciseName: 'Bench press', sets: c.sets, ...(timed ? { unit: 'seconds' as const } : {}) }} exIdx={0} active
        onUpdateSet={jest.fn()} onToggleSetComplete={jest.fn()} onAddSet={jest.fn()} onRemoveSet={jest.fn()} onRemoveExercise={jest.fn()} onOpenExerciseDetail={jest.fn()}
        colors={colors} styles={makeStyles(colors)} {...props} />
    </ScrollView>,
  );
  const shut = c.open ? view.queryByTestId(`set-value-0-${c.i}`) : null;
  if (shut) await act(async () => { fireEvent.press(shut); });
  const all = lay(view, p);
  await view.unmount();
  return all;
}
function look(all: Placed[], p: Phone, c: Case) {
  const bad: string[] = [];
  const row = all.find((q) => q.part.props.testID === `set-row-0-${c.i}`)!;
  const inside = all.filter((q) => q.part !== row.part && holds(row.part, q.part));
  const texts = inside.filter((q) => q.part.type === 'Text');
  const fields = inside.filter((q) => /TextInput/.test(q.part.type));
  if (c.open && fields.length !== 2) bad.push(`${fields.length} fields`);
  for (const f of fields) {
    const text = String(f.part.props.value || f.part.props.placeholder);
    const [room, needs] = [f.width - 2 * Number(flat(f).paddingHorizontal), alone(f, text, p)];
    if (room < needs) bad.push(`"${text}" needs ${needs.toFixed(1)} has ${room.toFixed(1)}`);
  }
  for (const t of texts) {
    for (const word of said(t.part).split(/\s+/).filter(Boolean)) {
      const needs = alone(t, word, p);
      if (t.width < needs - EPS) bad.push(`word "${word}" breaks: needs ${needs.toFixed(1)} has ${t.width.toFixed(1)}`);
    }
  }
  for (const q of [...texts, ...fields, ...inside.filter((x) => x.part.props.testID)]) {
    const what = String(q.part.props.testID ?? said(q.part));
    if (q.x < row.x - EPS || right(q) > right(row) + EPS) bad.push(`${what} stands ${q.x.toFixed(1)}..${right(q).toFixed(1)}, the row ${row.x.toFixed(1)}..${right(row).toFixed(1)}`);
    if (q.y < row.y - EPS || foot(q) > foot(row) + EPS) bad.push(`${what} hangs out: ${q.y.toFixed(1)}..${foot(q).toFixed(1)}, the row ${row.y.toFixed(1)}..${foot(row).toFixed(1)}`);
  }
  const said2 = [...texts, ...fields];
  for (let a = 0; a < said2.length; a++) for (let b = a + 1; b < said2.length; b++) {
    const [m, n] = [said2[a], said2[b]];
    if (m.x + EPS < right(n) - EPS && n.x + EPS < right(m) - EPS && m.y + EPS < foot(n) - EPS && n.y + EPS < foot(m) - EPS) {
      bad.push(`"${said(m.part) || m.part.props.value}" and "${said(n.part) || n.part.props.value}" over each other`);
    }
  }
  return bad;
}
// The phone's own five largest steps (React Native's multipliers for the accessibility sizes), measured and told.
it('the five accessibility sizes: what is not whole', async () => {
  const told: Record<string, string[]> = {};
  for (const fontScale of [1.786, 2.143, 2.643, 3.143, 3.571]) for (const width of WIDE) {
    const p = { width, height: 844, fontScale };
    const seen = new Set<string>();
    for (const c of CASES) for (const b of look(await draw(p, c), p, c)) seen.add(b);
    told[`${fontScale} at ${width}`] = [...seen];
  }
  expect(Object.fromEntries(Object.entries(told).filter(([, v]) => v.length > 0))).toEqual({});
});
it('the saved-workout edit, not touched by this change: what is not whole', async () => {
  const told: Record<string, string[]> = {};
  for (const fontScale of [1, 1.353, 2.143, 3.143, 3.571]) for (const width of WIDE) {
    const p = { width, height: 844, fontScale };
    const seen = new Set<string>();
    for (const [w, r] of [[135, 8], [137.5, 12], [1000, 100]]) {
      const c = { name: '', sets: [todo(w, r)], i: 0, props: { hideCompletion: true } };
      const all = await draw(p, c);
      for (const f of all.filter((q) => /TextInput/.test(q.part.type) && q.part.props.value)) {
        const text = String(f.part.props.value);
        const pad = Number(flat(f).paddingHorizontal ?? flat(f).padding ?? 0);
        const [room, needs] = [f.width - 2 * pad, alone(f, text, p)];
        if (room < needs) seen.add(`"${text}" needs ${needs.toFixed(1)} has ${room.toFixed(1)}`);
      }
    }
    told[`${fontScale} at ${width}`] = [...seen];
  }
  expect(Object.fromEntries(Object.entries(told).filter(([, v]) => v.length > 0))).toEqual({});
});
