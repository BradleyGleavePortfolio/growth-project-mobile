/** LO round 1 attack tests on growth-project-mobile#1218 (never merge). */
import React from 'react';
import { RefreshControl } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';

jest.mock('../components/StatusBarBand', () => ({ useStatusBarBand: jest.fn(), useStatusBarBandWhile: jest.fn(), ForestStatusBar: () => null }));
jest.mock('../config/featureFlags', () => {
  const actual = jest.requireActual('../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, clientBillingV2: true, deliverables: true } };
});
type User = { id: string; role: string; coach_id: string | null };
let mockUser: User | null = null;
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => null }));
jest.mock('../lib/userCache', () => ({ readUserCacheSync: () => mockUser }));
jest.mock('../theme/ThemeProvider', () => {
  const tokens = jest.requireActual('../theme/tokens').default;
  return { useTheme: () => ({ colors: {}, semanticColors: tokens.lightTokens, tokens, colorScheme: 'light' }) };
});
jest.mock('../entitlements/EntitlementProvider', () => ({ useEntitlement: () => ({ refreshEntitlement: jest.fn(async () => false) }) }));
const mockNavigate = jest.fn();
let mockFocus: () => void = () => undefined;
jest.mock('@react-navigation/native', () => {
  const ReactLib = jest.requireActual('react');
  return {
    NavigationContext: ReactLib.createContext({ isFocused: () => true }),
    useNavigation: () => ({ navigate: mockNavigate, canGoBack: () => true, goBack: jest.fn(), getParent: () => ({ navigate: jest.fn() }) }),
    useFocusEffect: (cb: () => void) => { mockFocus = cb; ReactLib.useEffect(cb, [cb]); },
  };
});
const mockGet = jest.fn();
jest.mock('../services/api', () => ({ __esModule: true, default: { get: (url: string) => mockGet(url), post: jest.fn() } }));
jest.mock('../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../components/purchase/usePaymentSheetAppearance', () => ({ usePaymentSheetAppearance: () => ({ appearance: {}, colorScheme: 'light' }) }));
jest.mock('../entitlements/dunning/DunningBanner', () => ({ DunningBanner: () => null }));

import ClientPackagesScreen from '../screens/client/ClientPackagesScreen';
import { authEvents } from '../utils/authEvents';

const DOOR = "View what's included";
const PURCHASES = '/v1/checkout/purchases', PLANS = '/v1/checkout/subscriptions', RECEIPTS = '/v1/checkout/receipts';
const PACKAGES = '/v1/clients/me/coach/packages', COACH = '/v1/clients/me/coach';
const dropsOf = (id: string) => `${PURCHASES}/${id}/drops`;

const pack = (id: string, name: string, over: object = {}) => ({
  id, name, amount_cents: 4900, currency: 'usd', billing_type: 'recurring', interval: 'month', interval_count: 1,
  trial_days: 0, description: null, features: [], ...over,
});
/** A row as the server lists it: ids, status and money, and no name. */
const buy = (id: string, packageId: string, over: object = {}) => ({
  id, package_id: packageId, status: 'active', entitlement_active: true, amount_cents: 4900, first_charge_cents: 4900,
  currency: 'usd', billing_type: 'recurring', access_expires_at: null, current_period_end: '2030-11-02T12:00:00Z',
  cancel_at_period_end: false, canceled_at: null, created_at: '2026-12-01T12:00:00Z', ...over,
});
const once = (id: string, packageId: string, over: object = {}) =>
  buy(id, packageId, { status: 'paid', billing_type: 'one_time', current_period_end: null, ...over });
const plan = (id: string, packageId: string, name: string, over: object = {}) => ({
  purchase_id: id, package_id: packageId, package_name: name, state: 'active', entitlement_active: true,
  amount_cents: 4900, currency: 'usd', interval: 'month', interval_count: 1, next_charge_at: '2030-11-02T12:00:00Z',
  cancel_at_period_end: false, access_ends_at: null, can_cancel: true, can_resume: false, ...over,
});
const ENDED = { state: 'ended', entitlement_active: false, next_charge_at: null, can_cancel: false };
const receipt = (name: string, cents = 4900) => ({ id: `r-${name}`, plan_name: name, amount_cents: cents, currency: 'usd', charged_at: '2026-12-01T12:00:09Z' });
const file = (status = 'fired') => ({
  id: 'd1', asset_type: 'pdf', asset_id: 'a1', asset_revision_id: null, cadence_kind: 'immediate', display_title: 'Meal guide',
  display_caption: null, fire_at: null, fired_at: status === 'fired' ? '2026-12-01T12:01:00Z' : null, status, materialised_ref: null,
});

