/**
 * ROW-NOTE-M, fix round 1: a coach writes a note, leaves, comes back, loses the line, and works while the plan is changed
 * somewhere else. What the coach typed is on the server and on the page, and no exercise goes that the coach did not take
 * out. The two audits' cases are here, each once.
 *
 * The real builder page, its real autosave and query cache, and one stand-in server with the rules of the backend's
 * workout-builder-autosave.service.ts: the lock is checked first (the first save of a visit is answered 409), every save
 * gives every row a new id, a save that names an old id is refused with 400, a reorder must name every live row, new rows
 * go to the end. Every answer takes a moment, and time moves in short steps, so the page is drawn as often as it would be.
 */
import React from 'react';
import { AppState, Dimensions } from 'react-native';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { queryClient as appQueryClient } from '../../../services/queryClient';
import { autosaveMirrorKey, clearAutosaveMirrorIfKey, readAutosaveMirror, writeAutosaveMirror } from '../../../storage/autosaveMirror';
import { builderRows } from '../../../testSupport/builderRows';
import CoachWorkoutBuilderScreen from '../CoachWorkoutBuilderScreen';

const { closeRow, noteBox, noteOn, openRow, pressOn, rowsOf } = builderRows({ act, fireEvent, within });

type Row = {
  id: string; exercise_external_id: string; order: number; sets: number; reps_or_duration_seconds: number;
  unit: string; weight_lbs: number | null; rest_seconds: number | null; superset_group_id: string | null; notes: string | null;
};
type Op = { op: string; row_id?: string; row_ids?: string[]; meta?: { name?: string; type?: string }; payload?: Partial<Row> };
type Body = { lock_token: string; base_revision_index: number; ops: Op[] };
/** What becomes of one request: answered, lost on the way there, lost on the way back, or refused with a status. */
type Fate = 'ok' | 'lost' | 'answerLost' | number;

class Server {
  rows: Row[] = [];
  name = 'Push day';
  type = 'strength';
  history: Row[][] = [];
  saves: Op[][] = [];
  refused: number[] = [];
  reads = 0;
  /** Milliseconds each answer takes. */
  lag = { save: 200, read: 200 };
  /** What becomes of the next requests, first in first out. */
  saveFates: Fate[] = [];
  readFates: Fate[] = [];
  retryAfter: string | undefined;
  online = true;
  private ids = 0;

  constructor(rows: Partial<Row>[]) {
    this.store(rows.map((r) => ({
      exercise_external_id: 'bench', sets: 3, reps_or_duration_seconds: 10, unit: 'reps', weight_lbs: null,
      rest_seconds: 60, superset_group_id: null, notes: null, ...r,
    }) as Row));
  }

  /** Every save writes new rows: none keeps its id. */
  store(rows: Row[]) {
    this.rows = rows.map((r, i) => {
      this.ids += 1;
      return { ...r, order: i + 1, id: `00000000-0000-4000-8000-${String(this.ids).padStart(12, '0')}` };
    });
    this.history.push(this.rows);
  }
  /** Ask AI on the program page, a tablet or a second phone changes the plan. */
  elsewhere(change: (rows: Row[]) => Row[]) { this.store(change(this.rows.map((r) => ({ ...r })))); }

  get head() { return this.history.length - 1; }
  get token() { return String(this.head + 1).padStart(16, 'a'); }
  get notes() { return this.rows.map((r) => r.notes); }
  get kinds() { return this.rows.map((r) => r.exercise_external_id); }
  get view() { return this.rows.map((r) => [r.exercise_external_id, r.notes, r.sets]); }

  private refuse(status: number, data: object = {}): never {
    this.refused.push(status);
    throw { isAxiosError: true, response: { status, data, headers: this.retryAfter ? { 'retry-after': this.retryAfter } : {} } };
  }
  private lose(): never { throw { isAxiosError: true, message: 'Network Error' }; }

  async get(url: string) {
    if (url !== '/workout-plans/plan-1') throw new Error(`no answer for ${url}`);
    if (!this.online) this.lose();
    this.reads += 1;
    const fate = this.readFates.shift() ?? 'ok';
    const plan = {
      id: 'plan-1', coach_id: 'c1', name: this.name, type: this.type, duration_estimate_minutes: 45, created_at: '',
      updated_at: '', archived_at: null, exercises: this.rows.map((r) => ({ ...r, workout_plan_id: 'plan-1' })),
    };
    await new Promise((r) => setTimeout(r, this.lag.read));
    if (typeof fate === 'number') this.refuse(fate);
    if (fate !== 'ok') this.lose();
    return { data: plan };
  }

