/**
 * PROFILE-NOTICE-M: Home never says "Finish your profile" to a client who answered every question at sign-up.
 * The real chain: the finish of sign-up (lib/profileOnboarding), the saved copy of the user on the phone
 * (lib/userCache), the hook Home reads it with, and the notice in Home's slot. Only the network is a stand-in.
 */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

jest.mock('@react-navigation/native', () => ({ NavigationContext: require('react').createContext(undefined), useNavigation: () => ({ navigate: jest.fn() }) }));
const mockMe = jest.fn();
jest.mock('../../../services/api', () => ({ authApi: { me: () => mockMe() } }));
jest.mock('../../../services/sentry', () => ({ setSentryUser: jest.fn() }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));

import AsyncStorage from '@react-native-async-storage/async-storage';
import { HomeNoticeSlot } from '../HomeNoticeSlot';
import ProfileNudge from '../ProfileNudge';
import { clearUserCache, patchUserCache, readUserCache, setUserCache } from '../../../lib/userCache';
import { keepOnboardingDone, noteOnboardingShown, restoreOnboardingDoneAtSignIn } from '../../../lib/profileOnboarding';
import type { CurrentUser } from '../../../hooks/useCurrentUser';
import { ALL_THREE, NEVER_ASKED, SIGNED_UP } from '../../../lib/__fixtures__/savedProfileRows';

const ALLERGY_LINE = 'Add allergies and restrictions so food suggestions take them into account.';
const client = { id: 'client-1', email: 'client@example.test', role: 'student' };
/** The sign-in answer carries the saved row (SIGNIN-PROFILE-BE). */
const signedInWith = (row: object): CurrentUser => ({ ...client, profile: row as CurrentUser['profile'] });

const home = async (hasCoachPlan = true) => {
  await render(<HomeNoticeSlot><ProfileNudge hasCoachPlan={hasCoachPlan} hasTargets /></HomeNoticeSlot>);
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
};
const notice = () => screen.queryByTestId('profile-nudge');

/** The end of sign-up on this phone: the cached profile's flag, then the one read RootNavigator's setup check does. */
async function finishSignUp(row: object) {
  mockMe.mockResolvedValue({ data: { ...client, profile: row } });
  await setUserCache(client);
  noteOnboardingShown(client.id);
  await patchUserCache({ profile: { onboardingCompleted: true } });
  await keepOnboardingDone(client.id);
}
async function signIn(row: object) {
  mockMe.mockResolvedValue({ data: { ...client, profile: row } });
  await setUserCache(signedInWith(row));
  await restoreOnboardingDoneAtSignIn(signedInWith(row));
}

beforeEach(async () => {
  await clearUserCache();
  await AsyncStorage.clear();
  mockMe.mockReset();
});

it('right after sign-up: eats everything, trains at home, trains for an event: no notice', async () => {
  await finishSignUp({ ...SIGNED_UP, ...ALL_THREE });
  // The three columns the count goes by are on the phone at once, not only after the next sign-in.
  expect((await readUserCache())?.profile).toMatchObject({
    onboardingCompleted: true, dietary_pattern: 'none', equipment_access: ['home_gym', 'dumbbells'],
  });
  await home();
  expect(notice()).toBeNull();
});

it('the same client signs out and in again: still no notice', async () => {
  await finishSignUp({ ...SIGNED_UP, ...ALL_THREE });
  await clearUserCache();
  await signIn({ ...SIGNED_UP, ...ALL_THREE });
  await home();
  expect(notice()).toBeNull();
});

it('an old account nobody asked about allergies: the notice is there and names them', async () => {
  await signIn(NEVER_ASKED);
  await home();
  expect(notice()).toBeTruthy();
  expect(screen.getByText(ALLERGY_LINE)).toBeTruthy();
  expect(screen.getByText('91% complete')).toBeTruthy();
});

it('a goal weight left out at sign-up: the notice names only that, and Not now puts it away', async () => {
  await finishSignUp({ ...SIGNED_UP, ...ALL_THREE, target_weight_lbs: null });
  await home();
  expect(screen.getByText('Add target weight so your plan reflects you.')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Not now'));
  expect(notice()).toBeNull();
});
