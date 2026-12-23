jest.mock('../../../hooks/useAutosave', () => jest.requireActual('../../../hooks/useAutosave.old'));
jest.mock('../../../hooks/useWorkoutBuilder', () => jest.requireActual('../../../hooks/useWorkoutBuilder.old'));
jest.mock('../../../api/workoutBuilderApi', () => jest.requireActual('../../../api/workoutBuilderApi.old'));
jest.mock('../../../components/coach/ai-entry/ClientCopyBar', () => jest.requireActual('../../../components/coach/ai-entry/ClientCopyBar.old'));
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
import { Alert, AppState, Keyboard, TextInput } from 'react-native';
import { act, fireEvent, render, renderHook } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { queryClient as appClient } from '../../../services/queryClient';
import { useAssignWorkoutPlan } from '../../../hooks/useWorkoutBuilder';
import { autosaveMirrorKey } from '../../../storage/autosaveMirror';
import { authEvents } from '../../../utils/authEvents';
import CoachWorkoutBuilderScreen from '../CoachWorkoutBuilderScreen.old';

jest.mock('../../../services/api', () => {
  const w = () => mockEnv.world;
  return { __esModule: true, default: { get: (u: string) => w().get(u), patch: (u: string, b: unknown, c: unknown) => w().patch(u, b, c), put: (u: string, b: unknown, c: unknown) => w().put(u, b, c), post: (u: string, b: unknown, c: unknown) => w().post(u, b, c) } };
});
jest.mock('../../../api/exerciseLibraryApi', () => ({
  exerciseLibraryApi: {
    getById: async (id: string) => ({ data: { id, name: `Name ${id}` } }),
    search: async () => {
      mockEnv.searches += 1;
      if (!mockEnv.found) throw new Error('no answer');
      return { data: { items: [{ id: mockEnv.found, name: 'Found exercise', bodyPart: 'legs' }], nextCursor: null, total: 1 } };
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
      await act(async () => { await fireEvent.press(v.getByText('Found exercise')); });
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

/** The line goes; or requests fail while the phone still calls it connected. */
const untilTold = async (max = 60_000) => { for (let t = 0; t < max && !mockEnv.told.length; t += 50) await pass(50); };
const saveAndClose = async (p: Page) => { await p.save(); await untilTold(); await p.back(); };

// ---------------------------------------------------------------- LO-1165-2: my own set cases
/** From a moment on, requests of these kinds have no answer for 30 s and fail then, as services/api.ts lets them. */
const hang = (which: (kind: string) => boolean) => {
  const { world } = mockEnv; const log: string[] = [];
  const kindOf = (m: string, u: string) => (m === 'patch' ? (u.endsWith('/autosave') ? 'autosave' : 'name') : m === 'put' ? 'list' : m);
  for (const m of ['get', 'patch', 'put', 'post'] as const) {
    const send = (world[m] as any).bind(world);
    (world as any)[m] = async (...a: any[]) => {
      const kind = kindOf(m, a[0]); log.push(kind);
      if (!which(kind)) return send(...a);
      await sleep(30_000); throw { isAxiosError: true, code: 'ECONNABORTED', message: 'timeout of 30000ms exceeded' };
    };
  }
  return log;
};
const timeTold = async (max = 10 * MIN) => { const t = Date.now(); while (!mockEnv.told.length && Date.now() - t < max) await pass(100, 100); return Math.round((Date.now() - t) / 1000); };

describe('how long the button turns', () => {
  it.each([
    ['only the autosave has no answer', (k: string) => k === 'autosave', 29, 32, 'Plan saved'],
    ['only the reads have no answer', (k: string) => k === 'get', 0, 100, 'Could not save workout'],
    ['nothing has an answer', () => true, 0, 185, 'Could not save workout'],
  ] as const)('%s', async (what, which, lo, hi, said) => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    const p = await open(); hang(which as never);
    await p.write('slow', 1); await pass(850);
    await p.save();
    const s = await timeTold();
    console.info(`LO-TIME ${what}: ${s} s, ${mockEnv.told}`);
    expect(mockEnv.told).toEqual([said]);
    expect(s).toBeGreaterThanOrEqual(lo); expect(s).toBeLessThanOrEqual(hi);
    expect(p.saveState().busy).toBeFalsy();
    if (said !== 'Plan saved') { await p.write('slow and long', 1); expect(p.notes()).toEqual(['', 'slow and long']); }
  }, 60_000);
  it.each([['refused 409', 409], ['refused 500', 500], ['lost', 'drop'], ['its answer lost', 'dropAnswer']] as [string, Fail][])('the autosave on its way is %s: the save goes on at once, and nothing is lost or there twice', async (_, f) => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    const p = await open(); await p.press('Increase sets', 0); await pass(5_000);
    mockEnv.world.delay = { get: 200, name: 200, list: 200, patch: 2_000 }; if (f !== 409) mockEnv.world.failPatch = [f];
    if (f === 409) mockEnv.world.other('w1', (rows) => rows.map((x, i) => (i === 1 ? { ...x, reps: 12 } : x)));
    await p.add('squat'); await p.write('slow', 1); await pass(1_000);
    await p.save(); const s = await timeTold();
    expect([mockEnv.told, s <= 4]).toEqual([['Plan saved'], true]);
    const all = ['bench|4x10|60|', `plank|3x${f === 409 ? 12 : 10}|60|slow`, 'squat|3x10|60|'];
    expect(brief()).toEqual(all);
    await p.back(); await pass(5 * MIN); expect(brief()).toEqual(all);
    const q = await open('w1', 3_000); expect(q.notes()).toEqual(['', 'slow', '']); await pass(MIN); expect(brief()).toEqual(all);
  }, 60_000);
  it('the autosave has no answer for 30 s and lands after all, 5 s later: what is on the server at the end', async () => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    const p = await open(); await p.press('Increase sets', 0); await pass(5_000);
    mockEnv.world.delay = { get: 200, name: 200, list: 200, patch: 70_000 };
    await p.add('squat'); await p.write('slow', 1); await pass(1_000);
    await p.save(); const s = await timeTold(); await p.back(); await pass(5 * MIN);
    console.info(`LO-LATE ${s} s ${JSON.stringify(brief())}`);
    expect(brief()).toEqual(['bench|4x10|60|', 'plank|3x10|60|slow', 'squat|3x10|60|']);
  }, 60_000);
});

describe('the coach signs out while the save waits for the autosave', () => {
  it.each([[500, 'autosave'], [100, 'get']] as const)('%d ms after the tap: what the phone still sends for this workout', async (after, hung) => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    const p = await open(); mockEnv.world.delay = { get: hung === 'get' ? 3_000 : 200, name: 200, list: 200, patch: hung === 'autosave' ? 8_000 : 100 };
    await p.write('slow', 1); await pass(850);
    await p.save(); await pass(after);
    const log = hang(() => false);
    await act(async () => { authEvents.emit('logout'); mockEnv.client.clear(); }); await p.v.unmount();
    await pass(2 * MIN);
    console.info(`LO-SIGNOUT ${hung} sent after the sign-out: ${log.join(',') || 'nothing'}; said: ${mockEnv.told.join(',') || 'nothing'}`);
    expect(true).toBe(true);
  }, 60_000);
});

describe('one workout open in two tabs (Clients and Programs both have the builder), both on the phone at once', () => {
  const { within } = jest.requireActual('@testing-library/react-native'); const { View } = jest.requireActual('react-native');
  const Tabs = ({ both }: { both: boolean }) => (
    <SafeAreaInsetsContext.Provider value={{ top: 40, bottom: 30, left: 0, right: 0 }}><QueryClientProvider client={mockEnv.client}>
      <View testID="A"><CoachWorkoutBuilderScreen /></View>{both ? <View testID="B"><CoachWorkoutBuilderScreen /></View> : null}
    </QueryClientProvider></SafeAreaInsetsContext.Provider>
  );
  it.each([[900, 300, 3_000], [900, 9_000, 3_000], [6_000, 6_000, 300], [300, 100, 900]])('an exercise added, the other tab opens it %d ms later, back to the first after %d ms and one more set; an autosave of %d ms', async (gap, back, patch) => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]); mockEnv.planId = 'w1';
    const v = await render(<Tabs both={false} />); await pass(1_500);
    const at = (tab: string) => { const q = within(v.getByTestId(tab)); return { q, press: (l: string, i = 0) => act(async () => { await fireEvent.press(q.getAllByLabelText(l)[i]); }), said: () => `${q.queryAllByLabelText('Sets').map((x: any) => x.props.value).join('')} "${q.queryByTestId('mwb-autosave-pill')?.props.accessibilityLabel ?? ''}"${q.getByTestId('builder-save').props.accessibilityState.disabled ? ' off' : ''}` }; };
    const seen: string[] = []; const log = (what: string) => seen.push(`${what}: ${['A', 'B'].filter((t) => v.queryByTestId(t)).map((t) => at(t).said()).join(' || ')} server ${brief().join(' ')}`);
    await at('A').press('Increase sets', 1); await pass(6_000); mockEnv.world.delay = { get: 300, patch };
    mockEnv.found = 'squat'; await act(async () => { await fireEvent.changeText(at('A').q.getByLabelText('Search exercise catalog'), 'find squat'); }); await pass(450); await act(async () => { await fireEvent.press(at('A').q.getByText('Found exercise')); });
    await pass(gap); log('added'); await v.rerender(<Tabs both />); log('second opened'); await pass(back); log('later');
    await at('A').press('Increase sets', 0); log('one more set in the first'); await pass(5_000); log('5 s'); await pass(MIN); log('a minute');
    const soon = brief().join(' ');
    await at('A').press('Increase sets', 2); await pass(MIN); log('one more in the first, a minute');
    await act(async () => { await fireEvent.press(at('A').q.getByTestId('builder-save')); }); await untilTold(); await pass(2_000); log('Save changes in the first');
    const told = mockEnv.told.join(); const got = brief();
    await at('B').press('Increase sets', 1); await pass(MIN); log('one more set in the second, a minute');
    console.info(`LO-TABS ${gap}/${back}/${patch}: a minute after ${soon}; Save changes says "${told}"\n${seen.join('\n')}`);
    const end = brief(); await v.unmount();
    expect([got, end]).toEqual([['bench|4x10|60|', 'plank|4x10|60|', 'squat|4x10|60|'], ['bench|4x10|60|', 'plank|5x10|60|', 'squat|4x10|60|']]);
  }, 60_000);
});

