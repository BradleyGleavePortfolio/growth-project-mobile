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
/** The coach's packages, and the one behind the share link, as the server lists them now. */
let onSale: unknown[] = [];
let onLink: unknown = null;
let holding = false;
let held: Held[] = [];
/** '' = all reads work; 'purchases' = only that read fails; 'all' = no network. */
let down: '' | 'purchases' | 'packages' | 'all' = '';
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
  onSale = [RAW_PACKAGE];
  onLink = PUBLIC_PACKAGE;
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
    if (down === 'all' || (down === 'packages' && /packages/.test(url))) throw noNetwork();
    if (url === '/v1/clients/me/coach') return { data: { name: 'Coach Lee' } };
    if (url === '/v1/clients/me/coach/packages') return { data: { packages: onSale } };
    if (url.startsWith('/v1/packages/public/join/')) return { data: onLink };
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
/** Everything on its way now, taken out of the list so a later read stands alone. */
const onTheirWay = () => { const now = held; held = []; return now; };
const answer = async (reads: Held[], rows: unknown[]) => {
  await act(async () => reads.forEach((h) => h.answer(rows)));
  await settle();
};
const fail = async (reads: Held[]) => {
  await act(async () => reads.forEach((h) => h.fail()));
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

  // PLANS-REREAD-2-M: a tap on Buy always does something a person understands.
  const cardStep = () => mockPost.mockImplementation(async () => ({ data: INTENT }));

  it('f1 a front read hangs and a newer one answers well: a tap opens one card sheet, and Buy never sticks', async () => {
    const ui = await ready();
    cardStep();
    holding = true;
    await toFront();
    const hung = onTheirWay();
    clock += 10_000;
    await toFront();
    await answer(onTheirWay(), []);
    await fireEvent.press(buy(ui));
    await settle();
    expect(mockPresent).toHaveBeenCalledTimes(1);
    await fail(hung);
    isOn(ui);
    expect(retry(ui)).toBeNull();
  });

  it('f2 the read a tap waits for fails, then an older one answers well: the line to try again stays', async () => {
    const ui = await ready();
    holding = true;
    await toFront();
    const older = onTheirWay();
    clock += 10_000;
    await toFront();
    await fireEvent.press(buy(ui));
    await fail(onTheirWay());
    expect(retry(ui)).toBeTruthy();
    await answer(older, []);
    isOff(ui);
    expect(retry(ui)).toBeTruthy();
    expect(intents()).toHaveLength(0);
    holding = false;
    await fireEvent.press(retry(ui)!);
    await waitFor(() => isOn(ui));
  });

  it('f3 paid elsewhere, the front read failed, the network is back: the tap reads first and buys nothing', async () => {
    const ui = await ready();
    purchases = [BOUGHT];
    down = 'all';
    await toFront();
    down = '';
    await fireEvent.press(buy(ui));
    await waitFor(() => isCurrentPlan(ui));
    await settle();
    expect(intents()).toHaveLength(0);
    expect(mockPresent).not.toHaveBeenCalled();
  });

  it('f4 the front read failed and nothing is bought: one tap reads, then opens the card sheet', async () => {
    const ui = await ready();
    cardStep();
    down = 'all';
    await toFront();
    down = '';
    const before = purchaseReads();
    await fireEvent.press(buy(ui));
    await settle();
    expect(purchaseReads()).toBeGreaterThan(before);
    expect(mockPresent).toHaveBeenCalledTimes(1);
  });

  it('f5 a tap that waited goes on by itself, once: nothing bought, the same price, the page in front', async () => {
    const ui = await ready();
    cardStep();
    holding = true;
    await toFront();
    await fireEvent.press(buy(ui));
    await settle();
    expect(intents()).toHaveLength(0);
    holding = false;
    await answer(onTheirWay(), []);
    expect(intents()).toHaveLength(1);
    expect(mockPresent).toHaveBeenCalledTimes(1);
    isOn(ui);
  });

  it('f6 a tap that waited, and the price moved: no card sheet, and the page shows the new price', async () => {
    const ui = await ready();
    cardStep();
    holding = true;
    onSale = [{ ...RAW_PACKAGE, amount_cents: 34900 }];
    onLink = { ...PUBLIC_PACKAGE, priceCents: 34900 };
    await toFront();
    await fireEvent.press(buy(ui));
    await answer(onTheirWay(), []);
    expect(intents()).toHaveLength(0);
    expect(ui.getAllByText(/349/).length).toBeGreaterThan(0);
    isOn(ui);
  });

  it('f7 a tap that waited, and the app went to the back: no card sheet', async () => {
    const ui = await ready();
    cardStep();
    holding = true;
    await toFront();
    await fireEvent.press(buy(ui));
    await act(async () => { [...toFrontHandlers].forEach((h) => h('background')); });
    await answer(onTheirWay(), []);
    expect(intents()).toHaveLength(0);
    isOn(ui);
  });

  it('f8 a newer read is on its way when the first answer comes: the tap waits for that one too', async () => {
    const ui = await ready();
    holding = true;
    await toFront();
    await fireEvent.press(buy(ui));
    const first = onTheirWay();
    clock += 10_000;
    await toFront();
    await answer(first, []);
    isOff(ui);
    expect(intents()).toHaveLength(0);
    await answer(onTheirWay(), [BOUGHT]);
    isCurrentPlan(ui);
    expect(intents()).toHaveLength(0);
  });

  it('f9 the purchases were read but the price was not: the tap stops, with the line to try again', async () => {
    const ui = await ready();
    cardStep();
    holding = true;
    down = 'packages';
    await toFront();
    await fireEvent.press(buy(ui));
    await answer(onTheirWay(), []);
    expect(intents()).toHaveLength(0);
    isOff(ui);
    expect(retry(ui)).toBeTruthy();
  });

  it('g4 sign-out while a tap waits: it never goes on for the next person', async () => {
    const ui = await ready();
    cardStep();
    holding = true;
    await toFront();
    await fireEvent.press(buy(ui));
    holding = false;
    await act(async () => { authEvents.emit('logout'); });
    await act(async () => { authEvents.emit('login'); });
    await answer(onTheirWay(), []);
    clock += 10_000;
    await toFront();
    expect(intents()).toHaveLength(0);
  });

  it('g1 sign-out while Buy is held after a failed read: Buy is on for the next person, with no line', async () => {
    const ui = await ready();
    down = 'purchases';
    await closed(ui);
    await waitFor(() => expect(retry(ui)).toBeTruthy());
    down = '';
    await act(async () => { authEvents.emit('logout'); });
    await act(async () => { authEvents.emit('login'); });
    await settle();
    expect(retry(ui)).toBeNull();
    if (!ui.queryByTestId('buy-plan-pkg-once') && ui.queryByTestId('plan-offer-pkg-once-open'))
      await fireEvent.press(ui.getByTestId('plan-offer-pkg-once-open'));
    await waitFor(() => isOn(ui));
  });

  it('g2 the phone clock is set back an hour: the next return to the front still reads', async () => {
    await ready();
    await toFront();
    const before = purchaseReads();
    clock -= 3_600_000;
    await toFront();
    expect(purchaseReads()).toBeGreaterThan(before);
  });

  it('g3 a renewal that is past due, without access, is still "Current plan"', async () => {
    const ui = await ready();
    purchases = [{ ...BOUGHT, status: 'past_due', entitlement_active: false }];
    await toFront();
    isCurrentPlan(ui);
  });
});

