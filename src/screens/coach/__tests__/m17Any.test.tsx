jest.mock('../../../hooks/useWorkoutBuilder', () => jest.requireActual('../../../hooks/useWorkoutBuilder.m17'));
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
import CoachWorkoutBuilderScreen from '../CoachWorkoutBuilderScreen';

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
const loseLine = async (how: string) => { if (how === 'no line') await net(false); else mockEnv.world.up = false; };
const lineBack = async (how: string) => { if (how === 'no line') await net(true); else mockEnv.world.up = true; };
const untilTold = async (max = 60_000) => { for (let t = 0; t < max && !mockEnv.told.length; t += 50) await pass(50); };
const saveAndClose = async (p: Page) => { await p.save(); await untilTold(); await p.back(); };
const made = () => [...mockEnv.world.plans.keys()].filter((id) => id.startsWith('made'));
describe('a workout left while it is saved, and opened again before that save has its answer', () => {
  const slow: [string, World['delay']][] = [['the list', { get: 200, patch: 200, name: 200, list: 3_000 }], ['the name', { get: 200, patch: 200, name: 3_000, list: 200 }],
    ['the read before them', { get: 3_000, patch: 200, name: 200, list: 200 }]];
  const reopen = async (line: World['delay'], fails: Fail[] = []) => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    let p = await open();
    mockEnv.world.delay = line; mockEnv.world.failList = fails;
    await p.write('one', 0); await pass(300);
    await p.save(); await pass(500);
    await p.back();
    p = await open('w1', 0);
    return p;
  };
  it.each(slow)('%s is slow: it is shut until the answer, and what is typed then is not written over', async (_, line) => {
    const p = await reopen(line);
    expect([p.saveState(), isOff(p.v.getByTestId('row-1-note')), isOff(button('Increase sets')(p))]).toEqual([{ busy: true, disabled: true }, true, true]);
    await p.write('two', 1); await p.press('Increase sets', 1);
    await untilTold(); await pass(100);
    expect([p.notes(), p.sets(), isOff(p.v.getByTestId('row-1-note'))]).toEqual([['one', ''], ['3', '3'], false]);
    await p.write('two', 1); await pass(20_000);
    expect([mockEnv.told, brief()]).toEqual([['Plan saved'], ['bench|3x10|60|one', 'plank|3x10|60|two']]);
  });
  it('the save fails: the page opens all the same, with what was typed before', async () => {
    const p = await reopen(slow[0][1], [500]);
    await untilTold(); await pass(2_000);
    expect([mockEnv.told, p.notes(), isOff(p.v.getByTestId('row-1-note'))]).toEqual([['Could not save workout'], ['one', ''], false]);
    await p.write('two', 1); await pass(20_000);
    expect(mockEnv.world.notes('w1')).toEqual(['one', 'two']);
  });
  it('a new workout, opened from the list before its exercises are saved', async () => {
    mockEnv.world.delay = slow[0][1];
    let p = await open('new');
    await p.name('Leg day'); await p.add('bench'); await p.save(); await pass(500); await p.back();
    p = await open('made-1', 600);
    expect(isOff(p.field('Plan name'))).toBe(true);
    await untilTold(); await pass(2_000);
    expect([p.count(), isOff(p.field('Plan name')), mockEnv.world.brief('made-1')]).toEqual([1, false, ['bench|3x10|60|']]);
  });
  it('the coach signs out meanwhile: the next page of that workout is open', async () => {
    let p = await reopen(slow[0][1]);
    await p.back();
    await act(async () => { await AsyncStorage.clear(); authEvents.emit('logout'); mockEnv.client.clear(); });
    p = await open('w1', 600);
    expect(isOff(p.field('Plan name'))).toBe(false);
    await untilTold();
  });
});

