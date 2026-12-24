import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import After from '../PlanExercisePage';
import Before from '../PlanExercisePageBefore';
import { openDraft } from '../planDraft';

const ROW = { order: 1, exercise_external_id: 'squat', sets: 3, reps_or_duration_seconds: 10, unit: 'reps', weight_lbs: null, rest_seconds: 120, superset_group_id: null, notes: null, alternatives: 0, was: null, added: false };
const G = { superset_group_id: 'g' };
const dayOf = (...exercises: object[]) => openDraft({ id: 'd', day: '2026-10-13', name: 'Full body A', type: 'strength', program: null, program_day: null, state: 'open', can_change: true, version: 'v1', note: null, kept_earlier: false, exercises, removed: [] } as never);
const STEPS: [string, string?][] = [['Increase sets'], ['Seconds'], ['Increase seconds'], ['Load in pounds', '187.5'], ['Load in pounds', ''], ['Load in pounds', '0'], ['Increase load'], ['Decrease rest'], ['Note for your client', 'Slow down '], ['Move down'], ['Decrease load'], ['Move up'], ['Reps']];
async function film(Page: typeof After, exercises: object[], name: string | undefined, client: string | null) {
  const draft = dayOf(...exercises);
  const told: unknown[] = [];
  const v = await render(<SafeAreaProvider initialMetrics={{ insets: { top: 47, bottom: 34, left: 0, right: 0 }, frame: { x: 0, y: 0, width: 390, height: 844 } }}><QueryClientProvider client={new QueryClient()}>
    <Page draft={draft} rowKey={draft.rows[0].key} letter="A" title="Full body A" clientFirst={client} coachFirst="Sam" nameOf={() => name} onChange={(d) => told.push(d.rows)} onClose={() => told.push('closed')} />
  </QueryClientProvider></SafeAreaProvider>);
  await screen.findByTestId('plan-exercise-done');
  // Only what a phone draws or reads: functions out, a style as the phone gets it.
  const shot = () => JSON.stringify(v.toJSON(), (k, x) => (k === 'style' && x ? require('react-native').StyleSheet.flatten(x) : x));
  const shots = [shot()];
  for (const [label, text] of STEPS) {
    const el = screen.queryByLabelText(label) ?? screen.queryByRole('button', { name: label });
    if (el) await act(async () => { if (text === undefined) await fireEvent.press(el); else await fireEvent.changeText(el, text); });
    shots.push(`${label} ${!!el} ${shot()}`);
  }
  await v.unmount();
  return { shots, told: JSON.stringify(told) };
}
it.each([
  ['one exercise', [ROW], 'Back squat', 'Jordan'], ['two', [{ ...ROW, weight_lbs: 185, notes: 'REPS. Chest up' }, { ...ROW, order: 2, exercise_external_id: 'bench' }], 'Back squat', null],
  ['a superset', [{ ...ROW, ...G, weight_lbs: 0 }, { ...ROW, order: 2, sets: 4, exercise_external_id: 'bench', ...G }, { ...ROW, order: 3 }], undefined, 'Jordan'],
] as const)('%s: drawn and told to the letter as before, at every step', async (_n, rows, name, client) => {
  const [a, b] = [await film(Before as never, [...rows], name, client), await film(After, [...rows], name, client)];
  b.shots.forEach((s, i) => expect(s).toBe(a.shots[i]));
  expect(b.told).toBe(a.told);
  expect(a.shots.filter((s) => / true /.test(s)).length).toBeGreaterThan(8);
  expect(new Set(a.shots).size).toBeGreaterThan(8);
});
