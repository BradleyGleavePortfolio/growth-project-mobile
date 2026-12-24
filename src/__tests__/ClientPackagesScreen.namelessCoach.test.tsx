/**
 * BUY-NONAME-M: a client can buy a plan from a coach who has no saved name.
 *
 * GET /v1/clients/me/coach always answers `name` as text (backend packages.controller.ts coachProfile; User.name is
 * never null), and the text can be empty: the server stops saving an email address as a name (backend
 * NAME-SOURCE-BE). An empty name used to count as a failed read, so every Buy was off and the retry read the same
 * empty name again. Now an answered read with no usable name (empty, spaces, an address) sells, in the words the app
 * already has for a coach it cannot name. A read that FAILED still sells nothing (FR-1TO1, LS B1): the last
 * describe holds that rule for every way a read can fail, and passes before and after the fix.
 *
 * House pattern (ClientPackagesScreen.checkAgainLock.test.tsx): the network and Stripe's native module are mocked;
 * the real screen, purchase hook, feedback, success moment and unpack screen run.
 */
import React from 'react';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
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
    get: () => ({ ...actual.featureFlags, deliverables: true, clientBillingV2: mockBillingV2 }),
  });
});
jest.mock('../hooks/useCoachlessClient', () => ({ useCoachlessClient: () => false }));
const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => {
  const ReactLib = jest.requireActual('react');
  return {
    useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn(), canGoBack: () => true,
      getParent: () => ({ navigate: mockNavigate }) }),
    useRoute: () => ({ params: { purchaseId: 'purchase-pkg-a', packageName: 'Strength 12 weeks' } }),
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
    getEntitlement: jest.fn(async () => ({ ok: true, data: { active: true } })),
    getPurchases: (...a: unknown[]) => mockGetPurchases(...a),
    getPurchaseDrops: jest.fn(async () => ({ ok: true, data: [] })),
  },
}));
const mockPresent = jest.fn();
jest.mock('@stripe/stripe-react-native', () => ({
  initStripe: jest.fn(async () => undefined),
  initPaymentSheet: jest.fn(async () => ({})),
  presentPaymentSheet: (...a: unknown[]) => mockPresent(...a),
}));
// The real purchase hook with zero waits between its reads.
jest.mock('../hooks/usePackagePurchase', () => {
  const actual = jest.requireActual('../hooks/usePackagePurchase');
  return {
    ...actual,
    usePackagePurchase: (opts: Record<string, unknown>) =>
      actual.usePackagePurchase({ ...opts, planPollDelaysMs: [0], entitlementPollDelaysMs: [0], recheckDelaysMs: [0] }),
  };
});

import ClientPackagesScreen from '../screens/client/ClientPackagesScreen';
import PurchaseUnpackScreen from '../screens/client/PurchaseUnpackScreen';

const RAW = { id: 'pkg-a', name: 'Strength 12 weeks', amount_cents: 14900, billing_type: 'one_time', interval: null };
const PLAN = {
  id: RAW.id, name: RAW.name, description: 'Three sessions a week.', price: 149, currency: 'usd',
  type: 'one_time', interval: null, trial_days: null, features: ['Weekly call'],
  purchasable: purchasableFromCoachPackage({ ...RAW, currency: 'usd', description: null }),
};
const PAID_ROW = {
  id: 'purchase-pkg-a', package_id: 'pkg-a', status: 'paid', entitlement_active: true,
  created_at: '2026-12-22T12:00:00.000Z', access_expires_at: null, current_period_end: null,
  cancel_at_period_end: false, canceled_at: null, amount_cents: 14900, currency: 'usd',
  billing_type: 'one_time', first_charge_cents: 14900,
};
const LABEL = '1:1 coaching with your coach';
const LOAD_ERROR = "Your coach's plans could not load. Check your connection, then tap to try again.";
/** An initial drawn alone (a seal). An icon's glyph is not a letter. */
const ONE_LETTER = /^\p{L}$/u;
const coachAnswer = (name: unknown) => ({ data: { id: 'coach-1', name, avatar_url: null } });