  /** As axios: a cancelled request ends at once on the phone; what the server got, it still does. */
  patch(url: string, body: Body, cfg?: { signal?: AbortSignal }) {
    const cut = new Promise<never>((_, reject) => {
      cfg?.signal?.addEventListener('abort', () => reject({ isAxiosError: true, code: 'ERR_CANCELED' }));
    });
    const answer = this.save(url, body);
    answer.catch(() => undefined);
    return Promise.race([answer, cut]);
  }

  private async save(url: string, body: Body) {
    if (url !== '/workout-plans/plan-1/autosave') return { data: { id: 'plan-1' } };
    if (!this.online) this.lose();
    const fate = this.saveFates.shift() ?? 'ok';
    await new Promise((r) => setTimeout(r, this.lag.save / 2));
    if (fate === 'lost') this.lose();
    if (typeof fate === 'number') this.refuse(fate, { message: 'refused' });
    if (body.lock_token !== this.token) {
      await new Promise((r) => setTimeout(r, this.lag.save / 2));
      this.refuse(409, { code: 'autosave_lock_stale', error: 'autosave_lock_stale', head_revision_index: this.head, lock_token: this.token });
    }
    const live = new Map<string, Row>(this.rows.map((r) => [r.id, r]));
    const known = (id?: string) => (id && live.has(id) ? id : this.refuse(400, { message: `row_id ${id} is not a live row` }));
    let added = 0;
    for (const op of body.ops) {
      if (op.op === 'plan_meta') {
        this.name = op.meta?.name ?? this.name;
        this.type = op.meta?.type ?? this.type;
      } else if (op.op === 'remove_exercise') live.delete(known(op.row_id));
      else if (op.op === 'reorder') {
        const ids = (op.row_ids ?? []).map((id) => known(id));
        if (ids.length !== live.size || new Set(ids).size !== ids.length) this.refuse(400, { message: 'reorder must name every live row' });
        const next = ids.map((id) => [id, live.get(id) as Row] as const);
        live.clear();
        next.forEach(([id, row]) => live.set(id, row));
      } else if (op.row_id) live.set(known(op.row_id), { ...(live.get(op.row_id) as Row), ...op.payload } as Row);
      else {
        added += 1;
        live.set(`new-${added}`, { unit: 'reps', ...op.payload } as Row);
      }
    }
    this.saves.push(body.ops);
    this.store([...live.values()]);
    const data = { head_revision_index: this.head, lock_token: this.token, saved_at: '2026-12-22T00:00:00.000Z' };
    await new Promise((r) => setTimeout(r, this.lag.save / 2));
    if (fate === 'answerLost') this.lose();
    return { data };
  }

  /** Save changes: the whole list goes, and every row is new. */
  async put(_url: string, { rows }: { rows: Partial<Row>[] }) {
    await new Promise((r) => setTimeout(r, this.lag.save));
    this.store(rows.map((r) => ({ unit: 'reps', ...r, notes: r.notes ?? null, weight_lbs: r.weight_lbs ?? null, superset_group_id: r.superset_group_id ?? null }) as Row));
    return { data: this.rows };
  }

  async post(url: string, body: { to_revision_index?: number }) {
    if (url !== '/workout-plans/plan-1/undo') return { data: { id: 'plan-1' } };
    this.store(this.history[body.to_revision_index ?? 0]);
    return { data: { head_revision_index: this.head, lock_token: this.token } };
  }
}

let mockServer: Server;
jest.mock('../../../components/coach/workout-builder/BuilderExercisePage', () => jest.requireActual('../../../components/coach/workout-builder/BuilderExercisePageM7'));
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: {
    get: (...a: Parameters<Server['get']>) => mockServer.get(...a),
    patch: (...a: Parameters<Server['patch']>) => mockServer.patch(...a),
    put: (...a: Parameters<Server['put']>) => mockServer.put(...a),
    post: (...a: Parameters<Server['post']>) => mockServer.post(...a),
  },
}));
const NAMES: Record<string, string> = { bench: 'Bench Press', squat: 'Back Squat', plank: 'Plank' };
let mockNameLag = (_id: string) => 0;
jest.mock('../../../api/exerciseLibraryApi', () => ({
  exerciseLibraryApi: {
    getById: async (id: string) => {
      if (mockNameLag(id)) await new Promise((r) => setTimeout(r, mockNameLag(id)));
      return { data: { id, name: NAMES[id] ?? `Name ${id}` } };
    },
    search: () => Promise.resolve({ data: { items: [{ id: 'squat', name: 'Back Squat', bodyPart: 'legs' }], nextCursor: null, total: 1 } }),
  },
}));
jest.mock('../../../api/aiBuilderApi', () => ({
  ...jest.requireActual('../../../api/aiBuilderApi'),
  aiBuilderApi: { getStatus: () => Promise.resolve(null) },
}));
jest.mock('../../../config/featureFlags', () => ({ featureFlags: { mwbAutosave: true }, isFeatureEnabled: () => false }));
jest.mock('../../client/wearables/components/useReduceMotion', () => ({ __esModule: true, useReduceMotion: () => true }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
const mockLeave = new Set<() => void>();
const mockNet = new Set<(s: { isConnected: boolean }) => void>();
jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: {
    addEventListener: (f: (s: { isConnected: boolean }) => void) => { mockNet.add(f); return () => { mockNet.delete(f); }; },
    fetch: () => Promise.resolve({ isConnected: true }),
  },
}));
/** Every draw of the page asks for its route once. */
let mockDraws = 0;
jest.mock('@react-navigation/native', () => ({
  __esModule: true,
  useRoute: () => { mockDraws += 1; return { name: 'CoachWorkoutBuilder', params: { planId: 'plan-1' } }; },
  useNavigation: () => ({
    goBack: jest.fn(), replace: jest.fn(), navigate: jest.fn(),
    addListener: (_e: string, f: () => void) => { mockLeave.add(f); return () => { mockLeave.delete(f); }; },
  }),
}));

