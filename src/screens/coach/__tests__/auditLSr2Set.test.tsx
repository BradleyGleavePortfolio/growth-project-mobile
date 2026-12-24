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
  jest.useFakeTimers({ now: new Date(2026, 11, 23, 12, 0, 0) }); // noon: a case that waits minutes never meets midnight by chance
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
/** Every write of a plan while it is on its way: how many at one time, and which. */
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

const at = (row: string, ex = 'bench') => `${ex}|3x10|60|${row}`;
const HUNG = 10 * MIN;
/** The server's rule for one key (withIdempotency): what it made, or 409 while the first is still at work. */
const assignServer = (plan: { ms?: number; lost?: boolean }[]) => {
  const given = new Map<string, { rows: string[]; ready: boolean }>(); const keys: string[] = []; const codes: number[] = [];
  mockEnv.world.post = async (_: string, __: unknown, config?: any) => {
    const step = plan.shift() ?? {}; const key = config.headers['Idempotency-Key']; keys.push(key);
    const had = given.get(key);
    if (had && !had.ready) { codes.push(409); await sleep(50); throw { isAxiosError: true, message: '409', response: { status: 409, data: {} } }; }
    if (!had) {
      const made = { rows: brief(), ready: false }; given.set(key, made);
      const work = sleep(step.ms ?? 200).then(() => { made.ready = true; });
      if (step.lost) { await sleep(300); throw { isAxiosError: true, code: 'ERR_NETWORK', message: 'Network Error' }; }
      await work;
    }
    codes.push(201);
    return { data: { id: key } } as never;
  };
  return { given, keys, codes };
};
const sam = { clientId: 'c1', clientName: 'Sam Lee' };
const tapAssign = (p: Page) => act(async () => { await fireEvent.press(p.v.getByTestId('client-copy-assign')); });
const noteOf = (p: Page) => p.v.queryByTestId('client-copy-note')?.props.children as string | undefined;
const DONE = 'Assigned to Sam for today.';

