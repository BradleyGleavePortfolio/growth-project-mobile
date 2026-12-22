/**
 * ROW-NOTE-M, fix round 2: what the coach last saw and did is what the client gets, on any line. The cases of the two
 * round 2 audits are here, each once, and the cases of the round's own parts; those of round 3 too.
 *
 * The real builder page, its real autosave and query cache, and one stand-in server that holds several workouts: the lock is
 * checked first, every save gives every row a new id, an id that is gone is a 400, reps under 1 are a 400, and every answer
 * takes a moment.
 */
import React from 'react';
import { Alert, AppState } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { queryClient as appClient } from '../../../services/queryClient';
import { autosaveMirrorKey } from '../../../storage/autosaveMirror';
import { authEvents } from '../../../utils/authEvents';
import CoachWorkoutBuilderScreen from '../CoachWorkoutBuilderScreen';

jest.mock('../../../services/api', () => {
  const w = () => mockEnv.world;
  return { __esModule: true, default: { get: (u: string) => w().get(u), patch: (u: string, b: unknown) => w().patch(u, b), put: (u: string, b: unknown) => w().put(u, b), post: (u: string, b: unknown) => w().post(u, b) } };
});
jest.mock('../../../api/exerciseLibraryApi', () => ({
  exerciseLibraryApi: {
    getById: async (id: string) => ({ data: { id, name: `Name ${id}` } }),
    search: async () => ({ data: { items: [{ id: mockEnv.found, name: 'Found exercise', bodyPart: 'legs' }], nextCursor: null, total: 1 } }),
  },
}));
jest.mock('../../../api/aiBuilderApi', () => ({ ...jest.requireActual('../../../api/aiBuilderApi'), aiBuilderApi: { getStatus: async () => null } }));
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
  useRoute: () => { const e = mockEnv; e.draws += 1; return { name: 'B', params: { planId: e.planId } }; },
  useNavigation: () => ({
    goBack: () => { mockEnv.goBack += 1; }, replace: jest.fn(), navigate: jest.fn(),
    addListener: (_: string, f: () => void) => { const e = mockEnv; e.leave.add(f); return () => { e.leave.delete(f); }; },
  }),
}));

interface Ex {
  id: string; ex: string; sets: number; reps: number; unit: string; rest: number | null; w: number | null; ss: string | null; note: string | null;
}
interface PlanState { name: string; type: string; live: Ex[]; revs: { live: Ex[]; name: string; type: string }[]; gone?: boolean }
type Fail = 'drop' | 'dropAnswer' | number;

let serial = 0;
const uid = () => { serial += 1; return `10000000-0000-4000-8000-${serial.toString(16).padStart(12, '0')}`; };
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

class World {
  plans = new Map<string, PlanState>();
  up = true;
  delay = { patch: 180, get: 150 };
  failPatch: Fail[] = [];
  failGet: Fail[] = [];
  retryAfter?: string;
  log: { plan: string; ops: any[] }[] = [];
  codes: number[] = [];
  gets = 0;
  /** Every request for a save that left the phone, stored or not. */
  asked = 0;
  puts = 0;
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