const WAIT_MS = 800;
const MINUTE = 60_000;
/**
 * Time goes by in short steps, each its own act, so the page is drawn as answers land (one long act draws it once, at the
 * end). The fake clock can throw when an interval ends while it turns; the time still left is then turned again.
 */
const tick = async (ms: number) => {
  const until = Date.now() + ms;
  for (let tries = 0; ;) {
    const left = until - Date.now();
    try {
      await act(async () => { await jest.advanceTimersByTimeAsync(Math.max(0, Math.min(left, left > 10_000 ? 500 : 25))); });
    } catch (err) {
      if (!String(err).includes('callAt') || tries > 20) throw err;
      tries += 1;
      continue;
    }
    if (until - Date.now() <= 0) return;
  }
};
/** The typing wait, and everything on its way after it. */
const settle = (ms = 5_000) => tick(WAIT_MS + ms);
/** The line goes, or comes back: the phone tells the app, as it does. */
const line = (online: boolean) => act(async () => { mockServer.online = online; mockNet.forEach((f) => f({ isConnected: online })); });

let client: QueryClient;
let appState = new Set<(s: string) => void>();
beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  mockLeave.clear();
  mockNet.clear();
  mockNameLag = () => 0;
  appState = new Set();
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_e: string, f: (s: string) => void) => {
    appState.add(f);
    return { remove: () => { appState.delete(f); } };
  }) as never);
  mockServer = new Server([{}, { exercise_external_id: 'plank' }]);
  client = new QueryClient({ defaultOptions: appQueryClient.getDefaultOptions() });
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  client.clear();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

async function openBuilder(wait = 20 + mockServer.lag.read) {
  const view = await render(
    <SafeAreaInsetsContext.Provider value={{ top: 47, bottom: 34, left: 0, right: 0 }}>
      <QueryClientProvider client={client}>
        <CoachWorkoutBuilderScreen />
      </QueryClientProvider>
    </SafeAreaInsetsContext.Provider>,
  );
  await tick(wait);
  return {
    ...view,
    box: (row = 0) => noteBox(view, row) as ReturnType<typeof view.getByTestId>,
    /** The notes as the page shows them, top to bottom. */
    shown: () => rowsOf(view).map((r) => r.note),
    type: (text: string, row = 0) => noteOn(view, text, row),
    press: (label: string, at = 0) => pressOn(view, label, at),
    rename: (text: string) => act(async () => { await fireEvent.changeText(view.getByLabelText('Plan name'), text); }),
    addSquat: async () => {
      await closeRow(view);
      await act(async () => { await fireEvent.changeText(view.getByLabelText('Search exercise catalog'), 'squat'); });
      await tick(400);
      await tick(1);
      await act(async () => { await fireEvent.press(view.getByText('Back Squat')); });
    },
    /** The back arrow: the page's own leave listener, then the page goes. */
    leave: async () => {
      await act(async () => { mockLeave.forEach((f) => f()); });
      await view.unmount();
    },
  };
}
/** The workout opened again, and a few quiet seconds. */
async function reopen() {
  const again = await openBuilder();
  await settle();
  return again;
}
/** The phone ends the app: what it had written down by then is all that is left, and nothing is kept of the workout. */
async function endApp(view: Awaited<ReturnType<typeof openBuilder>>) {
  const kept = await AsyncStorage.getItem(autosaveMirrorKey('plan-1'));
  const online = mockServer.online;
  mockServer.online = false; // what a page does on its way out does not happen when the app is ended
  await view.unmount();
  await tick(30_000);
  mockServer.online = online;
  if (kept) await AsyncStorage.setItem(autosaveMirrorKey('plan-1'), kept);
  client.clear();
  client = new QueryClient({ defaultOptions: appQueryClient.getDefaultOptions() });
}