describe('a workout opened again while its save runs', () => {
  /** Each request's way there and way back, in ms: on a bad line each has its own. */
  const legs = (of: Record<'get' | 'patch' | 'name' | 'list', [number, number]>) => Object.entries(of).reduce((out, [name, ways]) => {
    let asked = 0;
    return Object.defineProperty(out, name, { enumerable: true, get: () => 2 * ways[asked++ % 2] });
  }, {} as World['delay']);

  it('says "Saving" at the top from its first drawing to the answer, and the page that saves looks as it did', async () => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    let p = await open();
    mockEnv.world.delay = { get: 200, patch: 200, name: 200, list: 3_000 };
    await p.write('one', 0); await pass(300);
    await p.save(); await pass(1_500);
    expect(p.pill()).toBe('');
    await p.back();
    p = await open('w1', 0);
    const said = new Set<string>();
    while (!mockEnv.told.length) { said.add(p.pill()); await pass(50); }
    await pass(5_000);
    expect([mockEnv.told, [...said], p.pill()]).toEqual([['Plan saved'], ['Saving…'], '']);
    await p.save(); await pass(1_500);
    expect([p.saveState().busy, p.pill()]).toEqual([true, '']); // its own save: only the button turns
    mockEnv.told = []; await untilTold();
  });
  it.each([
    ['a read of 0.9 s, an autosave of 0.3 s', 300, 100, () => ({ get: 900, patch: 300, name: 900, list: 900 })],
    ['the answer of the read takes 3 s, that of the autosave 1.8 s', 1_000, 1_000, () => legs({ get: [200, 3_000], patch: [300, 1_800], name: [300, 300], list: [300, 300] })],
  ])('while the first read of the save runs, %s: an added exercise and a changed set stay, here and on the server', async (_, back, again, line) => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    let p = await open();
    await p.write('one', 0); await pass(5_000); // the visit has saved once, so its next save is not refused
    mockEnv.world.delay = line();
    await p.press('Increase sets', 1); await p.add('squat'); await pass(300);
    await p.save(); await pass(back); await p.back(); await pass(again);
    p = await open('w1', 0);
    await untilTold();
    const all = ['bench|3x10|60|one', 'plank|4x10|60|', 'squat|3x10|60|'];
    expect([mockEnv.told, brief()]).toEqual([['Plan saved'], all]);
    await pass(MIN);
    expect([brief(), p.sets()]).toEqual([all, ['3', '4', '3']]);
  });
  it('while the name is saved, after a note, a move and an exercise: the note stays as it was saved', async () => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }, { ex: 'row', note: 'old' }]);
    let p = await open();
    mockEnv.world.delay = { get: 250, patch: 250, name: 500 };
    await p.write('slow', 2); await pass(400);
    await p.press('Move exercise up', 1); await pass(450);
    await p.add('squat');
    await p.save(); await pass(350); await p.back(); await pass(350);
    p = await open('w1', 0);
    await untilTold();
    const all = ['plank|3x10|60|', 'bench|3x10|60|', 'row|3x10|60|slow', 'squat|3x10|60|'];
    expect([mockEnv.told, brief()]).toEqual([['Plan saved'], all]);
    await pass(MIN);
    expect([brief(), p.notes()]).toEqual([all, ['', '', 'slow', '']]);
  });
});

describe('a read that a newer one stops is answered with the older plan the phone had kept: the newest is asked for until it is there', () => {
  /** What the save of any workout does at its answer: the plans on the phone are read again. */
  const readAgain = () => act(async () => { void mockEnv.client.invalidateQueries({ queryKey: ['workout-plans'] }); });
  const tabletChanged = () => mockEnv.world.other('w1', (rows) => rows.map((r, i) => (i === 0 ? { ...r, sets: 5 } : r)));
  const both = ['bench|5x10|60|', 'plank|3x10|60|slow'];

  it.each([[100, 100], [300, 300]])('the read of "Save changes", stopped after %d ms and again %d ms later: what a tablet changed is in the list that is saved', async (first, second) => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    const p = await open(); mockEnv.world.delay = { get: 400, patch: 200 };
    tabletChanged(); await p.write('slow', 1);
    await p.save(); await pass(first); await readAgain(); await pass(second); await readAgain();
    await untilTold();
    expect([mockEnv.told, brief()]).toEqual([['Plan saved'], both]);
  });
  it('the read after a refused autosave, stopped twice: the next one goes out on the newest plan and is taken', async () => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    const p = await open(); mockEnv.world.delay = { get: 400, patch: 200 };
    tabletChanged(); await p.write('slow', 1);
    while (!mockEnv.world.codes.length) await pass(20);
    await pass(200); await readAgain(); await pass(200); await readAgain(); await pass(5_000);
    expect([mockEnv.world.codes, brief()]).toEqual([[409], both]);
  });
  it.each([60, 150])('a page opened again after a note, a move and an exercise, its read stopped after %d ms: the note stays as it was saved', async (stopped) => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }, { ex: 'row', note: 'old' }]);
    let p = await open(); mockEnv.world.delay = { get: 250, patch: 500 };
    await p.write('slow', 2); await pass(400);
    await p.press('Move exercise up', 1); await pass(450);
    await p.add('squat'); await pass(600); await p.back(); await pass(600);
    p = await open('w1', 0); await pass(stopped); await readAgain(); await pass(MIN);
    expect([brief(), p.notes()]).toEqual([['plank|3x10|60|', 'bench|3x10|60|', 'row|3x10|60|slow', 'squat|3x10|60|'], ['', '', 'slow', '']]);
  });
});