describe('Assign for today', () => {
  it('two taps in one moment: one workout, and the page says that it was given', async () => {
    mockEnv.params = sam; mockEnv.world.plan('w1', [{}]);
    const s = assignServer([]); const p = await open();
    await act(async () => { const b = p.v.getByTestId('client-copy-assign'); void fireEvent.press(b); void fireEvent.press(b); });
    await pass(3_000);
    say(`assign, two taps in one moment: keys ${new Set(s.keys).size}, asked ${s.keys.length}, codes ${s.codes.join()}, says ${noteOf(p)}`);
    expect(s.given.size).toBe(1);
  });
  it('the answer is lost while the server is still at work, two more taps: one workout', async () => {
    mockEnv.params = sam; mockEnv.world.plan('w1', [{}]);
    const s = assignServer([{ ms: 4_000, lost: true }]); const p = await open();
    await tapAssign(p); await pass(1_000); const first = noteOf(p);
    await tapAssign(p); await pass(1_000); const second = noteOf(p);
    await pass(4_000); await tapAssign(p); await pass(1_000);
    expect([first, second, noteOf(p), s.codes, s.given.size]).toEqual([expect.stringMatching(/not assigned/), expect.stringMatching(/not assigned/), DONE, [409, 201], 1]);
  });
  it('a word with a space at its end, a name with one, the answer lost, tapped again much later: one workout', async () => {
    mockEnv.params = sam; mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    const s = assignServer([{ lost: true }]); const p = await open();
    await p.write('slow ', 0); await p.name('Leg day '); await pass(6_000);
    await tapAssign(p); await pass(2_000); const first = noteOf(p);
    await pass(5 * MIN);
    await tapAssign(p); await pass(2_000);
    expect([first, noteOf(p), s.given.size]).toEqual([expect.stringMatching(/not assigned/), DONE, 1]);
  });
  it.each([['23:58', 58, 2], ['23:50', 50, 1]] as const)('the answer lost at %s, tapped again five minutes later', async (_at, minute, given) => {
    jest.setSystemTime(new Date(2026, 11, 23, 23, minute, 0));
    mockEnv.params = sam; mockEnv.world.plan('w1', [{}]);
    const s = assignServer([{ lost: true }]); const p = await open();
    await tapAssign(p); await pass(2_000); await pass(5 * MIN); await tapAssign(p); await pass(2_000);
    say(`assign, the answer lost at 23:${minute}, again five minutes later: ${s.given.size} given`);
    expect([noteOf(p), s.given.size]).toEqual([DONE, given]);
  });
  it('tapped twice right after a last word, its answer lost, tapped until it is given: one workout, with that word', async () => {
    mockEnv.params = sam; mockEnv.world.plan('w1', [{}]); mockEnv.world.delay = { get: 300, patch: 600 };
    const s = assignServer([{ lost: true }]); const p = await open();
    await p.write('slow', 0); await pass(100);
    await tapAssign(p); await pass(150); await tapAssign(p);
    for (let i = 0; i < 8 && noteOf(p) !== DONE; i += 1) { await pass(1_500); await tapAssign(p); }
    await pass(2_000);
    expect([noteOf(p), [...s.given.values()].map((g) => g.rows)]).toEqual([DONE, [[at('slow')]]]);
  });
  it('the answer lost, then changed: the second is the workout as it is now, under a key of its own; tapped once more after that is lost too: no third one', async () => {
    mockEnv.params = sam; mockEnv.world.plan('w1', [{}]);
    const s = assignServer([{ lost: true }, { lost: true }]); const p = await open();
    await tapAssign(p); await pass(1_000);
    await p.press('Increase sets'); await pass(5_000);
    await tapAssign(p); await pass(1_000); await tapAssign(p); await pass(1_000);
    expect([noteOf(p), [...s.given.values()].map((g) => g.rows)]).toEqual([DONE, [['bench|3x10|60|'], ['bench|4x10|60|']]]);
  });
  it('the answer lost, the plan changed on a tablet, tapped again', async () => {
    mockEnv.params = sam; mockEnv.world.plan('w1', [{}]);
    const s = assignServer([{ lost: true }]); const p = await open();
    await tapAssign(p); await pass(1_000);
    mockEnv.world.other('w1', (rows) => rows.map((r) => ({ ...r, sets: 5 })));
    await tapAssign(p); await pass(1_000);
    say(`assign, a tablet changed it in between: ${s.given.size} given, the last ${JSON.stringify([...s.given.values()].pop()?.rows)}, page shows sets ${p.sets().join()}, says ${noteOf(p)}`);
  });
});

