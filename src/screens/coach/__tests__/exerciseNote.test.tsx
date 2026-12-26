/**
 * ROW-NOTE-M (#ALM-E171): a coach can write a short note on each exercise.
 *
 * The real screen, hooks, React Query, autosave and its request checks run here. Only the network is a stand-in, and
 * it keeps the backend's own rules (workout-builder-autosave.service.ts): the first token of a visit is refused with
 * 409; every save gives EVERY row of the plan a new id; an op that names an id which is gone is refused with 400.
 */
import React from 'react';
import { Dimensions } from 'react-native';
import { act, fireEvent, render, userEvent, within } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { queryClient as appQueryClient } from '../../../services/queryClient';
import { autosaveMirrorKey } from '../../../storage/autosaveMirror';
import { builderRows } from '../../../testSupport/builderRows';
import { typography } from '../../../theme/tokens';
import CoachWorkoutBuilderScreen from '../CoachWorkoutBuilderScreen';

const { addExercises, closeRow, noteBox, noteOn, openRow, pressOn } = builderRows({ act, fireEvent, within });

type Row = {
  id: string; exercise_external_id: string; order: number; sets: number; reps_or_duration_seconds: number;
  unit: string; weight_lbs: number | null; rest_seconds: number | null; superset_group_id: string | null; notes: string | null;
};
type Op = { op: string; row_id?: string; row_ids?: string[]; meta?: object; payload?: Partial<Row> };

/** The plan as the backend holds it. */
class PlanServer {
  rows: Row[] = [];
  history: Row[][] = [];
  saves: Op[][] = [];
  puts: Partial<Row>[][] = [];
  refused: number[] = [];
  reads = 0;
  /** Set to hold the next answers of one kind until the case lands them. */
  wait: { save?: Promise<void>; read?: Promise<void> } = {};
  failReads = 0;
  private ids = 0;

  constructor(rows: Partial<Row>[]) {
    this.store(rows.map((r) => ({
      exercise_external_id: 'bench', sets: 3, reps_or_duration_seconds: 10, unit: 'reps', weight_lbs: null,
      rest_seconds: 60, superset_group_id: null, notes: null, ...r,
    }) as Row));
  }

  /** Every save writes new rows: none keeps its id. */
  private store(rows: Row[]) {
    this.rows = rows.map((r, i) => {
      this.ids += 1;
      return { ...r, order: i + 1, id: `00000000-0000-4000-8000-${String(this.ids).padStart(12, '0')}` };
    });
    this.history.push(this.rows);
  }

  get head() { return this.history.length - 1; }
  get token() { return String(this.head + 1).padStart(16, 'a'); }
  get notes() { return this.rows.map((r) => r.notes); }
  private refuse(status: number, data: object): never {
    this.refused.push(status);
    throw { isAxiosError: true, response: { status, data } };
  }

  async get(url: string) {
    if (url !== '/workout-plans/plan-1') throw new Error(`no answer for ${url}`);
    this.reads += 1;
    if (this.failReads > 0) {
      this.failReads -= 1;
      throw { isAxiosError: true, response: { status: 402, data: {} } }; // 402 is not retried
    }
    const plan = {
      id: 'plan-1', coach_id: 'c1', name: 'Push day', type: 'strength', duration_estimate_minutes: 45, created_at: '',
      updated_at: '', archived_at: null, exercises: this.rows.map((r) => ({ ...r, workout_plan_id: 'plan-1' })),
    };
    await this.wait.read;
    return { data: plan };
  }

