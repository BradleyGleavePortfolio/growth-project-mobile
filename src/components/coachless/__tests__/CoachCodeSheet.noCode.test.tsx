/** FIRST-WEEK-M (#CABO-E27, drawing 6): a person with no code at hand has a way on under Join and Cancel. */
import React from 'react';
import { Linking } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

const mockPost = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: (...a: unknown[]) => mockPost(...a) },
  authApi: { getSignupPolicy: async () => ({ data: { invite_code_required: true, providers: ['email'] } }) },
}));
jest.mock('../../../entitlements/EntitlementProvider', () => ({ useEntitlement: () => ({ refreshEntitlement: async () => undefined }) }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../lib/userCache', () => ({ readUserCacheSync: () => null, patchUserCache: async () => undefined }));

import CoachCodeSheet from '../CoachCodeSheet';
import { SUPPORT_EMAIL } from '../../../constants/support';

const sheet = (initialCode?: string) => render(
  <CoachCodeSheet visible initialCode={initialCode} onClose={jest.fn()} onAttached={jest.fn()} onChoosePlan={jest.fn()} onMessageCoach={jest.fn()} debounceMs={0} />,
);
const NAME = 'No code yet? Contact support';
let open: jest.SpyInstance;
beforeEach(() => { mockPost.mockReset(); open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true); });
afterEach(() => open.mockRestore());

it('stands under Cancel and opens an email to support', async () => {
  const view = await sheet();
  const all = JSON.stringify(view.toJSON());
  expect(all.indexOf('coach-code-no-code')).toBeGreaterThan(all.indexOf('coach-code-cancel'));
  await fireEvent.press(screen.getByRole('button', { name: NAME }));
  expect(open).toHaveBeenCalledTimes(1);
  expect(String(open.mock.calls[0][0]).startsWith(`mailto:${SUPPORT_EMAIL}`)).toBe(true);
});

it('on a phone with no email app the address is there to copy', async () => {
  open.mockRejectedValue(new Error('no email app'));
  await sheet();
  await fireEvent.press(screen.getByRole('button', { name: NAME }));
  expect(await screen.findByText(SUPPORT_EMAIL)).toBeTruthy();
});

it('is not there when the code came with the offer, nor on the welcome', async () => {
  mockPost.mockImplementation(async (url: string) => ({ data: url === '/coachless/coach-code/redeem'
    ? { status: 'attached', already_attached: false, coach: { id: 'coach-1', name: 'Alex Rivera', photo_url: null, business_name: null, bio: null },
        next: { featured_package: null, packages_available: 0 }, grant: null, replayed: false }
    : { valid: true, coach: { id: 'coach-1', name: 'Alex Rivera', photo_url: null, business_name: null, bio: null } } }));
  await sheet('GP-A1B2C3');
  expect(screen.queryByRole('button', { name: NAME })).toBeNull();
  await act(async () => { fireEvent.press(screen.getByTestId('coach-code-join')); });
  expect(await screen.findByTestId('coach-code-welcome')).toBeTruthy();
  expect(screen.queryByRole('button', { name: NAME })).toBeNull();
});