describe('an autosave that never answers', () => {
  const hang = async () => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    const p = await open();
    mockEnv.world.delay = { get: 200, name: 200, list: 200, patch: HUNG };
    await p.write('slow', 1); await pass(850);
    return p;
  };
  const full = [at(''), at('slow', 'plank')];
  it('left while the save waits for it, opened again: it says Saving for no longer than the wait and the save take, then it is open and right', async () => {
    let p = await hang();
    const t0 = Date.now(); await p.save(); await pass(1_000); await p.back(); await pass(1_000);
    p = await open('w1', 0);
    const said = new Set<string>();
    while (p.saveState().busy && Date.now() - t0 < 4 * MIN) { said.add(p.pill()); await pass(100); }
    const turned = Date.now() - t0;
    say(`hung autosave, left and opened again: open after ${turned} ms`);
    await pass(2_000);
    expect([mockEnv.told, [...said], turned < 32_000, brief(), p.notes()]).toEqual([['Plan saved'], ['Saving\u2026'], true, full, ['', 'slow']]);
    // And the next change of that page goes out, though the first autosave still hangs.
    mockEnv.world.delay = { get: 200, name: 200, list: 200, patch: 200 }; mockEnv.told = [];
    await p.press('Increase sets', 0); await pass(300);
    let grey = 0; for (; grey < 5 * MIN && p.saveState().disabled; grey += 100) await pass(100);
    const t1 = Date.now(); await p.save(); await untilTold();
    say(`the save after it: the button grey for ${grey} ms, told ${mockEnv.told.join()} after ${Date.now() - t1} ms`);
    expect([mockEnv.told, brief()]).toEqual([['Plan saved'], ['bench|4x10|60|', at('slow', 'plank')]]);
  });
  it('left without a save, opened again after 5 and after 20 seconds, "Save changes" at once: it waits what is left of the 30 seconds and no more', async () => {
    for (const later of [5_000, 20_000]) {
      mockEnv.told = [];
      let p = await hang();
      await p.back(); mockEnv.world.delay = { get: 200, name: 200, list: 200, patch: 200 }; await pass(later); // that one hangs, the next do not
      p = await open('w1', 600);
      let grey = 0; for (; grey < 5 * MIN && p.saveState().disabled; grey += 100) await pass(100);
      const t0 = Date.now(); await p.save(); await untilTold();
      say(`hung autosave of the page before, ${later} ms later: the button grey for ${grey} ms, "${p.pill()}", told ${mockEnv.told.join()} after ${Date.now() - t0} ms`);
      expect([mockEnv.told, brief(), grey < 5_000, Date.now() - t0 <= 31_500 - later]).toEqual([['Plan saved'], full, true, true]);
      await p.back(); await act(async () => { authEvents.emit('logout'); }); mockEnv.client.clear(); newClient(); await AsyncStorage.clear();
    }
  });
  it.each([29_000, 29_900, 30_000])('it lands after %d ms: the save is true', async (ms) => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    const p = await open();
    await p.write('one', 0); await pass(5_000);
    mockEnv.world.delay = { get: 200, name: 200, list: 900, patch: ms };
    await p.name('Leg day'); await pass(850); await p.name('Leg day, heavy'); await pass(100);
    await p.save(); await untilTold();
    expect([mockEnv.told, mockEnv.world.plans.get('w1')?.name]).toEqual([['Plan saved'], 'Leg day, heavy']);
    await p.back(); await pass(MIN);
    expect(mockEnv.world.plans.get('w1')?.name).toBe('Leg day, heavy');
  });
  it('the app is put in the background and ended while the save waits: opened again, the change is there, once', async () => {
    let p = await hang(); await p.add('squat'); await pass(100);
    await p.save(); await pass(2_000);
    await act(async () => { mockEnv.app.forEach((f) => f('background')); }); await pass(500);
    await endApp(p);
    mockEnv.world.delay = { get: 200, patch: 200 };
    p = await open('w1', 30_000);
    expect([brief(), p.notes()]).toEqual([[...full, at('', 'squat')], ['', 'slow', '']]);
  });
  it('signed out while the save waits: what still leaves the phone after that', async () => {
    const p = await hang();
    await p.save(); await pass(1_000);
    const before = [mockEnv.world.gets, mockEnv.world.puts];
    await act(async () => { authEvents.emit('logout'); }); mockEnv.client.clear(); await p.v.unmount();
    await pass(MIN);
    say(`signed out in the wait: reads ${mockEnv.world.gets - before[0]}, lists ${mockEnv.world.puts - before[1]}, said ${mockEnv.told.join() || 'nothing'}`);
    // As the real server: a request of nobody, or of the next coach, is refused.
  });
  it('signed out while the save waits, the next requests are refused as the real server does: what comes up over the sign-in page', async () => {
    const p = await hang();
    await p.save(); await pass(1_000);
    await act(async () => { authEvents.emit('logout'); }); mockEnv.client.clear(); await p.v.unmount();
    mockEnv.world.failGet = [401]; mockEnv.world.failName = [401]; mockEnv.world.failList = [401];
    const t0 = Date.now(); await untilTold(2 * MIN);
    say(`signed out in the wait, then refused: "${mockEnv.told.join() || 'nothing'}" ${Date.now() - t0} ms after the sign-out`);
    expect(mockEnv.told).toEqual([]);
  });
});

