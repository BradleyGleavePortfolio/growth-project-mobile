import React, { useState } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import NewPage from '../PlanExercisePage';
import OldPage from '../oldPlanExercisePage';
import * as newDraft from '../planDraft';
import * as oldDraft from '../oldPlanDraft';

const mockSearch = jest.fn();
jest.mock('../../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: { search: (p: unknown) => mockSearch(p), getById: async () => { throw { response: { status: 404 } }; } } }));
jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_400Regular_Italic: 1, useFonts: () => [true] }));
const row = (order: number, id: string, more: object = {}) => ({ order, exercise_external_id: id, key: id, sets: 3, reps_or_duration_seconds: 10, unit: 'reps', weight_lbs: null, rest_seconds: 120, superset_group_id: null, notes: null, alternatives: 0, was: null, added: false, ...more });
const DAY = { id: 'd', day: '2026-10-13', name: 'Full body A', type: 'strength', program: null, program_day: null, state: 'open', can_change: true, version: 'v1', note: null, kept_earlier: false, removed: [] };
const DAYS: Record<string, any[]> = {
  one: [row(1, 'squat', { notes: 'REPS. Easy' })],
  two: [row(1, 'squat', { weight_lbs: 0, rest_seconds: null }), row(2, 'squat', { weight_lbs: 187.55, was: { weight_lbs: 0, sets: 5 } })],
  three: [row(1, 'a'), row(2, 'b', { superset_group_id: 'g' }), row(3, 'c', { superset_group_id: 'g', sets: 4, weight_lbs: 25 }), row(4, 'd', { superset_group_id: 'g', sets: 100 }), row(5, 'e', { superset_group_id: 'h' }), row(6, 'f', { superset_group_id: 'h', unit: 'seconds', reps_or_duration_seconds: 3600 }), row(7, 'zz', { added: true })],
};
const rng = (seed: number) => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const as = (os: typeof Platform.OS) => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
const plainRows = (d: any) => JSON.stringify([d.rows, d.note, d.made, d.before && d.before.rows]);

async function run(Page: any, D: any, day: any[], at: number, seed: number, os: 'ios' | 'android', clientFirst: string | null) {
  as(os);
  const said: string[] = []; const seen: string[] = []; const told: string[] = []; let closed = 0;
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation((w: string) => { said.push(w); });
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  const start = D.openDraft({ ...DAY, exercises: day });
  const key = start.rows[at].key;
  function Day() {
    const [draft, setDraft] = useState(start);
    const [open, setOpen] = useState(true);
    if (!open) return null;
    return <Page draft={draft} rowKey={key} title="Full body A" letter="B" clientFirst={clientFirst} coachFirst={clientFirst ? 'Sam' : null} nameOf={(id: string) => (id === 'zz' ? undefined : `Name ${id}`)}
      onChange={(n: any) => { told.push(plainRows(n)); setDraft(n); }} onClose={() => { closed += 1; setOpen(false); }} />;
  }
  const page = await render(<QueryClientProvider client={client}><Day /></QueryClientProvider>);
  await screen.findByTestId('plan-exercise-done');
  const next = rng(seed); const pick = <T,>(of: T[]) => of[Math.floor(next() * of.length)];
  const LABELS = ['Increase sets', 'Decrease sets', 'Increase rounds', 'Decrease rounds', 'Increase reps', 'Decrease reps', 'Increase seconds', 'Decrease seconds', 'Increase load', 'Decrease load', 'Increase rest', 'Decrease rest', 'Move up', 'Move down', 'Move down', 'Move up'];
  const steps: string[] = [];
  const snap = () => seen.push(JSON.stringify(screen.toJSON(), (k, v) => (typeof v === 'function' ? 'fn' : v)));
  snap();
  for (let i = 0; i < 28; i += 1) {
    const kind = next();
    let step = '';
    if (kind < 0.55) { const l = pick(LABELS); const el = screen.queryByLabelText(l); step = l; if (el) await fireEvent.press(el); else step += ' (none)'; }
    else if (kind < 0.62) { const l = pick(['Reps', 'Seconds']); const el = screen.queryByRole('button', { name: l }); step = `unit ${l}`; if (el) await fireEvent.press(el); }
    else if (kind < 0.8) { const [l, t] = pick([['Load in pounds', '0'], ['Load in pounds', ''], ['Load in pounds', '187.55'], ['Load in pounds', '.5'], ['Load in pounds', '9999'], ['Load in pounds', 'abc'], ['Sets', '0'], ['Sets', '101'], ['Rounds', '101'], ['Rounds', '0'], ['Reps', '12'], ['Seconds', '3600']] as const); const el = screen.queryByLabelText(l, { exact: true }); step = `${l}=${t}`; if (el && el.props.onChangeText) { await fireEvent.changeText(el, t); snap(); if (next() < 0.6) await fireEvent(screen.getByLabelText(l), 'blur'); } }
    else if (kind < 0.93) { const t = pick(['', ' ', 'Slow', 'REPS. x', 'Slow \nand hard ', 'é'.repeat(500), 'x'.repeat(494)]); step = 'note'; await fireEvent.changeText(screen.getByTestId('plan-exercise-note'), t); }
    else if (kind < 0.95 && i > 14) { step = 'remove'; const el = screen.queryByText('Remove from this day'); if (el) await fireEvent.press(el); }
    else if (kind < 0.97 && i > 14) { step = 'back'; await fireEvent.press(screen.getByLabelText('Back')); }
    else if (i > 10) {
      step = 'swap'; await fireEvent.press(screen.getByText('Swap exercise')); snap();
      await fireEvent.changeText(screen.getByLabelText('Search exercise catalog'), 'leg'); await waitFor(() => screen.getByText('Leg Press'));
      snap(); await fireEvent.press(screen.getByText('Leg Press'));
    }
    steps.push(step); snap();
    if (closed) break;
  }
  await act(async () => { page.unmount(); });
  client.clear();
  return { steps, seen, told, said, closed };
}
beforeEach(() => { mockSearch.mockReset().mockResolvedValue({ data: { items: [{ id: 'press', name: 'leg press', bodyPart: 'legs' }], nextCursor: null, total: 1 } }); });
afterEach(() => { jest.restoreAllMocks(); as('ios'); });
const kinds = new Set<string>();
const cases = Array.from({ length: 36 }, (_x, i) => { const day = (['one', 'two', 'three'] as const)[i % 3]; return [i, day, i % DAYS[day].length, i % 2 ? 'ios' : 'android', i % 5 ? 'Jordan' : null] as const; });
it.each(cases)('walk %i of day %s, exercise %i on %s: the page of before and of now are the same letter for letter', async (seed, day, at, os, first) => {
  const before = await run(OldPage, oldDraft, DAYS[day], at, 1000 + seed * 77, os, first);
  const now = await run(NewPage, newDraft, DAYS[day], at, 1000 + seed * 77, os, first);
  before.steps.forEach((s) => kinds.add(s));
  expect(now.steps).toEqual(before.steps);
  expect(now.seen.length).toBe(before.seen.length);
  const off = now.seen.findIndex((s, i) => s !== before.seen[i]);
  expect(off).toBe(-1);
  expect([now.told, now.said, now.closed]).toEqual([before.told, before.said, before.closed]);
  expect(before.seen[0].length).toBeGreaterThan(5000);
});
it('the walks did something of everything', () => { expect([...kinds].filter((k) => !k.includes('(none)')).length).toBeGreaterThan(24); for (const k of ['swap', 'remove', 'note', 'back', 'Move up', 'Load in pounds=0']) expect([...kinds]).toContain(k); });
