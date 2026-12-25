/**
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

describe('the door to files that were paid for', () => {
  it('a second plan: each card under Your plans has its own', async () => {
    server = {
      [PACKAGES]: [pack('k1', 'Monthly coaching'), pack('k2', 'Mobility extra')],
      [PURCHASES]: [buy('p2', 'k2'), buy('p1', 'k1')],
      [PLANS]: [plan('p2', 'k2', 'Mobility extra'), plan('p1', 'k1', 'Monthly coaching')], [dropsOf('p1')]: [file()], [dropsOf('p2')]: [file('pending')],
    };
    const s = await open();
    const cards = s.getAllByTestId('view-deliverables-cta');
    expect(cards.map((d) => d.props.accessibilityLabel)).toEqual([
      "View what's included in your plan, Mobility extra", "View what's included in your plan, Monthly coaching",
    ]);
    await fireEvent.press(cards[1]);
    expect(mockNavigate).toHaveBeenCalledWith('Deliverables', { purchaseId: 'p1', packageName: 'Monthly coaching' });
    expect(s.queryByTestId('past-plans')).toBeNull();
  });

  it('a one-time plan the coach took off sale', async () => {
    server = {
      [PACKAGES]: [pack('k1', 'Monthly coaching')], [PURCHASES]: [once('p1', 'gone', { first_charge_cents: 29900 })],
      [RECEIPTS]: [receipt('Six-week block', 29900), receipt('Monthly coaching')], [dropsOf('p1')]: [file()],
    };
    const s = await open();
    expect(s.getByText(ALONE).props.accessibilityRole).toBe('header');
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
    expect(s.getByText(ALONE)).toBeTruthy();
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
    expect(s.getByText(ALONE)).toBeTruthy();
    expect(past(s)).toEqual(['p2', 'p1']);
    await fireEvent.press(s.getByLabelText(`${DOOR}, Six-week block`));
    expect(mockNavigate).toHaveBeenCalledWith('Deliverables', { purchaseId: 'p1', packageName: 'Six-week block' });
  });
});

describe('what is no row', () => {
  it.each(['pending', 'payment_failed', 'expired', 'incomplete_expired'])('a checkout that ended as %s: not listed, and its files are not asked for', async (status) => {
    server = {
      [PACKAGES]: [pack('k1', 'Monthly coaching')], [PURCHASES]: [once('p1', 'k1', { status, entitlement_active: false })], [dropsOf('p1')]: [file()],
    };
    const s = await open();
    expect(s.getByText('Monthly coaching')).toBeTruthy();
    expect(s.queryByTestId('past-plans')).toBeNull();
    expect(asked(dropsOf('p1'))).toBe(0);
  });

  it.each(['pending', 'pending_consent', 'payment_failed', 'expired', 'incomplete', 'incomplete_expired'])('a checkout that ended as %s, also when no list can be read, with and without a coach', async (status) => {
    for (const coach of ['coach-1', null]) {
      mockUser = { id: 'client-1', role: 'student', coach_id: coach };
      const failed = Object.assign(new Error('501'), { response: { status: 501 } });
      server = { [PURCHASES]: [once('p1', 'gone', { status, entitlement_active: false }), once('p2', 'gone')], [PLANS]: failed, [dropsOf('p1')]: failed, [dropsOf('p2')]: failed };
      const s = await open();
      expect(past(s)).toEqual(['p2']);
      await s.unmount();
    }
  });

  it('an ended plan with nothing in it', async () => {
    server = {
      [PURCHASES]: [buy('p1', 'k1', { status: 'canceled', entitlement_active: false })],
      [PLANS]: [plan('p1', 'k1', 'Monthly coaching', ENDED)], [dropsOf('p1')]: [],
    };
    const s = await open();
    expect(asked(dropsOf('p1'))).toBeGreaterThan(0);
    expect(s.queryByTestId('past-plans')).toBeNull();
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
    expect(s.queryByTestId('past-plans')).toBeNull();
  });
});

describe('the name of a plan that is not on sale', () => {
  const bought = (over: object = {}) => ({ [PURCHASES]: [once('p1', 'gone', over)], [dropsOf('p1')]: [file()] });
  it.each([
    ['two plans were paid with the same amount', bought(), [receipt('Six-week block'), receipt('Mobility extra')]],
    ['there are more receipts than were read', { ...bought(), more: 'r-50' }, [receipt('Six-week block')]],
    ['it was free', bought({ first_charge_cents: 0 }), []],
    ['the receipts do not load', bought(), new Error('Network Error')],
    ['another plan cost the same, and only its receipt is written', { [PURCHASES]: [once('p1', 'gone'), buy('p2', 'k2')],
      [PLANS]: [plan('p2', 'k2', 'Monthly coaching')], [dropsOf('p1')]: [file()] }, [receipt('Monthly coaching')]],
    ['another plan began with the same amount and renews at another', { [PURCHASES]: [once('p1', 'gone'), buy('p2', 'k2', { amount_cents: 9900 })],
      [PLANS]: [plan('p2', 'k2', 'Monthly coaching')], [dropsOf('p1')]: [file()] }, [receipt('Monthly coaching')]],
    ['another plan renews at the same amount', { [PURCHASES]: [once('p1', 'gone'), buy('p2', 'k2', { first_charge_cents: 0 })],
      [PLANS]: [plan('p2', 'k2', 'Monthly coaching')], [dropsOf('p1')]: [file()] }, [receipt('Monthly coaching')]],
    ['a receipt has no amount', bought(), [receipt('Mobility extra'), { ...receipt('Six-week block'), amount_cents: null }]],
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

  it.each([PURCHASES, PLANS, dropsOf('p1')])('%s has not answered or fails: the page is as it was, with no error of its own; only the list of files leaves the row when it fails, as a card\'s door; pulling asks again', async (url) => {
    for (const answer of [null, new Error('Network Error')]) {
      server = { [PACKAGES]: [pack('k1', 'Monthly coaching')], ...ended('p1', 'Six-week block'), [url]: answer };
      const s = await open();
      const stands = !!answer && url === dropsOf('p1');
      expect(past(s)).toEqual(stands ? ['p1'] : []);
      expect(!!s.queryByTestId('past-plans')).toBe(stands);
      if (stands) {
        expect(s.queryByText(/could not load|did not load|try again/i)).toBeNull();
        server = { ...server, ...ended('p1', 'Six-week block'), [url]: [] };
        await pull(s);
        expect(past(s)).toEqual([]); // read now, and nothing is listed
        server = { ...server, [url]: new Error('Network Error') };
        await pull(s);
        expect(past(s)).toEqual([]); // a later read that fails changes nothing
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
    expect(reads).toBe(2); // Your plans, then the group
    expect(s.getByTestId('your-plans-failed')).toBeTruthy();
    expect(past(s)).toEqual([]);
  });

  it('Your plans did not load at first; Try again there brings the row of the plan that ended (SMALL-TRUTHS-3-M, 7)', async () => {
    server = { [PURCHASES]: [buy('p1', 'k1', { status: 'canceled', entitlement_active: false })], [PLANS]: new Error('Network Error'), [dropsOf('p1')]: [file()] };
    const s = await open();
    expect(past(s)).toEqual([]);
    server[PLANS] = [plan('p1', 'k1', 'Monthly coaching', ENDED)];
    await fireEvent.press(s.getByTestId('your-plans-retry'));
    await settle(); await settle();
    expect(spoken(s)).toEqual(['Monthly coaching']);
  });

  it('without a coach, pulling asks again too', async () => {
    mockUser = { id: 'client-1', role: 'student', coach_id: null };
    server = { ...ended('p1', 'Six-week block'), [PURCHASES]: new Error('Network Error') };
    const s = await open();
    expect(s.queryByTestId('past-plans')).toBeNull();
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
      expect(spoken(s)).toEqual(['Six-week block']);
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

describe('step 1: a card has its door where the files page lists something', () => {
  const card = (drops: unknown) => ({
    [PACKAGES]: [pack('k1', 'Monthly coaching')], [PURCHASES]: [buy('p1', 'k1')], [PLANS]: [plan('p1', 'k1', 'Monthly coaching')], [dropsOf('p1')]: drops,
  });
  const NOT_READ = Object.assign(new Error('501'), { response: { status: 501 } });
  it.each<[string, unknown, boolean]>([
    ['something delivered', [file()], true], ['only what is still to come', [file('pending')], true], ['nothing', [], false],
    ['no answer yet', null, true], ['a read that failed', new Error('Network Error'), true], ['a 501', NOT_READ, true],
  ])('%s', async (_what, drops, stands) => {
    server = card(drops);
    const s = await open();
    expect(s.getByTestId('your-plan-p1')).toBeTruthy();
    expect(doors(s)).toEqual(stands ? ['Monthly coaching'] : []);
    expect(asked(dropsOf('p1'))).toBe(1);
  });

  it('the Current plan card follows the same rule, and one empty plan does not touch the other', async () => {
    server = {
      [PACKAGES]: [pack('k1', 'Monthly coaching'), pack('k2', 'Six-week block', { billing_type: 'one_time', interval: null })],
      [PURCHASES]: [once('p2', 'k2', { created_at: '2026-12-02T12:00:00Z' }), buy('p1', 'k1')], [PLANS]: [plan('p1', 'k1', 'Monthly coaching')],
      [dropsOf('p1')]: [file()], [dropsOf('p2')]: [],
    };
    const s = await open();
    expect(s.getByTestId('current-plan-card')).toBeTruthy();
    expect(doors(s)).toEqual(['Monthly coaching']);
  });

  it('it never blinks while the list is read again, and stays when that read fails', async () => {
    server = card([file()]);
    const s = await open();
    for (const answer of [null, new Error('Network Error'), NOT_READ]) {
      server = card(answer);
      await again();
      expect(doors(s)).toEqual(['Monthly coaching']);
    }
  });

  it.each([['pulled', pull], ['opened again', again]])('an empty plan gets its door when something comes, once the page is %s', async (_how, go) => {
    server = card([]);
    const s = await open();
    expect(doors(s)).toEqual([]);
    for (const answer of [null, new Error('Network Error')]) { // not there and back again on a bad line
      server = card(answer);
      await go(s);
      expect(doors(s)).toEqual([]);
    }
    server = card([file('pending')]);
    await go(s);
    expect(doors(s)).toEqual(['Monthly coaching']);
  });

  it('an older list that comes late does not take the door of a newer one', async () => {
    let late: () => void = () => undefined;
    server = card([file()]);
    const s = await open();
    server = card(() => new Promise((done) => { late = () => done({ data: { drops: [] } }); }));
    await again();
    server = card([file()]);
    await again();
    await act(async () => { late(); });
    await settle();
    expect(doors(s)).toEqual(['Monthly coaching']);
  });

  it('another person on the phone: what was known of the first is forgotten', async () => {
    server = card([]);
    const s = await open();
    expect(doors(s)).toEqual([]);
    mockUser = { id: 'client-2', role: 'student', coach_id: 'coach-1' };
    server = card(null);
    await act(async () => { authEvents.emit('login'); });
    await settle(); await settle();
    expect(doors(s)).toEqual(['Monthly coaching']);
  });

  it('signed out: nothing is asked for', async () => {
    server = card([file()]);
    await open();
    mockGet.mockClear();
    await act(async () => { authEvents.emit('logout'); });
    await settle();
    expect(mockGet).not.toHaveBeenCalled();
  });
});

describe('step 1: the rows', () => {
  const ended = (id: string, day = '2026-12-01') => buy(id, `of-${id}`, { status: 'canceled', entitlement_active: false, created_at: `${day}T12:00:00Z` });
  const endedPlan = (id: string, name: string) => plan(id, `of-${id}`, name, ENDED);

  it('a plan in force without a card, all of it still to come, is a row', async () => {
    server = { [PURCHASES]: [once('p1', 'gone')], [RECEIPTS]: [receipt('Six-week block')], [dropsOf('p1')]: [file('pending'), file('due')] };
    expect(spoken(await open())).toEqual(['Six-week block']);
  });

  it('a name that stands twice has the day it was bought beside it, on the row and spoken; the files page has the name', async () => {
    server = {
      [PURCHASES]: [ended('p3', '2026-10-01'), ended('p2', '2026-03-01'), ended('p1', '2026-02-01')],
      [PLANS]: [endedPlan('p3', 'Monthly coaching'), endedPlan('p2', 'Monthly coaching'), endedPlan('p1', 'Mobility extra')],
      [dropsOf('p1')]: [file()], [dropsOf('p2')]: [file()], [dropsOf('p3')]: [file()],
    };
    const s = await open();
    expect(spoken(s)).toEqual(['Monthly coaching, Oct 1, 2026', 'Monthly coaching, Mar 1, 2026', 'Mobility extra']);
    await fireEvent.press(s.getByText('Monthly coaching, Mar 1, 2026'));
    expect(mockNavigate).toHaveBeenCalledWith('Deliverables', { purchaseId: 'p2', packageName: 'Monthly coaching' });
  });

  it('the same plan bought again: its card has the name, the row of the first one has the day too', async () => {
    server = {
      [PACKAGES]: [pack('k1', 'Monthly coaching')], [PURCHASES]: [buy('p2', 'k1'), ended('p1', '2026-02-01')],
      [PLANS]: [plan('p2', 'k1', 'Monthly coaching'), endedPlan('p1', 'Monthly coaching')], [dropsOf('p1')]: [file()], [dropsOf('p2')]: [file()],
    };
    expect(spoken(await open())).toEqual(['Monthly coaching, Feb 1, 2026']);
  });

  it.each([RECEIPTS, PACKAGES])('a name that stands does not turn into a day when %s fails later', async (url) => {
    const all = {
      [PACKAGES]: [pack('k2', 'Food basics', { billing_type: 'one_time', interval: null })],
      [PURCHASES]: [once('p1', 'gone', { first_charge_cents: 29900, amount_cents: 29900 }), once('p2', 'k2', { status: 'refunded', entitlement_active: false })],
      [RECEIPTS]: [receipt('Six-week block', 29900)], [dropsOf('p1')]: [file()], [dropsOf('p2')]: [file()],
    };
    server = all;
    const s = await open();
    expect(spoken(s).sort()).toEqual(['Food basics', 'Six-week block']);
    server = { ...all, [url]: new Error('Network Error') };
    await again();
    expect(spoken(s).sort()).toEqual(['Food basics', 'Six-week block']);
  });

  const two = () => ({
    [PURCHASES]: [once('p1', 'gone', { first_charge_cents: 29900, amount_cents: 29900 }), ended('p2')],
    [PLANS]: [endedPlan('p2', 'Mobility extra')], [RECEIPTS]: [receipt('Six-week block', 29900)], [dropsOf('p1')]: [file()], [dropsOf('p2')]: [file()],
  });
  it.each([RECEIPTS, dropsOf('p1')])('%s is slow: the other plan has its row, and the late one stands under it', async (url) => {
    let late: (data: object) => void = () => undefined;
    server = { ...two(), [url]: () => new Promise((done) => { late = (data) => done({ data }); }) };
    const s = await open();
    expect(past(s)).toEqual(['p2']);
    await act(async () => { late({ receipts: [receipt('Six-week block', 29900)], next_cursor: null, drops: [file()] }); });
    await settle();
    expect(spoken(s)).toEqual(['Mobility extra', 'Six-week block']);
    server = two();
    await again();
    expect(past(s)).toEqual(['p2', 'p1']); // in the order they came
  });

  it.each<[string, string | null, Error | null, string[]]>([
    ['fails, with a coach: the ended one waits for it', 'coach-1', new Error('Network Error'), ['Six-week block']],
    ['fails, without a coach: the ended one has its day', null, new Error('Network Error'), ['Six-week block', 'Dec 1, 2026']],
    ['hangs, without a coach', null, null, ['Six-week block']], // with one the group waits: what stands above it is not known yet
  ])('a one-time plan has its row, with its name, while the list of renewing plans %s', async (_how, coach, answer, rows) => {
    mockUser = { id: 'client-1', role: 'student', coach_id: coach };
    server = { ...two(), [PLANS]: answer };
    const s = await open();
    expect(spoken(s)).toEqual(rows);
    server = two();
    await again();
    expect(spoken(s)).toEqual(['Six-week block', 'Mobility extra']);
  });

  it('a renewing plan that runs is no row while the list that says so fails, beside a one-time plan that is one', async () => {
    server = { ...two(), [PURCHASES]: [...two()[PURCHASES], buy('p3', 'k3')], [PLANS]: new Error('Network Error'), [dropsOf('p3')]: [file()] };
    expect(past(await open())).toEqual(['p1']);
  });

  it('the plans on sale are not asked for again: the page has them, and a row that needs no name of theirs waits for nothing', async () => {
    server = { [PACKAGES]: [pack('k1', 'Monthly coaching')] };
    await (await open()).unmount();
    const alone = asked(PACKAGES);
    mockGet.mockClear();
    server = { ...server, ...two() };
    expect(past(await open()).sort()).toEqual(['p1', 'p2']);
    expect(asked(PACKAGES)).toBe(alone);
  });

  it('a slow list or slow receipts of another plan do not hold back a card', async () => {
    server = {
      ...two(), [PACKAGES]: [pack('k3', 'Monthly coaching')], [PURCHASES]: [buy('p3', 'k3'), ...two()[PURCHASES]],
      [PLANS]: [plan('p3', 'k3', 'Monthly coaching'), ...two()[PLANS]], [dropsOf('p1')]: null, [RECEIPTS]: null, [dropsOf('p3')]: [],
    };
    const s = await open();
    expect(doors(s)).toEqual([]); // its own answer is there: nothing listed
    expect(past(s)).toEqual(['p2']);
  });
});

describe('step 1: the title', () => {
  const gone = { [dropsOf('p1')]: [file()], [RECEIPTS]: [receipt('Six-week block', 29900)] };
  const p1 = once('p1', 'gone', { first_charge_cents: 29900, amount_cents: 29900, created_at: '2026-11-01T12:00:00Z' });
  const look = (s: UI, title: string) => {
    const { textTransform, fontSize, fontWeight, color, letterSpacing } = StyleSheet.flatten(s.getByText(title).props.style);
    return { textTransform, fontSize, fontWeight, color, letterSpacing };
  };

  it('under Your plans it is "Your other plans", in the same look, both headers', async () => {
    server = { ...gone, [PACKAGES]: [pack('k1', 'Monthly coaching')], [PURCHASES]: [buy('p2', 'k1'), p1], [PLANS]: [plan('p2', 'k1', 'Monthly coaching')] };
    const s = await open();
    expect([s.getByText(ALONE), s.getByText(OTHER)].map((t) => t.props.accessibilityRole)).toEqual(['header', 'header']);
    expect(look(s, OTHER)).toEqual(look(s, ALONE));
    expect(look(s, OTHER).textTransform).toBe('uppercase');
    expect(s.getByText(OTHER).props.numberOfLines).toBeUndefined();
  });

  it('under the Current plan card it is "Your other plans" too', async () => {
    server = { ...gone, [PACKAGES]: [pack('k2', 'Food basics', { billing_type: 'one_time', interval: null })], [PURCHASES]: [once('p2', 'k2'), p1] };
    const s = await open();
    expect(s.getByTestId('current-plan-card')).toBeTruthy();
    expect(s.getByText(OTHER)).toBeTruthy();
    expect(s.queryByText(ALONE)).toBeNull();
  });

  it.each(['coach-1', null])('alone (coach %s) it is "Your plans"', async (coach) => {
    mockUser = { id: 'client-1', role: 'student', coach_id: coach };
    server = { ...gone, [PACKAGES]: coach ? [pack('k1', 'Monthly coaching')] : [], [PURCHASES]: [p1] };
    const s = await open();
    expect(s.getAllByText(ALONE)).toHaveLength(1);
    expect(s.queryByText(OTHER)).toBeNull();
  });

  it('Your plans did not load later on: its title stands above, so the group says other', async () => {
    server = { ...gone, [PURCHASES]: [p1] };
    const s = await open();
    server = { ...server, [PLANS]: new Error('Network Error') };
    await again();
    expect(s.getByTestId('your-plans-failed')).toBeTruthy();
    expect(s.getAllByText(ALONE)).toHaveLength(1);
    expect(s.getByText(OTHER)).toBeTruthy();
    expect(past(s)).toEqual(['p1']);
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
