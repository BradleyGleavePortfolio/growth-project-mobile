/** Review seat LO, round 2 of growth-project-mobile#1218: attack cases on the step of DECISION 8045661975. Never merged. */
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
jest.mock('../screens/client/packageDetail/PastPlans', () => jest.requireActual('../screens/client/packageDetail/PastPlansLoFix'));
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

const CARD_SALE = { billing_type: 'one_time', interval: null };
const over = (id: string, day = '2026-11-01', more: object = {}) =>
  buy(id, `of-${id}`, { status: 'canceled', entitlement_active: false, created_at: `${day}T12:00:00Z`, ...more });
const overPlan = (id: string, name: string) => plan(id, `of-${id}`, name, ENDED);
const NOT_HERE = Object.assign(new Error('501'), { response: { status: 501 } });

describe('LO2 A: an ended plan whose list could not be read', () => {
  it.each([['a failed read', new Error('Network Error')], ['a 501', NOT_HERE]])('%s: the door stands (point 2 of the decision)', async (_w, answer) => {
    server = { [PURCHASES]: [over('p1')], [PLANS]: [overPlan('p1', 'Six-week block')], [dropsOf('p1')]: answer };
    expect(past(await open())).toEqual(['p1']);
  });
});

describe('LO2 A2: the rows wait while the list is on its way, and an empty plan has none after a good read', () => {
  it('waiting, failed, read as empty', async () => {
    const all = { [PURCHASES]: [over('p1')], [PLANS]: [overPlan('p1', 'Six-week block')] };
    server = { ...all, [dropsOf('p1')]: null };
    const s = await open();
    expect(past(s)).toEqual([]);
    server = { ...all, [dropsOf('p1')]: new Error('Network Error') };
    await pull(s);
    expect(past(s)).toEqual(['p1']);
    server = { ...all, [dropsOf('p1')]: [] };
    await pull(s);
    expect(past(s)).toEqual([]);
    server = { ...all, [dropsOf('p1')]: new Error('Network Error') };
    await pull(s);
    expect(past(s)).toEqual([]);
  });
});

describe('LO2 G: any order and any failure of the answers', () => {
  const random = (seed: number) => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  it.each(Array.from({ length: 20 }, (_, i) => [i + 201, i % 3 === 2 ? null : 'coach-1'] as [number, string | null]))('seed %s (coach %s)', async (seed, coach) => {
    const rnd = random(seed * 7919);
    mockUser = { id: 'client-1', role: 'student', coach_id: coach };
    server = {
      [PACKAGES]: coach ? [pack('k1', 'Monthly coaching'), pack('k5', 'Food basics', CARD_SALE)] : new Error('404'),
      [PURCHASES]: [
        buy('p1', 'k1'), over('p2', '2026-10-01', { package_id: 'k1' }), once('p3', 'gone', { first_charge_cents: 29900, amount_cents: 29900, created_at: '2026-09-01T12:00:00Z' }),
        once('p4', 'k5', { status: 'refunded', entitlement_active: false, first_charge_cents: 1900, amount_cents: 1900 }), over('p6', '2026-03-01'), once('p7', 'k5', { status: 'pending', entitlement_active: false }),
      ],
      [PLANS]: [plan('p1', 'k1', 'Monthly coaching'), plan('p2', 'k1', 'Monthly coaching', ENDED), overPlan('p6', 'Nothing in it')],
      [RECEIPTS]: [receipt('Six-week block', 29900), receipt('Monthly coaching'), receipt('Food basics', 1900)],
      [dropsOf('p1')]: [file()], [dropsOf('p2')]: [file()], [dropsOf('p3')]: [file('pending')], [dropsOf('p4')]: [file()], [dropsOf('p6')]: [], [dropsOf('p7')]: [file()],
    };
    const answers = mockGet.getMockImplementation() as (u: string) => Promise<unknown>;
    let faults = 0;
    mockGet.mockImplementation((u: string) => {
      const fails = rnd() < faults;
      const dead = rnd() < faults / 3;
      return new Promise((d) => { if (!dead) setTimeout(d, Math.floor(rnd() * 25)); }).then(() => (fails ? Promise.reject(new Error('Network Error')) : answers(u)));
    });
    const s = await render(<ClientPackagesScreen />);
    let rowsWere: string[] = [];
    let saidWere: Record<string, string> = {};
    let cardStood = false;
    const watch = async (ms: number) => {
      for (const end = Date.now() + ms; Date.now() < end;) {
        await act(async () => { await new Promise((r) => setTimeout(r, 1)); });
        const rows = past(s);
        const said = Object.fromEntries(rows.map((id, i) => [id, spoken(s)[i]]));
        expect(rows.slice(0, rowsWere.length)).toEqual(rowsWere); // none goes, none moves
        for (const id of Object.keys(saidWere)) if (!/^Dec|^Sep|^Oct/.test(saidWere[id])) expect(said[id].startsWith(saidWere[id].split(',')[0])).toBe(true);
        expect(rows).not.toContain('p6'); expect(rows).not.toContain('p7');
        if (coach) {
          expect(rows).not.toContain('p1');
          const card = s.queryByTestId('your-plan-p1');
          if (card) { cardStood = true; expect(doors(s)).toEqual(['Monthly coaching']); }
          else expect(cardStood).toBe(false);
          if (rows.length && card) expect(s.queryByText(OTHER)).toBeTruthy();
        } else if (rows.length) expect(s.queryByText(ALONE)).toBeTruthy();
        rowsWere = rows; saidWere = said;
      }
    };
    await watch(200);
    const all = coach ? ['p2', 'p3', 'p4'] : ['p1', 'p2', 'p3', 'p4'];
    expect([...rowsWere].sort()).toEqual(all);
    expect(saidWere.p3).toBe('Six-week block');
    expect(saidWere.p4).toBe('Food basics');
    expect(saidWere.p2).toBe('Monthly coaching, Oct 1, 2026');
    faults = 0.35;
    for (let i = 0; i < 4; i++) {
      await act(async () => { mockFocus(); });
      await watch(10 + Math.floor(rnd() * 60));
    }
    faults = 0;
    await act(async () => { mockFocus(); });
    await watch(200);
    expect([...rowsWere].sort()).toEqual(all);
    await s.unmount();
  });
});
