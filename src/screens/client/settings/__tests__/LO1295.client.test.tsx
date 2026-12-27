/** LO lens, growth-project-mobile#1295: the real client page, the real password call and the real sign-in library; only the wire is played. */
import React from 'react';
import { Alert, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, waitFor, within } from '@testing-library/react-native';
import type { NavigationProp, ParamListBase } from '@react-navigation/native';
import SettingsScreen from '../../SettingsScreen';
import { ThemeProvider } from '../../../../theme/ThemeProvider';
import { profileApi, notificationsApi } from '../../../../services/api';
import { signOut } from '../../../../services/authActions';
import { __setSupabaseForTests } from '../../../../utils/supabaseAuth';
import { setBiometricOptIn } from '../../../../hooks/useBiometricGate';
import { restartTour } from '../../../../tour/tourStore';

const mockUpdateSetting = jest.fn();
const mockParentNavigate = jest.fn();
let mockRomanEnabled = true;
let mockTutorialEnabled = true;
jest.mock('../../../../hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ id: 'settings-client', name: 'Alex', email: 'alex@example.org' }),
}));
jest.mock('../../../../hooks/useSettings', () => ({
  useSettings: () => ({
    settings: { mealsPerDay: 4, waterGoalOz: 100, dailyCheckin: true,
      mealReminders: true, fastingAlerts: true, weeklySummary: true, hapticsEnabled: true },
    updateSetting: mockUpdateSetting,
  }),
}));
jest.mock('../../../day-one/answers', () => ({
  readDayOneAnswers: jest.fn(async () => ({ checkInTime: { hour: 7, minute: 30 } })),
}));
jest.mock('../../../../services/api', () => ({
  profileApi: { update: jest.fn(async () => ({})) },
  notificationsApi: {
    updatePreferences: jest.fn(async () => ({})),
    getPreferences: jest.fn(async () => ({ data: { digest_email: true } })),
  },
}));
// K1-14: the Coach sharing row follows the server's coach link (GET /consent/me); this client has a coach.
jest.mock('../../../../api/coachSharingApi', () => ({ readCoachSharing: jest.fn(async () => ({ kind: 'ok', state: {} })) }));
jest.mock('../../../../services/authActions', () => ({ signOut: jest.fn(), refreshProfile: jest.fn(),
  prepareSignOutConfirm: jest.fn(async () => 'Are you sure you want to sign out?') }));
jest.mock('../../../../services/secureStorage', () => ({ secureStorage: { getItem: jest.fn(), setItem: jest.fn(), removeItem: jest.fn() } }));
jest.mock('../../../../config/env', () => { const a = jest.requireActual('../../../../config/env'); return { ...a, env: { ...a.env, SUPABASE_URL: 'https://project.example.test', SUPABASE_ANON_KEY: 'anon-test-key' } }; });
jest.mock('../../../../hooks/useIdentity', () => ({ useFoundingNumber: () => ({ data: null }) }));
jest.mock('../../../../hooks/useBiometricGate', () => ({
  isBiometricSupportedOnDevice: jest.fn(async () => true),
  getBiometricOptIn: jest.fn(async () => false), setBiometricOptIn: jest.fn(async () => {}),
}));
jest.mock('expo-local-authentication', () => ({
  authenticateAsync: jest.fn(async () => ({ success: true })),
}));
jest.mock('../../../../tour/tourStore', () => ({ restartTour: jest.fn() }));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ getParent: () => ({ navigate: mockParentNavigate }) }),
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, [cb]),
}));
jest.mock('../../../../config/featureFlags', () => ({
  featureFlags: { get consultationOnboarding() { return mockRomanEnabled; },
    get romanChat() { return mockRomanEnabled; },
    get clientTutorial() { return mockTutorialEnabled; } },
}));
jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ name }: { name: string }) =>
    require('react').createElement(require('react-native').Text, { testID: `icon-${name}` }),
}));

const navigationStub: Pick<NavigationProp<ParamListBase>, 'goBack' | 'navigate'> = {
  goBack: jest.fn(), navigate: jest.fn(),
};
const navigation = navigationStub as NavigationProp<ParamListBase>;
beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  mockRomanEnabled = true;
  mockTutorialEnabled = true;
});

