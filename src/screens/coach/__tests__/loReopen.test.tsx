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
  __esModule: true,
  usePreventRemove: jest.fn(),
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
      if (/^(Sets|Reps|Seconds)$/.test(l)) return typeOn(v, l, t, i);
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


// ─── Seat LO ────────────────────────────────────────────────────────────────
const say = (line: string) => process.stdout.write(`LOSAYS ${line}\n`);
const serverOf = (id: string) => { const q = mockEnv.world.plans.get(id)!; return JSON.stringify([q.name, q.live.map((r) => [String(r.sets), r.note ?? ''])]); };
const pageOf = (p: Page) => JSON.stringify([p.planName(), rowsOf(p.v).map((r) => [r.sets, r.note ?? ''])]);
/** Watches the page: each word of its line, and whether "Saved" ever stands beside something the server does not have. */
async function watch(p: Page, id: string, ms: number, step = 40) {
  const words: string[] = []; const lies: string[] = [];
  for (let at = 0; at < ms; at += step) {
    await pass(step);
    const word = p.pill();
    if (words[words.length - 1] !== word) words.push(word);
    if (/Saved/.test(word) && serverOf(id) !== pageOf(p)) lies.push(`${at}: page ${pageOf(p)} server ${serverOf(id)}`);
  }
  return { words, lies };
}
const all = ['bench|4x10|60|slow', 'plank|3x10|60|', 'squat|3x8|90|'];

describe('LO judge: a workout left and opened again at once on a slow line', () => {
  const lines = [[300, 4_000], [2_000, 4_000], [4_000, 1_500], [200, 20_000], [9_000, 9_000]];
  const goes = [[100, 50], [900, 50], [900, 2_500], [5_000, 50], [5_000, 3_000]];
  const visits = ['the first save of the visit', 'a later save of the visit'];
  it.each(visits.flatMap((visit) => lines.flatMap(([get, patch]) => goes.map(([stay, gap]) => [visit, get, patch, stay, gap] as const))))('%s, a read of %d ms, a save of %d ms, left after %d ms, open again %d ms later', async (visit, get, patch, stay, gap) => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }], 'Legs');
    let p = await open();
    if (visit.startsWith('a later')) { await p.put('Sets', '2', 1); await p.put('Sets', '3', 1); await p.name('Leg'); await pass(5_000); await p.name('Legs'); await pass(5_000); }
    mockEnv.world.delay = { get, patch };
    await p.write('slow', 0); await p.press('Increase sets', 0); await p.add('squat'); await p.name('Leg day');
    const [stored, asked] = [mockEnv.world.log.length, mockEnv.world.asked];
    await pass(stay); await p.back(); await pass(gap);
    p = await open('w1', 0);
    const seen = await watch(p, 'w1', 2 * MIN, 200);
    say(`${visit}|${get}/${patch}|${stay}/${gap}|stored ${mockEnv.world.log.length - stored} of ${mockEnv.world.asked - asked} sent|${seen.words.join(' > ')}`);
    expect([brief(), mockEnv.world.plans.get('w1')!.name, p.sets(), p.planName()]).toEqual([all, 'Leg day', ['4', '3', '3'], 'Leg day']);
    expect(seen.lies).toEqual([]);
    expect(seen.words.filter((w) => /elsewhere|Not saved|Unable/.test(w))).toEqual([]);
    expect(mockEnv.told).toEqual([]);
  });
  it('the two meet in the very same instant (the server names no head): what the page says, and whether it is saved', async () => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }], 'Legs');
    let p = await open();
    mockEnv.world.delay = { get: 300, patch: 2_000 };
    await p.press('Increase sets', 0); await pass(4_000); // its real save is on its way
    await p.back(); await pass(50);
    mockEnv.world.failPatch = [undefined, 409];
    p = await open('w1', 0);
    const seen = await watch(p, 'w1', MIN, 200);
    say(`same instant|${seen.words.join(' > ')}|${brief().join()}`);
    expect([brief()[0], p.sets()[0]]).toEqual(['bench|4x10|60|', '4']);
  });
});