describe('Assign for today, at a coach\'s pace', () => {
  const setUp = async (fails: Fail[], ms = 300) => {
    mockEnv.params = { clientId: 'c1', clientName: 'Sam Lee' };
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    const given = new Map<string, string[]>(); let asked = 0;
    mockEnv.world.post = async (_: string, body: any, config?: any) => {
      asked += 1; const f = fails.shift(); const key = config.headers['Idempotency-Key'];
      await sleep(ms / 2);
      if (f === undefined || f === 'dropAnswer') given.set(key, given.get(key) ?? brief());
      await sleep(ms / 2);
      if (f !== undefined) throw { isAxiosError: true, message: 'no', ...(typeof f === 'number' ? { response: { status: f, data: {} } } : { code: 'ERR_NETWORK' }) };
      return { data: { id: key } } as never;
    };
    const p = await open();
    const tap = async (wait = 4_000) => { await act(async () => { await fireEvent.press(p.v.getByTestId('client-copy-assign')); }); await pass(wait); };
    const said = () => p.v.queryByTestId('client-copy-note')?.props.children as string | undefined;
    return { p, tap, said, given, asked: () => asked };
  };
  /** Tapped as the page asks: again a moment after "still saving", and after "not assigned". */
  const tapUntil = async (tap: (w?: number) => Promise<void>, said: () => string | undefined) => {
    const heard: string[] = [];
    for (let i = 0; i < 8 && heard[heard.length - 1] !== 'Assigned to Sam for today.'; i += 1) { await tap(3_000); heard.push(said() ?? ''); }
    return heard;
  };
  it('a note typed and the tap at once, the answer lost, tapped again until it is given: once, with the note', async () => {
    const { p, tap, said, given } = await setUp(['dropAnswer']);
    await p.write('slow', 0); const heard = await tapUntil(tap, said);
    console.info(`LO-ASSIGN ${JSON.stringify(heard)}`);
    expect([...given.values()]).toEqual([['bench|3x10|60|slow', 'plank|3x10|60|']]);
  });
  it.each([0, 30, 120, 350, 900, 1_600])('two taps %d ms apart, with a note not saved yet, and more until it is given: once, with the note', async (gap) => {
    const { p, tap, given, said } = await setUp([]);
    mockEnv.world.delay = { get: 300, patch: 500 };
    await p.write('slow', 0); await tap(gap); const heard = await tapUntil(tap, said);
    console.info(`LO-ASSIGN2 ${gap}: ${JSON.stringify(heard)}`);
    expect([...given.values()]).toEqual([['bench|3x10|60|slow', 'plank|3x10|60|']]);
  });
  it.each([0, 30, 120])('two taps %d ms apart on a workout that is saved: once', async (gap) => {
    const { tap, given, said } = await setUp([]);
    await tap(gap); await tap(8_000);
    expect([given.size, said()]).toEqual([1, 'Assigned to Sam for today.']);
  });
  it.each([
    ['its name', (p: Page) => p.name('Leg day B'), 2], ['its type', (p: Page) => act(async () => { await fireEvent.press(p.v.getByText('Cardio')); }), 2], ['its order', (p: Page) => p.press('Move exercise up', 1), 2],
    ['one more exercise', (p: Page) => p.add('squat'), 2], ['the rest', (p: Page) => p.press('Increase rest', 0), 2], ['reps to seconds', (p: Page) => act(async () => { await fireEvent.press(p.v.getByTestId('row-0-count-seconds')); }), 2],
    ['only the duration, which an assignment does not hold', (p: Page) => p.put('Estimated duration in minutes', '30'), 1], ['nothing, three lost answers', async () => undefined, 1],
  ] as [string, (p: Page) => Promise<unknown>, number][])('a lost answer, then %s is changed, and the tap: what the client gets last is what stands on the page', async (what, change, times) => {
    const { p, tap, said, given } = await setUp(what.startsWith('nothing') ? ['dropAnswer', 'dropAnswer', 'dropAnswer'] : ['dropAnswer']);
    await tap(); if (what.startsWith('nothing')) { await tap(); await tap(); }
    await change(p); await pass(5_000); await tap(5_000);
    expect([said(), given.size, [...given.values()].pop()]).toEqual(['Assigned to Sam for today.', times, brief()]);
  });
});

