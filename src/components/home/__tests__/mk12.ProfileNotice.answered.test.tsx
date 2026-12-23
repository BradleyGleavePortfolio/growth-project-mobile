jest.mock('../../../screens/client/EditProfileScreen', () => jest.requireActual('../../../screens/client/EditProfileScreen.mk12'));
/**
 * PROFILE-TRUE-M: Home stops asking once the client has answered. Home stays mounted under its tab while Edit profile
 * saves, so both are drawn here at once; the hook and the copy of the user on the phone are the real ones.
 */
import React from 'react';
import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

jest.mock('@react-navigation/native', () => ({ NavigationContext: require('react').createContext(undefined), useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }) }));
const mockMe = jest.fn(), mockUpdate = jest.fn();
jest.mock('../../../services/api', () => ({ authApi: { me: () => mockMe() }, profileApi: { update: () => mockUpdate() } }));
jest.mock('../../../services/queryClient', () => ({ queryClient: { invalidateQueries: jest.fn() } }));
jest.mock('../../../services/sentry', () => ({ setSentryUser: jest.fn() }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));

import { HomeNoticeSlot } from '../HomeNoticeSlot';
import ProfileNudge from '../ProfileNudge';
import EditProfileScreen from '../../../screens/client/EditProfileScreen';
import { clearUserCache, setUserCache } from '../../../lib/userCache';
import { authEvents } from '../../../utils/authEvents';
import { ALL_THREE, NEVER_ASKED, SIGNED_UP } from '../../../lib/__fixtures__/savedProfileRows';
import type { CurrentUser } from '../../../hooks/useCurrentUser';

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const person = (id: string, row: object) => ({ id, email: `${id}@example.test`, role: 'student', profile: row }) as unknown as CurrentUser;
const homeAndPage = async (row: object) => {
  await setUserCache(person('client-1', row));
  await render(<>
    <HomeNoticeSlot><ProfileNudge hasCoachPlan={false} hasTargets /></HomeNoticeSlot>
    <EditProfileScreen />
  </>);
  await settle();
};
const save = async () => { await fireEvent.press(screen.getByLabelText('Save profile')); await settle(); };
const notice = () => screen.queryByTestId('profile-nudge');

beforeEach(async () => {
  jest.clearAllMocks();
  await clearUserCache();
  await AsyncStorage.clear();
  mockUpdate.mockResolvedValue({});
});

it('the goal weight answered on Edit profile: the notice is gone without a restart, with no read from the server', async () => {
  await homeAndPage({ ...SIGNED_UP, ...ALL_THREE, target_weight_lbs: null });
  expect(screen.getByText('Add target weight to your profile.')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('Target weight in pounds'), '165');
  expect(notice()).toBeTruthy(); // typed, not saved
  await save();
  expect(notice()).toBeNull();
  expect(mockMe).not.toHaveBeenCalled();
});

it('one of two answered: the next open question stands there', async () => {
  await homeAndPage({ ...NEVER_ASKED, target_weight_lbs: null });
  expect(screen.getByText('Add allergies and restrictions so food suggestions take them into account.')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('None'));
  await save();
  expect(screen.getByText('Add target weight to your profile.')).toBeTruthy();
});

it('a save that failed: the notice stays as it was', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  mockUpdate.mockRejectedValue(new Error('no connection'));
  await homeAndPage({ ...SIGNED_UP, ...ALL_THREE, target_weight_lbs: null });
  await fireEvent.changeText(screen.getByLabelText('Target weight in pounds'), '165');
  await save();
  expect(screen.getByText('Add target weight to your profile.')).toBeTruthy();
  alert.mockRestore();
});

it('"Not now" keeps its three days, also after another answer is saved', async () => {
  await homeAndPage({ ...SIGNED_UP, ...ALL_THREE, target_weight_lbs: null });
  await fireEvent.press(screen.getByLabelText('Not now'));
  await fireEvent.press(screen.getByLabelText('Male'));
  await save();
  expect(notice()).toBeNull();
  const now = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 3 * 24 * 60 * 60 * 1000 + 1000);
  await fireEvent.press(screen.getByLabelText('Female'));
  await save();
  expect(notice()).toBeTruthy();
  now.mockRestore();
});

it('while the copy on the phone is still being read, the notice is not said, in the slot or on today\'s Home', async () => {
  await setUserCache(person('client-1', { ...SIGNED_UP, ...ALL_THREE }));
  const read = AsyncStorage.getItem;
  let go: () => void = () => undefined;
  const slow = jest.spyOn(AsyncStorage, 'getItem').mockImplementation(async (key: string) => { await new Promise<void>((r) => { go = r; }); return read(key); });
  await render(<><HomeNoticeSlot><ProfileNudge hasCoachPlan={false} hasTargets /></HomeNoticeSlot><ProfileNudge hasCoachPlan={false} hasTargets /></>);
  expect(screen.queryByText('FINISH YOUR PROFILE')).toBeNull();
  slow.mockRestore();
  await act(async () => go());
  await settle();
  expect(screen.queryByText('FINISH YOUR PROFILE')).toBeNull();
});

it('another person signs in on this phone: the notice goes by that person\'s own answers', async () => {
  await homeAndPage({ ...SIGNED_UP, ...ALL_THREE, target_weight_lbs: null });
  await fireEvent.press(screen.getByLabelText('Male'));
  await save();
  expect(notice()).toBeTruthy();
  await act(async () => authEvents.emit('logout'));
  expect(notice()).toBeNull(); // gone with the sign-out itself, before the copy is removed
  await act(async () => { await clearUserCache(); await setUserCache(person('client-2', NEVER_ASKED)); });
  expect(notice()).toBeNull(); // not before that sign-in is done
  await act(async () => authEvents.emit('login'));
  await settle();
  expect(screen.getByText('Add allergies and restrictions so food suggestions take them into account.')).toBeTruthy();
});