/** What the server holds for whoever is signed in. An Error is a read that fails, null one that has not answered yet. */
let server: Record<string, unknown> = {};
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const asked = (url: string) => mockGet.mock.calls.filter(([u]) => String(u).split('?')[0] === url).length;
type UI = Awaited<ReturnType<typeof render>>;
const open = async () => { const s = await render(<ClientPackagesScreen />); await settle(); await settle(); return s; };
type Drawn = { props: { refreshControl?: React.ReactElement<React.ComponentProps<typeof RefreshControl>> }; children: (Drawn | string)[] };
const pullOf = (n: Drawn): Drawn['props']['refreshControl'] =>
  n.props.refreshControl ?? n.children.map((c) => (typeof c === 'string' ? undefined : pullOf(c))).find(Boolean);
const pull = async (s: UI) => {
  await act(async () => { pullOf(s.root as unknown as Drawn)?.props.onRefresh?.(); });
  await settle(); await settle();
};
const past = (s: UI) => s.queryAllByTestId(/^past-plan-/).map((n) => n.props.testID.replace('past-plan-', ''));

beforeEach(() => {
  jest.clearAllMocks();
  mockUser = { id: 'client-1', role: 'student', coach_id: 'coach-1' };
  server = {};
  mockGet.mockImplementation((path: string) => {
    const url = path.split('?')[0];
    const held = server[url];
    if (held instanceof Error) return Promise.reject(held);
    if (held === null) return new Promise(() => undefined);
    if (url === COACH) return Promise.resolve({ data: { name: 'Dana Reed' } });
    if (url === PACKAGES) return Promise.resolve({ data: { packages: held ?? [] } });
    if (url === PURCHASES) return Promise.resolve({ data: { purchases: held ?? [], next_cursor: null } });
    if (url === PLANS) return Promise.resolve({ data: { plans: held ?? [] } });
    if (url === RECEIPTS) return Promise.resolve({ data: { receipts: held ?? [], next_cursor: server.more ?? null } });
    if (url.endsWith('/drops')) return Promise.resolve({ data: { drops: held ?? [] } });
    return Promise.reject(new Error(`404 ${url}`));
  });
});


void pull;
const gone = (over: object = {}) => once('p1', 'gone', over);

describe('A. a name on a row is never the name of another plan', () => {
  it('A1 the own receipt has no amount (null) and another plan was paid with the same one', async () => {
    server = {
      [PURCHASES]: [buy('p2', 'k2'), gone()], [PLANS]: [plan('p2', 'k2', 'Monthly coaching')],
      [RECEIPTS]: [receipt('Monthly coaching'), { ...receipt('Six-week block'), amount_cents: null }],
      [dropsOf('p1')]: [file()], [dropsOf('p2')]: [file()],
    };
    const s = await open();
    expect(past(s)).toEqual(['p1']);
    expect(s.getByTestId('past-plan-p1').props.accessibilityLabel).toBe(`${DOOR}, Dec 1, 2026`);
  });
  it('A2 the own receipt is not there yet and another plan was paid with the same amount', async () => {
    server = {
      [PURCHASES]: [buy('p2', 'k2'), gone()], [PLANS]: [plan('p2', 'k2', 'Monthly coaching')],
      [RECEIPTS]: [receipt('Monthly coaching')], [dropsOf('p1')]: [file()], [dropsOf('p2')]: [file()],
    };
    const s = await open();
    expect(s.getByTestId('past-plan-p1').props.accessibilityLabel).toBe(`${DOOR}, Dec 1, 2026`);
  });
  it('A3 a renewing plan of the same price beside it, both receipts there: the day', async () => {
    server = {
      [PURCHASES]: [buy('p2', 'k2'), gone()], [PLANS]: [plan('p2', 'k2', 'Monthly coaching')],
      [RECEIPTS]: [receipt('Monthly coaching'), receipt('Six-week block')], [dropsOf('p1')]: [file()], [dropsOf('p2')]: [file()],
    };
    const s = await open();
    expect(s.getByTestId('past-plan-p1').props.accessibilityLabel).toBe(`${DOOR}, Dec 1, 2026`);
  });
});

describe('B. a later read that fails leaves what stands there', () => {
  it('B1 the receipts fail on the second read: the name stays', async () => {
    server = { [PURCHASES]: [gone()], [RECEIPTS]: [receipt('Six-week block')], [dropsOf('p1')]: [file()] };
    const s = await open();
    expect(s.getByText('Six-week block')).toBeTruthy();
    server = { ...server, [RECEIPTS]: new Error('Network Error') };
    await act(async () => { mockFocus(); });
    await settle(); await settle();
    expect(past(s)).toEqual(['p1']);
    expect(s.queryByText('Six-week block')).toBeTruthy();
  });
  it('B2 the plans on sale fail on the second read: a refunded free plan keeps its name', async () => {
    server = {
      [PACKAGES]: [pack('k1', 'Food basics', { billing_type: 'one_time', interval: null, amount_cents: 0 })],
      [PURCHASES]: [once('p1', 'k1', { status: 'revoked', entitlement_active: false, first_charge_cents: 0 })], [dropsOf('p1')]: [file()],
    };
    const s = await open();
    expect(s.getByLabelText(`${DOOR}, Food basics`)).toBeTruthy();
    server = { ...server, [PACKAGES]: new Error('Network Error') };
    await act(async () => { mockFocus(); });
    await settle(); await settle();
    expect(s.queryByLabelText(`${DOOR}, Food basics`)).toBeTruthy();
  });
});

