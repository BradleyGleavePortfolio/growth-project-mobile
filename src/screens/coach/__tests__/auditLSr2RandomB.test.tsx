/**
 * ROW-NOTE-M, fix round 2: what the coach last saw and did is what the client gets, on any line. The cases of the two
 * round 2 audits are here, each once, and the cases of the round's own parts; those of round 3 too. BUILDER-SAVE-M adds those of
 * "Save changes" and "Create plan" while they run, and of the plan the page opens on after them.
 *
 * The real builder page, its real autosave and query cache, and one stand-in server that holds several workouts: the lock is
 * checked first, every save gives every row a new id, an id that is gone is a 400, reps under 1 are a 400, a plan write without
 * its key or a list that is not { rows } is a 400, and every answer, a refusal too, takes the whole way back.
 */
import React, { Profiler } from 'react';
import { Alert, AppState, Keyboard, TextInput, View } from 'react-native';
import { act, fireEvent, render, renderHook, within } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { queryClient as appClient } from '../../../services/queryClient';
import { useAssignWorkoutPlan } from '../../../hooks/useWorkoutBuilder';
import { autosaveMirrorKey } from '../../../storage/autosaveMirror';
import { authEvents } from '../../../utils/authEvents';
import CoachWorkoutBuilderScreen from '../CoachWorkoutBuilderScreen';

jest.mock('../../../services/api', () => {
  const w = () => mockEnv.world;
  // As services/api.ts: a request ends after 30 seconds, whatever the server does with it.
  const inTime = <T,>(ask: Promise<T>) => new Promise<T>((ok, no) => {
    const late = setTimeout(() => no(Object.assign(new Error('timeout of 30000ms exceeded'), { isAxiosError: true, code: 'ECONNABORTED' })), 30_000);
    ask.then((v) => { clearTimeout(late); ok(v); }, (e) => { clearTimeout(late); no(e); });
  });
  return { __esModule: true, default: { get: (u: string) => inTime(w().get(u)), patch: (u: string, b: unknown, c: unknown) => inTime(w().patch(u, b, c)), put: (u: string, b: unknown, c: unknown) => inTime(w().put(u, b, c)), post: (u: string, b: unknown, c: unknown) => inTime(w().post(u, b, c)) } };
});
jest.mock('../../../api/exerciseLibraryApi', () => ({
  exerciseLibraryApi: {
    getById: async (id: string) => ({ data: { id, name: `Name ${id}` } }),
    search: async () => {
      mockEnv.searches += 1;
      if (!mockEnv.found) throw new Error('no answer');
      return { data: { items: [{ id: mockEnv.found, name: `Found exercise ${mockEnv.found}`, bodyPart: 'legs' }], nextCursor: null, total: 1 } };
    },
  },
}));
jest.mock('../../../api/aiBuilderApi', () => ({ ...jest.requireActual('../../../api/aiBuilderApi'), aiBuilderApi: { getStatus: async () => mockEnv.ai } }));
jest.mock('../../../config/featureFlags', () => ({ featureFlags: { mwbAutosave: true }, isFeatureEnabled: () => false }));
jest.mock('../../client/wearables/components/useReduceMotion', () => ({ __esModule: true, useReduceMotion: () => true }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: {
    // As the real one: a new listener is told the state at once.
    addEventListener: (f: (s: { isConnected: boolean }) => void) => {
      const e = mockEnv;
      e.net.add(f);
      void Promise.resolve().then(() => e.net.has(f) && f({ isConnected: e.connected }));
      return () => { e.net.delete(f); };
    },
    fetch: async () => ({ isConnected: true }),
  },
}));
jest.mock('@react-navigation/native', () => ({
  __esModule: true,
  useRoute: () => { const e = mockEnv; e.draws += 1; return { name: 'B', params: { planId: e.planId, ...e.params } }; },
  useNavigation: () => ({
    goBack: () => { mockEnv.goBack += 1; }, replace: (_: string, to: object) => { mockEnv.replaced.push(to); }, navigate: jest.fn(),
    addListener: (on: string, f: () => void) => { const set = on === 'focus' ? mockEnv.front : mockEnv.leave; set.add(f); return () => { set.delete(f); }; },
  }),
}));

