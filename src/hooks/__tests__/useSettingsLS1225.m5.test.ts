(globalThis as { __BR?: string }).__BR = 'm5';
/** LS lens, round 1 on growth-project-mobile#1225: the ways into the newest settings that the new suites leave open. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { profileApi } from '../../services/api';
import { DEFAULT_SETTINGS, resetSettingsAtSignOut, SETTINGS_KEY, useSettings, type ClientSettings } from '../useSettings';

jest.mock('../../services/api', () => ({ profileApi: { get: jest.fn(async () => ({ data: {} })) } }));
jest.mock('../../lib/userCache', () => ({ readUserCache: jest.fn(async () => ({ id: 'someone' })) }));
jest.mock('../../ui/haptics/haptics.service', () => ({ setHapticsEnabled: jest.fn() }));

const FIRST: ClientSettings = { ...DEFAULT_SETTINGS, unit: 'kg', mealsPerDay: 6, waterGoalOz: 120 };
const NEXT: ClientSettings = { ...DEFAULT_SETTINGS, mealsPerDay: 3, waterGoalOz: 64 };
const onPhone = async () => JSON.parse((await AsyncStorage.getItem(SETTINGS_KEY)) ?? 'null') as ClientSettings | null;
const turns = (does: () => unknown = () => undefined) => act(async () => { does(); await new Promise((r) => setTimeout(r, 10)); });
const opens = async () => { const page = await renderHook(() => useSettings()); await waitFor(() => expect(page.result.current.loaded).toBe(true)); return page; };
/** The next read of the phone's settings waits until it is let go. */
function slowRead() {
  let end: { ok: (v: string) => void; no: (e: Error) => void } = { ok: () => undefined, no: () => undefined };
  const spy = jest.spyOn(AsyncStorage, 'getItem').mockImplementationOnce(() => new Promise((ok, no) => { end = { ok, no }; }));
  return { ok: (v: string) => turns(() => end.ok(v)), no: () => turns(() => end.no(new Error('unreadable'))), done: () => spy.mockRestore() };
}
beforeEach(async () => { resetSettingsAtSignOut(); await AsyncStorage.removeItem(SETTINGS_KEY); jest.mocked(profileApi.get).mockImplementation((async () => ({ data: {} })) as never); });

it('one person: a read that began before a save and ends after it: the next change keeps that save', async () => {
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(FIRST));
  const page = await opens();
  const read = slowRead();
  await renderHook(() => useSettings()); // a second page opens, its read is slow
  await turns(() => page.result.current.updateSetting('waterGoalOz', 90));
  await read.ok(JSON.stringify(FIRST));
  read.done();
  await turns(() => page.result.current.updateSetting('weeklySummary', false));
  expect(await onPhone()).toEqual({ ...FIRST, waterGoalOz: 90, weeklySummary: false });
});

it.each([['a read that fails', 'no'], ['a damaged value', '{"unit":']] as const)('a page opened before the sign-out ends late with %s: the settings of the next person stay on the phone', async (_w, ends) => {
  const read = slowRead();
  await renderHook(() => useSettings());
  resetSettingsAtSignOut();
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(NEXT));
  if (ends === 'no') await read.no(); else await read.ok(ends);
  read.done();
  expect(await onPhone()).toEqual(NEXT);
});

it('one person, a phone without a goal: a switch waits, the goal of the profile comes in between: both are kept', async () => {
  let goal: () => void = () => undefined;
  jest.mocked(profileApi.get).mockImplementation((() => new Promise((ok) => { goal = () => ok({ data: { water_goal_oz: 80 } }); })) as never);
  const page = await opens();
  const tapped = page.result.current; // the switch is tapped here and waits for the server
  await turns();
  await turns(goal);
  expect(page.result.current.settings.waterGoalOz).toBe(80);
  await turns(() => tapped.updateSetting('weeklySummary', false));
  expect(await onPhone()).toEqual({ ...DEFAULT_SETTINGS, waterGoalOz: 80, weeklySummary: false });
});

it('the profile goal of the first person, answered after the sign-out, is not taken by the next one', async () => {
  let goal: () => void = () => undefined;
  jest.mocked(profileApi.get).mockImplementationOnce((() => new Promise((ok) => { goal = () => ok({ data: { water_goal_oz: 80 } }); })) as never);
  await opens();
  await turns();
  resetSettingsAtSignOut();
  await AsyncStorage.removeItem(SETTINGS_KEY);
  await turns(goal);
  expect(await onPhone()).toBeNull();
  const next = await opens();
  await turns(() => next.result.current.updateSetting('unit', 'kg'));
  expect(await onPhone()).toEqual({ ...DEFAULT_SETTINGS, unit: 'kg' });
});
