/**
 * Audit of m#1110 (ROW-NOTE-M), round 1, LS lens: cases that fail at the head 0f59383da.
 *
 * The real builder page, its real autosave and a stand-in server with the real one's rules (workout-builder-autosave
 * .service.ts on backend main): the first save of a visit is answered 409, every save gives every row a new id, a save
 * that names an old id is refused with 400, a reorder must name every live row, new rows go to the end.
 *
 * B1 to B3 block; the last group holds the smaller ones. The first case passes: it shows the stand-in server takes a save.
 */
import React from 'react';
import { AppState } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { queryClient as appQueryClient } from '../../../services/queryClient';
import { autosaveMirrorKey } from '../../../storage/autosaveMirror';
import CoachWorkoutBuilderScreen from '../CoachWorkoutBuilderScreen';

type Row = {
  id: string; exercise_external_id: string; order: number; sets: number; reps_or_duration_seconds: number;
  unit: string; weight_lbs: number | null; rest_seconds: number | null; superset_group_id: string | null; notes: string | null;
};
type Op = { op: string; row_id?: string; row_ids?: string[]; meta?: { name?: string; type?: string }; payload?: Partial<Row> };
type Fault = 'ok' | 'dead' | 'deadAfter' | number;

class Server {
  rows: Row[] = [];
  name = 'Push day';
  type = 'strength';
  history: Row[][] = [];
  saves: Op[][] = [];
  log: string[] = [];
  puts: Partial<Row>[][] = [];
  /** Milliseconds each answer takes. */
  lag = { save: 0, read: 0 };
  /** Scripted answers, first in first out; empty means "ok". */
  saveFaults: Fault[] = [];
  readFaults: Fault[] = [];
  online = true;
  private ids = 0;
  constructor(rows: Partial<Row>[]) {
    this.store(rows.map((r) => ({
      exercise_external_id: 'bench', sets: 3, reps_or_duration_seconds: 10, unit: 'reps', weight_lbs: null,
      rest_seconds: 60, superset_group_id: null, notes: null, ...r,
    }) as Row));
  }
  store(rows: Row[]) {
    this.rows = rows.map((r, i) => {
      this.ids += 1;
      return { ...r, order: i + 1, id: `00000000-0000-4000-8000-${String(this.ids).padStart(12, '0')}` };
    });
    this.history.push(this.rows);
  }
  get head() { return this.history.length - 1; }
  get token() { return String(this.head + 1).padStart(16, 'a'); }
  get notes() { return this.rows.map((r) => r.notes); }
  get view() { return this.rows.map((r) => [r.exercise_external_id, r.notes, r.sets]); }
  private no(status: number, data: object = {}): never { throw { isAxiosError: true, response: { status, data } }; }
  private dead(): never { throw { isAxiosError: true, message: 'Network Error' }; }
  async get(url: string) {
    if (url !== '/workout-plans/plan-1') throw new Error(`no answer for ${url}`);
    if (!this.online) { this.log.push('read:offline'); this.dead(); }
    const fault = this.readFaults.shift() ?? 'ok';
    const plan = this.plan();
    if (this.lag.read) await new Promise((r) => setTimeout(r, this.lag.read));
    this.log.push(`read:${fault}`);
    if (typeof fault === 'number') this.no(fault);
    if (fault !== 'ok') this.dead();
    return { data: plan };
  }
  plan() {
    return {
      id: 'plan-1', coach_id: 'c1', name: this.name, type: this.type, duration_estimate_minutes: 45, created_at: '',
      updated_at: '', archived_at: null, exercises: this.rows.map((r) => ({ ...r, workout_plan_id: 'plan-1' })),
    };
  }
  /** As axios: a cancelled request ends at once on the phone; what the server got, it still does. */
  patch(url: string, body: { lock_token: string; base_revision_index: number; ops: Op[] }, cfg?: { signal?: AbortSignal }) {
    const cut = new Promise<never>((_, reject) => {
      cfg?.signal?.addEventListener('abort', () => reject({ isAxiosError: true, code: 'ERR_CANCELED' }));
    });
    const answer = this.save(url, body);
    answer.catch(() => undefined);
    return Promise.race([answer, cut]);
  }
  private async save(url: string, body: { lock_token: string; base_revision_index: number; ops: Op[] }) {
    if (url !== '/workout-plans/plan-1/autosave') { this.log.push('patchPlan'); return { data: { id: 'plan-1' } }; }
    if (!this.online) { this.log.push('save:offline'); this.dead(); }
    const fault = this.saveFaults.shift() ?? 'ok';
    if (this.lag.save) await new Promise((r) => setTimeout(r, this.lag.save / 2));
    if (fault === 'dead') { this.log.push('save:dead'); this.dead(); }
    if (typeof fault === 'number') { this.log.push(`save:${fault}`); this.no(fault); }
    if (body.lock_token !== this.token) {
      this.log.push('save:409');
      this.no(409, { code: 'autosave_lock_stale', error: 'autosave_lock_stale', head_revision_index: this.head, lock_token: this.token });
    }
    const model = new Map<string, Row>(this.rows.map((r) => [r.id, r]));
    let synth = 0;
    for (const op of body.ops) {
      if (op.op === 'upsert_exercise') {
        if (op.payload?.notes && op.payload.notes.length > 500) { this.log.push('save:400'); this.no(400, { message: 'notes' }); }
        if (op.row_id) {
          if (!model.has(op.row_id)) { this.log.push('save:400'); this.no(400, { message: 'not a live row' }); }
          model.set(op.row_id, { ...(model.get(op.row_id) as Row), ...op.payload } as Row);
        } else { synth += 1; model.set(`__new_${synth}`, { unit: 'reps', ...op.payload } as Row); }
      } else if (op.op === 'remove_exercise') {
        if (!model.delete(op.row_id as string)) { this.log.push('save:400'); this.no(400, { message: 'not a live row' }); }
      } else if (op.op === 'reorder') {
        const ids = op.row_ids ?? [];
        if (ids.length !== model.size || !ids.every((i) => model.has(i)) || new Set(ids).size !== ids.length) {
          this.log.push('save:400'); this.no(400, { message: 'permutation' });
        }
        const next = ids.map((i) => [i, model.get(i) as Row] as const);
        const rest = [...model].filter(([i]) => !ids.includes(i));
        model.clear();
        next.push(...rest);
        next.forEach(([i, r]) => model.set(i, r));
      } else if (op.op === 'plan_meta') {
        if (op.meta?.name) this.name = op.meta.name;
        if (op.meta?.type) this.type = op.meta.type;
      }
    }
    if (Buffer.byteLength(JSON.stringify(body.ops), 'utf8') > 64 * 1024) { this.log.push('save:400big'); this.no(400, { message: 'too big' }); }
    this.saves.push(body.ops);
    this.store([...model.values()]);
    this.log.push(fault === 'deadAfter' ? 'save:okButCut' : 'save:ok');
    const data = { head_revision_index: this.head, lock_token: this.token, saved_at: '2026-12-22T00:00:00.000Z' };
    if (this.lag.save) await new Promise((r) => setTimeout(r, this.lag.save / 2));
    if (fault === 'deadAfter') this.dead();
    return { data };
  }
  async put(_url: string, rows: Partial<Row>[]) {
    this.puts.push(rows);
    this.store(rows.map((r) => ({ unit: 'reps', notes: null, ...r }) as Row));
    return { data: this.rows };
  }
  async post(url: string, body: { to_revision_index?: number }) {
    if (url === '/workout-plans/plan-1/undo') {
      this.store(this.history[body.to_revision_index ?? 0]);
      return { data: { head_revision_index: this.head, lock_token: this.token } };
    }
    return { data: { id: 'plan-1' } };
  }
}