interface Ex {
  id: string; ex: string; sets: number; reps: number; unit: string; rest: number | null; w: number | null; ss: string | null; note: string | null;
}
interface PlanState { name: string; type: string; minutes?: number | null; live: Ex[]; revs: { live: Ex[]; name: string; type: string }[]; gone?: boolean }
type Fail = 'drop' | 'dropAnswer' | number;

let serial = 0;
const uid = () => { serial += 1; return `10000000-0000-4000-8000-${serial.toString(16).padStart(12, '0')}`; };
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

class World {
  plans = new Map<string, PlanState>();
  up = true;
  /** An autosave, a read, the plan's name (or a new workout), and its whole list; the last two are as slow as an autosave when not named. */
  delay: { patch: number; get: number; name?: number; list?: number } = { patch: 180, get: 150 };
  failPatch: (Fail | undefined)[] = [];
  failName: Fail[] = [];
  failList: Fail[] = [];
  failGet: Fail[] = [];
  retryAfter?: string;
  log: { plan: string; ops: any[] }[] = [];
  codes: number[] = [];
  gets = 0;
  /** Every request for a save that left the phone, stored or not. */
  asked = 0;
  puts = 0;
  /** What the list save answers with, when it is not the rows it stored. */
  oddAnswer?: unknown;
  /** The new workout each key asked for, and how often one was asked for. */
  made = new Map<string, string>();
  makes = 0;
  plan(id: string, exs: Partial<Ex>[], name = `Workout ${id}`) {
    const p: PlanState = { name, type: 'strength', live: [], revs: [] };
    this.plans.set(id, p);
    this.commit(p, exs.map((e) => ({ id: '', ex: 'bench', sets: 3, reps: 10, unit: 'reps', rest: 60, w: null, ss: null, note: null, ...e })));
    return p;
  }
  commit(p: PlanState, rows: Ex[]) {
    p.live = rows.map((r) => ({ ...r, id: uid() }));
    p.revs.push({ live: p.live, name: p.name, type: p.type });
  }
  /** Another device, or Ask AI. */
  other(id: string, f: (rows: Ex[]) => Ex[]) { const p = this.plans.get(id)!; this.commit(p, f(p.live.map((r) => ({ ...r })))); }
  tok(p: PlanState) { return (0xabc000 + p.revs.length).toString(16).padStart(16, '0'); }
  notes(id: string) { return this.plans.get(id)!.live.map((r) => r.note); }
  brief(id: string) { return this.plans.get(id)!.live.map((r) => `${r.ex}|${r.sets}x${r.reps}|${r.rest}|${r.note ?? ''}`); }
  private http(status: number, data: object = {}): never {
    this.codes.push(status);
    throw { isAxiosError: true, message: `HTTP ${status}`, response: { status, data, headers: this.retryAfter ? { 'retry-after': this.retryAfter } : {} } };
  }
  private drop(): never { throw { isAxiosError: true, code: 'ERR_NETWORK', message: 'Network Error' }; }
  private fail(f?: Fail) { if (f === undefined || f === 'dropAnswer') return; if (f === 'drop') this.drop(); this.http(f as number, { message: 'no' }); }

  private bodyOf(id: string) {
    const p = this.plans.get(id)!;
    return {
      id, coach_id: 'coach-1', name: p.name, type: p.type, duration_estimate_minutes: p.minutes === undefined ? 45 : p.minutes, created_at: 'x', updated_at: 'x', archived_at: null,
      exercises: p.live.map((r, i) => ({
        id: r.id, workout_plan_id: id, exercise_external_id: r.ex, order: i + 1, sets: r.sets, reps_or_duration_seconds: r.reps, unit: r.unit,
        rest_seconds: r.rest, weight_lbs: r.w, superset_group_id: r.ss, notes: r.note,
      })),
    };
  }
  /** One write: the way there, stored or refused, and the whole way back, as the real one. */
  private async write<T>(ms: number, fails: Fail[], config: any, store: (key: string) => T): Promise<{ data: T }> {
    if (!this.up) { await sleep(30); this.drop(); }
    const f = fails.shift();
    await sleep(ms / 2);
    let data: T;
    try {
      const key = config?.headers?.['Idempotency-Key'];
      if (!key) this.http(400, { message: 'Idempotency-Key header is required and must be a UUID' });
      if (f !== 'dropAnswer') this.fail(f);
      data = store(key);
    } finally { await sleep(ms / 2); }
    if (f === 'dropAnswer') this.drop();
    return { data };
  }

