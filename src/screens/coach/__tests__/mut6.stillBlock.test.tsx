jest.mock('../payments/CoachPackageEditScreen', () => jest.requireActual('../payments/Mut6CoachPackageEditScreen'));
/** LO seat, round 2 (a test, no fault today): the still block stands only while Stripe is asked about a package that can be shared. */
import React from 'react';
import { act, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { CoachPackage } from '../../../api/packagesApi';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../components/StatusBarBand', () => ({ ForestStatusBar: () => null }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../utils/haptics', () => ({ mediumTap: jest.fn(), successTap: jest.fn(), warningTap: jest.fn() }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'c1', name: 'Casey Lee', email: 'casey@example.test' }) }));
jest.mock('../../../services/authActions', () => ({ signOut: jest.fn() }));
const mockConnect = jest.fn();
jest.mock('../../../api/coachSetupApi', () => ({ coachSetupApi: { connectStatus: () => mockConnect() } }));
import CoachPackageEditScreen from '../payments/CoachPackageEditScreen';

const nav = { goBack: jest.fn(), navigate: jest.fn(), dispatch: jest.fn(), addListener: jest.fn(() => jest.fn()) };
const pkg = (over: Partial<CoachPackage>): CoachPackage => ({
  id: 'p1', coachUserId: 'c1', title: 'Strength', description: 'x', priceCents: 18000, currency: 'usd', billingInterval: 'monthly', intervalCount: 1, trialDays: null, features: [], status: 'active',
  shareToken: 'tok_1', subscriberCount: 3, monthlyRevenueCents: 54000, statsAvailable: true, pricingLocked: false, createdAt: '', updatedAt: '', archivedAt: null, publishedAt: '2026-10-01T00:00:00Z', ...over,
});
const never = () => new Promise(() => undefined);
const refused = () => Promise.reject(Object.assign(new Error('no'), { response: { status: 403, data: { code: 'sub_coach_billing_blocked', error: 'sub_coach_billing_blocked' } } }));
it.each([
  ['on sale, Stripe is asked', {}, never, true],
  ['on sale, a sub-coach whose money is the head coach\'s', {}, refused, false],
  ['a draft', { status: 'draft', publishedAt: null }, never, false],
  ['archived', { status: 'archived' }, never, false],
  ['in another currency', { currency: 'eur' }, never, false],
] as [string, Partial<CoachPackage>, () => Promise<unknown>, boolean][])('%s: the still block is there: %#', async (_name, over, answer, there) => {
  mockConnect.mockReset().mockImplementation(answer);
  const view = await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 0, left: 0, right: 0 } }}>
      <CoachPackageEditScreen navigation={nav as never} route={{ key: 'k', name: 'CoachPackageEdit', params: { packageId: 'p1', initialPackage: pkg(over) } } as never} />
    </SafeAreaProvider>);
  await act(async () => undefined);
  expect(Boolean(view.queryByTestId('package-share-checking', { includeHiddenElements: true }))).toBe(there);
});
