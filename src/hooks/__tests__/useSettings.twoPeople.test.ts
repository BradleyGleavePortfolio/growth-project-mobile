/**
 * LATE-ANSWERS-M, point b: the settings of this phone (gp_client_settings) when two people use it, and when two changes of
 * one person cross. The real hook and the phone's store (the jest stand-in keeps what is written). `signsOut` is what
 * signOut() does with the settings (services/authActions; authActions.clientSettings.signOut.test.ts holds that it does).
 * The page itself: SettingsScreen.twoPeople.test.tsx.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { setHapticsEnabled } from '../../ui/haptics/haptics.service';
import { DEFAULT_SETTINGS, resetSettingsAtSignOut, SETTINGS_KEY, useSettings, type ClientSettings } from '../useSettings';

jest.mock('../../services/api', () => ({ profileApi: { get: jest.fn(async () => ({ data: {} })) } }));
jest.mock('../../lib/userCache', () => ({ readUserCache: jest.fn(async () => ({ id: 'someone' })) }));
jest.mock('../../ui/haptics/haptics.service', () => ({ setHapticsEnabled: jest.fn() }));

const FIRST: ClientSettings = { ...DEFAULT_SETTINGS, unit: 'kg', mealsPerDay: 6, waterGoalOz: 120, hapticsEnabled: false };
const NEXT: ClientSettings = { ...DEFAULT_SETTINGS, unit: 'lbs', mealsPerDay: 3, waterGoalOz: 64 };
const onPhone = async () => JSON.parse((await AsyncStorage.getItem(SETTINGS_KEY)) ?? 'null') as ClientSettings | null;
const signsOut = async () => { resetSettingsAtSignOut(); await AsyncStorage.removeItem(SETTINGS_KEY); };
/** A page with these settings on the phone. */
async function opens(saved?: ClientSettings) {
  if (saved) await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(saved));
  const page = await renderHook(() => useSettings());
  await waitFor(() => expect(page.result.current.loaded).toBe(true));
  return page;
}
const answers = (update: () => void) => act(async () => { update(); await new Promise((r) => setTimeout(r, 5)); });

beforeEach(async () => { await signsOut(); await AsyncStorage.clear(); jest.mocked(setHapticsEnabled).mockClear(); });

it.each(['open', 'left'] as const)('a switch of the first person answered after the sign-out changes nothing of the next one, their page %s, also after a restart', async (page) => {
  const first = await opens(FIRST);
  const { updateSetting, saveSettings } = first.result.current; // what the waiting tap holds
  await first.unmount();
  await signsOut();
  const next = await opens(NEXT);
  if (page === 'left') await next.unmount();
  jest.mocked(setHapticsEnabled).mockClear();
  await answers(() => updateSetting('weeklySummary', false));
  await answers(() => updateSetting('hapticsEnabled', false));
  await answers(() => void saveSettings(FIRST));
  expect(await onPhone()).toEqual(NEXT); // all that is left after a restart
  expect(setHapticsEnabled).not.toHaveBeenCalled();
  if (page === 'open') expect(next.result.current.settings).toEqual(NEXT);
  expect((await opens()).result.current.settings).toEqual(NEXT);
});

it('nobody follows: the answer leaves no settings on the phone', async () => {
  const { updateSetting } = (await opens(FIRST)).result.current;
  await signsOut();
  await answers(() => updateSetting('weeklySummary', false));
  expect(await onPhone()).toBeNull();
});

it('the first person signs in again before the answer: their settings are read new, the late answer is dropped', async () => {
  const { updateSetting } = (await opens(FIRST)).result.current;
  await signsOut();
  await opens(NEXT);
  await signsOut();
  const again = await opens({ ...FIRST, mealsPerDay: 5 });
  await answers(() => updateSetting('weeklySummary', false));
  expect(await onPhone()).toEqual({ ...FIRST, mealsPerDay: 5 });
  await answers(() => again.result.current.updateSetting('unit', 'lbs'));
  expect(await onPhone()).toEqual({ ...FIRST, mealsPerDay: 5, unit: 'lbs' });
});

it('the read of a page opened just before the sign-out touches neither the haptics switch nor the phone', async () => {
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(FIRST));
  const read = jest.mocked(AsyncStorage.getItem);
  const usual = read.getMockImplementation();
  let end: (v: string) => void = () => undefined;
  read.mockImplementationOnce(() => new Promise((ok) => { end = ok; }));
  await renderHook(() => useSettings());
  await signsOut();
  if (usual) read.mockImplementation(usual);
  await opens(NEXT);
  jest.mocked(setHapticsEnabled).mockClear();
  await answers(() => end(JSON.stringify(FIRST)));
  expect(setHapticsEnabled).not.toHaveBeenCalled();
  expect(await onPhone()).toEqual(NEXT);
});

it('one person: a switch that waits for the server and a new water goal are both kept', async () => {
  const page = await opens(FIRST);
  const tapped = page.result.current; // the switch is tapped here and waits
  await answers(() => page.result.current.updateSetting('waterGoalOz', 90));
  await answers(() => tapped.updateSetting('weeklySummary', false));
  expect(await onPhone()).toEqual({ ...FIRST, waterGoalOz: 90, weeklySummary: false });
  expect(page.result.current.settings).toEqual({ ...FIRST, waterGoalOz: 90, weeklySummary: false });
});

it('one person: three switches turned at once are all kept, on a phone with no settings yet too', async () => {
  for (const saved of [FIRST, undefined]) {
    await signsOut();
    const { updateSetting } = (await opens(saved)).result.current;
    await answers(() => { updateSetting('weeklySummary', false); updateSetting('dailyCheckin', false); updateSetting('hapticsEnabled', false); });
    expect(await onPhone()).toEqual({ ...(saved ?? DEFAULT_SETTINGS), weeklySummary: false, dailyCheckin: false, hapticsEnabled: false });
    expect(setHapticsEnabled).toHaveBeenLastCalledWith(false);
  }
});

it('one person: a switch answered after its page was left is saved, and every open page sees it', async () => {
  const settingsPage = await opens(FIRST);
  const home = await opens();
  const { updateSetting } = settingsPage.result.current;
  await settingsPage.unmount();
  await answers(() => updateSetting('weeklySummary', false));
  expect(await onPhone()).toEqual({ ...FIRST, weeklySummary: false });
  expect(home.result.current.settings).toEqual({ ...FIRST, weeklySummary: false });
});
