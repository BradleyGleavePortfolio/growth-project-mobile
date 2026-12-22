/**
 * B-SHEET-118 (agent 118) round on split S2 (#343), real hook, synthetic
 * external boundaries:
 *   B-343-1 (Sol)  no payable native sheet after unmount / sign-out.
 *   B-343-2        per-package keys: A unknown -> B -> A replays A's key.
 *   B-343-3        #661 replay answers drive the key and the next action.
 *   B-343-1 (Opus) an unclear one-time result is read as "checking".
 *   B-343-4        a pinned trial date is reviewed before any card step.
 */
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { usePackagePurchase } from '../usePackagePurchase';
import { PACKAGE_PAYMENT_COPY } from '../../lib/packagePayment';
import type { PurchasablePackage } from '../../lib/planTerms';
import { authEvents } from '../../utils/authEvents';

const mockPost = jest.fn();
const mockGet = jest.fn();
jest.mock('../../services/api', () => ({
  __esModule: true,
  default: { post: (...a: unknown[]) => mockPost(...a), get: (...a: unknown[]) => mockGet(...a) },
}));
jest.mock('../../services/sentry', () => ({ captureError: jest.fn() }));
const mockPurchases = jest.fn();
const mockEntitlement = jest.fn();
jest.mock('../../api/clientPaymentsApi', () => ({
  clientPaymentsApi: {
    getPurchases: () => mockPurchases(),
    getEntitlement: (...args: unknown[]) => mockEntitlement(...args),
  },
}));
const mockInitSheet = jest.fn();
const mockPresent = jest.fn();
jest.mock('@stripe/stripe-react-native', () => ({
  initStripe: async () => undefined,
  initPaymentSheet: (...a: unknown[]) => mockInitSheet(...a),
  presentPaymentSheet: (...a: unknown[]) => mockPresent(...a),
}));

const A: PurchasablePackage = {
  id: '11111111-2222-4333-8444-555555555555', name: 'Synthetic A', amountCents: 4900, currency: 'usd',
  renewing: false, interval: null, intervalCount: 1, oneTimeCents: 0, trialDays: 0,
};
const B = { ...A, id: '99999999-8888-4777-8666-555555555555', name: 'Synthetic B' };
const recurring: PurchasablePackage = { ...A, renewing: true, interval: 'month' };
const secrets = {
  client_secret: 'pi_synthetic_secret_example', ephemeral_key: 'ek_synthetic',
  customer_id: 'cus_synthetic', publishable_key: 'pk_test_synthetic',
};
const plan = {
  amount_cents: 4900, currency: 'usd', interval: 'month', interval_count: 1,
  first_charge_cents: 4900, one_time_cents: 0, trial_days: 0,
};
const intent = { ...secrets, mode: 'payment', purchase_id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', plan };
const lostAnswer = () => new Error('Synthetic lost confirmation response');
const reply = (status: number, code: string) => ({ response: { status, data: { error: code, request_id: 'cafe0123-1' } } });
const keys = () => mockPost.mock.calls.map(([, body]) => (body as { idempotency_key: string }).idempotency_key);

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
}

async function mount() {
  const onEntitled = jest.fn();
  const onReloadNeeded = jest.fn();
  const hook = await renderHook(() =>
    usePackagePurchase({
      surface: 'sheet', appearance: {}, colorScheme: 'light',
      entitlementPollDelaysMs: [0], planPollDelaysMs: [0], recheckDelaysMs: [0], onEntitled, onReloadNeeded,
    }),
  );
  return { ...hook, onEntitled, onReloadNeeded };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockPost.mockImplementation(async (path: string) => ({ data: path.includes('subscription-intent') ? intent : secrets }));
  mockGet.mockResolvedValue({ data: null });
  mockInitSheet.mockResolvedValue({});
  mockPresent.mockResolvedValue({ error: { code: 'Canceled' } });
  mockPurchases.mockResolvedValue({ ok: true, data: [] });
  mockEntitlement.mockResolvedValue({ ok: true, data: { active: false } });
});