describe('"Saving" at the top of a workout opened again', () => {
  it.each(['Plan saved', 'Could not save workout'])('it ends with "%s", and the pill is a word a screen reader reads, never a button', async (end) => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    let p = await open(); mockEnv.world.delay = { get: 200, patch: 200, name: 1_000, list: 2_000 }; if (end !== 'Plan saved') mockEnv.world.failList = [500];
    await p.write('slow', 1); await pass(200); await p.save(); await pass(400); await p.back(); await pass(200);
    p = await open('w1', 0);
    const pill = p.v.getByTestId('mwb-autosave-pill').props;
    expect([pill.accessibilityLabel, pill.accessibilityRole, pill.accessibilityState, pill.accessibilityLiveRegion, pill.onClick]).toEqual(['Saving…', 'text', { busy: true }, 'polite', undefined]);
    await pass(1_500); expect(p.pill()).toBe('Saving…'); expect(p.field('Plan name').props.editable).toBe(false);
    await untilTold(); expect(mockEnv.told).toEqual([end]);
    await pass(100); expect(p.field('Plan name').props.editable).toBe(true);
    await pass(10_000);
    expect([p.pill(), p.notes(), mockEnv.world.notes('w1')]).toEqual(['', ['', 'slow'], [null, 'slow']]);
  });
  it('opened again while the save still waits for an autosave with no answer: it says so the whole time', async () => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    let p = await open(); hang((k) => k === 'autosave');
    await p.write('slow', 1); await pass(850); await p.save(); await pass(2_000); await p.back(); await pass(500);
    p = await open('w1', 0); const seen = new Set<string>();
    while (!mockEnv.told.length) { seen.add(p.pill()); await pass(200, 200); }
    expect([[...seen], mockEnv.told, brief()]).toEqual([['Saving…'], ['Plan saved'], ['bench|3x10|60|', 'plank|3x10|60|slow']]);
  }, 60_000);
});