/** Answers GET /v1/clients/me/coach; each test sets it. */
let mockCoach: () => Promise<unknown>;

beforeEach(() => {
  jest.clearAllMocks();
  mockBillingV2 = false;
  mockPackages = [PLAN];
  mockCoach = async () => coachAnswer('Coach Lee');
  mockGet.mockImplementation(async (url: string) => {
    if (url === '/v1/clients/me/coach') return mockCoach();
    if (url === '/v1/checkout/subscriptions') return { data: { plans: [] } };
    throw Object.assign(new Error('404'), { response: { status: 404, data: {} } });
  });
  mockPost.mockImplementation(async (url: string) => {
    if (url === '/v1/checkout/payment-intent') {
      return { data: {
        client_secret: 'pi_pkg-a_secret', ephemeral_key: 'ek_plans', customer_id: 'cus_plans',
        publishable_key: 'test-publishable',
      } };
    }
    throw new Error(`unexpected POST ${url}`);
  });
  mockPresent.mockResolvedValue({});
  mockGetPurchases.mockResolvedValue({ ok: true, data: [PAID_ROW] });
});

type Screen = Awaited<ReturnType<typeof render>>;
const buyButton = (r: Screen) => r.getByTestId('buy-plan-pkg-a');
const intents = () => mockPost.mock.calls.filter(([url]) => url === '/v1/checkout/payment-intent');

/** The Plans screen; with the Style C layout, the plan's own page (its Buy sits there). */
async function openPlan(v2: boolean): Promise<Screen> {
  mockBillingV2 = v2;
  const r = await render(<ClientPackagesScreen />);
  if (v2) {
    await waitFor(() => expect(r.getByTestId('plan-offer-pkg-a-open')).toBeTruthy());
    await fireEvent.press(r.getByTestId('plan-offer-pkg-a-open'));
    await waitFor(() => expect(r.getByTestId('client-plan-page')).toBeTruthy());
  } else {
    await waitFor(() => expect(buyButton(r)).toBeTruthy());
  }
  return r;
}

/** No part of a saved address is drawn or spoken anywhere on the screen. */
function expectNoAddress(r: Screen) {
  expect(r.queryAllByText(/@|example/, { includeHiddenElements: true })).toHaveLength(0);
  expect(r.queryAllByLabelText(/@|example/, { includeHiddenElements: true })).toHaveLength(0);
}

/** Buy is off for touch and for assistive tech, and a press starts nothing. */
async function expectHeld(r: Screen) {
  expect(buyButton(r)).toBeDisabled();
  expect(buyButton(r).props.accessibilityState.disabled).toBe(true);
  await fireEvent.press(buyButton(r));
  expect(mockPost).not.toHaveBeenCalled();
  expect(mockPresent).not.toHaveBeenCalled();
}

const LAYOUTS: [string, boolean][] = [
  ['the list buyers see today (flag off)', false],
  ['the Style C plan page (flag on)', true],
];
const NAMELESS: [string, string][] = [
  ['an empty name', ''],
  ['a name of spaces', '   '],
  ['a name that is an address', 'sam.carter@example.com'],
];