describe('two pages of one workout, one under the other, as the Clients tab and the Programs tab can hold it', () => {
  const Page = () => <CoachWorkoutBuilderScreen />;
  const Both = ({ second }: { second: boolean }) => (
    <SafeAreaInsetsContext.Provider value={{ top: 40, bottom: 30, left: 0, right: 0 }}>
      <QueryClientProvider client={mockEnv.client}><View testID="A"><Page /></View>{second ? <View testID="B"><Page /></View> : null}</QueryClientProvider>
    </SafeAreaInsetsContext.Provider>
  );
  const covered = async (slow = 2_000) => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    const v = await render(<Both second={false} />); await pass(1_500);
    const a = () => within(v.getByTestId('A'));
    await act(async () => { await fireEvent.changeText(a().getByTestId('row-0-note'), 'one'); }); await pass(5_000);
    mockEnv.world.delay = { get: 200, patch: slow };
    mockEnv.found = 'squat';
    await act(async () => { await fireEvent.changeText(a().getByLabelText('Search exercise catalog'), 'find squat'); }); await pass(450);
    await act(async () => { await fireEvent.press(a().getByText(/^Found exercise/)); }); await pass(900); // its autosave has left
    await v.rerender(<Both second />); await pass(5_000);
    expect(kinds()).toEqual(['bench', 'plank', 'squat']);
    mockEnv.world.delay = { get: 200, patch: 200 };
    return { v, a, close: async () => { await v.rerender(<Both second={false} />); await pass(500); } };
  };
  const both = () => [kinds(), mockEnv.world.plans.get('w1')?.name];
  it('the first page is renamed after the second one is closed: each exercise is there once', async () => {
    const { a, close } = await covered(); await close();
    await act(async () => { await fireEvent.changeText(a().getByLabelText('Plan name'), 'Leg day'); }); await pass(20_000);
    say(`two pages, renamed after: ${JSON.stringify(both())}`);
    expect(both()).toEqual([['bench', 'plank', 'squat'], 'Leg day']);
  });
  it('a note on the first page after the second one is closed: each exercise is there once', async () => {
    const { a, close } = await covered(); await close();
    await act(async () => { await fireEvent.changeText(a().getByTestId('row-1-note'), 'two'); }); await pass(20_000);
    say(`two pages, a note after: ${JSON.stringify([kinds(), mockEnv.world.notes('w1')])}`);
    expect([kinds(), mockEnv.world.notes('w1')]).toEqual([['bench', 'plank', 'squat'], ['one', 'two', null]]);
  });
  it('nothing is touched after the second one is closed: what the first page says, and that it is left in peace', async () => {
    const { a, close } = await covered(); await close(); await pass(20_000);
    say(`two pages, nothing after: ${JSON.stringify(both())}, the sign of the first page "${a().queryByTestId('mwb-autosave-pill')?.props.accessibilityLabel ?? 'none'}"`);
    expect(kinds()).toEqual(['bench', 'plank', 'squat']);
  });
  it('the app goes to the background with both open: each exercise is there once', async () => {
    await covered();
    await act(async () => { mockEnv.app.forEach((f) => f('background')); }); await pass(20_000);
    expect(kinds()).toEqual(['bench', 'plank', 'squat']);
  });
  it('"Save changes" on the first after that: each exercise is there once', async () => {
    const { a, close } = await covered(); await close(); mockEnv.told = [];
    await act(async () => { await fireEvent.press(a().getByTestId('builder-save')); }); await untilTold(); await pass(20_000);
    expect([mockEnv.told, kinds()]).toEqual([['Plan saved'], ['bench', 'plank', 'squat']]);
  });
  it('the first page is left after that: each exercise is there once', async () => {
    const { v } = await covered(); await v.rerender(<Both second={false} />);
    await act(async () => { mockEnv.leave.forEach((f) => f()); }); await v.unmount(); await pass(20_000);
    expect(kinds()).toEqual(['bench', 'plank', 'squat']);
  });
});

