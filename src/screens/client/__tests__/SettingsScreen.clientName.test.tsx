/**
 * CLIENT-NAME-M, FIX-1095-1 b (t2, t3): client Settings, Account section, draws the client's own saved name (the initial
 * in the circle and the Name row). The server saves the email address as the name for a Google or Apple sign-up with no
 * name, and the part before the at sign for an adopted email sign-up. Neither is a name: Settings keeps its own no-name
 * drawing, "No name set" and no circle; the address shows only as the email. A real name is unchanged. Mounted with the
 * mocks of SettingsScreen.checkInTime.test.tsx. Made-up addresses on a reserved example domain.
 */
import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, render, within } from '@testing-library/react-native';
import type { NavigationProp, ParamListBase } from '@react-navigation/native';

const EMAIL = 'jo.lee@example.org';
let mockName: string | undefined;
jest.mock('../../../hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ id: 'client-a', email: 'jo.lee@example.org', name: mockName, coach_id: 'c1' }),
}));
jest.mock('../../../services/api', () => ({
  profileApi: { update: jest.fn(async () => ({})) },
  notificationsApi: { updatePreferences: jest.fn(async () => ({})), getPreferences: jest.fn(async () => ({ data: {} })) },
}));
jest.mock('../../../api/coachSharingApi', () => ({ readCoachSharing: jest.fn(async () => ({ kind: 'ok', state: {} })) }));
jest.mock('../../../services/authActions', () => ({
  signOut: jest.fn(), refreshProfile: jest.fn(), prepareSignOutConfirm: jest.fn(async () => null),
}));
jest.mock('../../../utils/supabaseAuth', () => ({ updateSupabasePassword: jest.fn(async () => ({ ok: true })) }));
jest.mock('../../../components/BiometricUnlockSetting', () => () => null);
jest.mock('../settings/ClientTutorialSetting', () => () => null);
jest.mock('../../../hooks/useIdentity', () => ({ useFoundingNumber: () => ({ data: null }) }));
jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, [cb]),
}));
jest.mock('../../../config/featureFlags', () => ({ featureFlags: { consultationOnboarding: true, romanChat: true } }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

import SettingsScreen from '../SettingsScreen';

const navigationStub: Pick<NavigationProp<ParamListBase>, 'goBack' | 'navigate'> = { goBack: jest.fn(), navigate: jest.fn() };
const show = async (name: string | undefined) => {
  mockName = name;
  const view = await render(<SettingsScreen navigation={navigationStub as NavigationProp<ParamListBase>} />);
  await act(async () => { await Promise.resolve(); });
  return within(view.getByTestId('settings-section-account'));
};
const hidden = { includeHiddenElements: true };

beforeEach(() => AsyncStorage.clear());

describe('t2: Settings never draws an address as the client\'s name', () => {
  it.each([
    ['the account\'s address', EMAIL],
    ['the part before the at sign', 'jo.lee'],
    ['a relay address', 'x7k2q9@privaterelay.example.org'],
  ])('%s: the Name row says "No name set"', async (_what, name) => {
    const account = await show(name);
    expect(account.getByLabelText('Name, No name set')).toBeTruthy();
    expect(account.getByText(EMAIL)).toBeTruthy(); // the Email row, and nowhere else
    expect(account.queryByText(/^jo\.lee$|x7k2q9/, hidden)).toBeNull();
  });

  it.each([
    ['the account\'s address', EMAIL],
    ['the part before the at sign', 'jo.lee'],
    ['a relay address', 'x7k2q9@privaterelay.example.org'],
  ])('%s: no initial in a circle', async (_what, name) => {
    const account = await show(name);
    expect(account.queryByText(/^\w$/, hidden)).toBeNull();
  });
});

describe('t3: what stays the same', () => {
  it.each([['an empty name', ''], ['no name', undefined]])('%s: "No name set" and no initial', async (_what, name) => {
    const account = await show(name);
    expect(account.getByLabelText('Name, No name set')).toBeTruthy();
    expect(account.queryByText(/^\w$/, hidden)).toBeNull();
  });

  it('a real name: the Name row and its initial', async () => {
    const account = await show('Jo Lee');
    expect(account.getByLabelText('Name, Jo Lee')).toBeTruthy();
    expect(account.getByText('J', hidden)).toBeTruthy();
    expect(account.queryByText('No name set')).toBeNull();
  });
});
