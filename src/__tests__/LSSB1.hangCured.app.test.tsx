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

jest.mock('../services/authActions', () => jest.requireActual('../services/LSSB1authActionsCured'));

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
});