describe('the save meets an autosave in trouble', () => {
  it.each([[403], [400], [429], [500], ['drop' as Fail]])('the autosave is answered with %s, then "Save changes" in that moment, half a second and three seconds later', async (f) => {
    for (const gap of [0, 500, 3_000]) {
      mockEnv.told = []; serial += 1;
      mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
      const met = watch();
      const p = await open(); mockEnv.world.delay = { get: 250, patch: 300, name: 700, list: 700 };
      mockEnv.world.failPatch = [f as Fail, f as Fail];
      await p.write('slow', 1); await p.press('Increase sets', 0); await pass(1_120 + gap);
      await p.save(); await untilTold(); const said = brief(); await p.back(); await pass(2 * MIN);
      const all = ['bench|4x10|60|', at('slow', 'plank')];
      expect([gap, mockEnv.told, said, brief(), met]).toEqual([gap, ['Plan saved'], all, all, []]);
      await act(async () => { authEvents.emit('logout'); }); mockEnv.client.clear(); newClient(); await AsyncStorage.clear(); mockEnv.world.failPatch = [];
    }
  });
  it('the save fails on a page that was left and opened again: Saving goes, the page is open, and what waited goes out by itself', async () => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    let p = await open(); mockEnv.world.delay = { get: 300, patch: 300, name: 900, list: 900 }; mockEnv.world.failList = [500];
    await p.write('slow', 1); await pass(300); await p.save(); await pass(500); await p.back(); await pass(300);
    p = await open('w1', 0); expect(p.pill()).toBe('Saving\u2026');
    await untilTold(); await pass(200);
    const open1 = p.field('Plan name').props.editable;
    await pass(10_000);
    expect([mockEnv.told, open1, brief(), p.notes(), /^Saving/.test(p.pill())]).toEqual([['Could not save workout'], true, [at(''), at('slow', 'plank')], ['', 'slow'], false]);
  });
  it('undone, then "Save changes" while a slow autosave of one more change is on its way', async () => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    const met = watch(); const p = await open(); mockEnv.world.delay = { get: 200, patch: 300 };
    await p.write('one', 0); await pass(4_000);
    await p.press('Undo last change'); await pass(4_000);
    expect(p.notes()).toEqual(['', '']);
    mockEnv.world.delay = { get: 200, patch: 2_500, name: 200, list: 200 };
    await p.press('Increase sets', 1); await pass(900); await p.save(); await untilTold(); await pass(MIN);
    expect([mockEnv.told, brief(), met]).toEqual([['Plan saved'], [at(''), 'plank|4x10|60|'], []]);
  });
});

describe('the four writes as the phone sends them', () => {
  it('Create plan, Save changes and Assign for today', async () => {
    const sent: object[] = [];
    const { world } = mockEnv; mockEnv.params = sam;
    for (const kind of ['patch', 'put', 'post'] as const) {
      const send = world[kind].bind(world);
      world[kind] = async (...a: [string, any, any?]) => { if (!/autosave$/.test(a[0])) sent.push({ how: kind, url: a[0], body: a[1], headers: a[2]?.headers }); return await send(...a) as never; };
    }
    let p = await open('new'); await p.name('Leg day'); await p.add('squat'); await p.write('slow', 0); await p.save(); await untilTold(); await p.back(); await pass(2_000);
    mockEnv.told = []; mockEnv.world.plan('w1', [{ note: 'x' }, { ex: 'plank', unit: 'seconds' }]);
    p = await open('w1'); await p.put('Estimated duration in minutes', ''); await p.press('Increase sets', 0); await p.save(); await untilTold();
    await tapAssign(p); await pass(2_000);
    sent.forEach((s) => say(`SENT ${JSON.stringify(s)}`));
  });
});
