/**
 * PLANS-CHECKAGAIN-M (LO-1310-1 C1, operator ruling OR-1221-C1): while a payment's result is unclear (its notice
 * offers Check again), the Plans screen sells no plan. Before, its buy buttons were held only by
 * `current || anyBusy || !sellable || !coachName`, so a key from earlier in the same screen session could pay a
 * second plan while the first plan's result was unclear: tap plan A, close the card sheet (A keeps its key), pay
 * plan B and get an unclear result, tap A again (`start` drops B's unknown outcome and sends A's first key, which
 * the server resumes). The client pays A, and B also went through: a double charge.
 *
 * House pattern (ClientPackagesScreen.purchase.test.tsx): the network and Stripe's native module are mocked; the
 * real screen, purchase hook and feedback run. The hook only gets zero waits between its reads, as the sheet
 * tests pass them (PackageSelectionSheet.recur3.test.tsx), since the screen passes none.
 *
 * t1 to t3 fail at phone main 52c724ed; t4 to t6 pass there and after the fix.
 */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { purchasableFromCoachPackage } from '../lib/planTerms';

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
let mockPackages: unknown[] = [];
const mockGetPurchases = jest.fn();
jest.mock('../api/clientPaymentsApi', () => ({
  clientPaymentsApi: {
    getPackages: jest.fn(async () => ({ ok: true, data: mockPackages })),
    getPaymentStatus: jest.fn(async () => ({
      ok: true,
      data: {
        state: 'none', purchase_id: null, package_id: null, package_name: null,
        current_period_end: null, trial_ends_at: null, dunning: null,
      },
    })),
    getEntitlement: jest.fn(async () => ({ ok: true, data: { active: false } })),
    getPurchases: (...a: unknown[]) => mockGetPurchases(...a),
  },
}));
const mockPresent = jest.fn();
jest.mock('@stripe/stripe-react-native', () => ({
  initStripe: jest.fn(async () => undefined),
  initPaymentSheet: jest.fn(async () => ({})),
  presentPaymentSheet: (...a: unknown[]) => mockPresent(...a),
}));
// The real purchase hook with zero waits between reads; `start` is recorded on its way through.
const mockStart = jest.fn();
jest.mock('../hooks/usePackagePurchase', () => {
  const actual = jest.requireActual('../hooks/usePackagePurchase');
  return {
    ...actual,
    usePackagePurchase: (opts: Record<string, unknown>) => {
      const purchase = actual.usePackagePurchase({
        ...opts, planPollDelaysMs: [0], entitlementPollDelaysMs: [0], recheckDelaysMs: [0],
      });
      return {
        ...purchase,
        start: (pkg: { id: string }) => {
          mockStart(pkg.id);
          return purchase.start(pkg);
        },
      };
    },
  };
});

import ClientPackagesScreen from '../screens/client/ClientPackagesScreen';

type Raw = { id: string; name: string; amount_cents: number; billing_type: 'one_time' | 'recurring'; interval: 'month' | 'year' | null };
const ONCE_A: Raw = { id: 'pkg-a', name: 'Strength 12 weeks', amount_cents: 14900, billing_type: 'one_time', interval: null };
const RENEW_A: Raw = { id: 'pkg-a', name: 'Monthly coaching', amount_cents: 9900, billing_type: 'recurring', interval: 'month' };
const ONCE_B: Raw = { id: 'pkg-b', name: 'Kickstart 4 weeks', amount_cents: 4900, billing_type: 'one_time', interval: null };
const RENEW_B: Raw = { id: 'pkg-b', name: 'Weekly check-ins', amount_cents: 2900, billing_type: 'recurring', interval: 'month' };
const RENEW_C: Raw = { id: 'pkg-c', name: 'Yearly coaching', amount_cents: 99000, billing_type: 'recurring', interval: 'year' };

const packageOf = (raw: Raw) => ({
  id: raw.id, name: raw.name, description: null, price: raw.amount_cents / 100, currency: 'usd',
  type: raw.billing_type, interval: raw.interval, trial_days: null, features: [],
  purchasable: purchasableFromCoachPackage({ ...raw, currency: 'usd', description: null }),
});

