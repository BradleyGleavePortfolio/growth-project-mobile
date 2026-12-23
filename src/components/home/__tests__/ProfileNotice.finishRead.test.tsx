/**
 * LS lens, growth-project-mobile#1150: a sign-up paused after "way of eating", picked up again after signing back in,
 * finished with Nuts, and the one read of the saved row gets no answer. The phone's copy is then the row of the pause
 * (an empty list) plus "sign-up is done", which this phone wrote itself. That is not "Nothing".
 */
import React from 'react';
import { act, render, screen } from '@testing-library/react-native';

jest.mock('@react-navigation/native', () => ({ NavigationContext: require('react').createContext(undefined), useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }) }));
jest.mock('@react-navigation/native-stack', () => ({ createNativeStackNavigator: () => ({
  Navigator: ({ children }: { children: React.ReactNode }) => children,
  Screen: ({ children }: { children?: unknown }) => (typeof children === 'function' ? children({ navigation: { navigate: jest.fn() } }) : null),
}) }));
let mockFinish: ((r: unknown) => Promise<void>) | undefined;
jest.mock('../../../screens/consultation/ConsultationFlow', () => ({ __esModule: true, default: (p: { onFinished: (r: unknown) => Promise<void> }) => { mockFinish = p.onFinished; return null; } }));
jest.mock('../../../screens/settings/DeleteAccountScreen', () => () => null);
jest.mock('../../../screens/settings/DataExportScreen', () => () => null);
jest.mock('../../../services/authActions', () => ({ signOut: jest.fn() }));
const mockMe = jest.fn();
jest.mock('../../../services/api', () => ({ authApi: { me: () => mockMe() }, profileApi: { update: jest.fn() } }));
jest.mock('../../../services/sentry', () => ({ setSentryUser: jest.fn() }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));

import AsyncStorage from '@react-native-async-storage/async-storage';
import ConsultationOnboardingNavigator from '../../../navigation/ConsultationOnboardingNavigator';
import EditProfileScreen from '../../../screens/client/EditProfileScreen';
import { clearUserCache, setUserCache } from '../../../lib/userCache';
import { keepOnboardingDone, noteOnboardingShown } from '../../../lib/profileOnboarding';
import type { CurrentUser } from '../../../hooks/useCurrentUser';
import { SIGNED_UP } from '../../../lib/__fixtures__/savedProfileRows';

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const paused = { ...SIGNED_UP, dietary_restrictions: [], onboardingCompleted: false };

beforeEach(async () => { await clearUserCache(); await AsyncStorage.clear(); mockMe.mockReset(); });

it('no answer to the one read after sign-up: Edit profile never shows None for a client who said Nuts', async () => {
  await setUserCache({ id: 'client-1', email: 'client@example.test', role: 'student', profile: paused as unknown as CurrentUser['profile'] });
  noteOnboardingShown('client-1');
  const flow = await render(<ConsultationOnboardingNavigator />);
  await settle();
  await act(async () => { await mockFinish?.({}); }); // the server now holds ["nuts"]
  await flow.unmount();
  mockMe.mockRejectedValue(new Error('no connection'));
  await keepOnboardingDone('client-1');
  await render(<EditProfileScreen />);
  await settle();
  expect(screen.getByLabelText('None').props.accessibilityState.selected).toBe(false);
});
