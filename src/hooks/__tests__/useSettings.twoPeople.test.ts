/**
 * LATE-ANSWERS-M, point b: the settings of this phone when two people use it, and when two changes of one person cross. `signsOut`
 * is what signOut() does with them (held by authActions.clientSettings.signOut.test.ts). The page: SettingsScreen.twoPeople.test.tsx.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { profileApi } from '../../services/api';
import { setHapticsEnabled } from '../../ui/haptics/haptics.service';
import { DEFAULT_SETTINGS, resetSettingsAtSignOut, SETTINGS_KEY, useSettings, type ClientSettings } from '../useSettings';

jest.mock('../../services/api', () => ({ profileApi: { get: jest.fn(async () => ({ data: {} })) } }));
jest.mock('../../lib/userCache', () => ({ readUserCache: jest.fn(async () => ({ id: 'someone' })) }));
jest.mock('../../ui/haptics/haptics.service', () => ({ setHapticsEnabled: jest.fn() }));

const FIRST: ClientSettings = { ...DEFAULT_SETTINGS, unit: 'kg', mealsPerDay: 6, waterGoalOz: 120, hapticsEnabled: false };
const NEXT: ClientSettings = { ...DEFAULT_SETTINGS, unit: 'lbs', mealsPerDay: 3, waterGoalOz: 64 };
const onPhone = async () => JSON.parse((await AsyncStorage.getItem(SETTINGS_KEY)) ?? 'null') as ClientSettings | null;
const signsOut = async () => { resetSettingsAtSignOut(); await AsyncStorage.removeItem(SETTINGS_KEY); };
async function opens(saved?: ClientSettings) {
  if (saved) await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(saved));
  const page = await renderHook(() => useSettings());
  await waitFor(() => expect(page.result.current.loaded).toBe(true));
  return page;
}
const answers = (update: () => void) => act(async () => { update(); await new Promise((r) => setTimeout(r, 5)); });

beforeEach(signsOut);

it('switches of the first person answered after the sign-out change nothing: nobody there, the next person there, the first one there again', async () => {
  const { updateSetting } = (await opens(FIRST)).result.current; // what the waiting taps hold
  const late = () => answers(() => { updateSetting('weeklySummary', false); updateSetting('hapticsEnabled', false); });
  await signsOut();
  await late();
  expect(await onPhone()).toBeNull();
  const next = await opens(NEXT);
  jest.mocked(setHapticsEnabled).mockClear();
  await late();
  expect(next.result.current.settings).toEqual(NEXT);
  expect(await onPhone()).toEqual(NEXT); // all that is left after a restart
  expect(setHapticsEnabled).not.toHaveBeenCalled();
  await signsOut();
  const again = await opens({ ...FIRST, mealsPerDay: 5 });
  await late();
  await answers(() => again.result.current.updateSetting('unit', 'lbs'));
  expect(await onPhone()).toEqual({ ...FIRST, mealsPerDay: 5, unit: 'lbs', answersOnly: true });
});

it('the read of a page opened just before the sign-out touches neither the haptics switch nor the phone', async () => {
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(FIRST));
  let end: (v: string) => void = () => undefined;
  const read = jest.spyOn(AsyncStorage, 'getItem').mockImplementationOnce(() => new Promise((ok) => { end = ok; }));
  await renderHook(() => useSettings());
  await signsOut();
  await opens(NEXT);
  jest.mocked(setHapticsEnabled).mockClear();
  await answers(() => end(JSON.stringify(FIRST)));
  read.mockRestore();
  expect(setHapticsEnabled).not.toHaveBeenCalled();
  expect(await onPhone()).toEqual(NEXT);
});

it('one person: a switch waits for the server, the water goal is changed and the page is left: both are kept, and every open page sees them', async () => {
  const page = await opens(FIRST);
  const home = await opens();
  const tapped = page.result.current; // the switch is tapped here and waits
  await answers(() => page.result.current.updateSetting('waterGoalOz', 90));
  await page.unmount();
  await answers(() => tapped.updateSetting('weeklySummary', false));
  expect(home.result.current.settings).toEqual({ ...FIRST, waterGoalOz: 90, weeklySummary: false });
  expect(await onPhone()).toEqual({ ...FIRST, waterGoalOz: 90, weeklySummary: false, answersOnly: true });
});

it('one person: three switches turned at once are all kept, on a phone with no settings yet too', async () => {
  for (const saved of [FIRST, undefined]) {
    await signsOut();
    const { updateSetting } = (await opens(saved)).result.current;
    await answers(() => { updateSetting('weeklySummary', false); updateSetting('dailyCheckin', false); updateSetting('hapticsEnabled', false); });
    // On a phone with no settings yet, meals and water have no answer and none is kept (useSettings.test.ts).
    const before = saved ?? { ...DEFAULT_SETTINGS, mealsPerDay: undefined, waterGoalOz: undefined };
    expect(await onPhone()).toEqual({ ...before, weeklySummary: false, dailyCheckin: false, hapticsEnabled: false, answersOnly: true });
    expect(setHapticsEnabled).toHaveBeenLastCalledWith(false);
  }
});

it('the meals one person answered in the consultation never reach the next person, early or late', async () => {
  let late: (v: unknown) => void = () => undefined;
  const reads = jest.mocked(profileApi.get);
  reads.mockResolvedValueOnce({ data: { meals_per_day: 6 } } as never);
  await signsOut();
  const first = await opens();
  await waitFor(() => expect(first.result.current.settings.mealsPerDay).toBe(6));
  await first.unmount();
  await signsOut();
  reads.mockImplementationOnce((() => new Promise((ok) => { late = ok; })) as never);
  const second = await opens();
  expect(second.result.current.settings.mealsPerDay).toBe(DEFAULT_SETTINGS.mealsPerDay);
  await second.unmount();
  await signsOut(); // her answer is still on its way
  reads.mockResolvedValueOnce({ data: { meals_per_day: 3 } } as never);
  const third = await opens();
  await waitFor(() => expect(third.result.current.settings.mealsPerDay).toBe(3));
  await answers(() => late({ data: { meals_per_day: 5 } }));
  expect(third.result.current.settings.mealsPerDay).toBe(3);
  expect((await onPhone())?.mealsPerDay).toBe(3);
});
