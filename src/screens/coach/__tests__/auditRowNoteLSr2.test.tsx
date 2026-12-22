/**
 * AUDIT LS round 2 (LS lens), growth-project-mobile#1110: the failing cases of B1 to B4 and C1.
 * The stand-in server answers as the backend's autosave service does: every save gives every row a new id and the plan a
 * new lock token, a token or a base that is not the newest is a 409, and an id that is gone is a 400.
 */
import React from 'react';
import { Alert, AppState } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { queryClient as appQueryClient } from '../../../services/queryClient';
import CoachWorkoutBuilderScreen from '../CoachWorkoutBuilderScreen';

type Row = { id: string; exercise_external_id: string; order: number; sets: number; reps_or_duration_seconds: number; unit?: string; weight_lbs: number | null; rest_seconds: number | null; superset_group_id: string | null; notes: string | null };
type Op = { op: string; row_id?: string; row_ids?: string[]; meta?: { name?: string }; payload?: Partial<Row> };
type Body = { ops?: Op[]; lock_token?: string; base_revision_index?: number; name?: string };

const mockServer = {
  online: true, readMs: 200, saveMs: 200, seq: 0, version: 0, name: '', rows: [] as Row[], puts: 0,
  start(kinds: string[]) { Object.assign(this, { online: true, readMs: 200, saveMs: 200, version: 1, name: 'Old name', puts: 0 }); this.store(kinds.map((k) => ({ exercise_external_id: k }))); },
  store(rows: Partial<Row>[]) {
    this.rows = rows.map((r, i) => ({ sets: 3, reps_or_duration_seconds: 10, unit: 'reps', weight_lbs: null, rest_seconds: 60, superset_group_id: null, notes: null, ...r, order: i + 1, id: `00000000-0000-4000-8000-${String((this.seq += 1)).padStart(12, '0')}` }) as Row);
  },
  elsewhere(change: (rows: Row[]) => Partial<Row>[]) { this.store(change(this.rows.map((r) => ({ ...r })))); this.version += 1; },
  get token() { return String(this.version).padStart(16, 'a'); },
  async wait(ms: number) { await new Promise((r) => setTimeout(r, this.online ? ms : 1)); if (!this.online) throw { isAxiosError: true, message: 'Network Error', code: 'ERR_NETWORK' }; },
  no(status: number, code: string): never { throw { isAxiosError: true, response: { status, headers: {}, data: { code, error: code, head_revision_index: this.version, lock_token: this.token } } }; },
  async get(url: string) {
    if (!/^\/workout-plans\/[^/]+$/.test(url)) throw new Error(`no answer for ${url}`);
    await this.wait(this.readMs);
    return { data: { id: 'plan-1', coach_id: 'c1', name: this.name, type: 'strength', duration_estimate_minutes: 45, created_at: '', updated_at: '', archived_at: null, exercises: this.rows.map((r) => ({ ...r, workout_plan_id: 'plan-1' })) } };
  },
  async patch(url: string, body: Body) {
    await this.wait(this.saveMs);
    if (!url.endsWith('/autosave')) { this.name = body.name ?? this.name; return { data: { id: 'plan-1' } }; }
    if (body.lock_token !== this.token) this.no(409, 'autosave_lock_stale');
    if (body.base_revision_index !== this.version) this.no(409, 'autosave_conflict_retry');
    let rows = this.rows.map((r) => ({ ...r }));
    let name = this.name;
    for (const op of body.ops ?? []) {
      if (op.row_id && !rows.some((r) => r.id === op.row_id)) this.no(400, 'not_a_live_row');
      if (op.op === 'plan_meta') name = op.meta?.name ?? name;
      if (op.op === 'remove_exercise') rows = rows.filter((r) => r.id !== op.row_id);
      if (op.op === 'reorder') rows = (op.row_ids ?? []).map((id) => rows.find((r) => r.id === id) as Row);
      if (op.op === 'upsert_exercise') {
        if (op.row_id) rows = rows.map((r) => (r.id === op.row_id ? { ...r, ...op.payload, id: r.id } : r));
        else rows.push({ ...op.payload, id: '' } as Row);
      }
    }
    this.name = name;
    this.store(rows);
    this.version += 1;
    return { data: { head_revision_index: this.version, lock_token: this.token, saved_at: '2026-12-22T00:00:00.000Z' } };
  },
  async put(_url: string, body: Partial<Row>[] | { exercises: Partial<Row>[] }) {
    await this.wait(this.saveMs);
    this.store((Array.isArray(body) ? body : body.exercises).map((r) => ({ ...r, weight_lbs: r.weight_lbs ?? null, rest_seconds: r.rest_seconds ?? null, superset_group_id: r.superset_group_id ?? null, notes: r.notes ?? null })));
    this.version += 1;
    this.puts += 1;
    return { data: this.rows };
  },
};
jest.mock('../../../services/api', () => ({ __esModule: true, default: {
  get: (u: string) => mockServer.get(u), patch: (u: string, b: Body) => mockServer.patch(u, b),
  put: (u: string, b: Partial<Row>[]) => mockServer.put(u, b), post: () => Promise.reject(new Error('not used here')),
} }));
jest.mock('../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: {
  getById: (id: string) => Promise.resolve({ data: { id, name: id } }),
  search: ({ q }: { q: string }) => Promise.resolve({ data: { items: [{ id: q, name: `Add ${q}`, bodyPart: 'legs' }], nextCursor: null, total: 1 } }),
} }));
jest.mock('../../../api/aiBuilderApi', () => ({ ...jest.requireActual('../../../api/aiBuilderApi'), aiBuilderApi: { getStatus: () => Promise.resolve(null) } }));
jest.mock('../../../config/featureFlags', () => ({ featureFlags: { mwbAutosave: true }, isFeatureEnabled: () => false }));
jest.mock('../../client/wearables/components/useReduceMotion', () => ({ __esModule: true, useReduceMotion: () => true }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
const mockLine = new Set<(s: { isConnected: boolean }) => void>();
jest.mock('@react-native-community/netinfo', () => ({ __esModule: true, default: {
  addEventListener: (f: (s: { isConnected: boolean }) => void) => { mockLine.add(f); return () => { mockLine.delete(f); }; },
  fetch: () => Promise.resolve({ isConnected: true }),
} }));
const mockNav = { leave: new Set<() => void>(), goBack: jest.fn() };
jest.mock('@react-navigation/native', () => {
  const navigation = { goBack: () => mockNav.goBack(), replace: jest.fn(), navigate: jest.fn(), addListener: (_e: string, f: () => void) => { mockNav.leave.add(f); return () => { mockNav.leave.delete(f); }; } };
  return { __esModule: true, useRoute: () => ({ name: 'CoachWorkoutBuilder', params: { planId: 'plan-1' } }), useNavigation: () => navigation };
});

const wait = async (ms: number) => { for (let left = ms; left > 0; left -= 50) await act(async () => { await jest.advanceTimersByTimeAsync(Math.min(50, left)); }); };
const line = (on: boolean) => act(async () => { mockServer.online = on; mockLine.forEach((f) => f({ isConnected: on })); });
let client: QueryClient;
let saved: string[];
beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  mockServer.start(['bench', 'plank', 'squat']);
  mockNav.leave.clear();
  mockNav.goBack.mockClear();
  mockLine.clear();
  client = new QueryClient({ defaultOptions: appQueryClient.getDefaultOptions() });
  saved = [];
  jest.spyOn(Alert, 'alert').mockImplementation((title) => { saved.push(title); });
  jest.spyOn(AppState, 'addEventListener').mockImplementation((() => ({ remove: () => undefined })) as never);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => { client.clear(); jest.useRealTimers(); jest.restoreAllMocks(); });

async function open() {
  const v = await render(
    <SafeAreaInsetsContext.Provider value={{ top: 47, bottom: 34, left: 0, right: 0 }}>
      <QueryClientProvider client={client}><CoachWorkoutBuilderScreen /></QueryClientProvider>
    </SafeAreaInsetsContext.Provider>,
  );
  await wait(1000);
  const press = (label: string, at = 0) => act(async () => { await fireEvent.press(v.getAllByLabelText(label)[at]); });
  return {
    press,
    sets: () => v.getAllByLabelText('Sets').map((x) => x.props.value as string),
    name: () => v.getByLabelText('Plan name').props.value as string,
    rename: (t: string) => act(async () => { await fireEvent.changeText(v.getByLabelText('Plan name'), t); }),
    note: (t: string, row = 0) => act(async () => { await fireEvent.changeText(v.getByTestId(`row-${row}-note`), t); }),
    notes: () => v.getAllByTestId(/^row-\d+-note$/).map((x) => x.props.value as string),
    add: async (kind: string) => {
      await act(async () => { await fireEvent.changeText(v.getByLabelText('Search exercise catalog'), kind); });
      await wait(500);
      await act(async () => { await fireEvent.press(v.getByText(`Add ${kind}`)); });
    },
    save: () => act(async () => { await fireEvent.press(v.getByTestId('builder-save')); }),
    saveState: () => v.getByTestId('builder-save').props.accessibilityState as { busy?: boolean; disabled?: boolean },
    leave: async () => { await act(async () => { mockNav.leave.forEach((f) => f()); }); await v.unmount(); },
  };
}
/** Left with no line; a minute later the line is back and the workout is opened again. */
async function backWithTheLine(page: { leave: () => Promise<void> }) {
  await page.leave();
  await wait(60_000);
  await line(true);
  const again = await open();
  await wait(5000);
  return again;
}

describe('LS B1: Save changes, after the workout was changed on a tablet', () => {
  it('keeps the sets the tablet gave the last exercise, also when nothing was typed here', async () => {
    const page = await open();
    mockServer.elsewhere((rows) => rows.map((r) => (r.exercise_external_id === 'squat' ? { ...r, sets: 9, weight_lbs: 95 } : r)));
    await page.save();
    await wait(1500);
    const justSaved = mockServer.rows.map((r) => r.sets);
    await page.leave();
    await wait(20_000);
    expect({ told: saved, justSaved, later: mockServer.rows.map((r) => [r.sets, r.weight_lbs]) }).toEqual({ told: ['Plan saved'], justSaved: [3, 3, 9], later: [[3, null], [3, null], [9, 95]] });
  });
  it('and with a note typed here, the tablet\'s new name of the workout', async () => {
    const page = await open();
    await page.note('1 mile, easy pace');
    await wait(5000);
    mockServer.elsewhere((rows) => rows);
    mockServer.name = 'Name from the tablet';
    await page.save();
    await wait(1500);
    await page.leave();
    await wait(20_000);
    expect({ name: mockServer.name, note: mockServer.rows[0]?.notes }).toEqual({ name: 'Name from the tablet', note: '1 mile, easy pace' });
  });
});

describe('LS B3: Save changes on a slow line', () => {
  it('a second tap half a second later does not save again and does not close a second page', async () => {
    Object.assign(mockServer, { readMs: 1000, saveMs: 300 });
    const page = await open();
    await wait(1000);
    await page.press('Increase sets');
    await page.save();
    await wait(500);
    await page.save();
    await wait(8000);
    expect({ saves: mockServer.puts, told: saved, pagesClosed: mockNav.goBack.mock.calls.length }).toEqual({ saves: 1, told: ['Plan saved'], pagesClosed: 1 });
  });
  it('the button says it is busy from the tap on', async () => {
    Object.assign(mockServer, { readMs: 1000, saveMs: 300 });
    const page = await open();
    await wait(1000);
    await page.save();
    await wait(100);
    expect(page.saveState()).toMatchObject({ busy: true, disabled: true });
  });
});

describe('LS B2: what the coach took back with no line does not come back', () => {
  it('an exercise added by mistake and taken out again', async () => {
    const page = await open();
    await line(false);
    await page.add('deadlift');
    await wait(3000);
    await page.press('Remove exercise', 3);
    await wait(3000);
    const again = await backWithTheLine(page);
    expect({ server: mockServer.rows.map((r) => r.exercise_external_id), page: again.sets().length }).toEqual({ server: ['bench', 'plank', 'squat'], page: 3 });
  });
  it('a note typed on the wrong exercise and cleared again', async () => {
    const page = await open();
    await line(false);
    await page.note('Skip this one');
    await wait(3000);
    await page.note('');
    await wait(3000);
    const again = await backWithTheLine(page);
    expect({ server: mockServer.rows.map((r) => r.notes), page: again.notes() }).toEqual({ server: [null, null, null], page: ['', '', ''] });
  });
  it('one set more, then one less', async () => {
    const page = await open();
    await line(false);
    await page.press('Increase sets');
    await wait(3000);
    await page.press('Decrease sets');
    await wait(3000);
    const again = await backWithTheLine(page);
    expect({ server: mockServer.rows.map((r) => r.sets), page: again.sets() }).toEqual({ server: [3, 3, 3], page: ['3', '3', '3'] });
  });
});

describe('LS B4: a workout name typed with a pause between two words', () => {
  it('keeps the space, on the page and on the server', async () => {
    const page = await open();
    await page.rename('Leg ');
    await wait(3000);
    const afterThePause = page.name();
    await page.rename(`${afterThePause}day`);
    await wait(3000);
    expect({ afterThePause, page: page.name(), server: mockServer.name }).toEqual({ afterThePause: 'Leg ', page: 'Leg day', server: 'Leg day' });
  });
});

describe('LS C1: with the line up, an exercise taken out while it is being saved', () => {
  it.each([[2050, 100], [2050, 600], [2150, 300]])('stays out: the bin %d ms after it was added, the back arrow %d ms later', async (bin, back) => {
    mockServer.readMs = 1000;
    const page = await open();
    await wait(1000);
    await page.add('deadlift');
    await wait(bin);
    await page.press('Remove exercise', 3);
    await wait(back);
    await page.leave();
    await wait(20_000);
    expect(mockServer.rows.map((r) => r.exercise_external_id)).toEqual(['bench', 'plank', 'squat']);
  });
});
