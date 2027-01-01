import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { clearUserCache, setUserCache } from '../../lib/userCache';
import { DEFAULT_SETTINGS, resetSettingsAtSignOut, useSettings } from '../useSettings';

const mockGetProfile = jest.fn();
jest.mock('../../services/api', () => ({
  profileApi: { get: (...args: unknown[]) => mockGetProfile(...args) },
}));

// The profile seed runs at most once per app session: each case begins with a sign-out.
describe('useSettings', () => {
  beforeEach(async () => {
    mockGetProfile.mockReset();
    resetSettingsAtSignOut();
    await AsyncStorage.clear();
    await clearUserCache();
  });

  it('defaults Fasting Alerts to on and reads no profile while signed out', async () => {
    const { result } = await renderHook(() => useSettings());
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.settings.fastingAlerts).toBe(true);
    expect(result.current.settings.waterGoalOz).toBe(100);
    expect(mockGetProfile).not.toHaveBeenCalled();
  });

  it('keeps a water goal and meals already saved on this phone, and asks for nothing', async () => {
    await setUserCache({ id: 'client-1', email: 'client@example.test' });
    await AsyncStorage.setItem('gp_client_settings', JSON.stringify({ waterGoalOz: 64, mealsPerDay: 5 }));
    const { result } = await renderHook(() => useSettings());
    await waitFor(() => expect(result.current.settings.waterGoalOz).toBe(64));
    expect(result.current.settings.mealsPerDay).toBe(5);
    expect(mockGetProfile).not.toHaveBeenCalled();
  });

  it("takes the profile's water goal when this phone has none, with one read for every open hook", async () => {
    await setUserCache({ id: 'client-1', email: 'client@example.test' });
    mockGetProfile.mockResolvedValue({ data: { water_goal_oz: 80.4 } });
    const first = await renderHook(() => useSettings());
    const second = await renderHook(() => useSettings());
    await waitFor(() => expect(first.result.current.settings.waterGoalOz).toBe(80));
    // CI-FLAKES-M (F2 class): the second hook is its own root, updated by its own load or the seed's
    // notice, which can land after the first hook's; its read waits too.
    await waitFor(() => expect(second.result.current.settings.waterGoalOz).toBe(80));
    expect(mockGetProfile).toHaveBeenCalledTimes(1);
    expect(JSON.parse((await AsyncStorage.getItem('gp_client_settings'))!)).toMatchObject({ waterGoalOz: 80, fastingAlerts: true });
  });

  // REFINE-2-1, 2: what was answered in the consultation is what Settings shows, from the same one read.
  const PHONE = 'gp_client_settings';
  const opens = async (profile: object, saved?: object) => {
    resetSettingsAtSignOut();
    await setUserCache({ id: 'client-1', email: 'client@example.test' });
    if (saved) await AsyncStorage.setItem(PHONE, JSON.stringify(saved));
    mockGetProfile.mockResolvedValue({ data: profile });
    const { result } = await renderHook(() => useSettings());
    await waitFor(() => expect(mockGetProfile).toHaveBeenCalledTimes(1));
    await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
    return { shown: result.current.settings, kept: JSON.parse((await AsyncStorage.getItem(PHONE)) ?? '{}') };
  };

  it.each<[string, object, object | undefined, { mealsPerDay: number; waterGoalOz: number }]>([
    ['both from the profile', { water_goal_oz: 80, meals_per_day: 3 }, undefined, { mealsPerDay: 3, waterGoalOz: 80 }],
    ['meals alone, the profile has no water goal', { water_goal_oz: null, meals_per_day: 3 }, undefined, { mealsPerDay: 3, waterGoalOz: 100 }],
    ['meals, with water already on the phone', { water_goal_oz: 80, meals_per_day: 5 }, { waterGoalOz: 64 }, { mealsPerDay: 5, waterGoalOz: 64 }],
    ['water, with meals already on the phone', { water_goal_oz: 80, meals_per_day: 5 }, { mealsPerDay: 2 }, { mealsPerDay: 2, waterGoalOz: 80 }],
    ['no more meals than the page can set', { meals_per_day: 8 }, { waterGoalOz: 64 }, { mealsPerDay: 6, waterGoalOz: 64 }],
  ])('takes %s', async (_what, profile, saved, expected) => {
    const { shown, kept } = await opens(profile, saved);
    expect(shown).toMatchObject(expected);
    expect(kept.mealsPerDay).toBe(expected.mealsPerDay);
  });

  it('a profile without an answer changes nothing, and the 4 of the start is not kept as one: a later answer is still taken', async () => {
    const first = await opens({ water_goal_oz: 80, meals_per_day: null });
    expect(first.shown).toMatchObject({ mealsPerDay: 4, waterGoalOz: 80 });
    expect(first.kept).not.toHaveProperty('mealsPerDay');
    mockGetProfile.mockClear();
    const next = await opens({ water_goal_oz: 80, meals_per_day: 3 }, first.kept); // the app is opened again
    expect(next.shown).toMatchObject({ mealsPerDay: 3, waterGoalOz: 80 });
  });

  // OVER-12-B, 1: version 12 kept every setting, so a 4 or a 100 in its file may be only its default. The profile has what was chosen.
  it.each<[string, object, { water_goal_oz: number | null; meals_per_day: number | null }, { mealsPerDay: number; waterGoalOz: number }]>([
    ['its 4 beside a water goal is not an answer', { waterGoalOz: 80 }, { water_goal_oz: 80, meals_per_day: 3 }, { mealsPerDay: 3, waterGoalOz: 80 }],
    ['its 4 and its 100 beside a switch are not answers', { hapticsEnabled: false }, { water_goal_oz: 80, meals_per_day: 3 }, { mealsPerDay: 3, waterGoalOz: 80 }],
    ['a 5 that was chosen stays', { mealsPerDay: 5 }, { water_goal_oz: 80, meals_per_day: 3 }, { mealsPerDay: 5, waterGoalOz: 80 }],
    ['a 4 and a 100 that were chosen are on the profile too', {}, { water_goal_oz: 100, meals_per_day: 4 }, { mealsPerDay: 4, waterGoalOz: 100 }],
  ])('the file of version 12: %s', async (_what, changed, profile, expected) => {
    const { shown, kept } = await opens(profile, { ...DEFAULT_SETTINGS, ...changed });
    expect(shown).toMatchObject({ ...changed, ...expected });
    expect(kept).toMatchObject({ ...changed, ...expected });
  });

  it('a 4 and a 100 chosen on this version are answers after the next start too, and nothing is asked', async () => {
    await setUserCache({ id: 'client-1', email: 'client@example.test' });
    mockGetProfile.mockRejectedValue(new Error('offline')); // the profile never got them
    const first = await renderHook(() => useSettings());
    await waitFor(() => expect(first.result.current.loaded).toBe(true));
    await act(async () => { first.result.current.updateSetting('mealsPerDay', 4); first.result.current.updateSetting('waterGoalOz', 100); });
    await first.unmount();
    resetSettingsAtSignOut(); // the app starts again; what the phone keeps stays
    mockGetProfile.mockReset().mockResolvedValue({ data: { water_goal_oz: 80, meals_per_day: 3 } });
    const next = await renderHook(() => useSettings());
    await waitFor(() => expect(next.result.current.loaded).toBe(true));
    await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
    expect(next.result.current.settings).toMatchObject({ mealsPerDay: 4, waterGoalOz: 100 });
    expect(mockGetProfile).not.toHaveBeenCalled();
  });

  // LO B1: a changed switch says nothing about meals or water.
  it('a switch turned before there is an answer does not keep the 4 and the 100 as answers', async () => {
    resetSettingsAtSignOut();
    await setUserCache({ id: 'client-1', email: 'client@example.test' });
    mockGetProfile.mockResolvedValue({ data: { water_goal_oz: null, meals_per_day: null } });
    const { result } = await renderHook(() => useSettings());
    await waitFor(() => expect(mockGetProfile).toHaveBeenCalledTimes(1));
    await act(async () => { result.current.updateSetting('fastingAlerts', false); });
    const kept = JSON.parse((await AsyncStorage.getItem(PHONE))!);
    expect(kept.fastingAlerts).toBe(false);
    expect(kept).not.toHaveProperty('mealsPerDay');
    expect(kept).not.toHaveProperty('waterGoalOz');
    // A 4 that was chosen is an answer.
    await act(async () => { result.current.updateSetting('mealsPerDay', 4); });
    expect(JSON.parse((await AsyncStorage.getItem(PHONE))!).mealsPerDay).toBe(4);
  });

  it('a switch turned while the profile is being read: the answer is taken, and the next switch keeps both', async () => {
    resetSettingsAtSignOut();
    await setUserCache({ id: 'client-1', email: 'client@example.test' });
    let answer: (v: unknown) => void = () => undefined;
    mockGetProfile.mockReturnValue(new Promise((r) => { answer = r; }));
    const { result } = await renderHook(() => useSettings());
    await waitFor(() => expect(mockGetProfile).toHaveBeenCalledTimes(1));
    await act(async () => { result.current.updateSetting('fastingAlerts', false); });
    await act(async () => { answer({ data: { water_goal_oz: 80, meals_per_day: 3 } }); });
    await waitFor(() => expect(result.current.settings.mealsPerDay).toBe(3));
    await act(async () => { result.current.updateSetting('weeklySummary', false); });
    const expected = { mealsPerDay: 3, waterGoalOz: 80, fastingAlerts: false, weeklySummary: false };
    expect(result.current.settings).toMatchObject(expected);
    expect(JSON.parse((await AsyncStorage.getItem(PHONE))!)).toMatchObject(expected);
  });
});
