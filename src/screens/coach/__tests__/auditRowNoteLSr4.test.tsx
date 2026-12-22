/**
 * ROW-NOTE-M, LS lens, round 4: what "Save changes" says and what the server has, on a slow line.
 *
 * The real builder page, its real autosave and query cache, and a small stand-in server with the rules of the backend's
 * workout-builder-autosave.service.ts: the lock is checked first (the first save of a visit is answered 409), every save
 * gives every row a new id, "Save changes" writes every row anew and moves the head.
 */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { queryClient as appQueryClient } from '../../../services/queryClient';
import CoachWorkoutBuilderScreen from '../CoachWorkoutBuilderScreen';

type Row = { id: string; exercise_external_id: string; notes?: string | null; sets?: number };
type Op = { op: string; row_id?: string; row_ids?: string[]; payload?: Partial<Row> };

const FAST = { read: 300, save: 400 };
const SLOW = { read: 1_200, save: 1_800 };
let mockLine = SLOW;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const mockServer = {
  rows: [] as Row[],
  head: 0,
  ids: 0,
  /** So many saves are stored and their answer is lost on the way. */
  cut: 0,
  get token() { return String(this.head + 1).padStart(16, 'a'); },
  store(rows: Partial<Row>[]) {
    this.rows = rows.map((r) => {
      this.ids += 1;
      return { unit: 'reps', weight_lbs: null, rest_seconds: 60, superset_group_id: null, notes: null, sets: 3, reps_or_duration_seconds: 10, ...r, id: `10000000-0000-4000-8000-${String(this.ids).padStart(12, '0')}` } as Row;
    });
    this.head += 1;
  },
  async get() {
    const plan = {
      id: 'plan-1', coach_id: 'c1', name: 'Push day', type: 'strength', duration_estimate_minutes: 45, created_at: '',
      updated_at: '', archived_at: null, exercises: this.rows.map((r, i) => ({ ...r, order: i + 1, workout_plan_id: 'plan-1' })),
    };
    await wait(mockLine.read);
    return { data: plan };
  },
  async patch(url: string, body: { lock_token: string; ops: Op[] }) {
    await wait(mockLine.save / 2);
    if (!url.endsWith('/autosave')) {
      await wait(mockLine.save / 2);
      return { data: { id: 'plan-1' } };
    }
    const refuse = async (status: number, data: object): Promise<never> => {
      await wait(mockLine.save / 2);
      throw { isAxiosError: true, response: { status, data, headers: {} } };
    };
    if (body.lock_token !== this.token) {
      return refuse(409, { code: 'autosave_lock_stale', error: 'autosave_lock_stale', head_revision_index: this.head, lock_token: this.token });
    }
    const live = new Map<string, Partial<Row>>(this.rows.map((r) => [r.id, r]));
    for (const [i, op] of body.ops.entries()) {
      if (op.row_id && !live.has(op.row_id)) return refuse(400, { message: 'not a live row' });
      if (op.op === 'upsert_exercise') live.set(op.row_id ?? `new-${i}`, { ...live.get(op.row_id ?? ''), ...op.payload });
      if (op.op === 'remove_exercise') live.delete(op.row_id as string);
    }
    this.store([...live.values()]);
    const data = { head_revision_index: this.head, lock_token: this.token, saved_at: '2026-12-22T00:00:00.000Z' };
    await wait(mockLine.save / 2);
    if (this.cut > 0) {
      this.cut -= 1;
      throw { isAxiosError: true, code: 'ERR_NETWORK', message: 'Network Error' };
    }
    return { data };
  },
  async put(_url: string, rows: Partial<Row>[]) {
    await wait(mockLine.save / 2);
    this.store(rows);
    await wait(mockLine.save / 2);
    return { data: this.rows };
  },
};
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: {
    get: () => mockServer.get(),
    patch: (url: string, body: { lock_token: string; ops: Op[] }) => mockServer.patch(url, body),
    // As it goes over the line: a field that is not sent is not there, and the server puts null.
    put: (url: string, rows: Partial<Row>[]) => mockServer.put(url, JSON.parse(JSON.stringify(rows))),
    post: async () => ({ data: {} }),
  },
}));
jest.mock('../../../api/exerciseLibraryApi', () => ({
  exerciseLibraryApi: {
    getById: async (id: string) => ({ data: { id, name: `Name ${id}` } }),
    search: async () => ({ data: { items: [{ id: 'squat', name: 'Back Squat', bodyPart: 'legs' }], nextCursor: null, total: 1 } }),
  },
}));
jest.mock('../../../api/aiBuilderApi', () => ({ ...jest.requireActual('../../../api/aiBuilderApi'), aiBuilderApi: { getStatus: async () => null } }));
jest.mock('../../../config/featureFlags', () => ({ featureFlags: { mwbAutosave: true }, isFeatureEnabled: () => false }));
jest.mock('../../client/wearables/components/useReduceMotion', () => ({ __esModule: true, useReduceMotion: () => true }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@react-native-community/netinfo', () => ({ __esModule: true, default: { addEventListener: () => () => undefined, fetch: async () => ({ isConnected: true }) } }));
const mockLeave = new Set<() => void>();
jest.mock('@react-navigation/native', () => ({
  __esModule: true,
  useRoute: () => ({ name: 'CoachWorkoutBuilder', params: { planId: 'plan-1' } }),
  useNavigation: () => ({
    goBack: jest.fn(), replace: jest.fn(), navigate: jest.fn(),
    addListener: (_e: string, f: () => void) => { mockLeave.add(f); return () => { mockLeave.delete(f); }; },
  }),
}));

const tick = async (ms: number) => {
  for (let left = ms; left > 0; left -= 25) await act(async () => { await jest.advanceTimersByTimeAsync(Math.min(25, left)); });
};

let client: QueryClient;
let told: string[] = [];
beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  mockLeave.clear();
  mockServer.head = 0;
  mockServer.cut = 0;
  mockLine = SLOW;
  mockServer.store([{ exercise_external_id: 'bench' }, { exercise_external_id: 'plank' }]);
  client = new QueryClient({ defaultOptions: appQueryClient.getDefaultOptions() });
  told = [];
  jest.spyOn(Alert, 'alert').mockImplementation((title) => { told.push(title); });
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  client.clear();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

async function openBuilder(settle = 5_000) {
  const view = await render(
    <SafeAreaInsetsContext.Provider value={{ top: 47, bottom: 34, left: 0, right: 0 }}>
      <QueryClientProvider client={client}><CoachWorkoutBuilderScreen /></QueryClientProvider>
    </SafeAreaInsetsContext.Provider>,
  );
  await tick(settle);
  return {
    ...view,
    addSquat: async () => {
      await act(async () => { await fireEvent.changeText(view.getByLabelText('Search exercise catalog'), 'squat'); });
      await tick(450);
      await act(async () => { await fireEvent.press(view.getByText('Back Squat')); });
    },
    note: (row: number, text: string) => act(async () => { await fireEvent.changeText(view.getByTestId(`row-${row}-note`), text); }),
    reps: (row: number, n: string) => act(async () => { await fireEvent.changeText(view.getAllByLabelText('Reps')[row], n); }),
    tapSave: () => act(async () => { await fireEvent.press(view.getByText('Save changes')); }),
    /** The page goes back as it does when it is saved: at once, whatever is still typed on it. */
    untilSavedThenGo: async () => {
      for (let i = 0; i < 400 && !told.length; i += 1) await tick(50);
      await act(async () => { mockLeave.forEach((f) => f()); });
      await view.unmount();
    },
  };
}
const NOTES = () => mockServer.rows.map((r) => [r.exercise_external_id, r.notes]);

/** A page on which all that was typed is saved already. */
async function openAndSaved() {
  const view = await openBuilder();
  await view.note(0, 'one');
  await tick(15_000);
  expect(NOTES()).toEqual([['bench', 'one'], ['plank', null]]);
  return view;
}

describe('a change made after the tap on Save changes, while it is still saving', () => {
  it.each([1_300, 1_700, 2_100])('slow line, all saved before, a note typed %d ms after the tap: "Plan saved" is true of it', async (ms) => {
    const view = await openAndSaved();
    await view.tapSave();
    await tick(ms);
    expect(told).toEqual([]); // still saving
    await view.note(0, 'two');
    await view.untilSavedThenGo();
    await tick(30_000);
    expect(told).toEqual(['Plan saved']);
    expect(NOTES()).toEqual([['bench', 'two'], ['plank', null]]);
  });

  it('slow line, all saved before, an exercise added after the tap: it is in the workout', async () => {
    const view = await openAndSaved();
    await view.tapSave();
    await tick(1_300);
    await view.addSquat();
    expect(told).toEqual([]);
    await view.untilSavedThenGo();
    await tick(30_000);
    expect(NOTES().map(([ex]) => ex)).toEqual(['bench', 'plank', 'squat']);
  });

  it('control, green today: the same note 300 ms after the tap, or on a faster line', async () => {
    for (const [line, ms] of [[SLOW, 300], [FAST, 500]] as const) {
      mockServer.store([{ exercise_external_id: 'bench' }, { exercise_external_id: 'plank' }]);
      client.clear();
      told = [];
      mockLine = line;
      const view = await openAndSaved();
      await view.tapSave();
      await tick(ms);
      expect(told).toEqual([]);
      await view.note(0, 'two');
      await view.untilSavedThenGo();
      await tick(30_000);
      expect(NOTES()).toEqual([['bench', 'two'], ['plank', null]]);
    }
  });
});

describe('the same exercise twice with the same numbers, and the workout opened again right after Save changes', () => {
  const save = async () => {
    const view = await openBuilder();
    await view.reps(0, '8');
    await tick(900); // its own save is on the way when the button is tapped
    await view.tapSave();
    await view.untilSavedThenGo();
    await tick(300);
  };
  const repsAndNotes = () => mockServer.rows.map((r) => [(r as { reps_or_duration_seconds?: number }).reps_or_duration_seconds, r.notes]);

  it('slow line, a note typed on the first one at once: it is on the first one', async () => {
    mockServer.store([{ exercise_external_id: 'bench' }, { exercise_external_id: 'bench' }]);
    await save();
    const again = await openBuilder(400);
    await again.note(0, 'slow');
    await tick(20_000);
    expect(again.getByTestId('row-0-note').props.value).toBe('slow');
    expect(repsAndNotes()).toEqual([[8, 'slow'], [10, null]]);
  });

  it('control, green today: typed once the page has read the plan', async () => {
    mockServer.store([{ exercise_external_id: 'bench' }, { exercise_external_id: 'bench' }]);
    await save();
    const again = await openBuilder(3_000);
    await again.note(0, 'slow');
    await tick(20_000);
    expect(repsAndNotes()).toEqual([[8, 'slow'], [10, null]]);
  });
});

describe('a save that was stored, its answer lost, and the next try of the same page refused', () => {
  // Green today. Red when `!sentBefore.includes(batch.snapshot)` is taken out of the refusal in useAutosave.ts: no other case holds it.
  it('an exercise added with a note, then the back arrow: it is in the workout once', async () => {
    mockLine = { read: 700, save: 900 };
    const view = await openBuilder();
    await view.addSquat();
    await view.note(2, 'slow');
    mockServer.cut = 1;
    await act(async () => { mockLeave.forEach((f) => f()); });
    await view.unmount();
    await tick(60_000);
    expect(mockServer.cut).toBe(0);
    expect(NOTES()).toEqual([['bench', null], ['plank', null], ['squat', 'slow']]);
  });
});
