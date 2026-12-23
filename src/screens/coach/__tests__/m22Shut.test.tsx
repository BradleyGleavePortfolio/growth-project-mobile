jest.mock('../../../components/coach/workout-builder/StepperField', () => jest.requireActual('../../../components/coach/workout-builder/StepperField.m22'));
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

describe('an older autosave is answered while Save changes is on its way', () => {
  // The case of LO round 4. Its three gaps of 700 ms are longer here: the refusal of a visit's first save takes the whole way back now.
  it.each([
    ['as the first change of a visit', 1_400, 800], ['as the first change of a visit', 1_800, 300], ['as the first change of a visit', 1_800, 1_200], ['as the first change of a visit', 2_200, 300],
    ['after a note was saved', 700, 300], ['after a note was saved', 1_400, 800],
  ])('%s, three exercises %d ms apart and the tap %d ms after the last, the autosave ten times slower than the rest: each is there once', async (when, gap, tap) => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    const p = await open();
    if (when === 'after a note was saved') { await p.write('one', 0); await pass(5_000); }
    mockEnv.world.delay = { get: 200, name: 200, list: 250, patch: 2_500 };
    for (const ex of ['squat', 'row', 'curl']) { await p.add(ex); await pass(ex === 'curl' ? tap : gap); }
    await saveAndClose(p); await pass(30_000);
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
    expect(brief()).toEqual(['bench|3x10|60|', 'plank|3x10|60|', 'squat|3x10|60|slow']);
  });
});

/** What stands on the page, and a control of it: a box that takes no letters, or a button that is off for a screen reader too. */
const shown = (p: Page) => ({
  name: p.planName(), minutes: p.field('Estimated duration in minutes').props.value, sets: p.sets(), notes: p.notes(),
  counts: ['Reps', 'Seconds'].map((l) => p.v.queryAllByLabelText(l).map((b) => b.props.value)), rest: p.v.queryAllByLabelText('Rest (s)').map((b) => b.props.value),
  rows: p.v.queryAllByText(/^\d+\. /).map((t) => [t.props.children].flat().join('')), type: p.v.getAllByRole('button', { selected: true })[0].props.accessibilityState,
  search: p.field('Search exercise catalog').props.value, sheet: !!p.v.queryByTestId('ai-builder-sheet'), undone: !!p.v.queryByText(/undone|again/i),
});
const isOff = (el: any) => el.props.editable === false || el.props.accessibilityState?.disabled === true;
const button = (name: string | RegExp, i = 0) => (p: Page) => p.v.getAllByRole('button', { name })[i];
const box = (name: string, i = 0) => (p: Page) => p.field(name, i);
const CONTROLS: [string, (p: Page) => any, string?][] = [
  ['the name', box('Plan name'), 'Late'], ['the duration', box('Estimated duration in minutes'), '20'], ['another type', button('Cardio')],
  ['the sets box', box('Sets'), '9'], ['the reps box', box('Reps'), '9'], ['the rest box', box('Rest (s)'), '9'], ['the note', (p) => p.v.getByTestId('row-0-note'), 'late'],
  ['plus', button('Increase sets')], ['minus', button('Decrease rest')], ['Seconds', button('Seconds')], ['up', button('Move exercise up', 1)],
  ['down', button('Move exercise down', 0)], ['edit', button('Edit exercise')], ['the bin', button('Remove exercise')],
  ['the search box', box('Search exercise catalog'), 'late'], ['a found exercise', button(/Found exercise/)],
  ['Ask AI in the top', (p) => p.v.getByTestId('ai-header-button')], ['Ask AI at the bottom', (p) => p.v.getByTestId('ai-prompt-bar')],
  ['Undo', button('Undo last change')], ['Redo', button('Redo change')],
];
/** A saved workout with something to undo and to redo, or a new one; the search has an answer, and every control is on. */
const readyToSave = async (kind: string) => {
  mockEnv.ai = { state: 'on', create: true, edit: true, credits: { remaining_pct: 50, resets_at: null }, label: '' };
  mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
  const p = await open(kind === 'saved' ? 'w1' : 'new');
  if (kind === 'saved') {
    for (const words of ['one', 'two']) { await p.write(words, 0); await pass(5_000); }
    await p.press('Undo last change'); await pass(5_000);
  } else {
    await p.name('Leg day'); await p.add('bench'); await p.add('plank'); await p.write('one', 0);
  }
  await p.put('Search exercise catalog', 'find it'); await pass(500);
  mockEnv.world.delay = { get: 300, patch: 400 };
  return p;
};
const controlsOf = (kind: string) => CONTROLS.filter(([name]) => kind === 'saved' || !/^(Undo|Redo)$/.test(name));
const atRest = (kind: string) => mockEnv.world.brief(kind === 'saved' ? 'w1' : made()[0]);