  async patch(url: string, body: { lock_token: string; ops: Op[] }) {
    if (url !== '/workout-plans/plan-1/autosave') return { data: { id: 'plan-1' } };
    await this.wait.save;
    if (body.lock_token !== this.token) {
      this.refuse(409, { error: 'autosave_lock_stale', head_revision_index: this.head, lock_token: this.token });
    }
    let rows = this.rows.slice();
    const at = (id?: string) => {
      const found = rows.findIndex((r) => r.id === id);
      return found < 0 ? this.refuse(400, { message: `row_id ${id} is not a live row` }) : found;
    };
    for (const op of body.ops) {
      if (op.op === 'upsert_exercise' && op.row_id) {
        const i = at(op.row_id);
        rows[i] = { ...rows[i], ...op.payload } as Row;
      } else if (op.op === 'upsert_exercise') rows.push({ unit: 'reps', ...op.payload, id: 'new' } as Row);
      else if (op.op === 'remove_exercise') rows.splice(at(op.row_id), 1);
      else if (op.op === 'reorder') {
        const order = (op.row_ids ?? []).map(at);
        if (new Set(order).size !== rows.length) this.refuse(400, { message: 'reorder must name every live row' });
        rows = order.map((i) => rows[i]);
      }
    }
    this.saves.push(body.ops);
    this.store(rows);
    return { data: { head_revision_index: this.head, lock_token: this.token, saved_at: '2026-12-22T00:00:00.000Z' } };
  }

  async put(_url: string, { rows }: { rows: Partial<Row>[] }) {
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

let mockServer: PlanServer;
jest.mock('react-native/Libraries/Modal/Modal', () => jest.requireActual('../../../testSupport/phoneWindows').MODAL_THAT_SAYS); // BUILDER-TOP-M: a line behind the three dots runs once that sheet has gone
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: {
    get: (...a: Parameters<PlanServer['get']>) => mockServer.get(...a),
    patch: (...a: Parameters<PlanServer['patch']>) => mockServer.patch(...a),
    put: (...a: Parameters<PlanServer['put']>) => mockServer.put(...a),
    post: (...a: Parameters<PlanServer['post']>) => mockServer.post(...a),
  },
}));
const NAMES: Record<string, string> = { bench: 'Bench Press', 'seed:legs-001': 'Back Squat', plank: 'Plank' };
const mockName = jest.fn((id: string) => Promise.resolve({ data: { id, name: NAMES[id] } }));
jest.mock('../../../api/exerciseLibraryApi', () => ({
  exerciseLibraryApi: {
    getById: (id: string) => mockName(id),
  },
}));
jest.mock('../../../api/aiBuilderApi', () => ({
  ...jest.requireActual('../../../api/aiBuilderApi'),
  aiBuilderApi: { getStatus: () => Promise.resolve(null) },
}));
let mockAutosave = true;
jest.mock('../../../config/featureFlags', () => ({
  featureFlags: { get mwbAutosave() { return mockAutosave; } },
  isFeatureEnabled: () => false,
}));
jest.mock('../../client/wearables/components/useReduceMotion', () => ({ __esModule: true, useReduceMotion: () => true }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
let mockParams: { planId?: string } = {};
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/routers'), // StackActions and CommonActions
  __esModule: true,
  usePreventRemove: jest.fn(),
  useRoute: () => ({ name: 'CoachWorkoutBuilder', params: mockParams }),
  useNavigation: () => ({ goBack: jest.fn(), replace: jest.fn(), navigate: jest.fn(), getState: () => ({ key: 'stack' }), dispatch: jest.fn(), addListener: () => jest.fn() }),
}));

const WAIT_MS = 800;
const tick = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
/** Everything on its way lands: the first save of a visit is refused once, read again and sent again. */
const settle = () => tick(WAIT_MS + 1_200);
function gate() {
  let open!: () => void;
  const held = new Promise<void>((resolve) => { open = resolve; });
  return { held, open };
}