describe('LO: the way home', () => {
  it.each(['a name first', 'an exercise first', 'nothing but an exercise'])('a new workout, %s: slow, failed, failed again, then through; the app ended and opened again', async (first) => {
    mockEnv.world.delay = { get: 300, patch: 4_000 };
    mockEnv.world.failName = ['drop']; mockEnv.world.failList = [500, 'dropAnswer'];
    const p = await open('new');
    if (first === 'a name first') await p.name('Push day');
    await p.add('bench');
    const words = new Set<string>();
    const look = async (ms: number) => { for (let at = 0; at < ms; at += 200) { await pass(200); words.add(p.pill() || String(p.v.queryByText(/^(Not saved yet|Saving|Saved)$/)?.props.children)); } };
    await look(6_000);
    expect([!!p.v.queryByText(NOT_YET), mockEnv.replaced]).toEqual([true, []]);
    if (first === 'an exercise first') await p.name('Push day');
    await p.put('Sets', '5', 0); await closeRow(p.v);
    await p.save(); await look(14_000); // made, its list refused
    expect([!!p.v.queryByText(NOT_YET), mockEnv.replaced]).toEqual([true, []]);
    await p.write('slow', 0); await closeRow(p.v);
    await p.add('squat'); await look(14_000); // stored, the answer lost
    expect([!!p.v.queryByText(NOT_YET), mockEnv.replaced, p.count()]).toEqual([true, [], 2]);
    await p.press('Increase sets', 1); await closeRow(p.v);
    await p.save(); await look(14_000);
    const name = first === 'nothing but an exercise' ? 'New workout' : 'Push day';
    say(`home|${first}|${[...words].join(' > ')}`);
    expect([mockEnv.replaced.length, mockEnv.world.made.size, mockEnv.world.plans.get('made-1')!.name, mockEnv.world.brief('made-1'), mockEnv.told]).toEqual([1, 1, name, ['bench|5x8|90|slow', 'squat|4x8|90|'], []]);
    expect([...words].filter((w) => /Saved/.test(w))).toEqual([]);
    await endApp(p);
    const again = await open('made-1');
    expect([again.sets(), again.planName(), again.pill()]).toEqual([['5', '4'], name, 'Saved']);
  });
  it('the saved workout in a tunnel, the app ended and opened again there with what the phone keeps, changed once more, ended again; then a line', async () => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }], 'Legs');
    let p = await open();
    const plan = mockEnv.client.getQueryData(['workout-plans', 'w1']);
    await net(false);
    await p.press('Increase sets', 0); await p.name('Leg day'); await pass(1_500);
    const words: string[] = [];
    for (const [row, note] of [[1, 'slow'], [0, 'deep']] as const) {
      await endApp(p);
      mockEnv.client.setQueryData(['workout-plans', 'w1'], plan); // the phone keeps the plans it has read
      p = await open('w1', 600);
      expect([p.sets(), p.planName()]).toEqual([['4', '3'], 'Leg day']);
      words.push(p.pill());
      await p.write(note, row); await closeRow(p.v); await pass(1_500);
    }
    say(`tunnel|${words.join(' > ')}`);
    expect(words.filter((w) => !/Offline/.test(w))).toEqual([]);
    await net(true);
    const seen = await watch(p, 'w1', 20_000);
    expect([brief(), seen.lies, p.notes(), p.sets(), mockEnv.world.plans.get('w1')!.name]).toEqual([['bench|4x10|60|deep', 'plank|3x10|60|slow'], [], ['deep', 'slow'], ['4', '3'], 'Leg day']);
  });
  it('opened again with a kept change on a slow line: the word while the newest copy is read', async () => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }], 'Legs');
    let p = await open();
    await net(false);
    await p.press('Increase sets', 0); await pass(1_500); await p.back(); await pass(200);
    await act(async () => { mockEnv.connected = true; mockEnv.world.up = true; }); // the line is back, and nobody has said so to the closed page
    mockEnv.world.delay = { get: 6_000, patch: 500 };
    p = await open('w1', 0);
    const seen = await watch(p, 'w1', 30_000, 200);
    say(`kept, slow read|${seen.words.join(' > ')}`);
    expect([brief()[0], seen.lies]).toEqual(['bench|4x10|60|', []]);
  });
});