  async get(url: string) {
    const id = /^\/workout-plans\/([^/]+)$/.exec(url)?.[1];
    if (!id) throw new Error(`stand-in has no ${url}`);
    if (!this.up) { await sleep(30); this.drop(); }
    this.gets += 1;
    const f = this.failGet.shift();
    await sleep(this.delay.get / 2);
    const p = this.plans.get(id);
    const body = p && {
      id, coach_id: 'coach-1', name: p.name, type: p.type, duration_estimate_minutes: 45, created_at: 'x', updated_at: 'x', archived_at: null,
      exercises: p.live.map((r, i) => ({
        id: r.id, workout_plan_id: id, exercise_external_id: r.ex, order: i + 1, sets: r.sets, reps_or_duration_seconds: r.reps, unit: r.unit,
        rest_seconds: r.rest, weight_lbs: r.w, superset_group_id: r.ss, notes: r.note,
      })),
    };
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
  async patch(url: string, body: any) {
    const id = /^\/workout-plans\/([^/]+)\/autosave$/.exec(url)?.[1];
    if (!id) {
      const q = this.plans.get(/plans\/([^/]+)/.exec(url)?.[1] ?? '');
      if (!this.up) { await sleep(30); this.drop(); }
      await sleep(this.delay.patch);
      if (q) { q.name = body.name ?? q.name; q.type = body.type ?? q.type; }
      return { data: { id: 'x' } };
    }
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
  async put(url: string, rows: any) {
    const id = /^\/workout-plans\/([^/]+)/.exec(url)![1];
    if (!this.up) { await sleep(30); this.drop(); }
    await sleep(this.delay.patch);
    const list = Array.isArray(rows) ? rows : rows.rows ?? rows.exercises;
    this.puts += 1;
    const p = this.plans.get(id)!;
    this.commit(p, list.map((r: any) => this.rowOf(r))); // the list route moves the head too (recordSavedRevision)
    return { data: [] };
  }
  async post(url: string, body: any) {
    const id = /^\/workout-plans\/([^/]+)\/undo$/.exec(url)?.[1];
    if (!id) return { data: { id: 'x' } };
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
  world: new World(), planId: 'w1', draws: 0, leave: new Set<() => void>(), net: new Set<(s: { isConnected: boolean }) => void>(),
  app: new Set<(s: string) => void>(), client: null as unknown as QueryClient, connected: true, goBack: 0, told: [] as string[],
};
const newClient = () => { mockEnv.client = new QueryClient({ defaultOptions: appClient.getDefaultOptions() }); };
async function boot() {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  mockEnv.leave.clear(); mockEnv.net.clear(); mockEnv.app.clear(); mockEnv.connected = true; mockEnv.planId = 'w1'; mockEnv.goBack = 0; mockEnv.told = [];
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
  mockEnv.planId = id;
  const v = await render(
    <SafeAreaInsetsContext.Provider value={{ top: 40, bottom: 30, left: 0, right: 0 }}>
      <QueryClientProvider client={mockEnv.client}><CoachWorkoutBuilderScreen /></QueryClientProvider>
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
    expect(brief()).toEqual(['plank|3x10|60|', 'bench|3x10|60|1 mile, easy pace']);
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
    expect(brief()).toEqual(['bench|3x10|60|1 mile, easy pace']);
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
    expect(!!p.v.queryByText('No exercises yet. Search below to add some.')).toBe(false);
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
    expect(mockEnv.net.size).toBe(1);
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
  it('the last of three tries is what waits, not one before it: an exercise added, taken out, a failed Save changes, the line back', async () => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    const p = await open();
    await p.write('x', 0); await pass(5_000);
    await net(false);
    await p.add('squat'); await pass(1_300);
    await p.press('Remove exercise', 2); await pass(300);
    await p.save(); await pass(10_000);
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

describe('Save changes', () => {
  const tablet = () => mockEnv.world.other('w1', (rows) => rows.map((r) => (r.ex === 'squat' ? { ...r, sets: 9, w: 95 } : r)));
  beforeEach(() => { mockEnv.world.plan('w1', [{}, { ex: 'plank' }, { ex: 'squat' }], 'Old name'); });

  it('keeps the sets a tablet gave the last exercise, also when nothing was typed here', async () => {
    const p = await open();
    tablet();
    await p.save(); await pass(1_500);
    expect([mockEnv.told, brief()?.[2]]).toEqual([['Plan saved'], 'squat|9x10|60|']);
    await p.back(); await pass(20_000);
    expect(mockEnv.world.plans.get('w1')?.live.map((r) => [r.sets, r.w])).toEqual([[3, null], [3, null], [9, 95]]);
  });
  it('and with a note typed here, the tablet\'s new name of the workout', async () => {
    const p = await open();
    await p.write(NOTE, 0); await pass(5_000);
    mockEnv.world.plans.get('w1')!.name = 'Name from the tablet';
    mockEnv.world.other('w1', (rows) => rows);
    await p.save(); await pass(1_500);
    await p.back(); await pass(20_000);
    expect([mockEnv.world.plans.get('w1')?.name, mockEnv.world.notes('w1')[0]]).toEqual(['Name from the tablet', NOTE]);
  });
  it('a second tap half a second later does not save again and does not close a second page', async () => {
    mockEnv.world.delay = { patch: 300, get: 1_000 };
    const p = await open();
    await p.press('Increase sets');
    await p.save(); await pass(500);
    await p.save(); await pass(8_000);
    expect([mockEnv.world.puts, mockEnv.told, mockEnv.goBack]).toEqual([1, ['Plan saved'], 1]);
  });
  it('two taps in one moment save once', async () => {
    const p = await open();
    await act(async () => { const button = p.v.getByTestId('builder-save'); void fireEvent.press(button); void fireEvent.press(button); });
    await pass(8_000);
    expect([mockEnv.world.puts, mockEnv.told, mockEnv.goBack]).toEqual([1, ['Plan saved'], 1]);
  });
  it('the button is busy from the tap on, and can be tapped again after a save that failed', async () => {
    mockEnv.world.delay = { patch: 300, get: 1_000 };
    const p = await open();
    mockEnv.world.up = false;
    await p.save(); await pass(100);
    expect(p.saveState()).toMatchObject({ busy: true, disabled: true });
    await pass(10_000);
    expect(mockEnv.told).toEqual(['Could not save workout']);
    expect(p.saveState()).toMatchObject({ busy: false, disabled: false });
  });
  it('the back arrow while it saves: the page under this one is not closed too', async () => {
    mockEnv.world.delay = { patch: 300, get: 1_000 };
    const p = await open();
    await p.write(NOTE, 0);
    await p.save(); await pass(500);
    await p.back(); await pass(20_000);
    expect(mockEnv.goBack).toBe(0);
    expect(mockEnv.world.notes('w1')).toEqual([NOTE, null, null]);
  });
});

// The first save of a visit is on its way, and will be answered 409, while Save changes is made ready.
describe('Save changes right after an exercise was added, as the first change of a visit: it is there once', () => {
  const start = async (get: number, patch: number) => {
    mockEnv.world.plan('w1', [{}, { ex: 'plank' }]);
    mockEnv.world.delay = { get, patch };
    const p = await open('w1', 4_000);
    await p.add('squat');
    return p;
  };
  const saveAndGo = async (p: Page) => {
    await p.save(); await pass(8_000);
    expect(mockEnv.told).toEqual(['Plan saved']);
    await p.back(); await pass(20_000);
  };
  const lines = [[80, 100], [150, 180], [300, 400], [700, 900], [1_200, 1_800]];
  const taps = [0, 100, 200, 300, 400, 500, 600, 700, 800, 1_000, 1_500, 2_000, 3_000];
  it.each(lines.flatMap(([get, patch]) => taps.map((tap) => [get, patch, tap])))('with a note, a read of %d ms and a save of %d ms, tapped %d ms later', async (get, patch, tap) => {
    const p = await start(get, patch);
    await p.write(NOTE, 2); await pass(tap);
    await saveAndGo(p);
    expect(brief()).toEqual(['bench|3x10|60|', 'plank|3x10|60|', `squat|3x10|60|${NOTE}`]);
  });
  const quick = [150, 300, 600].flatMap((line) => [0, 100, 200, 300, 400, 500, 600, 700].map((tap) => [line, line, tap]));
  it.each([...quick, [300, 400, 500], [300, 400, 600], [300, 400, 700]])('with no note, a read of %d ms and a save of %d ms, tapped %d ms later', async (get, patch, tap) => {
    const p = await start(get, patch);
    await pass(tap);
    await saveAndGo(p);
    expect(kinds()).toEqual(['bench', 'plank', 'squat']);
  });
  it('its note typed without a stop, tapped half a second after the last letter', async () => {
    const p = await start(300, 400);
    for (const words of ['1', '1 mile', '1 mile, easy', NOTE]) { await pass(500); await p.write(words, 2); }
    await pass(500);
    await saveAndGo(p);
    expect(brief()).toEqual(['bench|3x10|60|', 'plank|3x10|60|', `squat|3x10|60|${NOTE}`]);
  });
  it('two quick taps on its sets, tapped half a second after them', async () => {
    const p = await start(300, 400);
    await pass(500); await p.press('Increase sets', 2);
    await pass(400); await p.press('Increase sets', 2);
    await pass(500);
    await saveAndGo(p);
    expect(brief()).toEqual(['bench|3x10|60|', 'plank|3x10|60|', 'squat|5x10|60|']);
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
    // The read at opening, the one after the 409 and the one after the save: none more for the page that has closed.
    expect([mockEnv.world.asked - asked, mockEnv.world.gets - gets]).toEqual([2, 3]);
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
    expect(brief()).toEqual(['bench|3x10|60|', `squat|3x10|60|${NOTE}`, 'plank|3x10|60|']);
    const { asked, gets } = mockEnv.world;
    expect(asked).toBeLessThanOrEqual(4);
    await pass(10 * MIN);
    expect([mockEnv.world.asked, mockEnv.world.gets]).toEqual([asked, gets]);
    expect(mockEnv.net.size).toBe(0);
  });
});

describe('reps and seconds are never under 1', () => {
  it.each([['Reps', 'reps', 'reps'], ['Seconds', 'seconds', 'seconds']])('%s: the minus stops at 1, and the note is saved', async (label, spoken, unit) => {
    mockEnv.world.plan('w1', [{ reps: 2, unit }]);
    const p = await open();
    await p.press(`Decrease ${spoken}`);
    expect(p.field(label).props.value).toBe('1');
    expect(p.field(`Decrease ${spoken}`).props.accessibilityState).toEqual({ disabled: true });
    await p.press(`Decrease ${spoken}`);
    await p.write(NOTE); await pass(5_000);
    expect(brief()).toEqual([`bench|3x1|60|${NOTE}`]);
  });
  it.each([['Reps', 'reps', ''], ['Seconds', 'seconds', ''], ['Sets', 'reps', ''], ['Reps', 'reps', '0']])('%s (%s): the box with "%s" typed keeps it while the coach thinks, notes are saved, and it is 1 when the box is left', async (label, unit, typed) => {
    mockEnv.world.plan('w1', [{ unit }]);
    const p = await open();
    await p.put(label, typed);
    await p.write(NOTE); await pass(5_000);
    expect(p.field(label).props.value).toBe(typed);
    expect(brief()).toEqual([`bench|3x10|60|${NOTE}`]);
    await p.leaveBox(label); await pass(5_000);
    expect(p.field(label).props.value).toBe('1');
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
    expect([p.field('Reps').props.value, brief()]).toEqual(['10', ['bench|3x10|60|']]);
  });
});
