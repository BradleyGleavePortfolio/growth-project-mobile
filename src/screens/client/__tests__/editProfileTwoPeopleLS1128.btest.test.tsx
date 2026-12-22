/**
 * LS lens, round 1 on growth-project-mobile#1128, a follow-up and not a finding against it: Edit profile has the same
 * gap. The first person saves on a slow line, leaves the page and signs out; the next one signs in; then the answer
 * comes. Both cases fail at 0bed0377 and on main.
 */
import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { clientAgeConfirmed } from '../../../lib/ageGate';
import { clearUserCache, readUserCacheSync, setUserCache } from '../../../lib/userCache';

const mockUpdate = jest.fn();
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ goBack: jest.fn() }) }));
jest.mock('../../../services/api', () => ({ profileApi: { update: (...a: unknown[]) => mockUpdate(...a) } }));
jest.mock('../../../services/queryClient', () => ({ queryClient: { invalidateQueries: jest.fn() } }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../services/sentry', () => ({ setSentryUser: jest.fn(), captureError: jest.fn() }));
import EditProfileScreen from '../EditProfileScreen';

const wait = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const UNDER_16 = `${new Date().getFullYear() - 12}-01-01`;
const NEXT = { id: 'client-B', email: 'b@example.com', role: 'student', profile: { onboardingCompleted: true, date_of_birth: UNDER_16, dob: UNDER_16 } };

async function lateFor(how: 'saved' | 'failed') {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  let saved: () => void = () => undefined; let failed: (e: Error) => void = () => undefined;
  mockUpdate.mockReturnValue(new Promise<void>((resolve, reject) => { saved = resolve; failed = reject; }));
  await setUserCache({ id: 'client-A', email: 'a@example.com', role: 'student', profile: { sex: 'female', date_of_birth: '1990-01-01', dob: '1990-01-01', height_cm: 178, current_weight: 180, target_weight: 165 } });
  const view = await render(<EditProfileScreen />);
  await wait(30);
  await fireEvent.changeText(screen.getByLabelText('Date of birth'), '1990-01-02');
  await fireEvent.press(screen.getByLabelText('Save profile'));
  expect(mockUpdate).toHaveBeenCalledTimes(1);
  await view.unmount();
  await clearUserCache();
  await setUserCache(NEXT);
  if (how === 'saved') saved(); else failed(new Error('Network Error'));
  await wait(50);
  return alert;
}
beforeEach(() => { mockUpdate.mockReset(); });
afterEach(() => { jest.restoreAllMocks(); });

it('a late save of the first person is not written into the record of the next one, who is under 16', async () => {
  await lateFor('saved');
  const now = readUserCacheSync();
  expect(await clientAgeConfirmed(now?.profile, async () => ({ data: NEXT }), async () => undefined)).toBe(false);
  expect(now).toEqual(NEXT);
});
it('a late failure of the first person is not said over the page of the next one', async () => {
  expect(await lateFor('failed')).not.toHaveBeenCalled();
});