  async get(url: string) {
    const id = /^\/workout-plans\/([^/]+)$/.exec(url)?.[1];
    if (!id) throw new Error(`stand-in has no ${url}`);
    if (!this.up) { await sleep(30); this.drop(); }
    this.gets += 1;
    const f = this.failGet.shift();
    await sleep(this.delay.get / 2);
    const p = this.plans.get(id);
    const body = p && this.bodyOf(id);
    await sleep(this.delay.get / 2);
    if (f === 'dropAnswer') this.drop();
    this.fail(f);
    if (!p || p.gone) this.http(404, { message: 'Workout plan not found' });
    return { data: body };
  }
  private rowOf(pl: any): Ex {
    if (pl.sets < 1 || pl.sets > 100 || pl.reps_or_duration_seconds < 1 || (pl.notes ?? '').length > 500) this.http(400, { message: 'bad row' });
    return {
      id: '', ex: pl.exercise_external_id, sets: pl.sets, reps: pl.reps_or_duration_seconds, unit: pl.unit ?? 'reps', rest: pl.rest_seconds ?? null,
      w: pl.weight_lbs ?? null, ss: pl.superset_group_id ?? null, note: pl.notes ?? null,
    };
  }
  async patch(url: string, body: any, config?: any) {
    const id = /^\/workout-plans\/([^/]+)\/autosave$/.exec(url)?.[1];
    // A refusal takes the whole way back, as any answer does.
    if (id) return this.autosave(id, body).catch(async (e) => { if (e.response) await sleep(this.delay.patch / 2); throw e; });
    const of = /plans\/([^/]+)/.exec(url)![1];
    return this.write(this.delay.name ?? this.delay.patch, this.failName, config, () => {
      const q = this.plans.get(of)!;
      q.name = body.name ?? q.name; q.type = body.type ?? q.type; if (body.duration_estimate_minutes !== undefined) q.minutes = body.duration_estimate_minutes;
      return this.bodyOf(of);
    });
  }
  private async autosave(id: string, body: any) {
    this.asked += 1;
    if (!this.up) { await sleep(30); this.drop(); }
    const f = this.failPatch.shift();
    await sleep(this.delay.patch / 2);
    if (f !== 'dropAnswer') this.fail(f);
    const p = this.plans.get(id);
    if (!p || p.gone) this.http(404, { message: 'Workout plan not found' });
    if (JSON.stringify(body.ops).length > 64 * 1024) this.http(400, { message: 'too big' });
    const head = p.revs.length - 1;
    if (body.lock_token !== this.tok(p)) this.http(409, { code: 'autosave_lock_stale', head_revision_index: head, lock_token: this.tok(p) });
    if (body.base_revision_index !== head) this.http(409, { code: 'autosave_conflict_retry', head_revision_index: head, lock_token: this.tok(p) });
    let m: Ex[] = p.live.map((r) => ({ ...r }));
    let name = p.name; let type = p.type; let fresh = 0;
    for (const op of body.ops) {
      if (op.op === 'plan_meta') { name = op.meta.name ?? name; type = op.meta.type ?? type; continue; }
      if (op.op === 'reorder') {
        if (op.row_ids.length !== m.length || new Set(op.row_ids).size !== m.length || !op.row_ids.every((k: string) => m.some((r) => r.id === k))) this.http(400, { message: 'reorder' });
        m = op.row_ids.map((k: string) => m.find((r) => r.id === k)!);
        continue;
      }
      if (op.op === 'upsert_exercise' && !op.row_id) { fresh += 1; m.push({ ...this.rowOf(op.payload), id: `fresh-${fresh}` }); continue; }
      const at = m.findIndex((r) => r.id === op.row_id);
      if (at < 0) this.http(400, { message: `${op.row_id} is not a live row` });
      if (op.op === 'remove_exercise') m.splice(at, 1);
      else m[at] = { ...this.rowOf(op.payload), unit: op.payload.unit ?? m[at].unit, id: op.row_id };
    }
    p.name = name; p.type = type;
    this.commit(p, m);
    this.log.push({ plan: id, ops: body.ops });
    const data = { head_revision_index: p.revs.length - 1, lock_token: this.tok(p), saved_at: '2026-12-22T00:00:00.000Z' };
    await sleep(this.delay.patch / 2);
    if (f === 'dropAnswer') this.drop();
    return { data };
  }
  async put(url: string, body: any, config?: any) {
    const id = /^\/workout-plans\/([^/]+)/.exec(url)![1];
    return this.write(this.delay.list ?? this.delay.patch, this.failList, config, () => {
      if (!Array.isArray(body.rows)) this.http(400, { message: 'rows must be an array' });
      this.puts += 1;
      this.commit(this.plans.get(id)!, body.rows.map((r: any) => this.rowOf(r))); // the list route moves the head too (recordSavedRevision)
      return this.oddAnswer ?? this.bodyOf(id).exercises;
    });
  }
  async post(url: string, body: any, config?: any) {
    const id = /^\/workout-plans\/([^/]+)\/undo$/.exec(url)?.[1];
    if (!id) return this.write(this.delay.name ?? this.delay.patch, this.failName, config, (key) => {
      this.makes += 1; // The same key again is answered with the workout it made.
      const made = this.made.get(key) ?? `made-${this.made.size + 1}`;
      if (!this.made.has(key)) Object.assign(this.plan(made, [], body.name), { type: body.type, minutes: body.duration_estimate_minutes ?? null });
      this.made.set(key, made);
      return this.bodyOf(made);
    });
    if (!this.up) { await sleep(30); this.drop(); }
    await sleep(this.delay.patch);
    const p = this.plans.get(id)!;
    const head = p.revs.length - 1;
    if (body.expected_head_index !== undefined && body.expected_head_index !== head) this.http(409, { code: 'undo_head_moved', error: 'undo_head_moved', head_revision_index: head, lock_token: this.tok(p) });
    const to = p.revs[body.to_revision_index];
    p.name = to.name; p.type = to.type;
    this.commit(p, to.live);
    return { data: { head_revision_index: p.revs.length - 1, lock_token: this.tok(p) } };
  }
}

