/**
 * LS round 2: the seam between "Add content" of a package and the builder of a workout. The real page, the real form, the real
 * picker, the real builder and one query cache with the app's own settings; one stand-in server that can be slow or lost.
 */
import React from 'react';
import { Alert } from 'react-native';
import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { queryClient as appClient } from '../../../services/queryClient';
import { authEvents } from '../../../utils/authEvents';
import CoachWorkoutBuilderScreen from '../CoachWorkoutBuilderScreen';
import CoachPackageContentsScreen from '../payments/CoachPackageContentsScreen';
import ProgramsLibraryScreen from '../programs/ProgramsLibraryScreen';

interface Plan { id: string; name: string; rows: object[]; key?: string }
const LOST = { isAxiosError: true, code: 'ERR_NETWORK', message: 'Network Error' };
const mockServer = {
  plans: [] as Plan[], sent: [] as unknown[], planId: undefined as string | undefined, n: 0,
  listTakes: 100, listLost: false, putTakes: 300, putLost: false, postAnswerLost: false, reads: 0,
  body: (p: Plan) => ({ id: p.id, name: p.name, type: 'strength', duration_estimate_minutes: 45, coach_id: 'c', created_at: 'x', updated_at: 'x', archived_at: null,
    exercises: p.rows.map((r, i) => ({ rest_seconds: 60, weight_lbs: null, superset_group_id: null, notes: null, unit: 'reps', ...r, id: `10000000-0000-4000-8000-00000000000${i}`, order: i + 1 })) }),
  async get(url: string) {
    if (url.endsWith('/saved-workouts')) {
      this.reads += 1;
      // The list as it is when the question comes in; the answer is on its way for `listTakes`.
      const items = this.plans.map((p) => ({ id: p.id, name: p.name, type: 'strength', duration_estimate_minutes: 45, exercise_count: p.rows.length, updated_at: 'x' }));
      const lost = this.listLost;
      await new Promise((r) => setTimeout(r, this.listTakes));
      if (lost) throw LOST;
      return { data: { items, next_cursor: null } };
    }
    await new Promise((r) => setTimeout(r, 100));
    if (url.endsWith('/contents')) return { data: { contents: [] } };
    if (url === '/v1/coach/programs') return { data: { items: [], next_cursor: null, goal_tags: [] } };
    if (url.startsWith('/workout-plans/')) return { data: this.body(this.plans.find((p) => url.includes(p.id)) as Plan) };
    return { data: {} };
  },
  async post(url: string, body: any, config?: { headers?: Record<string, string> }) {
    await new Promise((r) => setTimeout(r, 100));
    if (url.endsWith('/contents')) { this.sent.push(body); return { data: {} }; }
    const key = config?.headers?.['Idempotency-Key'];
    let p = this.plans.find((q) => q.key !== undefined && q.key === key);
    if (!p) { this.n += 1; p = { id: `new-${this.n}`, name: body.name, rows: [], key }; this.plans.unshift(p); }
    if (this.postAnswerLost) { this.postAnswerLost = false; throw LOST; }
    return { data: this.body(p) };
  },
  async put(url: string, body: any) {
    await new Promise((r) => setTimeout(r, this.putTakes));
    if (this.putLost) throw LOST;
    const p = this.plans.find((q) => url.includes(q.id)) as Plan;
    p.rows = body.rows;
    return { data: this.body(p).exercises };
  },
  async patch(url: string, body: any) { await new Promise((r) => setTimeout(r, 100)); const p = this.plans.find((q) => url.includes(q.id)) as Plan; if (body.name) p.name = body.name; return { data: this.body(p) }; },
};
jest.mock('../../../services/api', () => ({ __esModule: true, coachApi: {}, default: {
  get: (u: string) => mockServer.get(u), post: (u: string, b: unknown, c: undefined) => mockServer.post(u, b, c), put: (u: string, b: unknown) => mockServer.put(u, b),
  patch: (u: string, b: unknown) => mockServer.patch(u, b), delete: async () => ({ data: {} }),
} }));
jest.mock('../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: {
  getById: async (id: string) => ({ data: { id, name: `Name ${id}` } }),
  search: async () => ({ data: { items: [{ id: 'squat', name: 'Found exercise', bodyPart: 'legs' }], nextCursor: null, total: 1 } }),
} }));
jest.mock('../../../api/aiBuilderApi', () => ({ ...jest.requireActual('../../../api/aiBuilderApi'), aiBuilderApi: { getStatus: async () => ({ state: 'paused' }) } }));
jest.mock('../../../config/featureFlags', () => ({ featureFlags: { mwbAutosave: true, mwbPrograms: true }, isFeatureEnabled: () => false }));
jest.mock('../../client/wearables/components/useReduceMotion', () => ({ __esModule: true, useReduceMotion: () => true }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null, MaterialIcons: () => null, Feather: () => null }));
jest.mock('../../../components/StatusBarBand', () => ({ ForestStatusBar: () => null, useStatusBarBand: () => undefined }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn() }));
const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useRoute: () => ({ name: 'B', params: { planId: mockServer.planId } }),
  useNavigation: () => ({ goBack: jest.fn(), replace: jest.fn(), navigate: mockNavigate, setOptions: jest.fn(), addListener: () => () => undefined }),
  useFocusEffect: jest.fn(),
}));