const mockWire: { look: 'ok' | 'lost'; change: 'ok' | 'lost' | 'err500' | 'same' | 'held'; end?: () => void; sent: number } = { look: 'ok', change: 'ok', sent: 0 };
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const TOKEN = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', exp: 4102444800 })}.c2lnbmF0dXJl`;
const USER = { id: 'u1', aud: 'authenticated', email: 'one@example.org', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
const reply = (status: number, body: unknown) => ({ ok: status < 300, status, json: async () => body, headers: { get: () => null } });
const realFetch = global.fetch;
const wireUp = () => {
  Object.assign(mockWire, { look: 'ok', change: 'ok', end: undefined, sent: 0 });
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  (jest.requireMock('../../../../services/secureStorage') as { secureStorage: { getItem: jest.Mock } }).secureStorage.getItem.mockImplementation(async (k: string) => (k === 'supabase_token' ? TOKEN : k === 'supabase_refresh_token' ? 'refresh-test' : null));
  global.fetch = (async (_: string, init: RequestInit) => {
    if (init.method !== 'PUT') {
      if (mockWire.look === 'lost') throw new TypeError('Network request failed');
      return reply(200, USER);
    }
    mockWire.sent += 1;
    if (mockWire.change === 'held') await new Promise<void>((_done, no) => { mockWire.end = () => no(new TypeError('Network request failed')); });
    if (mockWire.change === 'lost') throw new TypeError('Network request failed');
    if (mockWire.change === 'err500') return reply(500, { error_code: 'unexpected_failure', msg: 'raw' });
    if (mockWire.change === 'same') return reply(422, { error_code: 'same_password', msg: 'New password should be different from the old password.' });
    return reply(200, USER);
  }) as never;
  __setSupabaseForTests(async () => jest.requireActual('@supabase/supabase-js'));
};

let alert: jest.SpyInstance;
beforeEach(() => { wireUp(); alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined); });
afterEach(() => { global.fetch = realFetch; });
type Ui = Awaited<ReturnType<typeof render>>;
const shown = (ui: Ui, words: string | RegExp) => !!ui.queryByText(words);
const NO_ANSWER = 'No answer yet. Check your connection, then tap again.';
const fill = async (ui: Ui) => { for (const f of ['New password', 'Confirm new password']) await fireEvent.changeText(ui.getByLabelText(f), 'Test-passw0rd'); };
const ready = (ui: Ui) => waitFor(() => { if (ui.getByLabelText('Update password').props.accessibilityState?.busy) throw new Error('still busy'); });

it('LO B1 client: the change was sent and got no answer; Update again with no line at all does not say the password was not changed', async () => {
  const ui = await render(<SettingsScreen navigation={navigation} />);
  await fireEvent.press(ui.getByText('Change password'));
  await fill(ui);
  mockWire.change = 'lost';
  await fireEvent.press(ui.getByLabelText('Update password'));
  await waitFor(() => { if (!shown(ui, NO_ANSWER)) throw new Error('not yet'); });
  mockWire.look = 'lost';
  await fireEvent.press(ui.getByLabelText('Update password'));
  await ready(ui);
  expect(mockWire.sent).toBe(1);
  expect(shown(ui, /was not changed/)).toBe(false);
});

it('LO look (b) client: closed and opened again, a late no answer is shown there, and ends with the first call', async () => {
  const ui = await render(<SettingsScreen navigation={navigation} />);
  await fireEvent.press(ui.getByText('Change password'));
  await fill(ui);
  mockWire.change = 'held';
  await fireEvent.press(ui.getByLabelText('Update password'));
  await waitFor(() => { if (!mockWire.end) throw new Error('not sent yet'); });
  await fireEvent.press(ui.getByLabelText('Close'));
  await fireEvent.press(ui.getByText('Change password'));
  expect(ui.getByLabelText('Update password').props.accessibilityState?.busy).toBe(true);
  mockWire.end?.();
  await ready(ui);
  expect(shown(ui, NO_ANSWER)).toBe(true);
  expect(shown(ui, /was not changed/)).toBe(false);
  expect(alert).not.toHaveBeenCalled();
});
