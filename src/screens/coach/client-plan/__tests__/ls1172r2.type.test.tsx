/** LS lens, round 2: a weight typed over an old one, letter by letter; the count of the last row after arrows, swaps, undo and removal. */
import React, { useState } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import StepperField from '../../../../components/coach/workout-builder/StepperField';
import MainStepper from '../../../../components/coach/workout-builder/LsMainStepper';
import { lightTokens } from '../../../../theme/tokens';
import PlanExercisePage from '../PlanExercisePage';
import { addRow, blocksIn, openDraft, removeRow, stepBack, type PlanDraft } from '../planDraft';
import type { PlanDay, PlanRow } from '../planTypes';

jest.setTimeout(600000);
const mockSearch = jest.fn();
jest.mock('../../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: { search: (p: unknown) => mockSearch(p), getById: () => Promise.reject(new Error('no')) } }));

const row = (order: number, id: string, more: Partial<PlanRow> = {}): PlanRow => ({ order, exercise_external_id: id, key: id, sets: 3, reps_or_duration_seconds: 10, unit: 'reps', weight_lbs: null, rest_seconds: 120, superset_group_id: null, notes: null, alternatives: 0, was: null, added: false, ...more } as PlanRow);
const dayOf = (...exercises: PlanRow[]) => openDraft({ id: 'd', day: '2026-10-13', name: 'Full body A', type: 'strength', program: null, program_day: null, state: 'open', can_change: true, version: 'v1', note: null, kept_earlier: false, removed: [], exercises } as unknown as PlanDay);
const G = { superset_group_id: 'g' }; const H = { superset_group_id: 'h' };
const seven = (first: Partial<PlanRow> = {}) => dayOf(row(1, 'a', first), row(2, 'b', G), row(3, 'c', G), row(4, 'd', G), row(5, 'e'), row(6, 'f', H), row(7, 'g', H));

let day: PlanDraft; const closed = jest.fn();
function Day({ start, rowKey }: { start: PlanDraft; rowKey: string }) {
  const [draft, setDraft] = useState(start); const [open, setOpen] = useState(true);
  day = draft;
  if (!open) return null;
  return <PlanExercisePage draft={draft} rowKey={rowKey} title="T" clientFirst="Jordan" coachFirst="Sam" nameOf={(id) => `Name ${id}`}
    letter={String.fromCharCode(65 + blocksIn(draft.rows).findIndex((b) => b.some((r) => r.key === rowKey)))} onChange={setDraft} onClose={() => { closed(); setOpen(false); }} />;
}
const open = (start: PlanDraft, rowKey = start.rows[0].key) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } })}><Day start={start} rowKey={rowKey} /></QueryClientProvider>);
const tap = (label: string) => fireEvent.press(screen.getByLabelText(label));
const LOAD = 'Load in pounds';
/** A phone's box: what the tap selects, the caret at the end, the greatest length; it holds what the app gives back. */
class Phone {
  selected = false;
  constructor(readonly label: string) {}
  get props() { return screen.getByLabelText(this.label).props; }
  async focus() { await fireEvent(screen.getByLabelText(this.label), 'focus'); this.selected = this.props.selectTextOnFocus === true && this.props.value !== ''; }
  async key(k: string) {
    const now = String(this.props.value);
    const next = k === '<' ? (this.selected ? '' : now.slice(0, -1)) : (this.selected ? k : now + k).slice(0, this.props.maxLength);
    this.selected = false;
    if (next !== now) await fireEvent.changeText(screen.getByLabelText(this.label), next);
  }
  async keys(ks: string) { for (const k of ks) await this.key(k); }
  async blur() { await fireEvent(screen.getByLabelText(this.label), 'blur'); this.selected = false; }
}
let seed = 1; const rnd = (n: number) => { seed = (seed * 48271) % 2147483647; return seed % n; };
beforeEach(() => { jest.clearAllMocks(); jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined); });
afterEach(() => { jest.restoreAllMocks(); });
const weight = () => day.rows[0].weight_lbs;

