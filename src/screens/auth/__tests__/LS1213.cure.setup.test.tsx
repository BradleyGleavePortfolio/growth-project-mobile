jest.mock('../RoleSelectionScreen', () => jest.requireActual('../RoleSelectionScreenLScure'));
/**
 * SIGNIN-MARK-FOLLOWUP-M (LS-1093 C1, LO-1093 N1 and F4): every way out of the role step settles this account's own
 * "setup done" before the app opens. The real screen, user cache and lib/profileOnboarding; the network is mocked.
 */
import React from 'react';
import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

const mockMe = jest.fn();
const mockAnswer = { data: { role: 'student', coach_id: 'coach-1' } };
jest.mock('../../../services/api', () => ({
  authApi: {
    me: () => mockMe(),
    getSignupPolicy: jest.fn(async () => ({ data: { invite_code_required: false, providers: ['email'] } })),
    attachInviteCode: jest.fn(async () => mockAnswer),
    selectRole: jest.fn(async () => mockAnswer),
    getInvitePreview: jest.fn(async () => ({ data: { valid: true } })),
  },
}));
const mockEmit = jest.fn();
jest.mock('../../../utils/authEvents', () => ({ authEvents: { emit: () => mockEmit() } }));
jest.mock('../../../services/queryClient', () => ({ purgePersistedQueryCacheForAllUsers: jest.fn(async () => undefined) }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn() }));

import { clearUserCache, setUserCache } from '../../../lib/userCache';
import { __resetSignupPolicyCacheForTests } from '../../../lib/signupPolicy';
import RoleSelectionScreen from '../RoleSelectionScreen';

const B = { id: 'client-B', email: 'ben.mail.test', role: 'student' as const, name: 'Ben' };

beforeEach(async () => {
  mockEmit.mockReset();
  __resetSignupPolicyCacheForTests();
  await clearUserCache();
  await AsyncStorage.clear();
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});

type View = Awaited<ReturnType<typeof render>>;
const press = (id: string) => async (view: View) => {
  await fireEvent.press(await view.findByTestId(id));
};
const EXITS = [
  ['Continue with no code', {}, {}, press('role-continue')],
  ['Continue with a code', { inviteCode: 'GP-TEST1' }, {}, press('role-continue')],
  ['Keep my current coach', { inviteAttachError: 'invalid' }, { coach_id: 'coach-1' }, press('role-keep-current-coach')],
  ['already has a coach', {}, { coach_id: 'coach-1' }, async () => undefined],
] as const;

describe.each(EXITS)('role step, %s', (_exit, params, extra, leave) => {
  async function leaveStep(done: boolean | 'no answer') {
    mockMe.mockReset();
    if (done === 'no answer') mockMe.mockRejectedValue(new Error('Network Error'));
    else mockMe.mockResolvedValue({ data: { ...B, profile: { onboardingCompleted: done } } });
    // What another account left on this phone, and B held at the role step.
    await AsyncStorage.setItem('onboarding_complete', 'true');
    await AsyncStorage.setItem('needs_role_selection', 'true');
    await setUserCache({ ...B, ...extra });
    const view = await render(
      <RoleSelectionScreen navigation={{} as never} route={{ key: 'k', name: 'RoleSelection', params }} />,
    );
    await leave(view);
    await waitFor(() => expect(mockEmit).toHaveBeenCalledTimes(1));
    expect(await AsyncStorage.getItem('needs_role_selection')).toBeNull();
    return [await AsyncStorage.getItem('onboarding_complete'), await AsyncStorage.getItem('onboarding_done:client-B')];
  }

  it('an account that never finished setup leaves with no done flag and no mark', async () => {
    expect(await leaveStep(false)).toEqual([null, null]);
  });

  it('an account that finished setup elsewhere leaves with its flag and its mark', async () => {
    expect(await leaveStep(true)).toEqual(['true', 'true']);
  });

  it('an account that finished setup on this phone keeps both when its account read fails', async () => {
    await AsyncStorage.setItem('onboarding_done:client-B', 'true');
    expect(await leaveStep('no answer')).toEqual(['true', 'true']);
  });
});
