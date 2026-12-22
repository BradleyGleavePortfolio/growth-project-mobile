/**
 * PLANS-REREAD-M (both reviews of growth-project-mobile#1116): a package paid on
 * another device must not be bought a second time from a page that is already open.
 *
 * After 409 PAYMENT_CHECKOUT_CLOSED the page reads again. Until that read has
 * answered well, Buy is off; a failed read keeps the page and the notice and
 * offers the page's own way to try again; an older answer never wins. A page left
 * open reads again when the app comes back to the front.
 *
 * The real pages, purchase hook and API readers run; only the network, the share
 * link's package reader, Stripe, storage, theme and Sentry are stand-ins.
 */
import React from 'react';
import { AppState } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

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
let mockFocusAgain: (() => void) | null = null;
let mockLeave: (() => void) | null = null;
jest.mock('@react-navigation/native', () => {
  const ReactLib = jest.requireActual('react');
  return {
    useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true,
      getParent: () => ({ navigate: jest.fn() }) }),
    useFocusEffect: (cb: () => void | (() => void)) => ReactLib.useEffect(() => {
      let end = cb();
      const leave = mockLeave;
      const again = mockFocusAgain;
      mockLeave = () => { leave?.(); if (typeof end === 'function') end(); end = undefined; };
      mockFocusAgain = () => { again?.(); end = cb(); };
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
jest.mock('../api/packagesApi', () => ({
  ...jest.requireActual('../api/packagesApi'),
  publicPackagesApi: {
    getByShareToken: (token: string) => mockGet(`/v1/packages/public/join/${token}`),
  },
}));
jest.mock('../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ id: 'client-plans', role: 'student', coach_id: 'coach-1' }),
}));
jest.mock('../storage/mmkv', () => ({
  ...jest.requireActual('../storage/mmkv'),
  prefsStorage: { getStringAsync: jest.fn(async () => null), set: jest.fn(async () => undefined) },
}));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));
const mockPresent = jest.fn();
jest.mock('@stripe/stripe-react-native', () => ({
  initStripe: jest.fn(async () => undefined),
  initPaymentSheet: jest.fn(async () => ({})),
  presentPaymentSheet: () => mockPresent(),
}));

import ClientPackagesScreen from '../screens/client/ClientPackagesScreen';
import PackageCheckoutScreen from '../screens/client/PackageCheckoutScreen';
import PackageSelectionSheet from '../components/PackageSelectionSheet';
import { PACKAGE_PAYMENT_COPY } from '../lib/packagePayment';
import { PLANS_LOAD_ERROR } from '../constants/packageCoachingCopy';
import { authEvents } from '../utils/authEvents';

const RAW_PACKAGE = {
  id: 'pkg-once', name: 'Twelve-week program', amount_cents: 29900, currency: 'usd',
  billing_type: 'one_time', interval: null, interval_count: 1, trial_days: 0, description: null, features: [],
};
/** The same package as the share link's reader (publicPackagesApi) hands it to the page. */
const PUBLIC_PACKAGE = {
  id: 'pkg-once', title: 'Twelve-week program', description: null, priceCents: 29900, currency: 'usd',
  billingInterval: 'one_time', intervalCount: 1, trialDays: null, features: [], stripePublishableKey: null,
  coach: { id: null, displayName: 'Coach Lee', avatarUrl: null, bio: null, verified: true },
};
/** The purchase made on the other device, as GET /v1/checkout/purchases lists it. */
const BOUGHT = {
  id: 'purchase-other-device', package_id: 'pkg-once', amount_cents: 29900, currency: 'usd', status: 'paid',
  entitlement_active: true, access_expires_at: null, current_period_end: null, cancel_at_period_end: false,
  canceled_at: null, created_at: '2026-12-22T08:00:00.000Z', billing_type: 'one_time', first_charge_cents: 29900,
};
const INTENT = {
  client_secret: 'test-payment-secret', ephemeral_key: 'test-ephemeral', customer_id: 'test-customer',
  publishable_key: 'test-publishable', payment_intent_id: 'test-intent',
};