it('the four writes, as the page sends them', async () => {
  const { world } = mockEnv; const sent: unknown[] = [];
  for (const m of ['patch', 'put', 'post'] as const) { const send = (world[m] as any).bind(world); (world as any)[m] = async (u: string, b: any, c: any) => { sent.push([m, u, b, Object.keys(c?.headers ?? {})]); return m === 'post' && u.includes('assignments') ? { data: { id: 'a' } } : send(u, b, c); }; }
  let p = await open('new'); await p.name('Leg day '); await p.add('bench'); await p.write('slow, and stop at 5', 0); await p.add('plank');
  await act(async () => { await fireEvent.press(p.v.getByTestId('row-1-count-seconds')); });
  await saveAndClose(p);
  world.plans.set('w1', world.plans.get('made-1')!); mockEnv.told = []; mockEnv.params = { clientId: 'c1', clientName: 'Sam' };
  p = await open('w1'); await p.press('Increase sets', 0); await pass(5_000); await p.write('new note', 1); await pass(850); await p.save(); await untilTold(); await pass(500);
  await act(async () => { await fireEvent.press(p.v.getByTestId('client-copy-assign')); }); await pass(3_000);
  sent.forEach((s) => console.info(`LO-SENT ${JSON.stringify(s)}`));
  expect(sent.length).toBeGreaterThanOrEqual(6);
});

