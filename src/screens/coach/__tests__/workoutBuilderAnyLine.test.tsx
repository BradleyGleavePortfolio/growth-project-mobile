/**
 * ROW-NOTE-M, fix round 2: what the coach last saw and did is what the client gets, on any line. The cases of the two
 * round 2 audits are here, each once, and the cases of the round's own parts; those of round 3 too. BUILDER-SAVE-M adds those of
 * the save of a whole page while it runs, and of the plan the page opens on after it. BUILDER-TOP-2-M: that save is the first one
 * of a new workout, and with autosave switched off any. A workout that saves by itself has no such button: what "Save changes"
 * promised there is proved by leaving at the same moment.
 *
 * The real builder page, its real autosave and query cache, and one stand-in server that holds several workouts: the lock is
 * checked first, every save gives every row a new id, an id that is gone is a 400, reps under 1 are a 400, a plan write without
 * its key or a list that is not { rows } is a 400, and every answer, a refusal too, takes the whole way back.
 */
import React, { Profiler } from 'react';
import { AccessibilityInfo, Alert, AppState, Keyboard, TextInput } from 'react-native';
import { act, fireEvent, render, renderHook, within } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { queryClient as appClient } from '../../../services/queryClient';
import { useAssignWorkoutPlan } from '../../../hooks/useWorkoutBuilder';
import { autosaveMirrorKey } from '../../../storage/autosaveMirror';
import { builderRows } from '../../../testSupport/builderRows';
import { MODAL_THAT_SAYS } from '../../../testSupport/phoneWindows';
import { authEvents } from '../../../utils/authEvents';
import { exerciseById } from '../../../utils/workout/exerciseSearch';
import CoachWorkoutBuilderScreen from '../CoachWorkoutBuilderScreen';

const { closeRow, minutesBox, noteOn, onPage, openDots, openPicker, openRow, pickType, pressOn, restBox, rowsOf, shutDots, tapDots, tick, typeMinutes, typeOn } = builderRows({ act, fireEvent, within });

jest.mock('../../../services/api', () => {
  const w = () => mockEnv.world;
  return { __esModule: true, default: { get: (u: string) => w().get(u), patch: (u: string, b: unknown, c: unknown) => w().patch(u, b, c), put: (u: string, b: unknown, c: unknown) => w().put(u, b, c), post: (u: string, b: unknown, c: unknown) => w().post(u, b, c) } };
});
jest.mock('react-native/Libraries/Modal/Modal', () => jest.requireActual('../../../testSupport/phoneWindows').MODAL_THAT_SAYS); // BUILDER-TOP-M: a line behind the three dots runs once that sheet has gone
jest.mock('../../../api/exerciseLibraryApi', () => ({
  exerciseLibraryApi: {
    getById: async (id: string) => ({ data: { id, name: `Name ${id}` } }),
    search: async () => ({ data: { items: [{ id: mockEnv.found, name: 'Found exercise', bodyPart: 'legs' }], nextCursor: null, total: 1 } }), // the sheet that swaps
  },
}));
jest.mock('../../../api/aiBuilderApi', () => ({ ...jest.requireActual('../../../api/aiBuilderApi'), aiBuilderApi: { getStatus: async () => mockEnv.ai } }));
jest.mock('../../../config/featureFlags', () => ({ featureFlags: { get mwbAutosave() { return mockEnv.autosave; } }, isFeatureEnabled: () => false }));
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
  ...jest.requireActual('@react-navigation/routers'), // StackActions and CommonActions
  __esModule: true,
  usePreventRemove: jest.fn(),
  useRoute: () => { const e = mockEnv; e.draws += 1; return { name: 'B', params: { planId: e.planId, ...e.params } }; },
  useNavigation: () => ({
    goBack: () => { mockEnv.goBack += 1; }, replace: (_: string, to: object) => { mockEnv.replaced.push(to); }, navigate: jest.fn(), getState: () => ({ key: 'stack' }),
    dispatch: (to: { type: string; payload: { params: object } }) => { if (to.type === 'REPLACE') mockEnv.replaced.push(to.payload.params); else mockEnv.goBack += 1; },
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
  brief(id: string) { return this.plans.get(id)!.live.map((r) => `${mockEnv.asked.get(r.ex) ?? r.ex}|${r.sets}x${r.reps}|${r.rest}|${r.note ?? ''}`); }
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
  autosave: true,
  found: 'squat',
  /** The short name a test adds an exercise by, for each id of the list that was added. */
  asked: new Map<string, string>(),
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
  mockEnv.leave.clear(); mockEnv.front.clear(); mockEnv.replaced = []; mockEnv.params = {}; mockEnv.net.clear(); mockEnv.app.clear(); mockEnv.connected = true; mockEnv.planId = 'w1'; mockEnv.goBack = 0; mockEnv.told = []; mockEnv.ai = null; mockEnv.found = 'squat'; mockEnv.asked.clear(); mockEnv.drawn = undefined; mockEnv.autosave = true;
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
/** The phone says so; what the server can be reached with stays as it is. */
const saysLine = (on: boolean) => act(async () => { mockEnv.connected = on; mockEnv.net.forEach((f) => f({ isConnected: on })); });

const NOT_YET = 'This workout is not saved yet. Check your connection and try again.';
/** What saves the whole page: the button at the end of the list, and once the first save of a new workout has failed "Try again". */
const saver = (v: Awaited<ReturnType<typeof render>>) => v.queryByLabelText('Try again') ?? v.getByTestId('builder-save');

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
      if (/^(Sets|Reps|Time)$/.test(l)) return typeOn(v, l, t, i);
      await act(async () => { await fireEvent.changeText(v.getByLabelText(l), t); });
    },
    minutes: async (t?: string) => {
      if (t !== undefined) return typeMinutes(v, t);
      const { value } = (await minutesBox(v)).props;
      await shutDots(v);
      return value as string;
    },
    leaveBox: (l: string) => act(async () => { await fireEvent(onPage(v, l), 'blur'); }),
    save: () => act(async () => { await fireEvent.press(saver(v)); }),
    /** Of the button that turns while the page is saved: the one at the end of the list, or the one in the foot. */
    saveState: () => (v.queryByTestId('builder-save') ?? v.getByTestId('builder-add')).props.accessibilityState as { busy?: boolean; disabled?: boolean },
    name: (t: string) => act(async () => { await fireEvent.changeText(v.getByLabelText('Plan name'), t); }),
    add: async (id: string) => {
      mockEnv.asked.set(exerciseById(id)!.id, id);
      const dark = !mockEnv.connected; // the page to add from does not open without a line: it was open when the line went
      if (dark) await saysLine(true);
      await openPicker(v);
      if (dark) await saysLine(false);
      await pass(450);
      await tick(v, id);
      await act(async () => { await fireEvent.press(v.getByTestId('picker-add')); });
    },
    back: async () => { await act(async () => { mockEnv.leave.forEach((f) => f()); }); await v.unmount(); },
  };
}

const MIN = 60_000;
const NOTE = '1 mile, easy pace';
type Page = Awaited<ReturnType<typeof open>>;
const brief = () => mockEnv.world.brief('w1');
const kinds = () => mockEnv.world.plans.get('w1')?.live.map((r) => mockEnv.asked.get(r.ex) ?? r.ex);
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

describe('what the coach took back stays taken back', () => {
  const acts: [string, (p: Page) => Promise<unknown>, (p: Page) => Promise<unknown>][] = [
    ['a note typed, then wiped', (p) => p.write('ask about the knee', 1), (p) => p.write('', 1)],
    ['a note changed, then put back', (p) => p.write('slow, and stop at 5', 0), (p) => p.write('slow', 0)],
    ['an exercise added, then taken out', (p) => p.add('squat'), (p) => p.press('Remove exercise', 2)],
    ['one set more, then one less', (p) => p.press('Increase sets', 0), (p) => p.press('Decrease sets', 0)],
    ['moved up, then down again', (p) => p.press('Move exercise up', 1), (p) => p.press('Move exercise down', 0)],
  ];
  it.each(acts.flatMap((a) => ['no line', 'a bad line'].map((how) => [a[0], how, a[1], a[2]] as const)))('%s, with %s: the server keeps what it had', async (_, how, go, back) => {
    mockEnv.world.plan('w1', [{ note: 'slow' }, { ex: 'plank' }]);
    const was = brief();
    let p = await open();
    await loseLine(how);
    await go(p); await pass(1_500);
    await back(p); await pass(3_000);
    await p.back(); await pass(2_000);
    await lineBack(how);
    p = await open('w1', 30_000);
    expect(brief()).toEqual(was);
    expect(p.notes()).toEqual(['slow', '']);
  });
});

describe('an exercise taken out and added again is there, with its note', () => {
  it.each(['no line', 'a bad line', 'a slow line'])('%s, the page left, opened again', async (how) => {
    mockEnv.world.plan('w1', [{ note: 'old' }, { ex: 'plank' }]);
    let p = await open();
    if (how === 'a slow line') mockEnv.world.delay = { patch: 900, get: 700 }; else await loseLine(how);
    await p.press('Remove exercise', 0); await pass(300);
    await p.add('bench'); await pass(200);
    await p.write(NOTE, 1); await pass(1_100);
    expect(p.notes()).toEqual(['', NOTE]);
    await p.back(); await pass(300);
    if (how !== 'a slow line') await lineBack(how);
    p = await open('w1', 30_000);
    expect(brief()).toEqual(['plank|3x10|60|', 'bench|3x8|90|1 mile, easy pace']);
    expect(p.notes()).toEqual(['', NOTE]);
  });
});

describe('the same on a sound line', () => {
  it('a workout of one exercise, taken out and added again, the page left at once and opened at once: it is not empty', async () => {
    mockEnv.world.plan('w1', [{ note: 'old' }]);
    let p = await open();
    await p.press('Remove exercise', 0); await pass(300);
    await p.add('bench'); await pass(200);
    await p.write(NOTE, 0);
    await p.back();
    p = await open('w1', 30_000);
    expect(brief()).toEqual(['bench|3x8|90|1 mile, easy pace']);
    expect(p.notes()).toEqual([NOTE]);
  });
});

describe('"Try again" shows the workout it read', () => {
  it.each([2 * MIN, 10 * MIN])('a bad line for %d ms, then a sound one, and the coach taps Try again', async (after) => {
    mockEnv.world.plan('w1', [{ note: 'x' }, { ex: 'plank' }], 'Leg day');
    mockEnv.world.up = false;
    const p = await open('w1', 400);
    await pass(after);
    // The button is away while a try of the page's own is running.
    for (let i = 0; i < 80 && !p.v.queryByLabelText('Try loading the workout plan again'); i += 1) await pass(500);
    mockEnv.world.up = true;
    await p.press('Try loading the workout plan again');
    await pass(1_000);
    expect(!!p.v.queryByText('No exercises yet. Add the first one below.')).toBe(false);
    expect([p.count(), p.planName()]).toEqual([2, 'Leg day']);
  });
});

describe('"saved on device, will sync" is kept after the page is left', () => {
  it('eight workouts written with no line, each left; the line comes back and the app stays open', async () => {
    const ids = Array.from({ length: 8 }, (_, i) => `w${i + 1}`);
    ids.forEach((id) => mockEnv.world.plan(id, [{}, { ex: 'plank' }]));
    for (const id of ids) { const p = await open(id); await p.back(); }
    await net(false);
    for (const id of ids) {
      const p = await open(id);
      await p.write(`note ${id}`, 0); await pass(5_000);
      expect(p.pill()).toContain('will sync');
      await p.back(); await pass(2_000);
    }
    await pass(MIN);
    await net(true);
    await pass(10 * MIN);
    expect(ids.map((id) => mockEnv.world.notes(id)[0])).toEqual(ids.map((id) => `note ${id}`));
  });
  it('one workout, the line back 3 seconds after the back arrow', async () => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    const p = await open();
    await net(false);
    await p.write(NOTE, 0); await pass(2_000);
    await p.back(); await pass(3_000);
    await net(true);
    await pass(5 * MIN);
    expect(mockEnv.world.notes('w1')).toEqual([NOTE, null]);
  });
  it('one workout, the line back ten minutes after the back arrow; then nothing listens for the line any more', async () => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    const p = await open();
    await net(false);
    await p.write(NOTE, 0); await pass(2_000);
    await p.back(); await pass(10 * MIN);
    expect(mockEnv.net.size).toBe(1);
    await net(true); await pass(20_000);
    expect(mockEnv.world.notes('w1')).toEqual([NOTE, null]);
    expect(mockEnv.world.log).toHaveLength(1);
    expect(mockEnv.net.size).toBe(0);
    expect(await AsyncStorage.getItem(autosaveMirrorKey('w1'))).toBeNull();
  });
  it('a workout that was opened with no line at all, from the plan the phone had', async () => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    let p = await open(); await p.back();
    await net(false);
    p = await open();
    await p.write(NOTE, 1); await pass(MIN);
    await p.back(); await pass(MIN);
    mockEnv.world.other('w1', (rows) => rows.map((r) => ({ ...r, sets: 5 })));
    await net(true); await pass(MIN);
    expect(brief()).toEqual(['bench|5x10|60|', `plank|5x10|60|${NOTE}`]);
  });
  it('a page that has closed with nothing waiting listens for nothing', async () => {
    mockEnv.world.plan('w1', [{}]);
    const p = await open(); await p.back(); await pass(1_000);
    expect(mockEnv.net.size).toBe(0);
  });
  it('a workout that is open again when the line comes back is saved once, by the open page', async () => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    let p = await open();
    await net(false);
    await p.write('1 mile', 0); await pass(2_000);
    await p.back(); await pass(3_000);
    p = await open();
    expect(mockEnv.net.size).toBe(2); // the open page alone: its autosave, and its button "Add exercise"
    await p.write('slow', 1); await pass(2_000);
    await net(true); await pass(20_000);
    expect(mockEnv.world.notes('w1')).toEqual(['1 mile', 'slow']);
    expect(p.notes()).toEqual(['1 mile', 'slow']);
    expect(mockEnv.world.log).toHaveLength(1);
  });
  it('the coach signs out before the line is back: nothing is sent, and nothing listens', async () => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    const p = await open();
    await net(false);
    await p.write(NOTE, 0); await pass(2_000);
    await p.back(); await pass(3_000);
    await act(async () => { await AsyncStorage.clear(); authEvents.emit('logout'); });
    expect(mockEnv.net.size).toBe(0);
    const { asked, gets } = mockEnv.world;
    await net(true); await pass(10 * MIN);
    expect([mockEnv.world.asked, mockEnv.world.gets]).toEqual([asked, gets]);
    expect(mockEnv.world.notes('w1')).toEqual([null, null]);
  });
  it('the coach signs out with the workout still on the page, and another coach signs in: nothing of the first is sent', async () => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    mockEnv.world.plan('w2', [{ ex: 'squat' }]);
    const first = await open();
    await net(false);
    await first.write(NOTE, 0); await pass(2_000);
    await act(async () => { await AsyncStorage.clear(); authEvents.emit('logout'); });
    await first.back(); await pass(3_000);
    mockEnv.client.clear(); newClient();
    await act(async () => { authEvents.emit('login'); });
    await net(true);
    const second = await open('w2');
    await second.write('slow', 0); await pass(MIN);
    expect(mockEnv.world.log.map((l) => l.plan)).toEqual(['w2']);
    expect([mockEnv.world.notes('w1'), mockEnv.world.notes('w2')]).toEqual([[null, null], ['slow']]);
    expect(await AsyncStorage.getItem(autosaveMirrorKey('w1'))).toBeNull();
  });
  it('a bad line while the phone calls it connected: the tries of a closed page end at sign-out', async () => {
    mockEnv.world.plan('w1', [{}]);
    const p = await open();
    mockEnv.world.up = false;
    await p.write(NOTE, 0); await pass(1_000);
    await p.back(); await pass(500);
    await act(async () => { authEvents.emit('logout'); });
    const { asked } = mockEnv.world;
    mockEnv.world.up = true;
    await pass(2 * MIN);
    expect(mockEnv.world.asked).toBe(asked);
    expect(mockEnv.world.notes('w1')).toEqual([null]);
  });
});