describe('C. a door does not wait for a name', () => {
  it('C1 the receipts have not answered: the row stands already', async () => {
    server = { [PURCHASES]: [gone()], [RECEIPTS]: null, [dropsOf('p1')]: [file()] };
    const s = await open();
    expect(past(s)).toEqual(['p1']);
  });
});

describe('D. every status of the server, with something delivered', () => {
  const ROWS: [string, boolean, boolean][] = [
    // status, access, a row is drawn
    ['paid', true, true], ['paid', false, true], ['active', true, true], ['past_due', true, true], ['unpaid', false, true],
    ['trialing', true, true], ['canceled', false, true], ['canceled', true, true], ['refunded', false, true], ['disputed', false, true],
    ['chargeback_lost', false, true], ['revoked', false, true],
    ['pending', false, false], ['payment_failed', false, false], ['expired', false, false], ['incomplete', false, false],
    ['incomplete_expired', false, false],
  ];
  it.each(ROWS)('no coach: %s, access %s, row %s', async (status, access, row) => {
    mockUser = { id: 'client-1', role: 'student', coach_id: null };
    server = { [PURCHASES]: [gone({ status, entitlement_active: access })], [RECEIPTS]: [receipt('Six-week block')], [dropsOf('p1')]: [file()] };
    const s = await open();
    expect(past(s)).toEqual(row ? ['p1'] : []);
  });
  it.each(ROWS)('a coach, a one-time plan off sale: %s, access %s, row %s', async (status, access, row) => {
    server = {
      [PACKAGES]: [pack('k1', 'Monthly coaching')], [PURCHASES]: [gone({ status, entitlement_active: access })],
      [RECEIPTS]: [receipt('Six-week block')], [dropsOf('p1')]: [file()],
    };
    const s = await open();
    expect(past(s)).toEqual(row ? ['p1'] : []);
    expect(s.queryByTestId('current-plan-card')).toBeNull();
  });
  it('a grant that waits for the agreement: asked for, nothing delivered, no row', async () => {
    server = { [PURCHASES]: [gone({ status: 'pending_consent', entitlement_active: false })], [dropsOf('p1')]: [] };
    expect(past(await open())).toEqual([]);
  });
  it('a refunded renewing plan (not in the plans list) beside one that runs', async () => {
    server = {
      [PACKAGES]: [pack('k1', 'Monthly coaching'), pack('k2', 'Mobility extra')],
      [PURCHASES]: [buy('p2', 'k2', { status: 'refunded', entitlement_active: false }), buy('p1', 'k1')],
      [PLANS]: [plan('p1', 'k1', 'Monthly coaching')], [dropsOf('p1')]: [file()], [dropsOf('p2')]: [file()],
    };
    const s = await open();
    expect(past(s)).toEqual(['p2']);
    expect(s.getAllByTestId('view-deliverables-cta')).toHaveLength(1);
    expect(s.getByLabelText(`${DOOR}, Mobility extra`)).toBeTruthy();
  });
});

describe('E. the client with one plan', () => {
  it('E1 one renewing plan: one door, no group, no files and no receipts are asked for', async () => {
    server = { [PACKAGES]: [pack('k1', 'Monthly coaching')], [PURCHASES]: [buy('p1', 'k1')], [PLANS]: [plan('p1', 'k1', 'Monthly coaching')], [dropsOf('p1')]: [file()] };
    const s = await open();
    expect(s.getAllByTestId('view-deliverables-cta')).toHaveLength(1);
    expect(s.queryByTestId('past-plans')).toBeNull();
    expect(asked(dropsOf('p1'))).toBe(0);
    expect(asked(RECEIPTS)).toBe(0);
  });
  it('E2 one one-time plan on sale: the Current plan card alone', async () => {
    server = { [PACKAGES]: [pack('k1', 'Six-week block', { billing_type: 'one_time', interval: null })], [PURCHASES]: [once('p1', 'k1')], [dropsOf('p1')]: [file()] };
    const s = await open();
    expect(s.getByTestId('current-plan-card')).toBeTruthy();
    expect(s.getAllByTestId('view-deliverables-cta')).toHaveLength(1);
    expect(s.queryByTestId('past-plans')).toBeNull();
  });
  it('E3 with three past plans one opening of the page asks the server at most 30 times', async () => {
    server = {
      [PACKAGES]: [pack('k1', 'Monthly coaching')], [PURCHASES]: [buy('p0', 'k1'), gone(), once('p3', 'x3'), once('p4', 'x4')],
      [PLANS]: [plan('p0', 'k1', 'Monthly coaching')], [RECEIPTS]: [receipt('Six-week block')],
      [dropsOf('p1')]: [file()], [dropsOf('p3')]: [file()], [dropsOf('p4')]: [file()],
    };
    await open();
    console.warn(`LO requests on opening: ${mockGet.mock.calls.length}`);
    expect(mockGet.mock.calls.length).toBeLessThanOrEqual(30);
  });
});
