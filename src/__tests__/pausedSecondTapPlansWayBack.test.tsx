/**
 * From the LS seat of PAYPAGES-C-M round 2 (btest/LS-1141-r2), C1 and C2.
 *
 * C1. Your paused plan, Email support on a phone without a mail app: the page now moves up to the answer, and "Sign out",
 * which stood below the answer, comes to rest where the finger just pressed. A second tap on the same spot signs the
 * person out, and Sign out asks nothing. On main the page does not move, so the second tap presses Email support again.
 * The numbers are the ones of the built page on a phone of 360 by 640, text at 100 percent. Any repair that keeps Sign out
 * from under the finger turns this green.
 *
 * C2. Your plans opened without a coach, a coach joined, and back: while the plans are read the page says "No self-serve
 * plans yet ... No payment is taken inside the app until they enable it." of a coach who sells plans. The words come from
 * the answer read before there was a coach. Any repair that does not say it while the read runs turns this green.
 */
import React from 'react';
import { Linking, ScrollView } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => ({ width: 360, height: 640, scale: 2, fontScale: 1 }) }));
jest.mock('../components/StatusBarBand', () => ({ useStatusBarBand: jest.fn(), useStatusBarBandWhile: jest.fn(), ForestStatusBar: () => null }));
jest.mock('../config/featureFlags', () => ({ featureFlags: { clientBillingV2: true } }));
let mockCache: object | null = null;
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'client-1', role: 'student', coach_id: null }) }));
jest.mock('../lib/userCache', () => ({ readUserCacheSync: () => mockCache }));
jest.mock('../theme/ThemeProvider', () => {
  const tokens = jest.requireActual('../theme/tokens').default;
  return { useTheme: () => ({ colors: {}, semanticColors: tokens.lightTokens, tokens, colorScheme: 'light' }) };
});
jest.mock('../entitlements/EntitlementProvider', () => ({ useEntitlement: () => ({ refreshEntitlement: jest.fn(async () => false) }) }));
const NONE = { ok: true, data: { state: 'none', purchase_id: null, package_id: null, package_name: null, current_period_end: null, trial_ends_at: null, cancel_at_period_end: false, access_expires_at: null, dunning: null } };
const mockPackages = jest.fn();
jest.mock('../api/clientPaymentsApi', () => ({ clientPaymentsApi: { getPackages: () => mockPackages(), getPaymentStatus: async () => NONE } }));
let mockFocus: (() => void) | null = null;
jest.mock('@react-navigation/native', () => {
  const ReactLib = jest.requireActual('react');
  return {
    NavigationContext: ReactLib.createContext({ isFocused: () => true }),
    useNavigation: () => ({ navigate: jest.fn(), canGoBack: () => true, goBack: jest.fn(), getParent: () => ({ navigate: jest.fn() }) }),
    useFocusEffect: (cb: () => void) => { mockFocus = cb; ReactLib.useEffect(cb, []); },
  };
});
jest.mock('../services/api', () => ({ __esModule: true, default: { get: jest.fn(async () => { throw new Error('404'); }), post: jest.fn() } }));
jest.mock('../hooks/usePackagePurchase', () => ({ usePackagePurchase: () => ({ state: { phase: 'idle', packageId: null }, busy: false, start: jest.fn(), reset: jest.fn(), clearNotice: jest.fn() }) }));
jest.mock('../components/purchase/usePaymentSheetAppearance', () => ({ usePaymentSheetAppearance: () => ({ appearance: {}, colorScheme: 'light' }) }));
jest.mock('../components/purchase/YourPlansPanel', () => () => null);
jest.mock('../entitlements/dunning/DunningBanner', () => ({ DunningBanner: () => null }));

import ClientPackagesScreen from '../screens/client/ClientPackagesScreen';
import { DunningLockoutScreen } from '../entitlements/dunning/DunningLockoutScreen';

type Node = { props: Record<string, unknown>; parent: Node | null };
const placed = (n: unknown): Node => {
  let p = n as Node | null;
  while (p && typeof p.props.onLayout !== 'function') p = p.parent;
  return p as Node;
};

