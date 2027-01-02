/**
 * B-RECUR-MOB (agent 114): Membership plans sells through the shared native
 * purchase flow. Renewing plans -> POST /v1/checkout/subscription-intent ->
 * PaymentSheet; terms are visible before paying; no hosted Checkout and no
 * BrandedCheckoutWebView. The Your plans panel ends a plan at period end.
 *
 * Failing before: handleBuy called clientPaymentsApi.createCheckoutSession
 * and navigated to BrandedCheckoutWebView with a hosted Checkout URL; there
 * was no Your plans panel.
 */
import React from 'react';
import { Alert, ScrollView, StyleSheet } from 'react-native';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';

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
    get: () => ({ ...actual.featureFlags, deliverables: true, clientBillingV2: mockBillingV2 }),
  });
});
const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
let mockNoCoach = false;
jest.mock('../hooks/useCoachlessClient', () => ({ useCoachlessClient: () => mockNoCoach }));
jest.mock('@react-navigation/native', () => {
  const ReactLib = jest.requireActual('react');
  return {
    useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack, canGoBack: () => true,
      getParent: () => ({ navigate: mockNavigate }) }),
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
const mockCreateCheckoutSession = jest.fn();
jest.mock('../api/clientPaymentsApi', () => {
  const { purchasableFromCoachPackage } = jest.requireActual('../lib/planTerms');
  const raw = {
    id: 'pkg-monthly', name: 'Monthly coaching', amount_cents: 9900, currency: 'usd',
    billing_type: 'recurring', interval: 'month', description: null, features: [],
  };
  const pkg = {
    id: raw.id, name: raw.name, description: null, price: 99, currency: 'usd', type: 'recurring',
    interval: 'month', trial_days: null, features: [], purchasable: purchasableFromCoachPackage(raw),
  };
  return {
    clientPaymentsApi: {
      getPackages: jest.fn(async () => ({ ok: true, data: [pkg] })),
      getPaymentStatus: jest.fn(async () => ({
        ok: true,
        data: { active: false, package_id: null, package_name: null, current_period_end: null, trial_ends_at: null, dunning: null },
      })),
      createCheckoutSession: (...a: unknown[]) => mockCreateCheckoutSession(...a),
      getEntitlement: jest.fn(async () => ({ ok: true, data: { active: true } })),
      getPurchases: jest.fn(async () => ({ ok: true, data: [] })),
    },
  };
});
const mockInitPaymentSheet = jest.fn();
jest.mock('@stripe/stripe-react-native', () => ({
  initStripe: jest.fn(async () => undefined),
  initPaymentSheet: (...a: unknown[]) => mockInitPaymentSheet(...a),
  presentPaymentSheet: jest.fn(async () => ({})),
}));

const mockRefreshDunning = jest.fn(async () => undefined);
jest.mock('../entitlements/dunning/DunningLockoutProvider', () => ({
  ...jest.requireActual('../entitlements/dunning/DunningLockoutProvider'),
  useDunning: () => ({ status: null, refresh: mockRefreshDunning }),
}));

import ClientPackagesScreen from '../screens/client/ClientPackagesScreen';
import { clientPaymentsApi } from '../api/clientPaymentsApi';
import { lightTokens } from '../theme/tokens';
import { HapticService } from '../ui/haptics/haptics.service';

const defaultPackages = jest.mocked(clientPaymentsApi.getPackages).getMockImplementation();
const defaultStatus = jest.mocked(clientPaymentsApi.getPaymentStatus).getMockImplementation();

const PLAN = {
  purchase_id: 'purchase-1', package_id: 'pkg-monthly', package_name: 'Monthly coaching', state: 'active',
  entitlement_active: true, amount_cents: 9900, currency: 'usd', interval: 'month', interval_count: 1,
  next_charge_at: '2026-11-02T12:00:00.000Z', cancel_at_period_end: false, access_ends_at: null,
  can_cancel: true, can_resume: false,
};
let plans: unknown[] = [];
// Plan-page testIDs and texts in render order. Read the page alone: the list behind it repeats the note and
// inclusions, and the list's RefreshControl prop cannot be serialised to JSON.
type PageNode = { props: Record<string, unknown>; children: (PageNode | string)[] };
const pageOrder = (node: PageNode): string[] => [
  ...(typeof node.props.testID === 'string' ? [node.props.testID] : []),
  ...node.children.flatMap((child) => (typeof child === 'string' ? [child] : pageOrder(child))),
];

beforeEach(() => {
  jest.clearAllMocks();
  mockNoCoach = false;
  mockBillingV2 = false;
  if (defaultPackages) jest.mocked(clientPaymentsApi.getPackages).mockImplementation(defaultPackages);
  if (defaultStatus) jest.mocked(clientPaymentsApi.getPaymentStatus).mockImplementation(defaultStatus);
  process.env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY = 'pk_test_build';
  plans = [];
  mockGet.mockImplementation(async (url: string) => {
    if (url === '/v1/clients/me/coach') return { data: { name: 'Coach Lee' } };
    if (url === '/v1/checkout/subscriptions') return { data: { plans } };
    if (url === '/v1/checkout/subscriptions/purchase-1') return { data: PLAN };
    throw Object.assign(new Error('404'), { response: { status: 404, data: {} } });
  });
  mockPost.mockImplementation(async (url: string) => {
    if (url === '/v1/checkout/subscription-intent') {
      return {
        data: {
          mode: 'payment', client_secret: 'pi_plans_secret', ephemeral_key: 'ek_plans', customer_id: 'cus_plans',
          publishable_key: 'pk_test_plans', purchase_id: 'purchase-1', subscription_id: 'sub_1', status: 'incomplete',
          reused: false,
          plan: { amount_cents: 9900, currency: 'usd', interval: 'month', interval_count: 1, first_charge_cents: 9900, one_time_cents: 0, trial_days: 0, trial_ends_at: null, package_id: 'pkg-monthly', package_name: 'Monthly coaching' },
        },
      };
    }
    if (url === '/v1/checkout/subscriptions/purchase-1/cancel') return { data: {} };
    throw new Error(`unexpected POST ${url}`);
  });
  mockInitPaymentSheet.mockResolvedValue({});
});

it.each([true, false])('LS-914R3 B2: later paid actions stay pinned (closed during confirmation=%s)', async (closed) => {
  mockBillingV2 = true;
  let finish!: (value: unknown) => void;
  const get = mockGet.getMockImplementation()!;
  mockGet.mockImplementation((url: string) => (
    url === '/v1/checkout/subscriptions/purchase-1'
      ? new Promise((resolve) => { finish = resolve; })
      : get(url)
  ));
  jest.mocked(clientPaymentsApi.getPurchases).mockResolvedValue({
    ok: true,
    data: [{
      id: 'purchase-1', package_id: 'pkg-monthly',
      amount_cents: 9900, currency: 'usd', status: 'paid', entitlement_active: true,
      created_at: '2026-10-30T10:00:00Z', access_expires_at: null,
      current_period_end: null, cancel_at_period_end: false, canceled_at: null,
      billing_type: 'recurring', first_charge_cents: 9900,
    }],
  });
  const r = await render(<ClientPackagesScreen />);
  await fireEvent.press(await r.findByTestId('plan-offer-pkg-monthly-open'));
  await fireEvent.press(r.getByTestId('buy-plan-pkg-monthly'));
  await waitFor(() => expect(mockGet).toHaveBeenCalledWith('/v1/checkout/subscriptions/purchase-1'));
  // This enabled, real Back control closes the page, not its purchase.
  if (closed) {
    const backs = r.getAllByLabelText('Back');
    await fireEvent.press(backs[backs.length - 1]);
    expect(r.queryByTestId('client-plan-page')).toBeNull();
  }
  await act(async () => { finish({ data: PLAN }); });
  await waitFor(() => expect(r.getByTestId('payment-see-unlocks')).toBeTruthy());
  // Use public host test IDs, not a removed testing-library tree API.
  const footer = r.queryByTestId('client-plan-page-footer')
    ?? r.queryByTestId('payment-success-footer');
  expect(footer).not.toBeNull();
  expect(within(footer!).getByTestId('payment-see-unlocks')).toBeTruthy();
  expect(within(footer!).getByTestId('payment-continue')).toBeTruthy();
});

it('Style C opens the plan without checkout, shows the server quote, and returns to the list', async () => {
  mockBillingV2 = true;
  const original = await defaultPackages?.();
  if (!original?.ok) throw new Error('Expected available plans');
  const pkg = original.data[0];
  const sellable = pkg.purchasable;
  if (!sellable) throw new Error('Expected purchasable plan');
  jest.mocked(clientPaymentsApi.getPackages).mockResolvedValue({ ok: true, data: [{
    ...pkg, description: 'Your training, adjusted by me each week.', features: ['Weekly call'],
    purchasable: { ...sellable, quote: {
      dueTodayCents: 12345, currency: 'usd', firstChargeAt: '2026-11-14T12:00:00Z', trialEnd: null,
    } },
  }] });
  const r = await render(<ClientPackagesScreen />);
  await waitFor(() => expect(r.getByTestId('plan-offer-pkg-monthly-open')).toBeTruthy());
  expect(r.queryByTestId('buy-plan-pkg-monthly')).toBeNull();
  expect(r.getByText('Your training, adjusted by me each week.')).toBeTruthy();
  await fireEvent.press(r.getByTestId('plan-offer-pkg-monthly-open'));
  expect(mockPost).not.toHaveBeenCalled();
  expect(r.getByTestId('client-plan-page')).toBeTruthy();
  expect(r.getByText('From Coach Lee')).toBeTruthy();
  expect(within(r.getByTestId('plan-due-today')).getByText('$123.45')).toBeTruthy();
  expect(r.getByLabelText('Due today, $123.45')).toBeTruthy();
  expect(r.getByTestId('plan-terms-pkg-monthly-first-charge').props.children).toContain('You pay $123.45 today');
  expect(r.getByTestId('buy-plan-pkg-monthly').props.accessibilityState.disabled).toBe(false);
  const backs = r.getAllByLabelText('Back');
  await fireEvent.press(backs[backs.length - 1]);
  expect(r.queryByTestId('client-plan-page')).toBeNull();
  expect(mockGoBack).not.toHaveBeenCalled();
});

it.each([null, { dueTodayCents: 0, currency: 'usd', firstChargeAt: null, trialEnd: null }])(
  'Style C never invents due-today data (quote: %s)', async (quote) => {
    mockBillingV2 = true;
    const original = await defaultPackages?.();
    if (!original?.ok || !original.data[0].purchasable) throw new Error('Expected purchasable plan');
    const pkg = original.data[0];
    jest.mocked(clientPaymentsApi.getPackages).mockResolvedValue({ ok: true, data: [{
      ...pkg, purchasable: { ...pkg.purchasable!, quote },
    }] });
    const r = await render(<ClientPackagesScreen />);
    await waitFor(() => expect(r.getByTestId('plan-offer-pkg-monthly-open')).toBeTruthy());
    await fireEvent.press(r.getByTestId('plan-offer-pkg-monthly-open'));
    expect(Boolean(r.queryByTestId('plan-due-today'))).toBe(quote !== null);
    if (quote) expect(r.getByText('$0.00')).toBeTruthy();
  },
);

it('Style C uses the existing purchase handler and keeps its failure recoverable', async () => {
  mockBillingV2 = true;
  mockPost.mockRejectedValue(Object.assign(new Error('Declined'), {
    response: { status: 402, data: { code: 'CARD_DECLINED' } },
  }));
  const r = await render(<ClientPackagesScreen />);
  await waitFor(() => expect(r.getByTestId('plan-offer-pkg-monthly-open')).toBeTruthy());
  await fireEvent.press(r.getByTestId('plan-offer-pkg-monthly-open'));
  await fireEvent.press(r.getByTestId('buy-plan-pkg-monthly'));
  await waitFor(() => expect(mockPost).toHaveBeenCalledWith(
    '/v1/checkout/subscription-intent', expect.objectContaining({ package_id: 'pkg-monthly' }),
  ));
  await waitFor(() => expect(r.getByTestId('buy-plan-pkg-monthly').props.accessibilityState.busy).toBe(false));
  expect(r.getByTestId('payment-error')).toBeTruthy();
  expect(mockCreateCheckoutSession).not.toHaveBeenCalled();
});

it('Style C shows a decline first on the plan page, in view, on a page-coloured backdrop', async () => {
  mockBillingV2 = true;
  const original = await defaultPackages?.();
  if (!original?.ok) throw new Error('Expected available plans');
  jest.mocked(clientPaymentsApi.getPackages).mockResolvedValue({ ok: true, data: [{
    ...original.data[0], description: 'Your training, adjusted by me each week.', features: ['Weekly call'],
  }] });
  mockPost.mockRejectedValue(Object.assign(new Error('Declined'), {
    response: { status: 402, data: { code: 'CARD_DECLINED' } },
  }));
  const r = await render(<ClientPackagesScreen />);
  await waitFor(() => expect(r.getByTestId('plan-offer-pkg-monthly-open')).toBeTruthy());
  await fireEvent.press(r.getByTestId('plan-offer-pkg-monthly-open'));
  expect(r.getByTestId('client-plan-modal').props.backdropColor).toBe(lightTokens.bgPrimary);
  expect(r.queryByTestId('client-plan-outcome')).toBeNull();
  await fireEvent.press(r.getByTestId('buy-plan-pkg-monthly'));
  await waitFor(() => expect(within(r.getByTestId('client-plan-outcome')).getByTestId('payment-error')).toBeTruthy());
  const page = pageOrder(r.getByTestId('client-plan-page'));
  const at = (text: string) => page.findIndex((entry) => entry.startsWith(text));
  expect(at('payment-error')).toBeGreaterThan(-1);
  expect(at('payment-error')).toBeLessThan(at('Your training, adjusted by me each week.'));
  expect(at('Your training, adjusted by me each week.')).toBeLessThan(at('Weekly call'));
  expect(at('Weekly call')).toBeLessThan(at('plan-terms-pkg-monthly'));
  expect(ScrollView.prototype.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ y: 0 }));
});

