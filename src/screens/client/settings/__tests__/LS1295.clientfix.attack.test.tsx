jest.mock('../../../../utils/supabaseAuth', () => jest.requireActual('../../../../utils/supabaseAuth.lsfix'));
/** LS round 1, #1295: the client's page with the real call and the real library. */
import React from 'react';
import { Alert, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render } from '@testing-library/react-native';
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
  useCurrentUser: () => ({ id: 'settings-client', name: 'Alex', email: 'alex@example.com' }),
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

let mockToken: string | null = null;
jest.mock('../../../../services/secureStorage', () => ({
  secureStorage: { getItem: jest.fn(async (key: string) => (key === 'supabase_token' ? mockToken : 'refresh-test')) },
}));
jest.mock('../../../../config/env', () => ({ ...jest.requireActual('../../../../config/env'), env: { ...jest.requireActual('../../../../config/env').env, SUPABASE_URL: 'https://project.example.test', SUPABASE_ANON_KEY: 'anon-test-key' } }));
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


const part = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: 'u1', exp: 4102444800 })}.c2lnbmF0dXJl`;
const USER = { id: 'u1', aud: 'authenticated', email: 'one@example.org', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
type Wire = (init: RequestInit) => Promise<unknown>;
const answer = (status: number, body: unknown) => ({ ok: status < 300, status, json: async () => body, headers: { get: () => null } });
const lost: Wire = async () => { throw new TypeError('Network request failed'); };
/** The server, which keeps what it was sent; `look` is GET /user, `change` PUT /user. */
let current: string;
let look: Wire;
let change: Wire;
let sent: string[];
const passwordOf = (init: RequestInit) => (JSON.parse(String(init.body)) as { password: string }).password;
const looks: Wire = async () => answer(200, USER);
const takes: Wire = async (init) => {
  const p = passwordOf(init);
  if (p === current) return answer(422, { error_code: 'same_password', msg: 'New password should be different from the old password.' });
  current = p;
  return answer(200, USER);
};
/** The server takes it, the answer is lost on the way back. */
const takesAndIsLost: Wire = async (init) => { await takes(init); throw new TypeError('Network request failed'); };
const held = () => {
  let give: (a: unknown) => void = () => undefined;
  const wire: Wire = (init) => new Promise((done, fail) => {
    give = done;
    const end = () => fail(new Error('The operation was aborted.'));
    if (init.signal?.aborted) end();
    init.signal?.addEventListener('abort', end);
  });
  return { wire, give: (a: unknown) => act(async () => { give(a); }) };
};
const settle = () => act(async () => { for (let i = 0; i < 12; i += 1) await new Promise((done) => { setImmediate(done); }); });
const realFetch = global.fetch;
const heard: string[] = [];
let alerts: unknown[][];
beforeEach(() => {
  mockToken = token;
  [current, look, change, sent, alerts] = ['the old one 0', looks, takes, [], []];
  heard.length = 0;
  for (const m of ['log', 'info', 'warn', 'error', 'debug'] as const) jest.spyOn(console, m).mockImplementation((...a: unknown[]) => { heard.push(a.map((x) => (x instanceof Error ? `${x.message} ${x.stack}` : JSON.stringify(x))).join(' ')); });
  jest.spyOn(Alert, 'alert').mockImplementation((...a: unknown[]) => { alerts.push(a); });
  global.fetch = ((_: string, init: RequestInit) => {
    if (init.method !== 'PUT') return look(init);
    if (!init.signal?.aborted) sent.push(passwordOf(init));
    return change(init);
  }) as never;
  __setSupabaseForTests(async () => jest.requireActual('@supabase/supabase-js'));
});
afterEach(() => { global.fetch = realFetch; jest.restoreAllMocks(); });

type Ui = Awaited<ReturnType<typeof render>>;
const fill = async (ui: Ui, p: string) => { for (const f of ['New password', 'Confirm new password']) await act(async () => { await fireEvent.changeText(ui.getByLabelText(f), p); }); };
const tap = async (ui: Ui, label: string) => { await act(async () => { await fireEvent.press(ui.getByLabelText(label)); }); await settle(); };
const openSheet = async (ui: Ui) => { await act(async () => { await fireEvent.press(ui.getByText('Change password')); }); await settle(); };

it('LS C1 [B]: client: sent, the answer lost; Update again while the line is still down does not say "was not changed"', async () => {
  const ui = await render(<SettingsScreen navigation={navigation} />);
  await openSheet(ui);
  await fill(ui, 'New-passw0rd');
  change = takesAndIsLost;
  await tap(ui, 'Update password');
  expect(ui.getByText('No answer yet. Check your connection, then tap again.')).toBeTruthy();
  look = lost;
  await tap(ui, 'Update password');
  expect(current).toBe('New-passw0rd');
  expect(!!ui.queryByText(/was not changed/)).toBe(false);
});

it('LS C2: client: closed and opened again while the first waits: what stands there when the first ends', async () => {
  const slow = held();
  change = slow.wire;
  const ui = await render(<SettingsScreen navigation={navigation} />);
  await openSheet(ui);
  await fill(ui, 'First-passw0rd');
  await tap(ui, 'Update password');
  await tap(ui, 'Close');
  await openSheet(ui);
  const busy = ui.getByLabelText('Update password').props.accessibilityState.busy;
  await fill(ui, 'Half typ');
  await slow.give(answer(422, { error_code: 'weak_password', msg: 'weak' }));
  await settle();
  expect({ busy, foreign: !!ui.queryByText(/Choose a stronger password/), typed: ui.getByLabelText('New password').props.value }).toEqual({ busy: false, foreign: false, typed: 'Half typ' });
});

it('LS C3: client: closed, then the first ends without an answer: the sheet opens clean', async () => {
  const slow = held();
  change = slow.wire;
  const ui = await render(<SettingsScreen navigation={navigation} />);
  await openSheet(ui);
  await fill(ui, 'First-passw0rd');
  await tap(ui, 'Update password');
  await tap(ui, 'Close');
  await slow.give(Promise.reject(new TypeError('Network request failed')));
  await settle();
  await openSheet(ui);
  expect(!!ui.queryByText(/No answer yet/)).toBe(false);
});