describe('what the coach took back, and the app is ended with no warning', () => {
  it('an exercise taken out with no line, 3 seconds before', async () => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    let p = await open();
    await net(false);
    await p.add('squat'); await pass(1_500);
    await p.press('Remove exercise', 2); await pass(3_000);
    await endApp(p);
    await net(true);
    p = await open('w1', 20_000);
    expect(kinds()).toEqual(['bench', 'plank']);
    expect(p.count()).toBe(2);
  });
  it.each([['is on its way', 1_000], ['is being read back', 2_600]])('an exercise taken out while its own save %s', async (_, after) => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    let p = await open();
    await p.write('x', 0); await pass(5_000); // the first save of a visit has one more round
    mockEnv.world.delay = { patch: 1_600, get: 3_000 };
    await p.add('squat'); await pass(after);
    await p.press('Remove exercise', 2); await pass(900);
    await endApp(p);
    mockEnv.world.delay = { patch: 180, get: 150 };
    p = await open('w1', 20_000);
    expect(kinds()).toEqual(['bench', 'plank']);
  });
  it('a note taken back with no line, later in a visit: the page never says that someone else changed the workout', async () => {
    mockEnv.world.plan('w1', [{}]);
    const p = await open();
    await p.write('slow', 0); await pass(5_000);
    await net(false);
    await p.write('fast', 0); await pass(2_000);
    await p.write('slow', 0); await pass(2_000);
    await net(true);
    const said = new Set<string>();
    for (let i = 0; i < 60; i += 1) { await pass(40); said.add(p.pill()); }
    expect([...said].filter((words) => /elsewhere/i.test(words))).toEqual([]);
    expect(mockEnv.world.notes('w1')).toEqual(['slow']);
  });
  it('an exercise taken out while its own save is on its way, the page left and opened again before that save has landed', async () => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    let p = await open();
    await p.write('x', 0); await pass(5_000);
    mockEnv.world.delay = { patch: 3_000, get: 200 };
    await p.add('squat'); await pass(900);
    await p.press('Remove exercise', 2); await p.back();
    p = await open('w1', 20_000);
    expect(kinds()).toEqual(['bench', 'plank']);
    expect(p.count()).toBe(2);
  });
  it('an exercise taken out as its save lands, the page left, opened again and left: it is out on every page', async () => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    let p = await open();
    await p.write('x', 0); await pass(5_000);
    await p.add('squat'); await pass(890);
    await p.press('Remove exercise', 2); await p.back(); await pass(200);
    p = await open('w1', 6_000);
    await p.back(); await pass(MIN);
    p = await open('w1', 6_000);
    expect([kinds(), p.count()]).toEqual([['bench', 'plank'], 2]);
  });
  it('the last of three tries is what waits, not one before it: an exercise added, taken out, a failed try as the app goes to the back, the line back', async () => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    const p = await open();
    await p.write('x', 0); await pass(5_000);
    await net(false);
    await p.add('squat'); await pass(1_300);
    await p.press('Remove exercise', 2); await pass(300);
    await act(async () => { mockEnv.app.forEach((f) => f('background')); }); await pass(10_000);
    await net(true); await pass(20_000);
    expect([kinds(), p.count()]).toEqual([['bench', 'plank'], 2]);
    expect(mockEnv.world.log).toHaveLength(1); // the note: the exercise was never sent
  });
  it('an exercise taken out while its own save is on its way, and that save does not arrive', async () => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    const p = await open();
    await p.write('x', 0); await pass(5_000);
    mockEnv.world.delay = { patch: 4_000, get: 150 };
    mockEnv.world.failPatch = ['drop'];
    await p.add('squat'); await pass(900);
    await p.press('Remove exercise', 2); await pass(MIN);
    expect([kinds(), p.count()]).toEqual([['bench', 'plank'], 2]);
    expect(mockEnv.world.log).toHaveLength(1);
  });
  it('a value that is taken back after two others, one of them stored with its answer cut, and more tries that are lost', async () => {
    jest.spyOn(Math, 'random').mockReturnValue(0.5); // The wait before a new try has a random part: "one" must not go again before "two".
    mockEnv.world.plan('w1', [{ note: 'slow' }]);
    const p = await open();
    await p.press('Increase sets', 0); await pass(5_000);
    mockEnv.world.failPatch = ['drop', 'dropAnswer'];
    await p.write('one', 0); await pass(900);
    await p.write('two', 0); await pass(1_000);
    mockEnv.world.up = false;
    await p.write('slow', 0); await pass(8_000);
    expect(brief()).toEqual(['bench|4x10|60|two']);
    mockEnv.world.up = true; await pass(2 * MIN);
    expect(brief()).toEqual(['bench|4x10|60|slow']);
  });
});

describe('left at once: nothing on the page has to be tapped to save it', () => {
  const tablet = () => mockEnv.world.other('w1', (rows) => rows.map((r) => (r.ex === 'squat' ? { ...r, sets: 9, w: 95 } : r)));
  beforeEach(() => { mockEnv.world.plan('w1', [{}, { ex: 'plank' }, { ex: 'squat' }], 'Old name'); });

  it('keeps the sets a tablet gave the last exercise, also when nothing was typed here', async () => {
    const p = await open();
    tablet();
    await p.back(); await pass(20_000);
    expect([mockEnv.told, mockEnv.world.puts, mockEnv.world.plans.get('w1')?.live.map((r) => [r.sets, r.w])]).toEqual([[], 0, [[3, null], [3, null], [9, 95]]]);
  });
  it('and with a note typed here, the tablet\'s new name of the workout', async () => {
    const p = await open();
    await p.write(NOTE, 0); await pass(5_000);
    mockEnv.world.plans.get('w1')!.name = 'Name from the tablet';
    mockEnv.world.other('w1', (rows) => rows);
    await p.write('slow', 1);
    await p.back(); await pass(20_000);
    expect([mockEnv.told, mockEnv.world.plans.get('w1')?.name, mockEnv.world.notes('w1')]).toEqual([[], 'Name from the tablet', [NOTE, 'slow', null]]);
  });
  it('the duration: a tablet\'s new one stays when it was not touched here, and one that is emptied here is none on the server too', async () => {
    let p = await open();
    mockEnv.world.plans.get('w1')!.minutes = 60;
    await p.write(NOTE, 0); await p.back(); await pass(20_000);
    expect(mockEnv.world.plans.get('w1')?.minutes).toBe(60);
    p = await open();
    expect(await p.minutes()).toBe('60');
    await p.minutes(''); await p.back(); await pass(5_000); // BUILDER-TOP-M: a server from before the note has them at once, by a save of their own
    expect([mockEnv.told, mockEnv.world.plans.get('w1')?.minutes]).toEqual([[], null]);
  });
});

describe('"Create plan", for a new workout that has only a name yet', () => {
  const named = async () => { const p = await open('new'); await p.name('Leg day'); mockEnv.world.delay = { get: 1_000, patch: 300 }; return p; };
  const done = () => [made(), mockEnv.world.makes, mockEnv.world.puts, mockEnv.told, mockEnv.goBack];
  it('a second tap half a second later does not save again and does not close a second page', async () => {
    const p = await named();
    await p.save(); await pass(500);
    await p.save(); await pass(8_000);
    expect(done()).toEqual([['made-1'], 1, 1, [], 1]);
  });
  it('two taps in one moment save once', async () => {
    const p = await named();
    await act(async () => { const button = saver(p.v); void fireEvent.press(button); void fireEvent.press(button); });
    await pass(8_000);
    expect(done()).toEqual([['made-1'], 1, 1, [], 1]);
  });
  it('it is off from the tap on, the button in the foot turns, and it can be tapped again after a save that failed', async () => {
    const p = await named();
    mockEnv.world.up = false;
    await p.save(); await pass(10);
    expect([p.saveState(), p.v.getByTestId('builder-add').props.accessibilityState]).toEqual([{ disabled: true }, { busy: true, disabled: true }]);
    await pass(10_000);
    expect([mockEnv.told, !!p.v.queryByText(NOT_YET), p.saveState().disabled]).toEqual([[], true, false]);
  });
  it('the back arrow while it saves: the page under this one is not closed too', async () => {
    const p = await named();
    await p.save(); await pass(300);
    await p.back(); await pass(20_000);
    expect(done()).toEqual([['made-1'], 1, 1, [], 0]);
  });
});

// The first save of a visit is on its way, and will be answered 409, as the page goes.
describe('Back right after an exercise was added, as the first change of a visit: it is there once', () => {
  const start = async (get: number, patch: number) => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    mockEnv.world.delay = { get, patch };
    const p = await open('w1', 4_000);
    await p.add('squat');
    return p;
  };
  const go = async (p: Page) => { await p.back(); await pass(30_000); expect(mockEnv.told).toEqual([]); };
  const lines = [[80, 100], [150, 180], [300, 400], [700, 900], [1_200, 1_800]];
  const taps = [0, 100, 200, 300, 400, 500, 600, 700, 800, 1_000, 1_500, 2_000, 3_000];
  it.each(lines.flatMap(([get, patch]) => taps.map((tap) => [get, patch, tap])))('with a note, a read of %d ms and a save of %d ms, tapped %d ms later', async (get, patch, tap) => {
    const p = await start(get, patch);
    await p.write(NOTE, 2); await pass(tap);
    await go(p);
    expect(brief()).toEqual(['bench|3x10|60|', 'plank|3x10|60|', `squat|3x8|90|${NOTE}`]);
  });
  const quick = [150, 300, 600].flatMap((line) => [0, 100, 200, 300, 400, 500, 600, 700].map((tap) => [line, line, tap]));
  it.each([...quick, [300, 400, 500], [300, 400, 600], [300, 400, 700]])('with no note, a read of %d ms and a save of %d ms, tapped %d ms later', async (get, patch, tap) => {
    const p = await start(get, patch);
    await pass(tap);
    await go(p);
    expect(kinds()).toEqual(['bench', 'plank', 'squat']);
  });
  it('its note typed without a stop, tapped half a second after the last letter', async () => {
    const p = await start(300, 400);
    for (const words of ['1', '1 mile', '1 mile, easy', NOTE]) { await pass(500); await p.write(words, 2); }
    await pass(500);
    await go(p);
    expect(brief()).toEqual(['bench|3x10|60|', 'plank|3x10|60|', `squat|3x8|90|${NOTE}`]);
  });
  it('two quick taps on its sets, tapped half a second after them', async () => {
    const p = await start(300, 400);
    await pass(500); await p.press('Increase sets', 2);
    await pass(400); await p.press('Increase sets', 2);
    await pass(500);
    await go(p);
    expect(brief()).toEqual(['bench|3x10|60|', 'plank|3x10|60|', 'squat|5x8|90|']);
  });
});