describe('Save changes and the autosave of the same workout are never on their way together', () => {
  /** The most writes of a plan that were on their way at one time. The real server refuses one of two that meet. */
  const together = () => {
    const { world } = mockEnv;
    let now = 0; let most = 0;
    for (const kind of ['patch', 'put'] as const) {
      const send = world[kind].bind(world);
      world[kind] = async (...sent: [string, any, any?]) => { now += 1; most = Math.max(most, now); try { return await send(...sent) as never; } finally { now -= 1; } };
    }
    return () => most;
  };
  const lines: World['delay'][] = [{ get: 120, patch: 120 }, { get: 220, patch: 220 }, { get: 200, name: 200, list: 250, patch: 2_500 }];
  it.each(lines.flatMap((_, l) => [300, 600, 790, 900, 1_300].flatMap((tap) => ['first', 'second'].map((save) => [l, tap, save] as const))))('line %d, the tap %d ms after the last letter, the %s save of the visit', async (l, tap, save) => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    const p = await open();
    if (save === 'second') { await p.press('Increase sets', 0); await pass(5_000); }
    mockEnv.world.delay = lines[l];
    const most = together();
    await p.write('slow', 1); await pass(tap, 10);
    await saveAndClose(p); await pass(MIN);
    expect([mockEnv.told, most(), mockEnv.world.notes('w1')]).toEqual([['Plan saved'], 1, [null, 'slow']]);
  });
  it('left while it saves and opened again: what the page kept is not sent before the save has its answer', async () => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    let p = await open();
    mockEnv.world.delay = { get: 200, patch: 300, name: 1_500, list: 1_500 };
    const most = together();
    await p.write('slow', 1); await pass(300);
    await p.save(); await pass(300); await p.back(); await pass(100);
    p = await open('w1', 0);
    await untilTold(); await pass(MIN);
    expect([mockEnv.told, most(), brief(), p.notes()]).toEqual([['Plan saved'], 1, ['bench|3x10|60|', 'plank|3x10|60|slow'], ['', 'slow']]);
  });
  it('left while it saves, all of it in that save: no autosave goes out after it, and nothing goes on waiting for the line', async () => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    const p = await open();
    mockEnv.world.delay = { get: 300, patch: 300, name: 900, list: 900 };
    await p.write('slow', 1); await pass(300);
    await p.save(); await pass(300); await p.back();
    await untilTold(); await pass(MIN);
    expect([mockEnv.told, mockEnv.world.asked, mockEnv.net.size, brief()]).toEqual([['Plan saved'], 0, 0, ['bench|3x10|60|', 'plank|3x10|60|slow']]);
  });
  it('a name in two goes: the older one never lands after the newer', async () => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    const p = await open();
    await p.write('one', 0); await pass(5_000);
    mockEnv.world.delay = { get: 200, name: 200, list: 900, patch: 1_400 };
    await p.name('Leg day'); await pass(900);
    await p.name('Leg day, heavy'); await pass(100);
    await p.save(); await untilTold();
    const name = () => mockEnv.world.plans.get('w1')?.name;
    expect([mockEnv.told, name()]).toEqual([['Plan saved'], 'Leg day, heavy']);
    await p.back(); await pass(MIN);
    expect(name()).toBe('Leg day, heavy');
  });
  it('what a tablet changed while the autosave was on its way is in the list that is saved', async () => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    const p = await open();
    mockEnv.world.delay = { get: 300, patch: 600 };
    await p.write('slow', 1); await pass(850);
    mockEnv.world.other('w1', (rows) => rows.map((r, i) => (i === 0 ? { ...r, sets: 5 } : r)));
    await saveAndClose(p); await pass(MIN);
    expect([mockEnv.told, brief()]).toEqual([['Plan saved'], ['bench|5x10|60|', 'plank|3x10|60|slow']]);
  });
  it('an autosave that gets no answer holds the save for 30 seconds, as long as a request may take, and no longer', async () => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    const p = await open();
    mockEnv.world.delay = { get: 200, name: 200, list: 200, patch: 10 * MIN };
    await p.write('slow', 1); await pass(850);
    await p.save(); await pass(29_000);
    expect([mockEnv.told, mockEnv.world.puts]).toEqual([[], 0]);
    await pass(4_000);
    expect([mockEnv.told, brief()]).toEqual([['Plan saved'], ['bench|3x10|60|', 'plank|3x10|60|slow']]);
  });
  it.each(['failName', 'failList'] as const)('the save fails (%s): the autosave that waited for it goes out by itself', async (which) => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    const p = await open();
    mockEnv.world.delay = { get: 300, patch: 300, name: 900, list: 900 }; mockEnv.world[which] = [500];
    await p.write('slow', 1); await pass(300);
    await p.save(); await untilTold();
    expect([mockEnv.told, mockEnv.world.notes('w1')]).toEqual([['Could not save workout'], [null, null]]);
    await pass(5_000);
    expect(mockEnv.world.notes('w1')).toEqual([null, 'slow']);
  });
});

