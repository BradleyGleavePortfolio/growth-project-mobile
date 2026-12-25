/**
 * LO seat, round 1 on growth-project-mobile#1234, point 11. The server sends PLAN_PAYMENT_OPEN also beside a plan that is
 * paused after a full refund or a dispute (growth-project-backend src/invite-grant/invite-grant.service.ts, unpaidPlanBeside,
 * and dunning-v2.service.ts, getClientStatus). The banner's words and "Update card" stand only when the phone's own payment
 * state says that a payment failed (OPERATOR NOTE on this pull request); else the line it had.
 */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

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
jest.mock('@react-navigation/native', () => {
  const ReactLib = jest.requireActual('react');
  return {
    useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true, getParent: () => ({ navigate: jest.fn() }) }),
    useFocusEffect: (cb: () => void | (() => void)) => ReactLib.useEffect(() => cb(), [cb]),
  };
});
const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock('../services/api', () => ({ __esModule: true, default: { get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a) } }));
jest.mock('../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'client-plans', role: 'student', coach_id: 'coach-1' }) }));
jest.mock('../storage/mmkv', () => ({
  ...jest.requireActual('../storage/mmkv'),
  prefsStorage: { getStringAsync: jest.fn(async () => null), set: jest.fn(async () => undefined) },
}));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));
jest.mock('@stripe/stripe-react-native', () => ({ initStripe: jest.fn(), initPaymentSheet: jest.fn(), presentPaymentSheet: jest.fn() }));
let mockDunning: object | null = null;
jest.mock('../entitlements/dunning/DunningLockoutProvider', () => ({ useDunning: () => mockDunning }));

import ClientPackagesScreen from '../screens/client/ClientPackagesScreen';
import { normalizeDunningStatus } from '../entitlements/dunning/dunningApi';

const WORDS = 'Your last payment did not go through. Update your card to keep access to your plan.';
/** GET /v1/checkout/dunning, as the server writes it; another plan of the client runs, so nothing is locked. */
const row = (over: object) => normalizeDunningStatus({ enabled: true, state: 'past_due', lock_waived: true, purchase_id: 'cp-plan', failed_at: '2026-12-20T08:00:00.000Z', coach_name: 'Lee', ...over });
const holds = (status: object | null) => ({ status, locked: false, refreshing: false, refresh: jest.fn(), updateCard: jest.fn(), endPlan: jest.fn(), messageCoach: jest.fn() });

beforeEach(() => {
  mockGet.mockImplementation(async (url: string) => {
    if (url === '/v1/clients/me/coach') return { data: { name: 'Coach Lee' } };
    if (url === '/v1/clients/me/coach/packages') return { data: { packages: [{ id: 'pkg-free', name: 'Welcome week', amount_cents: 0, currency: 'usd',
      billing_type: 'one_time', interval: null, interval_count: 1, trial_days: 0, description: null, features: [] }] } };
    if (url === '/v1/checkout/subscriptions') return { data: { plans: [] } };
    if (url === '/v1/checkout/purchases') return { data: { purchases: [] } };
    throw Object.assign(new Error('404'), { response: { status: 404, data: {} } });
  });
  mockPost.mockImplementation(async () => { throw Object.assign(new Error('409'), { response: { status: 409, headers: {},
    data: { code: 'PLAN_PAYMENT_OPEN', message: 'Nothing was added. A payment for the plan you hold is still open.', purchase_id: 'cp-plan' } } }); });
});

async function takeTheFreePlan() {
  const ui = await render(<ClientPackagesScreen />);
  if (mockBillingV2) await fireEvent.press(await ui.findByTestId('plan-offer-pkg-free-open'));
  await waitFor(() => expect(ui.getByTestId('buy-plan-pkg-free').props.accessibilityState).toMatchObject({ disabled: false }));
  await fireEvent.press(ui.getByTestId('buy-plan-pkg-free'));
  await waitFor(() => expect(ui.getByTestId('payment-error')).toBeTruthy());
  expect(mockPost).toHaveBeenCalledWith('/v1/packages/pkg-free/claim-free');
  return ui;
}

// Both ways the page is built, so the suite says the same whichever way the switch stands.
describe.each([['the list with buttons', false], ['the plan page', true]])('%s', (_place, v2) => {
  beforeEach(() => { mockBillingV2 = v2; });

  it.each<[string, () => object | null]>([
    ['is paused after a full refund', () => holds(row({ kind: 'refund', reason: 'refund_paused', billing_paused: true }))],
    ['is paused after a dispute', () => holds(row({ kind: 'dispute', reason: 'dispute_paused', billing_paused: true }))],
    ['has a state the phone has not read yet', () => holds(null)],
  ])('B1: the plan %s: nobody is told that a payment failed, or to update a card', async (_name, state) => {
    mockDunning = state();
    const ui = await takeTheFreePlan();
    expect(ui.queryByText(WORDS)).toBeNull();
    expect(ui.queryByTestId('payment-update-card')).toBeNull();
  });

  it('control: a payment failed: the words of the banner, and Update card', async () => {
    mockDunning = holds(row({ kind: 'payment', reason: 'payment_failed', amount_cents: 4900, currency: 'usd' }));
    const ui = await takeTheFreePlan();
    expect(ui.getByText(WORDS)).toBeTruthy();
    expect(ui.getByTestId('payment-update-card')).toBeTruthy();
  });
});
