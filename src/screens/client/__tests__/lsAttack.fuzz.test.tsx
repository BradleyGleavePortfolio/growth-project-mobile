/** LS seat attack, never merged: main's logger (src/screens/clientmain, a copy) beside the new one, and a superset against a rule written anew. */
import React from 'react';
import { Alert, Dimensions, StyleSheet } from 'react-native';
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('../../../config/featureFlags', () => ({ featureFlags: { romanChat: false, shareSheetV2: false, clientTrainV2: false } }));
const mockUser = { id: 'client-a', role: 'student', coach_id: 'sam' };
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../../components/coachless/JoinCoachState', () => ({ useClientNeedsCoach: () => false }));
let mockParams: Record<string, unknown> = {};
const mockNavigation = { navigate: jest.fn(), goBack: jest.fn(), dispatch: jest.fn(), setParams: jest.fn(), addListener: () => () => undefined };
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'), useNavigation: () => mockNavigation, useRoute: () => ({ params: mockParams }),
}));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
const mockLoad = jest.fn();
jest.mock('../../../storage/activeWorkoutSession', () => ({
  loadActiveWorkoutSession: () => mockLoad(), saveActiveWorkoutSession: async () => undefined, clearActiveWorkoutSession: jest.fn(async () => undefined),
}));
jest.mock('../../../db/workoutDb', () => ({ getAllExercises: async () => [{ id: 'chin', name: 'Chin-up', muscle: 'back', equipment: 'bar' }] }));
const mockCreate = jest.fn();
jest.mock('../../../hooks/useApi', () => ({ useCreateWorkout: () => ({ isPending: false, mutate: (payload: unknown) => mockCreate(payload) }) }));
jest.mock('../../../api/workoutBuilderApi', () => ({ workoutBuilderApi: { completeMyAssignment: jest.fn(async () => ({})), listMyAssignments: async () => [] } }));
let mockHistory: unknown[] = [];
const mockQueue = jest.fn(async (_row: unknown) => ({ id: 'q', alreadySynced: false }));
jest.mock('../../../offline', () => ({
  queueWorkout: (row: unknown) => mockQueue(row), settleQueuedWorkout: jest.fn(async () => undefined), releaseQueuedWorkout: jest.fn(async () => undefined),
  triggerSync: jest.fn(async () => undefined), workoutSyncEvents: { on: jest.fn(), off: jest.fn() },
}));
jest.mock('../../../services/api', () => ({
  __esModule: true, default: { get: async () => { throw { response: { status: 404 } }; } }, workoutApi: { getAll: async () => ({ data: mockHistory }) },
}));
type S = { reps: number; weight: number; completed: boolean; round?: number; doneOrder?: number };
type X = { exerciseId: string; exerciseName: string; sets: S[]; restSec?: number; superset?: number; swappedAway?: true };
let mockNow: X[] = [];
jest.mock('../active-workout/useScreenStaysOn', () => ({ useScreenStaysOn: (_n: unknown, { sets }: { sets: never }) => { mockNow = sets; } }));
jest.mock('../../clientmain/active-workout/useScreenStaysOn', () => ({ useScreenStaysOn: (_n: unknown, { sets }: { sets: never }) => { mockNow = sets; } }));

import { onPhone, type Part } from '../../../testSupport/phoneScreen';
import { lightTokens as sc } from '../../../theme/tokens';
import { buildActiveWorkoutExercises } from '../../../utils/workout/buildActiveWorkout';
import NewScreen from '../ActiveWorkoutScreen';
import MainScreen from '../../clientmain/ActiveWorkoutScreen';

type View = Awaited<ReturnType<typeof render>>;
type Row = { name: string; sets: number; rest: number | null; group: string | null; unit: string; weight: number | null; id?: string; note?: string };
const LETTERS = 'ABCDEFGHIJKL';
let qc: QueryClient;
let clock = 0;
const rng = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const of = <T,>(r: () => number, list: readonly T[]): T => list[Math.floor(r() * list.length)];

