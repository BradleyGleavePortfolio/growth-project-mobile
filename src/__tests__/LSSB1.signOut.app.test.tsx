/** LS-1238 round 1: attacks on readUnsynced. Real: authActions, queues, workout database code, session store. */
type Step = () => Promise<unknown>;
const mockWell: Step = async () => undefined;
const mockPhone: { open: Step; ask: Step; wipe: Step; db: unknown } = { open: mockWell, ask: mockWell, wipe: mockWell, db: null };
let mockSignal = true;
jest.mock('expo-sqlite', () => ({
  openDatabaseAsync: async (name: string) => {
    const real = jest.requireActual('../offline/__fixtures__/phoneDatabase');
    if (name !== ':memory:') return real.openDatabaseAsync();
    await mockPhone.open();
    mockPhone.db ??= await real.openDatabaseAsync();
    const db = mockPhone.db as { getFirstAsync: (s: string, v: unknown[]) => Promise<unknown>; runAsync: (s: string, v: unknown[]) => Promise<unknown> };
    return {
      ...db,
      getFirstAsync: async (s: string, v: unknown[]) => { if (/COUNT/.test(s)) await mockPhone.ask(); return db.getFirstAsync(s, v); },
      runAsync: async (s: string, v: unknown[]) => { if (/^\s*DELETE/.test(s)) await mockPhone.wipe(); return db.runAsync(s, v); },
      closeAsync: async () => undefined,
    };
  },
}));
jest.mock('@react-native-community/netinfo', () => ({ __esModule: true, default: { fetch: async () => ({ isConnected: mockSignal, isInternetReachable: mockSignal }), addEventListener: () => () => undefined }, useNetInfo: () => ({ isConnected: mockSignal, isInternetReachable: mockSignal }) }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null, MaterialIcons: () => null, Feather: () => null }));
jest.mock('../services/sentry', () => ({ setSentryUser: jest.fn(), captureError: jest.fn(), captureErrorWithoutPii: jest.fn() }));
jest.mock('../services/support/crisp.service', () => ({ initCrisp: jest.fn(), syncCrispIdentity: jest.fn(), resetCrispIdentity: jest.fn() }));
jest.mock('../lib/analytics', () => ({ identify: jest.fn(), track: jest.fn(), reset: jest.fn() }));

import React from 'react';
import { Alert } from 'react-native';
import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { __resetDatabaseForTests } from '../offline/database';
import { queueWorkout, releaseQueuedWorkout } from '../offline/sync/sync-engine';
import { prepareSignOutConfirm, signOut } from '../services/authActions';
import { answerWith, type Answers } from '../services/__fixtures__/phoneNetwork';
import { enqueue, enqueueWaterWeight } from '../services/foodLogQueue';
import { setUserCache } from '../lib/userCache';
import { secureStorage } from '../services/secureStorage';
import { __resetSessionFenceForTests } from '../services/sessionFence';
import { AccountAndSupport } from '../screens/consultation/AccountAndSupport';

jest.setTimeout(400_000);
const JO = { id: 'client-A', email: 'jo@example.com', role: 'student', name: 'Jo Smith', profile: {} };
const never: Step = () => new Promise(() => undefined);
const refuses: Step = async () => { throw new Error('unable to open database file'); };
const late = (ms: number): Step => () => new Promise((r) => setTimeout(r, ms));
const wait = async (ms: number) => { for (let gone = 0; gone < ms; gone += 250) await act(async () => { await jest.advanceTimersByTimeAsync(250); }); };
/** Settles within `ms`, or 'HANGS'. */
async function within<T>(work: Promise<T>, ms: number): Promise<{ value: T; after: number } | 'HANGS'> {
  let got: { value: T } | null = null;
  void work.then((value) => { got = { value }; }, (e) => { got = { value: `THROWS ${String(e)}` as unknown as T }; });
  for (let t = 0; t <= ms; t += 250) { if (got) return { ...(got as { value: T }), after: t }; await jest.advanceTimersByTimeAsync(250); }
  return 'HANGS';
}
const oats = { kind: 'manual' as const, food: { name: 'Oats', brand_or_restaurant: null, category: 'grains', serving_description: '1 cup', serving_size_grams: 80, calories: 300, protein_g: 10, carbs_g: 54, fat_g: 5, tags: [], search_aliases: [] }, log: { date: '2026-12-25', meal_type: 'breakfast' as const, quantity_multiplier: 1 } };
let made = 0;
const finished = async () => { made += 1; const k = `client-A:${made}`; await queueWorkout({ clientKey: k, payload: { exercises: [], notes: '' }, userId: 'client-A' }); await releaseQueuedWorkout(k); };
const open = () => AsyncStorage.setItem('active_workout_session:client-A', JSON.stringify({ version: 1 }));
const off: Answers = { 'POST /log/food': null, 'POST /foods': null, 'PATCH /users/me/push-token': null, 'POST /workouts': null, 'POST /weight': null };
const on: Answers = { 'POST /log/food': { status: 201, data: { id: 'f' } }, 'POST /foods': { status: 201, data: { id: 'food' } }, 'POST /weight': { status: 201, data: { id: 'w' } }, 'POST /workouts': { status: 201, data: { id: 'srv' } }, 'PATCH /users/me/push-token': { data: {} } };