let client: QueryClient;
let alert: jest.SpyInstance;
const nav = { goBack: jest.fn(), navigate: jest.fn(), addListener: () => () => undefined };
const pass = async (ms: number) => { for (let at = 0; at < ms; at += 100) await act(async () => { await jest.advanceTimersByTimeAsync(100); }); };
/** The page of the package stays drawn under its tab; `over` is what stands over it. */
const page = (over?: React.ReactElement) => (
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } }}>
    <QueryClientProvider client={client}>
      <CoachPackageContentsScreen navigation={nav as never} route={{ params: { packageId: 'pkg1', title: 'Elite' } } as never} />
      {over}
    </QueryClientProvider>
  </SafeAreaProvider>
);
async function start() {
  const v = await render(page());
  await pass(500);
  const press = (l: string) => act(async () => { await fireEvent.press(v.getByLabelText(l)); });
  const openAdd = async (wait: number) => {
    await act(async () => { await fireEvent.press(v.getByTestId('content-add-button')); });
    await press('Workout plan');
    await pass(wait);
  };
  const closeAdd = async () => { await press('Cancel'); await pass(200); };
  const over = async (el?: React.ReactElement) => { await act(async () => { await v.rerender(page(el)); }); await pass(1_000); };
  const make = async (withExercise = true) => {
    await over(<CoachWorkoutBuilderScreen />);
    await act(async () => { await fireEvent.changeText(v.getByLabelText('Plan name'), 'Pull day'); });
    if (withExercise) {
      await act(async () => { await fireEvent.changeText(v.getByLabelText('Search exercise catalog'), 'squat'); });
      await pass(1_000);
      await act(async () => { await fireEvent.press(v.getByText('Found exercise')); });
    }
    await save();
  };
  const save = () => act(async () => { await fireEvent.press(v.getByTestId('builder-save')); });
  return { v, press, openAdd, closeAdd, over, make, save };
}
beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  Object.assign(mockServer, { plans: [{ id: 'w2', name: 'Leg day', rows: [{ exercise_external_id: 'lunge', sets: 3, reps_or_duration_seconds: 10 }] }], sent: [], planId: undefined, n: 0, listTakes: 100, listLost: false, putTakes: 300, putLost: false, postAnswerLost: false, reads: 0 });
  client = new QueryClient({ defaultOptions: appClient.getDefaultOptions() });
});
afterEach(async () => { await cleanup(); authEvents.emit('logout'); client.clear(); jest.useRealTimers(); jest.restoreAllMocks(); });

it('A1 the whole way: Add content, close, a new workout with one exercise, Add content again, pick it, add it', async () => {
  const p = await start();
  await p.openAdd(500);
  expect(p.v.getByLabelText('Leg day, 1 exercise')).toBeTruthy();
  await p.closeAdd();
  await p.make();
  await pass(1_000);
  await p.over();
  await p.openAdd(500);
  await p.press('Pull day, 1 exercise');
  await act(async () => { await fireEvent.press(p.v.getByTestId('content-attach-submit')); });
  await pass(300);
  expect(mockServer.sent).toEqual([expect.objectContaining({ asset_type: 'workout_plan', asset_id: 'new-1', display_title: 'Pull day' })]);
});

it('A2 Add content is open while the exercises are still on their way: the workout comes by itself', async () => {
  const p = await start();
  mockServer.putTakes = 5_000;
  await p.make();
  await pass(500);
  await p.over(); // to the other tab in the middle of the save
  await p.openAdd(1_000);
  expect(p.v.getByLabelText('Leg day, 1 exercise')).toBeTruthy();
  expect(p.v.queryByLabelText(/^Pull day/)).toBeNull();
  await pass(5_000);
  expect(p.v.getByLabelText('Pull day, 1 exercise')).toBeTruthy();
});

// C1, red at a6e831c7: a first read is not stopped by the refresh, so the older answer stays until the list is opened again.
it('A3 the list was asked for before the exercises landed and answers after them, the form open: the newer list counts', async () => {
  const p = await start();
  mockServer.putTakes = 2_000;
  mockServer.listTakes = 3_000;
  await p.make();
  await pass(300);
  await p.over();
  await p.openAdd(8_000);
  expect(p.v.getByLabelText('Pull day, 1 exercise')).toBeTruthy();
});

