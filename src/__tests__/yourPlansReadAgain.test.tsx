/**
 * PAYPAGES-C-M fix round 2. Your plans says "No self-serve plans yet" or "No plans available right now" only of a read
 * that has finished: not while the plans are read (back from joining a coach, back from another tab, pulled down, the
 * app back in front) and not after that read failed. And a coach joined from this page is read by name once, so the
 * first plan page has no line about a failed load and Subscribe works. The real page and its reads run; only the
 * network, storage, theme and navigation are stand-ins.
 */
import React from 'react';
import { AppState, RefreshControl } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';

jest.mock('../components/StatusBarBand', () => ({ useStatusBarBand: jest.fn(), useStatusBarBandWhile: jest.fn(), ForestStatusBar: () => null }));
jest.mock('../config/featureFlags', () => {
  const actual = jest.requireActual('../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, clientBillingV2: true } };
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
let mockFocus: () => void = () => undefined;
jest.mock('@react-navigation/native', () => {
  const ReactLib = jest.requireActual('react');
  return {
    NavigationContext: ReactLib.createContext({ isFocused: () => true }),
    useNavigation: () => ({ navigate: jest.fn(), canGoBack: () => true, goBack: jest.fn(), getParent: () => ({ navigate: jest.fn() }) }),
    useFocusEffect: (cb: () => void) => { mockFocus = cb; ReactLib.useEffect(cb, [cb]); },
  };
});
const mockGet = jest.fn();
jest.mock('../services/api', () => ({ __esModule: true, default: { get: (url: string) => mockGet(url), post: jest.fn() } }));
jest.mock('../components/purchase/usePaymentSheetAppearance', () => ({ usePaymentSheetAppearance: () => ({ appearance: {}, colorScheme: 'light' }) }));
const mockPanel = jest.fn();
jest.mock('../components/purchase/YourPlansPanel', () => (props: { onShownPlans: (ids: string[]) => void }) => {
  const { useEffect } = jest.requireActual('react');
  useEffect(() => { mockPanel(); props.onShownPlans([]); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
});
jest.mock('../entitlements/dunning/DunningBanner', () => ({ DunningBanner: () => null }));

import ClientPackagesScreen from '../screens/client/ClientPackagesScreen';
import { authEvents } from '../utils/authEvents';

const PLAN = { id: 'k1', name: 'Monthly coaching', amount_cents: 14900, currency: 'usd', billing_type: 'recurring', interval: 'month', interval_count: 1, trial_days: 0, description: null, features: [] };
const BOUGHT = { id: 'p1', package_id: 'gone', status: 'active', entitlement_active: true, amount_cents: 9900, currency: 'usd', billing_type: 'recurring',
  access_expires_at: null, current_period_end: '2027-01-14T12:00:00Z', cancel_at_period_end: false, canceled_at: null, created_at: '2026-12-14T12:00:00Z' };
const COACH = '/v1/clients/me/coach', PACKAGES = '/v1/clients/me/coach/packages';
const NONE = ['This part comes with a coach', 'No self-serve plans yet', 'No plans available right now'];

let onSale: unknown[] = [];
let bought: unknown[] = [];
/** Open: the reads of the plans that wait for their answer, oldest first. */
let slow = false;
let open: { answer: (rows: unknown[]) => void; fail: () => void }[] = [];
let toFront: (s: string) => void = () => undefined;
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const asked = (url: string) => mockGet.mock.calls.filter(([u]) => u === url).length;
type UI = Awaited<ReturnType<typeof render>>;
const said = (s: UI) => NONE.filter((t) => s.queryByText(t));
const still = (s: UI) => s.queryAllByTestId('client-packages-loading').length > 0;
/** The page as it stands with what the server lists now; then the line gets slow. */
const opened = async () => {
  const s = await render(<ClientPackagesScreen />);
  await settle();
  slow = true;
  return s;
};
const back = () => act(async () => { mockFocus(); });
const answer = async (rows: unknown[] | null) => {
  await act(async () => { open.splice(0).forEach((o) => (rows ? o.answer(rows) : o.fail())); });
  await settle();
};

beforeEach(() => {
  jest.clearAllMocks();
  mockUser = { id: 'client-1', role: 'student', coach_id: null };
  onSale = []; bought = []; slow = false; open = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_t: string, h: (s: string) => void) => { toFront = h; return { remove: () => undefined }; }) as never);
  mockGet.mockImplementation((url: string) => {
    if (url === COACH) return mockUser?.coach_id ? Promise.resolve({ data: { name: 'Dana Reed' } }) : Promise.reject(new Error('404'));
    if (url === '/v1/checkout/purchases') return Promise.resolve({ data: { purchases: bought } });
    if (url !== PACKAGES) return Promise.reject(new Error('404'));
    if (!slow) return Promise.resolve({ data: { packages: onSale } });
    return new Promise((resolve, reject) => { open.push({ answer: (rows) => resolve({ data: { packages: rows } }), fail: () => reject(new Error('Network Error')) }); });
  });
});
const join = () => { mockUser = { id: 'client-1', role: 'student', coach_id: 'coach-1' }; };

describe('back from joining a coach', () => {
  it('still cards while the plans are read, then the plans', async () => {
    const s = await opened();
    expect(said(s)).toEqual([NONE[0]]);
    join(); await back();
    expect(said(s)).toEqual([]);
    expect(still(s)).toBe(true);
    await answer([PLAN]);
    expect(s.getByText('Monthly coaching')).toBeTruthy();
    expect(still(s)).toBe(false);
  });

  it('the read fails: the page says so with its retry, never that there are none; the retry brings the plans', async () => {
    const s = await opened();
    join(); await back();
    await answer(null);
    expect(said(s)).toEqual([]);
    slow = false; onSale = [PLAN];
    await fireEvent.press(s.getByTestId('client-packages-error'));
    await settle();
    expect(s.getByText('Monthly coaching')).toBeTruthy();
    expect(s.queryByTestId('client-packages-error')).toBeNull();
  });

  it('a read sent before the coach was joined answers late: it is not taken for the new coach', async () => {
    slow = true;
    const s = await render(<ClientPackagesScreen />);
    const before = open.splice(0);
    join(); await back();
    await act(async () => { before.forEach((o) => o.answer([])); });
    await settle();
    expect(said(s)).toEqual([]);
    expect(still(s)).toBe(true);
    await answer([]);
    expect(said(s)).toEqual([NONE[1]]); // this coach has none: said once it is read
  });

  it.each([
    ['', async () => undefined],
    [', the page drawn again before the way back', async (s: UI) => { await s.rerender(<ClientPackagesScreen />); }],
  ])('opened without signal%s: still cards, not that the plans could not load, until the first read of this coach has ended', async (_how, first) => {
    slow = true;
    const s = await render(<ClientPackagesScreen />);
    await answer(null);
    expect(said(s)).toEqual([NONE[0]]);
    join(); await first(s); await back();
    expect(s.queryByTestId('client-packages-error')).toBeNull();
    expect(still(s)).toBe(true);
    await answer([PLAN]);
    expect(s.getByText('Monthly coaching')).toBeTruthy();
    await back(); // read again: the plans stay
    expect(s.getByText('Monthly coaching')).toBeTruthy();
    expect(still(s)).toBe(false);
  });

  it('a read sent before the coach was joined fails late: it is not taken for the new coach', async () => {
    slow = true;
    const s = await render(<ClientPackagesScreen />);
    const before = open.splice(0);
    join(); await back();
    await act(async () => { before.forEach((o) => o.fail()); });
    await settle();
    expect(s.queryByTestId('client-packages-error')).toBeNull();
    expect(still(s)).toBe(true);
    await answer(null); // the coach's own read failed: said now
    expect(s.getByTestId('client-packages-error')).toBeTruthy();
  });

  it.each([
    ['plans', [PLAN], 'Monthly coaching'], ['none', [], NONE[1]], ['a failed read', null, /could not load/],
  ] as const)('a coach joined on the web, known here only as the answer of the way back to the front arrives (%s): it stands there, no still card is left', async (_what, rows, words) => {
    const s = await opened();
    await act(async () => { toFront('active'); });
    join();
    await answer(rows as unknown[] | null);
    expect(s.getByText(words)).toBeTruthy();
    expect(still(s)).toBe(false);
  });

  it('the coach is read by name once: no line about a failed load, and Subscribe works', async () => {
    const s = await opened();
    expect(asked(COACH)).toBe(0);
    join(); await back();
    await answer([PLAN]);
    expect(asked(COACH)).toBe(1);
    await fireEvent.press(s.getByTestId('plan-offer-k1-open'));
    expect(s.getAllByText('1:1 coaching with Dana Reed').length).toBeGreaterThan(0);
    expect(s.queryByTestId('plan-coach-retry-k1')).toBeNull();
    expect(s.getByTestId('buy-plan-k1').props.accessibilityState).toMatchObject({ disabled: false });
    await back(); await answer([PLAN]);
    expect(asked(COACH)).toBe(1);
  });

  it.each(['before the coach was left', 'while there is no coach', 'after another one was joined'])(
    'left one coach and joined another: the name of the first, answered %s, is not shown', async (when) => {
      join(); onSale = [PLAN];
      const names: (() => void)[] = [];
      const real = mockGet.getMockImplementation() as (u: string) => Promise<unknown>;
      mockGet.mockImplementation((url: string) => (url === COACH ? new Promise((r) => { names.push(() => r({ data: { name: 'Sam Old' } })); }) : real(url)));
      const s = await opened();
      const first = (now: string) => act(async () => { if (now === when) names[0](); });
      await first('before the coach was left');
      mockUser = { id: 'client-1', role: 'student', coach_id: null }; await back();
      await first('while there is no coach');
      join(); await back();
      await first('after another one was joined');
      await answer([PLAN]);
      expect(s.queryByText(/Sam Old/)).toBeNull();
      expect(asked(COACH)).toBe(2);
    });

  it('signed out without a coach: the coach is not asked for', async () => {
    const s = await opened();
    await act(async () => { mockUser = null; authEvents.emit('logout'); });
    await settle();
    expect(asked(COACH)).toBe(0);
    await s.unmount();
  });
});

describe.each([
  ['a coach without plans', NONE[1], () => { bought = []; }],
  ['a plan in hand and nothing on sale', NONE[2], () => { bought = [BOUGHT]; }],
])('%s', (_what, words, given) => {
  const pull = (s: UI) => act(async () => {
    type N = { props: { refreshControl?: React.ReactElement<React.ComponentProps<typeof RefreshControl>> }; children: (N | string)[] };
    const find = (n: N): N['props']['refreshControl'] => n.props.refreshControl ?? n.children.map((c) => (typeof c === 'string' ? undefined : find(c))).find(Boolean);
    void find(s.container as unknown as N)?.props.onRefresh?.();
  });
  const again: [string, (s: UI) => Promise<unknown>][] = [
    ['back from another tab', back],
    ['pulled down', pull],
    ['the app back in front', () => act(async () => { toFront('active'); })],
  ];
  beforeEach(() => { join(); given(); });

  it.each(again)('%s: not said while the plans are read, said again once they are', async (_how, go) => {
    const s = await opened();
    expect(said(s)).toEqual([words]);
    await go(s);
    expect(open.length).toBeGreaterThan(0);
    expect(said(s)).toEqual([]);
    expect(still(s)).toBe(true);
    await answer([]);
    expect(said(s)).toEqual([words]);
    expect(still(s)).toBe(false);
  });

  it.each(again)('%s, and the read fails: the page says that, with its retry', async (_how, go) => {
    const s = await opened();
    await go(s);
    await answer(null);
    expect(said(s)).toEqual([]);
    expect(s.getByTestId('client-packages-error')).toBeTruthy();
  });

  it('plans arrived meanwhile: they stand there after the way to another tab and back', async () => {
    const s = await opened();
    await back();
    await answer([PLAN]);
    expect(s.getByText('Monthly coaching')).toBeTruthy();
    expect(said(s)).toEqual([]);
  });
});

it('a coach without plans: the page stays while the empty list is read again, one still card in its place', async () => {
  join();
  const s = await opened();
  const mounted = mockPanel.mock.calls.length;
  await act(async () => { toFront('active'); });
  expect(s.getByText(/Each plan is personal coaching/)).toBeTruthy();
  expect(s.getAllByTestId('client-packages-loading')).toHaveLength(1);
  await answer([]);
  expect(mockPanel).toHaveBeenCalledTimes(mounted);
});

it('a plan in hand keeps its page while an empty list is read again', async () => {
  join(); bought = [BOUGHT];
  const s = await opened();
  expect(s.getByText(/Each plan is personal coaching/)).toBeTruthy();
  const mounted = mockPanel.mock.calls.length;
  await back();
  expect(s.getByText(/Each plan is personal coaching/)).toBeTruthy();
  await answer([]);
  expect(mockPanel).toHaveBeenCalledTimes(mounted);
});
