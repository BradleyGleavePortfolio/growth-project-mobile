// Review of growth-project-mobile#1234, round 2, LS lens, points 1 and 2. Page, banner, payment state and purchase are the real ones.
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

jest.mock('../theme/ThemeProvider', () => {
  const realTokens = jest.requireActual('../theme/tokens').default;
  return { useTheme: () => ({ tokens: realTokens, semanticColors: realTokens.lightTokens, colorScheme: 'light' }) };
});
jest.mock('../ui/skeletons/Skeleton', () => ({ SkeletonScreen: () => null }));
let mockBillingV2 = false;
jest.mock('../config/featureFlags', () => {
  const actual = jest.requireActual('../config/featureFlags');
  // Define the accessor after the spread: Babel otherwise snapshots its value.
  return Object.defineProperty({ ...actual }, 'featureFlags', { get: () => ({ ...actual.featureFlags, clientBillingV2: mockBillingV2 }) });
});
jest.mock('../hooks/useCoachlessClient', () => ({ useCoachlessClient: () => false }));
const mockNavigate = jest.fn();
let mockBack: () => void = () => undefined;
jest.mock('@react-navigation/native', () => {
  const ReactLib = jest.requireActual('react');
  return {
    ...jest.requireActual('@react-navigation/native'),
    useNavigation: () => ({ navigate: (...a: unknown[]) => mockNavigate(...a), goBack: jest.fn(), canGoBack: () => true, getParent: () => ({ navigate: jest.fn() }) }),
    useFocusEffect: (cb: () => void | (() => void)) => ReactLib.useEffect(() => {
      let end = cb();
      mockBack = () => { if (typeof end === 'function') end(); end = cb(); };
      return () => { if (typeof end === 'function') end(); };
    }, [cb]),
  };
});
const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock('../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a) },
}));
jest.mock('../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'client-plans', role: 'student', coach_id: 'coach-1' }) }));
jest.mock('../storage/mmkv', () => ({
  ...jest.requireActual('../storage/mmkv'),
  prefsStorage: { getStringAsync: jest.fn(async () => null), set: jest.fn(async () => undefined) },
}));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));
jest.mock('@stripe/stripe-react-native', () => ({
  initStripe: jest.fn(async () => undefined), initPaymentSheet: jest.fn(async () => ({})), presentPaymentSheet: jest.fn(async () => ({})),
}));

import ClientPackagesScreen from '../screens/client/ClientPackagesScreen';
import { PACKAGE_PAYMENT_COPY } from '../lib/packagePayment';
import { DunningLockoutProvider, useDunning } from '../entitlements/dunning/DunningLockoutProvider';

const FREE = { id: 'pkg-free', name: 'Starter week', amount_cents: 0, currency: 'usd', billing_type: 'one_time', interval: null,
  interval_count: 1, trial_days: 0, description: null, features: [] };
const PAUSED = { enabled: true, state: 'past_due', lock_waived: true, purchase_id: 'p-old', amount_cents: null, currency: 'usd',
  failed_at: '2026-12-20T09:00:00.000Z', lockout_at: null, locked_at: '2026-12-20T09:00:00.000Z', day: null, coach_name: 'Coach Lee',
  card_last4: null, card_brand: null, billing_paused: true };
const REFUND = { ...PAUSED, kind: 'refund', reason: 'refund_paused' };
const DISPUTE = { ...PAUSED, kind: 'dispute', reason: 'dispute_paused' };
const FAILED = { ...PAUSED, lock_waived: false, kind: 'payment', reason: 'payment_failed', amount_cents: 4900, day: 2, locked_at: null,
  lockout_at: '2027-01-02T09:00:00.000Z', card_last4: '4242', card_brand: 'visa' };
const PAID = { enabled: true, state: 'none', purchase_id: null };
let state: () => Promise<object>;
let readAgain: () => Promise<void> = async () => undefined;
function Hand() { readAgain = useDunning()!.refresh; return null; }
const WORDS = 'Your last payment did not go through. Update your card to keep access to your plan.';

beforeEach(() => {
  jest.clearAllMocks();
  mockBillingV2 = false;
  mockGet.mockImplementation(async (url: string) => {
    if (url === '/v1/checkout/dunning') return { data: await state() };
    if (url === '/v1/clients/me/coach') return { data: { name: 'Coach Lee' } };
    if (url === '/v1/clients/me/coach/packages') return { data: { packages: [FREE] } };
    if (url === '/v1/checkout/subscriptions') return { data: { plans: [] } };
    if (url === '/v1/checkout/purchases') return { data: { purchases: [] } };
    throw Object.assign(new Error('404'), { response: { status: 404, data: {} } });
  });
  // The answer as the server's filter sends it: a code, a sentence and the purchase held.
  mockPost.mockRejectedValue(Object.assign(new Error('409'), { response: { status: 409, headers: {}, data: {
    statusCode: 409, code: 'PLAN_PAYMENT_OPEN', error: 'Conflict', message: 'Nothing was added. A payment for the plan you hold is still open.',
    purchase_id: '0b0e8d3e-6c1f-4f0e-9d58-0d3f5a1c2b3d' } } }));
});