const NOTE = '1 mile, easy pace';
const removals = () => mockServer.saves.flat().filter((op) => op.op === 'remove_exercise');
const reorders = () => mockServer.saves.flat().filter((op) => op.op === 'reorder');

describe('a workout opened again keeps its exercises', () => {
  it('a note, a pause, the back arrow, opened again 15 minutes later', async () => {
    const view = await openBuilder();
    await view.type(NOTE, 1);
    await settle();
    await view.leave();
    await tick(15 * MINUTE);
    const again = await reopen();
    expect(mockServer.view).toEqual([['bench', null, 3], ['plank', NOTE, 3]]);
    expect(again.shown()).toEqual(['', NOTE]);
  });

  it.each([0, 500])('a note, the back arrow after %d ms, opened again 15 minutes later', async (ms) => {
    const view = await openBuilder();
    await view.type(NOTE, 0);
    await tick(ms);
    await view.leave();
    await tick(15 * MINUTE);
    const again = await reopen();
    expect(mockServer.view).toEqual([['bench', NOTE, 3], ['plank', null, 3]]);
    expect(again.shown()).toEqual([NOTE, '']);
  });

  it('one tap on the plus of the sets, the back arrow at once, opened again 15 minutes later', async () => {
    const view = await openBuilder();
    await view.press('Increase sets', 0);
    await view.leave();
    await tick(15 * MINUTE);
    await reopen();
    expect(mockServer.view).toEqual([['bench', null, 4], ['plank', null, 3]]);
  });

  it('an exercise added and moved up, a minute, the back arrow, opened again 15 minutes later', async () => {
    const view = await openBuilder();
    await view.addSquat();
    await tick(500);
    await view.press('Move exercise up', 2);
    await settle(MINUTE);
    await view.leave();
    await tick(15 * MINUTE);
    await reopen();
    expect(mockServer.kinds).toEqual(['bench', 'squat', 'plank']);
  });

  it('a note with no line, the app ended, started again with nothing kept of the workout', async () => {
    const view = await openBuilder();
    await line(false);
    await view.type(NOTE, 0);
    await tick(10_000);
    await endApp(view);
    await line(true);
    const again = await reopen();
    expect(mockServer.view).toEqual([['bench', NOTE, 3], ['plank', null, 3]]);
    expect(again.shown()).toEqual([NOTE, '']);
  });

  it('a page whose plan never loads removes nothing, whatever the coach does on it', async () => {
    mockServer.readFates = Array(8).fill('lost');
    const view = await openBuilder();
    await view.rename('Leg day');
    await view.addSquat();
    await settle();
    await view.leave();
    await settle();
    mockServer.readFates = [];
    await reopen();
    expect(removals()).toEqual([]);
    expect(mockServer.kinds).toEqual(['bench', 'plank', 'squat']);
    expect(mockServer.name).toBe('Leg day');
  });
});