describe('opened again while its save runs: what stands on the page from "Plan saved" on', () => {
  const PLAIN = { get: 300, name: 400, list: 1_500, patch: 300 };
  it.each([
    ['a read of 0.3 s', PLAIN, 0], ['a read of 1 s', { ...PLAIN, get: 1_000 }, 0], ['a read of 4 s', { ...PLAIN, get: 4_000 }, 0],
    ['the first read after it is lost', PLAIN, 1], ['two reads after it are lost', PLAIN, 2], ['no read after it has an answer for 30 s', PLAIN, -1],
  ] as [string, World['delay'], number][])('%s', async (what, delay, lost) => {
    const { world } = mockEnv; world.plan('w1', [{}, { ex: 'plank' }]);
    let p = await open(); world.delay = { ...delay };
    await p.add('squat'); await p.write('slow', 1); await p.save(); await pass(500); await p.back(); await pass(300);
    p = await open('w1', 0); const t0 = Date.now(); await untilTold(); const atTold = Date.now();
    expect(mockEnv.told).toEqual(['Plan saved']); expect(brief()).toEqual(['bench|3x10|60|', 'plank|3x10|60|slow', 'squat|3x10|60|']);
    if (lost > 0) world.failGet = Array.from({ length: lost }, () => 'drop' as Fail);
    if (lost < 0) { const real = world.get.bind(world); let n = 0; (world as any).get = async (u: string) => { n += 1; if (n > 1) return real(u); await sleep(30_000); throw { isAxiosError: true, code: 'ECONNABORTED', message: 'timeout' }; }; }
    const seen: string[] = []; let last = '';
    const say = () => { const now = `${p.count()} exercises, note "${p.notes()[1]}", pill "${p.pill()}", ${p.saveState().busy ? 'shut' : p.saveState().disabled ? 'open, the button off' : 'open'}`; if (now !== last) { seen.push(`${Date.now() - atTold} ms: ${now}`); last = now; } };
    say(); while (p.count() < 3 && Date.now() - atTold < 90_000) { await pass(50, 50); say(); }
    const gap = Date.now() - atTold; await pass(20_000); say();
    console.info(`LO-GAP ${what}: the saved plan is on the page ${gap} ms after "Plan saved" (opened ${atTold - t0} ms before it)\n${seen.join('\n')}`);
    await p.v.unmount(); expect(brief()).toEqual(['bench|3x10|60|', 'plank|3x10|60|slow', 'squat|3x10|60|']);
  }, 60_000);
  it('the coach does not see the exercise there and adds it again', async () => {
    const { world } = mockEnv; world.plan('w1', [{}, { ex: 'plank' }]);
    let p = await open(); world.delay = { ...PLAIN, get: 2_500 };
    await p.add('squat'); await p.save(); await pass(500); await p.back(); await pass(300); p = await open('w1', 0); await untilTold(); await pass(300);
    const before = p.count(); await p.add('squat'); const after = p.count(); await pass(MIN);
    console.info(`LO-GAP2 at the tap ${before} exercises, after it ${after}, a minute later page ${p.count()}, server ${brief().join(' ')}`);
    await p.v.unmount();
  }, 60_000);
  it('the control: opened again right after "Plan saved"', async () => {
    const { world } = mockEnv; world.plan('w1', [{}, { ex: 'plank' }]);
    let p = await open(); world.delay = { ...PLAIN, get: 4_000 };
    await p.add('squat'); await p.save(); await untilTold(); await p.back(); p = await open('w1', 0);
    console.info(`LO-GAP3 opened after "Plan saved": ${p.count()} exercises at once, pill "${p.pill()}"`); await p.v.unmount();
  }, 60_000);
});
