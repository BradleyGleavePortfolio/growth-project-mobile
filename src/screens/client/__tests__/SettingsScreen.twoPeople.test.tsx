/**
 * LATE-ANSWERS-M, point b, on the real Settings page: "Summary emails" waits for the server before it is kept on the phone.
 * The hook alone: src/hooks/__tests__/useSettings.twoPeople.test.ts.
 */
import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import type { NavigationProp, ParamListBase } from '@react-navigation/native';
import { ThemeProvider } from '../../../theme/ThemeProvider';
import { notificationsApi, profileApi } from '../../../services/api';
import { DEFAULT_SETTINGS, resetSettingsAtSignOut, SETTINGS_KEY } from '../../../hooks/useSettings';
import SettingsScreen from '../SettingsScreen';

jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'someone', email: 'client@example.com' }) }));
jest.mock('../../../services/api', () => ({
  profileApi: { get: jest.fn(async () => ({ data: {} })), update: jest.fn(async () => ({})) },
  notificationsApi: { updatePreferences: jest.fn(), getPreferences: jest.fn(async () => ({ data: {} })) },
}));
jest.mock('../../../services/authActions', () => ({ signOut: jest.fn(), refreshProfile: jest.fn(), prepareSignOutConfirm: jest.fn() }));
jest.mock('../../../utils/supabaseAuth', () => ({ updateSupabasePassword: jest.fn() }));
jest.mock('../../../components/BiometricUnlockSetting', () => () => null);
jest.mock('../settings/ClientTutorialSetting', () => () => null);
jest.mock('../../../hooks/useIdentity', () => ({ useFoundingNumber: () => ({ data: null }) }));
jest.mock('@react-navigation/native', () => ({ useFocusEffect: (cb: () => void) => require('react').useEffect(cb, [cb]) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

const navigation = { goBack: jest.fn(), navigate: jest.fn() } as unknown as NavigationProp<ParamListBase>;
const FIRST = { ...DEFAULT_SETTINGS, unit: 'kg', mealsPerDay: 6, waterGoalOz: 120 };
const NEXT = { ...DEFAULT_SETTINGS, mealsPerDay: 3, waterGoalOz: 64 };
const onPhone = async () => JSON.parse((await AsyncStorage.getItem(SETTINGS_KEY)) ?? 'null');
const turns = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });

/** Settings with these values on the phone; "Summary emails" is turned off and its answer waits. */
async function turnsSummaryEmailsOff() {
  let answer: () => void = () => undefined;
  jest.mocked(notificationsApi.updatePreferences).mockImplementation((() => new Promise((ok) => { answer = () => ok({}); })) as never);
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(FIRST));
  const view = await render(<ThemeProvider><SettingsScreen navigation={navigation} /></ThemeProvider>);
  await waitFor(() => expect(view.getByText('120')).toBeTruthy());
  await fireEvent(view.getByLabelText('Summary emails'), 'valueChange', false);
  expect(notificationsApi.updatePreferences).toHaveBeenCalledTimes(1);
  return { view, answer: async () => { await act(async () => answer()); await turns(); } };
}

beforeEach(async () => { jest.clearAllMocks(); resetSettingsAtSignOut(); await AsyncStorage.clear(); });

it('the first person turns "Summary emails" on a slow line and signs out: the next one keeps their own units, water goal and meals', async () => {
  const { view, answer } = await turnsSummaryEmailsOff();
  await view.unmount();
  resetSettingsAtSignOut(); await AsyncStorage.removeItem(SETTINGS_KEY); // what signOut() does with the settings
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(NEXT));
  const next = await render(<ThemeProvider><SettingsScreen navigation={navigation} /></ThemeProvider>);
  await waitFor(() => expect(next.getByText('64')).toBeTruthy());
  await answer();
  expect(next.queryByText('64')).not.toBeNull();
  expect(await onPhone()).toEqual(NEXT);
});

it('one person: "Summary emails" waits while the water goal is changed, and both stay', async () => {
  const { view, answer } = await turnsSummaryEmailsOff();
  await fireEvent.press(view.getByLabelText('Decrease water goal'));
  expect(profileApi.update).toHaveBeenLastCalledWith({ water_goal_oz: 110 });
  await answer();
  expect(await onPhone()).toEqual({ ...FIRST, waterGoalOz: 110, weeklySummary: false });
  expect(view.queryByText('110')).not.toBeNull();
});
