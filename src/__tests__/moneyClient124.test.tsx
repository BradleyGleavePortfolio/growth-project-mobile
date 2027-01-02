/**
 * MONEY-CLIENT-124 (agent 124): the client plans screen after a plan ends,
 * while it is ending, alongside another plan, and while a payment is overdue.
 *
 * B-MC-1 — failing before: getPaymentStatus() fell back to the newest
 * `canceled` purchase, so a plan that had ENDED (no access) stayed the
 * "Current plan": its card said "Renews <past date>" and its buy button was
 * disabled as "Current plan", so the client could never start it again.
 * B-MC-2 — failing before: a plan the client ended (cancel at period end)
 * still read "Renews <date>" under Current plan.
 * U-MC-3: another plan says the renewing one keeps charging alongside it.
 * U-MC-4: a past-due plan offers Update card on the plan itself.
 * U-MC-5: the plans screen has a back control (the More stack hides headers).
 * B-402-1 (Sol): after End my plan / Keep my plan succeeds, Current plan and
 * the second-plan notice follow the new state without a pull to refresh.
 * B-402-2 (Opus): the Ends date under Current plan is the billing-period end
 * (the date Your plans shows), not the padded access expiry.
 *
 * Real clientPaymentsApi and ClientPackagesScreen; only HTTP is mocked.
 */
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';

jest.mock('../theme/ThemeProvider', () => {
  const realTokens = jest.requireActual('../theme/tokens').default;
  return {
    useTheme: () => ({ tokens: realTokens, semanticColors: realTokens.lightTokens, colorScheme: 'light' }),
  };
});
jest.mock('../ui/skeletons/Skeleton', () => ({ SkeletonScreen: () => null }));
const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
let mockCanGoBack = false;
jest.mock('@react-navigation/native', () => {
  const ReactLib = jest.requireActual('react');
  return {
    useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack, canGoBack: () => mockCanGoBack }),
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
jest.mock('@stripe/stripe-react-native', () => ({
  initStripe: jest.fn(async () => undefined),
  initPaymentSheet: jest.fn(async () => ({})),
  presentPaymentSheet: jest.fn(async () => ({})),
}));

import ClientPackagesScreen, { currentPlanLine } from '../screens/client/ClientPackagesScreen';
import { clientPaymentsApi } from '../api/clientPaymentsApi';
import { featureFlags } from '../config/featureFlags';

const MONTHLY = {
  id: 'pkg-monthly', name: 'Monthly coaching', amount_cents: 4900, currency: 'usd',
  billing_type: 'recurring', interval: 'month', description: null, features: [],
};
const QUARTERLY = {
  id: 'pkg-quarterly', name: 'Quarterly coaching', amount_cents: 12900, currency: 'usd',
  billing_type: 'recurring', interval: 'month', interval_count: 3, description: null, features: [],
};

function purchase(over: Record<string, unknown>) {
  return {
    id: 'purchase-1', package_id: 'pkg-monthly', status: 'active', entitlement_active: true,
    access_expires_at: null, current_period_end: '2026-11-02T12:00:00.000Z', cancel_at_period_end: false,
    canceled_at: null, created_at: '2026-10-02T12:00:00.000Z', ...over,
  };
}

let purchases: unknown[] = [];
let plans: unknown[] = [];

// Pins EXPO_PUBLIC_FF_CLIENT_BILLING_V2 off: this file is the classic plans screen, not the Style C one.
jest.replaceProperty(featureFlags, 'clientBillingV2', false);

beforeEach(() => {
  jest.clearAllMocks();
  process.env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY = 'pk_test_build';
  purchases = [];
  plans = [];
  mockCanGoBack = false;
  mockGet.mockImplementation(async (url: string) => {
    if (url === '/v1/clients/me/coach') return { data: { name: 'Coach Lee' } };
    if (url === '/v1/clients/me/coach/packages') return { data: [MONTHLY, QUARTERLY] };
    if (url === '/v1/checkout/purchases') return { data: { purchases, next_cursor: null } };
    if (url === '/v1/checkout/subscriptions') return { data: { plans } };
    throw Object.assign(new Error('404'), { response: { status: 404, data: {} } });
  });
  mockPost.mockImplementation(async (url: string) => {
    throw new Error(`unexpected POST ${url}`);
  });
});

describe('B-MC-1: a plan that ended is not the current plan', () => {
  const ENDED = purchase({
    status: 'canceled', entitlement_active: false, current_period_end: '2026-09-02T12:00:00.000Z',
    canceled_at: '2026-09-02T12:00:00.000Z',
  });

  it('getPaymentStatus reports no current plan for a canceled purchase without access', async () => {
    purchases = [ENDED];
    const res = await clientPaymentsApi.getPaymentStatus();
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.state).toBe('none');
      expect(res.data.package_id).toBeNull();
      expect(res.data.package_name).toBeNull();
    }
  });

  it('the plans screen lets the client start the ended plan again', async () => {
    purchases = [ENDED];
    const r = await render(<ClientPackagesScreen />);
    await waitFor(() => expect(r.getByTestId('buy-plan-pkg-monthly')).toBeTruthy());
    expect(r.queryAllByText('Current plan')).toHaveLength(0);
    expect(r.queryByTestId('current-plan-line')).toBeNull();
    expect(r.getByTestId('buy-plan-pkg-monthly').props.accessibilityState).toEqual(
      expect.objectContaining({ disabled: false }),
    );
    expect(r.getByTestId('plan-terms-pkg-monthly-renewal')).toBeTruthy();
  });

  it('a live plan stays current, and an older ended row does not override it', async () => {
    purchases = [purchase({}), { ...ENDED, id: 'purchase-0', package_id: 'pkg-quarterly' }];
    const r = await render(<ClientPackagesScreen />);
    await waitFor(() => expect(r.getByTestId('current-plan-line')).toBeTruthy());
    expect(r.getByTestId('current-plan-line').props.children).toBe('Renews Nov 2, 2026');
    expect(r.getByTestId('buy-plan-pkg-monthly').props.accessibilityState).toEqual(
      expect.objectContaining({ disabled: true }),
    );
    expect(r.getByTestId('buy-plan-pkg-quarterly').props.accessibilityState).toEqual(
      expect.objectContaining({ disabled: false }),
    );
  });
});