const mockEnv = {
  found: 'squat',
  searches: 0,
  /** Called at each drawing of the page. */
  drawn: undefined as undefined | (() => void),
  /** What Ask AI says of itself; null hides it. */
  ai: null as null | object,
  world: new World(), planId: 'w1' as string | undefined, draws: 0, params: {} as object, leave: new Set<() => void>(), front: new Set<() => void>(), replaced: [] as object[], net: new Set<(s: { isConnected: boolean }) => void>(),
  app: new Set<(s: string) => void>(), client: null as unknown as QueryClient, connected: true, goBack: 0, told: [] as string[],
};
const newClient = () => { mockEnv.client = new QueryClient({ defaultOptions: appClient.getDefaultOptions() }); };
async function boot() {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  mockEnv.leave.clear(); mockEnv.front.clear(); mockEnv.replaced = []; mockEnv.params = {}; mockEnv.net.clear(); mockEnv.app.clear(); mockEnv.connected = true; mockEnv.planId = 'w1'; mockEnv.goBack = 0; mockEnv.told = []; mockEnv.ai = null; mockEnv.found = 'squat'; mockEnv.drawn = undefined;
  mockEnv.world = new World();
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, f: any) => { mockEnv.app.add(f); return { remove: () => mockEnv.app.delete(f) }; }) as never);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  jest.spyOn(Alert, 'alert').mockImplementation((title) => { mockEnv.told.push(title); });
  newClient();
}
/** The sign-out at the end lets go of every page the test left waiting. */
function shutdown() { authEvents.emit('logout'); mockEnv.client.clear(); jest.useRealTimers(); jest.restoreAllMocks(); }
async function pass(ms: number, step = 40) {
  const end = Date.now() + ms;
  let bad = 0;
  while (Date.now() < end) {
    const left = end - Date.now();
    try { await act(async () => { await jest.advanceTimersByTimeAsync(Math.min(left, left > 20_000 ? 2_000 : left > 4_000 ? 400 : step)); }); } catch (e) {
      if (!String(e).includes('callAt') || (bad += 1) > 30) throw e;
    }
  }
}
const net = (on: boolean) => act(async () => { mockEnv.connected = on; mockEnv.world.up = on; mockEnv.net.forEach((f) => f({ isConnected: on })); });