describe('a save that is refused is not on the server, so what is there is not taken for this phone\'s own', () => {
  // The first save of a visit is refused (409). The coach takes the change back, and a tablet makes the same one, before the plan is read.
  const start = async () => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    mockEnv.world.delay = { patch: 600, get: 600 };
    return open('w1', 4_000);
  };
  it('a set more, taken back here and given on a tablet: the tablet\'s stays', async () => {
    const p = await start();
    await p.press('Increase sets', 0); await pass(900);
    await p.press('Decrease sets', 0);
    mockEnv.world.other('w1', (rows) => rows.map((r, i) => (i === 0 ? { ...r, sets: 4 } : r)));
    await pass(20_000);
    expect([brief(), p.sets()]).toEqual([['bench|4x10|60|', 'plank|3x10|60|'], ['4', '3']]);
  });
  it('an exercise added, taken out here and added on a tablet: the tablet\'s stays', async () => {
    const p = await start();
    await p.add('squat'); await pass(900);
    await p.press('Remove exercise', 2);
    mockEnv.world.other('w1', (rows) => [...rows, { ...rows[0], ex: 'squat' }]);
    await pass(20_000);
    expect([kinds(), p.count()]).toEqual([['bench', 'plank', 'squat'], 3]);
  });
});

describe('a workout left, opened again and left again while its save is on its way', () => {
  const lines = [[80, 100], [150, 180], [300, 400], [700, 900]];
  const visits = [[0, 100], [0, 200], [0, 400], [0, 800], [500, 100], [500, 200], [500, 400], [500, 800], [900, 100], [900, 200], [900, 400], [900, 800]];
  const go = async (get: number, patch: number, typed: number, stay: number) => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    mockEnv.world.delay = { get, patch };
    let p = await open('w1', 4_000);
    await p.write(NOTE, 0); await pass(typed);
    await p.back(); await pass(100);
    p = await open('w1', stay);
    return p;
  };
  it.each(lines.flatMap(([get, patch]) => visits.map(([typed, stay]) => [get, patch, typed, stay])))('a read of %d ms, a save of %d ms, left %d ms after the last letter, open again for %d ms: the note is sent, and then it is quiet', async (get, patch, typed, stay) => {
    const p = await go(get, patch, typed, stay);
    await p.back(); await pass(30_000);
    expect(mockEnv.world.notes('w1')).toEqual([NOTE, null]);
    const { asked, gets } = mockEnv.world;
    expect(asked).toBeLessThanOrEqual(5);
    expect(gets).toBeLessThanOrEqual(8);
    await pass(10 * MIN);
    expect([mockEnv.world.asked, mockEnv.world.gets, mockEnv.net.size]).toEqual([asked, gets, 0]);
  });
  it.each([[850, 200, 50], [1_000, 0, 200], [1_000, 200, 400]])('an exercise taken out %d ms after it was added, as its save is on its way, opened again %d ms later for %d ms: it stays out', async (bin, gap, stay) => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    let p = await open();
    await p.write('x', 0); await pass(5_000);
    mockEnv.world.delay = { patch: 900, get: 700 };
    await p.add('squat'); await pass(bin);
    await p.press('Remove exercise', 2); await p.back(); await pass(gap);
    p = await open('w1', stay);
    await p.back(); await pass(30_000);
    expect(kinds()).toEqual(['bench', 'plank']);
  });
  // The phone is slow to write down what waits, so the first read of the second visit is still being finished when the save has landed.
  const slowPhone = async () => {
    const p = await go(700, 900, 0, 100);
    const write = AsyncStorage.setItem.bind(AsyncStorage);
    jest.spyOn(AsyncStorage, 'setItem').mockImplementation(async (key: string, value: string) => { await sleep(600); await write(key, value); });
    await p.back(); await pass(1_000);
  };
  it('the coach signs out in that moment: nothing more is read, and nothing is sent', async () => {
    await slowPhone();
    const { asked, gets } = mockEnv.world;
    await act(async () => { await AsyncStorage.clear(); authEvents.emit('logout'); });
    await pass(10 * MIN);
    expect([mockEnv.world.asked, mockEnv.world.gets, mockEnv.net.size]).toEqual([asked, gets, 0]);
  });
  it('the second read fails, and so does every one after it: it is tried at the usual pace, five times more, and then it is quiet', async () => {
    await slowPhone();
    const { gets } = mockEnv.world;
    mockEnv.world.failGet = Array<Fail>(500).fill('drop');
    await pass(3 * MIN);
    expect(mockEnv.world.gets - gets).toBe(6 * 3); // The query asks three times for each.
    await pass(10 * MIN);
    expect(mockEnv.world.gets - gets).toBe(6 * 3); // The query asks three times for each.
    mockEnv.world.failGet = [];
    await net(false); await net(true); await pass(20_000);
    expect([mockEnv.world.notes('w1'), mockEnv.net.size]).toEqual([[NOTE, null], 0]);
  });
  it('the workout is opened a third time in that moment: only the page that is open reads and sends', async () => {
    await slowPhone();
    const { asked, gets } = mockEnv.world;
    const p = await open('w1', 30_000);
    expect([p.notes(), mockEnv.world.notes('w1')]).toEqual([[NOTE, ''], [NOTE, null]]);
    // The read at opening is the one after the 409 too, then the one after the save: none more for the page that has closed.
    expect([mockEnv.world.asked - asked, mockEnv.world.gets - gets]).toEqual([2, 2]);
  });
});

describe('a workout name typed with a pause between two words', () => {
  it('keeps the space, on the page and on the server', async () => {
    mockEnv.world.plan('w1', [{}]);
    const p = await open();
    await p.name('Leg '); await pass(3_000);
    expect(p.planName()).toBe('Leg ');
    await p.name(`${p.planName()}day`); await pass(3_000);
    expect([p.planName(), mockEnv.world.plans.get('w1')?.name]).toEqual(['Leg day', 'Leg day']);
  });
});

describe('with the line up, an exercise taken out while it is being saved', () => {
  it.each([[2_050, 100], [2_050, 600], [2_150, 300]])('stays out: the bin %d ms after it was added, the back arrow %d ms later', async (bin, back) => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    mockEnv.world.delay = { patch: 400, get: 1_000 };
    const p = await open('w1', 2_000);
    await p.add('squat'); await pass(bin);
    await p.press('Remove exercise', 2); await pass(back);
    await p.back(); await pass(20_000);
    expect(kinds()).toEqual(['bench', 'plank']);
  });
  it('stays out when the page stays open, with no other change', async () => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    mockEnv.world.delay = { patch: 600, get: 1_000 };
    const p = await open('w1', 2_000);
    await p.add('squat'); await pass(2_650);
    await p.press('Remove exercise', 2); await pass(20_000);
    expect(kinds()).toEqual(['bench', 'plank']);
    expect(p.count()).toBe(2);
  });
  it('a page that closes while its save is read back, with nothing new, sends nothing more', async () => {
    mockEnv.world.plan('w1', [{}]);
    const p = await open();
    await p.write('x', 0); await pass(5_000);
    mockEnv.world.delay = { patch: 200, get: 2_000 };
    await p.write(NOTE, 0); await pass(1_500);
    expect(brief()).toEqual([`bench|3x10|60|${NOTE}`]);
    const { asked } = mockEnv.world;
    await p.back(); await pass(MIN);
    expect([mockEnv.world.asked, brief()]).toEqual([asked, [`bench|3x10|60|${NOTE}`]]);
  });
  it.each([0, 500, 900, 1_300, 2_100])('a page that closes %d ms after its last change stops saving', async (ms) => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    const p = await open();
    await p.add('squat'); await p.press('Move exercise up', 2); await p.write(NOTE, 1); await pass(ms);
    await p.back(); await pass(10_000);
    expect(brief()).toEqual(['bench|3x10|60|', `squat|3x8|90|${NOTE}`, 'plank|3x10|60|']);
    const { asked, gets } = mockEnv.world;
    expect(asked).toBeLessThanOrEqual(4);
    await pass(10 * MIN);
    expect([mockEnv.world.asked, mockEnv.world.gets]).toEqual([asked, gets]);
    expect(mockEnv.net.size).toBe(0);
  });
});

describe('reps and seconds are never under 1', () => {
  it.each([['Reps', 'reps', 'reps'], ['Time', 'time', 'seconds']])('%s: the minus stops at 1, and the note is saved', async (label, spoken, unit) => {
    mockEnv.world.plan('w1', [{ reps: 2, unit }]);
    const p = await open();
    await p.press(`Decrease ${spoken}`);
    expect(label === 'Time' ? p.field('Time, 1 second').props.children : p.field(label).props.value).toBe(label === 'Time' ? '1 sec' : '1');
    expect(p.field(`Decrease ${spoken}`).props.accessibilityState).toEqual({ disabled: true });
    await p.press(`Decrease ${spoken}`);
    await p.write(NOTE); await pass(5_000);
    expect(brief()).toEqual([`bench|3x1|60|${NOTE}`]);
  });
  it.each([['Reps', 'reps', ''], ['Time', 'seconds', ''], ['Sets', 'reps', ''], ['Reps', 'reps', '0']])('%s (%s): the box with "%s" typed keeps it while the coach thinks, notes are saved, and it is 1 when the box is left', async (label, unit, typed) => {
    mockEnv.world.plan('w1', [{ unit }]);
    const p = await open();
    await p.put(label, typed);
    await p.write(NOTE); await pass(5_000);
    const box = label === 'Time' ? 'Time in seconds' : label;
    expect(p.field(box).props.value).toBe(typed);
    expect(brief()).toEqual([`bench|3x10|60|${NOTE}`]);
    await p.leaveBox(box); await pass(5_000);
    expect(label === 'Time' ? p.field('Time, 1 second').props.children : p.field(label).props.value).toBe(label === 'Time' ? '1 sec' : '1');
    expect(brief()).toEqual([label === 'Sets' ? `bench|1x10|60|${NOTE}` : `bench|3x1|60|${NOTE}`]);
  });
  it('a number typed over an emptied box is the number, and leaving the box changes nothing', async () => {
    mockEnv.world.plan('w1', [{}]);
    const p = await open();
    await p.put('Reps', ''); await p.put('Reps', '1'); await p.put('Reps', '12'); await p.leaveBox('Reps'); await pass(5_000);
    expect([p.field('Reps').props.value, brief()]).toEqual(['12', ['bench|3x12|60|']]);
  });
  it('an emptied box shows the number a newer plan brings', async () => {
    mockEnv.world.plan('w1', [{}]);
    const p = await open();
    await p.put('Reps', '');
    mockEnv.world.other('w1', (rows) => rows.map((r) => ({ ...r, reps: 7 })));
    void mockEnv.client.invalidateQueries({ queryKey: ['workout-plans', 'w1'] }); await pass(1_000);
    expect(p.field('Reps').props.value).toBe('7');
    await p.leaveBox('Reps'); await pass(5_000);
    expect(brief()).toEqual(['bench|3x7|60|']);
  });
  it('an undo brings the old number back', async () => {
    mockEnv.world.plan('w1', [{}]);
    const p = await open();
    await p.put('Reps', ''); await p.leaveBox('Reps'); await pass(5_000);
    expect(brief()).toEqual(['bench|3x1|60|']);
    await p.press('Undo last change'); await pass(5_000);
    await openRow(p.v);
    expect([p.field('Reps').props.value, brief()]).toEqual(['10', ['bench|3x10|60|']]);
  });
});

// ------------------------------------------------------------------------------------------------------------ BUILDER-SAVE-M

/** How the save of a whole page has ended: by the phone's window, by the page that opened in the place of this one, by the sentence on it. */
const ended = (p?: Page) => [...mockEnv.told, ...(mockEnv.replaced.length ? ['opened again'] : []), ...(p?.v.queryByText(NOT_YET) ? ['not saved yet'] : [])];
const untilEnded = async (p?: Page, max = 60_000) => { for (let t = 0; t < max && !ended(p).length; t += 50) await pass(50); };
/** In the app the page is closed the moment "Plan saved" is said. */
const saveAndClose = async (p: Page) => { await p.save(); await untilEnded(p); await p.back(); };
const made = () => [...mockEnv.world.plans.keys()].filter((id) => id.startsWith('made'));

describe('an older autosave is answered after the page was left', () => {
  // The case of LO round 4. Its three gaps of 700 ms are longer here: the refusal of a visit's first save takes the whole way back now.
  it.each([
    ['as the first change of a visit', 1_400, 800], ['as the first change of a visit', 1_800, 300], ['as the first change of a visit', 1_800, 1_200], ['as the first change of a visit', 2_200, 300],
    ['after a note was saved', 700, 300], ['after a note was saved', 1_400, 800],
  ])('%s, three exercises %d ms apart and Back %d ms after the last, the autosave ten times slower than the rest: each is there once', async (when, gap, tap) => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    const p = await open();
    if (when === 'after a note was saved') { await p.write('one', 0); await pass(5_000); }
    mockEnv.world.delay = { get: 200, name: 200, list: 250, patch: 2_500 };
    for (const ex of ['squat', 'row', 'curl']) { await p.add(ex); await pass(ex === 'curl' ? tap : gap); }
    await p.back(); await pass(60_000);
    expect(kinds()).toEqual(['bench', 'plank', 'squat', 'row', 'curl']);
  });
  it('a number that landed here long ago and is given again on a tablet is the tablet\'s: it stays', async () => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    const p = await open();
    await p.press('Increase sets', 0); await pass(5_000);
    await p.press('Increase sets', 0); await pass(5_000);
    mockEnv.world.other('w1', (rows) => rows.map((r, i) => (i === 0 ? { ...r, sets: 4 } : r)));
    await p.write(NOTE, 1); await pass(10_000);
    expect([brief(), p.sets()]).toEqual([['bench|4x10|60|', `plank|3x10|60|${NOTE}`], ['4', '3']]);
  });
  it('a save that was stored, its answer lost, and the next try of the same page refused: the exercise is there once', async () => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    mockEnv.world.delay = { get: 700, patch: 900 };
    const p = await open('w1', 5_000);
    await p.add('squat'); await p.write('slow', 2);
    mockEnv.world.failPatch = [undefined, 'dropAnswer'];
    await p.back(); await pass(MIN);
    expect(mockEnv.world.failPatch).toEqual([]);
    expect(brief()).toEqual(['bench|3x10|60|', 'plank|3x10|60|', 'squat|3x8|90|slow']);
  });
});