let client: QueryClient;
beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  mockAutosave = true;
  mockParams = { planId: 'plan-1' };
  mockServer = new PlanServer([{}]);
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
  await tick(20);
  return {
    ...view,
    box: (row = 0) => noteBox(view, row) as ReturnType<typeof view.getByTestId>,
    type: (text: string, row = 0) => noteOn(view, text, row),
    press: (label: string, at = 0) => pressOn(view, label, at),
    /** Finds it on the page that adds, ticks it and adds it. */
    addSquat: async () => {
      await closeRow(view);
      await tick(400);
      await tick(1);
      await addExercises(view, 'squat');
    },
  };
}

describe('ROW-NOTE-M: the box', () => {
  it('b1 every exercise has one, under its numbers: label, example, one line at rest, the exercise in its spoken name', async () => {
    mockServer = new PlanServer([{}, { exercise_external_id: 'seed:legs-001' }]);
    const view = await openBuilder();
    await openRow(view, 1);
    expect(view.getByLabelText('Note for Back Squat')).toBe(view.box(1));
    await openRow(view, 0);
    expect(view.getAllByText('Note for the client')).toHaveLength(1);
    expect(view.getByLabelText('Note for Bench Press')).toBe(view.box(0));
    expect(view.box().props).toMatchObject({ multiline: true, maxLength: 500, value: '' });
    expect(view.box().props.placeholder).toBeUndefined(); // the example of a run is not a bench press's
    const atRest = Math.max(52, typography.body.lineHeight * Dimensions.get('window').fontScale + 26);
    expect(view.box()).toHaveStyle({ minHeight: atRest, textAlignVertical: 'top' });
    expect(view.box()).not.toHaveStyle({ height: atRest });
    const drawn = JSON.stringify(view.toJSON());
    expect(drawn.indexOf('row-0-note')).toBeGreaterThan(drawn.indexOf('row-0-steppers'));
    // The name is read from the service once per exercise, not again for the box.
    expect(mockName.mock.calls.map(([id]) => id).sort()).toEqual(['bench', 'seed:legs-001']);
  });

  it('b2 the 501st letter is not taken, and 500 are saved', async () => {
    const view = await openBuilder();
    const full = 'a'.repeat(500);
    await view.type(full);
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    await user.type(view.box(), 'b');
    expect(view.box().props.value).toBe(full);
    await settle();
    expect(mockServer.notes).toEqual([full]);
  });

  it('b3 a note the AI builder wrote is shown and can be changed', async () => {
    mockServer = new PlanServer([{ notes: 'Pause at the chest' }]);
    const view = await openBuilder();
    expect(view.box().props.value).toBe('Pause at the chest');
    await view.type('Pause at the chest, 2 counts');
    await settle();
    expect(mockServer.notes).toEqual(['Pause at the chest, 2 counts']);
  });

  // BUILDER-TOP-M: no page of an exercise stands or opens while Undo runs, so the box cannot be reached at all.
  it('b4 a locked editor locks the box', async () => {
    const view = await openBuilder();
    await view.type('1 mile');
    await settle();
    const undo = gate();
    jest.spyOn(mockServer, 'post').mockReturnValueOnce(undo.held.then(() => ({ data: {} })) as never);
    await view.press('Undo last change');
    expect(view.getByTestId('row-0-header').props.accessibilityState).toMatchObject({ disabled: true });
    await act(async () => { await fireEvent.press(view.getByTestId('row-0-header')); });
    expect([view.queryByTestId('row-0-note'), view.box().props.value]).toEqual([null, '1 mile']);
    undo.open();
  });
});

it('BUILDER-ROWS-M: without autosave nothing keeps a load, so its page has no line for it', async () => {
  const lines = async () => { const view = await openBuilder(); await openRow(view); const at = view.queryAllByLabelText('Load in pounds').length; await view.unmount(); return at; };
  const withIt = await lines();
  mockAutosave = false;
  expect([withIt, await lines()]).toEqual([1, 0]);
});

