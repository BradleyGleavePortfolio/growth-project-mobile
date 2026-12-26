/** LS 1288 r1: the review's own attack cases. PART picks the block of this copy. */
import React from 'react';
import { Alert, Dimensions } from 'react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { queryClient as appClient } from '../../../services/queryClient';
import { builderRows } from '../../../testSupport/builderRows';
import { freshPhone, phone } from '../../../testSupport/phoneWindows';
import { authEvents } from '../../../utils/authEvents';
import CoachWorkoutBuilderScreen from '../CoachWorkoutBuilderScreen';

const PART: string = 'second';
let finger = 0; // how long a finger needs after Done
jest.mock('react-native/Libraries/Modal/Modal', () => jest.requireActual('react-native/Libraries/Modal/Modal'));
jest.mock('react-native/Libraries/Modal/RCTModalHostViewNativeComponent', () => jest.requireActual('../../../testSupport/phoneWindows').HOST);
const { openRow, rowsOf, tick, typeOn } = builderRows({ act, fireEvent, within });
const [SQUAT, BENCH, PULL] = ['seed:legs-001', 'seed:push-001', 'seed:pull-001'];

type Row = Record<string, unknown> & { id: string; exercise_external_id: string; sets: number; order: number };
interface Plan { id: string; name: string; type: string; duration_estimate_minutes: number | null; day_note: null; program_id: string | null; week_index: number | null; day_index: number | null; exercises: Row[] }
/** `lat`: how long one way takes. `fate`: what becomes of a write: 'drop' never arrives, 'lost' lands and its answer does not come, a number refuses it. */
const mockW = {
  plans: {} as Record<string, Plan>, heads: {} as Record<string, number>, keys: {} as Record<string, string>, dark: false, ids: 0,
  lat: (() => 0) as (what: string, way: 'up' | 'down') => number, fate: (() => 'ok') as (what: string) => string | number, wire: [] as string[], bad: [] as string[], now: 0,
};
const mockTok = (id: string) => (0xabc000 + (mockW.heads[id] ?? 0)).toString(16).padStart(16, '0');
const mockRow = (row: object, i: number): Row => ({ unit: 'reps', weight_lbs: null, superset_group_id: null, notes: null, rest_seconds: null, ...row, order: i + 1, id: `${String((mockW.ids += 1)).padStart(8, '0')}-0000-4000-8000-000000000000` } as unknown as Row);
jest.mock('../../../services/api', () => {
  const copy = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
  const fail = (status: number, data: object = {}) => Promise.reject(Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, ...(status ? { response: { status, data, headers: {} } } : { code: 'ERR_NETWORK' }) }));
  const idOf = (url: string) => /workout-plans\/([^/]+)/.exec(url)?.[1] ?? '';
  const sleep = (ms: number) => (ms > 0 ? new Promise((done) => { setTimeout(done, ms); }) : Promise.resolve());
  let n = 0;
  async function wire<T>(what: string, land: () => { data: T } | { status: number; data: object }): Promise<{ data: T }> {
    const no = (n += 1);
    const say = (w: string) => mockW.wire.push(`#${no} ${what} ${w}`);
    say('leaves');
    if (mockW.dark) { await sleep(20); return fail(0); }
    await sleep(mockW.lat(what, 'up'));
    if (mockW.dark) return fail(0);
    const fate = what.startsWith('GET') ? 'ok' : mockW.fate(what);
    if (fate === 'drop') { say('dropped'); await sleep(mockW.lat(what, 'down')); return fail(0); }
    if (typeof fate === 'number') { say(`refused ${fate}`); return fail(fate, { code: 'x' }); }
    const out = copy(land()) as { status?: number; data: T };
    say(`lands ${out.status ?? 200}`);
    await sleep(mockW.lat(what, 'down'));
    if (mockW.dark || fate === 'lost') { say('answer lost'); return fail(0); }
    return out.status ? fail(out.status, out.data as object) : { data: out.data };
  }
  return { __esModule: true, default: {
    get: async (url: string) => {
      if (/coach\/programs/.test(url)) {
        if (mockW.dark) return fail(0);
        return { data: copy({ id: 'prog', name: 'Strength', weeks: 6, can_edit: true, days: Object.values(mockW.plans).filter((p) => p.program_id).map((p) => ({ week_index: p.week_index, day_index: p.day_index, plan_id: p.id, name: p.name, exercise_count: 2 })) }) };
      }
      return wire(`GET ${idOf(url)}`, () => (mockW.plans[idOf(url)] ? { data: mockW.plans[idOf(url)] } : { status: 404, data: {} }));
    },
    post: async (url: string, body: { name: string }, how?: { headers: Record<string, string> }) => wire(`POST ${url}`, () => {
      const key = how?.headers['Idempotency-Key'] ?? '';
      // As withIdempotency: the first body of a key is answered again.
      const id = (mockW.keys[key] ??= `made${Object.keys(mockW.keys).length + 1}`);
      return { data: (mockW.plans[id] ??= { day_note: null, program_id: null, week_index: null, day_index: null, duration_estimate_minutes: null, type: 'strength', exercises: [], ...body, id } as unknown as Plan) };
    }),
    put: async (url: string, body: { rows: object[] }) => wire(`PUT ${idOf(url)}`, () => ({ data: (mockW.plans[idOf(url)].exercises = body.rows.map(mockRow)) })),
    patch: async (url: string, body: { lock_token: string; base_revision_index: number; ops: { op: string; meta?: object; row_id?: string; row_ids?: string[]; payload?: Row }[] }) => {
      const id = idOf(url);
      if (!url.endsWith('/autosave')) return wire(`PATCH ${id}`, () => ({ data: Object.assign(mockW.plans[id], body) }));
      return wire(`SAVE ${id}`, () => {
        const plan = mockW.plans[id];
        const head = mockW.heads[id] ?? 0;
        if (body.lock_token !== mockTok(id)) return { status: 409, data: { code: 'autosave_lock_stale', head_revision_index: head, lock_token: mockTok(id) } };
        if (body.base_revision_index !== head) return { status: 409, data: { code: 'autosave_conflict_retry', head_revision_index: head, lock_token: mockTok(id) } };
        // applyOps of workout-builder-autosave.service.ts: a row that is not live is a 400, every save gives every row a new id.
        const model = new Map<string, Row>(plan.exercises.map((r, i) => [r.id, { ...r, order: i + 1 }]));
        let fresh = 0;
        const meta = {};
        for (const { op, meta: m, row_id, row_ids, payload } of body.ops) {
          if (op === 'plan_meta') Object.assign(meta, m);
          if (op === 'upsert_exercise' && payload) {
            if (row_id && !model.has(row_id)) { mockW.bad.push(`upsert ${row_id}`); return { status: 400, data: {} }; }
            const key = row_id ?? `new${(fresh += 1)}`;
            model.set(key, { ...(model.get(key) ?? ({} as Row)), ...payload });
          }
          if (op === 'remove_exercise' && !model.delete(row_id ?? '')) { mockW.bad.push(`remove ${row_id}`); return { status: 400, data: {} }; }
          if (op === 'reorder' && row_ids) {
            if (row_ids.length !== model.size || !row_ids.every((one) => model.has(one))) { mockW.bad.push('reorder'); return { status: 400, data: {} }; }
            const again = row_ids.map((one, i) => [one, { ...(model.get(one) as Row), order: i + 1 }] as const);
            model.clear(); again.forEach(([k, r]) => model.set(k, r));
          }
        }
        Object.assign(plan, meta);
        plan.exercises = [...model.values()].sort((a, b) => a.order - b.order).map(({ id: _gone, ...r }, i) => mockRow(r, i));
        mockW.heads[id] = head + 1;
        return { data: { head_revision_index: head + 1, lock_token: mockTok(id), saved_at: '2026-12-26T00:00:00.000Z' } };
      });
    },
  } };
});
jest.mock('../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: { getById: () => new Promise(() => undefined) } }));
jest.mock('../../../api/aiBuilderApi', () => ({ ...jest.requireActual('../../../api/aiBuilderApi'), aiBuilderApi: { getStatus: async () => ({ state: 'on', create: true, edit: true, label: '', credits: { remaining_pct: 80, resets_at: null } }) } }));
jest.mock('../../../config/featureFlags', () => ({ featureFlags: { mwbAutosave: true }, isFeatureEnabled: () => false }));
jest.mock('../../client/wearables/components/useReduceMotion', () => ({ __esModule: true, useReduceMotion: () => true }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

type Node = { type: string; props: Record<string, any>; children: (Node | string)[] };
type Drawn = Awaited<ReturnType<typeof render>>;
const wordsOf = (part: unknown): string => (typeof part === 'string' ? part : ((part as Node).children ?? []).map(wordsOf).join(''));
const step = async () => act(async () => { await jest.advanceTimersByTimeAsync(50); });
const press = (n: unknown) => act(async () => { await fireEvent.press(n as never); });
type Pages = Record<'List' | 'CoachWorkoutBuilder', object | undefined>;
const Stack = createNativeStackNavigator<Pages>();
const nav = createNavigationContainerRef<Pages>();
let client: QueryClient;
async function open(params?: object): Promise<Drawn> {
  client = new QueryClient({ defaultOptions: { queries: { ...appClient.getDefaultOptions().queries, retry: false } } });
  const v = await render(
    <SafeAreaProvider initialMetrics={{ insets: { top: 47, bottom: 34, left: 0, right: 0 }, frame: { x: 0, y: 0, width: 390, height: 844 } }}>
      <QueryClientProvider client={client}>
        <NavigationContainer ref={nav} initialState={{ index: params ? 1 : 0, routes: [{ name: 'List' }, ...(params ? [{ name: 'CoachWorkoutBuilder' as const, params }] : [])] }}>
          <Stack.Navigator screenOptions={{ headerShown: false }}>
            <Stack.Screen name="List">{() => null}</Stack.Screen>
            <Stack.Screen name="CoachWorkoutBuilder" component={CoachWorkoutBuilderScreen} />
          </Stack.Navigator>
        </NavigationContainer>
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
  for (let i = 0; i < 12; i += 1) await step();
  return v;
}
const online = (on: boolean) => act(async () => { (NetInfo as unknown as { __setState: (s: object) => void }).__setState({ isConnected: on, isInternetReachable: on }); });
const type = (v: Drawn, label: string, text: string) => act(async () => { await fireEvent.changeText(v.getByLabelText(label), text); });
const planOpen = () => (nav.getCurrentRoute()?.params as { planId?: string } | undefined)?.planId;
const lineOf = (v: Drawn) => { const l = v.queryByTestId('mwb-autosave-pill'); return l ? wordsOf(l).replace(/^Week \d+ . Day \d+ . /, '') : ''; };
type Sheet = { name: string; rows: [string, number][] };
const onServer = (id: string): Sheet => ({ name: mockW.plans[id].name, rows: mockW.plans[id].exercises.map((r) => [r.exercise_external_id, r.sets]) });
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const sameSets = (s: Sheet, v: Drawn) => same(s.rows.map(([, n]) => String(n)), rowsOf(v).map((r) => r.sets));
function rng(seed: number) { let a = seed * 7919 + 13; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const window0 = Dimensions.get('window');
let told: jest.SpyInstance;
const say = (...what: unknown[]) => process.stdout.write(`LSDATA ${what.map((w) => (typeof w === 'string' ? w : JSON.stringify(w))).join(' ')}\n`);
beforeEach(async () => {
  freshPhone();
  await AsyncStorage.clear();
  for (const how of ['warn', 'error'] as const) jest.spyOn(console, how).mockImplementation(() => undefined);
  told = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  Object.assign(mockW, { heads: {}, keys: {}, dark: false, ids: 0, lat: () => 0, fate: () => 'ok', wire: [], bad: [] });
  const plan = (id: string, name: string, exs: string[], more: object = {}): Plan => ({ id, name, type: 'strength', duration_estimate_minutes: 55, day_note: null, program_id: null, week_index: null, day_index: null, exercises: exs.map((ex, i) => mockRow({ exercise_external_id: ex, sets: 4, reps_or_duration_seconds: 5 }, i)), ...more });
  // The same exercise twice, with the same numbers: the hardest to tell apart.
  mockW.plans = { p2: plan('p2', 'Full A', [SQUAT, SQUAT, BENCH], { program_id: 'prog', week_index: 2, day_index: 1 }), p3: plan('p3', 'Full B', [BENCH, SQUAT], { program_id: 'prog', week_index: 2, day_index: 3 }) };
});
afterEach(async () => { mockW.dark = false; await online(true); authEvents.emit('logout'); client.clear(); Dimensions.set({ window: window0, screen: window0 }); jest.useRealTimers(); jest.restoreAllMocks(); });

const DAY: Record<string, number> = { p2: 2, p3: 4 };
const SAVED = /^Saved$/;

/** Random coaching on two days of a program. What the coach saw on the page after each step must be on the server at the end, once. */
async function coach(seed: number, dim: boolean, steps: number) {
  const r = rng(seed);
  const pickOne = <T,>(list: T[]): T => list[Math.floor(r() * list.length)];
  const v = await open({ planId: 'p2' });
  const model: Record<string, Sheet> = { p2: onServer('p2'), p3: onServer('p3') };
  const told_: Record<string, number> = {};
  const lies: string[] = [];
  let [stale, busy, changed, old] = [0, false, 0, 0];
  const wait = async (ms: number) => {
    for (let at = 0; at < ms; at += 50) {
      await step();
      const id = planOpen();
      if (!id || busy) continue;
      const line = lineOf(v);
      told_[line] = (told_[line] ?? 0) + 1;
      if (SAVED.test(line) && !same(onServer(id), model[id])) lies.push(`${id}: ${JSON.stringify(onServer(id))} | ${JSON.stringify(model[id])} | page ${JSON.stringify(rowsOf(v).map((x) => x.sets))}`);
      if (at % 200 === 0 && SAVED.test(line) && rowsOf(v).length && !sameSets(model[id], v)) old += 1;
    }
  };
  const light = async (on: boolean, says = true) => { mockW.dark = !on; await online(on || !says); };
  const shows = () => { const id = planOpen(); return !!id && sameSets(model[id], v) && v.getByLabelText('Plan name').props.value === model[id].name; };
  const until = async (what: () => boolean, ms: number) => { for (let at = 0; at < ms && !what(); at += 50) await wait(50); return what(); };
  const go = async (id: string) => {
    if (planOpen() === id) return;
    if (!v.queryByTestId(`builder-day-${DAY[id]}`)) { await wait(500); if (!v.queryByTestId(`builder-day-${DAY[id]}`)) return; }
    await press(v.getByTestId(`builder-day-${DAY[id]}`));
    await wait(250);
  };
  const story: string[] = [];
  let refusedSeen = '';
  const back = async () => {
    const id = planOpen();
    if (v.getAllByLabelText('Back').length > 1) {
      say('TWO BACKS seed', seed, 'finger', finger, story.slice(-4), 'the page that adds is drawn', !!v.queryByTestId('exercise-picker-page'), 'window of the phone up', !!phone.up, 'exercises', rowsOf(v).length, 'of', model[id as string].rows.length, 'refused window seen', refusedSeen);
      throw new Error('two Backs');
    }
    await press(v.getByLabelText('Back')); await wait(pickOne([0, 50, 300]));
    await act(async () => { nav.navigate('CoachWorkoutBuilder', { planId: id }); });
    await wait(50);
  };
  await go('p3'); await wait(500); await go('p2'); await wait(500);
  if (dim) await light(false, r() < 0.7);
  else {
    mockW.lat = (what) => (what.startsWith('GET') ? r() * 3_000 : r() * 6_000);
    mockW.fate = () => (r() < 0.12 ? 'lost' : r() < 0.12 ? 'drop' : r() < 0.05 ? 500 : 'ok');
  }
  for (let i = 0; i < steps; i += 1) {
    if (!(await until(shows, 3_000))) {
      // What was typed is not on the page: a copy that is older than the last save. With a line it comes; nothing may be typed on it here.
      stale += 1; story.push('stale');
      const was = mockW.dark; if (was) await light(true);
      if (!(await until(shows, 60_000))) throw new Error(`seed ${seed}: the page does not show it: ${JSON.stringify([planOpen(), model, rowsOf(v), v.queryByLabelText('Plan name')?.props.value, lineOf(v), story, mockW.wire.slice(-14)])}`);
      if (was) await light(false, r() < 0.7);
    }
    const id = planOpen() as string;
    const at = Math.floor(r() * model[id].rows.length);
    const what = pickOne(['sets', 'sets', 'sets', 'sets', 'name', 'remove', 'move', 'add', 'day', 'day', 'day', 'back', 'back', 'wait', 'line']);
    story.push(`${id} ${what} ${at}`);
    busy = true;
    if (what === 'sets') { const n = 1 + Math.floor(r() * 9); await typeOn(v, 'Sets', String(n), at); model[id].rows[at] = [model[id].rows[at][0], n]; await press(v.getByTestId('builder-exercise-done')); changed += 1; if (finger) await wait(finger); }
    if (what === 'name') { const n = `Name ${i}`; await type(v, 'Plan name', n); model[id].name = n; changed += 1; }
    if (what === 'remove' && model[id].rows.length > 1) { await openRow(v, at); await press(within(v.getByTestId('builder-exercise')).getByText(/^Remove from this/)); model[id].rows.splice(at, 1); changed += 1; if (finger) await wait(finger); }
    if (what === 'move' && at > 0) {
      await press(v.getByTestId('builder-reorder'));
      await press(v.getByTestId(`move-up-${at}`));
      const [a, b] = [model[id].rows[at - 1], model[id].rows[at]]; model[id].rows[at - 1] = b; model[id].rows[at] = a; changed += 1;
      if (v.queryByTestId('move-up-1')) await press(v.getByTestId('builder-reorder'));
    }
    if (what === 'add' && !v.getByTestId('builder-add').props.accessibilityState?.disabled && model[id].rows.length < 6) {
      const ex = pickOne([PULL, SQUAT]);
      const leaving = phone.up;
      await press(v.getByTestId('builder-add')); await step();
      if (leaving && phone.up === leaving) refusedSeen += `${i} `;
      await step(); await tick(v, ex); await press(v.getByTestId('picker-add'));
      for (let k = 0; k < 10; k += 1) await step();
      if (rowsOf(v).length === model[id].rows.length + 1) { model[id].rows.push([ex, 3]); changed += 1; } else story.push('not added');
      const open_ = v.queryByTestId('exercise-picker-page');
      if (open_ && rowsOf(v).length === model[id].rows.length && open_.props && within(open_).queryAllByLabelText('Back').length && story[story.length - 1] === 'not added') await press(within(open_).getAllByLabelText('Back')[0]);
    }
    busy = false;
    if (what === 'day') await go(id === 'p2' ? 'p3' : 'p2');
    if (what === 'back') await back();
    if (what === 'line' && dim) { await light(true); await wait(pickOne([0, 50, 100, 400, 1_500])); await light(false, r() < 0.7); }
    if (what === 'line' && dim) { mockW.lat = pickOne([() => 0, () => r() * 400]); }
    await wait(pickOne([0, 0, 50, 300, 900, 2_500]));
  }
  await light(true);
  mockW.lat = () => 100; mockW.fate = () => 'ok';
  await until(() => same(onServer('p2'), model.p2) && same(onServer('p3'), model.p3), 12_000);
  for (const id of ['p2', 'p3', 'p2']) { await go(id); await until(() => planOpen() === id && shows() && lineOf(v) === 'Saved' && same(onServer(id), model[id]), 45_000); await wait(1_000); }
  await wait(4_000);
  const end = { p2: onServer('p2'), p3: onServer('p3') };
  const words = Object.keys(told_).filter(Boolean).sort();
  say(PART, 'seed', seed, 'changes', changed, 'saves', mockW.wire.filter((w) => /^#\d+ SAVE.*lands 200/.test(w)).length, 'refused409', mockW.wire.filter((w) => /lands 409/.test(w)).length, 'bad', mockW.bad.length, 'stale', stale, 'old beside Saved', old, 'lies', lies.length, 'words', words, lies.length ? lies.slice(0, 3) : '');
  expect({ seed, end, story }).toEqual({ seed, end: model, story });
  expect([shows(), lineOf(v), told.mock.calls]).toEqual([true, 'Saved', []]);
  expect(lies).toEqual([]);
}
const seeds = (from: number, n: number) => Array.from({ length: n }, (_, i) => from + i);
if (PART === 'dim') describe('random coaching without a line, with short moments of one', () => { it.each(seeds(1, 45))('seed %d', async (seed) => { await coach(seed, true, 16); }, 180_000); });
if (PART === 'slow') describe('random coaching on a slow, lossy line, leaving and opening again at once', () => { it.each(seeds(1001, 45))('seed %d', async (seed) => { await coach(seed, false, 14); }, 180_000); });

/** One workout, made on a bad line: exactly one stands on the server, with what the coach saw last. */
async function makes(seed: number) {
  const r = rng(seed);
  const pickOne = <T,>(list: T[]): T => list[Math.floor(r() * list.length)];
  const v = await open({});
  mockW.lat = () => r() * 9_000;
  mockW.fate = () => (r() < 0.25 ? 'lost' : r() < 0.25 ? 'drop' : r() < 0.15 ? pickOne([500, 409, 422, 429]) : 'ok');
  const model: Sheet = { name: '', rows: [] };
  const lies: string[] = [];
  const seen: Record<string, number> = {};
  const story: string[] = [];
  let busy = false;
  const made = () => Object.keys(mockW.plans).filter((id) => id.startsWith('made'));
  const wait = async (ms: number) => {
    for (let at = 0; at < ms; at += 50) {
      await step();
      if (busy || !v.queryByTestId('builder-screen')) continue;
      const line = lineOf(v); seen[line] = (seen[line] ?? 0) + 1;
      if (SAVED.test(line) && !(made()[0] && same(onServer(made()[0]).rows, model.rows))) lies.push(`${line} ${JSON.stringify([model, made().map(onServer)])}`);
      if (at % 200 === 0 && model.rows.length !== rowsOf(v).length) lies.push(`rows gone from the page: ${rowsOf(v).length} of ${model.rows.length} ${line} ${JSON.stringify(story)}`);
    }
  };
  if (r() < 0.6) { model.name = 'Legs'; await type(v, 'Plan name', 'Legs'); }
  for (let i = 0; i < 9; i += 1) {
    const free = !v.getByTestId('builder-add').props.accessibilityState?.disabled;
    const what = pickOne(['add', 'add', 'sets', 'name', 'again', 'again', 'back', 'wait']);
    story.push(`${what}${free ? '' : ' (busy)'}`);
    busy = true;
    if (what === 'add' && free && model.rows.length < 6) {
      const ex = pickOne([PULL, SQUAT, BENCH]);
      await press(v.getByTestId('builder-add')); await step(); await step(); await tick(v, ex);
      const button = v.getByTestId('picker-add');
      await act(async () => { void fireEvent.press(button); void fireEvent.press(button); });
      for (let k = 0; k < 3; k += 1) await step();
      if (rowsOf(v).length === model.rows.length + 1) model.rows.push([ex, 3]);
      else { story.push(`not added, ${rowsOf(v).length}`); if (rowsOf(v).length > model.rows.length + 1) lies.push('two taps added it twice'); }
    }
    if (what === 'sets' && model.rows.length && free) {
      const [at, n] = [Math.floor(r() * model.rows.length), 1 + Math.floor(r() * 9)];
      await typeOn(v, 'Sets', String(n), at); await press(v.getByTestId('builder-exercise-done')); await step();
      if (rowsOf(v)[at].sets === String(n)) model.rows[at] = [model.rows[at][0], n]; else story.push('not typed');
    }
    if (what === 'name' && free) { model.name = `N ${i}`; await type(v, 'Plan name', model.name); }
    const again = v.queryByLabelText('Try again');
    if (what === 'again' && again) await act(async () => { void fireEvent.press(again); void fireEvent.press(again); });
    busy = false;
    if (what === 'back' && !planOpen() && free && model.rows.length) {
      told.mockClear();
      await press(v.getByLabelText('Back')); await wait(100);
      if (told.mock.calls[0]?.[0] !== 'Leave without saving?') lies.push(`Back did not ask: ${JSON.stringify(told.mock.calls)} ${lineOf(v)}`);
      else await act(async () => { told.mock.calls[0][2][0].onPress(); });
    }
    await wait(pickOne([0, 300, 2_000, 9_000, 20_000]));
  }
  mockW.fate = () => 'ok'; mockW.lat = () => 100;
  for (let k = 0; k < 60 && lineOf(v) === 'Saving'; k += 1) await wait(1_000);
  if (!planOpen() && model.rows.length) { const again = v.queryByLabelText('Try again'); if (!again) lies.push('no way on'); else await press(again); await wait(5_000); }
  for (let k = 0; k < 45 && !(lineOf(v) === 'Saved' && made()[0] && same(onServer(made()[0]).rows, model.rows)); k += 1) await wait(1_000);
  await wait(3_000);
  const [id] = made();
  say('2011 LINE', lineOf(v), 'PAGE', rowsOf(v).length, 'MODEL', model.rows, 'SERVER', onServer(id), 'WIRE', mockW.wire.slice(-14), 'STORY', story);
  if (lineOf(v) !== 'Saved') {
    await press(v.getByLabelText('Back')); await wait(300);
    await act(async () => { nav.navigate('CoachWorkoutBuilder', { planId: id }); });
    await wait(60_000);
    say('2011 AGAIN', lineOf(v), 'PAGE', rowsOf(v).length, 'SERVER', onServer(id), 'WIRE', mockW.wire.slice(-6));
  }
  say(PART, 'seed', seed, 'made', made().length, 'rows', model.rows.length, 'POST', mockW.wire.filter((w) => /POST.*leaves/.test(w)).length, 'PUT', mockW.wire.filter((w) => /PUT.*leaves/.test(w)).length, 'bad', mockW.bad.length, 'words', Object.keys(seen).filter(Boolean).sort(), lies.length ? lies.slice(0, 2) : '');
  if (model.rows.length) {
    expect({ seed, made: made().length, plan: onServer(id), story }).toEqual({ seed, made: 1, plan: { name: v.getByLabelText('Plan name').props.value, rows: model.rows }, story });
    if (model.name) expect(onServer(id).name).toBe(model.name);
    expect(lineOf(v)).toBe('Saved');
  }
  expect(lies).toEqual([]);
}
if (PART === 'made') describe('a new workout on a bad line', () => { it.each(seeds(2001, 45))('seed %d', async (seed) => { await makes(seed); }, 180_000); });

if (PART === 'second') describe('the red ones of the first run', () => {
  afterEach(() => { finger = 0; });
  it.each([11, 12, 17, 19, 40])('dim seed %d, as in the first run', async (seed) => { await coach(seed, true, 16); }, 180_000);
  it.each([1014, 1044])('slow seed %d, as in the first run', async (seed) => { await coach(seed, false, 14); }, 180_000);
  it.each([11, 12, 17, 19, 40])('dim seed %d, the finger comes 400 ms after Done', async (seed) => { finger = 400; await coach(seed, true, 16); }, 180_000);
  it.each([1014, 1044])('slow seed %d, the finger comes 400 ms after Done', async (seed) => { finger = 400; await coach(seed, false, 14); }, 180_000);
  it('made 2011, opened again at the end', async () => { await makes(2011); }, 180_000);
});
if (PART === 'second') describe('one by one', () => {
  const wait = async (ms: number) => { for (let at = 0; at < ms; at += 50) await step(); };
  const words = async (v: Drawn, ms: number) => { const seen: string[] = []; for (let at = 0; at < ms; at += 50) { await step(); const l = `${lineOf(v)} [${rowsOf(v).map((x) => x.sets)}]`; if (seen[seen.length - 1] !== l) seen.push(l); } return seen; };
  const again = async (v: Drawn, id: string) => { await press(v.getByLabelText('Back')); await step(); await act(async () => { nav.navigate('CoachWorkoutBuilder', { planId: id }); }); };
  it('JUDGE sets typed, left and opened again at once, each way 4 s: what the coach reads, and what the server gets', async () => {
    for (const [up, down] of [[4_000, 4_000], [8_000, 500], [500, 8_000]]) {
      Object.assign(mockW, { lat: () => 0 });
      const v = await open({ planId: 'p2' });
      mockW.lat = (what, way) => (what.startsWith('SAVE') ? (way === 'up' ? up : down) : 350);
      mockW.wire = [];
      const n = 5 + Math.round(up / 1_000);
      await typeOn(v, 'Sets', String(n), 0); await press(v.getByTestId('builder-exercise-done'));
      await again(v, 'p2');
      const seen = await words(v, 60_000);
      say('JUDGE sets', up, down, seen, mockW.wire.filter((w) => /SAVE/.test(w)));
      expect([onServer('p2').rows[0], rowsOf(v)[0].sets, lineOf(v), told.mock.calls]).toEqual([[SQUAT, n], String(n), 'Saved', []]);
      await v.unmount(); authEvents.emit('logout'); freshPhone();
    }
  }, 120_000);
  it.skip('JUDGE an exercise added, left and opened again at once: once on the server', async () => {
    for (const [up, down] of [[4_000, 4_000], [8_000, 500], [500, 8_000]]) {
      Object.assign(mockW, { lat: () => 0 });
      const v = await open({ planId: 'p2' });
      const was = rowsOf(v).length;
      await press(v.getByTestId('builder-add')); await wait(100); await tick(v, PULL);
      mockW.lat = (what, way) => (what.startsWith('SAVE') ? (way === 'up' ? up : down) : 350); mockW.wire = [];
      await press(v.getByTestId('picker-add')); await wait(700);
      await again(v, 'p2');
      const seen = await words(v, 60_000);
      say('JUDGE add', up, down, seen, mockW.wire.filter((w) => /SAVE/.test(w)));
      expect([onServer('p2').rows.length, rowsOf(v).length, lineOf(v), told.mock.calls]).toEqual([was + 1, was + 1, 'Saved', []]);
      await v.unmount(); authEvents.emit('logout'); freshPhone();
    }
  }, 120_000);
  it('the last words of the line for each refusal of a saved workout: never Saved, and what was typed is there when it is opened again', async () => {
    for (const status of [400, 404, 409, 422, 429, 500, 503]) {
      const v = await open({ planId: 'p2' });
      const n = 1 + (status % 9);
      mockW.fate = () => status; mockW.wire = [];
      await typeOn(v, 'Sets', String(n), 0); await press(v.getByTestId('builder-exercise-done')); await wait(400);
      await press(v.getByTestId('builder-add')); await wait(100); // the page that adds opens all the same
      const picker = !!v.queryByTestId('exercise-picker-page');
      if (picker) await press(within(v.getByTestId('exercise-picker-page')).getAllByLabelText(/^(Close|Back|Cancel)/)[0]);
      const seen = await words(v, 60_000);
      const sent = mockW.wire.filter((w) => /SAVE.*leaves/.test(w)).length;
      await again(v, 'p2'); await wait(3_000);
      const there = rowsOf(v)[0].sets;
      say('REFUSED', status, 'sent', sent, seen, 'again', there, lineOf(v), 'told', told.mock.calls.length);
      expect([status, seen.slice(1).filter((w) => w.startsWith('Saved')).length, there]).toEqual([status, 0, String(n)]);
      mockW.fate = () => 'ok';
      await again(v, 'p2'); await wait(60_000);
      expect([status, onServer('p2').rows[0][1], rowsOf(v)[0].sets, lineOf(v)]).toEqual([status, n, String(n), 'Saved']);
      await v.unmount(); authEvents.emit('logout'); freshPhone(); told.mockClear();
    }
  }, 180_000);
  it.skip('Undo right after a refused save: no undo is sent, what was typed stays', async () => {
    const v = await open({ planId: 'p2' });
    await typeOn(v, 'Sets', '7', 0); await press(v.getByTestId('builder-exercise-done')); await wait(5_000);
    mockW.fate = () => 403;
    await typeOn(v, 'Sets', '9', 0); await press(v.getByTestId('builder-exercise-done')); await wait(5_000);
    mockW.wire = [];
    await press(v.getByLabelText('Undo last change')); await wait(3_000);
    say('UNDO', mockW.wire, lineOf(v), rowsOf(v).map((x) => x.sets));
    expect([mockW.wire.filter((w) => /undo/.test(w)), rowsOf(v)[0].sets, onServer('p2').rows[0][1]]).toEqual([[], '9', 7]);
  }, 60_000);
  it.skip('a first save that failed, then Ask AI that fails too: the exercises are still here, and there is still a button that saves them', async () => {
    const v = await open({});
    mockW.fate = () => 'drop';
    await add1(v, SQUAT); await wait(1_500);
    expect(v.queryByLabelText('Try again')).toBeTruthy();
    await press(v.getByLabelText('Workout actions')); await wait(100);
    await press(v.getByTestId('menu-ai')); await wait(3_000);
    say('AI AFTER FAILED', lineOf(v), wordsOf(v.getByTestId('builder-masthead')), !!v.queryByLabelText('Try again'), rowsOf(v).length);
    expect(rowsOf(v)).toHaveLength(1);
    expect(v.queryByLabelText('Try again')).toBeTruthy();
  }, 60_000);
  it.skip('left with Back while the first save runs, opened again from the list before its exercises land: shut until then, then one of each', async () => {
    const v = await open({});
    await type(v, 'Plan name', 'Legs');
    mockW.lat = () => 3_000;
    await add1(v, SQUAT); await wait(7_500); // made; its exercises are on their way
    expect(Object.keys(mockW.plans)).toContain('made1');
    await press(v.getByLabelText('Back')); await wait(300);
    await act(async () => { nav.navigate('CoachWorkoutBuilder', { planId: 'made1' }); });
    const seen = await words(v, 40_000);
    say('REOPENED FIRST SAVE', seen);
    expect([onServer('made1'), rowsOf(v).length, lineOf(v), told.mock.calls]).toEqual([{ name: 'Legs', rows: [[SQUAT, 3]] }, 1, 'Saved', []]);
  }, 60_000);
  it.skip('a second account opens the same workout after a sign-out: nothing the first one kept is shown or sent', async () => {
    const v = await open({ planId: 'p2' });
    mockW.dark = true; await online(false);
    await typeOn(v, 'Sets', '9', 0); await press(v.getByTestId('builder-exercise-done')); await wait(3_000);
    await act(async () => { await AsyncStorage.clear(); authEvents.emit('logout'); client.clear(); });
    await v.unmount(); freshPhone();
    mockW.dark = false; await online(true); mockW.wire = [];
    const w = await open({ planId: 'p2' }); await wait(30_000);
    expect([rowsOf(w)[0].sets, onServer('p2').rows[0][1], mockW.wire.filter((x) => /SAVE/.test(x)), (await AsyncStorage.getAllKeys()).filter((k) => /mirror/.test(k))]).toEqual(['4', 4, [], []]);
  }, 60_000);
  async function add1(v: Drawn, ex: string) { await press(v.getByTestId('builder-add')); await wait(100); await tick(v, ex); await press(v.getByTestId('picker-add')); }
});