const seeds = (rows: Row[]) => JSON.stringify(buildActiveWorkoutExercises({ exercises: rows.map((r, i) => ({
  exercise_external_id: r.id ?? `own-${r.name}`, order: i + 1, sets: r.sets, reps_or_duration_seconds: 8, unit: r.unit, weight_lbs: r.weight,
  rest_seconds: r.rest, superset_group_id: r.group, notes: r.note ?? null,
})) as never }).map((e, i) => ({ ...e, exerciseName: rows[i].name })));
const open = async (Screen: React.ComponentType, rows: Row[] | null): Promise<View> => {
  if (rows) mockParams = { routineName: 'Full body A', assignmentId: 'wed', exercises: seeds(rows) };
  mockNow = [];
  const view = await render(<QueryClientProvider client={qc}><Screen /></QueryClientProvider>);
  await waitFor(() => expect(mockNow.length).toBeGreaterThan(0));
  await act(async () => { for (let i = 0; i < 12; i += 1) await Promise.resolve(); });
  return view;
};
const alerts = () => (Alert.alert as jest.Mock).mock.calls;
const press = (node: Parameters<typeof fireEvent.press>[0]) => act(async () => { fireEvent.press(node); });
/** Says yes to a question, and picks the one replacement when the list opens. */
const settle = async (view: View, before: number) => {
  const said: unknown[] = [];
  if (alerts().length > before) {
    const [title, text, buttons] = alerts().slice(-1)[0];
    said.push(title, text);
    const yes = buttons?.find((b: { text: string }) => ['Remove', 'Choose replacement'].includes(b.text));
    if (yes) await act(async () => { yes.onPress(); });
  }
  await act(async () => { for (let i = 0; i < 6; i += 1) await Promise.resolve(); });
  const row = view.queryByText('Back \u00b7 bar');
  if (row) { said.push('picked'); await press(row); }
  return said;
};
const IDS = /^(set-done|set-value|remove-set|exercise-waiting|exercise-folded|set-weight|set-reps)-/;
const LABELS = /^(Move |Swap |Remove (?!set)|Set rest for|Hide sets|.*[uU]se previous set)/;
const handles = (view: View) => [
  ...view.queryAllByTestId(IDS).map((n) => `id ${n.props.testID}`),
  ...view.queryAllByLabelText(LABELS).map((n, i) => `label ${i} ${n.props.accessibilityLabel}`),
  ...view.queryAllByText('Add set').map((_n, i) => `add ${i}`),
];
const act1 = async (view: View, handle: string, typed: string) => {
  const before = alerts().length;
  const [kind, what] = handle.split(' ');
  clock += 1000;
  if (kind === 'id' && /^set-(weight|reps)-/.test(what)) await act(async () => { fireEvent.changeText(view.getByTestId(what), typed); });
  else await press(kind === 'id' ? view.getByTestId(what) : kind === 'label' ? view.queryAllByLabelText(LABELS)[Number(what)] : view.queryAllByText('Add set')[Number(what)]);
  return settle(view, before);
};
const choose = (r: () => number, list: string[]) => {
  const like = (re: RegExp) => list.filter((h) => re.test(h));
  const p = r();
  const want = p < 0.42 ? like(/^id set-done/) : p < 0.5 ? like(/^id set-value/) : p < 0.58 ? like(/^id set-(weight|reps)/) : p < 0.64 ? like(/^id remove-set/)
    : p < 0.7 ? like(/^add/) : p < 0.8 ? like(/Move/) : p < 0.86 ? like(/Swap/) : p < 0.88 ? like(/ Remove /) : p < 0.92 ? like(/Set rest/) : p < 0.96 ? like(/exercise-|Hide/) : like(/previous/);
  return want.length ? of(r, want) : of(r, like(/^id set-done/).length ? like(/^id set-done/) : list);
};
const ORDINARY = ['Squat', 'Curl', 'Row', 'Dip', 'Bench press'];
const randomRows = (r: () => number, grouped: boolean): Row[] => {
  const n = 1 + Math.floor(r() * 4) + (grouped ? 1 : 0);
  let group = 0;
  return Array.from({ length: n }, (_, i) => {
    if (!grouped || r() < 0.35) group += 1;
    const known = r() < 0.25;
    return { name: known ? 'Barbell Curl' : of(r, ORDINARY) + (r() < 0.5 ? '' : ` ${i}`), id: known ? 'seed:legs-004' : undefined, sets: 1 + Math.floor(r() * 4), rest: of(r, [0, 30, 45, 60, 90, 120, null]), group: grouped ? `g${group}` : of(r, [null, null, `alone${i}`]),
      unit: r() < 0.2 ? 'seconds' : 'reps', weight: of(r, [50, 50, 0, null]), note: r() < 0.3 ? 'Slow.' : undefined };
  });
};
const randomHistory = (r: () => number) => (r() < 0.5 ? [] : [{ id: 'w', exercises: ORDINARY.map((exercise_name) => ({ exercise_name, sets_completed: 2, weight_per_set: [45, 55], reps_per_set: [6, 7] })) }]);
/** What is drawn, without functions, with each style as one, without autoFocus (named in the body) and the running clocks. */
const drawn = (node: unknown, clocks: boolean): unknown => {
  if (typeof node === 'string') return /^\d+:\d\d$/.test(node) && (!clocks || /^\d:/.test(node)) ? 'clock' : node;
  if (Array.isArray(node)) return node.map((n) => drawn(n, clocks));
  if (!node || typeof node !== 'object') return node;
  const { type, props, children } = node as { type: string; props: Record<string, unknown>; children: unknown[] | null };
  const { style, autoFocus: _a, ...rest } = props;
  const plain = JSON.parse(JSON.stringify(rest));
  if (JSON.stringify(Object.keys(plain)).includes('clock')) return null;
  for (const [k, v] of Object.entries(plain)) if (typeof v === 'string' && /\d+:\d\d/.test(v) && !clocks) plain[k] = 'clock';
  return { type, plain, style: StyleSheet.flatten(style as never), children: children?.map((c) => drawn(c, clocks)) ?? null };
};
const finish = async (view: View) => {
  mockQueue.mockClear();
  await press(view.getByTestId('finish-workout'));
  const ask = alerts().slice(-1)[0];
  const yes = ask?.[2]?.find((b: { text: string }) => b.text === 'Finish');
  if (!yes) return null;
  await act(async () => { await yes.onPress(); });
  const row = mockQueue.mock.calls[0]?.[0] as { payload: unknown; assignment: { input: { completion_payload: unknown } } };
  return JSON.stringify([row.payload, row.assignment.input.completion_payload]);
};