// The subscription-intent answer for a renewing package: the terms the client was shown.
const subIntentFor = (raw: Raw) => ({
  mode: 'payment', client_secret: `pi_${raw.id}_secret`, ephemeral_key: 'ek_plans', customer_id: 'cus_plans',
  publishable_key: 'test-publishable', purchase_id: `purchase-${raw.id}`, subscription_id: `sub_${raw.id}`,
  status: 'incomplete', reused: false,
  plan: {
    amount_cents: raw.amount_cents, currency: 'usd', interval: raw.interval, interval_count: 1,
    first_charge_cents: raw.amount_cents, one_time_cents: 0, trial_days: 0, trial_ends_at: null,
    package_id: raw.id, package_name: raw.name,
  },
});

// GET /v1/checkout/subscriptions/purchase-pkg-b answers in turn (the last one repeats).
let planViews: Record<string, unknown>[] = [];
const planView = (overrides: Record<string, unknown>) => ({
  purchase_id: 'purchase-pkg-b', package_id: 'pkg-b', package_name: RENEW_B.name, coach_user_id: 'coach-1',
  state: 'confirming', status: 'confirming', entitlement_active: false,
  amount_cents: RENEW_B.amount_cents, currency: 'usd', interval: 'month', interval_count: 1,
  current_period_end: null, next_charge_at: null, cancel_at_period_end: false, access_ends_at: null,
  trial_days: 0, trial_ends_at: null, can_cancel: false, can_resume: false, can_resubscribe: false,
  last_payment_error: null, checkout_state: null,
  ...overrides,
});

const UNCLEAR = { error: { code: 'Timeout', message: 'The card result did not come back.' } };
const CLOSED = { error: { code: 'Canceled', message: 'The client closed the sheet.' } };
const DECLINED = { error: { code: 'Failed', declineCode: 'generic_decline', type: 'card_error' } };
const PAID_B_ROW = {
  id: 'purchase-pkg-b', package_id: 'pkg-b', status: 'paid', entitlement_active: true,
  created_at: '2026-12-21T12:00:00.000Z', access_expires_at: null, current_period_end: null,
  cancel_at_period_end: false, canceled_at: null, amount_cents: ONCE_B.amount_cents, currency: 'usd',
  billing_type: 'one_time', first_charge_cents: ONCE_B.amount_cents,
};

/** Every intent request for a package (payment-intent or subscription-intent). */
const intentCalls = (packageId: string) => mockPost.mock.calls.filter(([url, body]) =>
  (url === '/v1/checkout/payment-intent' || url === '/v1/checkout/subscription-intent') &&
  (body as { package_id?: string } | undefined)?.package_id === packageId);
const startsOf = (packageId: string) => mockStart.mock.calls.filter(([id]) => id === packageId).length;

beforeEach(() => {
  jest.clearAllMocks();
  mockBillingV2 = false;
  mockPackages = [packageOf(ONCE_A), packageOf(ONCE_B), packageOf(RENEW_C)];
  planViews = [planView({ checkout_state: 'unknown' })];
  mockGet.mockImplementation(async (url: string) => {
    if (url === '/v1/clients/me/coach') return { data: { name: 'Coach Lee' } };
    if (url === '/v1/checkout/subscriptions') return { data: { plans: [] } };
    if (url === '/v1/checkout/subscriptions/purchase-pkg-b') {
      return { data: planViews.length > 1 ? planViews.shift() : planViews[0] };
    }
    throw Object.assign(new Error('404'), { response: { status: 404, data: {} } });
  });
  mockPost.mockImplementation(async (url: string, body: { package_id: string }) => {
    if (url === '/v1/checkout/payment-intent') {
      return { data: {
        client_secret: `pi_${body.package_id}_secret`, ephemeral_key: 'ek_plans', customer_id: 'cus_plans',
        publishable_key: 'test-publishable',
      } };
    }
    if (url === '/v1/checkout/subscription-intent') {
      const raw = [RENEW_A, RENEW_B].find((p) => p.id === body.package_id);
      if (raw) return { data: subIntentFor(raw) };
    }
    throw new Error(`unexpected POST ${url}`);
  });
  mockPresent.mockResolvedValue({});
  mockGetPurchases.mockResolvedValue({ ok: true, data: [] });
});