const OTHER = { ...RAW_PACKAGE, id: 'pkg-other', name: 'Eight-week program', amount_cents: 19900 };
describe.each([['the list', false], ['the plan page', true]] as const)('Plans, two packages, %s', (_name, v2) => {
  const buyOf = (ui: UI, id: string) => ui.getByTestId(`buy-plan-${id}`);
  const lineAt = (ui: UI) => ui.queryByTestId('plans-reread-retry');
  const openPlan = async (ui: UI, id: string) => {
    if (v2) await fireEvent.press(await ui.findByTestId(`plan-offer-${id}-open`));
  };
  /** Back from the plan page to the list. */
  const back = (ui: UI) => act(async () => { if (v2) ui.getByTestId('client-plan-modal').props.onRequestClose(); });
  async function plans(): Promise<UI> {
    mockBillingV2 = v2;
    onSale = [RAW_PACKAGE, OTHER];
    const ui = await render(<ClientPackagesScreen />);
    await openPlan(ui, 'pkg-once');
    await waitFor(() => expect(buyOf(ui, 'pkg-once').props.accessibilityState).toMatchObject({ disabled: false }));
    await settle();
    return ui;
  }
  /** The order of what is drawn: the line to try again against the packages' own marks. */
  const drawn = (ui: UI) => {
    const flat = JSON.stringify(ui.toJSON(), (key, value) => (key === 'refreshControl' ? undefined : value));
    return { line: flat.indexOf('"plans-reread-retry"'), once: flat.indexOf(v2 ? '"plan-offer-pkg-once"' : '"buy-plan-pkg-once"'),
      other: flat.indexOf(v2 ? '"plan-offer-pkg-other"' : '"buy-plan-pkg-other"') };
  };

  it('h1 the card sheet of A was closed, then a tap on B waits and its read fails: the busy look and the line are at B', async () => {
    const ui = await plans();
    mockPost.mockImplementation(async () => ({ data: INTENT }));
    await fireEvent.press(buyOf(ui, 'pkg-once'));
    await settle();
    expect(mockPresent).toHaveBeenCalledTimes(1);
    await back(ui);
    await openPlan(ui, 'pkg-other');
    holding = true;
    await toFront();
    await fireEvent.press(buyOf(ui, 'pkg-other'));
    expect(buyOf(ui, 'pkg-other').props.accessibilityState).toMatchObject({ busy: true });
    await fail(onTheirWay());
    expect(lineAt(ui)).toBeTruthy();
    if (v2) {
      expect(within(ui.getByTestId('client-plan-page')).getByTestId('plans-reread-retry')).toBeTruthy();
    } else {
      expect(drawn(ui).line).toBeGreaterThan(drawn(ui).once);
      expect(drawn(ui).line).toBeLessThan(drawn(ui).other);
    }
  });

  it('h2 A left the list and the purchases did not read: the line stands above the list', async () => {
    const ui = await plans();
    onSale = [OTHER];
    down = 'purchases';
    await fireEvent.press(buyOf(ui, 'pkg-once'));
    await settle();
    expect(ui.queryByText('Twelve-week program')).toBeNull();
    expect(lineAt(ui)).toBeTruthy();
    expect(drawn(ui).line).toBeLessThan(drawn(ui).other);
    down = '';
    await fireEvent.press(lineAt(ui)!);
    await openPlan(ui, 'pkg-other');
    await waitFor(() => expect(buyOf(ui, 'pkg-other').props.accessibilityState).toMatchObject({ disabled: false }));
  });

  it('h3 back on the tab, a tap waits for the read of the page: paid elsewhere, nothing is sold', async () => {
    const ui = await plans();
    holding = true;
    await act(async () => { mockLeave?.(); mockFocusAgain?.(); });
    await fireEvent.press(buyOf(ui, 'pkg-once'));
    await settle();
    expect(intents()).toHaveLength(0);
    await answer(onTheirWay(), [BOUGHT]);
    expect(buyOf(ui, 'pkg-once').props.accessibilityLabel).toBe('Current plan');
    expect(intents()).toHaveLength(0);
  });

  it('h7 the front read hangs, a newer read of the page answers well, then a tap: one card sheet, and Buy never sticks', async () => {
    const ui = await plans();
    mockPost.mockImplementation(async () => ({ data: INTENT }));
    holding = true;
    await toFront();
    const hung = onTheirWay();
    await act(async () => { mockLeave?.(); mockFocusAgain?.(); });
    await answer(onTheirWay(), []);
    await fireEvent.press(buyOf(ui, 'pkg-once'));
    await fail(hung);
    expect(mockPresent).toHaveBeenCalledTimes(1);
    expect(buyOf(ui, 'pkg-once').props.accessibilityState).toMatchObject({ disabled: false, busy: false });
  });

  it('h4 another page came on top while the tap waited: no card sheet', async () => {
    const ui = await plans();
    holding = true;
    await toFront();
    await fireEvent.press(buyOf(ui, 'pkg-once'));
    await act(async () => { mockLeave?.(); });
    await answer(onTheirWay(), []);
    expect(intents()).toHaveLength(0);
  });

  it('h5 after this phone paid, Continue, and the read fails: Buy is off with the line, until a good read', async () => {
    const ui = await plans();
    mockPost.mockImplementation(async () => ({ data: INTENT }));
    mockPresent.mockImplementation(async () => { purchases = [BOUGHT]; return {}; });
    await fireEvent.press(buyOf(ui, 'pkg-once'));
    await ui.findByTestId('payment-continue');
    down = 'purchases';
    await fireEvent.press(ui.getByTestId('payment-continue'));
    await settle();
    expect(lineAt(ui)).toBeTruthy();
    await openPlan(ui, 'pkg-once');
    expect(buyOf(ui, 'pkg-once').props.accessibilityState).toMatchObject({ disabled: true });
    down = '';
    await fireEvent.press(lineAt(ui)!);
    await waitFor(() => expect(buyOf(ui, 'pkg-once').props.accessibilityLabel).toBe('Current plan'));
  });

  it('h6 the page opens and neither purchases read works: Buy stays on, the line shows, and a tap reads first', async () => {
    down = 'purchases';
    purchases = [BOUGHT];
    const ui = await plans();
    expect(lineAt(ui)).toBeTruthy();
    down = '';
    await fireEvent.press(buyOf(ui, 'pkg-once'));
    await waitFor(() => expect(buyOf(ui, 'pkg-once').props.accessibilityLabel).toBe('Current plan'));
    expect(lineAt(ui)).toBeNull();
    expect(intents()).toHaveLength(0);
  });
});