it.each([[185, '200', '200', 200], [185, '42,5', '42.5', 42.5], [22.5, '7', '7', 7], [2000, '5', '5', 5], [185, '0', '0', null], [185, '<', '', null], [185, '<200', '200', 200], [185, '.5', '.5', 0.5],
  [null, '95', '95', 95], [0, '95', '95', 95], [185, '20<5', '25', 25], [185, '1000', '1000', 1000], [185, '2000', '2000', 2000], [185, '187.55', '187.5', 187.5]] as const)('over %s the keys %s show %s and give %s', async (from, keys, shown, gives) => {
  await open(seven({ weight_lbs: from }));
  const box = new Phone(LOAD);
  await box.focus(); await box.keys(keys);
  expect([box.props.value, weight() || null]).toEqual([shown, gives]);
  await box.blur();
  expect([box.props.value, weight() || null]).toEqual([gives === null ? '' : String(gives), gives]);
  // Once more with what stands there now selected: only the new number is left.
  await box.focus(); await box.keys('135');
  expect([box.props.value, weight()]).toEqual(['135', 135]);
  // Emptied and typed again without leaving the box.
  await box.keys('<<<'); expect([box.props.value, weight() || null]).toEqual(['', null]);
  await box.keys('60'); expect([box.props.value, weight()]).toEqual(['60', 60]);
  await tap('Increase load'); expect([box.props.value, weight()]).toEqual(['65', 65]);
  await box.keys('0'); expect([box.props.value, weight()]).toEqual(['650', 650]); // the caret stands at the end after the tap on plus
  await box.blur();
  await tap('Done');
  expect(stepBack(day).rows[0].weight_lbs).toBe(from); // the visit was one step
});

it('400 random runs of keys in the weight: the box, the draft and "Jordan sees" never part', async () => {
  const wrong: string[] = [];
  for (let run = 0; run < 400; run += 1) {
    seed = run * 7919 + 11;
    const from = [null, 0, 5, 185, 187.5, 2000, 22.0462][rnd(7)];
    const view = await open(seven({ weight_lbs: from }));
    const box = new Phone(LOAD); await box.focus(); let log = `${from}:`; let inUse = true;
    for (let i = 0; i < 9; i += 1) {
      const k = '0123456789.,<<BF+-'[rnd(18)]; log += k;
      if (k === 'B') { await box.blur(); inUse = false; } else if (k === 'F') { await box.focus(); inUse = true; } else if (k === '+' || k === '-') {
        const label = k === '+' ? 'Increase load' : 'Decrease load';
        if (!screen.getByLabelText(label).props.accessibilityState.disabled) { const was = weight() ?? 0; await tap(label); const want = Math.min(2000, Math.max(0, was + (k === '+' ? 5 : -5))); if (Math.abs((weight() ?? 0) - Math.round(want * 10) / 10) > 1e-9) wrong.push(`${log} step ${was} -> ${weight()}`); }
      } else { if (!inUse) { await box.focus(); inUse = true; } await box.key(k); }
      const shown = parseFloat(String(box.props.value) || '0') || 0;
      if (Math.abs(shown - (weight() ?? 0)) > 1e-9) wrong.push(`${log} box ${box.props.value} draft ${weight()}`);
      const sees = String(screen.getByTestId('plan-exercise-sees').props.accessibilityLabel);
      const w = weight();
      if ((w ? !sees.includes(`${w} pound`) : /10, [\d.]+ pound/.test(sees))) wrong.push(`${log} sees ${sees} draft ${w}`);
    }
    await box.blur();
    if (String(box.props.value) !== (weight() ? String(weight()) : '')) wrong.push(`${log} left: ${box.props.value} / ${weight()}`);
    // The quick way with one thumb always ends in the number typed.
    const n = String(1 + rnd(2000)); await box.focus(); await box.keys(n); if (weight() !== Number(n)) wrong.push(`${log} typed ${n} got ${weight()}`);
    await view.unmount();
  }
  expect(wrong.slice(0, 12)).toEqual([]);
});

it('the counts of the builder do the same as on main in 600 random runs', async () => {
  const wrong: string[] = [];
  function Pair({ Field, log, min, step, start }: { Field: typeof MainStepper; log: number[]; min: number; step: number; start: number }) {
    const [v, setV] = useState(start);
    return <Field label="Box" spoken="box" value={v} min={min} step={step} sc={lightTokens} onChange={(n) => { log.push(n); setV(n); }} />;
  }
  for (let run = 0; run < 600; run += 1) {
    const [min, step, start] = [[1, 1, 3], [1, 5, 45], [0, 15, 120], [0, 15, 0], [1, 1, 9999]][run % 5];
    const got: string[] = [];
    for (const Field of [MainStepper, StepperField]) {
      seed = run * 104729 + 3; const log: number[] = []; let seen = '';
      const view = await render(<Pair Field={Field as typeof MainStepper} log={log} min={min} step={step} start={start} />);
      const box = new Phone('Box'); await box.focus();
      for (let i = 0; i < 9; i += 1) {
        const k = '0123456789<<<BF+-'[rnd(17)];
        if (k === 'B') await box.blur(); else if (k === 'F') await box.focus(); else if (k === '+' || k === '-') { const l = k === '+' ? 'Increase box' : 'Decrease box'; if (!screen.getByLabelText(l).props.accessibilityState.disabled) await tap(l); } else await box.key(k);
        seen += `${k}${box.props.value}|`;
      }
      got.push(`${seen} ${log.join()}`); await view.unmount();
    }
    if (got[0] !== got[1]) wrong.push(got.join(' <> '));
  }
  expect(wrong.slice(0, 5)).toEqual([]);
});

