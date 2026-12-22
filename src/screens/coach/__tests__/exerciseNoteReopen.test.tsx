/**
 * m#1110, review round 1 (LO lens): a coach writes a note, leaves the page, and opens the workout again. Red at
 * 0f59383daf979be2d32acd48d738404342112b0d: B1 (what was typed is lost), B2 (old words go over newer ones on the
 * server), B3 (a slow connection leaves every later save of the visit refused).
 *
 * The stand-in server keeps the rules of workout-builder-autosave.service.ts: the lock is checked first, every save
 * gives every row a new id, and a change that names an old id is refused with 400. Every answer takes a moment, as on
 * a phone, and time moves in 10 ms steps, so the page is drawn as often as it would be.
 */
import React from 'react';
import { AppState } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { queryClient as appQueryClient } from '../../../services/queryClient';
import CoachWorkoutBuilderScreen from '../CoachWorkoutBuilderScreen';

interface Row {
  id: string; order: number; exercise_external_id: string; sets: number; reps_or_duration_seconds: number; unit: string;
  rest_seconds: number | null; weight_lbs: number | null; superset_group_id: string | null; notes: string | null;
}
const mockServer = {
  rows: [] as Row[], name: 'Push day', head: 0, ids: 0, online: true, get: 80, patch: 120,
  uuid() { this.ids += 1; return `00000000-0000-4000-8000-${String(this.ids).padStart(12, '0')}`; },
  store(rows: Omit<Row, 'id' | 'order'>[]) { this.rows = rows.map((r, i) => ({ ...r, id: this.uuid(), order: i + 1 })); },
  reset() {
    this.ids = 0; this.head = 0; this.online = true; this.get = 80; this.patch = 120;
    this.store(['bench', 'squat', 'plank'].map((exercise_external_id) => ({ exercise_external_id, sets: 3, reps_or_duration_seconds: 10,
      unit: 'reps', rest_seconds: 60, weight_lbs: null, superset_group_id: null, notes: null })));
  },
  token() { return (this.head + 1).toString(16).padStart(16, 'a'); },
  plan() { return { id: 'plan-1', name: this.name, type: 'strength', client_id: null, is_template: false, duration_minutes: 45, exercises: this.rows.map((r) => ({ ...r })) }; },
  notes() { return this.rows.map((r) => r.notes); },
  refuse(status: number, data: object) { return { isAxiosError: true, message: `status ${status}`, response: { status, data } }; },
  /** One trip: the server does its part half way, and the phone hears of it at the end. */
  async trip<T>(ms: number, work: () => T, signal?: AbortSignal): Promise<T> {
    const gone = () => { if (signal?.aborted) throw { isAxiosError: true, code: 'ERR_CANCELED', name: 'CanceledError', message: 'canceled' }; };
    if (!this.online) throw { isAxiosError: true, code: 'ERR_NETWORK', message: 'Network Error' };
    await new Promise((r) => setTimeout(r, ms / 2)); gone();
    let answer: T | undefined; let refused: unknown;
    try { answer = work(); } catch (e) { refused = e; }
    await new Promise((r) => setTimeout(r, ms / 2)); gone();
    if (refused) throw refused;
    return answer as T;
  },
  autosave(body: any) {
    if (body.lock_token !== this.token()) throw this.refuse(409, { code: 'autosave_lock_stale', error: 'autosave_lock_stale', head_revision_index: this.head, lock_token: this.token() });
    const rows = this.rows.map((r) => ({ ...r }));
    const at = (id: string) => {
      const i = rows.findIndex((r) => r.id === id);
      if (i < 0) throw this.refuse(400, { message: `row_id ${id} is not a row of this plan` });
      return i;
    };
    for (const op of body.ops) {
      if (op.op === 'plan_meta') this.name = op.meta.name ?? this.name;
      if (op.op === 'remove_exercise') rows.splice(at(op.row_id), 1);
      if (op.op === 'upsert_exercise' && op.row_id) { const i = at(op.row_id); rows[i] = { ...rows[i], ...op.payload }; }
      if (op.op === 'upsert_exercise' && !op.row_id) rows.push({ ...op.payload, id: 'new' });
    }
    this.store(rows.map(({ id: _id, order: _order, ...r }) => r)); this.head += 1;
    return { data: { head_revision_index: this.head, lock_token: this.token(), saved_at: new Date().toISOString() } };
  },
};
jest.mock('../../../services/api', () => ({ __esModule: true, default: {
  get: (url: string, o?: any) => mockServer.trip(mockServer.get, () => ({ data: url.endsWith('/plan-1') ? mockServer.plan() : [] }), o?.signal),
  patch: (_url: string, body: any, o?: any) => mockServer.trip(mockServer.patch, () => mockServer.autosave(body), o?.signal),
  put: jest.fn(), post: jest.fn() } }));
