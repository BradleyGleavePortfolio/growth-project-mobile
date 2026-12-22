/**
 * ROW-NOTE-M, LS lens, round 3: an exercise is added, and "Save changes" is tapped before the first save of the visit has
 * been answered. The exercise must be in the workout once.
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

const READ_MS = 300;
const SAVE_MS = 400;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const mockServer = {
  rows: [] as Row[],
  head: 0,
  ids: 0,
  get token() { return String(this.head + 1).padStart(16, 'a'); },
  store(rows: Partial<Row>[]) {
    this.rows = rows.map((r) => {
      this.ids += 1;
      return { unit: 'reps', weight_lbs: null, rest_seconds: 60, superset_group_id: null, notes: null, sets: 3, reps_or_duration_seconds: 10, ...r, id: `row-${this.ids}` } as Row;
    });
    this.head += 1;
  },
  async get() {
    const plan = {
      id: 'plan-1', coach_id: 'c1', name: 'Push day', type: 'strength', duration_estimate_minutes: 45, created_at: '',
      updated_at: '', archived_at: null, exercises: this.rows.map((r, i) => ({ ...r, order: i + 1, workout_plan_id: 'plan-1' })),
    };
    await wait(READ_MS);
    return { data: plan };
  },
  async patch(url: string, body: { lock_token: string; ops: Op[] }) {
    await wait(SAVE_MS / 2);
    if (!url.endsWith('/autosave')) {
      await wait(SAVE_MS / 2);
      return { data: { id: 'plan-1' } };
    }
    const refuse = async (status: number, data: object): Promise<never> => {
      await wait(SAVE_MS / 2);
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
    await wait(SAVE_MS / 2);
    return { data };
  },
  async put(_url: string, rows: Partial<Row>[]) {
    await wait(SAVE_MS);
    this.store(rows);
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

async function openBuilder() {
  const view = await render(
    <SafeAreaInsetsContext.Provider value={{ top: 47, bottom: 34, left: 0, right: 0 }}>
      <QueryClientProvider client={client}><CoachWorkoutBuilderScreen /></QueryClientProvider>
    </SafeAreaInsetsContext.Provider>,
  );
  await tick(2_000);
  return {
    ...view,
    addSquat: async () => {
      await act(async () => { await fireEvent.changeText(view.getByLabelText('Search exercise catalog'), 'squat'); });
      await tick(450);
      await act(async () => { await fireEvent.press(view.getByText('Back Squat')); });
    },
    plusSets: (row: number) => act(async () => { await fireEvent.press(view.getAllByLabelText('Increase sets')[row]); }),
    /** "Save changes", the word that it is saved, and the page goes back as it does. */
    saveAndGo: async () => {
      await act(async () => { await fireEvent.press(view.getByText('Save changes')); });
      await tick(6_000);
      await act(async () => { mockLeave.forEach((f) => f()); });
      await view.unmount();
      await tick(6_000);
    },
  };
}
const kinds = () => mockServer.rows.map((r) => r.exercise_external_id);

describe('an exercise added as the first change of a visit, then Save changes', () => {
  it.each([500, 600, 700])('tapped %d ms after it: the exercise is in the workout once', async (ms) => {
    const view = await openBuilder();
    await view.addSquat();
    await tick(ms);
    await view.saveAndGo();
    expect(told).toEqual(['Plan saved']);
    expect(kinds()).toEqual(['bench', 'plank', 'squat']);
  });

  it('its note typed without a stop, and Save changes half a second after the last letter: once, with its note', async () => {
    const view = await openBuilder();
    await view.addSquat();
    for (const text of ['1', '1 mile', '1 mile, easy', '1 mile, easy pace']) {
      await tick(500);
      await act(async () => { await fireEvent.changeText(view.getByTestId('row-2-note'), text); });
    }
    await tick(500);
    await view.saveAndGo();
    expect(mockServer.rows.map((r) => [r.exercise_external_id, r.notes])).toEqual([['bench', null], ['plank', null], ['squat', '1 mile, easy pace']]);
  });

  it('two quick taps on its sets, and Save changes half a second later: once, with its five sets', async () => {
    const view = await openBuilder();
    await view.addSquat();
    await tick(500);
    await view.plusSets(2);
    await tick(400);
    await view.plusSets(2);
    await tick(500);
    await view.saveAndGo();
    expect(mockServer.rows.map((r) => [r.exercise_external_id, r.sets])).toEqual([['bench', 3], ['plank', 3], ['squat', 5]]);
  });

  it('control, green today: tapped two seconds after it, once', async () => {
    const view = await openBuilder();
    await view.addSquat();
    await tick(2_000);
    await view.saveAndGo();
    expect(kinds()).toEqual(['bench', 'plank', 'squat']);
  });
});