const place = () => screen.queryAllByText(/^Exercise \d+ of \d+$/).map((t) => [t.props.children].flat().join(''));
it('300 random runs of arrows, removals, undo, added exercises and changes: the place in sight is the place in the draft, said once per arrow', async () => {
  const wrong: string[] = []; const spoken = jest.mocked(AccessibilityInfo.announceForAccessibility);
  for (let run = 0; run < 300; run += 1) {
    seed = run * 6007 + 5; let start = seven(); let log = '';
    for (let visit = 0; visit < 3; visit += 1) {
      for (let i = rnd(3); i > 0; i -= 1) { const w = rnd(3); if (w === 0) start = removeRow(start, start.rows[rnd(start.rows.length)].key); else if (w === 1) start = addRow(start, 'z'); else start = stepBack(start); }
      const at = rnd(start.rows.length); const { key } = start.rows[at];
      const view = await open(start, key); log += ` open ${at + 1}/${start.rows.length}`;
      const check = () => {
        const want = day.rows.length > 1 ? [`Exercise ${day.rows.findIndex((r) => r.key === key) + 1} of ${day.rows.length}`] : [];
        if (JSON.stringify(place()) !== JSON.stringify(want)) wrong.push(`${log}: ${place()} not ${want}`);
      };
      check();
      for (let i = 0; i < 6; i += 1) {
        const w = rnd(4);
        if (w < 3) {
          const way = w === 0 ? 'up' : 'down'; const label = `Move ${way}`; spoken.mockClear();
          const off = screen.getByLabelText(label).props.accessibilityState.disabled; const was = place()[0];
          if (!off) await tap(label);
          log += ` ${way}`;
          if (spoken.mock.calls.length !== (off ? 0 : 1) || (!off && (spoken.mock.calls[0][0] !== place()[0] || was === place()[0]))) wrong.push(`${log}: said ${JSON.stringify(spoken.mock.calls)} in sight ${place()} was ${was}`);
        } else { await tap('Increase reps'); log += ' reps'; }
        check();
      }
      if (day.rows.length > 1 && rnd(4) === 0) { await fireEvent.press(screen.getByText('Remove from this day')); log += ' remove'; if (day.rows.some((r) => r.key === key)) wrong.push(`${log}: still there`); } else await tap('Back');
      start = day; await view.unmount();
    }
  }
  expect(wrong.slice(0, 8)).toEqual([]);
});

it.each(['ios', 'android'] as const)('%s: after a swap the place is the same, also while the sheet slides away; stepped back it is the same', async (os) => {
  jest.replaceProperty(Platform, 'OS', os);
  mockSearch.mockResolvedValue({ data: { items: [{ id: 'zz', name: 'leg press', bodyPart: 'legs' }], nextCursor: null, total: 1 } });
  const start = seven(); const view = await open(start, start.rows[2].key);
  expect(place()).toEqual(['Exercise 3 of 7']);
  await tap('Move down'); expect(place()).toEqual(['Exercise 4 of 7']);
  await tap('Move down'); expect(place()).toEqual(['Exercise 5 of 7']); // at the edge the whole superset goes past E
  await fireEvent.press(screen.getByText('Swap exercise'));
  await fireEvent.changeText(screen.getByLabelText('Search exercise catalog'), 'leg');
  await waitFor(() => screen.getByText('Leg Press'), { timeout: 4000 });
  await fireEvent.press(screen.getByText('Leg Press'));
  if (os === 'ios') { expect(place()).toEqual(['Exercise 5 of 7']); await act(async () => screen.getByTestId('exercise-find-sheet', { includeHiddenElements: true }).props.onDismiss()); }
  expect(closed).toHaveBeenCalledTimes(1);
  const after = day; await view.unmount();
  const again = await open(stepBack(after), start.rows[2].key); expect(place()).toEqual(['Exercise 5 of 7']); await again.unmount();
  await open(stepBack(stepBack(after)), start.rows[2].key); expect(place()).toEqual(['Exercise 4 of 7']);
});
