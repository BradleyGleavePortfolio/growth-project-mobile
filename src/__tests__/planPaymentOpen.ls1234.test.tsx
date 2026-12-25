/**
 * Review of growth-project-mobile#1234, LS lens, point 11. The server answers PLAN_PAYMENT_OPEN for every plan that is held
 * open, so also for one that is paused after a full refund or a bank dispute (growth-project-backend invite-grant.service.ts,
 * unpaidPlanBeside; dunning-v2.service.ts, pauseAfterFullRefund). There no payment failed and no card helps: the banner over
 * the same page says so. The condition of the OPERATOR NOTE of 02:40Z: the banner's words and "Update card" only when the
 * phone's own payment state says that a payment failed, else the neutral line. The page, the banner, the state behind it and
 * the purchase are the real ones; the server is the stand-in.
 */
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

async function takeTheFreePlan() {
  const noop = jest.fn();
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
  await fireEvent.press(ui.getByTestId('buy-plan-pkg-free'));
  await waitFor(() => expect(ui.getByTestId('payment-error')).toBeTruthy());
  expect(mockPost).toHaveBeenCalledWith('/v1/packages/pkg-free/claim-free');
  return ui;
}

it('a payment failed: the words of the banner, and Update card', async () => {
  state = async () => FAILED;
  const ui = await takeTheFreePlan();
  expect(ui.getByText('Your payment did not go through')).toBeTruthy(); // the banner itself
  expect(ui.getByText(WORDS)).toBeTruthy();
  expect(ui.getByTestId('payment-update-card')).toBeTruthy();
});

it.each<[string, () => Promise<object>, string | null]>([
  ['the plan held is paused after a full refund', async () => REFUND, 'Your plan is paused after a full refund'],
  ['the plan held is paused after a bank dispute', async () => DISPUTE, 'Your plan is paused after a payment dispute or inquiry'],
  ['the payment state could not be read', async () => { throw new Error('Network Error'); }, null],
])('%s: nobody is told that a payment failed or that a card helps', async (_name, is, banner) => {
  state = is;
  const ui = await takeTheFreePlan();
  if (banner) expect(ui.getByText(banner)).toBeTruthy(); // what the same page says over it
  expect(ui.queryByText(WORDS)).toBeNull();
  expect(ui.queryByTestId('payment-update-card')).toBeNull();
});

it.each([['the list with buttons', false], ['the plan page', true]])('%s: the card is updated and the payment has gone through: back on Plans nothing says that it did not', async (_name, v2) => {
  mockBillingV2 = v2;
  state = async () => FAILED;
  const ui = await takeTheFreePlan();
  await fireEvent.press(ui.getByTestId('payment-update-card'));
  expect(mockNavigate).toHaveBeenCalledWith('UpdateCard', { autostart: true });
  state = async () => PAID;
  await act(async () => { await readAgain(); }); // UpdateCardScreen does this after a payment (settle), and Done goes back
  await act(async () => { mockBack(); await new Promise((r) => setTimeout(r, 20)); });
  expect(ui.queryByText('Your payment did not go through')).toBeNull(); // the banner knows it
  expect(ui.queryByText(WORDS)).toBeNull();
  expect(ui.queryByTestId('payment-update-card')).toBeNull();
});