describe('B-343-1 (Sol) a flow that outlived its screen or account never opens a sheet', () => {
  it('unmount while the one-time intent is held', async () => {
    const held = deferred<{ data: typeof secrets }>();
    mockPost.mockReturnValueOnce(held.promise);
    const h = await mount();
    let running!: Promise<void>;
    await act(async () => { running = h.result.current.start(A); });
    await h.unmount();
    await act(async () => { held.resolve({ data: secrets }); await running; });
    expect(mockInitSheet).not.toHaveBeenCalled();
    expect(mockPresent).not.toHaveBeenCalled();
  });

  it('unmount while the subscription sheet initializes', async () => {
    const held = deferred<Record<string, never>>();
    mockInitSheet.mockReturnValueOnce(held.promise);
    const h = await mount();
    let running!: Promise<void>;
    await act(async () => { running = h.result.current.start(recurring); });
    await waitFor(() => expect(mockInitSheet).toHaveBeenCalledTimes(1));
    await h.unmount();
    await act(async () => { held.resolve({}); await running; });
    expect(mockPresent).not.toHaveBeenCalled();
  });

  it.each(['logout', 'login'])('%s while the intent is held: no sheet, state cleared, keys of the old account dropped', async (event) => {
    const held = deferred<{ data: typeof secrets }>();
    mockPost.mockReturnValueOnce(held.promise);
    const h = await mount();
    let running!: Promise<void>;
    await act(async () => { running = h.result.current.start(A); });
    await act(async () => { authEvents.emit(event); held.resolve({ data: secrets }); await running; });
    expect(mockInitSheet).not.toHaveBeenCalled();
    expect(h.result.current.state.phase).toBe('idle');
    expect(h.result.current.busy).toBe(false);
    await act(async () => { await h.result.current.start(A); });
    expect(keys()[1]).not.toBe(keys()[0]);
  });
});

describe('B-343-2 keys are kept per package', () => {
  it('A unknown -> B canceled -> A replays the A key', async () => {
    mockPresent.mockRejectedValueOnce(lostAnswer());
    const h = await mount();
    await act(async () => { await h.result.current.start(A); });
    expect(h.result.current.state.notice?.checkAgain).toBe(true);
    await act(async () => { await h.result.current.start(B); });
    await act(async () => { await h.result.current.start(A); });
    expect(keys()[2]).toBe(keys()[0]);
    expect(keys()[1]).not.toBe(keys()[0]);
  });
});

describe('B-343-3 finished replays (backend #661)', () => {
  it('PAYMENT_CHECKOUT_CLOSED retires the key', async () => {
    mockPost.mockRejectedValue(reply(409, 'PAYMENT_CHECKOUT_CLOSED'));
    const h = await mount();
    await act(async () => { await h.result.current.start(A); });
    await act(async () => { await h.result.current.start(A); });
    expect(keys()[1]).not.toBe(keys()[0]);
    expect(mockPresent).not.toHaveBeenCalled();
  });

  it('COACH-NET-M: PAYMENT_CHECKOUT_CLOSED asks the page for one fresh read and says why, and the notice stays', async () => {
    mockPost.mockRejectedValue(reply(409, 'PAYMENT_CHECKOUT_CLOSED'));
    const h = await mount();
    await act(async () => { await h.result.current.start(A); });
    expect(h.onReloadNeeded).toHaveBeenCalledTimes(1);
    expect(h.onReloadNeeded).toHaveBeenCalledWith('checkout_closed');
    expect(h.result.current.state.notice).toEqual(
      expect.objectContaining({ cause: 'checkout_closed', message: PACKAGE_PAYMENT_COPY.checkoutClosed }),
    );
  });

  it('PAYMENT_ALREADY_COMPLETE refreshes the entitlement and offers the plan', async () => {
    mockPost.mockRejectedValueOnce(reply(409, 'PAYMENT_ALREADY_COMPLETE'));
    const h = await mount();
    await act(async () => { await h.result.current.start(A); });
    expect(h.onEntitled).toHaveBeenCalledTimes(1);
    expect(h.result.current.state.notice).toEqual(
      expect.objectContaining({ message: PACKAGE_PAYMENT_COPY.alreadyComplete, openPlan: true }),
    );
    expect(mockPresent).not.toHaveBeenCalled();
  });

  it('PAYMENT_REFUNDED_OR_IN_REVIEW keeps the key and never opens a sheet', async () => {
    mockPost.mockRejectedValue(reply(409, 'PAYMENT_REFUNDED_OR_IN_REVIEW'));
    const h = await mount();
    await act(async () => { await h.result.current.start(A); });
    await act(async () => { await h.result.current.start(A); });
    expect(keys()[1]).toBe(keys()[0]);
    expect(h.result.current.state.notice).toEqual(expect.objectContaining({ support: true, openPlan: true }));
    expect(mockPresent).not.toHaveBeenCalled();
  });
});

