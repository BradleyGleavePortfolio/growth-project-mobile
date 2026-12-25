/** Attack of seat LO on growth-project-mobile#1238. Never merged. The box of the age step and the name question. */
type Step = () => Promise<unknown>;
const mockWell: Step = async () => undefined;
const mockPhone = { workouts: mockWell };
jest.mock('expo-sqlite', () => ({
  openDatabaseAsync: async () => { await mockPhone.workouts(); return jest.requireActual('../offline/__fixtures__/phoneDatabase').openDatabaseAsync(); },
}));
jest.mock('../services/sentry', () => ({ setSentryUser: jest.fn(), captureError: jest.fn(), captureErrorWithoutPii: jest.fn() }));
jest.mock('../services/support/crisp.service', () => ({ initCrisp: jest.fn(), syncCrispIdentity: jest.fn(), resetCrispIdentity: jest.fn() }));
import React from 'react';
import { ActionSheetIOS, Alert } from 'react-native';
import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { __resetDatabaseForTests } from '../offline/database';
import { AccountAndSupport } from '../screens/consultation/AccountAndSupport';
import { enqueue } from '../services/foodLogQueue';
import { readUserCache } from '../lib/userCache';

jest.setTimeout(60_000);
const JO = { id: 'client-A', email: 'jo@example.com', role: 'student', name: 'Jo Smith' };
const oats = { kind: 'manual' as const, food: { name: 'Oats', brand_or_restaurant: null, category: 'grains', serving_description: '1 cup', serving_size_grams: 80, calories: 300, protein_g: 10, carbs_g: 54, fat_g: 5, tags: [], search_aliases: [] }, log: { date: '2026-12-25', meal_type: 'breakfast' as const, quantity_multiplier: 1 } };
const never: Step = () => new Promise(() => undefined);
const refuses: Step = async () => { throw new Error('unable to open database file'); };
const wait = async (ms: number) => { for (let gone = 0; gone < ms; gone += 250) await act(async () => { await jest.advanceTimersByTimeAsync(250); }); };
const NAMED = '2 foods have not synced yet and will be removed from this phone.';
let box: jest.SpyInstance; let sheet: jest.SpyInstance;
beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear(); await __resetDatabaseForTests(); mockPhone.workouts = mockWell;
  box = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation(() => undefined);
  await AsyncStorage.setItem('prefs:auth.user_data', JSON.stringify(JO));
  await readUserCache();
  await enqueue(oats); await enqueue(oats);
});
afterEach(async () => { await cleanup(); await act(async () => { await jest.advanceTimersByTimeAsync(20_000); }); jest.restoreAllMocks(); jest.useRealTimers(); });
async function tap(r: Awaited<ReturnType<typeof render>>): Promise<string> {
  const before = box.mock.calls.length;
  await fireEvent.press(r.getByTestId('age-account-support'));
  const [{ options }, pick] = sheet.mock.calls.at(-1) as [{ options: string[] }, (i: number) => void];
  await act(async () => pick(options.indexOf('Sign out')));
  await wait(3000);
  expect(box.mock.calls.length).toBe(before + 1);
  return box.mock.calls.at(-1)![1] as string;
}
it.each([['is well', mockWell], ['cannot be opened', refuses], ['never answers', never]])('LO-5 the age step, the workout database %s: the first tap on Sign out names the two foods', async (_w, way) => {
  mockPhone.workouts = way;
  const r = await render(<AccountAndSupport onSignOut={() => undefined} />);
  expect(await tap(r)).toBe(NAMED);
});
it('LO-6 the age step, the database never answers: a second tap ten seconds later names them', async () => {
  mockPhone.workouts = never;
  const r = await render(<AccountAndSupport onSignOut={() => undefined} />);
  await tap(r);
  await wait(10_000);
  expect(await tap(r)).toBe(NAMED);
});
