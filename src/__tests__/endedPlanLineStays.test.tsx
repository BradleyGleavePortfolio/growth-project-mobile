/**
 * PAYPAGES-C-M, the last step. A client whose payment failed ends the plan on Your plans, and the coach has nothing on sale.
 * "This plan has ended, and access ended today ..." is the only receipt: it is still there after the app was in the
 * background, while the plans are read, once they are, and when that read fails. The real page, its panel and its reads
 * run; only the network, storage, theme and navigation are stand-ins.
 */
import React from 'react';
import { Alert, AppState } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';

jest.mock('../components/StatusBarBand', () => ({ useStatusBarBand: jest.fn(), useStatusBarBandWhile: jest.fn(), ForestStatusBar: () => null }));
jest.mock('../config/featureFlags', () => {
  const actual = jest.requireActual('../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, clientBillingV2: true } };
});
const mockUser = { id: 'client-1', role: 'student', coach_id: 'coach-1' };
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../lib/userCache', () => ({ readUserCacheSync: () => mockUser }));
jest.mock('../theme/ThemeProvider', () => {
  const tokens = jest.requireActual('../theme/tokens').default;
  return { useTheme: () => ({ colors: {}, semanticColors: tokens.lightTokens, tokens, colorScheme: 'light' }) };
});
jest.mock('../entitlements/EntitlementProvider', () => ({ useEntitlement: () => ({ refreshEntitlement: jest.fn(async () => false) }) }));
jest.mock('@react-navigation/native', () => {
  const ReactLib = jest.requireActual('react');
  return {
    NavigationContext: ReactLib.createContext({ isFocused: () => true }),
    useNavigation: () => ({ navigate: jest.fn(), canGoBack: () => true, goBack: jest.fn(), getParent: () => ({ navigate: jest.fn() }) }),
    useFocusEffect: (cb: () => void) => { ReactLib.useEffect(cb, [cb]); },
  };
});
const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock('../services/api', () => ({ __esModule: true, default: { get: (url: string) => mockGet(url), post: (url: string) => mockPost(url) } }));
jest.mock('../components/purchase/usePaymentSheetAppearance', () => ({ usePaymentSheetAppearance: () => ({ appearance: {}, colorScheme: 'light' }) }));
jest.mock('../entitlements/dunning/DunningBanner', () => ({ DunningBanner: () => null }));

import ClientPackagesScreen from '../screens/client/ClientPackagesScreen';

const RECEIPT = 'This plan has ended, and access ended today. The unpaid $149.00 is canceled and is never collected. Nothing more is charged.';
const NONE = 'No self-serve plans yet';
const PLAN = { purchase_id: 'p1', package_id: 'k1', package_name: 'Monthly coaching', state: 'past_due', entitlement_active: true, amount_cents: 14900, currency: 'usd',
  interval: 'month', interval_count: 1, next_charge_at: '2026-12-02T12:00:00.000Z', cancel_at_period_end: false, access_ends_at: null, can_cancel: true, can_resume: false };
const BOUGHT = { id: 'p1', package_id: 'k1', status: 'past_due', entitlement_active: true, amount_cents: 14900, currency: 'usd', billing_type: 'recurring',
  access_expires_at: null, current_period_end: '2026-12-02T12:00:00Z', cancel_at_period_end: false, canceled_at: null, created_at: '2026-11-02T12:00:00Z' };

it.each([['they are read, none again', true], ['that read fails', false]])('the line about the plan just ended stays when the app comes back to the front: %s', async (_how, ok) => {
  let ended = false;
  let slow = false;
  const open: { answer: () => void; fail: () => void }[] = [];
  let toFront: (s: string) => void = () => undefined;
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_t: string, h: (s: string) => void) => { toFront = h; return { remove: () => undefined }; }) as never);
  jest.spyOn(Alert, 'alert').mockImplementation((_t, _b, buttons) => { buttons?.find((b) => b.style === 'destructive')?.onPress?.(); });
  mockGet.mockImplementation((url: string) => {
    if (url === '/v1/clients/me/coach') return Promise.resolve({ data: { name: 'Dana Reed' } });
    if (url === '/v1/checkout/purchases') return Promise.resolve({ data: { purchases: [ended ? { ...BOUGHT, status: 'canceled', entitlement_active: false, canceled_at: '2026-12-23T12:00:00Z' } : BOUGHT] } });
    if (url === '/v1/checkout/subscriptions') return Promise.resolve({ data: { plans: [ended ? { ...PLAN, state: 'ended', entitlement_active: false, can_cancel: false } : PLAN] } });
    if (url !== '/v1/clients/me/coach/packages') return Promise.reject(new Error('404'));
    if (!slow) return Promise.resolve({ data: { packages: [] } });
    return new Promise((resolve, reject) => { open.push({ answer: () => resolve({ data: { packages: [] } }), fail: () => reject(new Error('Network Error')) }); });
  });
  mockPost.mockImplementation(async () => {
    ended = true;
    return { data: { purchase_id: 'p1', outcome: 'ended', access_ends_at: '2026-12-23T12:00:00.000Z', voided_invoice_count: 1, voided_amount_cents: 14900, currency: 'usd', paid_period_kept: false, message: 'x' } };
  });
  const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

  const s = await render(<ClientPackagesScreen />);
  await settle();
  await fireEvent.press(s.getByTestId('your-plan-end-p1'));
  await settle();
  expect(s.getByText(RECEIPT)).toBeTruthy();
  expect(s.getByText(NONE)).toBeTruthy();

  slow = true;
  await act(async () => { toFront('active'); });
  expect(open.length).toBeGreaterThan(0);
  expect(s.queryByText(RECEIPT)).toBeTruthy(); // while the plans are read
  expect(s.queryByText(NONE)).toBeNull();
  await act(async () => { open.splice(0).forEach((o) => (ok ? o.answer() : o.fail())); });
  await settle();
  expect(s.getByText(RECEIPT)).toBeTruthy();
  expect(s.queryAllByTestId('client-packages-loading')).toHaveLength(0);
  expect(!!s.queryByText(NONE)).toBe(ok);
  expect(!!s.queryByTestId('client-packages-error')).toBe(!ok);
});