describe('what is typed is not lost by leaving', () => {
  it.each([0, 400, 801])('the first note of a visit, the back arrow %d ms after the last letter, is on the server', async (ms) => {
    const view = await openBuilder();
    await view.type(NOTE, 0);
    await tick(ms);
    await view.leave();
    await settle();
    expect(mockServer.notes).toEqual([NOTE, null]);
  });

  it('the same with the app put in the background and not opened again', async () => {
    const view = await openBuilder();
    await view.type(NOTE, 0);
    await act(async () => { appState.forEach((f) => f('background')); });
    await tick(2_000);
    expect(mockServer.notes).toEqual([NOTE, null]);
    expect(view.box().props.value).toBe(NOTE);
  });

  it.each([400, 900])('a later note, the back arrow after %d ms, is still there when the workout is opened again', async (ms) => {
    const view = await openBuilder();
    await view.type('1 mile', 0);
    await settle();
    await view.type(NOTE, 0);
    await tick(ms);
    await view.leave();
    await settle();
    expect(mockServer.notes).toEqual([NOTE, null]);
    const again = await reopen();
    expect(mockServer.notes).toEqual([NOTE, null]);
    expect(again.shown()).toEqual([NOTE, '']);
  });

  it('the page left just as the server has the new words: they are not put back to the old ones', async () => {
    const view = await openBuilder();
    await view.type('1 mile');
    await settle();
    await view.type(NOTE);
    for (let i = 0; i < 100 && mockServer.notes[0] !== NOTE; i += 1) await tick(25);
    await view.leave();
    await settle();
    const again = await reopen();
    expect(mockServer.notes).toEqual([NOTE, null]);
    expect(again.shown()).toEqual([NOTE, '']);
  });

  it('two notes typed with no line over a minute, the back arrow, opened again with the line back', async () => {
    const view = await openBuilder();
    await line(false);
    await view.type(NOTE, 0);
    await tick(30_000);
    await view.type('slow', 1);
    await tick(30_000);
    await view.leave();
    await settle();
    await line(true);
    const again = await reopen();
    expect(mockServer.notes).toEqual([NOTE, 'slow']);
    expect(again.shown()).toEqual([NOTE, 'slow']);
  });

  it('the same later in a visit: the page shows them, and the next change of an exercise does not wipe its note', async () => {
    const view = await openBuilder();
    await view.type('x', 0);
    await settle();
    await line(false);
    await view.type(NOTE, 0);
    await tick(30_000);
    await view.type('slow', 1);
    await tick(30_000);
    await view.leave();
    await settle();
    await line(true);
    const again = await reopen();
    const shown = again.shown();
    await again.press('Increase sets', 1);
    await settle();
    expect({ shown, saved: mockServer.view }).toEqual({ shown: [NOTE, 'slow'], saved: [['bench', NOTE, 3], ['plank', 'slow', 4]] });
  });

  it('two visits with no line, a note in each: both are saved when the workout is opened with one', async () => {
    const first = await openBuilder();
    await line(false);
    await first.type(NOTE, 0);
    await settle();
    await first.leave();
    await settle();
    const second = await openBuilder();
    await second.type('slow', 1);
    await settle();
    await second.leave();
    await settle();
    await line(true);
    const again = await reopen();
    expect(mockServer.notes).toEqual([NOTE, 'slow']);
    expect(again.shown()).toEqual([NOTE, 'slow']);
  });

  it('an exercise added, the back arrow at once, opened again a moment later: it is there once', async () => {
    mockServer.lag = { save: 600, read: 300 };
    const view = await openBuilder();
    await view.addSquat();
    await view.type(NOTE, 2);
    await view.leave();
    await tick(1_000);
    const again = await reopen();
    expect(mockServer.view).toEqual([['bench', null, 3], ['plank', null, 3], ['squat', NOTE, 3]]);
    expect(again.shown()).toEqual(['', '', NOTE]);
  });

  it('an exercise added and its save stored, the answer lost and the app ended: it is there once', async () => {
    const view = await openBuilder();
    await view.type('slow');
    await settle();
    mockServer.saveFates = ['answerLost'];
    await view.addSquat();
    await tick(WAIT_MS + 250);
    expect(mockServer.kinds).toEqual(['bench', 'plank', 'squat']);
    await endApp(view);
    const again = await reopen();
    expect(mockServer.kinds).toEqual(['bench', 'plank', 'squat']);
    expect(again.shown()).toEqual(['slow', '', '']);
  });

  it('Save changes right after an exercise was added, then the page goes: it is there once', async () => {
    const view = await openBuilder();
    await view.addSquat();
    await view.type(NOTE, 2);
    await act(async () => { await fireEvent.press(view.getByText('Save changes')); });
    await tick(500);
    await view.leave();
    await settle();
    expect(mockServer.view).toEqual([['bench', null, 3], ['plank', null, 3], ['squat', NOTE, 3]]);
  });
});

describe('what the phone writes down', () => {
  it('a finished save clears its own entry, never the newer one written in the same moment', async () => {
    const entry = (idempotencyKey: string) => ({
      version: 1 as const, planId: 'plan-1', idempotencyKey, queuedAtMs: 1,
      batch: { base_revision_index: 0, lock_token: '0'.repeat(16), ops: [], cause: 'autosave' as const },
    });
    await writeAutosaveMirror(entry('first'));
    await Promise.all([clearAutosaveMirrorIfKey('plan-1', 'first'), writeAutosaveMirror(entry('second'))]);
    expect((await readAutosaveMirror('plan-1'))?.idempotencyKey).toBe('second');
  });
});