// A real paid recurring row: access_expires_at = current_period_end + 24 h.
const PERIOD_END = '2030-11-02T12:00:00.000Z';
const ACCESS_PAD = '2030-11-03T12:00:00.000Z';
const livePlan = (ending: boolean) => ({
  purchase_id: 'purchase-1', package_id: 'pkg-monthly', package_name: 'Monthly coaching',
  state: 'active', entitlement_active: true, amount_cents: 4900, currency: 'usd',
  interval: 'month', interval_count: 1, next_charge_at: ending ? null : PERIOD_END,
  cancel_at_period_end: ending, access_ends_at: ending ? PERIOD_END : null,
  can_cancel: !ending, can_resume: ending,
});
const paidRow = (ending: boolean) =>
  purchase({ cancel_at_period_end: ending, current_period_end: PERIOD_END, access_expires_at: ACCESS_PAD });

describe('B-MC-2: an ending plan never says Renews', () => {
  it('cancel at period end reads "Ends <date>. Nothing more is charged."', async () => {
    purchases = [paidRow(true)];
    plans = [livePlan(true)];
    const r = await render(<ClientPackagesScreen />);
    await waitFor(() => expect(r.getByTestId('your-plan-line-purchase-1').props.children).toContain(
      'November 2, 2030',
    ));
    // FW-MONEY-128 U-7: the plan shows once, in Your plans.
    expect(r.queryByTestId('current-plan-line')).toBeNull();
    // B-402-2: where the Current plan card shows (Your plans did not load), it
    // gives the period end, the same day Your plans shows, not the padded expiry.
    const st = await clientPaymentsApi.getPaymentStatus();
    expect(st.ok && currentPlanLine(st.data)).toBe('Ends Nov 2, 2030. Nothing more is charged.');
    expect(st.ok && currentPlanLine({ ...st.data, cancel_at_period_end: false, billing_paused: true })).toBe('Billing is paused. Nothing is charged.');
    // It will not renew, so no "keeps renewing" notice on the other plan.
    expect(r.queryByTestId('plan-second-pkg-quarterly')).toBeNull();
  });
});

describe('U-MC-3: a second plan does not replace a renewing one', () => {
  it('another plan says the current one keeps renewing alongside it', async () => {
    purchases = [purchase({})];
    const r = await render(<ClientPackagesScreen />);
    await waitFor(() => expect(r.getByTestId('plan-second-pkg-quarterly')).toBeTruthy());
    expect(r.getByTestId('plan-second-pkg-quarterly').props.children).toBe(
      'Monthly coaching keeps renewing alongside this plan. To switch, end Monthly coaching in Your plans first.',
    );
    expect(r.queryByTestId('plan-second-pkg-monthly')).toBeNull();
  });
});