/** The line over the rows: how many, and about how many minutes. */
const countOf = (p: Page) => p.v.queryByText(/^\d+ exercises?( \u00b7 about \d+ min)?$/)?.props.children as string | undefined;
/** What stands on the page, and a control of it: a box that takes no letters, or a button that is off for a screen reader too. */
const shown = (p: Page) => ({
  name: p.planName(), count: countOf(p), page: !!p.v.queryByTestId('builder-exercise'), typed: !!p.v.queryByLabelText('Rest in seconds'),
  rows: rowsOf(p.v), type: p.v.queryAllByRole('radio', { checked: true }).length && p.v.getByRole('radio', { name: 'Strength' }).props.accessibilityState.checked,
  picking: !!p.v.queryByTestId('exercise-picker'), sheet: !!p.v.queryByTestId('ai-builder-input'), undone: p.v.queryAllByText(/undone|again/i).some((t) => !/^Try again$|not saved yet/.test(String(t.props.children))),
});
const isOff = (el: any) => el.props.editable === false || el.props.accessibilityState?.disabled === true;
const button = (name: string | RegExp, i = 0) => (p: Page) => p.v.getAllByRole('button', { name })[i];
const box = (name: string) => (p: Page) => p.field(name);
const part = (name: string) => (p: Page) => onPage(p.v, name);
/** What it is, where it is found, the words typed in it, the row whose page it stands on, the part of the sheet behind the three dots or the arrows of "Reorder", and whether the rest is a box there. */
type Where = number | 'dots' | 'minutes' | 'arrows';
const inDots = (key: string) => (p: Page) => p.v.getByTestId(`menu-${key}`);
const CONTROLS: [string, (p: Page) => any, string?, Where?, boolean?][] = [
  ['the name', box('Plan name'), 'Late'], ['the duration', box('Estimated duration in minutes'), '20', 'minutes'], ['another type', (p) => p.v.getByRole('radio', { name: 'Cardio' }), undefined, 'minutes'],
  ['a row', (p) => p.v.getByTestId('row-1-header')],
  ['the sets box', part('Sets'), '9', 0], ['the reps box', part('Reps'), '9', 0], ['the load box', part('Load in pounds'), '9', 0], ['the note', (p) => p.v.getByTestId('row-0-note'), 'late', 0],
  ['the words of the rest', (p) => within(p.v.getByTestId('row-0-steppers')).getByRole('button', { name: /^Rest, / }), undefined, 0], ['the rest box', part('Rest in seconds'), '9', 0, true],
  ['plus', part('Increase sets'), undefined, 0], ['minus', part('Decrease rest'), undefined, 0], ['Time', (p) => p.v.getByTestId('row-0-count-seconds'), undefined, 0],
  ['the six dots', (p) => p.v.getAllByTestId(/^dots-/)[1]], ['Reorder', (p) => p.v.getByTestId('builder-reorder')], ['up', (p) => p.v.getByTestId('move-up-1'), undefined, 'arrows'], ['down', (p) => p.v.getByTestId('move-down-0'), undefined, 'arrows'],
  ['the bin', part('Remove exercise'), undefined, 0], ['swap', part('Swap exercise'), undefined, 0],
  ['Add exercise', (p) => p.v.getByTestId('builder-add')],
  ['Ask AI', inDots('ai'), undefined, 'dots'], ['Rename', inDots('rename'), undefined, 'dots'], ['Type and minutes', inDots('minutes'), undefined, 'dots'], ['Link as superset', inDots('link'), undefined, 'dots'],
];
/** A saved workout with autosave switched off, or a new one whose first save did not arrive; every control is on. */
const readyToSave = async (kind: string) => {
  mockEnv.ai = { state: 'on', create: true, edit: true, credits: { remaining_pct: 50, resets_at: null }, label: '' };
  mockEnv.autosave = kind === 'new';
  mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
  const p = await open(kind === 'saved' ? 'w1' : 'new');
  if (kind === 'new') {
    await p.name('Leg day');
    mockEnv.world.failName = ['drop', 'drop'];
    for (const [i, ex] of ['bench', 'plank'].entries()) { await p.add(ex); await pass(1_000); await openRow(p.v, i); await fireEvent.press(p.v.getByTestId(`row-${i}-count-reps`)); await p.put('Reps', '10', i); await typeOn(p.v, 'Rest (s)', '60', i); await p.leaveBox('Rest in seconds'); }
    expect([ended(p), mockEnv.world.failName]).toEqual([['not saved yet'], []]);
  }
  await p.write('one', 0);
  await closeRow(p.v);
  mockEnv.world.delay = { get: 300, patch: 400 };
  expect(rowsOf(p.v).map((r) => r.name)).toEqual(kind === 'saved' ? ['Name bench', 'Name plank'] : ['Barbell Bench Press', 'Plank']);
  return p;
};
const WELL = { saved: ['Plan saved'], new: ['opened again'] } as Record<string, string[]>;
const BADLY = { saved: ['Could not save workout'], new: ['not saved yet'] } as Record<string, string[]>;
/** The page a control stands on, when it stands on one. */
const at = async (p: Page, row?: Where, typed?: boolean) => {
  if (row !== 'minutes') await shutDots(p.v);
  if (row === 'dots') await openDots(p.v);
  else if (row === 'minutes') await minutesBox(p.v);
  else if (row === 'arrows') { await closeRow(p.v); await act(async () => { await fireEvent.press(p.v.getByTestId('builder-reorder')); }); }
  else if (row !== undefined) await (typed ? restBox : openRow)(p.v, row);
};
const controlsOf = (kind: string) => CONTROLS.filter(([name]) => kind === 'new' || !/^(Ask AI|the load box)$/.test(name)); // with autosave off there is none of these
const atRest = (kind: string) => mockEnv.world.brief(kind === 'saved' ? 'w1' : made()[0]);

describe('from the tap that saves a whole page to the answer, nothing on it changes (saved: with autosave switched off)', () => {
  it.each(['saved', 'new'].flatMap((kind) => controlsOf(kind).map(([name, find, words, row, typed]) => [kind, name, find, words, row, typed] as const)))('a %s workout: %s', async (kind, _, find, words, row, typed) => {
    const p = await readyToSave(kind);
    await at(p, row, typed);
    expect(isOff(find(p))).toBe(false);
    const before = shown(p);
    await p.save(); await pass(100);
    expect(isOff(find(p))).toBe(true);
    await act(async () => { if (words) await fireEvent.changeText(find(p), words); else await fireEvent.press(find(p)); });
    await untilEnded(p);
    expect([ended(p), shown(p)]).toEqual([WELL[kind], before]);
    expect(atRest(kind)).toEqual(['bench|3x10|60|one', 'plank|3x10|60|']);
  });
  it.each(['saved', 'new'])('a %s workout: a tap in the very moment of the save changes nothing', async (kind) => {
    const p = await readyToSave(kind);
    await at(p, 1);
    const before = shown(p);
    const [plus, bin, hit] = [part('Increase sets')(p), part('Remove exercise')(p), p.v.getByTestId('builder-add')];
    await act(async () => { void fireEvent.press(saver(p.v)); [plus, bin, hit].forEach((el) => void fireEvent.press(el)); });
    await untilEnded(p);
    expect([shown(p), atRest(kind)]).toEqual([before, ['bench|3x10|60|one', 'plank|3x10|60|']]);
  });
  it.each(['saved', 'new'])('a %s workout: nothing turns grey and nothing moves but the sentence that is answered, only the button turns, and the line at the top says "Saving"', async (kind) => {
    const p = await readyToSave(kind);
    const again = (value: any) => value?.props?.accessibilityLabel === 'Try again';
    const answers = (value: any) => value?.props?.accessibilityRole === 'alert' || again(value) || (value?.children?.length === 1 && again(value.children[0]));
    const look = () => JSON.stringify(p.v.toJSON(), (key, value) => (Array.isArray(value) && value.some(answers) ? value.filter((one) => !answers(one)) : value?.props?.testID === (kind === 'saved' ? 'builder-save' : 'builder-add') || /^(accessibilityState|disabled|editable|focusable|onClick)$/.test(key) ? undefined : value))
      .replace(/"(Not saved yet|Saved)"/g, '"Saving"');
    const before = look();
    await p.save(); await pass(100);
    if (kind === 'new') expect(p.pill()).toBe('Saving');
    expect(p.saveState()).toEqual({ busy: true, disabled: true });
    expect(look()).toBe(before);
    await untilEnded(p); // no case ends in the middle of a save: it would go on in the next one
  });
  it.each(['saved', 'new'].flatMap((kind) => (['failName', 'failList'] as const).flatMap((which) => ([500, 400, 'drop'] as Fail[]).map((f) => [kind, which, f] as const))))('a %s workout, %s %s: everything is open again at once, with all that was typed', async (kind, which, f) => {
    const p = await readyToSave(kind);
    await at(p, 0);
    const before = shown(p);
    mockEnv.world[which] = [f];
    await p.save(); await pass(100);
    expect(isOff(p.v.getByTestId('row-0-note'))).toBe(true);
    await untilEnded(p);
    expect([ended(p), shown(p)]).toEqual([BADLY[kind], before]);
    for (const [name, find, , row, typed] of controlsOf(kind)) { await at(p, row, typed); expect([name, isOff(find(p))]).toEqual([name, false]); }
    await at(p);
    mockEnv.told = [];
    await p.write('three', 0); await saveAndClose(p); await pass(20_000);
    expect([ended(), atRest(kind)]).toEqual([WELL[kind], ['bench|3x10|60|three', 'plank|3x10|60|']]);
  });
  it('a client\'s copy is not given to the client before the last edit is saved: it says that it is still saving', async () => {
    mockEnv.params = { clientId: 'c1', clientName: 'Sam Lee' };
    mockEnv.world.plan('w1', [{}]);
    const p = await open();
    mockEnv.world.delay = { get: 300, patch: 2_000, name: 200 };
    await p.press('Increase sets'); await closeRow(p.v);
    const give = () => act(async () => { void fireEvent.press(p.v.getByTestId('client-copy-assign')); });
    await give(); await pass(10_000);
    expect([!!p.v.queryByText(/still saving/), made()]).toEqual([true, []]); // the stand-in would have made something of a request
    await give(); await pass(2_000);
    expect([made().length, brief()]).toEqual([1, ['bench|4x10|60|']]);
  });
  it.each(['saved', 'new'])('a %s workout, the page to add from open as the save begins: nothing is added while it runs, the ticks stay, and after it they are added', async (kind) => {
    const p = await readyToSave(kind);
    if (kind === 'new') mockEnv.world.failList = ['drop']; // one that works opens the workout again, with no page over it
    await openPicker(p.v); await tick(p.v, 'squat');
    const add = () => act(async () => { await fireEvent.press(p.v.getByTestId('picker-add')); });
    await p.save(); await pass(50); await add();
    expect([p.v.getByTestId('picker-add').props.accessibilityState, p.count()]).toEqual([{ disabled: true, busy: true }, 2]);
    await untilEnded(p);
    expect([ended(p), atRest(kind)]).toEqual(kind === 'new' ? [BADLY.new, []] : [WELL.saved, ['bench|3x10|60|one', 'plank|3x10|60|']]);
    await add();
    expect([p.count(), !!p.v.queryByTestId('exercise-picker')]).toEqual([3, false]);
  });
  // The ready cases of LS round 4. The box takes nothing after the tap; before, it took the note, and the save wrote the older one over it.
  it('autosave off, a workout the phone has not read yet: it opens with its exercises, and a save keeps them', async () => {
    mockEnv.autosave = false;
    mockEnv.world.plan('w1', [{ note: 'one' }, { ex: 'plank' }]);
    const p = await open();
    expect([p.notes(), p.planName()]).toEqual([['one', ''], 'Workout w1']);
    await p.save(); await untilEnded();
    expect([mockEnv.told, kinds()]).toEqual([['Plan saved'], ['bench', 'plank']]);
  });
  it.each([[1_200, 1_800, 300], [1_200, 1_800, 1_300], [1_200, 1_800, 1_700], [1_200, 1_800, 2_100], [300, 400, 500]])('all saved before, autosave off, a read of %d ms and a save of %d ms, a note typed %d ms after the tap: "Plan saved" is true of the page', async (get, patch, ms) => {
    mockEnv.autosave = false;
    mockEnv.world.plan('w1', [{ note: 'one' }, { ex: 'plank' }]);
    const p = await open();
    await openRow(p.v, 0);
    mockEnv.world.delay = { get, patch };
    await p.save(); await pass(ms);
    expect(mockEnv.told).toEqual([]); // still saving
    await p.write('two', 0);
    await untilEnded();
    expect([mockEnv.told, p.notes(), mockEnv.world.notes('w1')]).toEqual([['Plan saved'], ['one', ''], ['one', null]]);
    await p.back(); await pass(30_000);
    expect(mockEnv.world.notes('w1')).toEqual(['one', null]);
  });
  it('all saved before, autosave off, a slow line, an exercise added after the tap on Save changes: it is on neither side', async () => {
    mockEnv.autosave = false;
    mockEnv.world.plan('w1', [{ note: 'one' }, { ex: 'plank' }]);
    const p = await open();
    await openPicker(p.v); await tick(p.v, 'squat');
    mockEnv.world.delay = { get: 1_200, patch: 1_800 };
    await p.save(); await pass(1_300);
    await act(async () => { await fireEvent.press(p.v.getByTestId('picker-add')); });
    await untilEnded();
    expect([mockEnv.told, p.count(), kinds()]).toEqual([['Plan saved'], 2, ['bench', 'plank']]);
    await p.back(); await pass(30_000);
    expect(kinds()).toEqual(['bench', 'plank']);
  });
});