describe('what was changed elsewhere stays', () => {
  it.each([
    ['by Ask AI on the program page a minute ago', 1],
    ['on a tablet six minutes ago', 6],
  ])('the plan was changed %s: the page shows it, and a note typed now does not put the old plan back', async (_who, minutes) => {
    const view = await openBuilder();
    await view.leave();
    mockServer.elsewhere((rows) => rows.map((r, i) => (i === 0 ? r : { ...r, sets: 5, notes: 'New since then' })));
    await tick(minutes * MINUTE);
    const again = await openBuilder();
    expect(again.shown()).toEqual(['', 'New since then']);
    await again.type('1 mile');
    await settle();
    expect(mockServer.view).toEqual([['bench', '1 mile', 3], ['plank', 'New since then', 5]]);
  });

  it('letters typed while the newer plan is still on its way are kept, and so is that plan', async () => {
    const view = await openBuilder();
    await view.leave();
    mockServer.elsewhere((rows) => rows.map((r) => ({ ...r, sets: 5 })));
    mockServer.lag.read = 1_500;
    const again = await openBuilder(100);
    await again.type(NOTE);
    await tick(900);
    expect(mockServer.refused).toEqual([]); // nothing is sent before the newest plan is on the page
    await settle();
    expect(mockServer.view).toEqual([['bench', NOTE, 5], ['plank', null, 5]]);
    expect(again.shown()).toEqual([NOTE, '']);
  });

  it('letters typed in the very moment the newer plan lands are kept', async () => {
    const view = await openBuilder();
    await view.leave();
    mockServer.elsewhere((rows) => rows.map((r) => ({ ...r, sets: 5 })));
    mockServer.lag.read = 1_000;
    const again = await openBuilder(100);
    await openRow(again);
    await act(async () => {
      await fireEvent.changeText(again.box(), NOTE);
      await jest.advanceTimersByTimeAsync(1_000);
    });
    expect(again.shown()).toEqual([NOTE, '']);
    await settle();
    expect(mockServer.view).toEqual([['bench', NOTE, 5], ['plank', null, 5]]);
  });

  it('the plan is read again for another reason while the page is open: the page shows it at once, under the letters typed since', async () => {
    const view = await openBuilder();
    mockServer.elsewhere((rows) => rows.map((r) => ({ ...r, sets: 5 })));
    await view.type(NOTE);
    void client.invalidateQueries({ queryKey: ['workout-plans', 'plan-1'] });
    await tick(300);
    expect(rowsOf(view).map((r) => r.sets)).toEqual(['5', '5']);
    expect(view.shown()).toEqual([NOTE, '']);
    expect(mockServer.saves).toEqual([]);
    await settle();
    expect(mockServer.view).toEqual([['bench', NOTE, 5], ['plank', null, 5]]);
  });

  it('a second phone changed another exercise during the visit: its change stays', async () => {
    const view = await openBuilder();
    await view.type('1 mile', 0);
    await settle();
    mockServer.elsewhere((rows) => rows.map((r, i) => (i === 1 ? { ...r, sets: 5 } : r)));
    await view.type(NOTE, 0);
    await settle();
    expect(mockServer.view).toEqual([['bench', NOTE, 3], ['plank', null, 5]]);
    expect(rowsOf(view)[1].sets).toBe('5');
  });

  it('a second phone changed the sets of the very exercise: both changes stay', async () => {
    const view = await openBuilder();
    await view.type('1 mile', 0);
    await settle();
    mockServer.elsewhere((rows) => rows.map((r, i) => (i === 0 ? { ...r, sets: 5 } : r)));
    await view.type(NOTE, 0);
    await settle();
    expect(mockServer.view).toEqual([['bench', NOTE, 5], ['plank', null, 3]]);
  });

  it('an exercise taken out elsewhere stays out, and one added elsewhere stays in', async () => {
    const view = await openBuilder();
    await view.type('1 mile', 0);
    await settle();
    mockServer.elsewhere((rows) => [rows[0], { ...rows[1], exercise_external_id: 'row' }]);
    await view.type(NOTE, 0);
    await settle();
    expect(mockServer.view).toEqual([['bench', NOTE, 3], ['row', null, 3]]);
    expect(view.shown()).toEqual([NOTE, '']);
    expect(removals()).toEqual([]);
    expect(reorders()).toEqual([]);
  });

  it('a note typed with no line is laid over what a tablet changed meanwhile', async () => {
    const view = await openBuilder();
    await line(false);
    await view.type(NOTE, 0);
    await settle();
    await view.leave();
    mockServer.elsewhere((rows) => rows.map((r) => ({ ...r, sets: 5, notes: r.exercise_external_id === 'plank' ? 'Hold' : r.notes })));
    await line(true);
    const again = await reopen();
    expect(mockServer.view).toEqual([['bench', NOTE, 5], ['plank', 'Hold', 5]]);
    expect(again.shown()).toEqual([NOTE, 'Hold']);
  });
});