describe('from the tap on Save changes or Create plan to the answer, nothing on the page changes', () => {
  it.each(['saved', 'new'].flatMap((kind) => controlsOf(kind).map(([name, find, words]) => [kind, name, find, words] as const)))('a %s workout: %s', async (kind, _, find, words) => {
    const p = await readyToSave(kind);
    expect(isOff(find(p))).toBe(false);
    const before = shown(p);
    await p.save(); await pass(100);
    expect(isOff(find(p))).toBe(true);
    await act(async () => { if (words) await fireEvent.changeText(find(p), words); else await fireEvent.press(find(p)); });
    await untilTold();
    expect([mockEnv.told, shown(p)]).toEqual([['Plan saved'], before]);
    expect(atRest(kind)).toEqual(['bench|3x10|60|one', 'plank|3x10|60|']);
  });
  it.each(['saved', 'new'])('a %s workout: a tap in the very moment of the save changes nothing', async (kind) => {
    const p = await readyToSave(kind);
    const before = shown(p);
    const [plus, bin, hit] = [button('Increase sets', 1)(p), button('Remove exercise')(p), button(/Found exercise/)(p)];
    await act(async () => { void fireEvent.press(p.v.getByTestId('builder-save')); [plus, bin, hit].forEach((el) => void fireEvent.press(el)); });
    await untilTold();
    expect([shown(p), atRest(kind)]).toEqual([before, ['bench|3x10|60|one', 'plank|3x10|60|']]);
  });
  it.each(['saved', 'new'])('a %s workout: nothing turns grey and nothing moves, only the button turns', async (kind) => {
    const p = await readyToSave(kind);
    const look = () => JSON.stringify(p.v.toJSON(), (key, value) => (value?.props?.testID === 'builder-save' || /^(accessibilityState|disabled|editable|focusable|onClick)$/.test(key) ? undefined : value))
      .replace(/Saving the workout for Ask AI/g, 'Ask AI to change this workout');
    const before = look();
    await p.save(); await pass(100);
    expect(p.saveState()).toEqual({ busy: true, disabled: true });
    expect(look()).toBe(before);
    await untilTold(); // no case ends in the middle of a save: it would go on in the next one
  });
  it.each(['saved', 'new'].flatMap((kind) => (['failName', 'failList'] as const).flatMap((which) => ([500, 400, 'drop'] as Fail[]).map((f) => [kind, which, f] as const))))('a %s workout, %s %s: everything is open again at once, with all that was typed', async (kind, which, f) => {
    const p = await readyToSave(kind);
    const before = shown(p);
    mockEnv.world[which] = [f];
    await p.save(); await pass(100);
    expect(isOff(p.v.getByTestId('row-0-note'))).toBe(true);
    await untilTold();
    expect([mockEnv.told, shown(p)]).toEqual([['Could not save workout'], before]);
    expect(controlsOf(kind).filter(([, find]) => isOff(find(p)))).toEqual([]);
    mockEnv.told = [];
    await p.write('three', 0); await saveAndClose(p); await pass(20_000);
    expect([mockEnv.told, atRest(kind)]).toEqual([['Plan saved'], ['bench|3x10|60|three', 'plank|3x10|60|']]);
  });
  it('a client\'s copy is not given to the client while it is being saved: it says that the last edit is still saving', async () => {
    mockEnv.params = { clientId: 'c1', clientName: 'Sam Lee' };
    mockEnv.world.plan('w1', [{}]);
    const p = await open();
    await p.save();
    await act(async () => { await fireEvent.press(p.v.getByTestId('client-copy-assign')); });
    await untilTold();
    expect([!!p.v.queryByText(/still saving/), made()]).toEqual([true, []]); // the stand-in would have made something of a request
  });
  it('the search did not load, and its Try again is tapped while it saves: it asks for nothing and does not move', async () => {
    const p = await readyToSave('saved');
    mockEnv.found = '';
    await p.put('Search exercise catalog', 'other words'); await pass(12_000);
    const retry = () => act(async () => { await fireEvent.press(p.v.getByTestId('exercise-search-error-retry')); });
    const { searches } = mockEnv;
    await p.save(); await pass(50); await retry(); await pass(50);
    expect([mockEnv.searches - searches, !!p.v.queryByTestId('exercise-search-error')]).toEqual([0, true]);
    await untilTold(); await retry(); await pass(50);
    expect(mockEnv.searches - searches).toBe(1);
    await pass(12_000); // that search has ended
  });
  // The ready cases of LS round 4. The box takes nothing after the tap; before, it took the note, and the save wrote the older one over it.
  it.each([[1_200, 1_800, 300], [1_200, 1_800, 1_300], [1_200, 1_800, 1_700], [1_200, 1_800, 2_100], [300, 400, 500]])('all saved before, a read of %d ms and a save of %d ms, a note typed %d ms after the tap: "Plan saved" is true of the page', async (get, patch, ms) => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    const p = await open();
    await p.write('one', 0); await pass(15_000);
    mockEnv.world.delay = { get, patch };
    await p.save(); await pass(ms);
    expect(mockEnv.told).toEqual([]); // still saving
    await p.write('two', 0);
    await untilTold();
    expect([mockEnv.told, p.notes(), mockEnv.world.notes('w1')]).toEqual([['Plan saved'], ['one', ''], ['one', null]]);
    await p.back(); await pass(30_000);
    expect(mockEnv.world.notes('w1')).toEqual(['one', null]);
  });
  it('all saved before, a slow line, an exercise tapped after the tap on Save changes: it is on neither side', async () => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    const p = await open();
    await p.write('one', 0); await pass(15_000);
    await p.put('Search exercise catalog', 'find squat'); await pass(450);
    mockEnv.world.delay = { get: 1_200, patch: 1_800 };
    await p.save(); await pass(1_300);
    await act(async () => { await fireEvent.press(p.v.getByText('Found exercise')); });
    await untilTold();
    expect([mockEnv.told, p.count(), kinds()]).toEqual([['Plan saved'], 2, ['bench', 'plank']]);
    await p.back(); await pass(30_000);
    expect(kinds()).toEqual(['bench', 'plank']);
  });
});