describe('the tap on the button while the keyboard is open', () => {
  /** A box is in use. It closes a moment after it is told to, and the phone first puts its last word right. */
  const typing = async (kind: string) => {
    const p = await readyToSave(kind);
    await at(p, 1);
    mockEnv.world.delay = { get: 40, patch: 60 };
    jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue({} as never);
    const told = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined);
    return { p, told };
  };
  const close = (el: any) => act(async () => { await fireEvent(el, 'blur'); });
  it.each(['saved', 'new'])('a %s workout: the word that is put right as the box closes is saved, in a note and in the name', async (kind) => {
    const { p, told } = await typing(kind);
    await p.name('Leg dya'); await p.write('slwo', 1);
    await p.save(); await pass(50, 10);
    expect(told).toHaveBeenCalledTimes(1);
    await p.write('slow', 1); await p.name('Leg day'); await close(p.v.getByTestId('row-1-note'));
    expect(isOff(p.v.getByTestId('row-1-note'))).toBe(true);
    await untilEnded(p);
    const id = kind === 'saved' ? 'w1' : made()[0];
    expect([p.notes(), p.planName(), mockEnv.world.notes(id), mockEnv.world.plans.get(id)?.name]).toEqual([['one', 'slow'], 'Leg day', ['one', 'slow'], 'Leg day']);
  });
  it.each(['saved', 'new'])('a %s workout: an emptied reps box is 1 when it closes, and 1 is saved', async (kind) => {
    const { p } = await typing(kind);
    await p.put('Reps', '', 1);
    await p.save(); await pass(50, 10);
    await p.leaveBox('Reps');
    await untilEnded(p);
    expect([p.reps(), atRest(kind)]).toEqual([['10', '1'], ['bench|3x10|60|one', 'plank|3x1|60|']]);
  });
  it.each(['saved', 'new'])('a %s workout: the rest that is being typed is saved, and reads as words again when its box closes', async (kind) => {
    const { p } = await typing(kind);
    await typeOn(p.v, 'Rest (s)', '20', 1);
    await p.save(); await pass(50, 10);
    await p.leaveBox('Rest in seconds');
    await untilEnded(p);
    expect([onPage(p.v, 'Rest (s)').props.children, atRest(kind)]).toEqual(['0:20', ['bench|3x10|60|one', 'plank|3x10|20|']]);
  });
  it('while the box closes no button changes anything', async () => {
    const { p } = await typing('saved');
    await at(p, 0);
    await p.save();
    expect([...['Increase sets', 'Remove exercise'].map((name) => part(name)(p)), p.v.getByTestId('builder-reorder')].map(isOff)).toEqual([true, true, true]);
    await p.press('Increase sets'); await close(p.v.getByTestId('row-0-note')); await untilEnded(p);
    expect([p.sets(), atRest('saved')]).toEqual([['3', '3'], ['bench|3x10|60|one', 'plank|3x10|60|']]);
  });
  it.each([['saved', 0], ['new', 0], ['saved', 'minutes'], ['new', 'minutes']] as const)('a %s workout: a letter the phone still sends once the boxes are shut is on neither side (%s)', async (kind, where) => {
    const p = await readyToSave(kind);
    await at(p, where);
    const before = shown(p);
    await p.save(); await pass(50);
    for (const el of [box('Plan name')(p), where === 0 ? p.v.getByTestId('row-0-note') : box('Estimated duration in minutes')(p)]) await act(async () => { el.props.onChangeText('9'); });
    await untilEnded(p);
    expect([shown(p), atRest(kind)]).toEqual([before, ['bench|3x10|60|one', 'plank|3x10|60|']]);
  });
  it.each(['saved', 'new'])('a %s workout, left in the very moment of the tap: it is saved all the same', async (kind) => {
    const p = await readyToSave(kind);
    await p.write('last', 1);
    await act(async () => { void fireEvent.press(saver(p.v)); void p.v.unmount(); });
    await pass(20_000);
    expect(atRest(kind)).toEqual(['bench|3x10|60|one', 'plank|3x10|60|last']);
  });
  it.each(['saved', 'new'])('a %s workout, left with the back arrow before the box has closed: it is saved all the same', async (kind) => {
    const { p } = await typing(kind);
    await p.write('last', 1);
    await p.save(); await p.back(); await pass(20_000);
    expect(atRest(kind)).toEqual(['bench|3x10|60|one', 'plank|3x10|60|last']);
  });
});

describe('a workout left while it is saved, and opened again before that save has its answer', () => {
  /** A new workout that its first exercise makes, opened from the list before that exercise is saved. */
  const reopenNew = async (fails: Fail[] = []) => {
    mockEnv.world.delay = { get: 200, patch: 200, name: 200, list: 3_000 }; mockEnv.world.failList = fails;
    const p = await open('new');
    await p.name('Leg day'); await p.add('bench'); await pass(500);
    expect(made()).toEqual(['made-1']);
    await p.back();
    return open('made-1', 600);
  };
  it('it is shut until the answer, then its exercise stands there, and what is typed then is not written over and saves by itself', async () => {
    const p = await reopenNew();
    expect([isOff(p.field('Plan name')), p.pill(), p.saveState()]).toEqual([true, 'Saving', { busy: true, disabled: true }]);
    await p.name('Late'); // the phone still sends it: a box that is off takes nothing
    await pass(6_000);
    expect([mockEnv.told, p.count(), isOff(p.field('Plan name')), mockEnv.world.brief('made-1')]).toEqual([[], 1, false, ['bench|3x8|90|']]);
    await p.write('slow', 0); await pass(10_000);
    expect(mockEnv.world.brief('made-1')).toEqual(['bench|3x8|90|slow']);
  });
  it('and that save fails: the page opens all the same, and the phone says that it was not saved', async () => {
    const p = await reopenNew([500]);
    await untilEnded(); await pass(2_000);
    expect([mockEnv.told, p.count(), isOff(p.field('Plan name'))]).toEqual([['Could not save workout'], 0, false]);
  });
  it('the coach signs out meanwhile: the next page of that workout is open', async () => {
    let p = await reopenNew();
    await p.back();
    await act(async () => { await AsyncStorage.clear(); authEvents.emit('logout'); mockEnv.client.clear(); });
    p = await open('made-1', 600);
    expect(isOff(p.field('Plan name'))).toBe(false);
    await pass(10_000);
    expect(mockEnv.told).toEqual([]);
  });
});

describe('a workout opened again while its autosave runs', () => {
  /** Each request's way there and way back, in ms: on a bad line each has its own. */
  const legs = (of: Record<'get' | 'patch' | 'name' | 'list', [number, number]>) => Object.entries(of).reduce((out, [name, ways]) => {
    let asked = 0;
    return Object.defineProperty(out, name, { enumerable: true, get: () => 2 * ways[asked++ % 2] });
  }, {} as World['delay']);

  it.each([
    ['a read of 0.9 s, an autosave of 0.3 s', 300, 100, () => ({ get: 900, patch: 300, name: 900, list: 900 })],
    ['the answer of the read takes 3 s, that of the autosave 1.8 s', 1_000, 1_000, () => legs({ get: [200, 3_000], patch: [300, 1_800], name: [300, 300], list: [300, 300] })],
  ])('while the first read runs, %s: an added exercise and a changed set stay, here and on the server', async (_, back, again, line) => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    let p = await open();
    await p.write('one', 0); await pass(5_000); // the visit has saved once, so its next save is not refused
    mockEnv.world.delay = line();
    await p.press('Increase sets', 1); await p.add('squat'); await pass(300);
    await pass(back); await p.back(); await pass(again);
    p = await open('w1', 0);
    const all = ['bench|3x10|60|one', 'plank|4x10|60|', 'squat|3x8|90|'];
    await pass(MIN);
    expect([brief(), p.sets()]).toEqual([all, ['3', '4', '3']]);
  });
  it('after a note, a move and an exercise: the note stays as it was saved', async () => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }, { ex: 'row', note: 'old' }]);
    let p = await open();
    mockEnv.world.delay = { get: 250, patch: 250, name: 500 };
    await p.write('slow', 2); await pass(400);
    await p.press('Move exercise up', 1); await pass(450);
    await p.add('squat');
    await pass(350); await p.back(); await pass(350);
    p = await open('w1', 0);
    const all = ['plank|3x10|60|', 'bench|3x10|60|', 'row|3x10|60|slow', 'squat|3x8|90|'];
    await pass(MIN);
    expect([brief(), p.notes()]).toEqual([all, ['', '', 'slow', '']]);
  });
});

describe('a read that a newer one stops is answered with the older plan the phone had kept: the newest is asked for until it is there', () => {
  /** What the save of any workout does at its answer: the plans on the phone are read again. */
  const readAgain = () => act(async () => { void mockEnv.client.invalidateQueries({ queryKey: ['workout-plans'] }); });
  const tabletChanged = () => mockEnv.world.other('w1', (rows) => rows.map((r, i) => (i === 0 ? { ...r, sets: 5 } : r)));
  const both = ['bench|5x10|60|', 'plank|3x10|60|slow'];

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
    expect([brief(), p.notes()]).toEqual([['plank|3x10|60|', 'bench|3x10|60|', 'row|3x10|60|slow', 'squat|3x8|90|'], ['', '', 'slow', '']]);
  });
});

