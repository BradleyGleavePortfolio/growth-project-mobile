/** LO 1197, throwaway: the page of before (client-plan-old, main) and the page of now, driven by the same random taps. */
import React, { useState } from 'react';
import { AccessibilityInfo, Dimensions, Platform, StyleSheet } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { onPhone, type Part } from '../../../../testSupport/phoneScreen';
import NewPage from '../PlanExercisePage';
import OldPage from '../../client-plan-old/PlanExercisePage';
import * as now from '../planDraft';
import * as was from '../../client-plan-old/planDraft';
import type { PlanDay } from '../planTypes';

const mockSearch = jest.fn();
jest.mock('../../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: { search: (p: unknown) => mockSearch(p), getById: () => Promise.reject({ response: { status: 404 } }) } }));
let mockItalicIsThere = true;
jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_400Regular_Italic: 1, useFonts: () => [mockItalicIsThere] }));

const NAMES: Record<string, string> = { squat: 'Back squat', bench: 'Bench press', pull: 'Pull-up', push: 'Push-up', press: 'Leg press', 'seed:leg curl': 'Leg curl' };
const dice = (seed: number) => { let a = seed * 7919 + 13; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const picker = (r: () => number) => <T,>(...of: T[]): T => of[Math.floor(r() * of.length)];
function dayFor(seed: number, most = 6): PlanDay {
  const r = dice(seed); const pick = picker(r);
  const n = 1 + Math.floor(r() * most);
  let g: string | null = null;
  const exercises = Array.from({ length: n }, (_, i) => {
    g = pick(g, g, null, `g${i}`, '');
    const id = pick('squat', 'bench', 'pull', 'push', 'zz-91');
    const e: Record<string, unknown> = {
      order: i + 1, exercise_external_id: id, key: pick(id, 'press'), sets: pick(1, 3, 4, 100), reps_or_duration_seconds: pick(1, 5, 10, 45), unit: pick('reps', 'seconds'),
      weight_lbs: pick(null, 0, 5, 185, 187.5, 2000), rest_seconds: pick(null, 0, 60, 90, 120), superset_group_id: g,
      notes: pick(null, 'Slow', 'REPS. Easy pace', 'SECONDS. 1 mile', ' '), alternatives: 0, added: pick(true, false, false), was: null,
    };
    e.was = pick(null, null, { weight_lbs: 0 }, { weight_lbs: 45, reps_or_duration_seconds: 9 }, { exercise_external_id: 'press', notes: 'First' }, { rest_seconds: null });
    return e;
  });
  return { id: 'd', day: '2026-10-13', name: 'Full body A', type: 'strength', program: null, program_day: null, state: 'open', can_change: true, version: 'v1', note: null, kept_earlier: false, exercises, removed: [] } as unknown as PlanDay;
}
const text = (x: unknown) => JSON.stringify(x, (_k, v) => (typeof v === 'function' ? '[fn]' : v === undefined ? '[undefined]' : v));
const drawn = () => text(screen.toJSON());

type Page = typeof NewPage;
type Rules = Pick<typeof now, 'openDraft' | 'blocksIn' | 'stepBack' | 'saveBody'>;
let set: (more: object) => void = () => undefined;
async function visit(Page: Page, rules: Rules, seed: number, steps: number): Promise<{ log: string[]; did: string[] }> {
  const r = dice(seed + 5000); const pick = picker(r);
  const os = pick('ios', 'android') as typeof Platform.OS;
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
  mockItalicIsThere = pick(true, true, false);
  const less = pick(true, false);
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockImplementation(() => Promise.resolve(less));
  const aloud = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  aloud.mockClear();
  const start = rules.openDraft(dayFor(seed));
  const rowKey = start.rows[Math.floor(r() * start.rows.length)].key;
  const told: now.PlanDraft[] = []; let closed = 0; let day = start;
  function Day() {
    const [draft, setDraft] = useState(start);
    const [open, setOpen] = useState(true);
    const [more, setMore] = useState<Record<string, any>>({ clientFirst: pick('Jordan', null), coachFirst: pick('Sam', null), known: pick(true, false) });
    set = (m) => setMore((b) => ({ ...b, ...m }));
    day = draft;
    if (!open) return null;
    return <Page draft={draft} rowKey={rowKey} title="Full body A" clientFirst={more.clientFirst} coachFirst={more.coachFirst} nameOf={(id) => (more.known ? NAMES[id] : undefined)}
      letter={String.fromCharCode(65 + rules.blocksIn(draft.rows).findIndex((b) => b.some((x) => x.key === rowKey)))}
      onChange={(next) => { told.push(next); setDraft(next); }} onClose={() => { closed += 1; setOpen(false); }} />;
  }
  const log: string[] = []; const did: string[] = [];
  const keep = (what: string) => { did.push(what); log.push(what, drawn(), text(day), text(rules.saveBody(day)), text([told.length, day === start, rules.stepBack(day) === start, closed, aloud.mock.calls])); };
  const page = await render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } })}><Day /></QueryClientProvider>);
  await act(async () => undefined);
  keep(`opened ${os} less ${less}`);
  for (let i = 0; i < steps && !closed; i += 1) {
    const way = r();
    if (way < 0.55) {
      const all = screen.getAllByRole('button');
      const names = all.map((b) => String(b.props.accessibilityLabel ?? text(b.children.map((c) => (typeof c === 'string' ? c : c.props.children)))));
      const at = Math.floor(r() * all.length);
      const leaves = /Back|Done|Remove/.test(names[at]);
      if (/Swap/.test(names[at]) || (leaves && r() > 0.12)) continue;
      const times = pick(1, 1, 2, 5);
      await act(async () => { // taps that come before the first one is drawn
        let node: any = all[at];
        while (node && !node.props.onClick) node = node.parent;
        for (let k = 0; k < (leaves ? 1 : times); k += 1) node?.props.onClick({ stopPropagation: () => undefined });
      });
      keep(`${names[at]} x${times}`);
    } else if (way < 0.72) {
      const boxes = ['Sets', 'Rounds', 'Reps', 'Seconds', 'Load in pounds'].flatMap((l) => screen.queryAllByLabelText(l)).filter((b) => b.props.onChangeText);
      const at = Math.floor(r() * boxes.length); const words = pick('', '0', '7', '250', '9999', '187.', '187,5', '0.5', '0.04', 'x');
      await fireEvent.changeText(boxes[at], words);
      if (r() < 0.5) await fireEvent(boxes[at], 'blur');
      keep(`box ${at} "${words}"`);
    } else if (way < 0.84) {
      const words = pick('', ' ', 'Slow ', 'Easy pace', '1 mile', 'a'.repeat(500));
      await fireEvent.changeText(screen.getByTestId('plan-exercise-note'), words);
      keep(`note "${words.slice(0, 9)}"`);
    } else if (way < 0.92) {
      const more = pick<object>({ known: true }, { known: false }, { clientFirst: 'Alex' }, { clientFirst: null }, { coachFirst: 'Kim' });
      await act(async () => set(more));
      keep(`told ${text(more)}`);
    } else {
      await fireEvent.press(screen.getAllByText('Swap exercise').pop()!);
      keep('sheet');
      const gone = screen.getByTestId('exercise-find-sheet').props.onDismiss;
      if (r() < 0.35) await fireEvent.press(screen.getByLabelText('Close'));
      else {
        await fireEvent.changeText(screen.getByLabelText('Search exercise catalog'), 'leg');
        const name = pick('Leg Press', 'Leg Curl', 'Back Squat');
        await waitFor(() => screen.getByText(name));
        await fireEvent.press(screen.getByText(name));
        did.push(name);
      }
      keep('picked or shut');
      if (os === 'ios') { await act(async () => gone?.()); keep('sheet gone'); }
    }
  }
  if (!closed) { await fireEvent(screen.getByTestId('plan-exercise'), 'requestClose'); keep('requestClose'); }
  await page.unmount();
  return { log, did };
}

