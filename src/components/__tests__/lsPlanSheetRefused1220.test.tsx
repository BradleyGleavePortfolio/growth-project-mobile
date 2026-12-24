/**
 * OR-112-22: the Day 1 / package_prompt sheet takes payment for ONE-TIME
 * plans through POST /v1/checkout/payment-intent and the native PaymentSheet.
 * Renewing plans: PackageSelectionSheet.subscription.test.tsx (B-RECUR-MOB).
 *
 * Failing before: on main the sheet POSTed { package_id, idempotency_key } to
 * /v1/checkout/sessions (400 under forbidNonWhitelisted; that route never
 * returns PaymentSheet secrets), passed no customerId, and showed the same
 * generic "Payment failed. Please try again." for every cause.
 *
 * The real sheet is mounted; only the network (api), the Stripe native module,
 * storage, theme and Sentry are mocked. Copy is asserted as literal strings so
 * this file does not depend on the new module to load.
 */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

// Backend contract, growth-project-backend main 9cfd70d6:
//   src/checkout/checkout.controller.ts
//     export class CreatePaymentIntentDto {
//       @IsUUID() package_id!: string;
//       @IsUUID() idempotency_key!: string;
//     }
//     @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }))
//     @Post('payment-intent')   (controller prefix 'v1/checkout')
//   src/checkout/checkout.service.ts createPaymentIntentForClient returns
//     { client_secret, ephemeral_key, customer_id, publishable_key }
const BACKEND_DTO_FIELDS = ['idempotency_key', 'package_id'];
// class-validator IsUUID() (version 'all' via validator.js isUUID).
const IS_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PKG_A = '3f2b8c1e-5d4a-4e6b-9c7d-1a2b3c4d5e6f';
const PKG_B = '7a6b5c4d-3e2f-4a1b-8c9d-0e1f2a3b4c5d';
const PKG_FREE = '11111111-2222-4333-8444-555555555555';
const PKG_MONTHLY = '99999999-8888-4777-8666-555555555555';

const SECRETS = {
  client_secret: 'pi_test_123_secret_abc',
  ephemeral_key: 'ek_test_456',
  customer_id: 'cus_test_789',
  publishable_key: 'pk_test_backend',
};

jest.mock('../../theme/ThemeProvider', () => {
  const realTokens = jest.requireActual('../../theme/tokens').default;
  return {
    useTheme: () => ({
      tokens: realTokens,
      semanticColors: realTokens.lightTokens,
      colorScheme: 'light',
    }),
  };
});
jest.mock('../../storage/mmkv', () => ({
  prefsStorage: {
    getStringAsync: jest.fn(async () => null),
    set: jest.fn(async () => undefined),
  },
}));
jest.mock('../../hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ id: 'client-1', role: 'student' }),
}));
const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock('../../services/api', () => ({
  __esModule: true,
  default: {
    get: (...a: unknown[]) => mockGet(...a),
    post: (...a: unknown[]) => mockPost(...a),
  },
}));
const mockGetEntitlement = jest.fn();
const mockGetPurchases = jest.fn();
jest.mock('../../api/clientPaymentsApi', () => ({
  clientPaymentsApi: {
    getEntitlement: () => mockGetEntitlement(),
    getPurchases: () => mockGetPurchases(),
  },
}));
const mockCapture = jest.fn();
jest.mock('../../services/sentry', () => ({
  captureError: (...a: unknown[]) => mockCapture(...a),
}));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));

const mockInitStripe = jest.fn();
const mockInitPaymentSheet = jest.fn();
const mockPresent = jest.fn();
// Mutable so one test can remove the native module.
const mockStripeModule: Record<string, unknown> = {};
function installStripe() {
  mockStripeModule.initStripe = (...a: unknown[]) => mockInitStripe(...a);
  mockStripeModule.initPaymentSheet = (...a: unknown[]) => mockInitPaymentSheet(...a);
  mockStripeModule.presentPaymentSheet = (...a: unknown[]) => mockPresent(...a);
  mockStripeModule.useStripe = () => ({
    initPaymentSheet: (...a: unknown[]) => mockInitPaymentSheet(...a),
    presentPaymentSheet: (...a: unknown[]) => mockPresent(...a),
  });
}
installStripe();
jest.mock('@stripe/stripe-react-native', () => mockStripeModule);