describe('the tap on the button while the keyboard is open', () => {
  /** A box is in use. It closes a moment after it is told to, and the phone first puts its last word right. */
  const typing = async (kind: string) => {
    const p = await readyToSave(kind);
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
    await untilTold();
    const id = kind === 'saved' ? 'w1' : made()[0];
    expect([p.notes(), p.planName(), mockEnv.world.notes(id), mockEnv.world.plans.get(id)?.name]).toEqual([['one', 'slow'], 'Leg day', ['one', 'slow'], 'Leg day']);
  });
  it.each(['saved', 'new'])('a %s workout: an emptied reps box is 1 when it closes, and 1 is saved', async (kind) => {
    const { p } = await typing(kind);
    await p.put('Reps', '', 1);
    await p.save(); await pass(50, 10);
    await p.leaveBox('Reps', 1);
    await untilTold();
    expect([p.reps(), atRest(kind)]).toEqual([['10', '1'], ['bench|3x10|60|one', 'plank|3x1|60|']]);
  });
  it('while the box closes no button changes anything', async () => {
    const { p } = await typing('saved');
    await p.save();
    expect(['Increase sets', 'Remove exercise', 'Move exercise down'].map((name) => isOff(button(name)(p)))).toEqual([true, true, true]);
    await p.press('Increase sets'); await close(p.v.getByTestId('row-0-note')); await untilTold();
    expect([p.sets(), atRest('saved')]).toEqual([['3', '3'], ['bench|3x10|60|one', 'plank|3x10|60|']]);
  });
  it.each(['saved', 'new'])('a %s workout: a letter the phone still sends once the boxes are shut is on neither side', async (kind) => {
    const p = await readyToSave(kind);
    const before = shown(p);
    await p.save(); await pass(50);
    for (const el of [box('Plan name')(p), box('Estimated duration in minutes')(p), box('Search exercise catalog')(p), p.v.getByTestId('row-0-note')]) await act(async () => { el.props.onChangeText('9'); });
    await untilTold();
    expect([shown(p), atRest(kind)]).toEqual([before, ['bench|3x10|60|one', 'plank|3x10|60|']]);
  });
  it.each(['saved', 'new'])('a %s workout, left in the very moment of the tap: it is saved all the same', async (kind) => {
    const p = await readyToSave(kind);
    await p.write('last', 1);
    await act(async () => { void fireEvent.press(p.v.getByTestId('builder-save')); void p.v.unmount(); });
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
