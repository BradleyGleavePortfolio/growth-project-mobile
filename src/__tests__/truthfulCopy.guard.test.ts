import fs from 'fs';
import path from 'path';
import React from 'react';
import { act, render, fireEvent, waitFor } from '@testing-library/react-native';
import { Alert, Linking, Share } from 'react-native';
const ROOT = path.resolve(__dirname, '..');
function shipped(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.name === '__tests__' || /\.(test|spec)\./.test(entry.name)) return [];
    return entry.isDirectory() ? shipped(full) : /\.(tsx?|json)$/.test(entry.name) ? [full] : [];
  });
}
it('does not bring back retired customer-facing claims', () => {
  const retired = ['One workout to go', 'Day 7 of 30', 'Everything is in order', 'finance pillar',
    'Your coach will assign your first workout', 'Check back after your next session', 'Mornings work best', 'our servers'];
  const offenders: string[] = [];
  for (const file of ['screens', 'components', 'ui', 'utils'].flatMap((dir) => shipped(path.join(ROOT, dir)))) {
    const code = fs.readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1').toLowerCase();
    for (const line of retired) if (code.includes(line.toLowerCase())) offenders.push(`${path.relative(ROOT, file)}: ${line}`);
  }
  expect(offenders).toEqual([]);
});
const mockNavigate = jest.fn(), mockBack = jest.fn(), mockReplace = jest.fn();
const mockNav = { navigate: mockNavigate, goBack: mockBack, replace: mockReplace, dispatch: jest.fn(), addListener: () => () => {}, getParent: () => ({ navigate: mockNavigate }) };
let mockParams: Record<string, unknown> = {};
let mockPayment: Record<string, unknown> = { ok: true, data: { state: 'active', purchase_id: 'purchase', package_id: 'package', package_name: 'Strength' } };
let mockDrops: Record<string, unknown> = { ok: true, data: [] };
let mockPairStatus = 'unavailable';
let mockUser: import('../hooks/useCurrentUser').CurrentUser = { id: 'client', email: 'client@example.test' };
let mockConsent = [true, true];
// GET /coach/connect/status for the package editor's Share (ALM-D119); null keeps the default reply.
let mockConnect: Record<string, unknown> | null = null;
const mockStart = jest.fn(), mockRetry = jest.fn(), mockCancel = jest.fn();
jest.mock('../theme/ThemeProvider', () => ({ useTheme: () => ({
  colors: require('../constants/colors').default, tokens: require('../theme/tokens').default,
  semanticColors: require('../theme/tokens').lightTokens, colorScheme: 'light',
}) }));
jest.mock('../theme/useTheme', () => ({ useTheme: () => require('../theme/ThemeProvider').useTheme() }));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => mockNav, useRoute: () => ({ params: mockParams }), useFocusEffect: jest.fn(),
}));
jest.mock('../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../analytics/posthog.service', () => ({ track: jest.fn() }));
jest.mock('../services/authActions', () => ({ signOut: jest.fn() }));
jest.mock('../utils/haptics', () => ({ mediumTap: jest.fn(), successTap: jest.fn(), warningTap: jest.fn() }));
jest.mock('../config/purchaseSurfaces', () => ({ ...jest.requireActual('../config/purchaseSurfaces'), nonP2PPurchasesHidden: () => false }));
jest.mock('../config/featureFlags', () => ({ featureFlags: { deliverables: false, privateCommunityHub: true } }));
jest.mock('../services/api', () => ({
  __esModule: true, default: { get: jest.fn(async (url: string) => ({ data: url === '/coach/connect/status' && mockConnect ? mockConnect : url.includes('consent') ? {
    coach_id: 'coach', owner_access: false, consents: [{ scope: 'fitness.workouts', granted: mockConsent[0] }, { scope: 'fitness.food_macros', granted: mockConsent[1] }],
  } : { id: 'coach', name: 'Coach Lee' } })) },
  aiApi: { getStructuredContext: jest.fn(async () => ({ data: { coach: null } })) },
  usersApi: { getFoundingNumber: jest.fn(async () => ({ data: null })) },
}));
jest.mock('../api/clientPaymentsApi', () => ({ clientPaymentsApi: {
  confirmCheckoutSession: jest.fn(async () => mockPayment), getPaymentStatus: jest.fn(async () => mockPayment),
  getPurchaseDrops: jest.fn(async () => mockDrops), getPurchases: jest.fn(async () => ({ ok: true, data: [] })),
  getPackages: jest.fn(async () => ({ ok: true, data: [] })),
} }));
jest.mock('../services/wave11Adapters', () => ({ fetchCommunityHub: jest.fn(async () => ({ rooms: [], recentPosts: [] })) }));
jest.mock('../hooks/useExtensionPairing', () => ({
  useExtensionPairing: () => ({ status: mockPairStatus, code: 'ABCD', start: mockStart, retry: mockRetry, cancel: mockCancel }),
  PAIRING_REASON_COPY: {},
}));
jest.mock('../api/packagesApi', () => ({ ...jest.requireActual('../api/packagesApi'), coachPackagesApi: {
  list: jest.fn(async () => { throw Object.assign(new Error('Packages unavailable'), { response: { status: 404, data: { error: 'PACKAGES_DISABLED' } } }); }),
  get: jest.fn(async () => ({ data: mockPackage })),
  update: jest.fn(async () => ({ data: mockPackage })),
  publish: jest.fn(async () => ({ data: mockPackage })),
  unpublish: jest.fn(async () => ({ data: mockPackage })),
  archive: jest.fn(async () => ({ data: mockPackage })),
} }));
const mockPackage: import('../api/packagesApi').CoachPackage = {
  id: 'package', coachUserId: 'client', title: 'Strength', description: 'Training', priceCents: 9900,
  currency: 'usd', billingInterval: 'monthly', intervalCount: 1, trialDays: null, features: [],
  status: 'active', shareToken: null, subscriberCount: 0, monthlyRevenueCents: 0,
  createdAt: '2026-10-01', updatedAt: '2026-10-01', archivedAt: null, publishedAt: null,
};
import PurchaseUnpackScreen from '../screens/client/PurchaseUnpackScreen';
import MembershipScreen from '../screens/client/MembershipScreen';
import CheckoutReturnScreen from '../screens/client/CheckoutReturnScreen';
import PrivateCommunityHubScreen from '../screens/client/PrivateCommunityHubScreen';
import CoachPackagesListScreen from '../screens/coach/payments/CoachPackagesListScreen';
import CoachPackageEditScreen from '../screens/coach/payments/CoachPackageEditScreen';
import ExtensionPairingPanel from '../components/coach/ExtensionPairingPanel';
import ProfileScreen from '../screens/client/ProfileScreen';
jest.mock('../hooks/useIdentity', () => ({ useFoundingNumber: () => ({ data: null }) }));
jest.mock('../components/community/MilestoneCabinet', () => () => null);
beforeEach(() => {
  jest.clearAllMocks(); mockParams = { purchaseId: 'purchase' };
  mockPayment = { ok: true, data: { state: 'active', purchase_id: 'purchase', package_id: 'package', package_name: 'Strength' } };
  mockDrops = { ok: true, data: [] }; mockPairStatus = 'unavailable';
  mockUser = { id: 'client', email: 'client@example.test' }; mockConsent = [true, true]; mockConnect = null;
  jest.spyOn(require('react-native').AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
});
afterEach(() => jest.restoreAllMocks());
it('shows a neutral purchase empty state and keeps Done and refresh', async () => {
  const s = await render(React.createElement(PurchaseUnpackScreen));
  await waitFor(() => expect(s.getByText('Nothing released yet.')).toBeTruthy());
  await waitFor(() => expect(s.getByText('Items appear here when Coach Lee releases them.')).toBeTruthy());
  expect(s.queryByText(/notification each time/)).toBeNull();
  await fireEvent.press(s.getByTestId('purchase-unpack-done')); expect(mockNavigate).toHaveBeenLastCalledWith('Home');
  // The Screen wrapper (REDO-INSETS-133) puts the ScrollView at <testID>-scroll.
  await s.getByTestId('purchase-unpack-empty-scroll').props.refreshControl.props.onRefresh();
  expect(require('../api/clientPaymentsApi').clientPaymentsApi.getPurchaseDrops).toHaveBeenCalledTimes(2);
});
it('does not invent a coach when the purchase coach name is unavailable', async () => {
  require('../services/api').default.get.mockRejectedValueOnce(new Error('offline'));
  const s = await render(React.createElement(PurchaseUnpackScreen));
  await waitFor(() => expect(s.getByText('Nothing released yet.')).toBeTruthy());
  expect(s.getByText('Items appear here when they are released.')).toBeTruthy();
  expect(s.queryByText(/your coach|notification each time/)).toBeNull();
  await fireEvent.press(s.getByTestId('purchase-unpack-done')); expect(mockNavigate).toHaveBeenLastCalledWith('Home');
});
it.each(['not_configured', 'error'])('keeps purchase fallback Done and real Retry: %s', async (reason) => {
  mockDrops = { ok: false, reason, message: 'The included items did not load.' };
  const s = await render(React.createElement(PurchaseUnpackScreen));
  await waitFor(() => expect(s.getByTestId('purchase-unpack-done')).toBeTruthy());
  if (reason === 'error') await fireEvent.press(s.getByTestId('purchase-unpack-retry'));
  await fireEvent.press(s.getByTestId('purchase-unpack-done')); expect(mockNavigate).toHaveBeenLastCalledWith('Home');
});
it('keeps Membership Back, plans, messages and support without predicting coach activity', async () => {
  jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  const s = await render(React.createElement(MembershipScreen));
  await waitFor(() => expect(s.getByText('Access starts when a coach invite is attached to this account.')).toBeTruthy());
  await fireEvent.press(s.getByLabelText('Back')); expect(mockBack).toHaveBeenCalled();
  await fireEvent.press(s.getByLabelText('View coaching plans')); expect(mockNavigate).toHaveBeenLastCalledWith('ClientPackages');
  await fireEvent.press(s.getByLabelText('Message your coach')); expect(mockNavigate).toHaveBeenLastCalledWith('Home', { screen: 'Messages' });
  await fireEvent.press(s.getByLabelText('Contact support')); expect(Linking.openURL).toHaveBeenCalledWith(require('../config/env').HELP_CONTACT_URL);
});
it('confirms only payment status, retaining the Home action', async () => {
  mockParams = { outcome: 'success', session_id: 'session' };
  const s = await render(React.createElement(CheckoutReturnScreen));
  await waitFor(() => expect(s.getByText('Welcome to Strength')).toBeTruthy());
  expect(s.queryByText(/coach has been notified|will be in touch/)).toBeNull();
  await fireEvent.press(s.getByText('Go to home')); expect(mockNavigate).toHaveBeenCalled();
});
it.each(['cancel', 'error', 'pending'])('keeps checkout recovery routes without invented payment facts: %s', async (state) => {
  mockParams = { outcome: state === 'cancel' ? 'cancel' : 'success', session_id: 'session' };
  if (state === 'error') mockPayment = { ok: false, reason: 'not_configured' };
  if (state === 'pending') mockPayment = { ok: true, data: { state: 'none', purchase_id: null } };
  const s = await render(React.createElement(CheckoutReturnScreen));
  await waitFor(() => expect(s.getByText(state === 'cancel' ? 'Back to plans' : 'Go to home')).toBeTruthy());
  expect(s.queryByText(/Backend not configured|coach has been notified|will be in touch|within a few minutes/)).toBeNull();
  await fireEvent.press(s.getByText(state === 'cancel' ? 'Back to plans' : 'Go to home'));
  expect(mockNavigate).toHaveBeenLastCalledWith(state === 'cancel' ? 'MoreTab' : 'Home', ...(state === 'cancel' ? [{ screen: 'ClientPackages' }] : []));
});
it('keeps private rooms/posts and refresh, removing only a false voice-note placeholder', async () => {
  const s = await render(React.createElement(PrivateCommunityHubScreen));
  await waitFor(() => expect(s.getByText('Private rooms appear here after an invitation. No one is added without one.')).toBeTruthy());
  expect(s.getByText('Recent posts')).toBeTruthy(); expect(s.queryByText(/coming soon/i)).toBeNull();
  await s.getByLabelText('Private Community Hub screen').props.refreshControl.props.onRefresh(); expect(require('../services/wave11Adapters').fetchCommunityHub).toHaveBeenCalledTimes(2);
});
it('labels unavailable packages honestly and retains Back and refresh', async () => {
  const s = await render(React.createElement(CoachPackagesListScreen, { navigation: jest.requireMock('@react-navigation/native').useNavigation() }));
  await waitFor(() => expect(s.getByText('Packages are not available in this version.')).toBeTruthy());
  await fireEvent.press(s.getByLabelText('Go back')); expect(mockBack).toHaveBeenCalled();
  expect(s.getByTestId('coach-packages-list').props.refreshControl.props.onRefresh).toEqual(expect.any(Function));
});
it('keeps real package editing, preview and navigation, not a dead share row', async () => {
  const s = await render(React.createElement(CoachPackageEditScreen, {
    navigation: jest.requireMock('@react-navigation/native').useNavigation(), route: { key: 'edit', name: 'CoachPackageEdit', params: { packageId: 'package', initialPackage: mockPackage } },
  } as React.ComponentProps<typeof CoachPackageEditScreen>));
  await waitFor(() => expect(s.getByLabelText('Save changes')).toBeTruthy());
  expect(s.queryByText(/Share links are coming soon/i)).toBeNull();
  await fireEvent.press(s.getByLabelText('Preview as client')); await fireEvent.press(s.getByLabelText('Close preview'));
  for (const label of ['Manage content', 'View subscribers']) {
    await fireEvent.press(s.getByLabelText(label)); expect(mockNavigate).toHaveBeenCalled();
  }
  await fireEvent.press(s.getByLabelText('Make Strength live'));
  await waitFor(() => expect(require('../api/packagesApi').coachPackagesApi.publish).toHaveBeenCalled());
  await fireEvent.press(s.getByLabelText('Save changes'));
  await waitFor(() => expect(require('../api/packagesApi').coachPackagesApi.update).toHaveBeenCalled());
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await fireEvent.press(s.getByLabelText('Archive package')); expect(alert).toHaveBeenCalled();
  await fireEvent.press(s.getByLabelText('Go back')); expect(mockBack).toHaveBeenCalled();
});
it('retains real package sharing and the create/open-package routes', async () => {
  jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.sharedAction });
  // ALM-D119 (#ALM-E131): Share shows once GET /coach/connect/status reads "active".
  mockConnect = { state: 'active', charges_enabled: true, payouts_enabled: true };
  const s = await render(React.createElement(CoachPackageEditScreen, {
    navigation: jest.requireMock('@react-navigation/native').useNavigation(), route: { key: 'share', name: 'CoachPackageEdit', params: { packageId: 'package', initialPackage: { ...mockPackage, shareToken: 'real-token', publishedAt: '2026-10-01' } } },
  } as React.ComponentProps<typeof CoachPackageEditScreen>));
  await fireEvent.press(await s.findByLabelText('Share package link')); expect(Share.share).toHaveBeenCalled();
  require('../api/packagesApi').coachPackagesApi.list.mockResolvedValueOnce({ data: [mockPackage] });
  const list = await render(React.createElement(CoachPackagesListScreen, { navigation: jest.requireMock('@react-navigation/native').useNavigation() }));
  await waitFor(() => expect(list.getByLabelText('Edit Strength')).toBeTruthy());
  await fireEvent.press(list.getByLabelText('Create package')); expect(mockNavigate).toHaveBeenLastCalledWith('CoachPackageEdit', { packageId: null });
  await fireEvent.press(list.getByLabelText('Edit Strength')); expect(mockNavigate).toHaveBeenLastCalledWith('CoachPackageEdit', { packageId: 'package', initialPackage: mockPackage });
});
it('tells a coach who cannot take payments yet the approved Get paid line, not a Share that cannot sell (ALM-D119, #ALM-E131)', async () => {
  mockConnect = { state: 'details_needed', charges_enabled: false, payouts_enabled: false };
  const s = await render(React.createElement(CoachPackageEditScreen, {
    navigation: jest.requireMock('@react-navigation/native').useNavigation(), route: { key: 'getpaid', name: 'CoachPackageEdit', params: { packageId: 'package', initialPackage: { ...mockPackage, shareToken: 'real-token', publishedAt: '2026-10-01' } } },
  } as React.ComponentProps<typeof CoachPackageEditScreen>));
  expect(await s.findByText('Finish Get paid setup to share this package.')).toBeTruthy();
  await fireEvent.press(s.getByRole('button', { name: 'Get paid' }));
  expect(mockNavigate).toHaveBeenLastCalledWith('CoachSetup', { section: 'get_paid' });
  expect(s.queryByLabelText('Share package link')).toBeNull();
});
it('does not promise import enablement and keeps pairing Copy/Cancel/Review/Retry', async () => {
  const s = await render(React.createElement(ExtensionPairingPanel, { platformId: 'everfit' }));
  expect(s.getByText('Data import is not enabled on this account.')).toBeTruthy();
  mockPairStatus = 'waiting'; await s.rerender(React.createElement(ExtensionPairingPanel, { platformId: 'everfit' }));
  await fireEvent.press(s.getByTestId('pairing-copy')); await fireEvent.press(s.getByTestId('pairing-cancel'));
  expect(mockCancel).toHaveBeenCalled();
  mockPairStatus = 'paired'; await s.rerender(React.createElement(ExtensionPairingPanel, { platformId: 'everfit' }));
  await fireEvent.press(s.getByTestId('pairing-review-cta')); expect(mockNavigate).toHaveBeenLastCalledWith('ClientsStack', { screen: 'ClientsList', pop: true });
  mockPairStatus = 'failed'; await s.rerender(React.createElement(ExtensionPairingPanel, { platformId: 'everfit' }));
  await fireEvent.press(s.getByTestId('pairing-retry')); expect(mockRetry).toHaveBeenCalled();
});
it.each([
  [true, true, 'Workouts and meals are shared with Coach Lee.'],
  [false, false, 'Workouts and meals are not shared with Coach Lee.'],
  [true, false, 'Workouts are shared with Coach Lee. Meals are not shared with Coach Lee.'],
  [false, true, 'Workouts are not shared with Coach Lee. Meals are shared with Coach Lee.'],
])('matches each confirmed coach-sharing state (%s/%s)', async (workouts, meals, copy) => {
  mockUser.coach_id = 'coach'; mockConsent = [Boolean(workouts), Boolean(meals)];
  const s = await render(React.createElement(ProfileScreen));
  await act(async () => { jest.requireMock('@react-navigation/native').useFocusEffect.mock.calls.at(-1)?.[0](); });
  await waitFor(() => expect(s.getByText(String(copy))).toBeTruthy());
  expect(s.queryByText(/only to you/)).toBeNull();
});
it('does not invent privacy reassurance while sharing state is unavailable', async () => {
  mockUser.coach_id = 'coach';
  const s = await render(React.createElement(ProfileScreen));
  require('../services/api').default.get.mockRejectedValueOnce(new Error('offline')); // the sharing status, not the weights read as the page opens
  await act(async () => { jest.requireMock('@react-navigation/native').useFocusEffect.mock.calls.at(-1)?.[0](); });
  expect(s.queryByText(/Workouts.*(?:visible|shared)/)).toBeNull();
});
