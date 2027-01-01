/**
 * REFUND-WORDS-2-M: on the page after a join code the coach's words about the plan (a refund rule with them) stay for as long
 * as something is to be paid, also while the page asks for a yes to a new price; and words that changed are asked about, as a
 * changed price is. The real purchase hook runs; only the network, Stripe and Sentry are stand-ins.
 */
import React from 'react';
import { ScrollView } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { type JoinOutcome, takePresentedJoin } from '../../../lib/joinPackage';
import { PACKAGE_PAYMENT_COPY } from '../../../lib/packagePayment';
import JoinPackageScreen from '../JoinPackageScreen';

const mockPost = jest.fn();
const mockAttach = jest.fn();
const mockPresent = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(async () => ({ data: null })), post: (...a: unknown[]) => mockPost(...a) },
  authApi: {
    me: jest.fn(async () => ({ data: { id: 'u-1', coach_id: null } })),
    attachInviteCode: (...a: unknown[]) => mockAttach(...a),
    getSignupPolicy: async () => ({ data: { coach_sharing_notice: 'coach_sharing_join_v2' } }),
  },
}));
jest.mock('../../../entitlements/EntitlementProvider', () => ({ useEntitlement: () => ({ refreshEntitlement: jest.fn(async () => true) }) }));
jest.mock('../../../api/coachSharingApi', () => ({ acceptFirstSignInSharing: jest.fn(async () => true) }));
jest.mock('../../../lib/userCache', () => ({ readUserCacheSync: () => null, patchUserCache: jest.fn(async () => {}) }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('@stripe/stripe-react-native', () => ({
  initStripe: jest.fn(async () => undefined),
  initPaymentSheet: jest.fn(async () => ({})),
  presentPaymentSheet: () => mockPresent(),
}));

type Pkg = JoinOutcome['package'];
const WORDS = 'Workouts and meals. A full refund in the first 30 days.';
const plan = (id: string, name: string, cents: number, description: string): Pkg => ({
  id, name, description, amount_cents: cents, currency: 'usd', billing_type: 'recurring', interval: 'month', interval_count: 1,
  recurring_amount_cents: null, recurring_interval: null, recurring_interval_count: null, trial_days: 0, is_free: false,
  quote: { due_today_cents: cents, currency: 'usd', first_charge_at: '2027-02-01T12:00:00.000Z', trial_end: null },
}) as Pkg;
const A = plan('pkg-a', 'Strength coaching', 4900, WORDS);
const B = plan('pkg-b', 'Nutrition coaching', 2900, 'Meals only.');
const joinOf = (one: Pkg, options?: Pkg[]) => ({
  status: 'checkout_required', grant_mode: 'none', package: one, ...(options ? { options } : {}), coach: { id: 'coach-1', first_name: 'Sam' }, code: 'GP-SAM',
}) as JoinOutcome;
const answer = (join: JoinOutcome) => ({ data: { role: 'student', coach_id: null, already_attached: false, join } });
/** POST /v1/checkout/subscription-intent at this price. */
const intent = (cents: number) => ({ data: {
  mode: 'payment', client_secret: 'pi_test', ephemeral_key: 'test-ephemeral', customer_id: 'test-customer', publishable_key: 'test-publishable', purchase_id: 'purchase-1',
  plan: { amount_cents: cents, currency: 'usd', interval: 'month', interval_count: 1, one_time_cents: 0, first_charge_cents: cents, trial_days: 0, trial_ends_at: null },
} });
const intents = () => mockPost.mock.calls.filter(([url]) => url === '/v1/checkout/subscription-intent').length;
const settle = () => act(async () => { for (let i = 0; i < 5; i += 1) await new Promise((r) => setTimeout(r, 0)); });
type UI = Awaited<ReturnType<typeof render>>;
const tap = async (ui: UI, id: string) => { await fireEvent.press(ui.getByTestId(id)); await settle(); };

beforeEach(async () => {
  jest.clearAllMocks();
  takePresentedJoin();
  await AsyncStorage.clear();
  mockPresent.mockResolvedValue({ error: { code: 'Canceled' } });
  mockPost.mockResolvedValue(intent(4900));
});

it.each([['one plan', joinOf(A)], ['several plans', joinOf(A, [A, B])]] as const)(
  'the price moved while the client pays, %s: the coach\'s words stand over the yes, the old terms are gone', async (_name, join) => {
    mockPost.mockResolvedValue(intent(5900));
    mockAttach.mockResolvedValue(answer(join));
    const ui = await render(<JoinPackageScreen join={join} onClose={jest.fn()} />);
    await tap(ui, 'join-package-pay');
    await waitFor(() => expect(ui.getByTestId('price-confirm-btn')).toBeTruthy());
    expect(ui.getByTestId('join-package-words').props.children).toBe(WORDS);
    expect(ui.queryByTestId('plan-terms')).toBeNull();
    expect(mockPresent).not.toHaveBeenCalled();
  });

it('the pay button is pinned and long words push the question down: the page brings the question into sight, and only that', async () => {
  const to = jest.spyOn(ScrollView.prototype, 'scrollTo').mockClear();
  mockPost.mockResolvedValue(intent(5900));
  const ui = await render(<JoinPackageScreen join={joinOf(A)} onClose={jest.fn()} />);
  const stands = (y: number) => fireEvent(ui.getByTestId('join-package-question'), 'layout', { nativeEvent: { layout: { x: 0, y, width: 364, height: 200 } } });
  await stands(1400);
  expect(to).not.toHaveBeenCalled();
  await tap(ui, 'join-package-pay');
  await stands(1380);
  expect(to.mock.calls.map(([place]) => (place as { y: number }).y)).toEqual([1380]);
});

describe('"Finish joining" opened without a signal', () => {
  const open = async () => {
    mockAttach.mockRejectedValueOnce(new Error('offline'));
    const ui = await render(<JoinPackageScreen join={joinOf(A)} resumed onClose={jest.fn()} />);
    await settle();
    expect(ui.getByTestId('join-package-words').props.children).toBe(WORDS); // the saved ones
    return ui;
  };
  const NEW = 'Workouts and meals. A full refund in the first 7 days.';

  it('the tap reads first; the coach changed the words, so the new ones stand there and a yes comes before the payment', async () => {
    const ui = await open();
    mockAttach.mockResolvedValue(answer(joinOf({ ...A, description: NEW })));
    await tap(ui, 'join-package-pay');
    expect(intents()).toBe(0);
    expect(ui.getByTestId('join-package-words').props.children).toBe(NEW);
    expect(ui.getByText(PACKAGE_PAYMENT_COPY.termsReview)).toBeTruthy();
    await tap(ui, 'price-confirm-btn');
    expect(intents()).toBe(1);
    expect(mockPresent).toHaveBeenCalledTimes(1);
  });

  it('the same words: one tap reads and goes on by itself', async () => {
    const ui = await open();
    mockAttach.mockResolvedValue(answer(joinOf(A)));
    await tap(ui, 'join-package-pay');
    expect(mockAttach).toHaveBeenCalledTimes(2);
    expect([intents(), ui.queryByTestId('price-changed')]).toEqual([1, null]);
  });

  it('closed while the tap reads: no payment starts behind it', async () => {
    const ui = await open();
    let land: (v: unknown) => void = () => undefined;
    mockAttach.mockImplementation(() => new Promise((resolve) => { land = resolve; }));
    await tap(ui, 'join-package-pay');
    await ui.unmount();
    await act(async () => land(answer(joinOf(A))));
    await settle();
    expect(intents()).toBe(0);
  });
});
