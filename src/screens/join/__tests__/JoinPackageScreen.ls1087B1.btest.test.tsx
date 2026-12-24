/**
 * LS-1087-1 B1 (m#1087 AUDIT LS round 1): the reload re-read that a 404 starts
 * (onReloadNeeded, new in m#1087) must never move the screen to another package
 * under a payment, and after an unclear card result the pay button must only
 * replay the package whose result is unclear (F1's own rule).
 *
 * Steps: row 2 (B) is picked and paid; the server answers PACKAGE_NOT_FOUND and
 * the screen re-reads the join. While that re-read is in flight the client taps
 * row 3 (C) and "Continue to payment". The re-read lands (B gone, the server's
 * default A first). The card step ends with no clear answer ("Check again").
 * At 154abbf4: the re-read lands under C's payment and the screen shows A (title,
 * price, picked row, terms); the pay button then starts a NEW payment for A with
 * a new key while C may have gone through: two packages. A fix that holds the
 * rows and the pay button during the re-read, or one that keeps the package
 * being paid, both pass: the case only reads what was paid and what is shown.
 *
 * The real usePackagePurchase runs (zero waits); only the network, Stripe and
 * Sentry are mocked.
 */
import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import type { JoinOutcome } from '../../../lib/joinPackage';
import { takePresentedJoin } from '../../../lib/joinPackage';
import JoinPackageScreen from '../JoinPackageScreen';

const PURCHASE = '0f0e0d0c-0b0a-4908-8706-050403020100';
const mockGet = jest.fn();
const mockPost = jest.fn();
const mockAttach = jest.fn();
const mockPresent = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a) },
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
jest.mock('../../../api/clientPaymentsApi', () => ({
  clientPaymentsApi: {
    getEntitlement: async () => ({ ok: true, data: { active: false } }),
    getPurchases: async () => ({ ok: true, data: [] }),
  },
}));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));
jest.mock('@stripe/stripe-react-native', () => ({
  initStripe: jest.fn(async () => undefined),
  initPaymentSheet: jest.fn(async () => ({})),
  presentPaymentSheet: (...a: unknown[]) => mockPresent(...a),
  useStripe: () => ({
    initPaymentSheet: jest.fn(async () => ({})),
    presentPaymentSheet: (...a: unknown[]) => mockPresent(...a),
  }),
}));
// The real hook with zero waits (the screen passes none; the sheet's tests pass zeros the same way).
jest.mock('../../../hooks/usePackagePurchase', () => {
  const real = jest.requireActual('../../../hooks/usePackagePurchase');
  return {
    ...real,
    usePackagePurchase: (o: Record<string, unknown>) =>
      real.usePackagePurchase({ ...o, planPollDelaysMs: [0, 0], entitlementPollDelaysMs: [0, 0], recheckDelaysMs: [0, 0] }),
  };
});

type Pkg = JoinOutcome['package'];
const NEXT = '2026-11-16T12:00:00.000Z';
const monthly = (id: string, name: string, cents: number): Pkg =>
  ({
    id, name, amount_cents: cents, currency: 'usd', billing_type: 'recurring', interval: 'month', interval_count: 1,
    recurring_amount_cents: null, recurring_interval: null, recurring_interval_count: null, trial_days: 0, is_free: false,
    quote: { due_today_cents: cents, currency: 'usd', first_charge_at: NEXT, trial_end: null },
  }) as Pkg;
const A = monthly('pkg-a', 'Strength coaching', 4900);
const B = monthly('pkg-b', 'Nutrition coaching', 9900);
const C = monthly('pkg-c', 'Mobility coaching', 6900);
const PKGS: Record<string, Pkg> = { 'pkg-a': A, 'pkg-b': B, 'pkg-c': C };
const withOptions = (options: Pkg[]): JoinOutcome =>
  ({
    status: 'checkout_required', grant_mode: 'none', package: A, options,
    coach: { id: 'coach-1', first_name: 'Sam' }, code: 'GP-SAM',
  }) as JoinOutcome;
const THREE = withOptions([A, B, C]);
const answer = (join: JoinOutcome) => ({ data: { role: 'student', coach_id: null, already_attached: false, join } });