describe('ROW-NOTE-M: saving with autosave on', () => {
  it('s0 the numbers too: a second change in one visit is saved (every save gives the rows new ids)', async () => {
    const view = await openBuilder();
    await view.press('Increase sets');
    await settle();
    await view.press('Increase sets');
    await settle();
    expect(mockServer.refused).toEqual([409]); // only the first of a visit, as today
    expect(mockServer.rows[0].sets).toBe(5);
  });

  it('s1 a note typed letter by letter is saved once, after the wait, and is there when the workout is opened again', async () => {
    const view = await openBuilder();
    const text = '1 mile, easy pace';
    for (let end = 1; end <= text.length; end += 1) {
      await view.type(text.slice(0, end));
      await tick(60);
    }
    await tick(WAIT_MS - 60 - 1);
    expect(mockServer.saves).toHaveLength(0);
    await settle();
    expect(mockServer.saves).toHaveLength(1);
    expect(mockServer.notes).toEqual([text]);
    await view.unmount();
    const again = await openBuilder();
    expect(again.box().props.value).toBe(text);
  });

  it('s2 what is typed after a pause is saved too', async () => {
    const view = await openBuilder();
    await view.type('1 mile,');
    await settle();
    expect(mockServer.notes).toEqual(['1 mile,']);
    await view.type('1 mile, easy');
    await settle();
    await view.type('1 mile, easy pace');
    await settle();
    expect(mockServer.notes).toEqual(['1 mile, easy pace']);
    expect(mockServer.refused).toEqual([409]);
    expect(mockServer.saves).toHaveLength(3);
  });

  it('s3 letters typed while a save is on its way are kept and saved, with no word about another editor', async () => {
    const view = await openBuilder();
    await view.type('1 mi');
    await settle();
    const save = gate();
    mockServer.wait.save = save.held;
    await view.type('1 mile, ');
    await tick(WAIT_MS);
    await view.type('1 mile, ea');
    await tick(WAIT_MS);
    await view.type('1 mile, easy pa');
    mockServer.wait = {};
    await act(async () => { save.open(); });
    expect(view.box().props.value).toBe('1 mile, easy pa');
    expect(view.queryByText(/Edited elsewhere/)).toBeNull();
    await settle();
    expect(view.box().props.value).toBe('1 mile, easy pa');
    expect(mockServer.notes).toEqual(['1 mile, easy pa']);
    expect(mockServer.refused).toEqual([409]);
  });

  it('s4 letters typed between a save and the read of the new row ids wait for them', async () => {
    const view = await openBuilder();
    const read = gate();
    await view.type('1');
    await tick(WAIT_MS);
    mockServer.wait.read = read.held;
    await view.type('1 mile');
    await tick(WAIT_MS);
    await view.type('1 mile, easy');
    await tick(WAIT_MS);
    mockServer.wait = {};
    await act(async () => { read.open(); });
    await settle();
    expect(view.box().props.value).toBe('1 mile, easy');
    expect(mockServer.notes).toEqual(['1 mile, easy']);
    expect(mockServer.refused).toEqual([409]);
  });

  it('s5 when that read fails, the next note is still saved', async () => {
    const view = await openBuilder();
    await view.type('1 mile');
    await tick(WAIT_MS - 1);
    expect(mockServer.reads).toBe(1);
    const read = jest.spyOn(mockServer, 'get');
    await tick(1);
    expect(read).toHaveBeenCalledTimes(2); // the read of the first refusal, then the one after the save
    await view.type('1 mile, easy');
    mockServer.failReads = 1;
    await settle();
    await view.type('1 mile, easy pace');
    await settle();
    await settle();
    expect(mockServer.notes).toEqual(['1 mile, easy pace']);
    expect(view.queryByText(/Edited elsewhere/)).toBeNull();
  });

  it('s6 two exercises edited in turn each keep their own note', async () => {
    mockServer = new PlanServer([{}, { exercise_external_id: 'seed:legs-001' }, {}]);
    const view = await openBuilder();
    await view.type('Slow down', 0);
    await settle();
    await view.type('Heels flat', 1);
    await settle();
    await view.type('Last set, stop one short', 2);
    await settle();
    await view.type('Slow down, pause', 0);
    await settle();
    expect(mockServer.notes).toEqual(['Slow down, pause', 'Heels flat', 'Last set, stop one short']);
  });

  it('s7 a cleared note, or one of spaces only, is no note at all', async () => {
    mockServer = new PlanServer([{ notes: 'Old' }, { exercise_external_id: 'seed:legs-001', notes: 'Old too' }]);
    const view = await openBuilder();
    await view.type('', 0);
    await view.type('  \n ', 1);
    await settle();
    expect(mockServer.notes).toEqual([null, null]);
  });

  it('s8 a note moves with its exercise', async () => {
    mockServer = new PlanServer([{}, { exercise_external_id: 'seed:legs-001' }]);
    const view = await openBuilder();
    await view.type('Heels flat', 1);
    await settle();
    await view.press('Move exercise up', 1);
    await settle();
    expect(view.box(0).props.value).toBe('Heels flat');
    expect(mockServer.rows.map((r) => [r.exercise_external_id, r.notes])).toEqual([['seed:legs-001', 'Heels flat'], ['bench', null]]);
  });

  it('s9 a note on an exercise that was just added is saved, once', async () => {
    const view = await openBuilder();
    await view.addSquat();
    await tick(WAIT_MS);
    await view.type('Heels', 1);
    await tick(WAIT_MS);
    await view.type('Heels flat', 1);
    await settle();
    expect(mockServer.rows.map((r) => [r.exercise_external_id, r.notes])).toEqual([['bench', null], ['seed:legs-001', 'Heels flat']]);
    expect(view.getByLabelText('Note for Back Squat').props.value).toBe('Heels flat');
  });

  it('s10 undo and redo take a run of typing as one step', async () => {
    const view = await openBuilder();
    await view.type('1');
    await tick(300);
    await view.type('1 mile');
    await settle();
    await view.type('1 mile, easy');
    await tick(300);
    await view.type('1 mile, easy pace');
    await settle();
    await view.press('Undo last change');
    await settle();
    expect(view.box().props.value).toBe('1 mile');
    await view.press('Redo change');
    await settle();
    expect(view.box().props.value).toBe('1 mile, easy pace');
    expect(mockServer.notes).toEqual(['1 mile, easy pace']);
  });

  it('s11 the same exercise twice, one added and moved up before its first save: each keeps its place and its note', async () => {
    mockServer = new PlanServer([{ exercise_external_id: 'seed:legs-001', notes: 'Working sets' }]);
    const view = await openBuilder();
    await view.addSquat();
    await view.press('Move exercise up', 1);
    await view.type('Warm-up', 0);
    await settle();
    await settle();
    await view.type('Warm-up, light', 0);
    await settle();
    expect(mockServer.notes).toEqual(['Warm-up, light', 'Working sets']);
  });

  it.each(['kept', 'gone'])('s12 a note whose save was cut off by leaving is there when the workout is opened again (cache %s)', async (cache) => {
    const view = await openBuilder();
    await view.type('1 mile');
    await settle();
    mockServer.wait.save = new Promise(() => undefined);
    await view.type('1 mile, easy pace');
    await tick(WAIT_MS);
    await view.unmount();
    mockServer.wait = {};
    if (cache === 'gone') client.clear();
    const again = await openBuilder();
    await settle();
    expect(again.box().props.value).toBe('1 mile, easy pace');
    expect(mockServer.notes).toEqual(['1 mile, easy pace']);
    await again.type('1 mile, easy');
    await settle();
    expect(mockServer.notes).toEqual(['1 mile, easy']);
    expect(again.getByTestId('builder-add')).toBeEnabled();
  });

  it('s13 letters still waiting for the new row ids are saved when the coach leaves', async () => {
    const view = await openBuilder();
    await view.type('1 mile');
    await settle();
    const read = gate();
    await view.type('1 mile, easy');
    mockServer.wait.read = read.held;
    await tick(WAIT_MS);
    await view.type('1 mile, easy pace');
    await view.unmount();
    mockServer.wait = {};
    await act(async () => { read.open(); });
    await settle();
    expect(mockServer.notes).toEqual(['1 mile, easy pace']);
    expect((await openBuilder()).box().props.value).toBe('1 mile, easy pace');
  });

  it('s14 an exercise added and moved up, whose note is typed before its new id is known, stays one exercise in its place', async () => {
    const view = await openBuilder();
    await view.type('Slow down');
    await settle();
    const read = gate();
    await view.addSquat();
    await view.press('Move exercise up', 1);
    mockServer.wait.read = read.held;
    await tick(WAIT_MS);
    await view.type('Heels flat', 0);
    await tick(WAIT_MS);
    mockServer.wait = {};
    await act(async () => { read.open(); });
    await settle();
    await settle();
    expect(mockServer.rows.map((r) => [r.exercise_external_id, r.notes])).toEqual([['seed:legs-001', 'Heels flat'], ['bench', 'Slow down']]);
    expect(mockServer.saves.flat().filter((op) => op.op === 'remove_exercise')).toEqual([]);
  });

  it('s15 an exercise added and moved up in this visit is neither doubled nor written anew when a later read fails', async () => {
    const view = await openBuilder();
    await view.addSquat();
    await view.press('Move exercise up', 1);
    await settle();
    const get = jest.spyOn(mockServer, 'get');
    get.mockRejectedValueOnce({ isAxiosError: true, response: { status: 402, data: {} } });
    await view.type('Heels', 0);
    await settle();
    await view.type('Heels flat', 0);
    await settle();
    await settle();
    expect(mockServer.rows.map((r) => [r.exercise_external_id, r.notes])).toEqual([['seed:legs-001', 'Heels flat'], ['bench', null]]);
    expect(mockServer.saves.flat().filter((op) => op.op === 'remove_exercise')).toEqual([]);
    expect(view.queryByTestId('row-2-header')).toBeNull();
  });

  it('s16 letters typed before the new ids are known are there when their save is cut off and the workout is opened again', async () => {
    const view = await openBuilder();
    await view.type('1 mile');
    await settle();
    const read = gate();
    mockServer.wait.read = read.held;
    await view.type('1 mile, easy');
    await tick(WAIT_MS);
    await view.type('1 mile, easy pace');
    await tick(WAIT_MS);
    mockServer.wait = { save: new Promise(() => undefined) };
    await act(async () => { read.open(); });
    await tick(1);
    // The phone ends the app: what it had written down by now is all that is left, not what a page saves on its way out.
    const kept = await AsyncStorage.getItem(autosaveMirrorKey('plan-1'));
    await view.unmount();
    await AsyncStorage.setItem(autosaveMirrorKey('plan-1'), kept ?? '');
    mockServer.wait = {};
    client.clear();
    const again = await openBuilder();
    await settle();
    expect(mockServer.notes).toEqual(['1 mile, easy pace']);
    expect(again.box().props.value).toBe('1 mile, easy pace');
  });

  it('s17 an exercise deleted and added again stays when a later read fails', async () => {
    mockServer = new PlanServer([{}, { exercise_external_id: 'seed:legs-001' }]);
    const view = await openBuilder();
    await view.press('Remove exercise', 1);
    await settle();
    await view.addSquat();
    await settle();
    const get = jest.spyOn(mockServer, 'get');
    get.mockRejectedValueOnce({ isAxiosError: true, response: { status: 402, data: {} } });
    await view.type('Slow', 0);
    await settle();
    await view.type('Slow down', 0);
    await settle();
    await settle();
    expect(mockServer.rows.map((r) => [r.exercise_external_id, r.notes])).toEqual([['bench', 'Slow down'], ['seed:legs-001', null]]);
    expect(view.box(1).props.value).toBe('');
  });
});