// Required (not imported) so the Stripe mock is populated before the sheet
// module loads: main's sheet read `useStripe` once at module load, and an
// import would be hoisted above installStripe().
// eslint-disable-next-line @typescript-eslint/no-var-requires
const PackageSelectionSheet: typeof import('../PackageSelectionSheet').default =
  require('../PackageSelectionSheet').default;
// PLANS-REREAD-3-M: the app remembers a package paid here until sign-out; one case's payment is not the next one's.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { maybePaid }: typeof import('../../hooks/useFreshRead') = require('../../hooks/useFreshRead');

const PACKAGES = [
  { id: PKG_A, name: 'Strength 12 weeks', amount_cents: 14900, currency: 'usd', billing_type: 'one_time', interval: null, description: null },
  { id: PKG_B, name: 'Starter 4 weeks', amount_cents: 4900, currency: 'usd', billing_type: 'one_time', interval: null, description: null },
  { id: PKG_FREE, name: 'Free taster', amount_cents: 0, currency: 'usd', billing_type: 'one_time', interval: null, description: null },
  { id: PKG_MONTHLY, name: 'Monthly coaching', amount_cents: 9900, currency: 'usd', billing_type: 'recurring', interval: 'month', description: null },
];

function httpError(status: number, data: Record<string, unknown>) {
  return Object.assign(new Error(`Request failed with status code ${status}`), {
    response: { status, data, headers: {} },
    config: { headers: { 'X-Request-Id': 'abcdef12-sent-0000-0000-000000000000' } },
  });
}

/** Owner copy rules: no generic "try again later", no first person, no exclamation marks. */
function expectCopyRules(text: string) {
  expect(text).not.toMatch(/try again later/i);
  expect(text).not.toMatch(/something went wrong/i);
  expect(text).not.toMatch(/^please try again\.?$/i);
  expect(text).not.toMatch(/!/);
  expect(text).not.toMatch(/\b(we|we're|our|us|I|I'm|me|my)\b/);
}

async function mountAndSelect(pkgId = PKG_A, props: Partial<React.ComponentProps<typeof PackageSelectionSheet>> = {}) {
  const onPaymentSuccess = jest.fn();
  const onDismiss = jest.fn();
  const r = await render(
    <PackageSelectionSheet
      visible
      onDismiss={onDismiss}
      onPaymentSuccess={onPaymentSuccess}
      entitlementPollDelaysMs={[0, 0]}
      {...props}
    />,
  );
  await waitFor(() => expect(r.getByTestId(`package-card-${pkgId}`)).toBeTruthy());
  await fireEvent.press(r.getByTestId(`package-card-${pkgId}`));
  return { ...r, onPaymentSuccess, onDismiss };
}

async function pressSelect(r: Awaited<ReturnType<typeof mountAndSelect>>) {
  await fireEvent.press(r.getByTestId('select-plan-btn'));
}

/** The success moment shows; Continue leaves the sheet the paid way. */
async function finishSuccess(r: Awaited<ReturnType<typeof mountAndSelect>>) {
  await waitFor(() => expect(r.getByTestId('payment-success')).toBeTruthy());
  expect(r.onPaymentSuccess).not.toHaveBeenCalled();
  await fireEvent.press(r.getByTestId('payment-continue'));
  expect(r.onPaymentSuccess).toHaveBeenCalledTimes(1);
}

function paymentIntentCalls() {
  return mockPost.mock.calls.filter((c) => c[0] === '/v1/checkout/payment-intent');
}

const savedKey = process.env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY;
afterAll(() => {
  if (savedKey === undefined) delete process.env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY;
  else process.env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY = savedKey;
});