async function open(id = 'w1', wait = 1_500) {
  mockEnv.planId = id === 'new' ? undefined : id;
  const v = await render(
    <SafeAreaInsetsContext.Provider value={{ top: 40, bottom: 30, left: 0, right: 0 }}>
      <QueryClientProvider client={mockEnv.client}><Profiler id="page" onRender={() => mockEnv.drawn?.()}><CoachWorkoutBuilderScreen /></Profiler></QueryClientProvider>
    </SafeAreaInsetsContext.Provider>,
  );
  if (wait) await pass(wait);
  const vals = (re: RegExp) => v.queryAllByTestId(re).map((b) => b.props.value as string);
  const press = (l: string, i = 0) => act(async () => { await fireEvent.press(v.getAllByLabelText(l)[i]); });
  return {
    v, press,
    count: () => v.queryAllByTestId(/^row-\d+-note$/).length,
    notes: () => vals(/^row-\d+-note$/),
    sets: () => v.queryAllByLabelText('Sets').map((s) => s.props.value as string),
    reps: () => v.queryAllByLabelText('Reps').map((s) => s.props.value as string),
    planName: () => v.getByLabelText('Plan name').props.value as string,
    pill: () => (v.queryByTestId('mwb-autosave-pill')?.props.accessibilityLabel ?? '') as string,
    write: (t: string, i = 0) => act(async () => { await fireEvent.changeText(v.getByTestId(`row-${i}-note`), t); }),
    field: (l: string, i = 0) => v.getAllByLabelText(l)[i],
    put: (l: string, t: string, i = 0) => act(async () => { await fireEvent.changeText(v.getAllByLabelText(l)[i], t); }),
    leaveBox: (l: string, i = 0) => act(async () => { await fireEvent(v.getAllByLabelText(l)[i], 'blur'); }),
    save: () => act(async () => { await fireEvent.press(v.getByTestId('builder-save')); }),
    saveState: () => v.getByTestId('builder-save').props.accessibilityState as { busy?: boolean; disabled?: boolean },
    name: (t: string) => act(async () => { await fireEvent.changeText(v.getByLabelText('Plan name'), t); }),
    add: async (id: string) => {
      mockEnv.found = id;
      await act(async () => { await fireEvent.changeText(v.getByLabelText('Search exercise catalog'), `find ${id}`); });
      await pass(450);
      await act(async () => { await fireEvent.press(v.getByText(/^Found exercise/)); });
    },
    back: async () => { await act(async () => { mockEnv.leave.forEach((f) => f()); }); await v.unmount(); },
  };
}

const MIN = 60_000;
const NOTE = '1 mile, easy pace';
type Page = Awaited<ReturnType<typeof open>>;
const brief = () => mockEnv.world.brief('w1');
const kinds = () => mockEnv.world.plans.get('w1')?.live.map((r) => r.ex);
/** The phone ends the app without a word: what it had written down by then is all that is left. */
async function endApp(p: Page) {
  const kept = await AsyncStorage.getItem(autosaveMirrorKey('w1'));
  const up = mockEnv.world.up;
  mockEnv.world.up = false;
  await act(async () => { authEvents.emit('logout'); }); // what a page still does on its way out does not happen
  await p.v.unmount();
  await pass(40_000);
  mockEnv.world.up = up;
  if (kept) await AsyncStorage.setItem(autosaveMirrorKey('w1'), kept);
  else await AsyncStorage.removeItem(autosaveMirrorKey('w1'));
  mockEnv.client.clear();
  newClient();
}
beforeEach(boot);
afterEach(shutdown);


