/**
 * From the LS seat of PAYPAGES-C-M round 4, two C, one test each. Only the network, the storage, the theme, the navigation and the
 * places a phone would give are stand-ins.
 * C1. An Android phone with three buttons and no mail app, the paused page. The row of Email support stands partly behind the
 *     buttons and is pressed on the part over them. What it opens ends as far down as the row did, so "Copy address" and "Try
 *     again", the last 44 points of it, stand behind the buttons. No finger can be there: the buttons take that tap.
 * C2. Your plans of a client without a plan whose coach has nothing on sale, and the list of the client's own plans failed to load.
 *     The app goes to the background and comes back with signal. At 1943c060 the page was drawn anew and read that list again;
 *     now the page stays (the cure for the receipt of an ended plan) and the failed line stays with it.
 */
import React from 'react';
import { AppState, Linking, ScrollView } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => ({ width: 393, height: 873, scale: 2.75, fontScale: 1 }) }));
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
jest.mock('../services/api', () => ({ __esModule: true, default: { get: (url: string) => mockGet(url), post: jest.fn() } }));
jest.mock('../components/purchase/usePaymentSheetAppearance', () => ({ usePaymentSheetAppearance: () => ({ appearance: {}, colorScheme: 'light' }) }));
jest.mock('../entitlements/dunning/DunningBanner', () => ({ DunningBanner: () => null }));

import ClientPackagesScreen from '../screens/client/ClientPackagesScreen';
import { DunningLockoutScreen } from '../entitlements/dunning/DunningLockoutScreen';

type Node = { props: Record<string, unknown>; parent: Node | null };
const placed = (n: unknown): Node => {
  let p = n as Node | null;
  while (p && typeof p.props.onLayout !== 'function') p = p.parent;
  return p as Node;
};

// 393 by 873, a status bar of 36, three buttons 48 high. Places in the page, from its top, by the phone's own layout engine.
const [HEIGHT, BUTTONS, STATUS_BAR, FROM, ROWS, ROW, SUPPORT, ANSWER, LONG] = [873, 48, 36, 148, 336, 56, 655, 152, 855];
it.each([['as the page opens, 22 of the 56 points of the row over the buttons', 0], ['moved up by 10 points', 10]])(
  'C1: three buttons, %s: the links of the answer do not stand behind the buttons', async (_what, start) => {
    jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('no mail app'));
    let offset = start;
    jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation((o) => { offset = Math.max(0, Math.min((o as { y: number }).y, LONG + ANSWER - (HEIGHT - FROM))); });
    const native = jest.requireActual('@react-native/jest-preset/jest/MockNativeMethods').default as { measureInWindow: jest.Mock };
    native.measureInWindow.mockImplementation(function measure(this: { props?: object } | undefined, cb: (...a: number[]) => void) {
      if (this?.props && 'contentContainerStyle' in this.props) cb(0, FROM - STATUS_BAR, 393, HEIGHT - FROM);
      else cb(24, FROM + SUPPORT + ROW - offset - STATUS_BAR, 345, ANSWER);
    });
    const noop = jest.fn();
    const status = {
      enabled: true, state: 'locked', kind: 'payment', reason: null, purchase_id: 'p1', amount_cents: 14900, currency: 'usd', failed_at: '2026-10-02T15:00:00Z',
      lockout_at: null, locked_at: '2026-10-12T15:00:00Z', day: 12, coach_name: 'Sam', card_last4: '4242', card_brand: 'visa',
    } as never;
    const s = await render(
      <SafeAreaInsetsContext.Provider value={{ top: STATUS_BAR, bottom: BUTTONS, left: 0, right: 0 }}>
        <DunningLockoutScreen status={status} loadError={null} refreshing={false} onRefresh={noop} onUpdateCard={noop} onEndPlan={noop} onMessageCoach={noop}
          onOpenDataExport={noop} onOpenDeleteAccount={noop} onSignOut={noop} supportReference={null} onOpenFood={noop} onOpenTrain={noop} onOpenHabits={noop} />
      </SafeAreaInsetsContext.Provider>,
    );
    const layout = (n: unknown, y: number, height: number) => fireEvent(n as never, 'layout', { nativeEvent: { layout: { x: 0, y, width: 345, height } } });
    await layout(placed(s.getByTestId('dunning-lockout-support')), ROWS, 431);
    await fireEvent.press(s.getByTestId('dunning-lockout-support'));
    await layout(placed(s.getByTestId('dunning-lockout-support-fallback')), SUPPORT + ROW - ROWS, ANSWER);
    const end = FROM + SUPPORT + ROW + ANSWER - offset;
    expect({ behindTheButtons: Math.max(0, end - (HEIGHT - BUTTONS)) }).toEqual({ behindTheButtons: 0 });
  });

it('C2: the list of the own plans failed, the app comes back to the front with signal: the list is read again', async () => {
  const listeners: ((s: string) => void)[] = [];
  const toFront = (state: string) => listeners.slice().forEach((h) => h(state));
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_t: string, h: (s: string) => void) => { listeners.push(h); return { remove: () => undefined }; }) as never);
  let signal = false;
  mockGet.mockImplementation((url: string) => {
    if (url === '/v1/clients/me/coach') return Promise.resolve({ data: { name: 'Dana Reed' } });
    if (url === '/v1/checkout/purchases') return Promise.resolve({ data: { purchases: [] } });
    if (url === '/v1/clients/me/coach/packages') return Promise.resolve({ data: { packages: [] } });
    if (url === '/v1/checkout/subscriptions' && signal) return Promise.resolve({ data: { plans: [] } });
    return Promise.reject(new Error('Network Error'));
  });
  const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  const s = await render(<ClientPackagesScreen />);
  await settle();
  expect(s.getByTestId('your-plans-failed')).toBeTruthy();
  signal = true;
  await act(async () => { toFront('background'); toFront('active'); });
  await settle();
  await settle();
  expect(s.getByText('No self-serve plans yet')).toBeTruthy();
  expect(s.queryByTestId('your-plans-failed')).toBeNull();
});