type Held = { answer: (rows: unknown[]) => void; fail: () => void };
let purchases: unknown[] = [];
let holding = false;
let held: Held[] = [];
/** '' = all reads work; 'purchases' = only that read fails; 'all' = no network. */
let down: '' | 'purchases' | 'all' = '';
const noNetwork = () => new Error('Network Error');
const refuse = (code: string) => {
  throw Object.assign(new Error('Request failed with status code 409'), {
    response: { status: 409, data: { error: code, message: 'x' }, headers: {} },
  });
};

let toFrontHandlers: ((s: string) => void)[] = [];
let clock = 0;
let spies: { mockRestore: () => void }[] = [];
beforeEach(() => {
  jest.clearAllMocks();
  mockBillingV2 = false;
  mockFocusAgain = null;
  mockLeave = null;
  purchases = [];
  holding = false;
  held = [];
  down = '';
  toFrontHandlers = [];
  clock = Date.parse('2026-12-22T09:00:00.000Z');
  spies = [
    jest.spyOn(Date, 'now').mockImplementation(() => clock),
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((_type: string, handler: (s: string) => void) => {
      toFrontHandlers.push(handler);
      return { remove: () => { toFrontHandlers = toFrontHandlers.filter((h) => h !== handler); } };
    }) as never),
  ];
  mockPresent.mockResolvedValue({ error: { code: 'Canceled' } });
  mockGet.mockImplementation(async (url: string) => {
    if (down === 'all') throw noNetwork();
    if (url === '/v1/clients/me/coach') return { data: { name: 'Coach Lee' } };
    if (url === '/v1/clients/me/coach/packages') return { data: { packages: [RAW_PACKAGE] } };
    if (url.startsWith('/v1/packages/public/join/')) return { data: PUBLIC_PACKAGE };
    if (url === '/v1/checkout/subscriptions') return { data: { plans: [] } };
    if (url === '/v1/checkout/purchases') {
      if (down === 'purchases') throw noNetwork();
      if (!holding) return { data: { purchases } };
      return new Promise((resolve, reject) => {
        held.push({ answer: (rows) => resolve({ data: { purchases: rows } }), fail: () => reject(noNetwork()) });
      });
    }
    throw Object.assign(new Error('404'), { response: { status: 404, data: {} } });
  });
  mockPost.mockImplementation(async () => refuse('PAYMENT_CHECKOUT_CLOSED'));
});
afterEach(() => spies.forEach((spy) => spy.mockRestore()));

type UI = Awaited<ReturnType<typeof render>>;
interface Surface {
  name: string;
  open: () => Promise<UI>;
  buy: (ui: UI) => { props: Record<string, never> } & Parameters<typeof fireEvent.press>[0];
  retry: (ui: UI) => ReturnType<UI['queryByTestId']>;
}
const plansSurface = (name: string, v2: boolean): Surface => ({
  name,
  open: async () => {
    mockBillingV2 = v2;
    const ui = await render(<ClientPackagesScreen />);
    if (v2) await fireEvent.press(await ui.findByTestId('plan-offer-pkg-once-open'));
    return ui;
  },
  buy: (ui) => ui.getByTestId('buy-plan-pkg-once') as never,
  retry: (ui) => ui.queryByTestId('plans-reread-retry'),
});
const SURFACES: Surface[] = [
  plansSurface('the list with buy buttons', false),
  plansSurface('the plan page', true),
  {
    name: 'the share link page',
    open: () => render(
      <PackageCheckoutScreen navigation={{ navigate: jest.fn(), goBack: jest.fn() } as never}
        route={{ params: { shareToken: 'abc-123_DEF' } } as never} />,
    ),
    buy: (ui) => ui.getByLabelText(/^(Continue to payment|Current plan)$/) as never,
    retry: (ui) => ui.queryByTestId('share-reread-retry'),
  },
  {
    name: 'the package sheet',
    open: async () => {
      const ui = await render(<PackageSelectionSheet visible onDismiss={jest.fn()} onPaymentSuccess={jest.fn()} />);
      await fireEvent.press(await ui.findByTestId('package-card-pkg-once'));
      return ui;
    },
    buy: (ui) => ui.getByTestId('select-plan-btn') as never,
    retry: (ui) => ui.queryByTestId('sheet-reread-retry'),
  },
];

const intents = () =>
  mockPost.mock.calls.filter(([url]) => url === '/v1/checkout/payment-intent')
    .map(([, body]) => (body as { idempotency_key: string }).idempotency_key);