it('Style C leads with the success moment, and Back from it finishes like Done (one haptic, no second moment)', async () => {
  mockBillingV2 = true;
  const haptic = jest.spyOn(HapticService, 'success');
  const r = await render(<ClientPackagesScreen />);
  await waitFor(() => expect(r.getByTestId('plan-offer-pkg-monthly-open')).toBeTruthy());
  await fireEvent.press(r.getByTestId('plan-offer-pkg-monthly-open'));
  await fireEvent.press(r.getByTestId('buy-plan-pkg-monthly'));
  await waitFor(() => expect(within(r.getByTestId('client-plan-outcome')).getByTestId('payment-success')).toBeTruthy());
  const page = pageOrder(r.getByTestId('client-plan-page'));
  const at = (text: string) => page.findIndex((entry) => entry.startsWith(text));
  expect(at('payment-success')).toBeGreaterThan(-1);
  expect(at('payment-success')).toBeLessThan(at('plan-terms-pkg-monthly'));
  expect(r.queryByTestId('buy-plan-pkg-monthly')).toBeNull();
  expect(haptic).toHaveBeenCalledTimes(1);
  const reads = jest.mocked(clientPaymentsApi.getPackages).mock.calls.length;
  const backs = r.getAllByLabelText('Back');
  await fireEvent.press(backs[backs.length - 1]);
  expect(r.queryByTestId('client-plan-page')).toBeNull();
  expect(r.queryByTestId('payment-success')).toBeNull();
  expect(haptic).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(jest.mocked(clientPaymentsApi.getPackages).mock.calls.length).toBeGreaterThan(reads));
  expect(mockGoBack).not.toHaveBeenCalled();
  haptic.mockRestore();
});

