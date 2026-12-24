/**
 * LS-1218 round 1 (LS lens): attack on "Past plans". The harness is the builder's (planFilesDoor.test.tsx): the real
 * page, Your plans and payments client; the stand-in server answers as the real one does.
 */
import React from 'react';
import { RefreshControl, StyleSheet } from 'react-native';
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


const PASTS = (s: UI) => s.queryAllByTestId(/^past-plan-/).map((n) => n.props.accessibilityLabel);
const ended = (id: string, pkg: string, created: string) =>
  buy(id, pkg, { status: 'canceled', entitlement_active: false, created_at: created });

describe('every state a purchase can have on the server (a file was delivered, no card)', () => {
  // [status, entitlement_active, billing, stands in the group]
  it.each<[string, boolean, 'one_time' | 'recurring', boolean]>([
    ['paid', true, 'one_time', true], ['paid', false, 'one_time', true], ['active', true, 'one_time', true],
    ['refunded', false, 'one_time', true], ['disputed', true, 'one_time', true], ['disputed', false, 'recurring', true],
    ['chargeback_lost', false, 'one_time', true], ['refunded', false, 'recurring', true], ['canceled', false, 'recurring', true],
    ['revoked', false, 'one_time', true], ['paused', false, 'recurring', true],
    ['pending', false, 'one_time', false], ['payment_failed', false, 'one_time', false], ['expired', false, 'recurring', false],
    ['incomplete', false, 'recurring', false], ['incomplete_expired', false, 'recurring', false],
  ])('%s, access %s, %s: %s', async (status, access, billing, stands) => {
    server = {
      [PACKAGES]: [pack('k9', 'Other plan')],
      [PURCHASES]: [buy('p1', 'gone', { status, entitlement_active: access, billing_type: billing })],
      [RECEIPTS]: [receipt('Six-week block')], [dropsOf('p1')]: [file()],
    };
    const s = await open();
    expect(PASTS(s)).toEqual(stands ? [`${DOOR}, Six-week block`] : []);
    expect(s.queryAllByTestId('view-deliverables-cta')).toHaveLength(0);
  });
});

describe('exactly one door for each plan', () => {
  it('one plan that runs and is off sale, one claimed for free, one ended: one door each', async () => {
    server = {
      [PACKAGES]: [pack('k2', 'Free start', { billing_type: 'one_time', interval: null, amount_cents: 0 }), pack('k3', 'Monthly coaching')],
      [PURCHASES]: [
        once('p1', 'gone', { first_charge_cents: 29900, created_at: '2026-12-05T12:00:00Z' }),
        once('p2', 'k2', { status: 'active', first_charge_cents: 0, amount_cents: 0, created_at: '2026-12-03T12:00:00Z' }),
        ended('p3', 'k3', '2026-10-01T12:00:00Z'),
      ],
      [PLANS]: [plan('p3', 'k3', 'Monthly coaching', ENDED)], [RECEIPTS]: [receipt('Six-week block', 29900), receipt('Monthly coaching')],
      [dropsOf('p1')]: [file()], [dropsOf('p2')]: [file()], [dropsOf('p3')]: [file()],
    };
    const s = await open();
    expect(PASTS(s)).toEqual([`${DOOR}, Six-week block`, `${DOOR}, Free start`, `${DOOR}, Monthly coaching`]);
    expect(s.queryAllByTestId('view-deliverables-cta')).toHaveLength(0);
  });

  it('a client who had no coach joins one: the doors to the earlier plans stay', async () => {
    mockUser = { id: 'client-1', role: 'student', coach_id: null };
    server = { [PURCHASES]: [ended('p1', 'old', '2026-10-01T12:00:00Z')], [PLANS]: [plan('p1', 'old', 'Monthly coaching', ENDED)], [dropsOf('p1')]: [file()] };
    const s = await open();
    expect(past(s)).toEqual(['p1']);
    mockUser = { id: 'client-1', role: 'student', coach_id: 'coach-2' };
    server = { ...server, [PACKAGES]: [pack('n1', 'New coach plan')] };
    await act(async () => { mockFocus(); });
    await settle(); await settle(); await settle();
    expect(s.getByText('New coach plan')).toBeTruthy();
    expect(past(s)).toEqual(['p1']);
  });

  it('LS C1: the same plan bought twice, both ended: the two rows can be told apart', async () => {
    server = {
      [PACKAGES]: [pack('k1', 'Monthly coaching')],
      [PURCHASES]: [ended('p2', 'k1', '2026-10-01T12:00:00Z'), ended('p1', 'k1', '2026-03-01T12:00:00Z')],
      [PLANS]: [plan('p2', 'k1', 'Monthly coaching', ENDED), plan('p1', 'k1', 'Monthly coaching', ENDED)],
      [dropsOf('p1')]: [file()], [dropsOf('p2')]: [file()],
    };
    const s = await open();
    expect(past(s)).toEqual(['p2', 'p1']);
    expect(new Set(PASTS(s)).size).toBe(2);
  });
});