describe('ROW-NOTE-M: the old unit marker', () => {
  const marked = () => new PlanServer([
    { exercise_external_id: 'plank', unit: 'seconds', notes: 'SECONDS. Hold the line' },
    { notes: 'REPS. Elbows in' },
    { exercise_external_id: 'plank', unit: undefined, notes: 'SECONDS.' },
  ]);

  it('m1 is never shown, and stays in front of what the coach writes', async () => {
    mockServer = marked();
    const view = await openBuilder();
    expect([0, 1, 2].map((i) => view.box(i).props.value)).toEqual(['Hold the line', 'Elbows in', '']);
    expect(JSON.stringify(view.toJSON())).not.toMatch(/SECONDS\.|REPS\./);
    await view.type('Hold still', 0);
    await settle();
    expect(mockServer.notes[0]).toBe('SECONDS. Hold still');
    expect(view.box(0).props).toMatchObject({ value: 'Hold still', maxLength: 500 - 'SECONDS. '.length });
    expect(mockServer.notes[1]).toBe('REPS. Elbows in');
  });

  it('m2 a cleared note leaves the exercise counted in seconds', async () => {
    mockServer = marked();
    const view = await openBuilder();
    await view.type('', 0);
    await view.type('Knees down', 2);
    await settle();
    expect([mockServer.notes[0], mockServer.notes[2]]).toEqual([null, 'SECONDS. Knees down']);
    await view.type('', 2);
    await settle();
    expect([mockServer.notes[0], mockServer.notes[2]]).toEqual([null, null]);
    expect([mockServer.rows[0].unit, mockServer.rows[2].unit]).toEqual(['seconds', 'seconds']);
  });

  it('m3 a coach who writes that word does not change how the exercise is counted', async () => {
    const view = await openBuilder();
    await view.addSquat();
    await view.type('SECONDS. count, not reps', 1);
    await settle();
    expect(mockServer.saves[0].at(-1)?.payload).toMatchObject({ unit: 'reps', notes: 'SECONDS. count, not reps' });
  });
});