describe('a change an older version of the app left on the phone, the steps alone', () => {
  const keep = (ops: Op[]) => AsyncStorage.setItem(autosaveMirrorKey('plan-1'), JSON.stringify({
    version: 1, planId: 'plan-1', idempotencyKey: 'old-1', queuedAtMs: 1,
    batch: { base_revision_index: 0, lock_token: '0'.repeat(16), ops, cause: 'autosave' },
  }));

  it('never takes an exercise out, and the new name and the added exercise are saved', async () => {
    const [bench, plank] = mockServer.rows;
    await keep([
      { op: 'plan_meta', meta: { name: 'Leg day' } },
      { op: 'upsert_exercise', payload: { exercise_external_id: 'squat', order: 1, sets: 4, reps_or_duration_seconds: 8, weight_lbs: null, rest_seconds: 60, superset_group_id: null, notes: null } },
      { op: 'remove_exercise', row_id: bench.id },
      { op: 'remove_exercise', row_id: plank.id },
    ]);
    const view = await reopen();
    expect(mockServer.kinds).toEqual(['bench', 'plank', 'squat']);
    expect(mockServer.name).toBe('Leg day');
    expect(view.shown()).toHaveLength(3);
  });

  it('that names rows which are gone, or makes no sense, does not stop the page or the next note', async () => {
    await keep([{ op: 'upsert_exercise', row_id: 'gone', payload: { exercise_external_id: 'bench', sets: 9 } }, { op: 'reorder', row_ids: ['gone'] }, { op: 'something' }]);
    const view = await reopen();
    await view.type(NOTE);
    await settle();
    expect(mockServer.view).toEqual([['bench', NOTE, 3], ['plank', null, 3]]);
  });
});

describe('one visit', () => {
  it('an exercise added as its first change can be taken out again, and a note after that is saved', async () => {
    const view = await openBuilder();
    await view.addSquat();
    await settle();
    await view.press('Remove exercise', 2);
    await settle();
    expect(mockServer.kinds).toEqual(['bench', 'plank']);
    await view.type(NOTE, 0);
    await settle();
    expect(mockServer.view).toEqual([['bench', NOTE, 3], ['plank', null, 3]]);
  });

  it('two exercises swapped first, swapped back later, and a note after it', async () => {
    const view = await openBuilder();
    await view.press('Move exercise up', 1);
    await settle();
    expect(mockServer.kinds).toEqual(['plank', 'bench']);
    await view.press('Move exercise up', 1);
    await settle();
    await view.type(NOTE, 0);
    await settle();
    expect(mockServer.view).toEqual([['bench', NOTE, 3], ['plank', null, 3]]);
  });

  it('on a slow line, a second change one second after the first: the next note is still saved', async () => {
    mockServer.lag = { save: 600, read: 400 };
    const view = await openBuilder();
    await view.type('1 mile');
    await tick(1_000);
    await view.type(NOTE);
    await settle();
    await view.type('Pause at the bottom', 1);
    await settle();
    expect(mockServer.notes).toEqual([NOTE, 'Pause at the bottom']);
  });

  it('an exercise added and moved up at once has its place on the server without another change', async () => {
    const view = await openBuilder();
    await view.addSquat();
    await tick(500);
    await view.press('Move exercise up', 2);
    await settle();
    expect(mockServer.kinds).toEqual(['bench', 'squat', 'plank']);
    expect(mockServer.refused).toEqual([409]);
  });

  it('and the same when the page is left at once', async () => {
    const view = await openBuilder();
    await view.addSquat();
    await view.press('Move exercise up', 2);
    await view.leave();
    await tick(10_000);
    expect(mockServer.kinds).toEqual(['bench', 'squat', 'plank']);
  });

  it('an exercise added and two others swapped within one save, and a note after it', async () => {
    const view = await openBuilder();
    await view.addSquat();
    await tick(500);
    await view.press('Move exercise up', 1);
    await settle();
    await view.type(NOTE, 0);
    await settle();
    expect(mockServer.view).toEqual([['plank', NOTE, 3], ['bench', null, 3], ['squat', null, 3]]);
    expect(mockServer.refused).toEqual([409]);
  });

  it('a new name, or a new type, as its first change is saved', async () => {
    const view = await openBuilder();
    await view.rename('Leg day');
    await settle();
    expect([mockServer.name, mockServer.type]).toEqual(['Leg day', 'strength']);
    await view.leave();
    const again = await openBuilder();
    await act(async () => { await fireEvent.press(again.getByText('Cardio')); });
    await settle();
    expect([mockServer.name, mockServer.type]).toEqual(['Leg day', 'cardio']);
  });

  it('a save refused with 429 is sent again by itself, after the wait the server names', async () => {
    const view = await openBuilder();
    await view.type('1 mile', 0);
    await settle();
    mockServer.saveFates = [429];
    mockServer.retryAfter = '90';
    await view.type(NOTE, 0);
    await tick(80_000);
    expect(mockServer.notes).toEqual(['1 mile', null]);
    await tick(15_000);
    expect(mockServer.notes).toEqual([NOTE, null]);
  });

  it('and after the usual pause when the server names none', async () => {
    const view = await openBuilder();
    mockServer.saveFates = [429];
    await view.type(NOTE, 0);
    await settle();
    expect(mockServer.notes).toEqual([NOTE, null]);
  });

  it('a save stored but its answer cut, three failed reads, the line back and the coach types on', async () => {
    const view = await openBuilder();
    await view.type('1', 0);
    await settle();
    mockServer.saveFates = ['answerLost'];
    mockServer.readFates = ['lost', 'lost', 'lost'];
    await view.type('1 mile', 0);
    await tick(30_000);
    await view.type(NOTE, 0);
    await settle();
    expect(mockServer.notes).toEqual([NOTE, null]);
    expect(mockServer.refused.filter((s) => s === 400)).toEqual([]);
  });

  it('a save refused for a row that is gone is compared with the newest plan once, and sent again', async () => {
    const view = await openBuilder();
    await view.type('1 mile', 0);
    await settle();
    mockServer.saveFates = [400];
    await view.type(NOTE, 0);
    await settle();
    expect(mockServer.notes).toEqual([NOTE, null]);
    mockServer.saveFates = Array(20).fill(400);
    await view.type('x', 0);
    await tick(MINUTE);
    expect(mockServer.saveFates.length).toBeGreaterThanOrEqual(17); // refused every time: it does not go round
  });
});

