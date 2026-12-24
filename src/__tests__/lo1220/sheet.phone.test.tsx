/** LO 1220 r1: the plan sheet with the refusal, laid out by the phone's own engine, at 320 wide and 200 percent text. */
import React from 'react';
import { Dimensions, Linking } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { onPhone, type Part, type Placed } from '../../testSupport/phoneScreen';

let mockWindow = { width: 320, height: 568, scale: 2, fontScale: 2 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));
jest.mock('../../theme/ThemeProvider', () => { const t = jest.requireActual('../../theme/tokens').default; return { useTheme: () => ({ tokens: t, semanticColors: t.lightTokens, colorScheme: 'light', colors: jest.requireActual('../../constants/colors').default }) }; });
jest.mock('../../storage/mmkv', () => ({ prefsStorage: { getStringAsync: jest.fn(async () => null), set: jest.fn(async () => undefined) } }));
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'client-1', role: 'student' }) }));
const mockPost = jest.fn();
const PKGS = [
  { id: '3f2b8c1e-5d4a-4e6b-9c7d-1a2b3c4d5e6f', name: 'Strength 12 weeks', amount_cents: 14900, currency: 'usd', billing_type: 'one_time', interval: null, description: null },
  { id: '99999999-8888-4777-8666-555555555555', name: 'Monthly coaching', amount_cents: 9900, currency: 'usd', billing_type: 'recurring', interval: 'month', description: null },
];
const mockPkgs = PKGS;
jest.mock('../../services/api', () => ({ __esModule: true, default: { get: async () => ({ data: mockPkgs }), post: (...a: unknown[]) => mockPost(...a) } }));
jest.mock('../../api/clientPaymentsApi', () => ({ clientPaymentsApi: { getEntitlement: async () => ({ ok: true, data: { entitlement_active: false } }), getPurchases: async () => ({ ok: true, data: [] }) } }));
const mockCapture = jest.fn();
jest.mock('../../services/sentry', () => ({ captureError: (...a: unknown[]) => mockCapture(...a) }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));
jest.mock('@stripe/stripe-react-native', () => ({ initStripe: jest.fn(), initPaymentSheet: jest.fn(), presentPaymentSheet: jest.fn(), useStripe: () => ({ initPaymentSheet: jest.fn(), presentPaymentSheet: jest.fn() }) }));
import PackageSelectionSheet from '../../components/PackageSelectionSheet';

jest.setTimeout(300000);
const real = Dimensions.get('window');
afterEach(() => { Dimensions.set({ window: real }); jest.restoreAllMocks(); });
const at = (p: Placed[], id: string) => p.find((q) => q.part.props.testID === id)!;
const said = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(said).join(''));

it.each([[320, 568, 2], [320, 568, 1.3], [390, 844, 1], [360, 640, 2]])('%s by %s at %s: words, reference and Email support stand whole, one under the other, over the button to pay', async (width, height, fontScale) => {
  mockWindow = { width, height, scale: 2, fontScale };
  Dimensions.set({ window: mockWindow });
  mockCapture.mockReset();
  mockPost.mockReset().mockRejectedValue(Object.assign(new Error('409'), { response: { status: 409, data: { error: 'COACH_NOT_PAYOUT_READY', message: 'x' }, headers: { 'x-request-id': 'ref12345-zz' } }, config: { headers: {} } }));
  const Sheet = PackageSelectionSheet as unknown as React.ComponentType<Record<string, unknown>>;
  const view = await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width, height }, insets: { top: 20, bottom: 0, left: 0, right: 0 } }}>
      <Sheet visible onDismiss={jest.fn()} onPaymentSuccess={jest.fn()} entitlementPollDelaysMs={[0, 0]} />
    </SafeAreaProvider>,
  );
  await waitFor(() => expect(view.getByTestId(`package-card-${PKGS[0].id}`)).toBeTruthy());
  await fireEvent.press(view.getByTestId(`package-card-${PKGS[0].id}`));
  await waitFor(() => expect(view.getByTestId('select-plan-btn').props.accessibilityState.disabled).toBe(false));
  await fireEvent.press(view.getByTestId('select-plan-btn'));
  await waitFor(() => expect(view.getByTestId('payment-error')).toBeTruthy());
  await act(async () => undefined);
  const tree = view.toJSON() as unknown as Part | Part[];
  // The sheet is a page sheet: as wide as the phone, a little lower. Its page is one scroll view, so what counts is the width and the order; a plain box stands for it.
  const plain = (part: Part | string): Part | string => (typeof part === 'string' ? part : { ...part, ...(part.type === 'Modal' ? { type: 'View', props: { style: { width, height } } } : {}), children: part.children?.map(plain) ?? null });
  const top = (Array.isArray(tree) ? tree : [tree]).map((part) => plain(part) as Part);
  const places = onPhone(top, { width, height, fontScale });
  const scroll = places.find((q) => /ScrollView/.test(q.part.type))!;
  expect(scroll.y + scroll.height).toBeLessThanOrEqual(height + 0.5); // what is under the edge is reached by moving the page
  const [words, ref, mail, pay] = ['payment-error', 'payment-error-reference', 'payment-support', 'select-plan-btn'].map((id) => at(places, id));
  const link = places.find((q) => q.part.type === 'Text' && said(q.part) === 'Email support')!;
  for (const q of [words, ref, mail, link, pay]) { expect(q.x).toBeGreaterThanOrEqual(23.5); expect(q.x + q.width).toBeLessThanOrEqual(width - 23.5); }
  expect(ref.y).toBeGreaterThanOrEqual(words.y + words.height - 0.5);
  expect(mail.y).toBeGreaterThanOrEqual(ref.y + ref.height - 0.5);
  expect(pay.y).toBeGreaterThanOrEqual(mail.y + mail.height - 0.5);
  expect(link.y).toBeGreaterThanOrEqual(mail.y - 0.5);
  expect(link.y + link.height).toBeLessThanOrEqual(mail.y + mail.height + 0.5);
  expect(mail.height + 16).toBeGreaterThanOrEqual(44); // hitSlop 8 above and below
  expect(JSON.stringify(tree).match(/ref12345/g)).toHaveLength(1);
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  await fireEvent.press(view.getByRole('button', { name: 'Email support' }));
  expect(open.mock.calls[0][0]).toMatch(/^mailto:.*ref12345/);
  expect(mockCapture).not.toHaveBeenCalled();
});