describe('U-MC-4: a past-due plan offers Update card on the plan', () => {
  it('Your plans shows Update card and opens the native card screen', async () => {
    purchases = [purchase({ status: 'past_due' })];
    plans = [
      {
        purchase_id: 'purchase-1', package_id: 'pkg-monthly', package_name: 'Monthly coaching', state: 'past_due',
        entitlement_active: true, amount_cents: 4900, currency: 'usd', interval: 'month', interval_count: 1,
        next_charge_at: null, cancel_at_period_end: false, access_ends_at: null, can_cancel: true, can_resume: false,
      },
    ];
    const r = await render(<ClientPackagesScreen />);
    await waitFor(() => expect(r.getByTestId('your-plan-update-card-purchase-1')).toBeTruthy());
    expect(r.getByTestId('your-plan-line-purchase-1').props.children).toBe(
      'The last payment did not go through. To keep this plan, choose Update card. To end it now, choose End my plan.',
    );
    // FW-MONEY-128 U-7: the past-due plan shows once, in Your plans.
    expect(r.queryByTestId('current-plan-line')).toBeNull();
    await fireEvent.press(r.getByTestId('your-plan-update-card-purchase-1'));
    expect(mockNavigate).toHaveBeenCalledWith('UpdateCard', { autostart: true });
  });
});

describe('U-MC-5: the plans screen has a back control', () => {
  it('shows Back when there is a screen to return to', async () => {
    mockCanGoBack = true;
    const r = await render(<ClientPackagesScreen />);
    await waitFor(() => expect(r.getByTestId('client-packages-back')).toBeTruthy());
    await fireEvent.press(r.getByTestId('client-packages-back'));
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it('shows no Back when opened from another tab with nothing beneath', async () => {
    const r = await render(<ClientPackagesScreen />);
    await waitFor(() => expect(r.getByTestId('client-packages-header')).toBeTruthy());
    expect(r.queryByTestId('client-packages-back')).toBeNull();
  });
});

describe('B-402-1: End my plan / Keep my plan update the charge summary', () => {
  it('after End my plan succeeds, the plan says it will not renew and the other plan has no renewing notice', async () => {
    purchases = [paidRow(false)];
    plans = [livePlan(false)];
    mockPost.mockImplementation(async (url: string) => {
      if (url === '/v1/checkout/subscriptions/purchase-1/cancel') {
        purchases = [paidRow(true)];
        plans = [livePlan(true)];
        return { data: {
          purchase_id: 'purchase-1', outcome: 'scheduled', access_ends_at: PERIOD_END,
          voided_invoice_count: 0, voided_amount_cents: 0, currency: 'usd', paid_period_kept: false,
        } };
      }
      throw new Error(`unexpected POST ${url}`);
    });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    try {
      const r = await render(<ClientPackagesScreen />);
      await waitFor(() => expect(r.getByTestId('your-plan-end-purchase-1')).toBeTruthy());
      // FW-MONEY-128 U-7: the renewing plan shows once, in Your plans.
      expect(r.queryByTestId('current-plan-card')).toBeNull();
      expect(r.getByTestId('plan-second-pkg-quarterly')).toBeTruthy();
      await fireEvent.press(r.getByTestId('your-plan-end-purchase-1'));
      const confirm = alert.mock.calls[0][2]?.find((b) => b.style === 'destructive');
      expect(confirm?.onPress).toBeTruthy();
      await act(async () => { confirm?.onPress?.(); });
      await waitFor(() => expect(r.getByTestId('your-plan-line-purchase-1').props.children).toContain('will not renew'));
      await waitFor(() => expect(r.queryByTestId('plan-second-pkg-quarterly')).toBeNull());
      expect(r.queryByTestId('current-plan-card')).toBeNull();
      // The cancel receipt in Your plans survives the summary refresh.
      expect(r.getByTestId('your-plan-line-purchase-1').props.children).toContain('will not renew');
    } finally {
      alert.mockRestore();
    }
  });

  it('after Keep my plan succeeds, the plan renews again and the other plan shows the renewing notice', async () => {
    purchases = [paidRow(true)];
    plans = [livePlan(true)];
    mockPost.mockImplementation(async (url: string) => {
      if (url === '/v1/checkout/subscriptions/purchase-1/resume') {
        purchases = [paidRow(false)];
        plans = [livePlan(false)];
        return { data: livePlan(false) };
      }
      throw new Error(`unexpected POST ${url}`);
    });
    const r = await render(<ClientPackagesScreen />);
    await waitFor(() => expect(r.getByTestId('your-plan-keep-purchase-1')).toBeTruthy());
    expect(r.queryByTestId('current-plan-card')).toBeNull();
    expect(r.queryByTestId('plan-second-pkg-quarterly')).toBeNull();
    await fireEvent.press(r.getByTestId('your-plan-keep-purchase-1'));
    await waitFor(() => expect(r.getByTestId('your-plan-line-purchase-1').props.children).toContain('Next charge of'));
    await waitFor(() => expect(r.getByTestId('plan-second-pkg-quarterly')).toBeTruthy());
    expect(r.queryByTestId('current-plan-card')).toBeNull();
  });
});