describe.each(LAYOUTS)('BUY-NONAME-M on %s: a coach we know but cannot name', (_layout, v2) => {
  it.each(NAMELESS)('b1 %s: Buy is on, no load error shows, and a tap pays', async (_what, name) => {
    mockCoach = async () => coachAnswer(name);
    const r = await openPlan(v2);
    await waitFor(() => expect(buyButton(r)).toBeEnabled());
    expect(buyButton(r).props.accessibilityState.disabled).toBe(false);
    expect(r.queryByTestId('plan-coach-retry-pkg-a')).toBeNull();
    expect(r.queryByText(LOAD_ERROR)).toBeNull();
    await fireEvent.press(buyButton(r));
    await waitFor(() => expect(mockPresent).toHaveBeenCalledTimes(1));
    expect(intents()).toHaveLength(1);
    await waitFor(() => expect(r.getByTestId('payment-success')).toBeTruthy());
  });

  it.each(NAMELESS)('b2 %s: every line reads "your coach", with no address, initial or "From"', async (_what, name) => {
    mockCoach = async () => coachAnswer(name);
    const r = await openPlan(v2);
    await waitFor(() => expect(buyButton(r)).toBeEnabled());
    // The screen's title and the first "What's included" line (on the plan page too).
    expect(r.getAllByText(LABEL, { includeHiddenElements: true })).toHaveLength(2);
    expect(r.getByTestId(v2 ? 'client-plan-one-to-one' : 'plan-one-to-one-pkg-a').props.children).toBe(LABEL);
    expect(r.getAllByText('Three sessions a week.', { includeHiddenElements: true }).length).toBeGreaterThan(0);
    expect(r.queryAllByText(/^From/, { includeHiddenElements: true })).toHaveLength(0);
    expect(r.queryAllByTestId('coach-mark', { includeHiddenElements: true })).toHaveLength(0);
    expect(r.queryAllByText(ONE_LETTER, { includeHiddenElements: true })).toHaveLength(0);
    expectNoAddress(r);
  });

  it('b3 Try again after a failed read that then answers an empty name: the error goes and Buy is on', async () => {
    let fail = true;
    mockCoach = async () => {
      if (fail) throw new Error('Connection lost');
      return coachAnswer('');
    };
    const r = await openPlan(v2);
    await waitFor(() => expect(r.getByTestId('plan-coach-retry-pkg-a')).toBeTruthy());
    await expectHeld(r);
    fail = false;
    await fireEvent.press(r.getByTestId('plan-coach-retry-pkg-a'));
    await waitFor(() => expect(buyButton(r)).toBeEnabled());
    expect(r.queryByTestId('plan-coach-retry-pkg-a')).toBeNull();
  });

  it('b4 while the read is still out, Buy is off with no error; an empty name then turns it on', async () => {
    let answer!: (value: unknown) => void;
    mockCoach = () => new Promise((resolve) => { answer = resolve; });
    const r = await openPlan(v2);
    await expectHeld(r);
    expect(r.queryByText(LOAD_ERROR)).toBeNull();
    await act(async () => { answer(coachAnswer('')); });
    await waitFor(() => expect(buyButton(r)).toBeEnabled());
    expect(r.queryByText(LOAD_ERROR)).toBeNull();
  });

  it('b5 control: a real name sells and is drawn as before, trimmed', async () => {
    mockCoach = async () => coachAnswer(' Coach Lee ');
    const r = await openPlan(v2);
    await waitFor(() => expect(buyButton(r)).toBeEnabled());
    expect(r.getAllByText('1:1 coaching with Coach Lee', { includeHiddenElements: true })).toHaveLength(2);
    expect(r.queryAllByText(LABEL, { includeHiddenElements: true })).toHaveLength(0);
    if (v2) {
      expect(within(r.getByTestId('client-plan-page')).getByText('From Coach Lee')).toBeTruthy();
      expect(r.getAllByTestId('coach-mark', { includeHiddenElements: true })).toHaveLength(2);
    }
  });
});

