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
import OldClientPackagesScreen from '../screens/client/OldClientPackagesScreen';
import HeadClientPackagesScreen from '../screens/client/HeadClientPackagesScreen';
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
const openWith = async (Page: React.ComponentType) => { const s = await render(<Page />); await settle(); await settle(); return s; };
const open = () => openWith(ClientPackagesScreen);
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


const HANG = null;
const FAIL = () => new Error('Network Error');
const E501 = () => Object.assign(new Error('501'), { response: { status: 501 } });
const later = () => { let go: (d: object) => void = () => undefined; const read = () => new Promise((r) => { go = (d) => r({ data: d }); }); return { read, go: (d: object) => go(d) }; };
const noCoach = () => { mockUser = { id: 'client-1', role: 'student', coach_id: null }; };
const endedBuy = (id: string, pk: string, over: object = {}) => buy(id, pk, { status: 'canceled', entitlement_active: false, ...over });

describe('LS A: one rule for cards and rows (decision point 2)', () => {
  const one = (drops: unknown) => ({
    [PURCHASES]: [endedBuy('p1', 'gone')], [PLANS]: [plan('p1', 'gone', 'Marathon plan', ENDED)], [dropsOf('p1')]: drops,
  });
  it.each<[string, () => unknown]>([['a read that failed', FAIL], ['a 501', E501]])('A1 an ended plan whose own list was not read (%s) has its door', async (_n, d) => {
    server = one(d());
    const s = await open();
    expect(past(s)).toEqual(['p1']);
  });
  it.each<[string, unknown, string[]]>([['delivered', [file()], ['p1']], ['still to come', [file('pending')], ['p1']], ['on its way', [file('due')], ['p1']], ['nothing', [], []]])('A2 %s', async (_n, d, rows) => {
    server = one(d);
    expect(past(await open())).toEqual(rows);
  });
  it('A3 a row goes when its list is empty later, and comes back when something comes, at its old place', async () => {
    const two = (d: unknown) => ({
      [PURCHASES]: [endedBuy('p1', 'g1'), endedBuy('p2', 'g2')], [PLANS]: [plan('p1', 'g1', 'Marathon plan', ENDED), plan('p2', 'g2', 'Food basics', ENDED)],
      [dropsOf('p1')]: d, [dropsOf('p2')]: [file()],
    });
    server = two([file()]);
    const s = await open();
    expect(past(s)).toEqual(['p1', 'p2']);
    server = two([]); await pull(s);
    expect(past(s)).toEqual(['p2']);
    server = two([file()]); await again();
    expect(past(s)).toEqual(['p1', 'p2']);
  });
  it.each(['paid', 'active', 'trialing', 'past_due', 'unpaid', 'canceled', 'refunded', 'disputed', 'chargeback_lost', 'revoked', 'paused', 'pending_consent'])('A4 status %s without a card: with files a row, without files none, with and without a coach', async (status) => {
    for (const coach of ['coach-1', null]) for (const [d, rows] of [[[file()], ['p1']], [[file('pending')], ['p1']], [[], []]] as [unknown[], string[]][]) {
      mockUser = { id: 'client-1', role: 'student', coach_id: coach };
      server = { [PURCHASES]: [once('p1', 'gone', { status, entitlement_active: status === 'paid' || status === 'active' })], [RECEIPTS]: [receipt('Six-week block')], [dropsOf('p1')]: d };
      const s = await open();
      expect([status, coach, past(s)]).toEqual([status, coach, rows]);
      expect(s.queryAllByTestId('view-deliverables-cta')).toHaveLength(0);
      await s.unmount();
    }
  });
  it.each(['pending', 'payment_failed', 'expired', 'incomplete', 'incomplete_expired'])('A5 never paid (%s): nothing, without a coach too', async (status) => {
    noCoach();
    server = { [PURCHASES]: [once('p1', 'gone', { status, entitlement_active: false })], [dropsOf('p1')]: [file()] };
    const s = await open();
    expect(past(s)).toEqual([]);
    expect(asked(dropsOf('p1'))).toBe(0);
  });
  it('A6 a plan is never on a card and in a row at once, through a switch of the current plan', async () => {
    const packs = [pack('k1', 'Block one', { billing_type: 'one_time', interval: null }), pack('k2', 'Block two', { billing_type: 'one_time', interval: null })];
    server = { [PACKAGES]: packs, [PURCHASES]: [once('p1', 'k1')], [dropsOf('p1')]: [file()] };
    const s = await open();
    expect([doors(s), past(s)]).toEqual([['Block one'], []]);
    server = { [PACKAGES]: packs, [PURCHASES]: [once('p2', 'k2', { created_at: '2026-12-05T12:00:00Z' }), once('p1', 'k1')], [dropsOf('p1')]: [file()], [dropsOf('p2')]: [] };
    await pull(s);
    expect([doors(s), past(s)]).toEqual([[], ['p1']]);
    expect(s.getByText(OTHER)).toBeTruthy();
    server = { ...server, [dropsOf('p2')]: [file()] };
    await again();
    expect([doors(s), past(s)]).toEqual([['Block two'], ['p1']]);
  });
  it('A7 the last plan ended while the page is open: card, then row, title "Your plans"', async () => {
    server = { [PACKAGES]: [pack('k1', 'Monthly coaching')], [PURCHASES]: [buy('p1', 'k1')], [PLANS]: [plan('p1', 'k1', 'Monthly coaching')], [dropsOf('p1')]: [file()] };
    const s = await open();
    expect([doors(s), past(s)]).toEqual([['Monthly coaching'], []]);
    server = { ...server, [PURCHASES]: [endedBuy('p1', 'k1')], [PLANS]: [plan('p1', 'k1', 'Monthly coaching', ENDED)] };
    await pull(s);
    expect([doors(s), spoken(s)]).toEqual([[], ['Monthly coaching']]);
    expect(s.queryByText(OTHER)).toBeNull();
  });
});