jest.mock('../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: { getById: (id: string) => Promise.resolve({ data: { id, name: id } }), search: jest.fn() } }));
jest.mock('../../../api/aiBuilderApi', () => ({ ...jest.requireActual('../../../api/aiBuilderApi'), aiBuilderApi: { getStatus: () => Promise.resolve(null) } }));
jest.mock('../../../config/featureFlags', () => ({ featureFlags: { mwbAutosave: true }, isFeatureEnabled: () => false }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
const mockLeaving = new Set<() => void>();
jest.mock('@react-navigation/native', () => ({ __esModule: true,
  useRoute: () => ({ name: 'CoachWorkoutBuilder', params: { planId: 'plan-1' } }),
  useNavigation: () => ({ goBack: jest.fn(), replace: jest.fn(), navigate: jest.fn(),
    addListener: (_e: string, f: () => void) => { mockLeaving.add(f); return () => mockLeaving.delete(f); } }) }));

const wait = async (ms: number) => { for (let left = ms; left > 0; left -= 10) await act(async () => { await jest.advanceTimersByTimeAsync(Math.min(10, left)); }); };
const signal = (online: boolean) => act(async () => { mockServer.online = online; (NetInfo as any).__setState({ isConnected: online, isInternetReachable: online }); });
let client: QueryClient;
beforeEach(async () => {
  jest.useFakeTimers(); await AsyncStorage.clear(); mockLeaving.clear(); mockServer.reset(); (NetInfo as any).__reset();
  client = new QueryClient({ defaultOptions: appQueryClient.getDefaultOptions() });
  jest.spyOn(console, 'error').mockImplementation(() => undefined); jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  jest.spyOn(AppState, 'addEventListener').mockImplementation((() => ({ remove: () => undefined })) as never);
});
afterEach(() => { client.clear(); jest.useRealTimers(); jest.restoreAllMocks(); });

async function open() {
  const v = await render(<SafeAreaInsetsContext.Provider value={{ top: 47, bottom: 34, left: 0, right: 0 }}><QueryClientProvider client={client}><CoachWorkoutBuilderScreen /></QueryClientProvider></SafeAreaInsetsContext.Provider>);
  await wait(400);
  return {
    box: () => v.queryByTestId('row-0-note')?.props.value,
    type: (text: string, row = 0) => act(async () => { await fireEvent.changeText(v.getByTestId(`row-${row}-note`), text); }),
    back: () => act(async () => { mockLeaving.forEach((f) => f()); await v.unmount(); }),
  };
}
/** Opens the workout again and gives what the server holds and what the coach reads after ten quiet seconds. */
async function reopen() { const v = await open(); await wait(10_000); return { server: mockServer.notes(), box: v.box() }; }

describe('m#1110: the note is there when the workout is opened again', () => {
  it('B1: Back half a second after the last letter of the first note of a visit', async () => {
    const v = await open(); await v.type('1 mile, easy pace'); await wait(500); await v.back(); await wait(3000);
    expect(await reopen()).toEqual({ server: ['1 mile, easy pace', null, null], box: '1 mile, easy pace' });
  });

  it('B1: a note written with no connection, kept on the phone, then opened with one', async () => {
    const v = await open(); await signal(false); await v.type('1 mile, easy pace'); await wait(3000); await v.back(); await signal(true); await wait(1000);
    expect(await reopen()).toEqual({ server: ['1 mile, easy pace', null, null], box: '1 mile, easy pace' });
  });

  it('B1: the same Back, and the workout opened again eleven minutes later: no exercise is removed', async () => {
    const v = await open(); await v.type('1 mile, easy pace'); await wait(500); await v.back();
    await act(async () => { await jest.advanceTimersByTimeAsync(11 * 60_000); });
    expect(await reopen()).toEqual({ server: ['1 mile, easy pace', null, null], box: '1 mile, easy pace' });
  });

  it('B2: a note changed a second time, and Back half a second later: the box shows the new words', async () => {
    const v = await open(); await v.type('1 mile'); await wait(3000); await v.type('1 mile, easy pace'); await wait(500); await v.back(); await wait(3000);
    expect(await reopen()).toEqual({ server: ['1 mile, easy pace', null, null], box: '1 mile, easy pace' });
  });

  it('B2: the server has the new words and the phone left before the answer: they are not put back to the old ones', async () => {
    const v = await open(); await v.type('1 mile'); await wait(3000); await v.type('1 mile, easy pace');
    for (let i = 0; i < 200 && mockServer.notes()[0] !== '1 mile, easy pace'; i += 1) await wait(10);
    await v.back(); await wait(3000);
    expect(mockServer.notes()[0]).toBe('1 mile, easy pace');
    expect(await reopen()).toEqual({ server: ['1 mile, easy pace', null, null], box: '1 mile, easy pace' });
  });

  // Ask AI on the program page changes a day's workout on the server and does not refresh the phone's kept copy of it.
  it.each([['by Ask AI on the program page a minute ago', 1], ['on a tablet six minutes ago', 6]])('B2: the plan was changed %s: a note typed now does not put the old plan back', async (_who, minutes) => {
    const v = await open(); await wait(500); await v.back();
    mockServer.store(mockServer.rows.map(({ id: _id, order: _order, ...r }, i) => (i === 0 ? r : { ...r, sets: 5, notes: 'New since then' }))); mockServer.head += 1;
    await act(async () => { await jest.advanceTimersByTimeAsync(minutes * 60_000); });
    const again = await open(); await wait(2000); await again.type('1 mile'); await wait(6000);
    expect(mockServer.notes()).toEqual(['1 mile', 'New since then', 'New since then']);
    expect(mockServer.rows.map((r) => r.sets)).toEqual([3, 5, 5]);
  });

  it('B3: on a slow connection, a second edit one second after the first: the next note is still saved', async () => {
    mockServer.get = 400; mockServer.patch = 600;
    const v = await open(); await wait(400); await v.type('1 mile'); await wait(1000); await v.type('1 mile, easy pace'); await wait(6000);
    await v.type('Pause at the bottom', 1); await wait(6000);
    expect(mockServer.notes()).toEqual(['1 mile, easy pace', 'Pause at the bottom', null]);
  });
});