const purchaseReads = () => mockGet.mock.calls.filter(([url]) => url === '/v1/checkout/purchases').length;
const settle = () => act(async () => { for (let i = 0; i < 20; i += 1) await Promise.resolve(); });
const toFront = async () => {
  await act(async () => { [...toFrontHandlers].forEach((h) => h('active')); });
  await settle();
};
const notice = (ui: UI) => ui.queryByText(PACKAGE_PAYMENT_COPY.checkoutClosed);

describe.each(SURFACES)('on $name', ({ open, buy, retry }) => {
  const isOn = (ui: UI) => expect(buy(ui).props.accessibilityState).toMatchObject({ disabled: false });
  const isOff = (ui: UI) => expect(buy(ui).props.accessibilityState).toMatchObject({ disabled: true });
  const isCurrentPlan = (ui: UI) => {
    expect(buy(ui).props.accessibilityLabel).toBe('Current plan');
    isOff(ui);
  };
  async function ready(): Promise<UI> {
    const ui = await open();
    await waitFor(() => isOn(ui));
    await settle();
    return ui;
  }
  /** Buy is tapped and the server says this checkout has closed. */
  async function closed(ui: UI) {
    await fireEvent.press(buy(ui));
    await waitFor(() => expect(notice(ui)).toBeTruthy());
    await settle();
  }

  it('a1 the read held open: Buy is off, and tapping it twice more sends nothing', async () => {
    const ui = await ready();
    holding = true;
    await closed(ui);
    isOff(ui);
    mockPost.mockImplementation(async () => ({ data: INTENT }));
    await fireEvent.press(buy(ui));
    await fireEvent.press(buy(ui));
    await settle();
    expect(intents()).toHaveLength(1);
    expect(mockPresent).not.toHaveBeenCalled();
    await act(async () => held.forEach((h) => h.answer([BOUGHT])));
    await waitFor(() => isCurrentPlan(ui));
  });

  it('a2 a good read with nothing bought: Buy is on, the next tap has a new key and opens one card sheet', async () => {
    const ui = await ready();
    holding = true;
    await closed(ui);
    isOff(ui);
    await act(async () => held.forEach((h) => h.answer([])));
    await waitFor(() => isOn(ui));
    expect(notice(ui)).toBeTruthy();
    mockPost.mockImplementation(async () => ({ data: INTENT }));
    await fireEvent.press(buy(ui));
    await waitFor(() => expect(mockPresent).toHaveBeenCalledTimes(1));
    expect(intents()).toHaveLength(2);
    expect(intents()[1]).not.toBe(intents()[0]);
    await settle();
  });

  it('a3 bought elsewhere: "Current plan", and the notice that says to choose it again is gone', async () => {
    const ui = await ready();
    purchases = [BOUGHT];
    await fireEvent.press(buy(ui));
    await waitFor(() => isCurrentPlan(ui));
    await settle();
    expect(notice(ui)).toBeNull();
    isCurrentPlan(ui);
    expect(intents()).toHaveLength(1);
  });

  it.each([['only the purchases read fails', 'purchases'], ['no network at all', 'all']] as const)(
    'a4 %s: Buy stays off, the plan and the notice stay, and trying again brings it back', async (_name, what) => {
      const ui = await ready();
      down = what;
      await closed(ui);
      await waitFor(() => expect(retry(ui)).toBeTruthy());
      isOff(ui);
      expect(notice(ui)).toBeTruthy();
      expect(ui.getAllByText('Twelve-week program').length).toBeGreaterThan(0);
      await fireEvent.press(buy(ui));
      await settle();
      expect(intents()).toHaveLength(1);
      // Still down: the same page, still off.
      await fireEvent.press(retry(ui)!);
      await settle();
      isOff(ui);
      expect(retry(ui)).toBeTruthy();
      expect(notice(ui)).toBeTruthy();
      down = '';
      await fireEvent.press(retry(ui)!);
      await waitFor(() => isOn(ui));
      expect(retry(ui)).toBeNull();
      expect(notice(ui)).toBeTruthy();
    });

  it('a5 two reads, the first one answers last with the old list: "Current plan" stays', async () => {
    const ui = await ready();
    holding = true;
    await closed(ui);
    const first = held;
    held = [];
    await toFront();
    expect(held.length).toBeGreaterThan(0);
    await act(async () => held.forEach((h) => h.answer([BOUGHT])));
    await waitFor(() => isCurrentPlan(ui));
    await act(async () => first.forEach((h) => h.answer([])));
    await settle();
    isCurrentPlan(ui);
    expect(notice(ui)).toBeNull();
  });

  it('a6 two reads, the first one fails last: the newer good answer stays', async () => {
    const ui = await ready();
    holding = true;
    await closed(ui);
    const first = held;
    held = [];
    await toFront();
    await act(async () => held.forEach((h) => h.answer([])));
    await waitFor(() => isOn(ui));
    await act(async () => first.forEach((h) => h.fail()));
    await settle();
    isOn(ui);
    expect(retry(ui)).toBeNull();
  });

  it('b1 paid elsewhere, the app comes to the front: "Current plan" without a tap', async () => {
    const ui = await ready();
    purchases = [BOUGHT];
    await toFront();
    isCurrentPlan(ui);
    expect(intents()).toHaveLength(0);
  });

  it('b2 while that read runs Buy looks the same; a tap waits for it and buys nothing', async () => {
    const ui = await ready();
    holding = true;
    await toFront();
    isOn(ui);
    await fireEvent.press(buy(ui));
    await settle();
    isOff(ui);
    expect(intents()).toHaveLength(0);
    await act(async () => held.forEach((h) => h.answer([BOUGHT])));
    await waitFor(() => isCurrentPlan(ui));
  });

  it('b3 a tap that waited, and the read fails: Buy stays off with a way to try again', async () => {
    const ui = await ready();
    holding = true;
    await toFront();
    await fireEvent.press(buy(ui));
    await act(async () => held.forEach((h) => h.fail()));
    await waitFor(() => expect(retry(ui)).toBeTruthy());
    isOff(ui);
    holding = false;
    await fireEvent.press(retry(ui)!);
    await waitFor(() => isOn(ui));
    expect(intents()).toHaveLength(0);
  });

  it('b4 to the front ten times in ten seconds: one read; after ten seconds: the next', async () => {
    const ui = await ready();
    const before = purchaseReads();
    for (let i = 0; i < 10; i += 1) {
      await toFront();
      clock += 999;
    }
    expect(purchaseReads()).toBe(before + 1);
    clock += 10;
    await toFront();
    expect(purchaseReads()).toBe(before + 2);
    isOn(ui);
  });

  it('b5 to the front with no network: the page keeps what it showed', async () => {
    const ui = await ready();
    down = 'all';
    await toFront();
    isOn(ui);
    expect(retry(ui)).toBeNull();
    expect(ui.queryByText(PLANS_LOAD_ERROR)).toBeNull();
    expect(ui.queryByText('You are offline')).toBeNull();
  });

  it('b6 a card sheet open, or a payment on its way: no read and no change', async () => {
    const ui = await ready();
    mockPost.mockImplementation(async () => ({ data: INTENT }));
    let endSheet: (v: unknown) => void = () => undefined;
    mockPresent.mockImplementation(() => new Promise((resolve) => { endSheet = resolve; }));
    await fireEvent.press(buy(ui));
    await waitFor(() => expect(mockPresent).toHaveBeenCalledTimes(1));
    const before = purchaseReads();
    purchases = [BOUGHT];
    await toFront();
    expect(purchaseReads()).toBe(before);
    expect(buy(ui).props.accessibilityLabel).not.toBe('Current plan');
    // The card step is closed with nothing paid here: the next return to the front reads.
    await act(async () => endSheet({ error: { code: 'Canceled' } }));
    await settle();
    await toFront();
    isCurrentPlan(ui);
  });

  it('b7 a payment with no clear answer waits for Check again: no read', async () => {
    const ui = await ready();
    mockPost.mockImplementation(async () => ({ data: INTENT }));
    mockPresent.mockRejectedValue(new Error('native'));
    // The waits between looking for the payment (seconds) pass at once.
    const later = global.setTimeout;
    const short = jest.spyOn(global, 'setTimeout').mockImplementation(((fn: () => void, ms?: number) =>
      later(fn, (ms ?? 0) >= 1000 ? 0 : ms)) as never);
    try {
      await fireEvent.press(buy(ui));
      for (let i = 0; i < 10; i += 1) await act(() => new Promise<void>((resolve) => { later(resolve, 10); }));
    } finally {
      short.mockRestore();
    }
    expect(ui.getByTestId('payment-check-again')).toBeTruthy();
    const before = purchaseReads();
    await toFront();
    expect(purchaseReads()).toBe(before);
  });

  it('c1 sign-out with a read on its way: its answer is never shown to the next person', async () => {
    const ui = await ready();
    holding = true;
    await toFront();
    const firstPerson = held;
    held = [];
    holding = false;
    await act(async () => { authEvents.emit('logout'); });
    await act(async () => { authEvents.emit('login'); });
    await settle();
    await act(async () => firstPerson.forEach((h) => h.answer([BOUGHT])));
    await settle();
    expect(ui.queryByText('Current plan')).toBeNull();
    expect(ui.queryByLabelText('Current plan')).toBeNull();
  });

  it('c2 sign-out after "Current plan", and the next person has bought nothing: it is gone', async () => {
    const ui = await ready();
    purchases = [BOUGHT];
    await toFront();
    isCurrentPlan(ui);
    purchases = [];
    await act(async () => { authEvents.emit('logout'); });
    await act(async () => { authEvents.emit('login'); });
    await settle();
    expect(ui.queryByLabelText('Current plan')).toBeNull();
  });
});