beforeEach(() => {
  jest.clearAllMocks();
  maybePaid.clear();
  installStripe();
  // A build key is present, as in an EAS build (main checked it before the POST).
  process.env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY = 'pk_test_build';
  // FR-1TO1R2: the sheet sells once the coach is named.
  mockGet.mockImplementation(async (url: string) =>
    url === '/v1/clients/me/coach' ? { data: { id: 'coach-1', name: 'Avery Stone' } } : { data: { packages: PACKAGES } });
  mockPost.mockImplementation(async (url: string) => {
    if (url === '/v1/checkout/payment-intent') return { data: { ...SECRETS } };
    throw httpError(404, { error: 'Not Found', message: `Cannot POST ${url}` });
  });
  mockInitStripe.mockResolvedValue(undefined);
  mockInitPaymentSheet.mockResolvedValue({});
  mockPresent.mockResolvedValue({});
  mockGetEntitlement.mockResolvedValue({ ok: true, data: { active: true } });
  // LS-914R2 B3: a clear payment is in force when its own purchase row is
  // (the server writes one paid row per payment-intent).
  mockGetPurchases.mockImplementation(async () => ({
    ok: true,
    data: paymentIntentCalls().map((c, i) => ({
      id: `synthetic-purchase-${i}`,
      package_id: (c[1] as { package_id: string }).package_id,
      status: 'paid',
      entitlement_active: true,
      created_at: `2026-10-30T12:00:0${i}.000Z`,
    })),
  }));
});

/** LS lens, round 1 of growth-project-mobile#1220: the refusal as the phone's own layout engine places it, small phone and large text. */
import { Linking } from 'react-native';
import { onPhone, type Part, type Placed } from '../../testSupport/phoneScreen';
jest.setTimeout(300000);
const said = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(said).join(''));
const sheetOf = (part: Part | string): Part | null => {
  if (typeof part === 'string') return null;
  if (/ScrollView/.test(part.type ?? '')) return part;
  for (const c of part.children ?? []) { const hit = sheetOf(c); if (hit) return hit; }
  return null;
};
describe.each(['COACH_NOT_CONNECTED', 'COACH_NOT_PAYOUT_READY'])('LS %s', (code) => {
  it.each([[320, 568, 2], [320, 568, 1.3], [390, 844, 1]])('%s by %s, text at %s: whole, in order, nothing over another, the way out takes a thumb', async (width, height, fontScale) => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    mockPost.mockRejectedValueOnce(httpError(409, { error: code, message: 'x' }));
    const r = await mountAndSelect();
    await pressSelect(r);
    await waitFor(() => expect(r.getByTestId('payment-support')).toBeTruthy());
    const places: Placed[] = onPhone([sheetOf([r.toJSON()].flat()[0] as unknown as Part)!], { width, height, fontScale });
    const at = (id: string) => places.find((q) => q.part.props.testID === id)!;
    const foot = (q: Placed) => q.y + q.height;
    const [words, ref, mail, pay, skip] = ['payment-error', 'payment-error-reference', 'payment-support', 'select-plan-btn', 'skip-package-btn'].map(at);
    for (const q of [words, ref, mail, pay, skip]) expect([q.x >= 23.5, q.x + q.width <= width - 23.5]).toEqual([true, true]);
    expect(foot(words)).toBeLessThanOrEqual(ref.y + 0.5);
    expect(foot(ref)).toBeLessThanOrEqual(mail.y + 0.5);
    expect(foot(mail)).toBeLessThanOrEqual(pay.y + 0.5);
    expect(mail.height).toBeGreaterThanOrEqual(43.9);
    expect(places.filter((q) => q.part.type === 'Text' && /^Reference /.test(said(q.part)))).toHaveLength(1);
    expect(JSON.stringify(r.toJSON()).match(/abcdef12/g)).toHaveLength(1);
    await fireEvent.press(r.getByTestId('payment-support'));
    expect(open).toHaveBeenCalledWith(expect.stringMatching(/^mailto:/));
    expect(mockCapture).not.toHaveBeenCalled();
    console.log(`LS PLACES ${code} ${width}x${height} at ${fontScale}: words ${Math.round(words.y)}-${Math.round(foot(words))}, mail ${Math.round(mail.y)}-${Math.round(foot(mail))}, pay ${Math.round(pay.y)}-${Math.round(foot(pay))}`);
    open.mockRestore();
  });
});