describe('LS B: one slow or dead answer (decision point 6)', () => {
  const two = () => ({
    [PURCHASES]: [once('p1', 'gone', { first_charge_cents: 29900, amount_cents: 29900 }), endedBuy('p2', 'g2')],
    [PLANS]: [plan('p2', 'g2', 'Mobility extra', ENDED)], [RECEIPTS]: [receipt('Six-week block', 29900)], [dropsOf('p1')]: [file()], [dropsOf('p2')]: [file()],
  });
  it('B1 no coach, the list of renewing plans hangs: the one-time plan has its row', async () => {
    noCoach(); server = { ...two(), [PLANS]: HANG };
    expect(past(await open())).toContain('p1');
  });
  it('B2 no coach, the list of renewing plans fails: the one-time plan has its row', async () => {
    noCoach(); server = { ...two(), [PLANS]: FAIL() };
    expect(past(await open())).toContain('p1');
  });
  it('B2b with a coach, the list of renewing plans fails: at the head no row, with the fix the one-time plan has its row and the ended one waits', async () => {
    server = { ...two(), [PLANS]: FAIL() };
    const head = await openWith(HeadClientPackagesScreen);
    expect(past(head)).toEqual([]);
    await head.unmount();
    expect(past(await open())).toEqual(['p1']);
  });
  it('B5h the head: B5 as it stands there', async () => {
    server = { ...two(), [RECEIPTS]: FAIL() };
    const s = await openWith(HeadClientPackagesScreen);
    expect(spoken(s).sort()).toEqual(['Dec 1, 2026', 'Mobility extra']);
    for (const next of [two(), { ...two(), [RECEIPTS]: FAIL() }, { ...two(), [RECEIPTS]: HANG }]) {
      server = next; await again();
      expect(spoken(s).sort()).toEqual(['Mobility extra', 'Six-week block']);
    }
  });
  it('B3 no coach, the packages hang: the ended plan, whose name is known, has its row', async () => {
    noCoach(); server = { ...two(), [PACKAGES]: HANG };
    expect(past(await open())).toContain('p2');
  });
  it('B4 no coach, the packages fail: both rows', async () => {
    noCoach(); server = { ...two(), [PACKAGES]: FAIL() };
    expect(past(await open()).sort()).toEqual(['p1', 'p2']);
  });
  it('B5 receipts fail first: the day; they come later: the name; they fail again: still the name', async () => {
    server = { ...two(), [RECEIPTS]: FAIL() };
    const s = await open();
    const said = () => spoken(s).sort();
    expect(said()).toEqual(['Dec 1, 2026', 'Mobility extra']);
    server = two(); await again();
    expect(said()).toEqual(['Mobility extra', 'Six-week block']);
    server = { ...two(), [RECEIPTS]: FAIL() }; await again();
    expect(said()).toEqual(['Mobility extra', 'Six-week block']);
    server = { ...two(), [RECEIPTS]: HANG }; await again();
    expect(said()).toEqual(['Mobility extra', 'Six-week block']);
  });
  it('B6 a dead list and then pulls: the card keeps its door, the other rows stand, nothing doubles', async () => {
    server = { ...two(), [PACKAGES]: [pack('k3', 'Monthly coaching')], [PURCHASES]: [buy('p3', 'k3'), ...two()[PURCHASES]], [PLANS]: [plan('p3', 'k3', 'Monthly coaching'), ...two()[PLANS]], [dropsOf('p3')]: HANG, [dropsOf('p1')]: HANG };
    const s = await open();
    for (let i = 0; i < 3; i++) { expect([doors(s), past(s)]).toEqual([['Monthly coaching'], ['p2']]); await pull(s); }
  });
  it('B7 the purchases hang: the card has its door', async () => {
    let n = 0;
    server = { [PACKAGES]: [pack('k1', 'Monthly coaching')], [PLANS]: [plan('p1', 'k1', 'Monthly coaching')], [dropsOf('p1')]: [file()],
      [PURCHASES]: () => (n++ < 2 ? Promise.resolve({ data: { purchases: [buy('p1', 'k1')] } }) : new Promise(() => undefined)) };
    const s = await open();
    expect(doors(s)).toEqual(['Monthly coaching']);
  });
  /** How often each address is asked on one opening whose two page reads answer apart, as on a phone. */
  const countOn = async (Page: React.ComponentType, what: Record<string, unknown>) => {
    server = what;
    const answers = mockGet.getMockImplementation();
    let k = 0;
    mockGet.mockImplementation((url: string) => (url === PURCHASES ? new Promise((r) => { const wait = 5 + 15 * k++; setTimeout(() => r(answers?.(url)), wait); }) : answers?.(url)));
    const s = await render(<Page />);
    await act(async () => { await new Promise((r) => setTimeout(r, 700)); });
    const n = [RECEIPTS, PLANS, PACKAGES, PURCHASES, dropsOf('p1'), dropsOf('p2')].map((u) => asked(u));
    await s.unmount();
    mockGet.mockImplementation(answers as never); mockGet.mockClear();
    return n;
  };
  it('B8 requests of one opening: before the step, at the head, with the fix', async () => {
    const card = { [PACKAGES]: [pack('k1', 'Monthly coaching')], [PURCHASES]: [buy('p1', 'k1')], [PLANS]: [plan('p1', 'k1', 'Monthly coaching')], [dropsOf('p1')]: [file()] };
    const cases = { namelessWithFiles: { ...two(), [RECEIPTS]: [] }, namelessEmpty: { ...two(), [RECEIPTS]: [], [dropsOf('p1')]: [], [dropsOf('p2')]: [] }, named: two(), oneCard: card };
    await countOn(OldClientPackagesScreen, card);
    const out: Record<string, number[][]> = {};
    for (const [n, what] of Object.entries(cases)) out[n] = [await countOn(OldClientPackagesScreen, what), await countOn(HeadClientPackagesScreen, what), await countOn(ClientPackagesScreen, what)];
    console.warn('LS-COUNT [receipts, plans, packages, purchases, drops1, drops2] old, head, fix', JSON.stringify(out));
    expect(out.oneCard[1][0]).toBe(0);
    expect(out.namelessEmpty[1][0]).toBeLessThanOrEqual(2);
  }, 60000);
});

