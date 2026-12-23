jest.mock('../ConsultationOnboardingNavigator', () => jest.requireActual('../ConsultationOnboardingNavigator.mk5'));
/**
 * PROFILE-TRUE-M (C1 of growth-project-mobile#1150): a sign-up paused after "way of eating", picked up again after
 * signing back in, finished with Nuts, and the one read of the saved row gets no answer. The phone then holds the row
 * of the pause plus "sign-up is done", which it wrote itself: that is not "Nothing", and Edit profile never says so.
 */
import React from 'react';
import { act, render, screen } from '@testing-library/react-native';

jest.mock('@react-navigation/native', () => ({ NavigationContext: require('react').createContext(undefined), useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }) }));
jest.mock('@react-navigation/native-stack', () => ({ createNativeStackNavigator: () => ({
  Navigator: ({ children }: { children: React.ReactNode }) => children,
  Screen: ({ children }: { children?: unknown }) => (typeof children === 'function' ? children({ navigation: { navigate: jest.fn() } }) : null),
}) }));
let mockFinish: ((r: unknown) => Promise<void>) | undefined;
jest.mock('../../screens/consultation/ConsultationFlow', () => ({ __esModule: true, default: (p: { onFinished: (r: unknown) => Promise<void> }) => { mockFinish = p.onFinished; return null; } }));
jest.mock('../../screens/settings/DeleteAccountScreen', () => () => null);
jest.mock('../../screens/settings/DataExportScreen', () => () => null);
jest.mock('../../services/authActions', () => ({ signOut: jest.fn() }));
const mockMe = jest.fn();
jest.mock('../../services/api', () => ({ authApi: { me: () => mockMe() }, profileApi: { update: jest.fn() } }));
jest.mock('../../services/sentry', () => ({ setSentryUser: jest.fn() }));
jest.mock('../../lib/analytics', () => ({ track: jest.fn() }));

import AsyncStorage from '@react-native-async-storage/async-storage';
import ConsultationOnboardingNavigator from '../ConsultationOnboardingNavigator';
import EditProfileScreen from '../../screens/client/EditProfileScreen';
import { clearUserCache, readUserCache, setUserCache } from '../../lib/userCache';
import { getProfileCompletion } from '../../lib/profileCompletion';
import { keepOnboardingDone, noteOnboardingShown, restoreOnboardingDoneAtSignIn } from '../../lib/profileOnboarding';
import { ALL_THREE, SIGNED_UP } from '../../lib/__fixtures__/savedProfileRows';
import type { CurrentUser } from '../../hooks/useCurrentUser';

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const person = (id: string, row: object) => ({ id, email: `${id}@example.test`, role: 'student', profile: row }) as unknown as CurrentUser;
const ALLERGIES = ['None', 'Nut Allergy', 'Dairy Allergy'];

/** The finish of sign-up on this phone; the server holds ["nuts"] from here on, and the one read after it fails. */
async function finishes(id: string, pausedList: string[]) {
  await setUserCache(person(id, { ...SIGNED_UP, dietary_restrictions: pausedList, onboardingCompleted: false }));
  noteOnboardingShown(id);
  const flow = await render(<ConsultationOnboardingNavigator />);
  await settle();
  await act(async () => { await mockFinish?.({}); });
  await flow.unmount();
  mockMe.mockRejectedValue(new Error('no connection'));
  await keepOnboardingDone(id);
}
async function signsIn(id: string, row: object, answered: boolean) {
  await clearUserCache();
  await setUserCache(person(id, row));
  if (answered) mockMe.mockResolvedValue({ data: person(id, row) });
  else mockMe.mockRejectedValue(new Error('no connection'));
  await restoreOnboardingDoneAtSignIn(person(id, row));
}
async function shown() {
  const page = await render(<EditProfileScreen />);
  await settle();
  const names = ALLERGIES.filter((name) => screen.getByLabelText(name).props.accessibilityState.selected);
  await page.unmount();
  return names;
}

beforeEach(async () => { await clearUserCache(); await AsyncStorage.clear(); mockMe.mockReset(); });

it.each([['nothing yet', []], ['dairy, changed since', ['dairy']]])('the copy of the pause held %s: nothing is shown as picked, never None, and the answer counts as open', async (_what, list) => {
  await finishes('client-1', list);
  expect(await shown()).toEqual([]);
  const user = await readUserCache();
  expect(user?.profile?.onboardingCompleted).toBe(true);
  expect(getProfileCompletion(user).missing).toEqual(['diet_restrictions']);
});

it.each([['with', true], ['without', false]])('signed out and in again, %s an answer to the read: Nut Allergy, never None', async (_what, answered) => {
  await finishes('client-1', []);
  await signsIn('client-1', { ...SIGNED_UP, dietary_restrictions: ['nuts'] }, answered);
  expect(await shown()).toEqual(['Nut Allergy']);
});

it('two people on one phone: each sees only their own answer', async () => {
  await finishes('client-1', []);
  await signsIn('client-2', { ...SIGNED_UP, ...ALL_THREE }, true);
  expect(await shown()).toEqual(['None']);
  await finishes('client-3', []);
  expect(await shown()).toEqual([]);
  await signsIn('client-1', { ...SIGNED_UP, dietary_restrictions: ['nuts'] }, false);
  expect(await shown()).toEqual(['Nut Allergy']);
});