describe('B-343-1 (Opus) an unclear one-time result is never "Payment received"', () => {
  it('LS-PAYFAIL B7: an older paid purchase does not confirm a new failed or unknown payment of the same package', async () => {
    mockPresent.mockResolvedValueOnce({ error: { code: 'Timeout' } });
    mockPurchases.mockResolvedValue({
      ok: true,
      data: [
        {
          id: 'synthetic-current-attempt',
          package_id: A.id,
          status: 'payment_failed',
          entitlement_active: false,
          access_expires_at: null,
          created_at: '2026-10-30T12:00:00.000Z',
        },
        {
          id: 'synthetic-current-other-plan',
          package_id: B.id,
          status: 'paid',
          entitlement_active: true,
          access_expires_at: null,
          created_at: '2026-10-15T12:00:00.000Z',
        },
        {
          id: 'synthetic-older-purchase',
          package_id: A.id,
          status: 'paid',
          entitlement_active: true,
          access_expires_at: null,
          created_at: '2026-10-01T12:00:00.000Z',
        },
      ],
    });
    const h = await mount();

    await act(async () => { await h.result.current.start(A); });

    expect(mockPresent).toHaveBeenCalledTimes(1);
    expect(mockPurchases).toHaveBeenCalledTimes(1);
    expect(h.result.current.state.success).toBeNull();
    expect(h.result.current.state.notice?.checkAgain).toBe(true);
    expect(h.onEntitled).not.toHaveBeenCalled();
  });

  it('reading the purchase after a lost answer is flagged as checking', async () => {
    const held = deferred<{ ok: boolean; data: unknown[] }>();
    mockPresent.mockRejectedValueOnce(lostAnswer());
    mockPurchases.mockReturnValueOnce(held.promise);
    const h = await mount();
    let running!: Promise<void>;
    await act(async () => { running = h.result.current.start(A); });
    await waitFor(() => expect(mockPurchases).toHaveBeenCalledTimes(1));
    expect(h.result.current.state).toEqual(expect.objectContaining({ phase: 'confirming', checking: true }));
    await act(async () => { held.resolve({ ok: true, data: [] }); await running; });
    expect(h.result.current.state.checking).toBe(false);
  });
});

describe('B-343-4 a resumed trial keeps its pinned first-charge date', () => {
  it('a pinned date that differs from the shown date is reviewed before any card step, then the same key replays', async () => {
    // BILLQUOTE-M: the date shown is the server quote's (October 11).
    const shown = new Date(2026, 9, 11, 1, 0, 0).toISOString();
    const pinned = new Date(2026, 9, 10, 13, 0, 0).toISOString();
    const trial: PurchasablePackage = {
      ...recurring, trialDays: 7,
      quote: { dueTodayCents: 0, currency: 'usd', firstChargeAt: shown, trialEnd: shown },
    };
    const setup = {
      ...intent, mode: 'setup', client_secret: 'seti_synthetic_secret_example',
      plan: { ...plan, first_charge_cents: 0, trial_days: 7, trial_ends_at: pinned },
    };
    mockPost.mockResolvedValue({ data: setup });
    const h = await mount();
    await act(async () => { await h.result.current.start(trial); });
    expect(mockInitSheet).not.toHaveBeenCalled();
    expect(h.result.current.state.phase).toBe('idle');
    expect(h.result.current.state.priceChange).toEqual(
      expect.objectContaining({ message: PACKAGE_PAYMENT_COPY.termsReviewTrialDate }),
    );
    expect(h.result.current.state.priceChange?.pkg.quote?.firstChargeAt).toBe(pinned);
    await act(async () => { await h.result.current.confirmNewPrice(); });
    expect(keys()[1]).toBe(keys()[0]);
    expect(mockInitSheet).toHaveBeenCalledTimes(1);
  });
});

