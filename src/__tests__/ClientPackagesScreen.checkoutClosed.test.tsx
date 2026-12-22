/**
 * COACH-NET-M (both reviews of growth-project-backend#1333): a one-time payment
 * tapped again after it closed answers 409 PAYMENT_CHECKOUT_CLOSED. It closes
 * when the same package was just paid on another device, so Plans has to read
 * again: the package then shows "Current plan" with Buy off, in place of a Buy
 * button that would sell it a second time.
 *
 * The real purchase hook and the real client payments API run; only the
 * network, Stripe and Sentry are stand-ins.
 */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

jest.mock('../theme/ThemeProvider', () => {
  const realTokens = jest.requireActual('../theme/tokens').default;
  return {
    useTheme: () => ({ tokens: realTokens, semanticColors: realTokens.lightTokens, colorScheme: 'light' }),
  };
});
jest.mock('../ui/skeletons/Skeleton', () => ({ SkeletonScreen: () => null }));
let mockBillingV2 = false;
jest.mock('../config/featureFlags', () => {
  const actual = jest.requireActual('../config/featureFlags');
  // Define the accessor after the spread: Babel otherwise snapshots its value.
  return Object.defineProperty({ ...actual }, 'featureFlags', {
    get: () => ({ ...actual.featureFlags, clientBillingV2: mockBillingV2 }),
  });
});
jest.mock('../hooks/useCoachlessClient', () => ({ useCoachlessClient: () => false }));
jest.mock('@react-navigation/native', () => {
  const ReactLib = jest.requireActual('react');
  return {
    useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true,
      getParent: () => ({ navigate: jest.fn() }) }),
    useFocusEffect: (cb: () => void) => ReactLib.useEffect(cb, []),
  };
});
const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock('../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a) },
}));
jest.mock('../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ id: 'client-plans', role: 'student', coach_id: 'coach-1' }),
}));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));
const mockPresent = jest.fn(async () => ({}));
jest.mock('@stripe/stripe-react-native', () => ({
  initStripe: jest.fn(async () => undefined),
  initPaymentSheet: jest.fn(async () => ({})),
  presentPaymentSheet: () => mockPresent(),
}));

import ClientPackagesScreen from '../screens/client/ClientPackagesScreen';
import { PACKAGE_PAYMENT_COPY } from '../lib/packagePayment';

const RAW_PACKAGE = {
  id: 'pkg-once', name: 'Twelve-week program', amount_cents: 29900, currency: 'usd',
  billing_type: 'one_time', interval: null, interval_count: 1, trial_days: 0, description: null, features: [],
};
/** The purchase the client made on the other device, as GET /v1/checkout/purchases lists it. */
const BOUGHT = {
  id: 'purchase-other-device', package_id: 'pkg-once', amount_cents: 29900, currency: 'usd', status: 'paid',
  entitlement_active: true, access_expires_at: null, current_period_end: null, cancel_at_period_end: false,
  canceled_at: null, created_at: '2026-12-22T08:00:00.000Z', billing_type: 'one_time', first_charge_cents: 29900,
};
let purchases: unknown[] = [];
const refuse = (code: string) => {
  throw Object.assign(new Error('Request failed with status code 409'), {
    response: { status: 409, data: { error: code, message: 'x' }, headers: {} },
  });
};

beforeEach(() => {
  jest.clearAllMocks();
  mockBillingV2 = false;
  purchases = [];
  mockGet.mockImplementation(async (url: string) => {
    if (url === '/v1/clients/me/coach') return { data: { name: 'Coach Lee' } };
    if (url === '/v1/clients/me/coach/packages') return { data: { packages: [RAW_PACKAGE] } };
    if (url === '/v1/checkout/purchases') return { data: { purchases } };
    if (url === '/v1/checkout/subscriptions') return { data: { plans: [] } };
    throw Object.assign(new Error('404'), { response: { status: 404, data: {} } });
  });
});

type UI = Awaited<ReturnType<typeof render>>;
const buy = (ui: UI) => ui.getByTestId('buy-plan-pkg-once');
const statusReads = () => mockGet.mock.calls.filter(([url]) => url === '/v1/checkout/purchases').length;
const intents = () =>
  mockPost.mock.calls.filter(([url]) => url === '/v1/checkout/payment-intent')
    .map(([, body]) => (body as { idempotency_key: string }).idempotency_key);

async function openPlan(v2: boolean): Promise<UI> {
  mockBillingV2 = v2;
  const ui = await render(<ClientPackagesScreen />);
  if (v2) await fireEvent.press(await ui.findByTestId('plan-offer-pkg-once-open'));
  await waitFor(() => expect(buy(ui).props.accessibilityState).toMatchObject({ disabled: false }));
  return ui;
}

describe.each([['the plan page', true], ['the list with buy buttons', false]])('on %s', (_name, v2) => {
  it('bought on another device, then Buy here: Plans reads again and the package is the Current plan, Buy off', async () => {
    const ui = await openPlan(v2);
    const before = statusReads();
    mockPost.mockImplementation(async () => {
      // Paid on the other device meanwhile: this checkout has closed.
      purchases = [BOUGHT];
      return refuse('PAYMENT_CHECKOUT_CLOSED');
    });
    await fireEvent.press(buy(ui));
    await waitFor(() => expect(buy(ui).props.accessibilityLabel).toBe('Current plan'));
    // PLANS-REREAD-M: "Choose the plan again" is not said about a plan that is bought.
    await waitFor(() => expect(ui.queryByText(PACKAGE_PAYMENT_COPY.checkoutClosed)).toBeNull());
    expect(buy(ui).props.accessibilityState).toMatchObject({ disabled: true });
    expect(statusReads()).toBeGreaterThan(before);
    // A second tap sells nothing.
    await fireEvent.press(buy(ui));
    expect(intents()).toHaveLength(1);
    expect(mockPresent).not.toHaveBeenCalled();
  });

  it('closed with nothing bought: the fresh read keeps Buy on, and the next tap starts a new checkout', async () => {
    const ui = await openPlan(v2);
    const before = statusReads();
    mockPost.mockImplementation(async () => refuse('PAYMENT_CHECKOUT_CLOSED'));
    await fireEvent.press(buy(ui));
    await waitFor(() => expect(ui.getByText(PACKAGE_PAYMENT_COPY.checkoutClosed)).toBeTruthy());
    await waitFor(() => expect(statusReads()).toBeGreaterThan(before));
    await waitFor(() => expect(buy(ui).props.accessibilityState).toMatchObject({ disabled: false }));
    await fireEvent.press(buy(ui));
    await waitFor(() => expect(intents()).toHaveLength(2));
    expect(intents()[1]).not.toBe(intents()[0]);
  });
});