// ------------------------------------------------------------------------------------------------ AUDIT LS round 2 on #1165
// The stand-in server above is the one of workoutBuilderAnyLine.test.tsx; a request ends after 30 seconds, as in services/api.ts.
const untilTold = async (max = 240_000) => { for (let t = 0; t < max && !mockEnv.told.length; t += 50) await pass(50); };
const watch = () => {
  const { world } = mockEnv;
  const on = new Set<string>(); const met: string[] = []; let n = 0;
  for (const kind of ['patch', 'put'] as const) {
    const send = world[kind].bind(world);
    world[kind] = async (...sent: [string, any, any?]) => {
      n += 1;
      const what = `${sent[0].endsWith('/autosave') ? 'autosave' : kind === 'put' ? 'list' : 'name'}#${n}`;
      if (on.size) met.push([...on, what].join('+'));
      on.add(what);
      try { return await send(...sent) as never; } finally { on.delete(what); }
    };
  }
  return met;
};
const say = (line: string) => process.stdout.write(`\u25CF ${line}\n`);
const dice = (seed: number) => { let a = seed * 2654435761 >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
type Want = { ex: string; sets: number; reps: number; note: string };
const LINES = ['even', 'bad', 'bad', 'slow autosave', 'slow read', 'slow saves', 'very slow autosave'] as const;
const lineOf = (kind: (typeof LINES)[number], r: () => number): World['delay'] => {
  const leg = (from: number, to: number) => () => 2 * (from + r() * (to - from));
  const of = {
    even: [leg(60, 200), leg(60, 200), leg(60, 200), leg(60, 200)],
    bad: [leg(50, 1_500), leg(50, 1_500), leg(50, 1_500), leg(50, 1_500)],
    'slow autosave': [leg(300, 2_400), leg(60, 500), leg(60, 500), leg(60, 500)],
    'slow read': [leg(60, 500), leg(300, 2_400), leg(60, 500), leg(60, 500)],
    'slow saves': [leg(60, 500), leg(60, 500), leg(300, 2_400), leg(300, 2_400)],
    'very slow autosave': [leg(1_500, 6_000), leg(60, 300), leg(60, 300), leg(60, 300)],
  }[kind];
  const out = {};
  (['patch', 'get', 'name', 'list'] as const).forEach((name, i) => Object.defineProperty(out, name, { enumerable: true, get: of[i] }));
  return out as World['delay'];
};
const textOf = (n: any): string => (typeof n === 'string' ? n : (n?.children ?? []).map(textOf).join(''));

const FROM = 100;
const EAGER = false as boolean;
const COUNT = 90;

describe(`random visits on a bad line, ${EAGER ? 'typing the moment the page is open' : 'at a person\'s pace'}`, () => {
  let slowest = 0; let saves = 0; let opened = 0; let refused = 0; let offLongest = 0; let offTimes = 0; let meets = 0;
  afterAll(() => say(`visits ${FROM} to ${FROM + COUNT - 1}${EAGER ? ', typing at once' : ''}: ${saves} saves "Plan saved", ${refused} "Could not save workout", ${opened} opened again while a save ran, longest turn ${slowest} ms, button grey at the tap ${offTimes} times, longest ${offLongest} ms, autosaves of two pages at once in ${meets} visits`));
  it.each(Array.from({ length: COUNT }, (_, i) => FROM + i))('visit %d', async (seed) => {
    const r = dice(seed + 1);
    const int = (n: number) => Math.floor(r() * n);
    const between = (a: number, b: number) => a + int(b - a);
    let next = 0;
    // Each exercise once, so that every change can be followed by its exercise.
    const want: Want[] = Array.from({ length: 2 + int(3) }, () => ({ ex: `x${next++}`, sets: 3, reps: 10, note: r() < 0.3 ? 'old' : '' }));
    let name = 'Workout w1';
    mockEnv.world.plan('w1', want.map((w) => ({ ex: w.ex, sets: w.sets, reps: w.reps, note: w.note || null })));
    const met = watch();
    const server = () => { const p = mockEnv.world.plans.get('w1')!; return [p.name, ...p.live.map((x) => `${x.ex}|${x.sets}x${x.reps}|${x.note ?? ''}`)]; };
    const wanted = () => [name, ...want.map((w) => `${w.ex}|${w.sets}x${w.reps}|${w.note}`)];
    const kind = LINES[int(LINES.length)];
    const lossy = r() < 0.35;
    const trail: string[] = [`${kind}${lossy ? ', loses' : ''}`];
    let p = await open();
    mockEnv.world.delay = lineOf(kind, r);
    const names = () => p.sets().map((_, i) => /x\d+/.exec(textOf(p.v.getByTestId(`row-${i}-header`)))?.[0] ?? '?');
    const shown = () => { const [sets, reps, notes, of] = [p.sets(), p.reps(), p.notes(), names()]; return [p.planName(), ...sets.map((s, i) => `${of[i]}|${s}x${reps[i]}|${notes[i]}`)]; };
    const isShown = () => JSON.stringify(shown()) === JSON.stringify(wanted());
    const there = () => p.v.queryByTestId('builder-save') !== null && p.sets().length > 0 && !p.saveState().busy && !names().includes('?');
    const red = (what: string) => new Error(`visit ${seed}: ${what}: ${trail.join(' > ')}\npage ${JSON.stringify(shown())}\nwant ${JSON.stringify(wanted())}\nserver ${JSON.stringify(server())}`);
    for (let visit = 0; visit < 2 + int(2); visit += 1) {
      for (let t = 0; t < 450 && !(there() && (EAGER || isShown())); t += 1) await pass(200);
      if (!EAGER && !isShown()) throw red('the page does not show the last work');
      for (let act_ = 1 + int(4); act_ > 0; act_ -= 1) {
        for (let t = 0; t < 40 && names().includes('?'); t += 1) await pass(50);
        const of = names(); const i = int(of.length); const w = want.find((x) => x.ex === of[i]); const what = int(8);
        if (!w) { trail.push(`(${of[i]} is still drawn)`); await pass(300); continue; }
        if (what === 0) { await p.press('Increase sets', i); w.sets = Number(p.sets()[i]); trail.push(`sets ${w.ex}`); }
        else if (what === 1) { w.note = `n${int(1000)}`; await p.write(w.note, i); trail.push(`note ${w.ex}`); }
        else if (what === 2 && want.length < 7) { const ex = `x${next++}`; await p.add(ex); want.push({ ex, sets: 3, reps: 10, note: '' }); trail.push(`add ${ex}`); }
        else if (what === 3 && want.length > 2) { await p.press('Remove exercise', i); want.splice(want.indexOf(w), 1); trail.push(`out ${w.ex}`); }
        else if (what === 4 && i > 0 && of.join() === want.map((x) => x.ex).join()) { await p.press('Move exercise up', i); [want[i - 1], want[i]] = [want[i], want[i - 1]]; trail.push(`up ${w.ex}`); }
        else if (what === 5) { name = `Day ${int(1000)}`; await p.name(name); trail.push('name'); }
        else { w.reps = 5 + int(20); await p.put('Reps', String(w.reps), i); await p.leaveBox('Reps', i); trail.push(`reps ${w.ex}`); }
        await pass(r() < 0.5 ? between(100, 900) : between(900, 3_000));
      }
      if (lossy) {
        const how = (['drop', 'dropAnswer', 500] as Fail[])[int(3)];
        const where = (['failName', 'failList', 'failPatch', 'failGet'] as const)[int(4)];
        (mockEnv.world[where] as unknown[]).push(how); trail.push(`${where} ${String(how)}`);
      }
      // A person taps when the button is not grey.
      let off = 0; for (; off < 120_000 && p.saveState().disabled; off += 100) await pass(100);
      if (off) { offTimes += 1; offLongest = Math.max(offLongest, off); trail.push(`grey ${off}`); }
      if (p.saveState().disabled) throw red('the save button stays grey');
      mockEnv.told = [];
      const t0 = Date.now();
      await p.save(); trail.push('SAVE');
      const way = int(4);
      if (way > 0) {
        await pass(between(300, 2_500)); await p.back(); trail.push('back');
        await pass(between(300, 2_000));
        if (!mockEnv.told.length) opened += 1;
        p = await open('w1', 0); trail.push('open');
        if (way === 3 && !mockEnv.told.length) { await pass(between(100, 1_500)); await p.back(); await pass(between(100, 1_500)); p = await open('w1', 0); trail.push('back, open'); }
        if (p.v.queryAllByLabelText('Increase sets').length && p.saveState().busy) await p.press('Increase sets', 0); // shut: this does nothing
      }
      await untilTold();
      const turn = Date.now() - t0; slowest = Math.max(slowest, turn);
      trail.push(`${mockEnv.told.join() || 'NO ANSWER'} after ${turn}`);
      if (!mockEnv.told.length) throw red('the save has no end');
      if (mockEnv.told[0] === 'Plan saved') {
        saves += 1;
        if (JSON.stringify(server()) !== JSON.stringify(wanted())) throw red('"Plan saved" is not true');
        if (way === 0) { await p.back(); await pass(between(0, 1_500)); p = await open('w1', 0); trail.push('closed, open'); }
      } else refused += 1;
    }
    await pass(3 * MIN);
    if (met.length) meets += 1;
    // The save meets nothing. Two autosaves, of the page that closed and of the one opened, may: that is as it was.
    const bad = met.filter((m) => /name|list/.test(m));
    if (JSON.stringify([server(), shown(), bad]) !== JSON.stringify([wanted(), wanted(), []])) throw red(`in the end, met ${bad.join(' ') || 'nothing'}`);
    await p.back(); await pass(MIN);
    expect(server()).toEqual(wanted());
  }, 120_000);
});