describe('two saves of the same workout are never on their way together', () => {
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
  it.each(lines.flatMap((_, l) => [300, 600, 790, 900, 1_300].flatMap((tap) => ['first', 'second'].map((save) => [l, tap, save] as const))))('line %d, Back %d ms after the last letter, the %s save of the visit', async (l, tap, save) => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    const p = await open();
    if (save === 'second') { await p.press('Increase sets', 0); await pass(5_000); }
    mockEnv.world.delay = lines[l];
    const most = together();
    await p.write('slow', 1); await pass(tap, 10);
    await p.back(); await pass(MIN);
    expect([mockEnv.told, most(), mockEnv.world.notes('w1')]).toEqual([[], 1, [null, 'slow']]);
  });
  it('a new workout, left while its first save runs and opened from the list: no autosave goes out before that has its answer, and none is left over', async () => {
    mockEnv.world.delay = { get: 200, patch: 300, name: 900, list: 1_500 };
    let p = await open('new');
    const most = together();
    await p.name('Leg day'); await p.add('bench'); await pass(1_200); await p.back(); await pass(100);
    p = await open('made-1', 0);
    await pass(MIN);
    expect([mockEnv.told, most(), mockEnv.world.asked, mockEnv.world.brief('made-1'), p.count()]).toEqual([[], 1, 0, ['bench|3x8|90|'], 1]);
  });
  it('a name in two goes: the older one never lands after the newer', async () => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    const p = await open();
    await p.write('one', 0); await pass(5_000);
    mockEnv.world.delay = { get: 200, name: 200, list: 900, patch: 1_400 };
    await p.name('Leg day'); await pass(900);
    await p.name('Leg day, heavy'); await pass(100);
    await p.back(); await pass(MIN);
    expect(mockEnv.world.plans.get('w1')?.name).toBe('Leg day, heavy');
  });
  it('what a tablet changed while the autosave was on its way stays, with what was typed here', async () => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    const p = await open();
    mockEnv.world.delay = { get: 300, patch: 600 };
    await p.write('slow', 1); await pass(850);
    mockEnv.world.other('w1', (rows) => rows.map((r, i) => (i === 0 ? { ...r, sets: 5 } : r)));
    await p.back(); await pass(MIN);
    expect([mockEnv.told, brief()]).toEqual([[], ['bench|5x10|60|', 'plank|3x10|60|slow']]);
  });
  it('an autosave that gets no answer holds the minutes of an older server for 30 seconds, as long as a request may take, and no longer', async () => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    const p = await open();
    mockEnv.world.delay = { get: 200, name: 200, list: 200, patch: 10 * MIN };
    await p.write('slow', 1); await pass(850);
    await p.minutes('30'); await pass(28_000);
    expect(mockEnv.world.plans.get('w1')?.minutes).toBeUndefined();
    await pass(5_000);
    expect([mockEnv.told, mockEnv.world.plans.get('w1')?.minutes]).toEqual([[], 30]);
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
  it('GIVE-REASON-M 3: refused because the client is not on the list, what was changed stays on the page, and a press sends nothing', async () => {
    mockEnv.params = { clientId: 'c1', clientName: 'Sam Lee' };
    mockEnv.world.plan('w1', [{}]);
    let asked = 0;
    mockEnv.world.post = async () => { asked += 1; throw { isAxiosError: true, message: 'no', response: { status: 403, data: { message: 'Client does not belong to this coach', error: 'Forbidden' } } }; };
    const p = await open();
    await p.press('Increase sets'); await pass(3_000);
    const before = shown(p);
    const tap = async () => { await act(async () => { await fireEvent.press(p.v.getByTestId('client-copy-assign')); }); await pass(3_000); return p.v.getByTestId('client-copy-note').props.children as string; };
    const NOT_GIVEN = 'This person is not on your client list, so nothing was given.';
    expect([await tap(), await tap(), asked]).toEqual([NOT_GIVEN, NOT_GIVEN, 1]);
    expect([shown(p), brief(), mockEnv.goBack, mockEnv.replaced]).toEqual([before, ['bench|4x10|60|'], 0, []]);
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

describe('with autosave switched off, the workout opened again at once after Save changes shows the saved plan', () => {
  beforeEach(() => { mockEnv.autosave = false; });
  /** Two rows alike, the reps of the first changed. */
  const saved = async (line: World['delay'], odd?: unknown) => {
    mockEnv.world.plan('w1', [{}, {}]);
    const p = await open();
    mockEnv.world.delay = line;
    mockEnv.world.oddAnswer = odd;
    await p.put('Reps', '8', 0); await pass(900);
    await saveAndClose(p);
  };
  const repsAndNotes = () => mockEnv.world.plans.get('w1')?.live.map((r) => [r.reps, r.note]);
  it.each([[700, 900, 0], [1_200, 1_800, 0], [1_200, 1_800, 300], [2_000, 2_000, 300]])('a read of %d ms and a save of %d ms, opened %d ms later, a note typed at once on the first of two alike: it is on the first, on the page and as it is saved', async (get, patch, later) => {
    await saved({ get, patch });
    await pass(later);
    const p = await open('w1', 0);
    expect(p.reps()).toEqual(['8', '10']);
    await p.write('slow', 0); await pass(3_000);
    expect(p.notes()).toEqual(['slow', '']);
    await saveAndClose(p); await pass(30_000);
    expect(repsAndNotes()).toEqual([[8, 'slow'], [10, null]]);
  });
  it('and typed once the page has read the plan, as before', async () => {
    await saved({ get: 1_200, patch: 1_800 });
    const p = await open('w1', 3_000);
    await p.write('slow', 0); await saveAndClose(p); await pass(30_000);
    expect(repsAndNotes()).toEqual([[8, 'slow'], [10, null]]);
  });
  it('a read that began before the list had landed, and is answered long after it, does not bring the older plan back', async () => {
    await saved({ get: 3_000, name: 100, list: 300, patch: 400 });
    const p = await open('w1', 0);
    const seen = new Set<string>();
    for (let t = 0; t < 12_000; t += 200) { seen.add(p.reps().join()); await pass(200); }
    expect([...seen]).toEqual(['8,10']);
  });
  it('nor when nobody is on the page as the list lands: the new duration stays', async () => {
    mockEnv.world.plan('w1', [{}, {}]);
    let p = await open();
    mockEnv.world.delay = { get: 200, name: 3_000, list: 200, patch: 200 };
    await p.put('Reps', '8', 0); await p.minutes('30'); await p.save(); await pass(500); await p.back(); await pass(300);
    mockEnv.world.delay.get = 1_000;
    p = await open('w1', 300); // the server reads the older plan for it in a moment, and its way back is long
    mockEnv.world.delay.get = 8_000;
    await pass(500); await p.back(); await untilEnded();
    mockEnv.world.delay = { get: 200, patch: 200 };
    p = await open('w1', 0);
    const seen = new Set<string>();
    for (let t = 0; t < 8_000; t += 200) { seen.add(`${p.reps()} ${countOf(p)}`); await pass(200); }
    expect([...seen]).toEqual(['8,10 2 exercises \u00b7 about 30 min']);
  });
  it.each([['no list', {}], ['an empty list', []], ['a list that is one short', [{ id: 'a', exercise_external_id: 'bench' }]]])('the save is answered with %s: the page opens on its loading line, never on the older plan', async (_, odd) => {
    await saved({ get: 1_200, patch: 400 }, odd);
    const p = await open('w1', 0);
    expect([!!p.v.queryByText('Loading workout plan'), p.reps()]).toEqual([true, []]);
    await pass(5_000);
    expect([!!p.v.queryByText('Loading workout plan'), p.reps()]).toEqual([false, ['8', '10']]);
  });
  it('the page that is still open keeps its rows as they are, and reads the plan again', async () => {
    mockEnv.world.plan('w1', [{}, {}]);
    const p = await open();
    await p.put('Reps', '8', 0); await pass(900);
    const box0 = p.v.getByTestId('row-0-note');
    mockEnv.world.delay = { get: 150, patch: 180, list: 3_000 };
    await p.save(); await pass(2_000);
    const { gets } = mockEnv.world;
    await untilEnded(); await pass(10_000);
    expect([p.reps(), p.v.getByTestId('row-0-note') === box0, mockEnv.world.gets - gets]).toEqual([['8', '10'], true, 1]);
    await p.write('slow', 0); await saveAndClose(p); await pass(10_000);
    expect(repsAndNotes()).toEqual([[8, 'slow'], [10, null]]);
  });
  it('the coach has signed out before the list lands: nothing of the plan is kept for the next person', async () => {
    mockEnv.world.plan('w1', [{}, {}]);
    const p = await open();
    mockEnv.world.delay = { get: 300, patch: 900 };
    await p.save(); await pass(1_300);
    await p.back();
    await act(async () => { await AsyncStorage.clear(); authEvents.emit('logout'); mockEnv.client.clear(); });
    await pass(10_000);
    expect(mockEnv.world.puts).toBe(1);
    expect(mockEnv.client.getQueryCache().getAll()).toEqual([]);
  });
});

describe('a new workout is made once, however often its first save is tried', () => {
  const start = async (which: 'failList' | 'failName', fails: Fail[]) => {
    const p = await open('new');
    await p.name('Leg day');
    mockEnv.world[which] = fails;
    await p.add('bench'); await untilEnded(p);
    expect(ended(p)).toEqual(['not saved yet']);
    return p;
  };
  const again = async (p: Page) => { await pass(500); await saveAndClose(p); await pass(5_000); };
  it.each([500, 400, 'drop', 'dropAnswer'] as Fail[])('its exercise is not saved (%s), and the coach adds one more, writes a note and taps "Try again": it is the same workout', async (f) => {
    const p = await start('failList', [f, f]);
    await p.add('plank'); await untilEnded(p); await p.write(NOTE, 1);
    await again(p);
    expect([ended(), made(), mockEnv.world.makes, mockEnv.world.brief('made-1')]).toEqual([['opened again'], ['made-1'], 1, ['bench|3x8|90|', `plank|3x30|90|${NOTE}`]]);
  });
  it.each([['its exercises are not saved three times', 'failList', 500], ['the answer to the new workout is lost', 'failName', 'dropAnswer']] as [string, 'failList' | 'failName', Fail][])('%s, and the name, the type and the duration are changed in between: one workout, as the page shows it', async (_, which, f) => {
    const p = await start(which, which === 'failName' ? [f] : [f, f, f]);
    for (let i = 0; i < (which === 'failName' ? 0 : 2); i += 1) { await p.save(); await untilEnded(p); }
    await p.name('Leg day B'); await p.minutes('30'); await pickType(p.v, 'Cardio'); await p.write(NOTE, 0);
    await again(p);
    expect([made(), mockEnv.world.plans.get('made-1')]).toEqual([['made-1'], expect.objectContaining({ name: 'Leg day B', type: 'cardio', minutes: 30 })]);
    expect(mockEnv.world.brief('made-1')).toEqual([`bench|3x8|90|${NOTE}`]);
  });
  it('Ask AI on a new workout whose exercises are not saved, tapped again: the same workout opens', async () => {
    mockEnv.ai = { state: 'on', create: true, edit: true, credits: { remaining_pct: 50, resets_at: null }, label: '' };
    const p = await start('failList', [500, 500]);
    const ask = () => tapDots(p.v, 'ai');
    await ask(); await pass(2_000);
    expect(!!p.v.queryByTestId('ai-save-error')).toBe(true);
    await ask(); await pass(2_000);
    expect([made(), mockEnv.replaced]).toEqual([['made-1'], [{ planId: 'made-1', openAi: true, roman: mockEnv.ai }]]);
  });
});

describe('"No exercises yet." is said of a workout that has none, and of no other', () => {
  const said = (p: Page) => [/^No exercises yet/, 'Ask Roman to build this workout', 'Loading workout plan', /could not be loaded/].map((words) => p.v.queryAllByText(words).length > 0);
  beforeEach(() => { mockEnv.ai = { state: 'on', create: true, edit: true, credits: { remaining_pct: 50, resets_at: null }, label: '' }; });
  it('not while a saved workout is loading, nor when it did not load', async () => {
    mockEnv.world.plan('w1', [{}]);
    mockEnv.world.delay = { get: 2_000, patch: 180 };
    let p = await open('w1', 1_000);
    expect(said(p)).toEqual([false, false, true, false]);
    await pass(2_000);
    expect([said(p), p.count()]).toEqual([[false, false, false, false], 1]);
    await p.back(); mockEnv.client.clear();
    mockEnv.world.failGet = Array<Fail>(99).fill(500);
    p = await open('w1', 0);
    const lines = new Set<string>(); // the page tries again by itself, and says that it loads meanwhile
    for (let t = 0; t < 20_000; t += 200) { lines.add(said(p).join()); await pass(200); }
    expect([...lines]).toEqual(['false,false,true,false', 'false,false,false,true']);
  });
  it('not of the plan the phone has kept, while the newest one is read', async () => {
    const squat = { id: '', ex: 'squat', sets: 3, reps: 10, unit: 'reps', rest: 60, w: null, ss: null, note: null };
    mockEnv.world.plan('w1', []);
    let p = await open(); await p.back();
    mockEnv.world.other('w1', () => [squat]);
    mockEnv.world.delay = { get: 1_000, patch: 180 };
    p = await open('w1', 300);
    expect(said(p)).toEqual([false, false, true, false]);
    await pass(1_000);
    expect([said(p), p.count()]).toEqual([[false, false, false, false], 1]);
  });
  it('a new workout, and a saved one that has none, say both, as before', async () => {
    mockEnv.world.plan('w1', []);
    let p = await open('new');
    expect(said(p)).toEqual([true, true, false, false]);
    await p.back();
    p = await open('w1');
    expect(said(p)).toEqual([true, true, false, false]);
  });
  it('an empty workout that stands under another tab is read again when it comes back, and does not say it while that read runs', async () => {
    mockEnv.world.plan('w1', []);
    const p = await open();
    const { gets } = mockEnv.world;
    const back = async () => { await act(async () => { mockEnv.front.forEach((f) => f()); }); };
    mockEnv.world.delay = { get: 1_000, patch: 180 };
    await back(); await pass(500);
    // ASK-ROMAN-BESIDE-M: Roman's strip keeps its place, so that the page does not jump at every return, and rests until the read is back.
    const rests = () => p.v.getByTestId('ai-prompt-bar').props.accessibilityState.disabled;
    expect([said(p), rests(), mockEnv.world.gets - gets]).toEqual([[false, true, true, false], true, 1]);
    await pass(1_500);
    expect([said(p), rests()]).toEqual([[true, true, false, false], false]);
    mockEnv.world.other('w1', () => [{ id: '', ex: 'squat', sets: 3, reps: 10, unit: 'reps', rest: 60, w: null, ss: null, note: null }]);
    await back();
    const heard = new Set<boolean>();
    mockEnv.drawn = () => { heard.add(said(p)[0]); }; // not even for one drawing between the read and its exercises
    await pass(2_500);
    mockEnv.drawn = undefined;
    expect([[...heard], p.count(), mockEnv.world.gets - gets]).toEqual([[false], 1, 2]);
    await back(); await pass(2_000);
    expect(mockEnv.world.gets - gets).toBe(2); // it has an exercise now: nothing is claimed, so nothing is read
  });
});

describe('BUILDER-ROWS-M: every exercise is a closed row, and one opens on its own page', () => {
  const SAVED = 'Saved as you change it.';
  const [SQUAT, FRONT, BENCH, PULL, PUSH, PLANK, RUN] = ['legs-001', 'legs-002', 'push-001', 'pull-001', 'push-003', 'core-001', 'cardio-008'].map((id) => `seed:${id}`);
  const FULL: Partial<Ex>[] = [
    { ex: SQUAT, sets: 4, reps: 5, w: 185, rest: 150, note: 'Pause one second at the bottom.' }, { ex: BENCH, sets: 3, reps: 6, w: 155, rest: 120 },
    { ex: PULL, reps: 8, rest: 0, ss: 'g1' }, { ex: PUSH, reps: 12, rest: 90, ss: 'g1' }, { ex: PLANK, reps: 45, unit: 'seconds', rest: null },
  ];
  const full = (rows = FULL) => { mockEnv.world.plan('w1', rows); return open(); };
  const rows = () => mockEnv.world.plans.get('w1')!.live;
  const labels = (p: Page) => p.v.getAllByTestId(/^row-\d+-header$/).map((r) => r.props.accessibilityLabel as string);
  const line = (p: Page) => ['builder-exercise-call', 'builder-exercise-line'].map((id) => p.v.queryByTestId(id)?.props).map((x) => x?.accessibilityLabel ?? x?.children).find(Boolean);
  const isOpen = (p: Page) => !!p.v.queryByTestId('builder-exercise');
  const sees = (p: Page) => p.v.getByTestId('builder-exercise-sees').props.accessibilityLabel as string;
  const leavePage = (p: Page) => closeRow(p.v);
  const swapTo = async (p: Page, id: string, i = 0, whileItSlides?: () => void) => {
    mockEnv.found = id;
    await openRow(p.v, i);
    await act(async () => { await fireEvent.press(onPage(p.v, 'Swap exercise')); });
    const sheet = within(p.v.getByTestId('exercise-find-sheet'));
    const { onDismiss } = p.v.getByTestId('exercise-find-sheet').props;
    await act(async () => { await fireEvent.changeText(sheet.getByLabelText('Search exercise catalog'), `find ${id}`); });
    await pass(450);
    const says = jest.spyOn(MODAL_THAT_SAYS.default.prototype, 'componentDidUpdate').mockImplementation(() => undefined);
    await act(async () => { await fireEvent.press(sheet.getByText('Found Exercise')); });
    whileItSlides?.();
    says.mockRestore();
    await act(async () => { onDismiss?.(); }); // an iPhone closes the page once the sheet has gone
  };

  it('a row is one button that says all of it; a superset is one block with one letter; what is not known is not said', async () => {
    const p = await full();
    expect(labels(p)).toEqual([
      `A, Name ${SQUAT}, 4 by 5, 185 pounds, rest 2 minutes 30. Pause one second at the bottom.`, `B, Name ${BENCH}, 3 by 6, 155 pounds, rest 2 minutes`,
      `C, Name ${PULL}, 3 by 8, body weight, no rest`, `C, Name ${PUSH}, 3 by 12, body weight, rest 1 minute 30`, `D, Name ${PLANK}, 3 by 45 seconds, body weight, rest 1 minute`,
    ]);
    expect(rowsOf(p.v).map((r) => r.numbers)).toEqual([
      '4 \u00d7 5 \u00b7 185 lb \u00b7 rest 2:30', '3 \u00d7 6 \u00b7 155 lb \u00b7 rest 2:00', '3 \u00d7 8 \u00b7 body weight \u00b7 no rest', '3 \u00d7 12 \u00b7 body weight \u00b7 rest 1:30', '3 \u00d7 45 sec \u00b7 body weight \u00b7 rest 1:00',
    ]);
    expect(p.v.getByLabelText(`C, Name ${PULL} + Name ${PUSH}, Superset, 3 rounds`)).toBeTruthy();
    expect(p.v.getByText('5 exercises \u00b7 about 45 min')).toBeTruthy();
    await p.minutes('');
    expect(p.v.getByText('5 exercises')).toBeTruthy();
    expect(['Edit exercise', 'Remove exercise', 'Move exercise up', 'Move up', 'Sets'].flatMap((l) => p.v.queryAllByLabelText(l))).toEqual([]);
  });
  it('one exercise with no weight and no minutes; one the list of the app does not know says nothing of a weight', async () => {
    mockEnv.world.plan('w1', [{ ex: 'odd' }]).minutes = null;
    const p = await open();
    expect([labels(p), !!p.v.getByText('1 exercise')]).toEqual([['A, Name odd, 3 by 10, rest 1 minute'], true]);
    await openRow(p.v);
    expect(p.v.queryByTestId('builder-exercise-facts')).toBeNull();
  });

  it('every number of the page is kept and saved, the load too; the panel follows each step, and the row says it after Done', async () => {
    const p = await full();
    await openRow(p.v, 1);
    expect([line(p), p.v.getByTestId('builder-exercise-facts').props.children, sees(p)]).toEqual([SAVED, 'Chest \u00b7 Barbell', `Your client sees, B, Name ${BENCH}, 3 sets of 6, 155 pounds`]);
    await p.press('Increase sets', 1); await p.press('Decrease reps', 1); await typeOn(p.v, 'Load in pounds', '157.5', 1); await p.press('Increase rest', 1);
    await p.write('Pause for one count on the chest.', 1);
    expect(sees(p)).toBe(`Your client sees, B, Name ${BENCH}, 4 sets of 5, 157.5 pounds`);
    await leavePage(p);
    expect([isOpen(p), labels(p)[1]]).toEqual([false, `B, Name ${BENCH}, 4 by 5, 157.5 pounds, rest 2 minutes 15. Pause for one count on the chest.`]);
    await pass(5_000);
    expect(rows()[1]).toMatchObject({ sets: 4, reps: 5, w: 157.5, rest: 135, note: 'Pause for one count on the chest.' });
    await p.back();
    expect(labels(await open())[1]).toMatch(/4 by 5, 157\.5 pounds, rest 2 minutes 15\. Pause/);
  });
  it.each([['0', null], ['0.5', 0.5], ['9999', 2000], ['', null]])('a load typed as "%s" is saved as %s', async (text, saved) => {
    const p = await full();
    await typeOn(p.v, 'Load in pounds', text, 1); await pass(5_000);
    expect(rows()[1].w).toBe(saved);
  });
  it.each([10, 20, 40])('a rest of %d seconds is typed, and kept by a tap on Done while its box is in use: the row says it, and it is saved', async (seconds) => {
    const p = await full();
    await typeOn(p.v, 'Rest (s)', String(seconds), 1);
    await leavePage(p);
    expect([isOpen(p), rowsOf(p.v)[1].numbers]).toEqual([false, `3 \u00d7 6 \u00b7 155 lb \u00b7 rest 0:${seconds}`]);
    await pass(5_000);
    expect(rows().map((r) => r.rest)).toEqual([150, seconds, 0, 90, null]);
  });
  it('a rest that another phone changes while its box is in use stands in the box, and in the words after it', async () => {
    const p = await full();
    const box = async () => (await restBox(p.v, 1)).props.value;
    expect(await box()).toBe('120');
    mockEnv.world.other('w1', (all) => all.map((r) => (r.ex === BENCH ? { ...r, rest: 45 } : r)));
    await act(async () => { void mockEnv.client.invalidateQueries({ queryKey: ['workout-plans'] }); }); await pass(5_000);
    expect(await box()).toBe('45');
    await p.leaveBox('Rest in seconds');
    expect(onPage(p.v, 'Rest (s)').props.children).toBe('0:45');
  });
  it('Rounds go to every exercise of the superset, and to no other; numbers that differ stay until the number changes', async () => {
    const p = await full(FULL.map((r, i) => (i === 3 ? { ...r, sets: 5 } : r)));
    await openRow(p.v, 2);
    expect(onPage(p.v, 'Rounds').props.value).toBe('5');
    await p.press('Increase reps', 2); await pass(5_000);
    expect(rows().map((r) => r.sets)).toEqual([4, 3, 3, 5, 3]);
    await p.press('Increase rounds', 2); await pass(5_000);
    expect([rows().map((r) => r.sets), p.sets()]).toEqual([[4, 3, 6, 6, 3], ['4', '3', '6', '6', '3']]);
    expect(p.v.getByLabelText(/^C, .*Superset, 6 rounds$/)).toBeTruthy();
    await leavePage(p); await openRow(p.v, 3);
    expect(sees(p)).toMatch(/^Your client sees, C, /); // the second of a superset has the letter of its block too
  });

  it('an arrow moves an exercise inside its superset, and at its edge the whole superset; nothing is torn apart', async () => {
    const p = await full();
    await p.press('Move up', 3); await pass(5_000);
    expect(rows().map((r) => r.ex)).toEqual([SQUAT, BENCH, PUSH, PULL, PLANK]);
    await p.press('Move up', 2); await p.press('Move up', 1); await pass(5_000);
    expect(rows().map((r) => [r.ex, r.ss])).toEqual([[PUSH, 'g1'], [PULL, 'g1'], [SQUAT, null], [BENCH, null], [PLANK, null]]);
    expect([isOpen(p), isOff(p.v.getByTestId('move-up-0')), isOff(p.v.getByTestId('move-up-whole'))]).toEqual([false, true, true]);
    await p.press('Move down', 2); await pass(5_000);
    expect(rows().map((r) => r.ex)).toEqual([PUSH, PULL, BENCH, SQUAT, PLANK]);
    expect(labels(p).map((l) => l[0])).toEqual(['A', 'A', 'B', 'C', 'D']);
  });
  it('an arrow says the new place: of an exercise inside its superset, of the whole superset among the blocks', async () => {
    const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockClear();
    const places = () => say.mock.calls.flat().filter((words) => /, \d of \d$/.test(words));
    const p = await full();
    await p.press('Move up', 3); expect(places()).toEqual([`Name ${PUSH}, 1 of 2`]);
    await p.press('Move down', 2); expect(places()[1]).toBe(`Name ${PUSH}, 2 of 2`);
    await p.press('Move down', 3); expect(places()[2]).toBe(`Name ${PULL} + Name ${PUSH}, 4 of 4`);
  });
  it('Swap on an iPhone: while the search slides away the page stands on the exercise that was put in, and closes after it', async () => {
    const p = await full();
    const seen: unknown[] = [];
    await swapTo(p, FRONT, 0, () => seen.push(isOpen(p), sees(p)));
    expect([...seen, isOpen(p)]).toEqual([true, 'Your client sees, A, Front Squat, 4 sets of 5', false]);
  });
  it('Swap keeps the place, sets, reps, rest and superset; the load and the note go; the same exercise again changes nothing', async () => {
    const p = await full();
    await swapTo(p, SQUAT); await pass(5_000);
    expect([isOpen(p), mockEnv.world.log.length]).toEqual([false, 0]);
    await swapTo(p, FRONT); await pass(10_000);
    expect([isOpen(p), labels(p)[0]]).toEqual([false, 'A, Front Squat, 4 by 5, rest 2 minutes 30']);
    expect(rows().map((r) => r.ex)).toEqual([FRONT, BENCH, PULL, PUSH, PLANK]);
    expect(rows()[0]).toMatchObject({ sets: 4, reps: 5, rest: 150, w: null, note: null });
    await swapTo(p, 'odd', 2); await pass(10_000);
    expect(rows()[2]).toMatchObject({ ex: 'odd', reps: 8, rest: 0, ss: 'g1' });
    expect(labels(p).map((l) => l[0])).toEqual(['A', 'B', 'C', 'C', 'D']);
  });
  it('COACH-BUILDS: a row nobody touched takes the start of the exercise that comes in its place, and both go back in one Undo', async () => {
    const p = await full([{ ex: 'seed:core-001', sets: 3, reps: 30, unit: 'seconds' }]);
    await swapTo(p, FRONT); await pass(10_000);
    expect([labels(p)[0], rows()[0]]).toEqual([expect.stringMatching(/^A, Front Squat, 3 by 8/), expect.objectContaining({ sets: 3, reps: 8, unit: 'reps' })]);
    await p.press('Undo last change'); await pass(5_000);
    expect(rows()[0]).toMatchObject({ ex: 'seed:core-001', reps: 30, unit: 'seconds' });
  });
  it.each([['a saved workout', undefined, 'Remove from this workout'], ['a day of a program', 'prog-1', 'Remove from this day']])('%s: "%s" words its button, the page closes, Undo brings it back with its note', async (_, program, words) => {
    mockEnv.world.plan('w1', FULL).program = program;
    const p = await open();
    await openRow(p.v);
    expect(p.v.getByText(words)).toBeTruthy();
    await p.press('Remove exercise');
    expect([isOpen(p), p.count()]).toEqual([false, 4]);
    await pass(5_000); await p.press('Undo last change'); await pass(5_000);
    expect(labels(p)[0]).toMatch(/^A, .*, 4 by 5, 185 pounds, rest 2 minutes 30\. Pause one second/);
  });
  it('the last exercise may go; the workout then says that it has none', async () => {
    const p = await full([{}]);
    await p.press('Remove exercise');
    expect([isOpen(p), !!p.v.getByText(/^No exercises yet\./)]).toEqual([false, true]);
  });

  it('"Saved as you change it." stands only while it is true; else the words of the pill, which can be tapped as there', async () => {
    const p = await full();
    await openRow(p.v); expect(line(p)).toBe(SAVED);
    await p.press('Increase sets'); expect(line(p)).toBe(SAVED);
    await net(false); await p.press('Increase sets'); await pass(2_000);
    expect(p.pill()).toMatch(/^Offline/);
    expect([line(p), p.v.queryByText(SAVED)]).toEqual([`Workout w1, ${p.pill()}`, null]);
    await net(true); await pass(10_000);
    expect([line(p), rows()[0].sets]).toEqual([SAVED, 6]);
    mockEnv.world.failPatch = [403]; await p.press('Increase sets'); await pass(2_000);
    expect(line(p)).toMatch(/^Workout w1, Not saved/);
    await act(async () => { await fireEvent.press(p.v.getByTestId('builder-exercise-call')); }); await pass(5_000);
    expect([line(p), rows()[0].sets]).toEqual([SAVED, 7]);
  });
  it('a phone that is offline before anything is changed does not say it either', async () => {
    const p = await full();
    await net(false); await openRow(p.v); await pass(500);
    expect(line(p)).toMatch(/^Workout w1, Offline/);
  });
  it('a new workout has no such line; two exercises, one changed on its page, are both saved with load and note', async () => {
    const p = await open('new');
    mockEnv.world.failName = ['drop', 'drop']; // its first save does not arrive, so it is still a new one
    await p.add(SQUAT); await pass(1_000); await p.add(BENCH); await pass(1_000); await openRow(p.v, 1);
    expect([line(p), !!within(p.v.getByTestId('builder-exercise')).getByText('New workout')]).toEqual([undefined, true]);
    await typeOn(p.v, 'Load in pounds', '155', 1); await p.write('Elbows tucked', 1); await leavePage(p);
    await p.name('Leg day'); await p.save(); await untilEnded(p);
    expect(mockEnv.world.plans.get('made-1')!.live.map((r) => [r.ex, r.w, r.note])).toEqual([[SQUAT, null, null], [BENCH, 155, 'Elbows tucked']]);
  });
  it('Undo does not start under an open page, nor does a page open while Undo runs', async () => {
    const p = await full();
    await p.press('Increase sets'); await pass(5_000);
    const off = () => ['Sets', 'Increase sets', 'Swap exercise', 'Remove exercise'].map((n) => isOff(onPage(p.v, n)));
    mockEnv.world.delay = { get: 300, patch: 400 };
    // BUILDER-TOP-M (LS C2 of #1240): of two taps in one moment the first counts.
    const undo = () => act(async () => { await fireEvent.press(p.v.getByLabelText('Undo last change')); });
    await undo(); await pass(5_000);
    expect([line(p), off(), rows()[0].sets]).toEqual([SAVED, Array(4).fill(false), 5]);
    await leavePage(p); await undo(); await pass(100);
    await act(async () => { await fireEvent.press(p.v.getByTestId('row-0-header')); });
    expect([p.pill(), isOpen(p)]).toEqual(['Working', false]);
    await pass(5_000);
    expect([isOpen(p), rows()[0].sets]).toEqual([false, 4]);
    await openRow(p.v);
    expect([line(p), off()]).toEqual([SAVED, Array(4).fill(false)]);
  });

  it('a row that is gone closes its page, and no other exercise takes its place', async () => {
    const p = await full();
    await openRow(p.v, 1);
    mockEnv.world.other('w1', (all) => all.filter((r) => r.ex !== BENCH));
    await act(async () => { void mockEnv.client.invalidateQueries({ queryKey: ['workout-plans'] }); }); await pass(5_000);
    expect([isOpen(p), p.count()]).toEqual([false, 4]);
  });
  it('an added exercise gets its id while its page is open: the page stays, and the next change goes to that id', async () => {
    const p = await full([{ ex: SQUAT }]);
    await p.add(BENCH); await p.press('Increase sets', 1); await pass(5_000);
    const { id } = rows()[1];
    await p.press('Increase sets', 1); await pass(5_000);
    expect([isOpen(p), rows()[1].sets, mockEnv.world.log.at(-1)!.ops]).toEqual([true, 5, [expect.objectContaining({ op: 'upsert_exercise', row_id: id })]]);
  });
  it('the same exercise twice: only the one whose page is open is changed; of two taps on two rows the first counts', async () => {
    const p = await full([{ ex: BENCH }, { ex: BENCH }, { ex: SQUAT }]);
    const two = [1, 2].map((i) => p.v.getByTestId(`row-${i}-header`));
    await act(async () => { two.forEach((r) => void fireEvent.press(r)); }); await pass(100);
    expect(p.v.getByTestId('row-1-note').props.accessibilityLabel).toBe(`Note for Name ${BENCH}, exercise 2`);
    await p.press('Increase sets', 1); await pass(5_000);
    expect(rows().map((r) => r.sets)).toEqual([3, 4, 3]);
  });
  it('the example stands in the empty box of a run, and of no other exercise', async () => {
    const p = await full([{ ex: RUN }, { ex: BENCH }]);
    const example = async (i: number) => { await openRow(p.v, i); return p.v.getByTestId(`row-${i}-note`).props.placeholder; };
    expect([await example(0), await example(1)]).toEqual(['1 mile, easy pace', undefined]);
  });
  it('a copy for a client says whose panel it is, by the first name', async () => {
    mockEnv.params = { clientId: 'c1', clientName: 'Jordan Lee' };
    const p = await full();
    await openRow(p.v, 2);
    expect(sees(p)).toBe(`Jordan sees, C, Name ${PULL}, Superset \u00b7 3 rounds, 3 sets of 8`);
  });
});

it('a tablet, or Ask AI, changes the workout while the page to add from is open: the ticks stay, and they come after what is there then', async () => {
  mockEnv.world.plan('w1', [{}]);
  const p = await open();
  await openPicker(p.v);
  mockEnv.asked.set(exerciseById('squat')!.id, 'squat'); await tick(p.v, 'squat');
  mockEnv.world.other('w1', (rows) => [...rows, { ...rows[0], ex: 'plank' }]);
  await act(async () => { void mockEnv.client.invalidateQueries({ queryKey: ['workout-plans'] }); }); await pass(2_000);
  expect([p.count(), p.v.getByTestId('picker-add').props.accessibilityLabel]).toEqual([2, 'Add 1 exercise']);
  await act(async () => { await fireEvent.press(p.v.getByTestId('picker-add')); });
  await pass(5_000);
  expect(brief()).toEqual(['bench|3x10|60|', 'plank|3x10|60|', 'squat|3x8|90|']);
});
it('two exercises added at once are one step: Undo takes both out, Redo brings both back', async () => {
  mockEnv.world.plan('w1', [{}]);
  const p = await open();
  await openPicker(p.v);
  for (const id of ['squat', 'row']) { mockEnv.asked.set(exerciseById(id)!.id, id); await tick(p.v, id); }
  await act(async () => { await fireEvent.press(p.v.getByTestId('picker-add')); });
  await pass(5_000);
  const three = ['bench|3x10|60|', 'squat|3x8|90|', 'row|3x8|90|'];
  expect([p.count(), brief()]).toEqual([3, three]);
  await p.press('Undo last change'); await pass(5_000);
  expect([p.count(), brief()]).toEqual([1, ['bench|3x10|60|']]);
  await p.press('Redo change'); await pass(5_000);
  expect([p.count(), brief()]).toEqual([3, three]);
});

describe('a coach with an iPhone writes numbers between two clients (LO review of #1196, round 3)', () => {
  const ROWS: Partial<Ex>[] = [{ ex: 'squat', rest: 120 }, { ex: 'bench', sets: 3, reps: 6, w: 155, rest: 60 }, { ex: 'plank', reps: 45, unit: 'seconds', rest: 90 }, { ex: 'pull', rest: null }];
  const rests = () => mockEnv.world.plans.get('w1')!.live.map((r) => r.rest);
  /** An iPhone: only the command `focus` marks the old number, and only in a box that asks for it; the first key goes over what is marked. */
  const iphone = (p: Page) => {
    const spy = jest.spyOn(TextInput.prototype as unknown as { focus: () => void }, 'focus').mockClear();
    const told = () => spy.mock.contexts.filter((c) => (c as any).props.accessibilityLabel === 'Rest in seconds').length;
    let [inUse, marked] = ['', false];
    const there = (label: string) => within(p.v.getByTestId('builder-exercise')).queryByLabelText(label);
    const take = async (label: string, mark: boolean) => {
      const was = inUse; inUse = label; marked = mark;
      if (was && was !== label && there(was)) await act(async () => { await fireEvent(there(was)!, 'blur'); });
    };
    return {
      told, box: () => there(inUse)!,
      tapRest: async () => {
        const before = told();
        await act(async () => { await fireEvent.press(there('Rest, ') ?? within(p.v.getByTestId('builder-exercise')).getByLabelText(/^Rest, /)); });
        await take('Rest in seconds', told() === before + 1 && there('Rest in seconds')!.props.selectTextOnFocus === true);
      },
      tapBox: (label: string) => take(label, there(label)!.props.selectTextOnFocus === true),
      type: async (keys: string, wait = 0) => {
        for (const key of keys) {
          const { value, maxLength } = there(inUse)!.props;
          const text = marked ? key : `${value}${key}`;
          marked = false;
          if (text.length <= maxLength) await act(async () => { await fireEvent.changeText(there(inUse)!, text); });
          if (wait) await pass(wait);
        }
      },
      elsewhere: () => act(async () => { const was = inUse; inUse = ''; await fireEvent(there(was)!, 'blur'); }),
      gone: () => { inUse = ''; },
      label: () => ['Rest', 'Rest (s)'].filter((w) => within(p.v.getByTestId('builder-exercise')).queryAllByText(w).length),
    };
  };
  const words = (p: Page) => within(p.v.getByTestId('builder-exercise')).getByLabelText(/^Rest, /).props.children;

  it('20, then 10, then 130, then 45, each left another way: the line, the row, the server and the workout opened again say the same', async () => {
    mockEnv.world.plan('w1', ROWS);
    let p = await open();
    const t = iphone(p);
    await openRow(p.v, 0);
    expect(t.label()).toEqual(['Rest']);
    await t.tapRest();
    expect([t.label(), t.box().props.value, t.told()]).toEqual([['Rest (s)'], '120', 1]);
    await t.type('20'); await t.elsewhere();
    expect([words(p), t.label()]).toEqual(['0:20', ['Rest']]);
    await openRow(p.v, 1); t.gone();
    await t.tapRest(); await t.type('10');
    expect(t.box().props.value).toBe('10');
    await closeRow(p.v); t.gone(); // Done, with the box in use
    await openRow(p.v, 2);
    await t.tapRest(); await t.type('130'); await t.tapBox('Load in pounds');
    expect([words(p), t.label()]).toEqual(['2:10', ['Rest']]);
    await t.type('40');
    await openRow(p.v, 3); t.gone();
    await t.tapRest(); await t.type('45'); await t.elsewhere();
    await closeRow(p.v);
    expect(t.told()).toBe(4);
    const said = ['rest 0:20', 'rest 0:10', 'rest 2:10', 'rest 0:45'];
    expect(rowsOf(p.v).map((r) => /rest \S+/.exec(r.numbers)?.[0])).toEqual(said);
    await pass(8_000);
    expect(rests()).toEqual([20, 10, 130, 45]);
    await p.back(); await pass(2_000);
    p = await open('w1', 10_000);
    expect(rowsOf(p.v).map((r) => /rest \S+/.exec(r.numbers)?.[0])).toEqual(said);
  });
  it.each([180, 2_500])('three slow digits with a save of %d ms under way between them: marked once, never again under the thumb', async (patch) => {
    mockEnv.world.plan('w1', ROWS);
    const p = await open();
    mockEnv.world.delay = { patch, get: 400 };
    const t = iphone(p);
    await openRow(p.v, 0);
    await t.tapRest(); await t.type('130', 3_500);
    expect([t.told(), t.box().props.value, t.label()]).toEqual([1, '130', ['Rest (s)']]);
    await t.elsewhere(); await pass(10_000);
    expect([words(p), rests()[0], t.told()]).toEqual(['2:10', 130, 1]);
  });
  it('a look into the box and out again sends nothing; the next tap marks the number once more; plus goes on from what is typed', async () => {
    mockEnv.world.plan('w1', ROWS);
    const p = await open();
    const t = iphone(p);
    await openRow(p.v, 0);
    const asked = mockEnv.world.asked;
    await t.tapRest(); await t.elsewhere(); await pass(5_000);
    expect([mockEnv.world.asked - asked, words(p), rests()[0]]).toEqual([0, '2:00', 120]);
    await t.tapRest(); await t.type('30');
    await p.press('Increase rest', 0);
    expect([t.told(), t.box().props.value]).toEqual([2, '45']);
    await t.elsewhere(); await pass(5_000);
    expect([words(p), rests()[0]]).toEqual(['0:45', 45]);
  });
  it('Sets and Reps are typed over like Rest and Load: 4 on 3 sets is 4, 8 on 6 reps is 8', async () => {
    mockEnv.world.plan('w1', ROWS);
    const p = await open();
    const t = iphone(p);
    await openRow(p.v, 1);
    await t.tapRest(); await t.type('20');
    await t.tapBox('Load in pounds'); await t.type('60');
    await t.tapBox('Sets'); await t.type('4');
    await t.tapBox('Reps'); await t.type('8');
    await t.elsewhere(); await pass(8_000);
    expect(mockEnv.world.plans.get('w1')!.live[1]).toMatchObject({ rest: 20, w: 60, sets: 4, reps: 8 });
  });
});

/** BUILDER-TOP-M, LS C1 of growth-project-mobile#1240: the second sentence over "Add exercise" is a promise, and stands only while it is kept. */
describe('without a connection the line over "Add exercise" promises only what is true', () => {
  const said = (p: Page) => p.v.queryByTestId('builder-add-line')?.props.children as string | undefined;
  const [WHOLE, FIRST] = ['Adding exercises needs a connection. Changes to sets, reps and load still save.', 'Adding exercises needs a connection.'];
  beforeEach(() => { mockEnv.world.plan('w1', [{}, { ex: 'plank' }]); });
  it('a workout that saves itself: both sentences', async () => {
    const p = await open();
    await net(false);
    expect(said(p)).toBe(WHOLE);
  });
  it('Undo has no answer, so editing is paused: the first sentence alone, and both again once it is settled', async () => {
    const p = await open();
    await p.press('Increase sets', 0); await closeRow(p.v); await pass(6_000);
    await net(false);
    await p.press('Undo last change'); await pass(30_000);
    expect([!!p.v.queryByText('Check again'), p.field('Plan name').props.editable, said(p)]).toEqual([true, false, FIRST]);
    await net(true); await p.press('Check again'); await pass(10_000);
    await net(false);
    expect([p.field('Plan name').props.editable, said(p)]).toEqual([true, WHOLE]);
  });
  it('a workout that the coach may not change (403): the first sentence alone, under the words that say why', async () => {
    const p = await open();
    mockEnv.world.failPatch = [403];
    await p.press('Increase sets', 0); await closeRow(p.v); await pass(6_000);
    await net(false); await pass(1_000);
    expect([!!p.v.queryByTestId('mwb-autosave-refusal'), said(p)]).toEqual([true, FIRST]);
  });
  it('a workout that has not loaded: the first sentence alone', async () => {
    await net(false);
    const p = await open('w1', 20_000);
    expect([!!p.v.queryByTestId('mwb-plan-loading'), said(p)]).toEqual([true, FIRST]);
  });
});