beforeEach(() => {
  jest.clearAllMocks();
  const size = { width: 390, height: 844, scale: 3, fontScale: 1 };
  Dimensions.set({ window: size, screen: size });
  mockLoad.mockResolvedValue(null);
  mockHistory = [];
  clock = Date.parse('2026-12-25T10:00:00Z');
  jest.spyOn(Date, 'now').mockImplementation(() => clock);
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(async () => { await cleanup(); qc.clear(); jest.restoreAllMocks(); });

const first = (a: string, b: string) => { let i = 0; while (i < a.length && a[i] === b[i]) i += 1; return i === a.length && i === b.length ? null : `main ${a.slice(Math.max(0, i - 200), i + 160)}\nnew  ${b.slice(Math.max(0, i - 200), i + 160)}`; };

describe('a workout without a superset is drawn, moves and is sent as on main', () => {
  it.each(Array.from({ length: 45 }, (_, i) => i + 1))('random workout %i', async (seed) => {
    const setup = rng(seed);
    const rows = randomRows(setup, false);
    const history = randomHistory(setup);
    const size = of(setup, [[390, 1], [320, 1], [375, 1.3]] as const);
    const window = { width: size[0], height: 844, scale: 3, fontScale: size[1] };
    const run = async (Screen: React.ComponentType, script: string[] | null) => {
      Dimensions.set({ window, screen: window });
      clock = Date.parse('2026-12-25T10:00:00Z');
      mockHistory = history;
      const r = rng(seed * 7919);
      const view = await open(Screen, rows);
      const steps: string[] = [];
      const seen: string[] = [JSON.stringify(drawn(view.toJSON(), false))];
      for (let k = 0; k < 22 && mockNow.length; k += 1) {
        const step = script ? script[k] : choose(r, handles(view));
        if (!step) break;
        const said = await act1(view, step, String(k * 5));
        steps.push(step);
        seen.push(JSON.stringify([said, drawn(view.toJSON(), /set-done/.test(step)), mockNow]));
      }
      const sent = await finish(view);
      await view.unmount();
      qc.clear();
      return { steps, seen, sent };
    };
    const was = await run(MainScreen, null);
    const now = await run(NewScreen, was.steps);
    was.seen.forEach((tree, i) => { const d = first(tree, now.seen[i] ?? ''); if (d) throw new Error(`step ${i} ${was.steps[i - 1]}\n${d}`); });
    expect(now.sent).toBe(was.sent);
    expect(was.steps.length).toBeGreaterThan(0);
  }, 60000);
});

/** The rule once more, written from the order alone. */
const rule = (list: X[]) => {
  const groups: number[][] = [];
  list.forEach((e, i) => { const g = groups[groups.length - 1]; if (g && e.superset != null && list[g[0]].superset === e.superset) g.push(i); else groups.push([i]); });
  const roundsOf = (i: number) => list[i].sets.map((s, j) => (s.round == null ? j : s.round));
  const opens = (i: number) => roundsOf(i).filter((_r, j) => !list[i].sets[j].completed);
  const at = groups.findIndex((g) => g.some((i) => opens(i).length));
  if (at < 0) return { groups, at, next: null, roundsOf, opens };
  const low = Math.min(...groups[at].flatMap(opens));
  const exercise = groups[at].find((i) => opens(i).includes(low))!;
  const set = roundsOf(exercise).findIndex((r, j) => r === low && !list[exercise].sets[j].completed);
  return { groups, at, next: `set-done-${exercise}-${set}`, roundsOf, opens };
};
const filled = (view: View) => view.queryAllByTestId(/^set-done-\d+-\d+$/).filter((p) => !p.props.accessibilityState?.checked && StyleSheet.flatten(p.props.style).backgroundColor === sc.accent).map((p) => p.props.testID);
const faults = (view: View) => {
  const list = mockNow;
  const out: string[] = [];
  const { groups, at, next, roundsOf } = rule(list);
  if (JSON.stringify(filled(view)) !== JSON.stringify(next ? [next] : [])) out.push(`filled ${filled(view)} but next is ${next}`);
  const ids = view.queryAllByTestId(/^set-done-/).map((n) => n.props.testID);
  if (new Set(ids).size !== ids.length) out.push('a set is drawn twice');
  groups.forEach((g, k) => {
    const closed = view.queryByTestId(`exercise-waiting-${g[0]}`) ?? view.queryByTestId(`exercise-folded-${g[0]}`);
    if (!closed) for (const i of g) list[i].sets.forEach((_s, j) => { if (!ids.includes(`set-done-${i}-${j}`)) out.push(`set ${i}-${j} is not drawn`); });
    for (const i of g) {
      const r = roundsOf(i);
      if (r.some((x, j) => x < 0 || (j > 0 && x <= r[j - 1]))) out.push(`rounds of ${i}: ${r}`);
      if (g.length === 1 && (list[i].superset !== undefined || list[i].swappedAway || list[i].sets.some((s) => s.round !== undefined))) out.push(`${i} stands alone and is marked`);
      if (list[i].swappedAway && !list[i].sets.length) out.push(`${i} is swapped away and empty`);
    }
    if (g.length > 1 && g.filter((i) => !list[i].swappedAway).length < 2) out.push('a superset of one');
    if (g.length > 1 && new Set(g.map((i) => list[i].restSec)).size > 1) out.push('two rests in one superset');
    if (g.length > 1 && !closed) {
      const names = g.filter((i) => !list[i].swappedAway).map((i) => list[i].exerciseName).join(', then ');
      const rest = list[g[0]].restSec ?? 0;
      const line = `${names}${rest > 0 ? `, then rest ${Math.floor(rest / 60)}:${String(rest % 60).padStart(2, '0')}` : ''}`;
      if (!view.queryAllByText(line).length) out.push(`the head does not say "${line}"`);
    }
    void k;
  });
  const numbers = groups.map((g) => list[g[0]].superset).filter((n) => n !== undefined);
  if (new Set(numbers).size !== numbers.length) out.push('one superset in two places');
  const line = list.length ? view.getByTestId('live-block-line').props.children : '';
  const hero = `Block ${LETTERS[at < 0 ? groups.length - 1 : at]} of ${LETTERS[groups.length - 1]}`;
  if (list.length && line !== hero) out.push(`${line}, not ${hero}`);
  return out;
};
const restShown = (view: View) => { const t = view.queryByTestId('rest-timer'); return t ? [within(t).getByText(/^\d\d:\d\d$/).props.children].flat().join('') : null; };

describe('a superset, by random taps', () => {
  it.each(Array.from({ length: 70 }, (_, i) => i + 101))('random superset workout %i', async (seed) => {
    const setup = rng(seed);
    const rows = randomRows(setup, true);
    mockHistory = randomHistory(setup);
    const r = rng(seed * 7919);
    let view = await open(NewScreen, rows);
    const steps: string[] = [];
    const wrong = [...faults(view)];
    for (let k = 0; k < 28 && mockNow.length && !wrong.length; k += 1) {
      const step = choose(r, handles(view));
      const was = mockNow;
      const restBefore = restShown(view);
      steps.push(step);
      await act1(view, step, String(k * 5));
      const done = step.match(/^id set-done-(\d+)-(\d+)$/);
      if (done) {
        const [i, j] = [Number(done[1]), Number(done[2])];
        const now = mockNow;
        if (!was[i].sets[j].completed && now[i].sets[j].completed) {
          const { groups, roundsOf, opens } = rule(now);
          const closes = groups.find((g) => g.includes(i))!.every((o) => o === i || !opens(o).length || Math.min(...opens(o)) !== roundsOf(i)[j]);
          const rest = now[i].restSec ?? 0;
          const want = !closes ? null : rest > 0 ? `${String(Math.floor(rest / 60)).padStart(2, '0')}:${String(rest % 60).padStart(2, '0')}` : restBefore && 'runs on';
          const got = restShown(view);
          if (want === 'runs on' ? !got : got !== want) wrong.push(`rest ${got}, not ${want}`);
        } else if (was[i].sets[j].completed && !now[i].sets[j].completed && restShown(view)) wrong.push('a rest after an un-tick');
      }
      if (mockNow.length) wrong.push(...faults(view));
      // Closed and opened again after every fourth step: the same next set, the same letters, the same words.
      if (k % 4 === 3 && mockNow.length && !wrong.length) {
        const rowsSaid = () => view.queryAllByTestId(/^set-done-/).filter((n) => rule(mockNow).groups[Math.max(0, rule(mockNow).at)].includes(Number(n.props.testID.split('-')[2]))).map((n) => `${n.props.testID} ${String(n.props.accessibilityLabel).replace(/(add a weight for|as planned, mark|mark) (set \d+).*/i, '$2')}`);
        const before = [filled(view), view.getByTestId('live-block-line').props.children, rule(mockNow).at < 0 ? [] : rowsSaid(), JSON.stringify(mockNow)];
        const saved = JSON.parse(JSON.stringify(mockNow));
        await view.unmount();
        mockLoad.mockResolvedValue({ isStale: false, session: { version: 1, updatedAtMs: clock, startedAtMs: clock, routineName: 'Full body A', exercisesJson: mockParams.exercises, assignmentId: 'wed', idempotencyKey: 'k', sessionExercises: saved } });
        mockParams = { ...mockParams, resume: true };
        view = await open(NewScreen, null);
        const after = [filled(view), view.getByTestId('live-block-line').props.children, rule(mockNow).at < 0 ? [] : rowsSaid(), JSON.stringify(mockNow)];
        if (JSON.stringify(before) !== JSON.stringify(after)) wrong.push(`opened again: ${first(JSON.stringify(before), JSON.stringify(after))}`);
      }
    }
    if (wrong.length) throw new Error(`${wrong.join('\n')}\n${JSON.stringify(rows)}\n${steps.join('\n')}\n${JSON.stringify(mockNow)}`);
  }, 60000);
});

describe('what a superset sends is what main sends for the same ticks', () => {
  it.each(Array.from({ length: 40 }, (_, i) => i + 301))('random superset workout %i', async (seed) => {
    const rows = randomRows(rng(seed), true).map((row, i) => ({ ...row, name: `${row.name} ${LETTERS[i]}`, weight: row.weight ?? 40 }));
    const away = new Set<string>();
    const run = async (Screen: React.ComponentType) => {
      away.clear();
      const r = rng(seed * 31);
      const view = await open(Screen, rows);
      const log: string[] = [];
      const said: string[] = [];
      for (let k = 0; k < 16; k += 1) {
        for (let n = 0; n < 9; n += 1) { const shut = view.queryAllByTestId(/^exercise-(waiting|folded)-/)[0]; if (!shut) break; await press(shut); }
        const p = r(); const q = r(); const s = r();
        const i = Math.floor(q * mockNow.length); const e = mockNow[i];
        if (!e) break;
        const j = Math.floor(s * e.sets.length);
        const before = alerts().length;
        clock += 1000;
        const words = view.queryAllByTestId(/^set-done-/).map((n) => `${n.props.testID.slice(9)} ${String(n.props.accessibilityLabel).replace(/^.*?(add|as|mark) /i, '$1 ').slice(0, 5)}`).join(',');
        said.push(`${k} ${p.toFixed(2)} ${i}-${j} ${words}`);
        if (p < 0.65) { if (e.sets.length && !(away.has(e.exerciseName) && e.sets[j].completed)) await press(view.getByTestId(`set-done-${i}-${j}`)); }
        else if (p < 0.8) { if (e.sets.some((x) => !x.completed) && !(e.sets.length && e.sets.every((x) => x.completed))) { const all = view.queryAllByLabelText(`Swap ${e.exerciseName}`); if (all.length === 1 && mockNow.filter((x) => x.exerciseName === e.exerciseName).length === 1) { away.add(e.exerciseName); await press(all[0]); await settle(view, before); } } }
        else if (p < 0.9) { if (e.sets.length) { if (!view.queryByTestId(`remove-set-${i}-${j}`)) await press(view.getByTestId(`set-value-${i}-${j}`)); await press(view.getByTestId(`remove-set-${i}-${j}`)); await settle(view, before); } }
        else if (p < 0.94 && mockNow.length > 2) { const all = view.queryAllByLabelText(`Remove ${e.exerciseName}`); if (all.length === 1) { await press(all[0]); await settle(view, before); } }
        // A row that is empty is left away: main keeps one that was swapped away and has no set any more. It sends nothing to the coach's list either way.
        log.push(JSON.stringify(mockNow.map((x) => [x.exerciseName, x.sets.map((y) => [y.completed, y.weight, y.reps])])));
      }
      const sent = await finish(view);
      await view.unmount(); qc.clear();
      return { log, sent, said };
    };
    const was = await run(MainScreen);
    const now = await run(NewScreen);
    const d = was.log.findIndex((l, i) => l !== now.log[i]);
    if (d >= 0) throw new Error(`step ${d}\nmain ${was.log[d]}\nnew  ${now.log[d]}\n${JSON.stringify(rows)}\nmain ${was.said.slice(0, d + 1).join('\n     ')}\nnew  ${now.said.slice(0, d + 1).join('\n     ')}`);
    expect(now.sent).toBe(was.sent);
  }, 60000);
});

it('at each phone and text size nothing in a superset leaves the card that does not leave it on main', async () => {
  const texts = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(texts).join(''));
  const report: string[] = [];
  for (const [width, height] of [[320, 568], [375, 667]]) for (const text of [1, 1.3, 2]) {
    const size = { width, height, scale: 3, fontScale: text };
    const off: Record<string, string[]> = {};
    for (const [who, Screen] of [['main', MainScreen], ['new', NewScreen]] as const) {
      Dimensions.set({ window: size, screen: size });
      const view = await open(Screen, [{ name: 'Pull-up', sets: 2, rest: 60, group: 'g', unit: 'seconds', weight: 225 }, { name: 'Plank', sets: 2, rest: 60, group: 'g', unit: 'seconds', weight: 25 }]);
      const all = onPhone([view.toJSON() as unknown as Part], { ...size, insets: { top: 20, bottom: 0, left: 0, right: 0 } });
      const card = all.find((p) => p.part.props.testID === 'exercise-active-0')!;
      off[who] = [...new Set(all.filter((p) => p.part.type === 'Text' && p.y > card.y && p.y < card.y + card.height && p.x + p.width > card.x + card.width + 0.5).map((p) => texts(p.part)))];
      await view.unmount(); qc.clear();
    }
    const more = off.new.filter((t) => !off.main.includes(t));
    if (more.length) report.push(`${width} at ${text}: ${more.join(' | ')} (main: ${off.main.join(' | ')})`);
  }
  expect(report).toEqual([]);
}, 60000);