it('LS-914R2 B2: success keeps See what unlocks and Done in the pinned footer, outside scrolling content', async () => {
  mockBillingV2 = true;
  jest.mocked(clientPaymentsApi.getPurchases).mockResolvedValueOnce({ ok: true, data: [{
    id: 'purchase-1', package_id: 'pkg-monthly', status: 'active', entitlement_active: true,
    access_expires_at: null, current_period_end: PLAN.next_charge_at, cancel_at_period_end: false,
    canceled_at: null, created_at: '2026-10-30T12:00:00Z', amount_cents: 9900, currency: 'usd',
    first_charge_cents: 9900, billing_type: 'recurring',
  }] });
  const r = await render(<ClientPackagesScreen />);
  await waitFor(() => expect(r.getByTestId('plan-offer-pkg-monthly-open')).toBeTruthy());
  await fireEvent.press(r.getByTestId('plan-offer-pkg-monthly-open'));
  // The sale already uses the shared fixed footer; success must preserve that placement.
  expect(within(r.getByTestId('client-plan-page-footer')).getByTestId('buy-plan-pkg-monthly')).toBeTruthy();
  await fireEvent.press(r.getByTestId('buy-plan-pkg-monthly'));
  await waitFor(() => expect(r.getByTestId('payment-see-unlocks')).toBeTruthy());
  const footer = r.getByTestId('client-plan-page-footer');
  expect(within(footer).getByTestId('payment-see-unlocks')).toBeTruthy();
  expect(within(footer).getByTestId('payment-continue')).toBeTruthy();
  const body = within(r.getByTestId('client-plan-page-body'));
  expect(body.queryByTestId('payment-see-unlocks')).toBeNull();
  expect(body.queryByTestId('payment-continue')).toBeNull();
});

