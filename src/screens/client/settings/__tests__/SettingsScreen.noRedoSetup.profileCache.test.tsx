/**
 * PROFILE-CACHE-M (t7): client Settings no longer offers "Redo profile setup" (owner #ALM-E132; LO-1323-1 N1:
 * once b#1323 deploys the row sets the server flag false while the cached profile still says done). Every other
 * Settings row stays where it was: the full text of every section, in order, is the base's minus the two Redo lines.
 */
import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { render, within } from '@testing-library/react-native';
import type { NavigationProp, ParamListBase } from '@react-navigation/native';
import SettingsScreen from '../../SettingsScreen';

jest.mock('../../../../hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ id: 'settings-client', name: 'Alex', email: 'alex.mail.test' }),
}));
jest.mock('../../../../hooks/useSettings', () => ({
  useSettings: () => ({
    settings: { mealsPerDay: 4, waterGoalOz: 100, dailyCheckin: true,
      mealReminders: true, fastingAlerts: true, weeklySummary: true, hapticsEnabled: true },
    updateSetting: jest.fn(),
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
jest.mock('../../../../api/coachSharingApi', () => ({ readCoachSharing: jest.fn(async () => ({ kind: 'ok', state: {} })) }));
jest.mock('../../../../services/authActions', () => ({ signOut: jest.fn(),
  prepareSignOutConfirm: jest.fn(async () => 'Are you sure you want to sign out?') }));
jest.mock('../../../../utils/supabaseAuth', () => ({ updateSupabasePassword: jest.fn(async () => ({ ok: true })) }));
jest.mock('../../../../hooks/useIdentity', () => ({ useFoundingNumber: () => ({ data: null }) }));
jest.mock('../../../../hooks/useBiometricGate', () => ({
  isBiometricSupportedOnDevice: jest.fn(async () => true),
  getBiometricOptIn: jest.fn(async () => false), setBiometricOptIn: jest.fn(async () => {}),
}));
jest.mock('expo-local-authentication', () => ({
  authenticateAsync: jest.fn(async () => ({ success: true })),
}), { virtual: true });
jest.mock('../../../../tutorial/tutorialStore', () => ({
  useTutorialStore: () => 'paused', dispatchTutorial: jest.fn(), startClientTutorial: jest.fn(),
}));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ getParent: () => ({ navigate: jest.fn() }) }),
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, [cb]),
}));
jest.mock('../../../../config/featureFlags', () => ({
  featureFlags: { consultationOnboarding: true, romanChat: true, clientTutorial: true },
}));
jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ name }: { name: string }) =>
    require('react').createElement(require('react-native').Text, { testID: `icon-${name}` }),
}));

const navigation = { goBack: jest.fn(), navigate: jest.fn() } as unknown as NavigationProp<ParamListBase>;

/** Every Text string inside one section, in screen order (icons excluded). */
function sectionText(view: Awaited<ReturnType<typeof render>>, id: string): string[] {
  return within(view.getByTestId(`settings-section-${id}`)).queryAllByText(/\S/)
    .filter((node) => !String(node.props.testID ?? '').startsWith('icon-'))
    .map((node) => {
      const kids = ([] as unknown[]).concat(node.props.children);
      return kids.filter((kid) => typeof kid === 'string' || typeof kid === 'number').join('');
    })
    .filter((text) => text.length > 0);
}

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
});

it('t7: client Settings shows no "Redo profile setup", and every other row keeps its place', async () => {
  const view = await render(<SettingsScreen navigation={navigation} />);
  await view.findByLabelText('Biometric unlock');
  await view.findByText('7:30 AM');
  await view.findByText('Coach sharing');

  expect(view.queryByText('Redo profile setup')).toBeNull();
  expect(view.queryByText('Answer the setup questions again.')).toBeNull();
  expect(view.queryByLabelText('Redo profile setup')).toBeNull();

  // The Account section as the base draws it, without the Redo row's two lines.
  expect(sectionText(view, 'account')).toEqual([
    'Account', 'Name', 'Alex', 'Email', 'alex.mail.test', 'Add a coach code', 'Connect this account to a coach.',
    'Change password', 'Appearance', 'Light', 'System', 'Light appearance is used for both options.',
    'Haptics enabled', 'Biometric unlock', 'Require Face ID, Touch ID, or your passcode when reopening the app.',
    'Delete account', 'Sign out',
  ]);
  // Sections below Account are unchanged.
  expect(sectionText(view, 'training-food')).toEqual(['Training and food', 'Meals per day', '4', 'Water goal (fl oz)', '100']);
});