describe('C1: a second tap on Email support on the paused page', () => {
  // The built page at 360 by 640: 504 points of it show, from 136 to 640; it is 983 long with the answer. Places in the page:
  const FROM = 136, EDGE = 640, LONG = 983, ROWS = 336, SUPPORT = 655, ROW = 56, ANSWER = 152, SIGN_OUT = 863;
  it.each([542, 522, 502])('the row pressed at %s points: Sign out does not come under the finger', async (rowAt) => {
    jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('no mail app'));
    let offset = SUPPORT - (rowAt - FROM);
    jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation((o) => { offset = Math.min((o as { y: number }).y, LONG - (EDGE - FROM)); });
    const native = jest.requireActual('@react-native/jest-preset/jest/MockNativeMethods').default as { measureInWindow: jest.Mock };
    native.measureInWindow.mockImplementation(function measure(this: { props?: Record<string, unknown> } | undefined, cb: (...a: number[]) => void) {
      const isPage = Boolean(this?.props && 'contentContainerStyle' in this.props);
      if (isPage) cb(0, FROM, 360, EDGE - FROM); else cb(24, FROM + SUPPORT + ROW - offset, 312, ANSWER);
    });
    const s = await render(
      <DunningLockoutScreen loadError={null} refreshing={false} onRefresh={jest.fn()} onUpdateCard={jest.fn()} onEndPlan={jest.fn()} onMessageCoach={jest.fn()}
        onOpenDataExport={jest.fn()} onOpenDeleteAccount={jest.fn()} onSignOut={jest.fn()} supportReference={null} onOpenFood={jest.fn()} onOpenTrain={jest.fn()} onOpenHabits={jest.fn()}
        status={{ enabled: true, state: 'locked', kind: 'payment', reason: null, purchase_id: 'p1', amount_cents: 14900, currency: 'usd', failed_at: '2026-10-02T15:00:00Z',
          lockout_at: null, locked_at: '2026-10-12T15:00:00Z', day: 12, coach_name: 'Sam', card_last4: '4242', card_brand: 'visa' }} />,
    );
    const layout = (n: unknown, y: number, height: number) => fireEvent(n as never, 'layout', { nativeEvent: { layout: { x: 0, y, width: 312, height } } });
    await layout(placed(s.getByTestId('dunning-lockout-support')), ROWS, 431);
    const finger = rowAt + ROW / 2;
    await fireEvent.press(s.getByTestId('dunning-lockout-support'));
    await layout(placed(await s.findByTestId('dunning-lockout-support-fallback')), SUPPORT + ROW - ROWS, ANSWER);
    const signOut = FROM + SIGN_OUT - offset;
    expect({ finger, signOut: [signOut, signOut + ROW], under: finger >= signOut && finger <= signOut + ROW }).toMatchObject({ under: false });
  });
});

describe('C2: Your plans opened without a coach, a coach joined, and back', () => {
  it('while the plans are read it does not say that the coach has none', async () => {
    mockCache = null;
    mockPackages.mockResolvedValue({ ok: true, data: [] });
    const s = await render(<ClientPackagesScreen />);
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(s.getByText('This part comes with a coach')).toBeTruthy();
    mockCache = { id: 'client-1', role: 'student', coach_id: 'coach-1' };
    let arrive: () => void = () => undefined;
    mockPackages.mockImplementation(() => new Promise((r) => { arrive = () => r({ ok: true, data: [{ id: 'k1', name: 'Monthly coaching', type: 'recurring', price: 149, currency: 'usd', interval: 'month', trial_days: null, features: [], description: null, purchasable: null }] }); }));
    await act(async () => { mockFocus?.(); });
    const said = ['This part comes with a coach', 'No self-serve plans yet', 'No plans available right now'].filter((t) => s.queryByText(t));
    expect(said).toEqual([]);
    await act(async () => { arrive(); });
    expect(await s.findByText('Monthly coaching')).toBeTruthy();
  });
});
