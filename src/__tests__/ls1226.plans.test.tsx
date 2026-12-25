/**
 * LS lens, round 1 of growth-project-mobile#1226. The page and the server of planFilesDoor.test.tsx; the cases are new.
 * PLAN-FILES-DOOR-M: a client who paid for files always finds the door to them. Before, "View what's included" stood
 * on the current plan alone, so a second plan, a one-time plan the coach took off sale, a refunded or an ended plan,
 * and every plan of a client whose coach is gone had no way to files that were already delivered (owner #162-2: "The
 * client keeps files already delivered"; #COACH-GONE-FILES: "paying clients keep the content they paid for").
 * Step 1 (DECISION 8045661975): a door leads to a page that lists something, one rule for cards and rows; one slow or
 * failed answer never takes a door or a name away.
 *
 * The real page, Your plans and the payments client run; only the network, storage, theme and navigation are
 * stand-ins, and they answer as the server does: GET /v1/checkout/purchases carries no plan name.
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

const DOOR = "View what's included", OTHER = 'Your other plans', ALONE = 'Your plans';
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
const again = async () => { await act(async () => { mockFocus(); }); await settle(); await settle(); };
const doors = (s: UI) => s.queryAllByTestId('view-deliverables-cta').map((n) => n.props.accessibilityLabel.split(', ')[1]);
const spoken = (s: UI) => s.queryAllByTestId(/^past-plan-/).map((n) => n.props.accessibilityLabel.replace(`${DOOR}, `, ''));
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
    if (typeof held === 'function') return held();
    if (url === COACH) return Promise.resolve({ data: { name: 'Dana Reed' } });
    if (url === PACKAGES) return Promise.resolve({ data: { packages: held ?? [] } });
    if (url === PURCHASES) return Promise.resolve({ data: { purchases: held ?? [], next_cursor: null } });
    if (url === PLANS) return Promise.resolve({ data: { plans: held ?? [] } });
    if (url === RECEIPTS) return Promise.resolve({ data: { receipts: held ?? [], next_cursor: server.more ?? null } });
    if (url.endsWith('/drops')) return Promise.resolve({ data: { drops: held ?? [] } });
    return Promise.reject(new Error(`404 ${url}`));
  });
});


const lostRead = new Error('Network Error');
describe('LS 1226: rows when reads fail', () => {
  // growth-project-backend src/invite-grant/invite-grant.service.ts:89 and :411: a free plan of a code that waits for the agreement
  it.each(['coach-1', null])('LS-1 a free plan that is not on yet (pending_consent) is no row when its list of files fails (coach %s)', async (coach) => {
    mockUser = { id: 'client-1', role: 'student', coach_id: coach };
    server = { [PURCHASES]: [once('p1', 'k1', { status: 'pending_consent', entitlement_active: false, amount_cents: 0, first_charge_cents: null })],
      [PACKAGES]: [pack('k1', 'Free start')], [dropsOf('p1')]: lostRead };
    const s = await open();
    expect(past(s)).toEqual([]);
  });

  it('LS-2 a plan that runs has its card and never a row beside it, whatever of the other reads fails', async () => {
    for (const lost of [[], [RECEIPTS], [PACKAGES], [dropsOf('p1')], [dropsOf('p1'), RECEIPTS, PACKAGES]]) {
      server = { [PACKAGES]: [pack('k1', 'Monthly coaching')], [PURCHASES]: [buy('p1', 'k1')], [PLANS]: [plan('p1', 'k1', 'Monthly coaching')], [dropsOf('p1')]: [file()] };
      for (const url of lost) server[url] = lostRead;
      const s = await open();
      expect([lost.join(), past(s), doors(s)]).toEqual([lost.join(), [], ['Monthly coaching']]);
      await s.unmount();
    }
  });

  it('LS-3 the list of files fails at first, then is there: the row stays and is one row; it was never paid: none in any order', async () => {
    server = { [PURCHASES]: [once('p1', 'gone'), once('p0', 'gone', { status: 'pending', entitlement_active: false })], [RECEIPTS]: [receipt('Six-week block')], [dropsOf('p1')]: lostRead, [dropsOf('p0')]: [file()] };
    const s = await open();
    expect(spoken(s)).toEqual(['Six-week block']);
    server[dropsOf('p1')] = [file()];
    await pull(s);
    expect(spoken(s)).toEqual(['Six-week block']);
    server[PURCHASES] = lostRead;
    await pull(s);
    expect(spoken(s)).toEqual(['Six-week block']);
  });

  it('LS-4 the plans on sale fail when the page opens and are there after a pull: the row has its name', async () => {
    server = { [PACKAGES]: lostRead, [PURCHASES]: [once('p1', 'k1', { status: 'refunded', entitlement_active: false })], [dropsOf('p1')]: [file()] };
    const s = await open();
    expect(spoken(s).filter((n) => n !== 'Dec 1, 2026')).toEqual([]);
    server[PACKAGES] = [pack('k1', 'Six-week block', { billing_type: 'one_time', interval: null })];
    await pull(s);
    expect(spoken(s)).toEqual(['Six-week block']);
  });

  it('LS-5 another person signs in while a list of files is on its way and fails: no row of the first person', async () => {
    let fail: (e: Error) => void = () => undefined;
    server = { [PURCHASES]: [once('p1', 'gone')], [dropsOf('p1')]: () => new Promise((_ok, no) => { fail = no; }) };
    const s = await open();
    expect(past(s)).toEqual([]);
    mockUser = { id: 'client-2', role: 'student', coach_id: 'coach-1' };
    server = {};
    await act(async () => { authEvents.emit('logout'); authEvents.emit('login'); });
    await settle();
    await act(async () => { fail(lostRead); });
    await settle(); await settle();
    expect(past(s)).toEqual([]);
  });
});
