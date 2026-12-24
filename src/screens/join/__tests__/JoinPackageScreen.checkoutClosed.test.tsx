/**
 * COACH-NET-M: Plans and the other pay pages read again after 409
 * PAYMENT_CHECKOUT_CLOSED; the join page must not. Its read sends the coach's
 * code again, and for a client who has just paid on another device the server
 * answers that code "granted", which this page draws as "This package is free"
 * and "There is nothing to pay.". So the closed-checkout notice stays, and the
 * page is left as it is. Every other reason to read again still does.
 *
 * The real purchase hook runs; only the network, Stripe and Sentry are stand-ins.
 */
import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import type { JoinOutcome } from '../../../lib/joinPackage';
import { takePresentedJoin } from '../../../lib/joinPackage';
import { PACKAGE_PAYMENT_COPY } from '../../../lib/packagePayment';
import JoinPackageScreen from '../JoinPackageScreen';

const mockPost = jest.fn();
const mockAttach = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(async () => ({ data: null })), post: (...a: unknown[]) => mockPost(...a) },
  authApi: {
    me: jest.fn(async () => ({ data: { id: 'u-1', coach_id: null } })),
    attachInviteCode: (...a: unknown[]) => mockAttach(...a),
    getSignupPolicy: async () => ({ data: { coach_sharing_notice: 'coach_sharing_join_v2' } }),
  },
}));
jest.mock('../../../entitlements/EntitlementProvider', () => ({
  useEntitlement: () => ({ refreshEntitlement: jest.fn(async () => true) }),
}));
jest.mock('../../../api/coachSharingApi', () => ({ acceptFirstSignInSharing: jest.fn(async () => true) }));
jest.mock('../../../lib/userCache', () => ({ readUserCacheSync: () => null, patchUserCache: jest.fn(async () => {}) }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));
jest.mock('@stripe/stripe-react-native', () => ({
  initStripe: jest.fn(async () => undefined),
  initPaymentSheet: jest.fn(async () => ({})),
  presentPaymentSheet: jest.fn(async () => ({})),
}));

type Pkg = JoinOutcome['package'];
const once = (id: string, name: string, cents: number): Pkg =>
  ({
    id, name, amount_cents: cents, currency: 'usd', billing_type: 'one_time', interval: null, interval_count: 1,
    recurring_amount_cents: null, recurring_interval: null, recurring_interval_count: null, trial_days: 0, is_free: false,
    quote: { due_today_cents: cents, currency: 'usd', first_charge_at: null, trial_end: null },
  }) as Pkg;
const A = once('pkg-a', 'Twelve-week program', 29900);
const B = once('pkg-b', 'Eight-week program', 19900);
const JOIN = {
  status: 'checkout_required', grant_mode: 'none', package: A, options: [A, B],
  coach: { id: 'coach-1', first_name: 'Sam' }, code: 'GP-SAM',
} as JoinOutcome;
/** The server's answer to the code once package A is held (invite-codes.service.ts, joinAfterReplay). */
const HELD = {
  data: { role: 'student', coach_id: 'coach-1', already_attached: true, join: { ...JOIN, status: 'granted', package: A } },
};
const refuse = (status: number, code: string) =>
  Object.assign(new Error(`Request failed with status code ${status}`), {
    response: { status, data: { error: code, message: 'x' }, headers: {} },
  });
const settle = () =>
  act(async () => {
    for (let i = 0; i < 5; i += 1) await new Promise((r) => setTimeout(r, 0));
  });

beforeEach(async () => {
  jest.clearAllMocks();
  takePresentedJoin();
  await AsyncStorage.clear();
  mockAttach.mockResolvedValue(HELD);
});

describe('a code with two packages', () => {
  it('a closed checkout: the notice stays, the code is not sent again, and nothing says the paid package is free', async () => {
    mockPost.mockRejectedValue(refuse(409, 'PAYMENT_CHECKOUT_CLOSED'));
    const ui = await render(<JoinPackageScreen join={JOIN} onClose={jest.fn()} />);
    await fireEvent.press(ui.getByTestId('join-package-pay'));
    await waitFor(() => expect(ui.getByTestId('payment-error')).toBeTruthy());
    await settle();
    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(mockAttach).not.toHaveBeenCalled();
    expect(ui.getByTestId('payment-error').props.children).toBe(PACKAGE_PAYMENT_COPY.checkoutClosed);
    expect(ui.getByTestId('join-package-title').props.children).toBe('Twelve-week program');
    expect(ui.queryByText('This package is free')).toBeNull();
    expect(ui.queryByText(/nothing to pay/)).toBeNull();
    expect(ui.getByTestId('join-package-pay').props.accessibilityState).not.toMatchObject({ busy: true });
  });

  // PLANS-REREAD-3-M: the same for the two other answers that come around a payment that went through.
  it.each([[503, 'PAYMENT_IN_PROGRESS', PACKAGE_PAYMENT_COPY.inProgress], [409, 'PAYMENT_ALREADY_COMPLETE', PACKAGE_PAYMENT_COPY.alreadyComplete]] as const)(
    '%s %s: the words stay, the code is not sent again, and nothing says the paid package is free', async (status, code, words) => {
      mockPost.mockRejectedValue(refuse(status, code));
      const ui = await render(<JoinPackageScreen join={JOIN} onClose={jest.fn()} />);
      await fireEvent.press(ui.getByTestId('join-package-pay'));
      await waitFor(() => expect(ui.getByTestId('payment-error')).toBeTruthy());
      await settle();
      expect(mockAttach).not.toHaveBeenCalled();
      expect(ui.getByTestId('payment-error').props.children).toBe(words);
      expect(ui.queryByText('This package is free')).toBeNull();
    });

  it('a package the coach removed still reads the code again, through the real hook', async () => {
    mockPost.mockRejectedValue(refuse(404, 'PACKAGE_NOT_FOUND'));
    mockAttach.mockResolvedValue({ data: { role: 'student', coach_id: null, already_attached: false, join: JOIN } });
    const ui = await render(<JoinPackageScreen join={JOIN} onClose={jest.fn()} />);
    await fireEvent.press(ui.getByTestId('join-package-pay'));
    await settle();
    expect(mockAttach).toHaveBeenCalledTimes(1);
    expect(mockAttach).toHaveBeenCalledWith('GP-SAM');
  });
});