type Screen = Awaited<ReturnType<typeof render>>;
const buyButton = (r: Screen, id: string) => r.getByTestId(`buy-plan-${id}`);

async function renderPlans(): Promise<Screen> {
  const r = await render(<ClientPackagesScreen />);
  // The buy buttons open once the coach's name is read (FR-1TO1).
  if (!mockBillingV2) await waitFor(() => expect(buyButton(r, 'pkg-a')).toBeEnabled());
  else await waitFor(() => expect(r.getByTestId('plan-offer-pkg-a-open')).toBeTruthy());
  return r;
}

/** Style C (flag on): a plan's buy button sits on its own page. */
async function openPage(r: Screen, id: string) {
  await fireEvent.press(r.getByTestId(`plan-offer-${id}-open`));
  await waitFor(() => expect(r.getByTestId('client-plan-page')).toBeTruthy());
}
async function closePage(r: Screen) {
  const backs = r.getAllByLabelText('Back');
  await fireEvent.press(backs[backs.length - 1]);
  expect(r.queryByTestId('client-plan-page')).toBeNull();
}

/** Tap an open plan's buy button and wait until its card sheet has answered and the attempt is over. */
async function buy(r: Screen, id: string) {
  const intents = intentCalls(id).length;
  const sheets = mockPresent.mock.calls.length;
  if (mockBillingV2) await openPage(r, id);
  await waitFor(() => expect(buyButton(r, id)).toBeEnabled());
  await fireEvent.press(buyButton(r, id));
  await waitFor(() => expect(intentCalls(id)).toHaveLength(intents + 1));
  await waitFor(() => expect(mockPresent).toHaveBeenCalledTimes(sheets + 1));
  await waitFor(() => expect(buyButton(r, id).props.accessibilityState.busy).toBe(false));
}

/** The C1 lead-in: A's sheet is closed (A keeps its key), then B's card result is unclear. */
async function closeAThenBUnclear(r: Screen) {
  mockPresent.mockResolvedValueOnce(CLOSED).mockResolvedValueOnce(UNCLEAR);
  await buy(r, 'pkg-a');
  expect(mockPresent).toHaveBeenCalledTimes(1);
  expect(r.queryByTestId('payment-error')).toBeNull();
  if (mockBillingV2) await closePage(r);
  await buy(r, 'pkg-b');
  await waitFor(() => expect(r.getByTestId('payment-check-again')).toBeTruthy());
  expect(mockPresent).toHaveBeenCalledTimes(2);
}

/** A held buy button: disabled for touch and for assistive tech, and a press starts nothing. */
async function expectHeld(r: Screen, id: string) {
  const button = buyButton(r, id);
  expect(button).toBeDisabled();
  expect(button.props.accessibilityState.disabled).toBe(true);
  const starts = startsOf(id);
  const intents = intentCalls(id).length;
  await fireEvent.press(button);
  expect(startsOf(id)).toBe(starts);
  expect(intentCalls(id)).toHaveLength(intents);
}

function expectOpen(r: Screen, id: string) {
  const button = buyButton(r, id);
  expect(button).toBeEnabled();
  expect(button.props.accessibilityState).toEqual(expect.objectContaining({ disabled: false, busy: false }));
}