const seen: Record<string, number> = {};
beforeEach(() => { mockSearch.mockReset().mockResolvedValue({ data: { items: [{ id: 'press', name: 'leg press', bodyPart: 'legs' }, { id: 'seed:leg curl', name: 'leg curl', bodyPart: 'legs' }, { id: 'squat', name: 'back squat', bodyPart: 'legs' }], nextCursor: null, total: 3 } }); });
afterEach(() => { jest.restoreAllMocks(); Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'ios' }); });
jest.setTimeout(60_000);

it.each(Array.from({ length: 90 }, (_, i) => [i + 1]))('visit %d: the page of now is the page of before after every tap', async (seed) => {
  const before = await visit(OldPage as unknown as Page, was as unknown as Rules, seed, 22);
  const after = await visit(NewPage, now, seed, 22);
  expect(after.did).toEqual(before.did);
  expect(after.log.length).toBe(before.log.length);
  after.log.forEach((line, i) => { if (line !== before.log[i]) throw new Error(`visit ${seed}, step ${before.did[Math.floor(i / 5)]}: ${line.slice(0, 300)} | ${before.log[i].slice(0, 300)}`); });
  before.did.forEach((d) => { const k = d.replace(/ x\d$| ".*|\d+/g, '').slice(0, 24); seen[k] = (seen[k] ?? 0) + 1; });
});
it('the visits did what they were for', () => {
  process.stdout.write(`\nLOSEEN ${JSON.stringify(seen)}\n`);
  for (const k of ['Increase load', 'Decrease load', 'Move up', 'Move down', 'sheet', 'sheet gone', 'Leg Press']) expect([k, (seen[k] ?? 0) > 0]).toEqual([k, true]);
});

const G = { superset_group_id: 'g' };
const known = (part: Part): Part => {
  const { marginStart, ...style } = (StyleSheet.flatten(part.props.style as object) ?? {}) as Record<string, any>;
  if (marginStart != null) style.marginLeft = marginStart;
  return { ...part, props: { ...part.props, style }, children: part.children?.map((c) => (typeof c === 'string' ? c : known(c))) ?? null };
};
const within = (part: Part, id: string): Part | undefined => (part.props.testID === id ? part
  : (part.children ?? []).reduce<Part | undefined>((hit, c) => hit ?? (typeof c === 'string' ? undefined : within(c, id)), undefined));
describe('laid out as the phone does', () => {
  const window0 = Dimensions.get('window');
  afterAll(() => Dimensions.set({ window: window0, screen: window0 }));
  const phones = [[320, 568, 20, 0], [360, 640, 24, 0], [375, 667, 20, 0], [390, 844, 47, 34], [430, 932, 59, 34]];
  it.each(phones.flatMap((p) => [1, 1.3, 2].map((f) => [p[0], f, p] as const)))('%d wide, text times %d: each part stands where it stood', async (_w, fontScale, [width, height, top, bottom]) => {
    const window = { width, height, scale: 3, fontScale };
    Dimensions.set({ window, screen: window });
    mockItalicIsThere = true;
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockImplementation(() => Promise.resolve(false));
    const base = { ...dayFor(1).exercises[0], order: 1, exercise_external_id: 'squat', was: null, added: false, notes: null };
    const days = [[{ ...base }], [{ ...base, notes: 'REPS. Pause one second at the bottom.' }, { ...base, order: 2 }], [{ ...base, ...G, unit: 'seconds', weight_lbs: 187.5, was: { weight_lbs: 185 } }, { ...base, ...G, order: 2, sets: 4 }]];
    for (const exercises of days) {
      const out: string[] = [];
      for (const [Page, rules] of [[OldPage as unknown as Page, was as unknown as Rules], [NewPage, now]] as [Page, Rules][]) {
        const draft = rules.openDraft({ ...dayFor(1), exercises } as unknown as PlanDay);
        const view = await render(<SafeAreaProvider initialMetrics={{ insets: { top, bottom, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height } }}><QueryClientProvider client={new QueryClient()}>
          <Page draft={draft} rowKey={draft.rows[0].key} letter="A" title="Full body A" clientFirst="Jordan" coachFirst="Sam" nameOf={() => 'Back squat'} onChange={jest.fn()} onClose={jest.fn()} /></QueryClientProvider></SafeAreaProvider>);
        await screen.findByTestId('plan-exercise-done');
        const placed = onPhone([known(within(screen.toJSON() as unknown as Part, 'plan-exercise-page')!)], window);
        out.push(drawn(), text(placed.map(({ x, y, width: w, height: h }) => [x, y, w, h])));
        expect(placed.length).toBeGreaterThan(40);
        await view.unmount();
      }
      expect([out[2] === out[0], out[3] === out[1]]).toEqual([true, true]);
    }
  });
});
