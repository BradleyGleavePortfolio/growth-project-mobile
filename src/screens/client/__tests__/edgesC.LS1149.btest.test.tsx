/**
 * LS lens, round 1, growth-project-mobile#1149 (EDGES-C-M). Each case is a finding of the audit and is red at the reviewed
 * head. They are graded C there, so they block nothing; they are here for whoever mends them.
 */
import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

const mockWindow = { width: 390, height: 844, scale: 2, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => ({ ...mockWindow }) }));
let mockGate = 'locked';
jest.mock('../../../hooks/useBiometricGate', () => ({ useBiometricGate: () => ({ status: mockGate, retry: jest.fn() }) }));
jest.mock('../../../hooks/useCoachlessClient', () => ({ useCoachlessClient: () => true }));
jest.mock('../../../components/ai/useOpenSupport', () => ({ useOpenSupport: () => jest.fn() }));
const mockNav = { navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true, getParent: () => undefined };
let mockParams: object = {};
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNav,
  useRoute: () => ({ params: mockParams }),
}));
jest.mock('../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, clientBillingV2: true } };
});
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(async () => ({ data: { name: 'Sam Carter' } })) } }));
const mockDrops = jest.fn();
jest.mock('../../../api/clientPaymentsApi', () => ({
  clientPaymentsApi: { getPurchaseDrops: () => mockDrops(), getPackages: async () => ({ ok: true, data: [] }), getPurchases: async () => ({ ok: true, data: [] }) },
}));

import PurchaseUnpackScreen from '../PurchaseUnpackScreen';
import { DropRow } from '../deliverables/dropRow';
import PackageDetailSurface from '../packageDetail/PackageDetailSurface';
import JoinCoachState from '../../../components/coachless/JoinCoachState';
import BiometricUnlockGate from '../../../components/BiometricUnlockGate';
import { StatusBarBand } from '../../../components/StatusBarBand';
import { lightTokens } from '../../../theme/tokens';

type Node = { props: Record<string, unknown>; parent: Node | null; children?: unknown[] };
const inside = (n: unknown, testID: string) => {
  for (let p = n as Node | null; p; p = p.parent) if (p.props.testID === testID) return true;
  return false;
};
const page = (ui: React.ReactElement) => (
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } }}>{ui}<StatusBarBand /></SafeAreaProvider>
);
const ready = {
  id: '1', asset_type: 'workout_program', asset_id: 'a', asset_revision_id: null, cadence_kind: 'immediate', display_title: 'Strength base',
  display_caption: null, fire_at: null, fired_at: '2026-05-01T10:00:00Z', status: 'fired', materialised_ref: 'm',
};

beforeEach(() => {
  jest.clearAllMocks();
  Object.assign(mockWindow, { width: 390, height: 844, fontScale: 1 });
  mockGate = 'locked';
  mockParams = { purchaseId: 'buy1', packageName: 'Monthly coaching' };
});

it('C1: a second tap on Retry never lands on Done, which came up in its place and leaves the page', async () => {
  mockDrops.mockResolvedValueOnce({ ok: false, reason: 'error' }).mockResolvedValue({ ok: true, data: [ready] });
  const v = await render(page(<PurchaseUnpackScreen />));
  await waitFor(() => expect(v.getByTestId('purchase-unpack-retry')).toBeTruthy());
  await fireEvent.press(v.getByTestId('purchase-unpack-retry'));
  await waitFor(() => expect(v.getByTestId('purchase-unpack-list')).toBeTruthy());
  // The first button of the pinned part stands where Retry stood.
  await fireEvent.press(v.getByTestId('purchase-unpack-list-footer').queryAll((n) => n.props.accessibilityRole === 'button')[0]);
  expect(mockNav.navigate).not.toHaveBeenCalledWith('Home');
});

it('C2: a waiting row with larger text puts the day under the name, so the name keeps its whole line', async () => {
  Object.assign(mockWindow, { width: 360, height: 640, fontScale: 1.3 });
  const fire = new Date(Date.now() + 40 * 86400000);
  const v = await render(page(
    <DropRow variant="upcoming" onPress={jest.fn()} drop={{ ...ready, display_title: 'Transformation check-in', status: 'pending', fired_at: null, fire_at: fire.toISOString(), materialised_ref: null } as never} />,
  ));
  const parent = (n: unknown) => (n as Node).parent;
  expect(parent(v.getByText(/^Unlocks /)) === parent(v.getByText('Transformation check-in'))).toBe(true);
});

it('C3: Join a coach stays in sight on a small phone with larger text, as on main', async () => {
  Object.assign(mockWindow, { width: 375, height: 667, fontScale: 1.3 });
  const v = await render(page(<JoinCoachState roman title="Roman works with a coach" body="The body" onBack={jest.fn()} testID="lock" />));
  expect(inside(v.getByTestId('lock-join'), 'lock-footer')).toBe(true);
});

it('C4: Unlock pressed on the green lock page does not turn the whole phone to sand while Face ID is asked', async () => {
  const v = await render(page(<BiometricUnlockGate><Text>app</Text></BiometricUnlockGate>));
  mockGate = 'checking';
  await act(async () => { v.rerender(page(<BiometricUnlockGate><Text>app</Text></BiometricUnlockGate>)); });
  const band = v.getByTestId('status-bar-band', { includeHiddenElements: true });
  expect(StyleSheet.flatten(band.props.style).backgroundColor).toBe(lightTokens.surface.forestBand);
});

it('C5: on a slow line What you unlocked has its Back, also when the caller gave no plan name', async () => {
  mockParams = { purchaseId: 'buy1' };
  mockDrops.mockReturnValue(new Promise(() => undefined));
  const v = await render(page(<PurchaseUnpackScreen />));
  expect(v.getByTestId('purchase-unpack-skeleton', { includeHiddenElements: true })).toBeTruthy();
  expect(v.getByRole('button', { name: 'Back' })).toBeTruthy();
});

it('C6: the pay page of a coach with no readable name draws no check disc on the green before anything is paid, as on main', async () => {
  const v = await render(page(
    <PackageDetailSurface
      mode="buyer" onPay={jest.fn()}
      // PackageCheckoutScreen's withRealName hands '' over when the saved name is an address.
      package={{ id: 'p', title: 'Monthly coaching', description: null, priceCents: 14900, currency: 'usd', billingInterval: 'month', intervalCount: 1, trialDays: null, features: [], coach: { displayName: '', bio: null } } as never}
    />,
  ));
  expect(v.getByText('Monthly coaching')).toBeTruthy();
  expect(v.queryByTestId('coach-mark', { includeHiddenElements: true })).toBeNull();
});