/** The app starts anew on this phone: the module forgets its handle, the file stays. */
const restart = async () => { await __resetDatabaseForTests(); };
async function evening() {
  await AsyncStorage.clear();
  Object.assign(mockPhone, { open: mockWell, ask: mockWell, wipe: mockWell, db: null });
  await restart();
  __resetSessionFenceForTests();
  mockSignal = false;
  answerWith(off);
  await secureStorage.setItem('supabase_token', 'session of Jo');
  await setUserCache(JO as never);
}
const list = async (key: string) => JSON.parse((await AsyncStorage.getItem(key)) ?? '[]') as { kind: string }[];
async function onPhone() {
  const q = await list('pending_food_logs_client-A');
  const n = (k: string[]) => q.filter((i) => k.includes(i.kind)).length;
  const db = mockPhone.db as { getFirstAsync: (s: string, v: unknown[]) => Promise<{ n: number }> } | null;
  const rows = db ? Number((await db.getFirstAsync("SELECT COUNT(*) AS n FROM workout_logs WHERE sync_status IN ('pending','dead_letter') AND user_id = ?", ['client-A'])).n) : 0;
  return { foods: n(['manual', 'search']), water: n(['water']), weighIns: n(['weight']), openWorkout: (await AsyncStorage.getItem('active_workout_session:client-A')) ? 1 : 0, finished: rows };
}
function named(box: string) {
  const n = (w: RegExp) => Number(w.exec(box)?.[1] ?? 0);
  return { workouts: n(/(\d+) workouts?\b/), foods: n(/(\d+) foods?\b/), water: n(/(\d+) water entr/), weighIns: n(/(\d+) weigh-ins?\b/), messages: n(/(\d+) messages?\b/) };
}

beforeEach(async () => { jest.useFakeTimers(); await evening(); });
afterEach(async () => { await cleanup(); jest.restoreAllMocks(); jest.useRealTimers(); });

describe('ATTACK hang: the database opened, then never answers a question', () => {
  it('the box still comes within half a minute, and names the foods', async () => {
    await enqueue(oats); await enqueue(oats); await finished();
    mockPhone.ask = never;
    const box = await within(prepareSignOutConfirm('client-A'), 30_000);
    console.log('A1 box', JSON.stringify(box));
    const second = await within(prepareSignOutConfirm('client-A'), 5_000);
    console.log('A1 second tap', JSON.stringify(second));
    expect(box).not.toBe('HANGS');
  });
  it('sign-out itself still ends within a minute (the count is silent)', async () => {
    await enqueue(oats); await finished();
    mockPhone.ask = never;
    const end = await within(signOut('client-A'), 60_000);
    console.log('A2 signOut', JSON.stringify(end), 'token', await secureStorage.getItem('supabase_token'));
    expect(end).not.toBe('HANGS');
  });
  it('the count answers, the removal of the workouts never does: sign-out still ends', async () => {
    await finished();
    mockPhone.wipe = never;
    const end = await within(signOut('client-A'), 60_000);
    console.log('A3 signOut', JSON.stringify(end), 'token', await secureStorage.getItem('supabase_token'));
    expect(end).not.toBe('HANGS');
  });
  it('a question that is refused counts none and the rest is named', async () => {
    await enqueue(oats); await finished(); await open();
    mockPhone.ask = refuses;
    const box = await within(prepareSignOutConfirm('client-A'), 30_000);
    console.log('A4 box', JSON.stringify(box));
    expect(box).toMatchObject({ value: '1 workout and 1 food have not synced yet and will be removed from this phone.' });
  });
});

describe('ATTACK the age step and the name question (one second at most)', () => {
  it.each([['is well', mockWell], ['cannot be opened', refuses], ['never answers', never], ['answers after 3 seconds', late(3000)]])('the workout database %s: the box names the food', async (what, way) => {
    await enqueue(oats); await finished();
    mockPhone.open = way; await restart();
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const r = await render(<AccountAndSupport onSignOut={() => undefined} />);
    const tap = async () => {
      await fireEvent.press(r.getByTestId('age-account-support'));
      await wait(500);
      await fireEvent.press(r.getByText('Sign out'));
      await wait(3000);
    };
    await tap();
    const first = alert.mock.calls[0]?.[1];
    await wait(10_000);
    await tap();
    console.log('AGE', what, '| first:', first, '| ten seconds later:', alert.mock.calls[1]?.[1]);
    expect(first).toMatch(/1 food/);
  });
});