let mockServer: Server;
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: {
    get: (...a: Parameters<Server['get']>) => mockServer.get(...a),
    patch: (...a: Parameters<Server['patch']>) => mockServer.patch(...a),
    put: (...a: Parameters<Server['put']>) => mockServer.put(...a),
    post: (...a: Parameters<Server['post']>) => mockServer.post(...a),
  },
}));
jest.mock('../../../api/exerciseLibraryApi', () => ({
  exerciseLibraryApi: {
    getById: (id: string) => Promise.resolve({ data: { id, name: ({ bench: 'Bench Press', squat: 'Back Squat', plank: 'Plank' } as Record<string, string>)[id] ?? `Name ${id}` } }),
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
/** The line goes, or comes back: the phone tells the app, as it does. */
const line = (online: boolean) => act(async () => { mockServer.online = online; mockNet.forEach((f) => f({ isConnected: online })); });
jest.mock('@react-navigation/native', () => ({
  __esModule: true,
  useRoute: () => ({ name: 'CoachWorkoutBuilder', params: { planId: 'plan-1' } }),
  useNavigation: () => ({
    goBack: jest.fn(), replace: jest.fn(), navigate: jest.fn(),
    addListener: (_e: string, f: () => void) => { mockLeave.add(f); return () => { mockLeave.delete(f); }; },
  }),
}));

const WAIT_MS = 800;
/**
 * Time goes by in short steps, each its own act, so the page is drawn as answers land (one long act draws it once, at
 * the end). The fake clock can throw when an interval ends while it turns; the time still left is then turned again.
 */
const STEP = 25;
const tick = async (ms: number) => {
  const until = Date.now() + ms;
  for (let tries = 0; ;) {
    const left = until - Date.now();
    const step = Math.max(0, Math.min(left, left > 10_000 ? 500 : STEP));
    try {
      await act(async () => { await jest.advanceTimersByTimeAsync(step); });
    } catch (err) {
      if (!String(err).includes('callAt') || tries > 20) throw err;
      tries += 1;
      continue;
    }
    if (until - Date.now() <= 0) return;
  }
};
const settle = (ms = 6_000) => tick(WAIT_MS + ms);

let client: QueryClient;
let appState: ((s: string) => void)[] = [];
beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  mockLeave.clear();
  appState = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_e: string, f: (s: string) => void) => {
    appState.push(f);
    return { remove: () => { appState = appState.filter((x) => x !== f); } };
  }) as never);
  mockServer = new Server([{}]);
  client = new QueryClient({ defaultOptions: appQueryClient.getDefaultOptions() });
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  client.clear();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

async function openBuilder() {
  const view = await render(
    <SafeAreaInsetsContext.Provider value={{ top: 47, bottom: 34, left: 0, right: 0 }}>
      <QueryClientProvider client={client}>
        <CoachWorkoutBuilderScreen />
      </QueryClientProvider>
    </SafeAreaInsetsContext.Provider>,
  );
  await tick(20 + mockServer.lag.read);
  const box = (row = 0) => view.getByTestId(`row-${row}-note`);
  return {
    ...view,
    box,
    type: (text: string, row = 0) => act(async () => { await fireEvent.changeText(box(row), text); }),
    press: (label: string, at = 0) => act(async () => { await fireEvent.press(view.getAllByLabelText(label)[at]); }),
    rename: (text: string) => act(async () => { await fireEvent.changeText(view.getByLabelText('Plan name'), text); }),
    addSquat: async () => {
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
    pill: () => JSON.stringify(view.queryByTestId('mwb-autosave-pill') ? view.getByTestId('mwb-autosave-pill').props.accessibilityLabel ?? '' : ''),
  };
}

/** What the coach sees after leaving and opening the workout again. */
async function reopen() {
  const again = await openBuilder();
  await settle();
  return again;
}

const NOTE = '1 mile, easy pace';
const kinds = () => mockServer.rows.map((r) => r.exercise_external_id);
const two = () => {
  mockServer = new Server([{}, { exercise_external_id: 'plank' }]);
  mockServer.lag = { save: 200, read: 200 };
};

describe('control (passes)', () => {
  beforeEach(two);
  it('a note, a pause, the back arrow, the workout opened again 15 minutes later', async () => {
    const view = await openBuilder();
    await view.type(NOTE, 1);
    await settle();
    await view.leave();
    await tick(15 * 60_000);
    const again = await reopen();
    expect(mockServer.view).toEqual([['bench', null, 3], ['plank', NOTE, 3]]);
    expect(again.box(1).props.value).toBe(NOTE);
  });
});

describe('B1: a workout opened again after its last change was cut off keeps its exercises', () => {
  beforeEach(two);

  it('a note, the back arrow at once, the workout opened again 15 minutes later', async () => {
    const view = await openBuilder();
    await view.type(NOTE, 0);
    await view.leave();
    await tick(15 * 60_000);
    await reopen();
    expect(kinds()).toEqual(['bench', 'plank']);
  });

  it('the same with one tap on the plus of the sets', async () => {
    const view = await openBuilder();
    await view.press('Increase sets', 0);
    await view.leave();
    await tick(15 * 60_000);
    await reopen();
    expect(kinds()).toEqual(['bench', 'plank']);
  });

  it('no hurry at all: an exercise added and moved up, a minute later the back arrow, opened again 15 minutes later', async () => {
    const view = await openBuilder();
    await view.addSquat();
    await tick(500);
    await view.press('Move exercise up', 2);
    await settle(60_000);
    await view.leave();
    await tick(15 * 60_000);
    await reopen();
    expect(kinds()).toEqual(['bench', 'squat', 'plank']);
  });

  it('a note with no line, the app ended, started again with nothing kept of the workout', async () => {
    const view = await openBuilder();
    await line(false);
    await view.type(NOTE, 0);
    await tick(10_000);
    const kept = await AsyncStorage.getItem(autosaveMirrorKey('plan-1'));
    await view.unmount();
    await tick(50);
    await AsyncStorage.setItem(autosaveMirrorKey('plan-1'), kept ?? '');
    await line(true);
    client.clear();
    client = new QueryClient({ defaultOptions: appQueryClient.getDefaultOptions() });
    await reopen();
    expect(kinds()).toEqual(['bench', 'plank']);
  });
});

describe('B2: what is typed is not lost by leaving, and a saved note is not put back to the old one', () => {
  beforeEach(two);

  it.each([0, 400, 801])('the first note of a visit, the back arrow %d ms after the last letter, is on the server', async (ms) => {
    const view = await openBuilder();
    await view.type(NOTE, 0);
    await tick(ms);
    await view.leave();
    await settle();
    expect(mockServer.notes).toEqual([NOTE, null]);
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
    expect(again.box(0).props.value).toBe(NOTE);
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
    await reopen();
    expect(mockServer.notes).toEqual([NOTE, 'slow']);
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
    const shown = [again.box(0).props.value, again.box(1).props.value];
    await again.press('Increase sets', 1);
    await settle();
    expect({ shown, saved: mockServer.notes }).toEqual({ shown: [NOTE, 'slow'], saved: [NOTE, 'slow'] });
  });
});

describe('B3: an exercise added as the first change of a visit can be taken out again', () => {
  beforeEach(two);

  it('it is gone from the server', async () => {
    const view = await openBuilder();
    await view.addSquat();
    await settle();
    await view.press('Remove exercise', 2);
    await settle();
    await view.leave();
    await settle();
    expect(kinds()).toEqual(['bench', 'plank']);
  });

  it('and a note typed after that is saved', async () => {
    const view = await openBuilder();
    await view.addSquat();
    await settle();
    await view.press('Remove exercise', 2);
    await settle();
    await view.type(NOTE, 0);
    await settle();
    await view.leave();
    await settle();
    expect(mockServer.view).toEqual([['bench', NOTE, 3], ['plank', null, 3]]);
  });

  it('two exercises swapped first, swapped back later, and a note after it', async () => {
    const view = await openBuilder();
    await view.press('Move exercise up', 1);
    await settle();
    await view.press('Move exercise up', 1);
    await settle();
    await view.type(NOTE, 0);
    await settle();
    await view.leave();
    await settle();
    expect(mockServer.view).toEqual([['bench', NOTE, 3], ['plank', null, 3]]);
  });
});

describe('Smaller ones (C) and follow-ups', () => {
  beforeEach(two);

  it('C1 an exercise added and moved up at once has its place on the server without another change', async () => {
    const view = await openBuilder();
    await view.addSquat();
    await tick(500);
    await view.press('Move exercise up', 2);
    await settle(60_000);
    expect(kinds()).toEqual(['bench', 'squat', 'plank']);
  });

  it('C2 what a second phone changed on another exercise stays', async () => {
    const view = await openBuilder();
    await view.type('1 mile', 0);
    await settle();
    mockServer.rows[1].sets = 5;
    mockServer.store(mockServer.rows);
    await view.type(NOTE, 0);
    await settle();
    expect(mockServer.view).toEqual([['bench', NOTE, 3], ['plank', null, 5]]);
  });

  it('C3 a save refused with 429 is sent again', async () => {
    const view = await openBuilder();
    await view.type('1 mile', 0);
    await settle();
    mockServer.saveFaults = [429];
    await view.type(NOTE, 0);
    await tick(120_000);
    expect(mockServer.notes).toEqual([NOTE, null]);
  });

  it('C4 a save that landed, its answer cut, three failed reads; the line is back and the coach types on', async () => {
    const view = await openBuilder();
    await view.type('1', 0);
    await settle();
    mockServer.saveFaults = ['deadAfter'];
    mockServer.readFaults = ['dead', 'dead', 'dead'];
    await view.type('1 mile', 0);
    await tick(30_000);
    await view.type(NOTE, 0);
    await tick(60_000);
    expect(mockServer.notes).toEqual([NOTE, null]);
  });

  it('F1 a new name as the first change of a visit is saved', async () => {
    const view = await openBuilder();
    await view.rename('Leg day');
    await settle();
    await view.leave();
    await settle();
    expect(mockServer.name).toBe('Leg day');
  });

  it('F2 an exercise added and two others swapped within one save, and a note after it', async () => {
    const view = await openBuilder();
    await view.addSquat();
    await tick(500);
    await view.press('Move exercise up', 1);
    await settle();
    await view.type(NOTE, 0);
    await settle();
    await view.leave();
    await settle();
    expect(mockServer.view).toEqual([['plank', NOTE, 3], ['bench', null, 3], ['squat', null, 3]]);
  });
});
