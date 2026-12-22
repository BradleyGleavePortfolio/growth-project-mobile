/**
 * CODE-PACKAGES-FOLLOWUP-M F2 (m#1083 audits LO C1 and LS C4, the same money
 * class on the coached client's package sheet): after a card step that ended
 * with no clear answer ("Check again"), a tap on another plan's card must not
 * clear that notice or change the plan, so the next tap on the pay button can
 * only replay the same attempt. If the first plan did go through, buying a
 * second plan here would charge the client twice. Once Check again settles the
 * cards work again.
 *
 * Only the network, the Stripe native module, storage, theme and Sentry are
 * mocked; the real sheet, hook and copy run (as PackageSelectionSheet.recur3).
 */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import PackageSelectionSheet from '../PackageSelectionSheet';

const PKG_A = '99999999-8888-4777-8666-555555555555';
const PKG_B = '12121212-3434-4565-8787-909090909090';
const PURCHASE = '0f0e0d0c-0b0a-4908-8706-050403020100';

jest.mock('../../theme/ThemeProvider', () => {
  const realTokens = jest.requireActual('../../theme/tokens').default;
  return {
    useTheme: () => ({ tokens: realTokens, semanticColors: realTokens.lightTokens, colorScheme: 'light' }),
  };
});
jest.mock('../../storage/mmkv', () => ({
  prefsStorage: { getStringAsync: jest.fn(async () => null), set: jest.fn(async () => undefined) },
}));
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'client-1', role: 'student' }) }));
const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock('../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a) },
}));
const mockGetEntitlement = jest.fn();
const mockGetPurchases = jest.fn();
jest.mock('../../api/clientPaymentsApi', () => ({
  clientPaymentsApi: {
    getEntitlement: () => mockGetEntitlement(),
    getPurchases: () => mockGetPurchases(),
  },
}));
jest.mock('../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));

const mockInitStripe = jest.fn();
const mockInitPaymentSheet = jest.fn();
const mockPresent = jest.fn();
jest.mock('@stripe/stripe-react-native', () => ({
  initStripe: (...a: unknown[]) => mockInitStripe(...a),
  initPaymentSheet: (...a: unknown[]) => mockInitPaymentSheet(...a),
  presentPaymentSheet: (...a: unknown[]) => mockPresent(...a),
  useStripe: () => ({
    initPaymentSheet: (...a: unknown[]) => mockInitPaymentSheet(...a),
    presentPaymentSheet: (...a: unknown[]) => mockPresent(...a),
  }),
}));

const PACKAGES = [
  { id: PKG_A, name: 'Monthly coaching', amount_cents: 9900, currency: 'usd', billing_type: 'recurring', interval: 'month', description: null },
  { id: PKG_B, name: 'Strength monthly', amount_cents: 14900, currency: 'usd', billing_type: 'recurring', interval: 'month', description: null },
];
const PLAN_B = {
  amount_cents: 14900, currency: 'usd', interval: 'month', interval_count: 1,
  first_charge_cents: 14900, one_time_cents: 0, trial_days: 0, trial_ends_at: null,
  package_id: PKG_B, package_name: 'Strength monthly',
};
// Placeholder secrets (not Stripe-shaped): only a setup secret's prefix is read (packagePayment.ts:228).
const INTENT_B = {
  mode: 'payment', client_secret: 'test-payment-secret', ephemeral_key: 'test-ephemeral', customer_id: 'test-customer',
  publishable_key: 'test-publishable', purchase_id: PURCHASE, subscription_id: 'test-subscription', status: 'incomplete',
  reused: false, plan: PLAN_B,
};

function planView(state: string, overrides: Record<string, unknown> = {}) {
  return {
    purchase_id: PURCHASE, package_id: PKG_B, package_name: 'Strength monthly', coach_user_id: 'coach-1',
    state, status: state, entitlement_active: state === 'active',
    amount_cents: 14900, currency: 'usd', interval: 'month', interval_count: 1,
    current_period_end: '2026-11-02T12:00:00.000Z', next_charge_at: '2026-11-02T12:00:00.000Z',
    cancel_at_period_end: false, access_ends_at: null, trial_days: 0, trial_ends_at: null,
    can_cancel: true, can_resume: false, can_resubscribe: false, last_payment_error: null,
    checkout_state: null,
    ...overrides,
  };
}

function httpError(status: number, data: Record<string, unknown>) {
  return Object.assign(new Error(`Request failed with status code ${status}`), {
    response: { status, data, headers: {} },
    config: { headers: {} },
  });
}

let planResponses: unknown[] = [];

beforeEach(() => {
  jest.clearAllMocks();
  delete process.env.EXPO_PUBLIC_STRIPE_MERCHANT_IDENTIFIER;
  delete process.env.EXPO_PUBLIC_GOOGLE_PAY_ENABLED;
  planResponses = [planView('confirming', { checkout_state: 'unknown' })];
  mockGet.mockImplementation(async (url: string) => {
    if (url === '/v1/clients/me/coach/packages') return { data: { packages: PACKAGES } };
    if (url === '/v1/clients/me/coach') return { data: { id: 'coach-1', name: 'Avery Stone' } };
    if (url === `/v1/checkout/subscriptions/${PURCHASE}`) {
      const next = planResponses.length > 1 ? planResponses.shift() : planResponses[0];
      if (next instanceof Error) throw next;
      return { data: next };
    }
    throw httpError(404, { error: 'Not Found' });
  });
  mockPost.mockImplementation(async (url: string) => {
    if (url === '/v1/checkout/subscription-intent') return { data: INTENT_B };
    throw httpError(404, { error: 'Not Found', message: `Cannot POST ${url}` });
  });
  mockInitStripe.mockResolvedValue(undefined);
  mockInitPaymentSheet.mockResolvedValue({});
  mockPresent.mockResolvedValue({});
  mockGetEntitlement.mockResolvedValue({ ok: true, data: { active: false } });
  mockGetPurchases.mockResolvedValue({ ok: true, data: [] });
});

const card = (r: Awaited<ReturnType<typeof render>>, id: string) => r.getByTestId(`package-card-${id}`);
const cardsDisabled = (r: Awaited<ReturnType<typeof render>>) =>
  [PKG_A, PKG_B].map((id) => card(r, id).props.accessibilityState.disabled);
const intents = () =>
  mockPost.mock.calls
    .filter((c) => c[0] === '/v1/checkout/subscription-intent' || c[0] === '/v1/checkout/payment-intent')
    .map((c) => c[1] as { package_id: string; idempotency_key: string });

/** Plan B is picked and paid; the card sheet times out and Stripe cannot tell yet: "Check again". */
async function unclearOnB() {
  mockPresent.mockResolvedValueOnce({ error: { code: 'Timeout', message: 'x' } });
  const r = await render(
    <PackageSelectionSheet
      visible
      onDismiss={jest.fn()}
      onPaymentSuccess={jest.fn()}
      onOpenPlan={jest.fn()}
      planPollDelaysMs={[0, 0, 0]}
      entitlementPollDelaysMs={[0, 0]}
      recheckDelaysMs={[0, 0]}
    />,
  );
  await waitFor(() => expect(card(r, PKG_B)).toBeTruthy());
  await fireEvent.press(card(r, PKG_B));
  await fireEvent.press(r.getByTestId('select-plan-btn'));
  await waitFor(() => expect(r.getByTestId('payment-check-again')).toBeTruthy());
  expect(String(r.getByTestId('payment-error').props.children)).toMatch(/not yet clear whether this payment went through/);
  return r;
}

describe('F2 the package sheet: no other plan while "Check again" shows (money; LO C1, LS C4)', () => {
  it('F2 every card reads disabled; a tap on another plan keeps the notice and the plan, and starts no payment', async () => {
    const r = await unclearOnB();
    expect(intents().map((i) => i.package_id)).toEqual([PKG_B]);
    expect(cardsDisabled(r)).toEqual([true, true]);
    await fireEvent.press(card(r, PKG_A));
    expect(r.getByTestId('payment-check-again')).toBeTruthy();
    expect(card(r, PKG_A).props.accessibilityState).toMatchObject({ selected: false });
    expect(card(r, PKG_B).props.accessibilityState).toMatchObject({ selected: true });
    expect(intents()).toHaveLength(1);
    // The pay button can only replay plan B's own attempt (the same key), never buy plan A.
    planResponses = [planView('active')];
    await fireEvent.press(r.getByTestId('select-plan-btn'));
    await waitFor(() => expect(r.getByTestId('payment-success')).toBeTruthy());
    const sent = intents();
    expect(sent.map((i) => i.package_id)).toEqual([PKG_B, PKG_B]);
    expect(sent[1].idempotency_key).toBe(sent[0].idempotency_key);
  });

  it('F2 Check again and "Skip for now" stay usable (no dead end)', async () => {
    const r = await unclearOnB();
    expect(r.getByTestId('skip-package-btn').props.accessibilityState).toMatchObject({ disabled: false });
    planResponses = [planView('active')];
    await fireEvent.press(r.getByTestId('payment-check-again'));
    await waitFor(() => expect(r.getByTestId('payment-success')).toBeTruthy());
    expect(intents()).toHaveLength(1);
  });

  it('F2 settled not paid (Stripe shows no payment): the cards unlock and a tap picks another plan', async () => {
    const r = await unclearOnB();
    planResponses = [planView('confirming', { checkout_state: 'awaiting_payment' })];
    await fireEvent.press(r.getByTestId('payment-check-again'));
    await waitFor(() => expect(r.queryByTestId('payment-check-again')).toBeNull());
    expect(String(r.getByTestId('payment-error').props.children)).toMatch(/nothing was charged/i);
    expect(cardsDisabled(r)).toEqual([false, false]);
    await fireEvent.press(card(r, PKG_A));
    expect(card(r, PKG_A).props.accessibilityState).toMatchObject({ selected: true });
  });
});
