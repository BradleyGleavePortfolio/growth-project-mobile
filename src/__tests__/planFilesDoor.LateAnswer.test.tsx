/**
 * PLAN-FILES-DOOR-M: a client who paid for files always finds the door to them. Before, "View what's included" stood
 * on the current plan alone, so a second plan, a one-time plan the coach took off sale, a refunded or an ended plan,
 * and every plan of a client whose coach is gone had no way to files that were already delivered (owner #162-2: "The
 * client keeps files already delivered"; #COACH-GONE-FILES: "paying clients keep the content they paid for").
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

import ClientPackagesScreen from '../screens/client/ClientPackagesScreenLateAnswer';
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

describe('the door to files that were paid for', () => {
  it('a second plan: each card under Your plans has its own', async () => {
    server = {
      [PACKAGES]: [pack('k1', 'Monthly coaching'), pack('k2', 'Mobility extra')],
      [PURCHASES]: [buy('p2', 'k2'), buy('p1', 'k1')],
      [PLANS]: [plan('p2', 'k2', 'Mobility extra'), plan('p1', 'k1', 'Monthly coaching')],
    };
    const s = await open();
    const doors = s.getAllByTestId('view-deliverables-cta');
    expect(doors).toHaveLength(2);
    expect(doors.map((d) => d.props.accessibilityLabel)).toEqual([
      "View what's included in your plan, Mobility extra", "View what's included in your plan, Monthly coaching",
    ]);
    await fireEvent.press(doors[1]);
    expect(mockNavigate).toHaveBeenCalledWith('Deliverables', { purchaseId: 'p1', packageName: 'Monthly coaching' });
    expect(s.queryByText('Past plans')).toBeNull();
  });

  it('a one-time plan the coach took off sale', async () => {
    server = {
      [PACKAGES]: [pack('k1', 'Monthly coaching')], [PURCHASES]: [once('p1', 'gone', { first_charge_cents: 29900 })],
      [RECEIPTS]: [receipt('Six-week block', 29900), receipt('Monthly coaching')], [dropsOf('p1')]: [file()],
    };
    const s = await open();
    expect(s.getByText('Past plans').props.accessibilityRole).toBe('header');
    expect(s.getByText('Six-week block')).toBeTruthy();
    await fireEvent.press(s.getByLabelText(`${DOOR}, Six-week block`));
    expect(mockNavigate).toHaveBeenCalledWith('Deliverables', { purchaseId: 'p1', packageName: 'Six-week block' });
  });

  it('a refunded plan, and nothing is said there about money or buying', async () => {
    server = {
      [PACKAGES]: [pack('k1', 'Six-week block', { billing_type: 'one_time', interval: null, amount_cents: 29900 })],
      [PURCHASES]: [once('p1', 'k1', { status: 'refunded', entitlement_active: false })], [dropsOf('p1')]: [file(), file('pending')],
    };
    const s = await open();
    expect(past(s)).toEqual(['p1']);
    const row = s.getByTestId('past-plan-p1');
    const words: string[] = [];
    const walk = (n: unknown) => {
      if (typeof n === 'string') { if (/[a-z]/i.test(n)) words.push(n); } // the arrow is a letter of the icon font
      else (n as { children?: unknown[] }).children?.forEach(walk);
    };
    walk(row);
    expect(words).toEqual(['Six-week block', DOOR]);
    await fireEvent.press(row);
    expect(mockNavigate).toHaveBeenCalledWith('Deliverables', { purchaseId: 'p1', packageName: 'Six-week block' });
  });

  it('an ended plan', async () => {
    server = {
      [PURCHASES]: [buy('p1', 'gone', { status: 'canceled', entitlement_active: false })],
      [PLANS]: [plan('p1', 'gone', 'Monthly coaching', ENDED)], [dropsOf('p1')]: [file()],
    };
    const s = await open();
    expect(s.getByText('Past plans')).toBeTruthy();
    await fireEvent.press(s.getByLabelText(`${DOOR}, Monthly coaching`));
    expect(mockNavigate).toHaveBeenCalledWith('Deliverables', { purchaseId: 'p1', packageName: 'Monthly coaching' });
    expect(asked(RECEIPTS)).toBe(0); // its name is known, so the receipts are not read
  });

  it('a client with no coach: every plan with files, one still paid for too', async () => {
    mockUser = { id: 'client-1', role: 'student', coach_id: null };
    server = {
      [PURCHASES]: [buy('p2', 'k2'), once('p1', 'k1', { first_charge_cents: 29900 })], [PLANS]: [plan('p2', 'k2', 'Monthly coaching')],
      [RECEIPTS]: [receipt('Monthly coaching'), receipt('Six-week block', 29900)], [dropsOf('p2')]: [file()], [dropsOf('p1')]: [file()],
    };
    const s = await open();
    expect(s.getByTestId('client-packages-coachless')).toBeTruthy();
    expect(s.getByText('Past plans')).toBeTruthy();
    expect(past(s)).toEqual(['p2', 'p1']);
    await fireEvent.press(s.getByLabelText(`${DOOR}, Six-week block`));
    expect(mockNavigate).toHaveBeenCalledWith('Deliverables', { purchaseId: 'p1', packageName: 'Six-week block' });
  });
});

describe('what does not stand under Past plans', () => {
  it.each(['pending', 'payment_failed', 'expired', 'incomplete_expired'])('a checkout that ended as %s: not listed, and its files are not asked for', async (status) => {
    server = {
      [PACKAGES]: [pack('k1', 'Monthly coaching')], [PURCHASES]: [once('p1', 'k1', { status, entitlement_active: false })], [dropsOf('p1')]: [file()],
    };
    const s = await open();
    expect(s.getByText('Monthly coaching')).toBeTruthy();
    expect(s.queryByText('Past plans')).toBeNull();
    expect(asked(dropsOf('p1'))).toBe(0);
  });

  it.each([['nothing in it', []], ['only what was still to come', [file('pending'), file('due')]]])('an ended plan with %s', async (_what, drops) => {
    server = {
      [PURCHASES]: [buy('p1', 'k1', { status: 'canceled', entitlement_active: false })],
      [PLANS]: [plan('p1', 'k1', 'Monthly coaching', ENDED)], [dropsOf('p1')]: drops,
    };
    const s = await open();
    expect(asked(dropsOf('p1'))).toBeGreaterThan(0);
    expect(s.queryByText('Past plans')).toBeNull();
  });

  it('a plan that has a card already: Your plans, or the Current plan card', async () => {
    server = {
      [PACKAGES]: [pack('k1', 'Monthly coaching'), pack('k2', 'Six-week block', { billing_type: 'one_time', interval: null })],
      [PURCHASES]: [once('p2', 'k2', { created_at: '2026-12-02T12:00:00Z' }), buy('p1', 'k1')], [PLANS]: [plan('p1', 'k1', 'Monthly coaching')],
      [dropsOf('p1')]: [file()], [dropsOf('p2')]: [file()],
    };
    const s = await open();
    expect(s.getByTestId('current-plan-card')).toBeTruthy();
    expect(s.getAllByTestId('view-deliverables-cta')).toHaveLength(2);
    expect(s.queryByText('Past plans')).toBeNull();
  });
});

describe('the name of a plan that is not on sale', () => {
  const bought = (over: object = {}) => ({ [PURCHASES]: [once('p1', 'gone', over)], [dropsOf('p1')]: [file()] });
  it.each([
    ['two plans were paid with the same amount', bought(), [receipt('Six-week block'), receipt('Mobility extra')]],
    ['there are more receipts than were read', { ...bought(), more: 'r-50' }, [receipt('Six-week block')]],
    ['it was free', bought({ first_charge_cents: 0 }), []],
    ['the receipts do not load', bought(), new Error('Network Error')],
  ])('is never guessed: the day it was bought stands there when %s', async (_why, rows, receipts) => {
    server = { ...rows, [RECEIPTS]: receipts };
    const s = await open();
    await fireEvent.press(s.getByLabelText(`${DOOR}, Dec 1, 2026`));
    expect(mockNavigate).toHaveBeenCalledWith('Deliverables', { purchaseId: 'p1', packageName: undefined });
  });
});

describe('reading', () => {
  const ended = (id: string, name: string) => ({
    [PURCHASES]: [buy(id, 'gone', { status: 'canceled', entitlement_active: false })],
    [PLANS]: [plan(id, 'gone', name, ENDED)], [dropsOf(id)]: [file()],
  });

  it.each([PURCHASES, PLANS, dropsOf('p1')])('%s has not answered or fails: the page is as it was, with no error of its own; pulling asks again', async (url) => {
    for (const answer of [null, new Error('Network Error')]) {
      server = { [PACKAGES]: [pack('k1', 'Monthly coaching')], ...ended('p1', 'Six-week block'), [url]: answer };
      const s = await open();
      expect(s.queryByText('Past plans')).toBeNull();
      expect(past(s)).toEqual([]);
      if (answer && url === dropsOf('p1')) {
        expect(s.queryByText(/could not load|did not load|try again/i)).toBeNull();
        server = { ...server, ...ended('p1', 'Six-week block') };
        await pull(s);
        expect(past(s)).toEqual(['p1']);
      }
      await s.unmount();
    }
  });

  it('Your plans did not load and the next read of them did: a plan that runs is never called past', async () => {
    const running = [plan('p2', 'k2', 'Mobility extra'), plan('p1', 'k1', 'Monthly coaching')];
    server = {
      [PACKAGES]: [pack('k1', 'Monthly coaching'), pack('k2', 'Mobility extra')], [PURCHASES]: [buy('p2', 'k2'), buy('p1', 'k1')],
      [PLANS]: new Error('Network Error'), [dropsOf('p1')]: [file()], [dropsOf('p2')]: [file()],
    };
    const s = await open();
    expect(s.getByTestId('your-plans-failed')).toBeTruthy();
    const answers = mockGet.getMockImplementation();
    let reads = 0;
    mockGet.mockImplementation((url: string) => (url === PLANS && reads++ > 0 ? Promise.resolve({ data: { plans: running } }) : answers?.(url)));
    await pull(s);
    expect(reads).toBe(2); // Your plans, then Past plans
    expect(s.getByTestId('your-plans-failed')).toBeTruthy();
    expect(past(s)).toEqual([]);
  });

  it('without a coach, pulling asks again too', async () => {
    mockUser = { id: 'client-1', role: 'student', coach_id: null };
    server = { ...ended('p1', 'Six-week block'), [PURCHASES]: new Error('Network Error') };
    const s = await open();
    expect(s.queryByText('Past plans')).toBeNull();
    server = ended('p1', 'Six-week block');
    await pull(s);
    expect(past(s)).toEqual(['p1']);
  });

  it('a later read that fails leaves the doors that stand there', async () => {
    server = ended('p1', 'Six-week block');
    const s = await open();
    expect(past(s)).toEqual(['p1']);
    for (const url of [PURCHASES, PLANS, dropsOf('p1')]) {
      server = { ...ended('p1', 'Six-week block'), [url]: new Error('Network Error') };
      await act(async () => { mockFocus(); });
      await settle(); await settle();
      expect(past(s)).toEqual(['p1']);
    }
  });

  it('an older answer that comes late does not replace a newer one', async () => {
    server = ended('p1', 'Six-week block');
    const s = await open();
    let late: () => void = () => undefined;
    const answers = mockGet.getMockImplementation();
    mockGet.mockImplementation((url: string) =>
      url === dropsOf('p1') ? new Promise((r) => { late = () => r({ data: { drops: [file()] } }); }) : answers?.(url));
    await act(async () => { mockFocus(); });
    await settle();
    server = ended('p2', 'Marathon plan');
    await act(async () => { mockFocus(); });
    await settle(); await settle();
    expect(past(s)).toEqual(['p2']);
    await act(async () => { late(); });
    await settle();
    expect(past(s)).toEqual(['p2']);
  });

  it.each(['coach-1', null])('two people on one phone (coach %s): nothing of the first stays, not even a late answer', async (coach) => {
    mockUser = { id: 'client-1', role: 'student', coach_id: coach };
    server = ended('p1', 'Six-week block');
    const s = await open();
    expect(past(s)).toEqual(['p1']);
    // The first one's files are asked for once more and answer only after the second has signed in.
    let late: () => void = () => undefined;
    const answers = mockGet.getMockImplementation();
    mockGet.mockImplementation((url: string) =>
      url === dropsOf('p1') ? new Promise((r) => { late = () => r({ data: { drops: [file()] } }); }) : answers?.(url));
    await act(async () => { mockFocus(); });
    await settle();
    mockUser = { id: 'client-2', role: 'student', coach_id: coach };
    server = { [PURCHASES]: new Error('Network Error') };
    await act(async () => { authEvents.emit('login'); });
    await settle();
    await act(async () => { late(); });
    await settle();
    expect(past(s)).toEqual([]);
    expect(s.queryByText('Six-week block')).toBeNull();
    server = ended('p9', 'Marathon plan');
    await pull(s);
    expect(past(s)).toEqual(['p9']);
  });
});

it('a row is 44 points high to tap, and a long name takes the lines it needs', async () => {
  const name = 'Twelve weeks of strength, mobility and food for people who sit all day';
  server = {
    [PURCHASES]: [buy('p1', 'gone', { status: 'canceled', entitlement_active: false })],
    [PLANS]: [plan('p1', 'gone', name, ENDED)], [dropsOf('p1')]: [file()],
  };
  const s = await open();
  expect(StyleSheet.flatten(s.getByTestId('past-plan-p1').props.style).minHeight).toBeGreaterThanOrEqual(44);
  for (const words of [name, DOOR]) {
    expect(s.getByText(words).props.numberOfLines).toBeUndefined();
    expect(s.getByText(words).props.maxFontSizeMultiplier).toBeUndefined();
  }
});