describe('only on Plans', () => {
  it('i1 the plan page was closed while the tap waited: no card sheet opens over the list', async () => {
    const ui = await SURFACES[1].open();
    await settle();
    mockPost.mockImplementation(async () => ({ data: INTENT }));
    holding = true;
    await toFront();
    await fireEvent.press(SURFACES[1].buy(ui));
    await act(async () => { ui.getByTestId('client-plan-modal').props.onRequestClose(); });
    await answer(onTheirWay(), []);
    expect(intents()).toHaveLength(0);
  });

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

describe('only on the package sheet', () => {
  it('j1 while Buy is held no other plan can be picked', async () => {
    onSale = [RAW_PACKAGE, OTHER];
    const sheet = SURFACES[3];
    const ui = await sheet.open();
    holding = true;
    await fireEvent.press(sheet.buy(ui));
    await waitFor(() => expect(notice(ui)).toBeTruthy());
    expect(ui.getByTestId('package-card-pkg-other').props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(ui.getByTestId('package-card-pkg-other'));
    expect(ui.getByTestId('package-card-pkg-once').props.accessibilityState).toMatchObject({ selected: true });
    expect(notice(ui)).toBeTruthy();
  });

  it('j2 the sheet was skipped while the tap waited: no card sheet', async () => {
    const at = (visible: boolean) => <PackageSelectionSheet visible={visible} onDismiss={jest.fn()} onPaymentSuccess={jest.fn()} />;
    const ui = await render(at(true));
    await fireEvent.press(await ui.findByTestId('package-card-pkg-once'));
    mockPost.mockImplementation(async () => ({ data: INTENT }));
    holding = true;
    await toFront();
    await fireEvent.press(ui.getByTestId('select-plan-btn'));
    await ui.rerender(at(false));
    await answer(onTheirWay(), []);
    expect(intents()).toHaveLength(0);
  });
});

describe('only on the share link page', () => {
  const page = (navigation: object) => render(
    <PackageCheckoutScreen navigation={{ navigate: jest.fn(), goBack: jest.fn(), ...navigation } as never}
      route={{ params: { shareToken: 'abc-123_DEF' } } as never} />,
  );

  it('k1 another page came on top while the tap waited: no card sheet', async () => {
    let front = true;
    const ui = await page({ isFocused: () => front });
    await waitFor(() => expect(SURFACES[2].buy(ui)).toBeTruthy());
    mockPost.mockImplementation(async () => ({ data: INTENT }));
    holding = true;
    await toFront();
    await fireEvent.press(SURFACES[2].buy(ui));
    front = false;
    await answer(onTheirWay(), []);
    expect(intents()).toHaveLength(0);
  });

  it('k2 after this phone paid, Continue, and back to this page: it was read again, so nothing is sold twice', async () => {
    const ui = await page({});
    await waitFor(() => expect(SURFACES[2].buy(ui)).toBeTruthy());
    mockPost.mockImplementation(async () => ({ data: INTENT }));
    mockPresent.mockImplementation(async () => { purchases = [BOUGHT]; return {}; });
    await fireEvent.press(SURFACES[2].buy(ui));
    await fireEvent.press(await ui.findByTestId('payment-continue'));
    await settle();
    expect(SURFACES[2].buy(ui).props.accessibilityLabel).toBe('Current plan');
  });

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