describe('the box', () => {
  it('is one line high at rest at the usual text size and at 1.3, and has no height that would cut a longer note', async () => {
    const size = Dimensions.get('window');
    for (const fontScale of [1, 1.3]) {
      jest.spyOn(Dimensions, 'get').mockReturnValue({ ...size, fontScale });
      const view = await openBuilder();
      await openRow(view);
      expect(view.box().props.style.flat(3).at(-1).minHeight).toBeCloseTo(26 * fontScale + 26); // one line of that size
      expect(view.box()).toHaveStyle({ textAlignVertical: 'top' });
      expect(view.box().props.style.flat().some((s: { height?: number }) => s && 'height' in s)).toBe(false);
      await view.unmount();
    }
    jest.spyOn(Dimensions, 'get').mockReturnValue({ ...size, fontScale: 2 });
    const view = await openBuilder();
    await openRow(view);
    expect(view.box().props.style.flat(3).at(-1).minHeight).toBeGreaterThan(52);
  });

  it('the same exercise twice: the spoken names have the rows\' numbers', async () => {
    mockServer = new Server([{}, { exercise_external_id: 'plank' }, {}]);
    const view = await openBuilder();
    const spoken: string[] = [];
    for (const i of [0, 1, 2]) { await openRow(view, i); spoken.push(view.box(i).props.accessibilityLabel); }
    expect(spoken).toEqual(['Note for Bench Press, exercise 1', 'Note for Plank', 'Note for Bench Press, exercise 3']);
  });

  it('until a name has loaded, the spoken name is the words above the box', async () => {
    mockNameLag = (id) => (id === 'plank' ? 5_000 : 0);
    const view = await openBuilder();
    await openRow(view, 0);
    expect(view.box().props.accessibilityLabel).toBe('Note for Bench Press');
    await openRow(view, 1);
    expect(view.box(1).props.accessibilityLabel).toBe('Note for the client');
    await tick(5_000);
    expect(view.box(1).props.accessibilityLabel).toBe('Note for Plank');
  });

  it('thirty names that arrive one by one draw the page once at most, and a letter draws it no more than a tap', async () => {
    mockServer = new Server(Array.from({ length: 30 }, (_, i) => ({ exercise_external_id: `ex-${i}` })));
    mockNameLag = (id) => 1_000 + 50 * Number(id.slice(3));
    const view = await openBuilder();
    await tick(500);
    await openRow(view, 29);
    const before = mockDraws;
    await tick(3_000);
    expect(view.box(29).props.accessibilityLabel).toBe('Note for Name ex-29');
    expect(mockDraws - before).toBeLessThanOrEqual(1);
    await settle();
    const count = async (change: () => Promise<unknown>) => {
      const from = mockDraws;
      await change();
      const at = mockDraws - from;
      await settle();
      return at;
    };
    await openRow(view, 3);
    const tap = await count(() => view.press('Increase sets', 3));
    expect(await count(() => view.type('1', 3))).toBeLessThanOrEqual(tap);
  });
});