describe('ROW-NOTE-M: saving with the save button', () => {
  it('p1 with autosave off nothing is sent until the button, which sends the note, and a cleared one not at all', async () => {
    mockAutosave = false;
    mockServer = new PlanServer([{}, { exercise_external_id: 'seed:legs-001', notes: 'Old' }]);
    client.setQueryData(['workout-plans', 'plan-1'], (await mockServer.get('/workout-plans/plan-1')).data);
    const view = await openBuilder();
    await view.type('1 mile, easy pace ', 0);
    await view.type(' ', 1);
    await settle();
    expect(mockServer.saves).toHaveLength(0);
    await act(async () => { await fireEvent.press(view.getByText('Save changes')); });
    expect(mockServer.puts).toHaveLength(1);
    expect(mockServer.puts[0].map((r) => r.notes)).toEqual(['1 mile, easy pace', undefined]);
  });

  it('p2 a new workout keeps the note typed before its first save', async () => {
    mockParams = {};
    const view = await openBuilder();
    await act(async () => { await fireEvent.changeText(view.getByLabelText('Plan name'), 'Run day'); });
    // BUILDER-TOP-2-M: the exercise makes that save. It does not arrive, so a note is typed before one does.
    jest.spyOn(mockServer, 'post').mockRejectedValueOnce({ isAxiosError: true, code: 'ERR_NETWORK' });
    await view.addSquat();
    await settle();
    await view.type('1 mile, easy pace');
    await closeRow(view);
    await act(async () => { await fireEvent.press(view.getByText('Try again')); });
    await settle();
    expect(mockServer.puts[0]).toMatchObject([{ exercise_external_id: 'seed:legs-001', notes: '1 mile, easy pace' }]);
  });
});