describe('BUY-NONAME-M after the tap: the success moment and what unlocks', () => {
  it.each(NAMELESS)('b6 %s: the Style C success shows the check seal, both actions, and no letter', async (_what, name) => {
    mockCoach = async () => coachAnswer(name);
    const r = await openPlan(true);
    await waitFor(() => expect(buyButton(r)).toBeEnabled());
    await fireEvent.press(buyButton(r));
    await waitFor(() => expect(r.getByTestId('payment-success-receipt')).toBeTruthy());
    await waitFor(() => expect(r.getByTestId('payment-see-unlocks')).toBeTruthy());
    expect(r.getByTestId('payment-continue')).toBeTruthy();
    const success = r.getByTestId('payment-success');
    expect(within(success).getByTestId('coach-mark', { includeHiddenElements: true })).toBeTruthy();
    expect(within(success).queryAllByText(ONE_LETTER, { includeHiddenElements: true })).toHaveLength(0);
    expectNoAddress(r);
    await fireEvent.press(r.getByTestId('payment-see-unlocks'));
    // EDGES-C-M: the plan's name goes along, so the page that opens names it from the first moment.
    expect(mockNavigate).toHaveBeenCalledWith('PurchaseUnpack', { purchaseId: 'purchase-pkg-a', packageName: 'Strength 12 weeks' });
  });

  it.each(NAMELESS)('b7 %s: the unpack screen uses its own words for no name', async (_what, name) => {
    mockBillingV2 = true;
    mockCoach = async () => coachAnswer(name);
    const r = await render(<PurchaseUnpackScreen />);
    await waitFor(() => expect(r.getByTestId('purchase-unpack-empty')).toBeTruthy());
    expect(r.getByText('Items appear here when they are released.')).toBeTruthy();
    expect(r.getByTestId('coach-mark', { includeHiddenElements: true })).toBeTruthy();
    expect(r.queryAllByText(ONE_LETTER, { includeHiddenElements: true })).toHaveLength(0);
    expectNoAddress(r);
  });

  it('b8 control: a real name keeps its initial on the success seal and its line on the unpack screen', async () => {
    const plans = await openPlan(true);
    await waitFor(() => expect(buyButton(plans)).toBeEnabled());
    await fireEvent.press(buyButton(plans));
    await waitFor(() => expect(plans.getByTestId('payment-success')).toBeTruthy());
    await waitFor(() => expect(within(plans.getByTestId('payment-success'))
      .getByText('C', { includeHiddenElements: true })).toBeTruthy());
    await plans.unmount();
    const unpack = await render(<PurchaseUnpackScreen />);
    await waitFor(() => expect(unpack.getByText('Items appear here when Coach Lee releases them.')).toBeTruthy());
  });
});

// FR-1TO1 (LS B1), kept exactly: a read that failed is not a nameless coach.
const FAILED: [string, () => Promise<unknown>][] = [
  ['no connection', async () => { throw new Error('Network Error'); }],
  ['a 500', async () => { throw Object.assign(new Error('500'), { response: { status: 500, data: { name: '' } } }); }],
  ['a 404 (no coach assigned)', async () => { throw Object.assign(new Error('404'), { response: { status: 404, data: {} } }); }],
  ['a web page instead of an answer', async () => ({ data: '<html><body>Sign in to this network</body></html>' })],
  ['no body', async () => ({ data: null })],
  ['an empty body', async () => ({ data: '' })],
  ['a body with no name', async () => ({ data: {} })],
  ['a name that is not text (null)', async () => coachAnswer(null)],
  ['a name that is not text (a number)', async () => coachAnswer(7)],
  ['a list', async () => ({ data: [] })],
  ['no answer at all', async () => undefined],
];
describe.each(LAYOUTS)('BUY-NONAME-M on %s: a failed read still sells nothing (FR-1TO1)', (_layout, v2) => {
  it.each(FAILED)('f1 %s: the error with its retry shows and Buy stays off', async (_what, answer) => {
    mockCoach = answer;
    const r = await openPlan(v2);
    await waitFor(() => expect(r.getByTestId('plan-coach-retry-pkg-a')).toBeTruthy());
    expect(r.getByText(LOAD_ERROR)).toBeTruthy();
    await expectHeld(r);
    // The retry reads again; a second failure keeps the error and the lock.
    const reads = () => mockGet.mock.calls.filter(([url]) => url === '/v1/clients/me/coach').length;
    const before = reads();
    await fireEvent.press(r.getByTestId('plan-coach-retry-pkg-a'));
    await waitFor(() => expect(reads()).toBe(before + 1));
    await waitFor(() => expect(r.getByTestId('plan-coach-retry-pkg-a')).toBeTruthy());
    await expectHeld(r);
  });
});
