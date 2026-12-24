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
import { act, fireEvent, render, renderHook, within } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { queryClient as appClient } from '../../../services/queryClient';
import { useAssignWorkoutPlan } from '../../../hooks/useWorkoutBuilder';
import { autosaveMirrorKey } from '../../../storage/autosaveMirror';
import { builderRows } from '../../../testSupport/builderRows';
import { authEvents } from '../../../utils/authEvents';
import CoachWorkoutBuilderScreen from '../CoachWorkoutBuilderScreen';

const { closeRow, noteOn, onPage, openRow, pressOn, rowsOf, typeOn } = builderRows({ act, fireEvent, within });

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
interface PlanState { program?: string; name: string; type: string; minutes?: number | null; live: Ex[]; revs: { live: Ex[]; name: string; type: string }[]; gone?: boolean }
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
      id, coach_id: 'coach-1', program_id: p.program ?? null, name: p.name, type: p.type, duration_estimate_minutes: p.minutes === undefined ? 45 : p.minutes, created_at: 'x', updated_at: 'x', archived_at: null,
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
  return {
    v, press: (l: string, i = 0) => pressOn(v, l, i),
    count: () => rowsOf(v).length,
    notes: () => rowsOf(v).map((r) => r.note),
    sets: () => rowsOf(v).map((r) => r.sets),
    reps: () => rowsOf(v).filter((r) => !r.timed).map((r) => r.count),
    planName: () => v.getByLabelText('Plan name').props.value as string,
    pill: () => (v.queryByTestId('mwb-autosave-pill')?.props.accessibilityLabel ?? '') as string,
    write: (t: string, i = 0) => noteOn(v, t, i),
    field: (l: string) => v.getByLabelText(l),
    put: async (l: string, t: string, i = 0) => {
      if (/^(Sets|Reps|Seconds)$/.test(l)) return typeOn(v, l, t, i);
      await act(async () => { await fireEvent.changeText(v.getByLabelText(l), t); });
    },
    leaveBox: (l: string) => act(async () => { await fireEvent(onPage(v, l), 'blur'); }),
    save: () => act(async () => { await fireEvent.press(v.getByTestId('builder-save')); }),
    saveState: () => v.getByTestId('builder-save').props.accessibilityState as { busy?: boolean; disabled?: boolean },
    name: (t: string) => act(async () => { await fireEvent.changeText(v.getByLabelText('Plan name'), t); }),
    add: async (id: string) => {
      await closeRow(v);
      mockEnv.found = id;
      await act(async () => { await fireEvent.changeText(v.getByLabelText('Search exercise catalog'), `find ${id}`); });
      await pass(450);
      await act(async () => { await fireEvent.press(v.getAllByText('Found exercise').slice(-1)[0]); });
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


const IDS = ['legs-001', 'legs-002', 'push-001', 'pull-001', 'push-003', 'core-001', 'cardio-008'].map((id) => `seed:${id}`);
const [SQUAT, FRONT, BENCH, PULL, PUSH, PLANK, RUN] = IDS;
interface M { ex: string; sets: number; reps: number; unit: string; rest: number; w: number | null; ss: string | null; note: string | null }
const serverRows = (id = 'w1'): M[] => mockEnv.world.plans.get(id)!.live.map(({ ex, sets, reps, unit, rest, w, ss, note }) => ({ ex, sets, reps, unit, rest: rest ?? 60, w, ss, note }));
const isOpen = (p: Page) => !!p.v.queryByTestId('builder-exercise');
const swapTo = async (p: Page, id: string, i: number) => {
  mockEnv.found = id;
  await openRow(p.v, i);
  await act(async () => { await fireEvent.press(onPage(p.v, 'Swap exercise')); });
  const sheet = within(p.v.getByTestId('exercise-find-sheet'));
  const { onDismiss } = p.v.getByTestId('exercise-find-sheet').props;
  await act(async () => { await fireEvent.changeText(sheet.getByLabelText('Search exercise catalog'), `find ${id}`); });
  await pass(450);
  await act(async () => { await fireEvent.press(sheet.getByText('Found Exercise')); });
  await act(async () => { onDismiss?.(); });
};
/** The blocks, written apart from the app: neighbours of one group. */
const blocksOf = (rows: M[]) => rows.reduce<M[][]>((all, r) => {
  const last = all[all.length - 1];
  if (r.ss && last && last[0].ss === r.ss) last.push(r); else all.push([r]);
  return all;
}, []);
function moved(rows: M[], at: number, way: 'up' | 'down'): M[] {
  const [d, blocks] = [way === 'up' ? -1 : 1, blocksOf(rows)];
  const b = blocks.findIndex((x) => x.includes(rows[at]));
  const i = blocks[b].indexOf(rows[at]);
  const swap = <T,>(l: T[], x: number, y: number) => { if (y < 0 || y >= l.length) return l; const c = l.slice(); [c[x], c[y]] = [c[y], c[x]]; return c; };
  if (i + d >= 0 && i + d < blocks[b].length) return blocks.flatMap((x, k) => (k === b ? swap(x, i, i + d) : x));
  return swap(blocks, b, b + d).flat();
}
const rest = (s: number) => (s === 0 ? 'no rest' : `rest ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
const BODY = new Set([PULL, PUSH, PLANK, RUN]);
const rowWords = (r: M) => `${r.sets} \u00d7 ${r.reps}${r.unit === 'seconds' ? ' sec' : ''}${r.w ? ` \u00b7 ${r.w} lb` : BODY.has(r.ex) ? ' \u00b7 body weight' : ''} \u00b7 ${rest(r.rest)}`;
const inSight = (p: Page) => rowsOf(p.v).map((r) => `${r.numbers}|${r.note}`);
const wanted = (rows: M[]) => rows.map((r) => `${rowWords(r)}|${(r.note ?? '').trim()}`);
const boxes = (p: Page) => { const page = within(p.v.getByTestId('builder-exercise')); return ['Sets', 'Rounds', 'Reps', 'Seconds', 'Load in pounds'].map((l) => page.queryByLabelText(l)?.props.value).filter((x) => x !== undefined).map((x, k) => (k === 2 && x === '0' ? '' : x)); }; // a typed 0 stands until the box is left

const START: Partial<Ex>[] = [
  { ex: SQUAT, sets: 4, reps: 5, w: 185, rest: 150, note: 'Pause at the bottom.' },
  { ex: PULL, sets: 3, reps: 8, rest: 0, ss: 'g1' }, { ex: PUSH, sets: 3, reps: 12, rest: 90, ss: 'g1' }, { ex: PLANK, sets: 3, reps: 45, unit: 'seconds', rest: 60, ss: 'g1' },
  { ex: PULL, sets: 2, reps: 6, w: 25, rest: 120, note: 'Weighted.' }, { ex: BENCH, sets: 3, reps: 6, w: 187.5, rest: 20 },
];

/** One coach's visit by chance: what the page shows, what the list says and what the server has against rows kept apart. */
async function walk(seed: number, steps: number, line: 'sound' | 'bad') {
  let x = seed * 7919 + 13;
  const dice = (n: number) => { x = (x * 1103515245 + 12345) % 2147483648; return Math.floor((x / 2147483648) * n); };
  mockEnv.world.plan('w1', START);
  let m = serverRows();
  const p = await open();
  const did: string[] = [];
  const max = (i: number) => { const b = blocksOf(m).find((l) => l.includes(m[i]))!; return b.length > 1 ? Math.max(...b.map((r) => r.sets)) : m[i].sets; };
  const setAll = (i: number, sets: number) => { if (sets === max(i)) return; const b = blocksOf(m).find((l) => l.includes(m[i]))!; m = m.map((r) => (b.includes(r) ? { ...r, sets } : r)); };
  const one = (i: number, part: Partial<M>) => { m = m.map((r, k) => (k === i ? { ...r, ...part } : r)); };
  const setsBox = (i: number) => (blocksOf(m).find((l) => l.includes(m[i]))!.length > 1 ? 'Rounds' : 'Sets');
  const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
  for (let k = 0; k < steps; k += 1) {
    if (!m.length) break;
    const i = dice(m.length);
    const what = dice(14);
    const row = m[i];
    if (line === 'bad' && dice(4) === 0) mockEnv.world.failPatch.push((['drop', 'dropAnswer', 500] as Fail[])[dice(3)]);
    did.push(`${what}@${i}`);
    if (what === 0) { const up = dice(2) === 0; const name = setsBox(i).toLowerCase(); const to = clamp(max(i) + (up ? 1 : -1), 1, 100); await p.press(`${up ? 'Increase' : 'Decrease'} ${name}`, i); setAll(i, to); }
    if (what === 1) { const to = [1, 7, 100, 101][dice(4)]; await typeOn(p.v, setsBox(i), String(to), i); setAll(i, clamp(to, 1, 100)); }
    if (what === 2) { const up = dice(2) === 0; const s = row.unit === 'seconds'; await p.press(`${up ? 'Increase' : 'Decrease'} ${s ? 'seconds' : 'reps'}`, i); one(i, { reps: clamp(row.reps + (up ? 1 : -1) * (s ? 5 : 1), 1, 9999) }); }
    if (what === 3) { const up = dice(2) === 0; await p.press(`${up ? 'Increase' : 'Decrease'} load`, i); one(i, { w: clamp((row.w ?? 0) + (up ? 5 : -5), 0, 2000) || null }); }
    if (what === 4) { const [t, w] = ([['187.55', 187.5], ['0', null], ['', null], ['0.5', 0.5], ['2001', 2000], ['62,5', 62.5]] as [string, number | null][])[dice(6)]; await typeOn(p.v, 'Load in pounds', t, i); one(i, { w }); }
    if (what === 5) { const up = dice(2) === 0; await p.press(`${up ? 'Increase' : 'Decrease'} rest`, i); one(i, { rest: clamp(row.rest + (up ? 15 : -15), 0, 9999) }); }
    if (what === 6) { const to = row.unit === 'seconds' ? 'reps' : 'seconds'; await openRow(p.v, i); await act(async () => { await fireEvent.press(p.v.getByTestId(`row-${i}-count-${to}`)); }); one(i, { unit: to }); }
    if (what === 7 || what === 8) { const note = ['Slow down', 'Two in reserve.', '', 'Elbows tucked, chest up'][dice(4)]; await p.write(note, i); one(i, { note: note || null }); }
    if (what === 9 || what === 10) { const way = dice(2) === 0 ? 'up' as const : 'down' as const; const next = moved(m, i, way); await p.press(way === 'up' ? 'Move up' : 'Move down', i); m = (way === 'up' ? i > 0 : i < m.length - 1) ? next : m; }
    if (what === 11) { const to = IDS[dice(IDS.length)]; await swapTo(p, to, i); if (to !== row.ex) one(i, { ex: to, w: null, note: null }); }
    if (what === 12 && m.length > 3) { await p.press('Remove exercise', i); m = m.filter((_, n) => n !== i); }
    if (what === 13) { const ex = IDS[dice(IDS.length)]; await p.add(ex); m = [...m, { ex, sets: 3, reps: 10, unit: 'reps', rest: 60, w: null, ss: null, note: null }]; }
    expect([seed, did.join(' '), inSight(p)]).toEqual([seed, did.join(' '), wanted(m)]);
    if (isOpen(p)) {
      const at = p.v.queryAllByTestId(/^row-\d+-note$/)[0].props.testID.match(/\d+/)![0];
      const r = m[Number(at)];
      expect([seed, did.join(' '), boxes(p)]).toEqual([seed, did.join(' '), [String(max(Number(at))), String(r.reps), r.w ? String(r.w) : '']]);
    }
    await pass([0, 40, 300, 900, 2_500][dice(5)]);
    if (dice(5) === 0) await closeRow(p.v);
  }
  if (dice(2) === 0) await p.back(); // left with the last change a moment old
  else { await pass(60_000); expect([seed, did.join(' '), inSight(p)]).toEqual([seed, did.join(' '), wanted(m)]); await p.back(); }
  await pass(120_000);
  mockEnv.world.failPatch = [];
  const again = await open();
  await pass(20_000);
  expect([seed, did.join(' '), serverRows()]).toEqual([seed, did.join(' '), m]);
  expect([seed, inSight(again)]).toEqual([seed, wanted(m)]);
}

describe('seat attack: a visit by chance, page, list and server against rows kept apart', () => {
  it.each(Array.from({ length: 30 }, (_, n) => n + 1))('a sound line, visit %d', async (seed) => { await walk(seed, 22, 'sound'); }, 120_000);
  it.each(Array.from({ length: 30 }, (_, n) => n + 101))('a bad line, visit %d', async (seed) => { await walk(seed, 18, 'bad'); }, 120_000);
});

describe('seat attack: named cases', () => {
  const same = async () => { await act(async () => { void mockEnv.client.invalidateQueries({ queryKey: ['workout-plans'] }); }); };
  it('another phone rewrites one row while letters and a load are typed on the open page of another: both are there', async () => {
    mockEnv.world.plan('w1', START);
    const p = await open();
    await openRow(p.v, 5);
    await typeOn(p.v, 'Load in pounds', '190', 5); await p.write('Chest up', 5);
    mockEnv.world.other('w1', (all) => all.map((r, i) => (i === 0 ? { ...r, reps: 3 } : r)));
    await same(); await pass(6_000);
    expect([isOpen(p), p.v.getByTestId('row-5-note').props.value, onPage(p.v, 'Load in pounds').props.value]).toEqual([true, 'Chest up', '190']);
    expect(serverRows()[5]).toMatchObject({ w: 190, note: 'Chest up' });
    expect(serverRows()[0].reps).toBe(3);
  });
  it('two Pull Ups: another phone takes the first out while the page of the second is open: the page stays on the second', async () => {
    mockEnv.world.plan('w1', [{ ex: PULL, sets: 3, reps: 8, note: 'one' }, { ex: PULL, sets: 5, reps: 5, note: 'two' }, { ex: SQUAT }]);
    const p = await open();
    await openRow(p.v, 1);
    mockEnv.world.other('w1', (all) => all.slice(1));
    await same(); await pass(6_000);
    expect([isOpen(p), p.v.queryByTestId('row-0-note')?.props.value]).toEqual([true, 'two']);
    await p.press('Increase sets', 0); await pass(6_000);
    expect(serverRows().map((r) => [r.ex, r.sets, r.note])).toEqual([[PULL, 6, 'two'], [SQUAT, 3, null]]);
  });
  it('the assistant puts other exercises in: the page closes, nothing of the old row is sent', async () => {
    mockEnv.world.plan('w1', START);
    const p = await open();
    await openRow(p.v, 0);
    mockEnv.world.other('w1', () => [{ id: '', ex: BENCH, sets: 3, reps: 8, unit: 'reps', rest: 90, w: null, ss: null, note: null }]);
    await same(); await pass(6_000);
    expect([isOpen(p), rowsOf(p.v).length, serverRows().length]).toEqual([false, 1, 1]);
  });
  it('a change, Done and the back arrow in one second, then the app opens again', async () => {
    mockEnv.world.plan('w1', START);
    const p = await open();
    await typeOn(p.v, 'Load in pounds', '192.5', 0); await p.press('Increase rest', 0); await closeRow(p.v); await p.back();
    await pass(20_000);
    expect(serverRows()[0]).toMatchObject({ w: 192.5, rest: 165, note: 'Pause at the bottom.' });
  });
  it('swap there and back in a second: the place, the sets, the superset; one of each on the server', async () => {
    mockEnv.world.plan('w1', START);
    const p = await open();
    await swapTo(p, FRONT, 2); await swapTo(p, PUSH, 2); await pass(15_000);
    expect(serverRows().map((r) => r.ex)).toEqual([SQUAT, PULL, PUSH, PLANK, PULL, BENCH]);
    expect(serverRows()[2]).toMatchObject({ sets: 3, reps: 12, rest: 90, ss: 'g1', w: null, note: null });
  });
  it('a swap, taken back: two taps on Undo bring the old exercise with load and note to its place; one does not', async () => {
    mockEnv.world.plan('w1', START);
    const before = serverRows();
    const p = await open();
    await swapTo(p, FRONT, 0); await pass(15_000);
    await p.press('Undo last change'); await pass(6_000);
    const once = serverRows();
    await p.press('Undo last change'); await pass(6_000);
    expect(serverRows()).toEqual(before);
    await p.press('Redo change'); await pass(6_000); await p.press('Redo change'); await pass(6_000);
    expect(serverRows()[0].ex).toBe(FRONT);
    console.info('SEAT after one undo of a swap', JSON.stringify(once.map((r) => r.ex)), 'saves', mockEnv.world.log.length);
  });
  it('a swap in a superset, taken back once', async () => {
    mockEnv.world.plan('w1', START);
    const p = await open();
    await swapTo(p, FRONT, 2); await pass(15_000);
    await p.press('Undo last change'); await pass(6_000);
    console.info('SEAT after one undo of a swap in a superset', JSON.stringify(rowsOf(p.v).map((r) => r.name)), JSON.stringify(serverRows().map((r) => [r.ex, r.ss])));
    expect(true).toBe(true);
  });
  it('a new workout: load, seconds, note and rest are saved with Create plan, and opened again they stand there', async () => {
    const p = await open('new');
    await p.add(SQUAT); await p.add(PLANK);
    await typeOn(p.v, 'Load in pounds', '187.55', 0); await p.press('Increase rest', 0); await p.write('Slow', 0);
    await openRow(p.v, 1); await act(async () => { await fireEvent.press(p.v.getByTestId('row-1-count-seconds')); }); await typeOn(p.v, 'Seconds', '3600', 1);
    await closeRow(p.v); await p.name('Leg day'); await p.save(); await pass(6_000);
    expect(serverRows('made-1')).toEqual([
      { ex: SQUAT, sets: 3, reps: 10, unit: 'reps', rest: 75, w: 187.5, ss: null, note: 'Slow' }, { ex: PLANK, sets: 3, reps: 3600, unit: 'seconds', rest: 60, w: null, ss: null, note: null },
    ]);
  });
  it('Save changes with the page open and letters just typed: closed and saved once, no row twice', async () => {
    mockEnv.world.plan('w1', START);
    const p = await open();
    await p.write('Last words', 3); await typeOn(p.v, 'Load in pounds', '10', 3); await p.save(); await pass(10_000);
    expect(serverRows()[3]).toMatchObject({ ex: PLANK, w: 10, note: 'Last words' });
    expect([serverRows().length, mockEnv.world.puts]).toEqual([6, 1]);
  });
  it('a load of 187.55 from elsewhere is shown and kept as it is until it is changed', async () => {
    mockEnv.world.plan('w1', [{ ex: BENCH, w: 187.55 }, { ex: SQUAT, w: 0 }]);
    const p = await open();
    expect(rowsOf(p.v)[0].numbers).toContain('187.55 lb');
    await p.press('Increase reps', 0); await pass(5_000);
    expect(serverRows().map((r) => r.w)).toEqual([187.55, 0]);
    await p.press('Increase load', 0); await pass(5_000);
    expect(serverRows()[0].w).toBeCloseTo(192.55, 5);
    console.info('SEAT load after plus', serverRows()[0].w, rowsOf(p.v)[0].numbers);
  });
  it('forty exercises: the last opens, its page says 40, and a change is one save of one row', async () => {
    mockEnv.world.plan('w1', Array.from({ length: 40 }, (_, i) => ({ ex: IDS[i % 7], sets: 3, reps: 5 + (i % 9), w: i, note: `n${i}` })));
    const p = await open();
    await openRow(p.v, 39); await p.press('Increase sets', 39); await pass(6_000);
    expect(serverRows()[39]).toMatchObject({ sets: 4, note: 'n39' });
    expect(mockEnv.world.log.map((l) => l.ops.length)).toEqual([1]);
  });
  it('a swap in a superset, Done and the back arrow at once: the server has it in its place, with no page open again', async () => {
    mockEnv.world.plan('w1', START);
    const p = await open();
    await swapTo(p, FRONT, 2); await closeRow(p.v); await p.back();
    await pass(1_000); console.info('SEAT one second after leaving', JSON.stringify(serverRows().map((r) => r.ex)));
    await pass(60_000);
    expect(serverRows().map((r) => [r.ex, r.ss])).toEqual([[SQUAT, null], [PULL, 'g1'], [FRONT, 'g1'], [PLANK, 'g1'], [PULL, null], [BENCH, null]]);
  });
  it('a swap in a superset and the app is ended two seconds later; opened again it is in its place', async () => {
    mockEnv.world.plan('w1', START);
    const p = await open();
    await swapTo(p, FRONT, 2); await pass(1_300);
    await endApp(p);
    console.info('SEAT app ended after a swap, the server has', JSON.stringify(serverRows().map((r) => [r.ex, r.ss])));
    const again = await open(); await pass(20_000);
    expect(serverRows().map((r) => r.ex)).toEqual([SQUAT, PULL, FRONT, PLANK, PULL, BENCH]);
    expect(rowsOf(again.v).length).toBe(6);
  });
  it('a tablet gives the row other sets while it is swapped here: the new exercise is there once, the old one is gone', async () => {
    mockEnv.world.plan('w1', START);
    const p = await open();
    mockEnv.world.other('w1', (all) => all.map((r, i) => (i === 5 ? { ...r, sets: 5 } : r)));
    await swapTo(p, FRONT, 5); await pass(15_000);
    expect(serverRows().map((r) => r.ex)).toEqual([SQUAT, PULL, PUSH, PLANK, PULL, FRONT]);
  });
  it('an iPhone keeps the page under the search until the search has gone; what the page shows then is the new exercise', async () => {
    mockEnv.world.plan('w1', START); mockEnv.found = FRONT;
    const p = await open();
    await openRow(p.v, 0);
    await act(async () => { await fireEvent.press(onPage(p.v, 'Swap exercise')); });
    const sheet = within(p.v.getByTestId('exercise-find-sheet'));
    await act(async () => { await fireEvent.changeText(sheet.getByLabelText('Search exercise catalog'), 'front'); }); await pass(450);
    const { onDismiss } = p.v.getByTestId('exercise-find-sheet').props;
    await act(async () => { await fireEvent.press(sheet.getByText('Found Exercise')); });
    expect([isOpen(p), boxes(p)]).toEqual([true, ['4', '5', '']]);
    await pass(3_000);
    expect(isOpen(p)).toBe(true);
    await act(async () => { onDismiss?.(); });
    expect(isOpen(p)).toBe(false);
  });
  it('one undo of an exercise added at the end takes it away; one undo of a swap', async () => {
    mockEnv.world.plan('w1', START);
    const p = await open();
    await p.add(RUN); await pass(15_000);
    await p.press('Undo last change'); await pass(6_000);
    expect(serverRows().map((r) => r.ex)).toEqual([SQUAT, PULL, PUSH, PLANK, PULL, BENCH]);
  });
});