const intentFor = (p: Pkg) => ({
  mode: 'payment', client_secret: 'test-payment-secret', ephemeral_key: 'test-ephemeral', customer_id: 'test-customer',
  publishable_key: 'test-publishable', purchase_id: PURCHASE, subscription_id: 'test-subscription', status: 'incomplete',
  reused: false,
  plan: {
    amount_cents: p.amount_cents, currency: 'usd', interval: 'month', interval_count: 1, first_charge_cents: p.amount_cents,
    one_time_cents: 0, trial_days: 0, trial_ends_at: null, package_id: p.id, package_name: p.name,
  },
});
// The plan read after the card step: Stripe cannot tell yet (the outcome-unknown path, "Check again").
const UNKNOWN_PLAN = {
  purchase_id: PURCHASE, package_id: 'pkg-c', package_name: 'Mobility coaching', coach_user_id: 'coach-1',
  state: 'confirming', status: 'confirming', entitlement_active: false, amount_cents: 6900, currency: 'usd',
  interval: 'month', interval_count: 1, current_period_end: NEXT, next_charge_at: NEXT, cancel_at_period_end: false,
  access_ends_at: null, trial_days: 0, trial_ends_at: null, can_cancel: true, can_resume: false, can_resubscribe: false,
  last_payment_error: null, checkout_state: 'unknown',
};
const httpError = (status: number, data: Record<string, unknown>) =>
  Object.assign(new Error(`Request failed with status code ${status}`), {
    response: { status, data, headers: {} },
    config: { headers: {} },
  });

beforeEach(async () => {
  jest.clearAllMocks();
  takePresentedJoin();
  await AsyncStorage.clear();
  mockGet.mockImplementation(async (url: string) => {
    if (url === `/v1/checkout/subscriptions/${PURCHASE}`) return { data: UNKNOWN_PLAN };
    throw httpError(404, { error: 'Not Found' });
  });
  mockPost.mockImplementation(async (url: string, body: { package_id: string }) => {
    if (url !== '/v1/checkout/subscription-intent') throw httpError(404, { error: 'Not Found' });
    // The coach removed B after the screen opened.
    if (body.package_id === 'pkg-b') throw httpError(404, { code: 'PACKAGE_NOT_FOUND', error: 'PACKAGE_NOT_FOUND', message: 'x' });
    return { data: intentFor(PKGS[body.package_id]) };
  });
});

type UI = Awaited<ReturnType<typeof render>>;
const row = (ui: UI, id: string) => ui.getByTestId(`join-package-option-${id}`);
const title = (ui: UI) => ui.getByTestId('join-package-title').props.children;
const intents = () =>
  mockPost.mock.calls
    .filter((c) => c[0] === '/v1/checkout/subscription-intent')
    .map((c) => c[1] as { package_id: string; idempotency_key: string });
const settle = () =>
  act(async () => {
    for (let i = 0; i < 5; i += 1) await new Promise((r) => setTimeout(r, 0));
  });

describe('LS-1087-1 B1: the 404 re-read never moves the screen under a payment', () => {
  it('B1 after a 404, a pick and pay during the re-read, then an unclear card result: the pay button replays only the unclear package', async () => {
    let landRead: (v: unknown) => void = () => undefined;
    mockAttach.mockImplementation(() => new Promise((res) => { landRead = res; }));
    let endSheet: (v: unknown) => void = () => undefined;
    mockPresent.mockImplementation(() => new Promise((res) => { endSheet = res; }));

    const ui = await render(<JoinPackageScreen join={THREE} onClose={jest.fn()} />);
    await fireEvent.press(row(ui, 'pkg-b'));
    await fireEvent.press(ui.getByTestId('join-package-pay'));
    await settle();
    expect(intents().map((i) => i.package_id)).toEqual(['pkg-b']);
    expect(mockAttach).toHaveBeenCalledWith('GP-SAM'); // the re-read is in flight

    // While the re-read is in flight: a tap on row 3, then "Continue to payment".
    await fireEvent.press(row(ui, 'pkg-c'));
    await fireEvent.press(ui.getByTestId('join-package-pay'));
    await settle();

    // The re-read lands: B is gone, the server's default A comes first.
    await act(async () => { landRead(answer(withOptions([A, C]))); });
    await settle();

    // If no payment started during the re-read, the client pays what the screen now shows.
    if (intents().length === 1) {
      await fireEvent.press(ui.getByTestId('join-package-pay'));
      await settle();
    }
    const paid = intents()[1];
    expect(paid).toBeDefined();
    const paidName = PKGS[paid.package_id].name;
    // Whatever is being paid is what the screen shows.
    expect(title(ui)).toBe(paidName);

    // The card step for that payment ends with no clear answer.
    await act(async () => { endSheet({ error: { code: 'Timeout', message: 'x' } }); });
    await settle();
    await waitFor(() => expect(ui.getByTestId('payment-check-again')).toBeTruthy());
    expect(title(ui)).toBe(paidName);

    // The pay button can only replay that same attempt: same package, same key. Never a second package.
    await fireEvent.press(ui.getByTestId('join-package-pay'));
    await settle();
    const sent = intents();
    expect(sent.slice(2).map((i) => i.package_id)).toEqual([paid.package_id]);
    expect(sent[2].idempotency_key).toBe(paid.idempotency_key);
  });
});
