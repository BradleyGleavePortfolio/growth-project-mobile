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

const dice = (seed: number) => { let s = seed * 7919 + 17; return (n: number) => { s = (s * 1103515245 + 12345) % 2147483648; return Math.floor((s / 2147483648) * n); }; };
const UNPAID = ['pending', 'payment_failed', 'expired', 'incomplete', 'incomplete_expired'];
jest.setTimeout(60000);
it.each(Array.from({ length: 80 }, (_, i) => i + 1))('LO 1226, line %i: on a bad line each plan that was paid for has a door as soon as its own answers are there or failed, never one for a checkout that was not paid; on a good line all have one', async (seed) => {
  const roll = dice(seed);
  const coach = roll(2) === 0;
  mockUser = { id: 'client-1', role: 'student', coach_id: coach ? 'coach-1' : null };
  const kinds = ['once', 'once', 'ended', 'runs', 'unpaid', 'refunded'] as const;
  const bought = Array.from({ length: 1 + roll(4) }, (_, i) => ({ id: `p${i + 1}`, kind: kinds[roll(kinds.length)], onSale: roll(3) === 0, cents: 1000 * (i + 1) }));
  const rows = bought.map((b) => {
    const cost = { amount_cents: b.cents, first_charge_cents: b.cents, created_at: `2026-12-0${b.id.slice(1)}T12:00:00Z` };
    if (b.kind === 'once') return once(b.id, `k-${b.id}`, cost);
    if (b.kind === 'refunded') return once(b.id, `k-${b.id}`, { ...cost, status: 'refunded', entitlement_active: false });
    if (b.kind === 'unpaid') return (roll(2) ? once : buy)(b.id, `k-${b.id}`, { ...cost, status: UNPAID[roll(UNPAID.length)], entitlement_active: false });
    return buy(b.id, `k-${b.id}`, { ...cost, ...(b.kind === 'ended' ? { status: 'canceled', entitlement_active: false } : {}) });
  });
  const good: Record<string, unknown> = {
    [PURCHASES]: rows, [PACKAGES]: bought.filter((b) => b.onSale).map((b) => pack(`k-${b.id}`, `Plan ${b.id}`)),
    [PLANS]: bought.filter((b) => b.kind === 'ended' || b.kind === 'runs').map((b) => plan(b.id, `k-${b.id}`, `Plan ${b.id}`, b.kind === 'ended' ? ENDED : {})),
    [RECEIPTS]: bought.filter((b) => b.kind !== 'unpaid').map((b) => receipt(`Plan ${b.id}`, b.cents)),
  };
  bought.forEach((b) => { good[dropsOf(b.id)] = [file()]; });
  const failed = () => (roll(2) ? new Error('Network Error') : Object.assign(new Error('501'), { response: { status: 501 } }));
  const how = (url: string) => { const n = roll(3); if (n === 1) server[url] = failed(); if (n === 2) server[url] = null; return ['ok', 'fails', 'hangs'][n]; };
  server = { ...good };
  const [plans, receipts] = [how(PLANS), how(RECEIPTS)];
  const files = Object.fromEntries(bought.map((b) => { const n = roll(4); if (n === 3) { server[dropsOf(b.id)] = []; return [b.id, 'none']; } return [b.id, how(dropsOf(b.id))]; }));
  const s = await open();
  await settle(); await settle();
  const story = JSON.stringify({ coach, bought, plans, receipts, files });
  const cardIds = new Set<string>();
  if (coach && plans === 'ok') bought.filter((b) => b.kind === 'runs').forEach((b) => cardIds.add(b.id));
  const got = past(s);
  for (const b of bought) {
    const door = files[b.id] === 'ok' || files[b.id] === 'fails';
    const named = b.onSale || (plans === 'ok' && (b.kind === 'ended' || b.kind === 'runs'));
    const lets = named || receipts !== 'hangs';
    const single = b.kind === 'once' || b.kind === 'refunded';
    let should: boolean | null = b.kind !== 'unpaid' && door && lets;
    if (coach) {
      if (plans === 'hangs') should = false; // the group waits for what stands above it
      else if (b.kind === 'runs') should = false;
      else if (!single && plans === 'fails') should = false;
    } else if (!single && plans === 'hangs' && !b.onSale) should = false; // it may still be named
    if (coach && b.kind === 'once' && should && s.queryByTestId('current-plan-card')) should = null; // perhaps the card is this one
    if (should === null) continue;
    expect([story, b.id, got.includes(b.id)]).toEqual([story, b.id, should]);
  }
  expect(new Set(got).size).toBe(got.length);
  server = good;
  await pull(s); await again(); await settle();
  const paid = bought.filter((b) => b.kind !== 'unpaid');
  const doorsNow = [...past(s), ...s.queryAllByTestId('view-deliverables-cta').map((n) => n.props.accessibilityLabel.split(', ').pop())];
  expect([story, doorsNow.length]).toEqual([story, paid.length]);
  await s.unmount();
});

it('LO retry: a plan that ended, the list of renewing plans fails, and Retry in Your plans works: the row to its files is there', async () => {
  server = { [PURCHASES]: [buy('p1', 'gone', { status: 'canceled', entitlement_active: false })], [PLANS]: new Error('Network Error'), [dropsOf('p1')]: [file()] };
  const s = await open();
  expect([past(s), !!s.queryByTestId('your-plans-failed')]).toEqual([[], true]);
  server = { ...server, [PLANS]: [plan('p1', 'gone', 'Six-week block', ENDED)] };
  await fireEvent.press(s.getByTestId('your-plans-retry'));
  await settle(); await settle();
  expect(s.queryByTestId('your-plans-failed')).toBeNull();
  expect(past(s)).toEqual(['p1']);
});
