// LO lens, round 2 on growth-project-mobile#1234: the free plan and the payment state, through every state it can be in.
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


const LINE = /its result is not confirmed yet/;
const LAYOUTS: [string, boolean][] = [['the list with buttons', false], ['the plan page', true]];
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
type Ui = Awaited<ReturnType<typeof takeTheFreePlan>>;
const neutral = (ui: Ui) => {
  expect(ui.queryByText(WORDS)).toBeNull();
  expect(ui.queryByTestId('payment-update-card')).toBeNull();
  expect(ui.getByTestId('payment-error').props.children).toMatch(LINE);
  expect(ui.getByTestId('payment-open-plan')).toBeTruthy();
};
/** The tap again, wherever the page stands after Update card (which closes the plan's page). */
const again = async (ui: Ui) => {
  if (mockBillingV2 && !ui.queryByTestId('buy-plan-pkg-free')) await fireEvent.press(await ui.findByTestId('plan-offer-pkg-free-open'));
  await waitFor(() => expect(ui.getByTestId('buy-plan-pkg-free').props.accessibilityState).toMatchObject({ disabled: false }));
  await fireEvent.press(ui.getByTestId('buy-plan-pkg-free'));
  await settle();
};
const toCardAndBack = async (ui: Ui, next: () => Promise<object>) => {
  await fireEvent.press(ui.getByTestId('payment-update-card'));
  state = next;
  await act(async () => { await readAgain(); });
  await act(async () => { mockBack(); await new Promise((r) => setTimeout(r, 20)); });
};

describe.each(LAYOUTS)('%s', (_name, v2) => {
  beforeEach(() => { mockBillingV2 = v2; });

  it('a failed payment beside a refunded plan: said while it is so; once paid only the refund is left, and the next tap asks for no card', async () => {
    state = async () => FAILED;
    const ui = await takeTheFreePlan();
    expect(ui.getByText(WORDS)).toBeTruthy();
    await toCardAndBack(ui, async () => REFUND);
    expect(ui.queryByText(WORDS)).toBeNull();
    expect(ui.queryByTestId('payment-update-card')).toBeNull();
    expect(ui.getByText('Your plan is paused after a full refund')).toBeTruthy();
    await again(ui);
    neutral(ui);
  });

  it('payments switched off on the server: the line of today', async () => {
    state = async () => ({ enabled: false, state: 'none', purchase_id: null });
    neutral(await takeTheFreePlan());
  });

  it('nothing owed by the phone\'s state, refused all the same: the line of today, and it stays', async () => {
    state = async () => PAID;
    const ui = await takeTheFreePlan();
    neutral(ui);
    await settle();
    await act(async () => { await readAgain(); });
    neutral(ui);
  });

  it('not read at the tap, read as failed a moment later: the banner says it, and the next tap has the way out', async () => {
    state = async () => { throw new Error('Network Error'); };
    const ui = await takeTheFreePlan();
    neutral(ui);
    state = async () => FAILED;
    await act(async () => { await readAgain(); });
    expect(ui.getByText('Your payment did not go through')).toBeTruthy();
    neutral(ui);
    await again(ui);
    expect(ui.getByText(WORDS)).toBeTruthy();
    expect(ui.getByTestId('payment-update-card')).toBeTruthy();
  });

  it('Update card and back without paying: the words and the button are still there', async () => {
    state = async () => FAILED;
    const ui = await takeTheFreePlan();
    await toCardAndBack(ui, async () => FAILED);
    expect(ui.getByText(WORDS)).toBeTruthy();
    expect(ui.getByTestId('payment-update-card')).toBeTruthy();
  });

  it('paid, but the state could not be read again: banner and notice go together, on the next good read', async () => {
    state = async () => FAILED;
    const ui = await takeTheFreePlan();
    await toCardAndBack(ui, async () => { throw new Error('Network Error'); });
    expect([!!ui.queryByText('Your payment did not go through'), !!ui.queryByText(WORDS)]).toEqual([true, true]);
    state = async () => PAID;
    await act(async () => { await readAgain(); });
    expect([!!ui.queryByText('Your payment did not go through'), !!ui.queryByText(WORDS)]).toEqual([false, false]);
  });

  it('paid: the free plan can be taken right after, and nothing old stands beside it', async () => {
    state = async () => FAILED;
    const ui = await takeTheFreePlan();
    await toCardAndBack(ui, async () => PAID);
    mockPost.mockResolvedValue({ data: { active: true } });
    await again(ui);
    expect(mockPost).toHaveBeenCalledTimes(2);
    expect(ui.queryByTestId('payment-error')).toBeNull();
    expect(ui.queryByText(WORDS)).toBeNull();
  });
});
