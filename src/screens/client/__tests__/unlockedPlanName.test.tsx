/**
 * EDGES-C-M, fix round 1: bought from a coach's link, "See what unlocks" hands the plan's name on, so the green top of What
 * you unlocked has it from the first moment. (From the plans page: ClientPackagesScreen.namelessCoach, b6. From the web
 * checkout: purchaseUnpackScreen.)
 */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

jest.mock('../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, clientBillingV2: true, deliverables: true } };
});
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));
const mockPlan = {
  id: 'pkg-a', title: 'Strength Builder', description: 'Get strong.', priceCents: 9900, currency: 'usd', billingInterval: 'monthly', intervalCount: 1,
  trialDays: null, features: [], coach: { id: null, displayName: 'Coach Lee', bio: null, verified: true }, stripePublishableKey: null,
};
jest.mock('../../../api/packagesApi', () => ({ __esModule: true, publicPackagesApi: { getByShareToken: async () => ({ data: mockPlan }) } }));
const mockTerms = { package_id: 'pkg-a', package_name: 'Strength Builder', currency: 'usd', amount_cents: 9900, interval: 'month', interval_count: 1 };
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: {
    post: async () => ({ data: {
      mode: 'payment', client_secret: 'secret', ephemeral_key: 'ek', customer_id: 'cus', publishable_key: 'test-publishable', purchase_id: 'buy1', subscription_id: 'sub',
      status: 'incomplete', reused: false, plan: { ...mockTerms, first_charge_cents: 9900, one_time_cents: 0, trial_days: 0, trial_ends_at: null },
    } }),
    get: async (url: string) => (/me\/coach$/.test(url) ? { data: { name: 'Coach Lee' } }
      : { data: { ...mockTerms, purchase_id: 'buy1', state: 'active', entitlement_active: true, next_charge_at: '2026-11-02T12:00:00.000Z' } }),
  },
}));
const mockBought = {
  id: 'buy1', package_id: 'pkg-a', status: 'active', entitlement_active: true, created_at: '2026-10-02T12:00:00.000Z', access_expires_at: null,
  current_period_end: null, cancel_at_period_end: false, canceled_at: null, amount_cents: 9900, first_charge_cents: 9900, currency: 'usd', billing_type: 'recurring',
};
let mockPaid = false;
jest.mock('../../../api/clientPaymentsApi', () => ({
  clientPaymentsApi: {
    getPurchases: async () => ({ ok: true, data: mockPaid ? [mockBought] : [] }), getPackages: async () => ({ ok: true, data: [] }),
    getEntitlement: async () => ({ ok: true, data: { active: mockPaid } }),
  },
}));
jest.mock('@stripe/stripe-react-native', () => ({
  initStripe: async () => undefined, initPaymentSheet: async () => ({}), presentPaymentSheet: async () => { mockPaid = true; return {}; },
}));

import PackageCheckoutScreen from '../PackageCheckoutScreen';

it('bought from a coach\'s link: What you unlocked opens with the plan\'s name', async () => {
  const navigation = { navigate: jest.fn(), goBack: jest.fn() };
  const v = await render(<PackageCheckoutScreen navigation={navigation as never} route={{ params: { shareToken: 'abc-123_DEF' } } as never} />);
  await waitFor(() => expect(v.getByLabelText('Continue to payment')).toBeEnabled());
  await fireEvent.press(v.getByLabelText('Continue to payment'));
  await waitFor(() => expect(v.getByTestId('payment-see-unlocks')).toBeTruthy(), { timeout: 4000 });
  await fireEvent.press(v.getByTestId('payment-see-unlocks'));
  expect(navigation.navigate).toHaveBeenLastCalledWith('PurchaseUnpack', { purchaseId: 'buy1', packageName: 'Strength Builder' });
});