describe('LS C: names (points 3, 4, 5)', () => {
  it('C1 the Current plan card and an older purchase of the same one-time plan: the row has its day', async () => {
    const k = pack('k1', 'Six-week block', { billing_type: 'one_time', interval: null });
    server = { [PACKAGES]: [k], [PURCHASES]: [once('p2', 'k1'), once('p1', 'k1', { status: 'refunded', entitlement_active: false, created_at: '2026-02-01T12:00:00Z' })], [dropsOf('p1')]: [file()], [dropsOf('p2')]: [file()] };
    const s = await open();
    expect(s.getByTestId('current-plan-card')).toBeTruthy();
    expect(spoken(s)).toEqual(['Six-week block, Feb 1, 2026']);
  });
  it('C2 the same off-sale plan bought twice: one name from the receipts, two days', async () => {
    server = { [PURCHASES]: [once('p2', 'gone', { created_at: '2026-06-01T12:00:00Z' }), once('p1', 'gone', { created_at: '2026-02-01T12:00:00Z' })], [RECEIPTS]: [receipt('Six-week block'), receipt('Six-week block')], [dropsOf('p1')]: [file()], [dropsOf('p2')]: [file()] };
    expect(spoken(await open())).toEqual(['Six-week block, Jun 1, 2026', 'Six-week block, Feb 1, 2026']);
  });
  it('C3 a plan of the same name that is not on the page takes no day', async () => {
    server = { [PURCHASES]: [endedBuy('p2', 'g'), endedBuy('p1', 'g', { created_at: '2026-02-01T12:00:00Z' })], [PLANS]: [plan('p2', 'g', 'Marathon plan', ENDED), plan('p1', 'g', 'Marathon plan', ENDED)], [dropsOf('p1')]: [file()], [dropsOf('p2')]: [] };
    expect(spoken(await open())).toEqual(['Marathon plan']);
  });
  it('C4 free, unknown and other-currency amounts are never matched to a receipt of another plan', async () => {
    for (const [mine, other] of [[{ first_charge_cents: 0 }, { first_charge_cents: 0 }], [{ first_charge_cents: null }, {}], [{ currency: 'eur' }, {}], [{}, { first_charge_cents: null, amount_cents: 100 }]] as [object, object][]) {
      server = { [PURCHASES]: [once('p1', 'gone', mine), buy('p2', 'k2', other)], [PLANS]: [plan('p2', 'k2', 'Monthly coaching')], [RECEIPTS]: [receipt('Monthly coaching'), receipt('Monthly coaching', 0)], [dropsOf('p1')]: [file()] };
      const s = await open();
      expect(spoken(s)).toEqual(['Dec 1, 2026']);
      await s.unmount();
    }
  });
});