const OFF = { enabled: false, state: 'none', purchase_id: null };
const NEUTRAL = /^This step did not finish, and its result is not confirmed yet\./;
const noop = jest.fn();
const refusal = () => Object.assign(new Error('409'), { response: { status: 409, headers: {}, data: { code: 'PLAN_PAYMENT_OPEN', message: 'x', purchase_id: 'p-old' } } });
async function page() {
  const ui = await render(
    <DunningLockoutProvider enabled onMessageCoach={noop} onOpenDataExport={noop} onOpenDeleteAccount={noop} onSignOut={noop}
      onOpenUpdateCard={noop} getCurrentRouteName={() => 'ClientPackages'} subscribeToRouteChanges={() => () => undefined}>
      <Hand />
      <ClientPackagesScreen />
    </DunningLockoutProvider>,
  );
  if (mockBillingV2) await fireEvent.press(await ui.findByTestId('plan-offer-pkg-free-open'));
  await waitFor(() => expect(ui.getByTestId('buy-plan-pkg-free').props.accessibilityState).toMatchObject({ disabled: false }));
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  return ui;
}
async function refused() {
  const ui = await page();
  await fireEvent.press(ui.getByTestId('buy-plan-pkg-free'));
  await waitFor(() => expect(ui.getByTestId('payment-error')).toBeTruthy());
  return ui;
}
type Ui = Awaited<ReturnType<typeof page>>;
const reads = async (is: () => Promise<object>) => { state = is; await act(async () => { await readAgain(); }); };
const saysNothingFailed = (ui: Ui) => {
  expect(ui.queryByText(WORDS)).toBeNull();
  expect(ui.queryByText(/did not go through/)).toBeNull();
  expect(ui.queryByTestId('payment-update-card')).toBeNull();
};

describe.each([['the list', false], ['the plan page', true]])('%s', (_where, v2) => {
  beforeEach(() => { mockBillingV2 = v2; });

  it('payments switched off: the neutral line, with the way to the plan', async () => {
    state = async () => OFF;
    const ui = await refused();
    saysNothingFailed(ui);
    expect(ui.getByText(NEUTRAL)).toBeTruthy();
    expect(ui.getByTestId('payment-open-plan')).toBeTruthy();
  });

  it('a failed payment beside a refunded plan: once the payment is made only the refund is left, and nothing says that a payment failed', async () => {
    state = async () => FAILED;
    const ui = await refused();
    expect(ui.getByText(WORDS)).toBeTruthy();
    await reads(async () => REFUND);
    expect(ui.getByText('Your plan is paused after a full refund')).toBeTruthy();
    saysNothingFailed(ui);
    expect(ui.queryByTestId('payment-error')).toBeNull();
  });

  it('the bank opens a dispute while the notice stands: it goes', async () => {
    state = async () => FAILED;
    const ui = await refused();
    await reads(async () => DISPUTE);
    saysNothingFailed(ui);
  });

  it('the state cannot be read again: banner and notice say the same, a payment that failed', async () => {
    state = async () => FAILED;
    const ui = await refused();
    await reads(async () => { throw new Error('Network Error'); });
    expect(ui.getByText('Your payment did not go through')).toBeTruthy();
    expect(ui.getByText(WORDS)).toBeTruthy();
  });

  it('paid while the free plan is on its way: the late refusal does not say that a payment failed', async () => {
    state = async () => FAILED;
    let no!: () => void;
    mockPost.mockImplementationOnce(() => new Promise((_yes, fail) => { no = () => fail(refusal()); }));
    const ui = await page();
    await fireEvent.press(ui.getByTestId('buy-plan-pkg-free'));
    await reads(async () => PAID);
    await act(async () => { no(); await new Promise((r) => setTimeout(r, 20)); });
    expect(ui.getByTestId('payment-error')).toBeTruthy();
    saysNothingFailed(ui);
  });

  it('paid, then the free plan is taken: it is given, and nothing of it is wiped', async () => {
    state = async () => FAILED;
    const ui = await refused();
    await reads(async () => PAID);
    saysNothingFailed(ui);
    mockPost.mockResolvedValue({ data: { active: true } });
    await fireEvent.press(ui.getByTestId('buy-plan-pkg-free'));
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(mockPost).toHaveBeenCalledTimes(2);
    saysNothingFailed(ui);
    expect(ui.queryByTestId('payment-error')).toBeNull();
    expect(ui.getByTestId('payment-success')).toBeTruthy();
    expect(ui.getAllByText(PACKAGE_PAYMENT_COPY.successFreeTitle).length).toBeGreaterThan(0);
  });

  it('another refusal than this one stays when the payment is made', async () => {
    state = async () => FAILED;
    mockPost.mockRejectedValue(Object.assign(new Error('409'), { response: { status: 409, headers: {}, data: { code: 'COACH_NOT_PAYOUT_READY', message: 'x' } } }));
    const ui = await refused();
    const words = ui.getByTestId('payment-error').props.children;
    await reads(async () => PAID);
    expect(ui.getByTestId('payment-error').props.children).toBe(words);
  });
});
