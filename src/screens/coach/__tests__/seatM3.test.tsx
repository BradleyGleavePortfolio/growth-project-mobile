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

jest.mock('../../../components/coach/workout-builder/BuilderExercisePage', () => jest.requireActual('../../../components/coach/workout-builder/BuilderExercisePageM3'));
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

const untilTold = async (max = 60_000) => { for (let t = 0; t < max && !mockEnv.told.length; t += 50) await pass(50); };
const isOff = (el: any) => el.props.editable === false || el.props.accessibilityState?.disabled === true;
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
  const swapTo = async (p: Page, id: string, i = 0) => {
    mockEnv.found = id;
    await openRow(p.v, i);
    await act(async () => { await fireEvent.press(onPage(p.v, 'Swap exercise')); });
    const sheet = within(p.v.getByTestId('exercise-find-sheet'));
    const { onDismiss } = p.v.getByTestId('exercise-find-sheet').props;
    await act(async () => { await fireEvent.changeText(sheet.getByLabelText('Search exercise catalog'), `find ${id}`); });
    await pass(450);
    await act(async () => { await fireEvent.press(sheet.getByText('Found Exercise')); });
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
    await p.put('Estimated duration in minutes', '');
    expect(p.v.getByText('5 exercises')).toBeTruthy();
    expect(['Edit exercise', 'Remove exercise', 'Move exercise up', 'Sets'].flatMap((l) => p.v.queryAllByLabelText(l))).toEqual([]);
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
    expect([isOpen(p), isOff(onPage(p.v, 'Move up'))]).toEqual([true, true]);
    await p.press('Move down', 2); await pass(5_000);
    expect(rows().map((r) => r.ex)).toEqual([PUSH, PULL, BENCH, SQUAT, PLANK]);
    expect(labels(p).map((l) => l[0])).toEqual(['A', 'A', 'B', 'C', 'D']);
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
    await p.add(SQUAT); await p.add(BENCH); await openRow(p.v, 1);
    expect([line(p), !!within(p.v.getByTestId('builder-exercise')).getByText('New workout')]).toEqual([undefined, true]);
    await typeOn(p.v, 'Load in pounds', '155', 1); await p.write('Elbows tucked', 1); await leavePage(p);
    await p.name('Leg day'); await p.save(); await untilTold();
    expect(mockEnv.world.plans.get('made-1')!.live.map((r) => [r.ex, r.w, r.note])).toEqual([[SQUAT, null, null], [BENCH, 155, 'Elbows tucked']]);
  });
  it('while Undo runs and while a save closes the boxes the page is off and says so', async () => {
    const p = await full();
    await p.press('Increase sets'); await pass(5_000);
    const off = () => ['Sets', 'Increase sets', 'Swap exercise', 'Move down', 'Remove exercise'].map((n) => isOff(onPage(p.v, n)));
    mockEnv.world.delay = { get: 300, patch: 400 };
    await p.press('Undo last change'); await pass(100);
    expect([line(p), off()]).toEqual(['Working', Array(5).fill(true)]);
    await pass(5_000);
    expect([isOpen(p), rows()[0].sets]).toEqual([false, 4]); // the plan of before is other rows: the page closes
    await openRow(p.v);
    expect([line(p), off()]).toEqual([SAVED, Array(5).fill(false)]);
    await p.save(); await pass(100);
    expect([line(p), off()]).toEqual(['Saving', Array(5).fill(true)]);
    await leavePage(p); // Done is never off
    expect(isOpen(p)).toBe(false);
    await untilTold();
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