describe('Assign to (first name) for today, tapped again after no answer came', () => {
  /** The server's rule (withIdempotency, workout-builder.service.ts): the same key is given what it made, with the rows of that moment. */
  const assigning = async (fails: Fail[]) => {
    mockEnv.params = { clientId: 'c1', clientName: 'Sam Lee' };
    mockEnv.world.plan('w1', [{}]);
    const given = new Map<string, { day: string; rows: string[] }>();
    mockEnv.world.post = async (_: string, body: any, config?: any) => {
      const f = fails.shift(); const key = config.headers['Idempotency-Key'];
      if (f === undefined || f === 'dropAnswer') given.set(key, given.get(key) ?? { day: body.scheduled_for, rows: brief() });
      if (f !== undefined) throw { isAxiosError: true, message: 'no', ...(typeof f === 'number' ? { response: { status: f, data: {} } } : { code: 'ERR_NETWORK' }) };
      return { data: { id: key } } as never;
    };
    const p = await open();
    const tap = async () => { await act(async () => { await fireEvent.press(p.v.getByTestId('client-copy-assign')); }); await pass(3_000); return p.v.getByTestId('client-copy-note').props.children as string; };
    expect(await tap()).toMatch(/^The workout was not assigned to Sam/);
    return { p, tap, given };
  };
  const DONE = 'Assigned to Sam for today.';
  it.each(['drop', 'dropAnswer', 500] as Fail[])('%s: the client has the workout once', async (f) => {
    const { tap, given } = await assigning([f]);
    expect([await tap(), given.size]).toEqual([DONE, 1]);
  });
  it('changed and changed back in between, twice without an answer: still once', async () => {
    const { p, tap, given } = await assigning(['dropAnswer', 'dropAnswer']);
    await p.press('Increase sets'); await pass(3_000); await p.press('Decrease sets'); await pass(3_000);
    expect([await tap(), await tap(), given.size]).toEqual([expect.stringMatching(/not assigned/), DONE, 1]);
  });
  it.each([['the sets', 'bench|4x10|60|'], ['the note', 'bench|3x10|60|slow']])('%s changed in between: the client gets the workout as it is now', async (what, row) => {
    const { p, tap, given } = await assigning(['dropAnswer']);
    if (what === 'the note') await p.write('slow'); else await p.press('Increase sets');
    await pass(3_000);
    expect([await tap(), [...given.values()].pop()?.rows]).toEqual([DONE, [row]]);
  });
  it('given, and the same asked for once more: that is another one, under a key of its own', async () => {
    const keys: string[] = [];
    mockEnv.world.post = async (_: string, __: unknown, config?: any) => { keys.push(config.headers['Idempotency-Key']); return { data: { id: 'a' } } as never; };
    const { result } = await renderHook(() => useAssignWorkoutPlan(), { wrapper: ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={mockEnv.client}>{children}</QueryClientProvider> });
    for (const _ of [1, 2]) await act(async () => { await result.current.mutateAsync({ planId: 'w1', content: 'as it is', input: { client_id: 'c1', scheduled_for: '2026-12-23' } }); });
    expect([keys.length, new Set(keys).size]).toEqual([2, 2]);
  });
  it('a day later: the client gets it for the new day', async () => {
    const { tap, given } = await assigning(['dropAnswer']);
    jest.setSystemTime(Date.now() + 24 * 60 * MIN);
    expect([await tap(), new Set([...given.values()].map((a) => a.day)).size]).toEqual([DONE, 2]);
  });
});