describe('LS D: another person on the phone (point 7)', () => {
  it.each([['coach-1'], [null]])('D1 slow answers of the first (plans, receipts, packages, lists) reach nothing of the second (coach %s)', async (coach) => {
    mockUser = { id: 'client-1', role: 'student', coach_id: coach };
    server = { [PURCHASES]: [once('p1', 'gone')], [RECEIPTS]: [receipt('Secret block')], [dropsOf('p1')]: [file()] };
    const s = await open();
    expect(spoken(s)).toEqual(['Secret block']);
    const held = [PLANS, RECEIPTS, PACKAGES, PURCHASES, dropsOf('p1')].map((u) => [u, later()] as const);
    server = Object.fromEntries(held.map(([u, l]) => [u, l.read]));
    await act(async () => { mockFocus(); }); await settle();
    await act(async () => { authEvents.emit('logout'); }); await settle();
    expect(s.queryByText('Secret block')).toBeNull();
    mockUser = { id: 'client-2', role: 'student', coach_id: coach };
    server = { [PURCHASES]: [once('p9', 'gone')], [RECEIPTS]: HANG, [dropsOf('p9')]: [file()] };
    await act(async () => { authEvents.emit('login'); }); await settle(); await settle();
    await act(async () => { held.forEach(([, l]) => l.go({ plans: [plan('p1', 'gone', 'Secret block', ENDED)], receipts: [receipt('Secret block')], next_cursor: null, packages: [pack('gone', 'Secret block')], purchases: [once('p1', 'gone')], drops: [file()] })); });
    await settle(); await settle();
    expect(s.queryByText(/Secret block/)).toBeNull();
    expect(past(s)).not.toContain('p1');
    server = { ...server, [RECEIPTS]: [] }; await pull(s);
    expect(spoken(s)).toEqual(['Dec 1, 2026']);
  });
  it('D2 an empty plan of the first does not close the door of the second, whose list hangs', async () => {
    const card = (d: unknown) => ({ [PACKAGES]: [pack('k1', 'Monthly coaching')], [PURCHASES]: [buy('p1', 'k1')], [PLANS]: [plan('p1', 'k1', 'Monthly coaching')], [dropsOf('p1')]: d });
    server = card([]);
    const s = await open();
    expect(doors(s)).toEqual([]);
    await act(async () => { authEvents.emit('logout'); }); await settle();
    mockUser = { id: 'client-2', role: 'student', coach_id: 'coach-1' }; server = card(HANG);
    await act(async () => { authEvents.emit('login'); }); await settle(); await settle();
    expect(doors(s)).toEqual(['Monthly coaching']);
  });
});

describe('LS E: the page around it', () => {
  it('E1 a client who joins a coach on this page keeps the doors', async () => {
    noCoach();
    const all = { [PACKAGES]: [pack('k1', 'Monthly coaching')], [PURCHASES]: [endedBuy('p1', 'gone')], [PLANS]: [plan('p1', 'gone', 'Marathon plan', ENDED)], [dropsOf('p1')]: [file()] };
    server = all;
    const s = await open();
    expect(spoken(s)).toEqual(['Marathon plan']);
    mockUser = { id: 'client-1', role: 'student', coach_id: 'coach-2' };
    await again();
    expect(s.queryByTestId('client-packages-coachless')).toBeNull();
    expect(spoken(s)).toEqual(['Marathon plan']);
    expect(s.getAllByText(ALONE)).toHaveLength(1);
  });
  it('E2 the page can still be bought from while the lists hang', async () => {
    server = { [PACKAGES]: [pack('k1', 'Monthly coaching')], [PURCHASES]: [endedBuy('p1', 'gone')], [PLANS]: [plan('p1', 'gone', 'Marathon plan', ENDED)], [dropsOf('p1')]: HANG };
    const s = await open();
    expect(s.getByTestId('plan-offer-k1')).toBeTruthy();
  });
});