describe('a name is never wrong', () => {
  it('LS C2: a receipt whose amount the server does not know may be the one of this plan: the day stands there', async () => {
    // Plan A (off sale) and plan B cost the same in a currency Stripe converts; Stripe did not answer for A's charge.
    server = {
      [PURCHASES]: [once('pA', 'gone', { currency: 'gbp' })], [dropsOf('pA')]: [file()],
      [RECEIPTS]: [
        { ...receipt('Mobility extra'), currency: 'gbp' },
        { ...receipt('Six-week block'), amount_cents: null, currency: 'gbp' },
      ],
    };
    const s = await open();
    expect(PASTS(s)).toEqual([`${DOOR}, Dec 1, 2026`]);
  });
});

describe('slow answers', () => {
  const two = () => ({
    [PURCHASES]: [ended('p2', 'k2', '2026-10-01T12:00:00Z'), once('p1', 'gone', { first_charge_cents: 29900 })],
    [PLANS]: [plan('p2', 'k2', 'Monthly coaching', ENDED)], [dropsOf('p1')]: [file()], [dropsOf('p2')]: [file()],
    [RECEIPTS]: [receipt('Six-week block', 29900)],
  });
  it('LS N1a: the receipts do not answer: the plan whose name is known has its door already', async () => {
    server = { ...two(), [RECEIPTS]: null };
    const s = await open();
    expect(past(s)).toContain('p2');
  });
  it('LS N1b: the list of one plan does not answer: the other plan has its door already', async () => {
    server = { ...two(), [dropsOf('p1')]: null };
    const s = await open();
    expect(past(s)).toContain('p2');
  });
  it('the list of one plan fails: the other plan keeps its door, nothing is said', async () => {
    server = { ...two(), [dropsOf('p1')]: new Error('Network Error') };
    const s = await open();
    expect(past(s)).toEqual(['p2']);
    expect(s.queryByText(/did not load|try again/i)).toBeNull();
  });
  it('reads for one opening of the page with three plans without a card', async () => {
    server = {
      [PURCHASES]: [1, 2, 3].map((n) => ended(`p${n}`, 'gone', '2026-10-01T12:00:00Z')),
      [PLANS]: [1, 2, 3].map((n) => plan(`p${n}`, 'gone', `Plan ${n}`, ENDED)),
      ...Object.fromEntries([1, 2, 3].map((n) => [dropsOf(`p${n}`), [file()]])),
    };
    const s = await open();
    expect(past(s)).toEqual(['p1', 'p2', 'p3']);
    // eslint-disable-next-line no-console
    console.log(`LS reads: ${JSON.stringify([PURCHASES, PLANS, PACKAGES, RECEIPTS, dropsOf('p1')].map((u) => [u, asked(u)]))}`);
    expect(asked(dropsOf('p1'))).toBeLessThanOrEqual(3);
  });
});
