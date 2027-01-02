/**
 * REFINE-2-1, 1: "Check-in reminders" stands on Settings and on Notification preferences. Both read and write the setting the
 * reminder obeys, so a change on either one is seen on the other. The real pages; the server is one flat row.
 */
import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

/** The row as the server makes it for a new person: no reminder by email. */
const START: Record<string, boolean> = {
  muted: false,
  missed_checkin_push: true, missed_checkin_inapp: true, missed_checkin_email: false,
  nudge_missed_checkin_push: true, nudge_missed_checkin_inapp: true, nudge_missed_checkin_email: false,
};
let mockRow: Record<string, boolean>;
const mockRead = async () => ({ data: { ...mockRow } });
const mockWrite = async (body: Record<string, boolean>) => { mockRow = { ...mockRow, ...body }; return mockRead(); };
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: () => mockRead(), patch: (_url: string, body: Record<string, boolean>) => mockWrite(body) },
  profileApi: { get: async () => ({ data: {} }), update: async () => ({}) },
  notificationsApi: { getPreferences: () => mockRead(), updatePreferences: (body: Record<string, boolean>) => mockWrite(body) },
}));
jest.mock('../../../config/featureFlags', () => ({ NOTIFICATIONS_MOCK_ENABLED: false, featureFlags: {} }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'client', email: 'client@example.test' }) }));
jest.mock('../../../lib/userCache', () => ({ readUserCache: async () => null, readUserCacheSync: () => ({ id: 'client', role: 'student' }) }));
jest.mock('../../../services/authActions', () => ({ signOut: jest.fn(), prepareSignOutConfirm: jest.fn() }));
jest.mock('../../../utils/supabaseAuth', () => ({ updateSupabasePassword: jest.fn() }));
jest.mock('../../settings/usePlanRenewalGate', () => {
  const gate = { renewalOn: false, gateFailed: false, rereadIfFailed: async () => undefined };
  return { usePlanRenewalGate: () => gate };
});
jest.mock('../../../lib/consultation/report', () => ({ reportUnexpected: jest.fn() }));
jest.mock('../../../components/BiometricUnlockSetting', () => () => null);
jest.mock('../../client/settings/ClientTutorialSetting', () => () => null);
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, [cb]),
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

import SettingsScreen from '../../client/SettingsScreen';
import NotificationPreferencesScreen from '../NotificationPreferencesScreen';

/** What each page says of the reminder, each opened anew. */
async function settings() {
  const page = await render(<SettingsScreen navigation={{ navigate: jest.fn(), goBack: jest.fn() } as never} />);
  await waitFor(() => expect(page.getByLabelText('Check-in reminders')).toBeTruthy());
  return { ...page, turn: (on: boolean) => fireEvent(page.getByLabelText('Check-in reminders'), 'valueChange', on),
    says: () => page.getByLabelText('Check-in reminders').props.value as boolean };
}
async function preferences() {
  const page = await render(<NotificationPreferencesScreen />);
  await page.findByLabelText('Check-in reminders via Push');
  const at = (channel: string) => page.getByLabelText(`Check-in reminders via ${channel}`);
  return { ...page, turn: (channel: string, on: boolean) => fireEvent(at(channel), 'valueChange', on),
    says: () => ['Push', 'In-app', 'Email'].map((channel) => at(channel).props.value as boolean) };
}

beforeEach(async () => { mockRow = { ...START }; await AsyncStorage.clear(); });

it('off on Settings is off on Notification preferences, and on again is on again', async () => {
  const first = await settings();
  await first.turn(false);
  await waitFor(() => expect(mockRow.nudge_missed_checkin_push).toBe(false));
  await first.unmount();
  const off = await preferences();
  expect(off.says()).toEqual([false, false, false]);
  await off.unmount();
  const second = await settings();
  await waitFor(() => expect(second.says()).toBe(false));
  await second.turn(true);
  await waitFor(() => expect(mockRow.nudge_missed_checkin_push).toBe(true));
  await second.unmount();
  expect((await preferences()).says()).toEqual([true, true, false]);
});

it('off on Notification preferences is off on Settings', async () => {
  const page = await preferences();
  for (const [channel, column] of [['Push', 'nudge_missed_checkin_push'], ['In-app', 'nudge_missed_checkin_inapp']]) {
    await page.turn(channel, false);
    await waitFor(() => expect(mockRow[column]).toBe(false));
    await waitFor(() => expect(page.getByLabelText('Mute all notifications').props.disabled).toBe(false));
  }
  await page.unmount();
  const after = await settings();
  await waitFor(() => expect(after.says()).toBe(false));
});