it('Style C cannot open a plan when the scoped list read is denied', async () => {
  mockBillingV2 = true;
  jest.mocked(clientPaymentsApi.getPackages).mockResolvedValue({ ok: false, reason: 'error', message: 'Denied' });
  const r = await render(<ClientPackagesScreen />);
  await waitFor(() => expect(r.getByTestId('client-packages-error')).toBeTruthy());
  expect(r.queryByTestId('plan-offer-pkg-monthly-open')).toBeNull();
  expect(r.queryByTestId('client-plan-page')).toBeNull();
  expect(mockPost).not.toHaveBeenCalled();
});

it('Style C keeps the current-plan action disabled and Android Back returns to the list', async () => {
  mockBillingV2 = true;
  jest.mocked(clientPaymentsApi.getPaymentStatus).mockResolvedValue({ ok: true, data: {
    state: 'active', purchase_id: 'purchase-1', package_id: 'pkg-monthly', package_name: 'Monthly coaching',
    current_period_end: null, trial_ends_at: null, dunning: null,
  } });
  const r = await render(<ClientPackagesScreen />);
  await waitFor(() => expect(r.getByTestId('plan-offer-pkg-monthly-open')).toBeTruthy());
  await fireEvent.press(r.getByTestId('plan-offer-pkg-monthly-open'));
  const action = r.getByTestId('buy-plan-pkg-monthly');
  expect(action.props.accessibilityState.disabled).toBe(true);
  await fireEvent.press(action);
  expect(mockPost).not.toHaveBeenCalled();
  await fireEvent(r.getByTestId('client-plan-modal'), 'requestClose');
  expect(r.queryByTestId('client-plan-page')).toBeNull();
  expect(mockGoBack).not.toHaveBeenCalled();
});