describe('PF-1-M an unclear one-time result asks about its own purchase only', () => {
  const row = (id: string, created_at: string, over: Record<string, unknown> = {}) => ({
    id, package_id: A.id, status: 'paid', entitlement_active: true, access_expires_at: null, created_at, ...over,
  });

  it("this attempt's own paid purchase still confirms it, by its own id", async () => {
    mockPresent.mockResolvedValueOnce({ error: { code: 'Timeout' } });
    mockPurchases.mockResolvedValue({
      ok: true,
      data: [row('synthetic-own', '2026-10-30T12:00:00.000Z'), row('synthetic-older', '2026-10-01T12:00:00.000Z')],
    });
    const h = await mount();
    await act(async () => { await h.result.current.start(A); });
    expect(h.result.current.state.success).toEqual(
      expect.objectContaining({ kind: 'one_time', packageId: A.id, purchaseId: 'synthetic-own' }),
    );
    expect(h.onEntitled).toHaveBeenCalledTimes(1);
  });

  it('Check again reads the same purchase: a newer row of the package never confirms it; its own paid row does', async () => {
    mockPresent.mockResolvedValueOnce({ error: { code: 'Timeout' } });
    const own = (over: Record<string, unknown> = {}) => row('synthetic-own', '2026-10-30T12:00:00.000Z', over);
    const newer = row('synthetic-newer', '2026-10-31T12:00:00.000Z');
    mockPurchases.mockResolvedValueOnce({ ok: true, data: [own({ status: 'pending', entitlement_active: false })] });
    const h = await mount();
    await act(async () => { await h.result.current.start(A); });
    const unknown = h.result.current.state.notice;
    expect(unknown?.checkAgain).toBe(true);

    mockPurchases.mockResolvedValueOnce({ ok: true, data: [newer, own({ status: 'pending', entitlement_active: false })] });
    await act(async () => { await h.result.current.checkAgain(); });
    expect(h.result.current.state.success).toBeNull();
    expect(h.result.current.state.notice).toEqual(expect.objectContaining({
      checkAgain: true, message: unknown?.message, reference: unknown?.reference,
    }));
    expect(h.onEntitled).not.toHaveBeenCalled();

    mockPurchases.mockResolvedValueOnce({ ok: true, data: [newer, own()] });
    await act(async () => { await h.result.current.checkAgain(); });
    expect(h.result.current.state.success).toEqual(expect.objectContaining({ purchaseId: 'synthetic-own' }));
    expect(mockPost).toHaveBeenCalledTimes(1);
  });
});

describe('LS-914R2 B3: clear one-time confirmation also belongs to the purchased package', () => {
  it('another active package cannot announce the new pending package as active', async () => {
    // The native sheet succeeded: payment is known, but new-package access
    // has not arrived yet. The global entitlement is for the older other plan.
    mockPresent.mockResolvedValueOnce({});
    // Model the existing backend's optional package filter as well: a fix
    // may use that filter instead of reading the purchase row.
    mockEntitlement.mockImplementation(async (packageId?: string) => ({
      ok: true, data: { active: !packageId || packageId === B.id },
    }));
    mockPurchases.mockResolvedValue({ ok: true, data: [
      { id: 'synthetic-new-A', package_id: A.id, status: 'pending', entitlement_active: false,
        access_expires_at: null, created_at: '2026-10-30T12:00:00Z' },
      { id: 'synthetic-old-B', package_id: B.id, status: 'paid', entitlement_active: true,
        access_expires_at: null, created_at: '2026-10-01T12:00:00Z' },
    ] });
    const h = await mount();
    await act(async () => { await h.result.current.start(A); });
    expect(mockPresent).toHaveBeenCalledTimes(1);
    expect(h.result.current.state.success).toBeNull();
    expect(h.result.current.state.phase).toBe('confirmed_pending');
  });
});
