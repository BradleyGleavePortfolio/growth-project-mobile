/** LATE-ANSWERS-M, point b, on the real Settings page: "Summary emails" waits for the server before the phone keeps it. */
import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { ThemeProvider } from '../../../theme/ThemeProvider';
import { notificationsApi } from '../../../services/api';
import { DEFAULT_SETTINGS, resetSettingsAtSignOut, SETTINGS_KEY } from '../../../hooks/useSettings';
import SettingsScreen from '../SettingsScreen';

jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'someone', email: 'client@example.com' }) }));
jest.mock('../../../services/api', () => ({
  profileApi: { update: jest.fn(async () => ({})) },
  notificationsApi: { updatePreferences: jest.fn(), getPreferences: jest.fn(async () => ({ data: {} })) },
}));
jest.mock('../../../services/authActions', () => ({ signOut: jest.fn(), refreshProfile: jest.fn(), prepareSignOutConfirm: jest.fn() }));
jest.mock('../../../utils/supabaseAuth', () => ({ updateSupabasePassword: jest.fn() }));
jest.mock('../../../components/BiometricUnlockSetting', () => () => null);
jest.mock('../settings/ClientTutorialSetting', () => () => null);
jest.mock('../../../hooks/useIdentity', () => ({ useFoundingNumber: () => ({ data: null }) }));
jest.mock('@react-navigation/native', () => ({ useFocusEffect: (cb: () => void) => require('react').useEffect(cb, [cb]) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

const FIRST = { ...DEFAULT_SETTINGS, unit: 'kg', mealsPerDay: 6, waterGoalOz: 120 };
const NEXT = { ...DEFAULT_SETTINGS, mealsPerDay: 3, waterGoalOz: 64 };
const onPhone = async () => JSON.parse((await AsyncStorage.getItem(SETTINGS_KEY)) ?? 'null');
/** The Settings page of a person with these settings on the phone. */
async function opens(settings: object & { waterGoalOz: number }) {
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  const view = await render(<ThemeProvider><SettingsScreen navigation={{ goBack: jest.fn(), navigate: jest.fn() } as never} /></ThemeProvider>);
  await waitFor(() => expect(view.getByText(String(settings.waterGoalOz))).toBeTruthy());
  return view;
}
it.each(['signs out', 'stays'])('"Summary emails" is turned off on a slow line, and the person %s', async (then) => {
  let answer: () => void = () => undefined;
  jest.mocked(notificationsApi.updatePreferences).mockImplementation((() => new Promise((ok) => { answer = () => ok({}); })) as never);
  let view = await opens(FIRST);
  await fireEvent(view.getByLabelText('Summary emails'), 'valueChange', false);
  if (then === 'signs out') {
    await view.unmount();
    resetSettingsAtSignOut(); // what signOut() does with the settings, before it removes the key
    view = await opens(NEXT);
  } else await fireEvent.press(view.getByLabelText('Decrease water goal'));
  await act(async () => { answer(); await new Promise((r) => setTimeout(r, 20)); });
  // The next person keeps their own units, water goal and meals; one person keeps both changes.
  const kept = then === 'signs out' ? NEXT : { ...FIRST, waterGoalOz: 110, weeklySummary: false, answersOnly: true };
  expect(await onPhone()).toEqual(kept);
  expect(view.queryByText(String(kept.waterGoalOz))).not.toBeNull();
  resetSettingsAtSignOut();
});