describe('PLANS-CHECKAGAIN-M: no plan is sold while a payment needs Check again', () => {
  it.each([
    ['the list buyers see today (flag off)', false],
    ['the Style C plan page (flag on)', true],
  ])('t1 (LO-1310-1 C1, one-time A) on %s: A cannot be paid with its first key while B is unclear', async (_where, v2) => {
    mockBillingV2 = v2;
    const r = await renderPlans();
    await closeAThenBUnclear(r);
    if (v2) {
      await closePage(r);
      await openPage(r, 'pkg-a');
    }
    expect(startsOf('pkg-a')).toBe(1);
    await expectHeld(r, 'pkg-a');
    // A's first key never reaches payment-intent a second time, and no second card sheet opens.
    expect(intentCalls('pkg-a')).toHaveLength(1);
    expect(mockPresent).toHaveBeenCalledTimes(2);
  });

  it('t2 (subscription path, renewing A): A cannot be paid with its first key while B is unclear', async () => {
    mockPackages = [packageOf(RENEW_A), packageOf(ONCE_B), packageOf(RENEW_C)];
    const r = await renderPlans();
    await closeAThenBUnclear(r);
    expect(intentCalls('pkg-a')[0][0]).toBe('/v1/checkout/subscription-intent');
    await expectHeld(r, 'pkg-a');
    expect(intentCalls('pkg-a')).toHaveLength(1);
    expect(mockPresent).toHaveBeenCalledTimes(2);
  });

  it('t3: every plan\'s buy button is held while the Check again notice is up, not only A', async () => {
    const r = await renderPlans();
    await closeAThenBUnclear(r);
    // C never started; B is the plan whose result is unclear: its way on is Check again (t6), not a new tap.
    for (const id of ['pkg-a', 'pkg-b', 'pkg-c']) await expectHeld(r, id);
    expect(startsOf('pkg-c')).toBe(0);
    expect(intentCalls('pkg-c')).toHaveLength(0);
    expect(mockPresent).toHaveBeenCalledTimes(2);
  });

  it('t4a: once Check again finds the payment went through, the other plans open again as today', async () => {
    const r = await renderPlans();
    await closeAThenBUnclear(r);
    mockGetPurchases.mockResolvedValue({ ok: true, data: [PAID_B_ROW] });
    await fireEvent.press(r.getByTestId('payment-check-again'));
    await waitFor(() => expect(r.getByTestId('payment-success')).toBeTruthy());
    expect(r.queryByTestId('payment-check-again')).toBeNull();
    expectOpen(r, 'pkg-a');
    expectOpen(r, 'pkg-c');
    // As today: the paid plan shows its success, not a buy button.
    expect(r.queryByTestId('buy-plan-pkg-b')).toBeNull();
  });

  it('t4b: once Check again shows nothing was charged, the notice drops Check again and every plan opens again', async () => {
    mockPackages = [packageOf(ONCE_A), packageOf(RENEW_B), packageOf(RENEW_C)];
    const r = await renderPlans();
    mockPresent.mockResolvedValueOnce(UNCLEAR);
    await buy(r, 'pkg-b');
    await waitFor(() => expect(r.getByTestId('payment-check-again')).toBeTruthy());
    planViews = [planView({ checkout_state: 'awaiting_payment' })];
    await fireEvent.press(r.getByTestId('payment-check-again'));
    await waitFor(() => expect(r.getByTestId('payment-error').props.children).toMatch(/nothing was charged/i));
    expect(r.queryByTestId('payment-check-again')).toBeNull();
    for (const id of ['pkg-a', 'pkg-b', 'pkg-c']) expectOpen(r, id);
  });

  it('t5: a plain failure without Check again (a declined card) leaves the other plans open, as today', async () => {
    const r = await renderPlans();
    mockPresent.mockResolvedValueOnce(DECLINED);
    await buy(r, 'pkg-b');
    await waitFor(() => expect(r.getByTestId('payment-error').props.children).toMatch(/declined/i));
    expect(r.queryByTestId('payment-check-again')).toBeNull();
    for (const id of ['pkg-a', 'pkg-b', 'pkg-c']) expectOpen(r, id);
    // Another plan still starts as today (its sheet is closed here so the attempt ends at once).
    mockPresent.mockResolvedValueOnce(CLOSED);
    await buy(r, 'pkg-a');
    expect(startsOf('pkg-a')).toBe(1);
  });

  it('t6: the lock never holds the way out: Check again stays on screen and pressable', async () => {
    const r = await renderPlans();
    await closeAThenBUnclear(r);
    const checkAgain = r.getByTestId('payment-check-again');
    expect(checkAgain).toBeEnabled();
    const reads = mockGetPurchases.mock.calls.length;
    await fireEvent.press(checkAgain);
    await waitFor(() => expect(mockGetPurchases.mock.calls.length).toBeGreaterThan(reads));
    // Still unclear: the notice comes back with its Check again, still pressable.
    await waitFor(() => expect(r.getByTestId('payment-check-again')).toBeEnabled());
  });
});