it.each([false, true])('names the refund team and its support action (renewing plan: %s)', async (hasPlan) => {
  plans = hasPlan ? [PLAN] : [];
  const r = await render(<ClientPackagesScreen />);
  await waitFor(() => expect(r.getByTestId('buy-plan-pkg-monthly')).toBeTruthy());
  // REFUND-WORDS-M: a plan can have a rule of its own; this sentence names where it stands and never says the rule.
  expect(r.getByText(/If a plan has a refund rule, it stands on the plan's page\. Refunds are issued by the TGP Fitness team; to ask for one, email support\.$/)).toBeTruthy();
  expect(r.getByTestId('plans-refund-support')).toBeTruthy();
  expect(r.queryByText(/refunds are handled by your coach/i)).toBeNull();
});

it('shows the plan terms and sells the renewing plan in the native PaymentSheet', async () => {
  const r = await render(<ClientPackagesScreen />);
  await waitFor(() => expect(r.getByTestId('buy-plan-pkg-monthly')).toBeTruthy());
  expect(r.getByTestId('plan-terms-pkg-monthly-renewal').props.children).toMatch(/Renews automatically/);
  expect(r.getByText('Subscribe for $99.00 a month')).toBeTruthy();
  expect(StyleSheet.flatten(r.getByText('Monthly coaching').props.style).fontFamily).toMatch(/^Cormorant/);
  expect(StyleSheet.flatten(r.getAllByText('$99.00 a month')[0].props.style).fontVariant).toEqual(['tabular-nums']);
  expect(StyleSheet.flatten(r.getByTestId('buy-plan-pkg-monthly').props.style).minHeight).toBe(44);

  await fireEvent.press(r.getByTestId('buy-plan-pkg-monthly'));
  await waitFor(() => expect(r.getByTestId('payment-success')).toBeTruthy());
  expect(mockPost.mock.calls[0][0]).toBe('/v1/checkout/subscription-intent');
  expect(mockInitPaymentSheet).toHaveBeenCalledWith(expect.objectContaining({ paymentIntentClientSecret: 'pi_plans_secret' }));
  expect(mockCreateCheckoutSession).not.toHaveBeenCalled();
  expect(mockNavigate).not.toHaveBeenCalledWith('BrandedCheckoutWebView', expect.anything());
});

it('Your plans: End my plan confirms, then cancels at period end through the #628 route', async () => {
  plans = [PLAN];
  const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation((_t, _b, buttons) => {
    const end = (buttons ?? []).find((b) => b.style === 'destructive');
    end?.onPress?.();
  });
  const r = await render(<ClientPackagesScreen />);
  await waitFor(() => expect(r.getByTestId('your-plan-purchase-1')).toBeTruthy());
  expect(r.getByText(/Next charge of \$99\.00 a month on November 2, 2026/)).toBeTruthy();
  await fireEvent.press(r.getByTestId('your-plan-end-purchase-1'));
  await waitFor(() =>
    expect(mockPost).toHaveBeenCalledWith('/v1/checkout/subscriptions/purchase-1/cancel', {}),
  );
  expect(alertSpy.mock.calls[0][1]).toBe(
    'Your plan stays active until November 2, 2026, and nothing more is charged after that. If a payment is overdue, ending it ends access now instead and cancels the unpaid charge.',
  );
  alertSpy.mockRestore();
});

it('MONEY-WALK: ending a plan whose payment failed reads the payment card above it again', async () => {
  plans = [{ ...PLAN, state: 'past_due' }];
  const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation((_t, _b, buttons) => {
    (buttons ?? []).find((b) => b.style === 'destructive')?.onPress?.();
  });
  const r = await render(<ClientPackagesScreen />);
  await waitFor(() => expect(r.getByTestId('your-plan-end-purchase-1')).toBeTruthy());
  expect(mockRefreshDunning).not.toHaveBeenCalled();
  await fireEvent.press(r.getByTestId('your-plan-end-purchase-1'));
  await waitFor(() => expect(mockRefreshDunning).toHaveBeenCalledTimes(1));
  alertSpy.mockRestore();
});

it('keeps Back, message-coach, coach-code and list retry paths reachable', async () => {
  jest.mocked(clientPaymentsApi.getPackages).mockResolvedValue({ ok: true, data: [] });
  jest.mocked(clientPaymentsApi.getPaymentStatus).mockResolvedValue({ ok: true, data: {
    state: 'none', purchase_id: null, package_id: null, package_name: null,
    current_period_end: null, trial_ends_at: null, dunning: null,
  } });
  const r = await render(<ClientPackagesScreen />);
  await waitFor(() => expect(r.getByLabelText('Message your coach')).toBeTruthy());
  await fireEvent.press(r.getByLabelText('Back'));
  expect(mockGoBack).toHaveBeenCalledTimes(1);
  await fireEvent.press(r.getByLabelText('Message your coach'));
  expect(mockNavigate).toHaveBeenCalledWith('Home', { screen: 'Messages' });
  mockNoCoach = true;
  await r.rerender(<ClientPackagesScreen />);
  await fireEvent.press(r.getByRole('button', { name: /join a coach/i }));
  expect(mockNavigate).toHaveBeenCalledWith('Home', { screen: 'Messages', params: { openCoachCode: true } });
  mockNoCoach = false;
  jest.mocked(clientPaymentsApi.getPackages).mockResolvedValue({
    ok: false, reason: 'error', message: 'Plans did not load.',
  });
  await r.unmount();
  const retry = await render(<ClientPackagesScreen />);
  const plain = "Your coach's plans could not load. Check your connection, then tap to try again.";
  await waitFor(() => expect(retry.getByText(plain)).toBeTruthy());
  expect(retry.queryByText(/Plans did not load/)).toBeNull();
  jest.mocked(clientPaymentsApi.getPackages).mockClear();
  await fireEvent.press(retry.getByText(plain));
  expect(clientPaymentsApi.getPackages).toHaveBeenCalled();
});

it('keeps current-plan inclusions and native card-update destinations', async () => {
  jest.mocked(clientPaymentsApi.getPaymentStatus).mockResolvedValue({ ok: true, data: {
    state: 'past_due', purchase_id: 'purchase-1', package_id: 'pkg-monthly', package_name: 'Monthly coaching',
    current_period_end: null, trial_ends_at: null,
    dunning: { summary: 'Payment needs attention.', update_card_url: null, grace_until: null },
  } });
  const r = await render(<ClientPackagesScreen />);
  await waitFor(() => expect(r.getByLabelText('Update card')).toBeTruthy());
  await fireEvent.press(r.getByLabelText('Update card'));
  expect(mockNavigate).toHaveBeenCalledWith('UpdateCard', { autostart: true });
  await waitFor(() => expect(r.getByTestId('view-deliverables-cta')).toBeTruthy());
  await fireEvent.press(r.getByTestId('view-deliverables-cta'));
  expect(mockNavigate).toHaveBeenCalledWith('Deliverables', {
    purchaseId: 'purchase-1', packageName: 'Monthly coaching',
  });
  expect(r.getByTestId('buy-plan-pkg-monthly').props.accessibilityState.disabled).toBe(true);
});

it('Your plans: a plan that already ended gets its own copy, never a generic error', async () => {
  plans = [PLAN];
  mockPost.mockImplementation(async () => {
    throw Object.assign(new Error('409'), {
      response: { status: 409, data: { code: 'PLAN_ALREADY_ENDED', error: 'PLAN_ALREADY_ENDED', message: 'x' }, headers: {} },
      config: { headers: {} },
    });
  });
  const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation((_t, _b, buttons) => {
    (buttons ?? []).find((b) => b.style === 'destructive')?.onPress?.();
  });
  const r = await render(<ClientPackagesScreen />);
  await waitFor(() => expect(r.getByTestId('your-plan-purchase-1')).toBeTruthy());
  await fireEvent.press(r.getByTestId('your-plan-end-purchase-1'));
  await waitFor(() => expect(r.getByTestId('your-plan-error')).toBeTruthy());
  expect(r.getByTestId('your-plan-error').props.children[0]).toBe(
    'This plan has already ended, so nothing changed and nothing more is charged. Choose a plan below to start again.',
  );
  alertSpy.mockRestore();
});

// STORE-1TO1 (owner #183-S1): every package includes 1:1 coaching with its coach. The plan page
// lists it first under "What's included", also for a package with no features of its own.
it('LS-1TO1: a failed coach-name read cannot sell a nameless Style C inclusion', async () => {
  mockBillingV2 = true;
  mockGet.mockImplementation(async (url: string) => {
    if (url === '/v1/clients/me/coach') throw new Error('Connection lost');
    if (url === '/v1/checkout/subscriptions') return { data: { plans: [] } };
    throw new Error(`Unexpected read ${url}`);
  });
  const r = await render(<ClientPackagesScreen />);
  await waitFor(() => expect(r.getByTestId('plan-offer-pkg-monthly-open')).toBeTruthy());
  await fireEvent.press(r.getByTestId('plan-offer-pkg-monthly-open'));
  expect(r.getByTestId('client-plan-one-to-one').props.children).toBe(
    '1:1 coaching with your coach',
  );
  // The approved W2 names the coach. A transient identity-read failure
  // must offer a retry or recover that name before allowing payment.
  await fireEvent.press(r.getByTestId('buy-plan-pkg-monthly'));
  expect(mockPost).not.toHaveBeenCalled();
  expect(mockInitPaymentSheet).not.toHaveBeenCalled();
});

it('Style C lists 1:1 coaching with the coach first under What\'s included, with or without features', async () => {
  mockBillingV2 = true;
  const original = await defaultPackages?.();
  if (!original?.ok) throw new Error('Expected available plans');
  jest.mocked(clientPaymentsApi.getPackages).mockResolvedValue({ ok: true, data: [{ ...original.data[0], features: ['Weekly call'] }] });
  const r = await render(<ClientPackagesScreen />);
  await waitFor(() => expect(r.getByTestId('plan-offer-pkg-monthly-open')).toBeTruthy());
  await fireEvent.press(r.getByTestId('plan-offer-pkg-monthly-open'));
  const page = pageOrder(r.getByTestId('client-plan-page'));
  const at = (text: string) => page.findIndex((entry) => entry === text);
  expect(r.getByTestId('client-plan-one-to-one').props.children).toBe('1:1 coaching with Coach Lee');
  const line = at('client-plan-one-to-one');
  expect(page[line + 1]).toBe('1:1 coaching with Coach Lee');
  expect(at("What's included")).toBeGreaterThan(-1);
  expect(at("What's included")).toBeLessThan(line);
  expect(line).toBeLessThan(at('Weekly call'));
  await r.unmount();
  jest.mocked(clientPaymentsApi.getPackages).mockResolvedValue({ ok: true, data: [{ ...original.data[0], features: [] }] });
  const bare = await render(<ClientPackagesScreen />);
  await waitFor(() => expect(bare.getByTestId('plan-offer-pkg-monthly-open')).toBeTruthy());
  await fireEvent.press(bare.getByTestId('plan-offer-pkg-monthly-open'));
  expect(within(bare.getByTestId('client-plan-page')).getByText("What's included")).toBeTruthy();
  expect(bare.getByTestId('client-plan-one-to-one').props.children).toBe('1:1 coaching with Coach Lee');
});

// LO-1TO1 B1 (lens test, failing at m#907 e26541d8): every current build has clientBillingV2 off
// (featureFlags default false; no eas.json profile sets it), so buyers see this list, not the Style C
// plan page. Each package must list 1:1 coaching with its coach before its own lines, with or
// without features.
it('LO-1TO1 B1: the list buyers see today lists 1:1 coaching with the coach first on each package', async () => {
  const original = await defaultPackages?.();
  if (!original?.ok) throw new Error('Expected available plans');
  jest.mocked(clientPaymentsApi.getPackages).mockResolvedValue({ ok: true, data: [{ ...original.data[0], features: ['Weekly call'] }] });
  const r = await render(<ClientPackagesScreen />);
  await waitFor(() => expect(r.getByTestId('buy-plan-pkg-monthly')).toBeTruthy());
  const page = pageOrder(r.getByTestId('client-packages-header').parent?.parent as unknown as PageNode);
  const card = page.slice(page.indexOf('Monthly coaching'));
  expect(card).toContain('1:1 coaching with Coach Lee');
  expect(card.indexOf('1:1 coaching with Coach Lee')).toBeLessThan(card.indexOf('Weekly call'));
  await r.unmount();
  jest.mocked(clientPaymentsApi.getPackages).mockResolvedValue({ ok: true, data: [{ ...original.data[0], features: [] }] });
  const bare = await render(<ClientPackagesScreen />);
  await waitFor(() => expect(bare.getByTestId('buy-plan-pkg-monthly')).toBeTruthy());
  const barePage = pageOrder(bare.getByTestId('client-packages-header').parent?.parent as unknown as PageNode);
  expect(barePage.slice(barePage.indexOf('Monthly coaching'))).toContain('1:1 coaching with Coach Lee');
});

// FR-1TO1 (agent 185) class-first: no buy path sells while the coach's name is unknown, on the list
// card (flag off) and on the Style C plan page (flag on); the retry recovers the name and the sale.
it.each([
  ['list card (flag off)', false],
  ['Style C plan page (flag on)', true],
])('FR-1TO1: %s blocks Buy until the coach name is read, then the retry recovers it', async (_path, v2) => {
  mockBillingV2 = v2;
  let fail = true;
  mockGet.mockImplementation(async (url: string) => {
    if (url === '/v1/clients/me/coach') {
      if (fail) throw new Error('Connection lost');
      return { data: { name: 'Coach Lee' } };
    }
    if (url === '/v1/checkout/subscriptions') return { data: { plans: [] } };
    throw new Error(`Unexpected read ${url}`);
  });
  const r = await render(<ClientPackagesScreen />);
  if (v2) {
    await waitFor(() => expect(r.getByTestId('plan-offer-pkg-monthly-open')).toBeTruthy());
    await fireEvent.press(r.getByTestId('plan-offer-pkg-monthly-open'));
  }
  await waitFor(() => expect(r.getByTestId('plan-coach-retry-pkg-monthly')).toBeTruthy());
  expect(r.getByText("Your coach's plans could not load. Check your connection, then tap to try again.")).toBeTruthy();
  expect(r.getByTestId('buy-plan-pkg-monthly').props.accessibilityState.disabled).toBe(true);
  await fireEvent.press(r.getByTestId('buy-plan-pkg-monthly'));
  expect(mockPost).not.toHaveBeenCalled();
  fail = false;
  await fireEvent.press(r.getByTestId('plan-coach-retry-pkg-monthly'));
  await waitFor(() => expect(r.getByTestId('buy-plan-pkg-monthly').props.accessibilityState.disabled).toBe(false));
  expect(r.queryByTestId('plan-coach-retry-pkg-monthly')).toBeNull();
  expect(r.getByTestId(v2 ? 'client-plan-one-to-one' : 'plan-one-to-one-pkg-monthly').props.children).toBe('1:1 coaching with Coach Lee');
});