it('ATTACK late: the database opens nine seconds after the first question, no signal: what is named, what goes', async () => {
  for (const foods of [0, 2]) {
    await evening();
    for (let i = 0; i < foods; i += 1) await enqueue(oats);
    await finished();
    mockPhone.open = late(9000); await restart();
    const box = await within(prepareSignOutConfirm('client-A'), 60_000);
    await jest.advanceTimersByTimeAsync(3000);
    const end = await within(signOut('client-A'), 90_000);
    console.log('LATE foods', foods, JSON.stringify(box), JSON.stringify(end), 'left', JSON.stringify(await onPhone()));
  }
});

it('ATTACK 240 random evenings: nothing goes unnamed, nothing is named that is not there, nobody is held', async () => {
  let seed = 1238; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const pick = <T,>(of: T[]): T => of[Math.floor(rnd() * of.length)];
  const wrong: string[] = []; const seen: Record<string, number> = {}; let slowBox = 0; let slowOut = 0;
  for (let e = 0; e < 240; e += 1) {
    await evening();
    const want = { foods: pick([0, 1, 2, 3]), water: pick([0, 0, 1, 2]), weigh: pick([0, 0, 1]), open: pick([0, 0, 1]), finished: pick([0, 0, 1, 2]) };
    for (let i = 0; i < want.foods; i += 1) await enqueue(oats);
    for (let i = 0; i < want.water; i += 1) await enqueueWaterWeight('client-A', { kind: 'water', log: { date: '2026-12-25', amount_ml: 250 } });
    for (let i = 0; i < want.weigh; i += 1) await enqueueWaterWeight('client-A', { kind: 'weight', log: { date: '2026-12-25', weight_lbs: 170 } });
    if (want.open) await open();
    for (let i = 0; i < want.finished; i += 1) await finished();
    const [state, way] = pick<[string, Partial<typeof mockPhone>]>([['well', {}], ['open never', { open: never }], ['open refuses', { open: refuses }], ['ask refuses', { ask: refuses }], ['open 3 s', { open: late(3000) }], ['ask 3 s', { ask: late(3000) }]]);
    Object.assign(mockPhone, way); await restart();
    mockSignal = pick([true, false]);
    const slow = pick([0, 0, 2500, 9000]);
    const answers: Answers = { ...(mockSignal ? on : off) };
    if (mockSignal && slow) for (const k of Object.keys(on)) answers[k] = async () => { await late(slow)(); return on[k] as { status: number }; };
    answerWith(answers);
    const id = `evening ${e} ${state} signal ${mockSignal} slow ${slow} ${JSON.stringify(want)}`;
    seen[state] = (seen[state] ?? 0) + 1;
    const box = await within(prepareSignOutConfirm('client-A'), 60_000);
    if (box === 'HANGS') { wrong.push(`${id}: the box never comes`); continue; }
    slowBox = Math.max(slowBox, box.after);
    const left = await onPhone(); const says = named(String(box.value));
    const readable = !/never|refuses/.test(state);
    const workouts = left.openWorkout + (readable ? left.finished : 0);
    // With a send still on its way (slow 9 s) the list may be shorter by now than when it was read: never longer.
    for (const [k, a, b] of [['foods', says.foods, left.foods], ['water', says.water, left.water], ['weighIns', says.weighIns, left.weighIns], ['workouts', says.workouts, workouts]] as const) {
      if (a < b) wrong.push(`${id}: ${k} unnamed, says ${a} holds ${b}`);
      if (a > b) wrong.push(`${id}: ${k} named, says ${a} holds ${b}`);
    }
    const end = await within(signOut('client-A'), 90_000);
    if (end === 'HANGS') { wrong.push(`${id}: sign-out never ends`); continue; }
    slowOut = Math.max(slowOut, end.after);
    const gone = await onPhone();
    if (gone.foods + gone.water + gone.weighIns + gone.openWorkout > 0) wrong.push(`${id}: left behind ${JSON.stringify(gone)}`);
    if (await secureStorage.getItem('supabase_token')) wrong.push(`${id}: still signed in`);
  }
  console.log('EVENINGS', JSON.stringify(seen), 'longest box', slowBox, 'longest sign-out', slowOut, 'wrong', wrong.length, '\n' + wrong.slice(0, 25).join('\n'));
  expect(wrong).toEqual([]);
});