describe('only on Plans', () => {
  it('d1 pull to refresh or focus that fails keeps the list and "Current plan"; Buy never comes back by a failure', async () => {
    purchases = [BOUGHT];
    const ui = await render(<ClientPackagesScreen />);
    await waitFor(() => expect(ui.getByTestId('buy-plan-pkg-once').props.accessibilityLabel).toBe('Current plan'));
    down = 'purchases';
    await act(async () => { mockLeave?.(); mockFocusAgain?.(); });
    await settle();
    expect(ui.getByTestId('buy-plan-pkg-once').props.accessibilityLabel).toBe('Current plan');
    expect(ui.getByTestId('plans-reread-retry')).toBeTruthy();
  });

  it('d2 another page on top of Plans: no read when the app comes to the front', async () => {
    const ui = await render(<ClientPackagesScreen />);
    await ui.findByTestId('buy-plan-pkg-once');
    await settle();
    await act(async () => { mockLeave?.(); });
    const before = purchaseReads();
    await toFront();
    expect(purchaseReads()).toBe(before);
  });

  it('d3 the first read of all fails: the page as it is today, with its own retry', async () => {
    down = 'all';
    const ui = await render(<ClientPackagesScreen />);
    expect(await ui.findByTestId('client-packages-error')).toBeTruthy();
    expect(ui.queryByTestId('plans-reread-retry')).toBeNull();
    down = '';
    await fireEvent.press(ui.getByTestId('client-packages-error'));
    expect(await ui.findByTestId('buy-plan-pkg-once')).toBeTruthy();
  });

  it('d4 sign-out and another person whose reads fail: nothing of the first person shows', async () => {
    purchases = [BOUGHT];
    const ui = await render(<ClientPackagesScreen />);
    await waitFor(() => expect(ui.getByTestId('buy-plan-pkg-once')).toBeTruthy());
    await settle();
    down = 'all';
    await act(async () => { authEvents.emit('logout'); });
    await act(async () => { authEvents.emit('login'); });
    await settle();
    expect(ui.queryByText('Twelve-week program')).toBeNull();
    expect(ui.queryByText(/Coach Lee/)).toBeNull();
    expect(ui.getByTestId('client-packages-error')).toBeTruthy();
  });
});

describe('only on the share link page', () => {
  it('e1 the coach took the link away meanwhile: the page says so, as it does today', async () => {
    const share = SURFACES[2];
    const ui = await share.open();
    await waitFor(() => expect(share.buy(ui)).toBeTruthy());
    const answer = mockGet.getMockImplementation()!;
    mockGet.mockImplementation(async (url: string) => {
      if (url.startsWith('/v1/packages/public/join/'))
        throw Object.assign(new Error('404'), { response: { status: 404, data: {} } });
      return answer(url);
    });
    await fireEvent.press(share.buy(ui));
    expect(await ui.findByText('Link not found')).toBeTruthy();
  });
});