it('A4 the same with the form closed and opened again before the older answer is there', async () => {
  const p = await start();
  await p.openAdd(500);
  mockServer.listTakes = 8_000;
  mockServer.putTakes = 3_000;
  await p.make();
  await pass(100);
  await p.over();
  await p.closeAdd();
  await p.openAdd(500); // asks for the list, the exercises not there yet
  await p.closeAdd();
  await pass(2_500); // the exercises land, the list still on its way
  expect(mockServer.plans[0].rows).toHaveLength(1);
  await p.openAdd(20_000);
  expect(p.v.getByLabelText('Pull day, 1 exercise')).toBeTruthy();
});

it('A5 a slow line: what is seen while the list is read again', async () => {
  const p = await start();
  await p.openAdd(500);
  await p.closeAdd();
  await p.make();
  await pass(1_000);
  await p.over();
  mockServer.listTakes = 6_000;
  await p.openAdd(3_000);
  const seen = { older: p.v.queryAllByLabelText('Leg day, 1 exercise').length, made: p.v.queryAllByLabelText(/^Pull day/).length, busy: p.v.queryAllByLabelText('Loading your library').length };
  await pass(4_000);
  expect(p.v.getByLabelText('Pull day, 1 exercise')).toBeTruthy();
  expect(seen).toEqual({ older: 1, made: 0, busy: 0 }); // N1: the older list, with no sign that it is being read. As on main.
});

it('A6 a lost line after the save: the list says that it could not be read again', async () => {
  const p = await start();
  await p.openAdd(500);
  await p.closeAdd();
  await p.make();
  await pass(1_000);
  await p.over();
  mockServer.listLost = true;
  await p.openAdd(15_000);
  expect(p.v.getByLabelText('Leg day, 1 exercise')).toBeTruthy();
  expect(p.v.queryByLabelText(/^Pull day/)).toBeNull();
  expect(p.v.queryAllByLabelText('Try again').length + p.v.queryAllByText(/could not|connection|offline/i).length).toBeGreaterThan(0); // C2, red at a6e831c7
});

it('A7 a lost line and nothing known: says so, not that there are none', async () => {
  const p = await start();
  mockServer.listLost = true;
  await p.openAdd(15_000);
  expect(p.v.queryByText(/No saved workouts yet/)).toBeNull();
  expect(p.v.getByText(/^Could not load your programs/i)).toBeTruthy();
});

it('A8 only a workout without an exercise: Add content does not say that there are no saved workouts, while Saved workouts shows one', async () => {
  mockServer.plans = [];
  const p = await start();
  await p.make(false);
  await pass(1_000);
  await p.over(<ProgramsLibraryScreen />);
  await act(async () => { await fireEvent.press(p.v.getAllByText('Saved workouts')[0]); });
  await pass(500);
  expect(p.v.getByLabelText(/^Pull day, strength, 0 exercises/)).toBeTruthy();
  await p.over();
  await p.openAdd(500);
  expect(p.v.queryByLabelText(/^Pull day/)).toBeNull();
  expect(p.v.queryByText('No saved workouts yet. Build one in Programs, Saved workouts.')).toBeNull(); // C3, red at a6e831c7
});

it('A9 the exercises are lost on the way, Create plan is tapped again: one workout, with its exercise, once in the list', async () => {
  const p = await start();
  mockServer.putLost = true;
  await p.make();
  await pass(1_500);
  expect(alert).toHaveBeenLastCalledWith('Could not save workout', expect.any(String));
  mockServer.putLost = false;
  await p.save();
  await pass(1_500);
  await p.over();
  await p.openAdd(500);
  expect(p.v.getAllByLabelText('Pull day, 1 exercise')).toHaveLength(1);
  expect(mockServer.plans.map((q) => q.name)).toEqual(['Pull day', 'Leg day']);
});

it('A10 the answer to the making is lost, Create plan is tapped again: the same', async () => {
  const p = await start();
  mockServer.postAnswerLost = true;
  await p.make();
  await pass(1_500);
  await p.save();
  await pass(1_500);
  await p.over();
  await p.openAdd(500);
  expect(p.v.getAllByLabelText('Pull day, 1 exercise')).toHaveLength(1);
  expect(mockServer.plans.map((q) => q.name)).toEqual(['Pull day', 'Leg day']);
});

it('A11 as on main: Contact support under a failed list goes to another page, and the form stays open over it', async () => {
  const p = await start();
  mockServer.listLost = true;
  await p.openAdd(15_000);
  mockNavigate.mockClear();
  await p.press('Contact support');
  await pass(500);
  expect(mockNavigate).toHaveBeenCalledWith('SupportInbox');
  expect(p.v.getByTestId('content-attach-form')).toBeTruthy();
});
