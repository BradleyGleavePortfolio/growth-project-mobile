/**
 * B-SHEET-118 (agent 118): every backend reply the payment sheet can get is
 * told truthfully, with a working next action.
 *   B-342-1  recurring PAYMENT_RETRY / STRIPE_CHECKOUT_ERROR /
 *            SUBSCRIPTION_SETUP_UNAVAILABLE and unmapped answers do not prove
 *            no charge (backend #679 B-679-6): never "nothing was charged".
 *   B-342-2  backend #661 replay answers PAYMENT_ALREADY_COMPLETE /
 *            PAYMENT_CHECKOUT_CLOSED / PAYMENT_REFUNDED_OR_IN_REVIEW.
 *   C-342-1  (Sol) only bounded machine labels reach Sentry.
 *   Recurring CHECKOUT_KEY_OTHER_PLAN and PLAN_CHANGE_UNCONFIRMED; today's
 *   production backend (no subscription-intent route).
 *   B-343-4  a resumed trial's pinned first-charge date is reviewed.
 */
import {
  PACKAGE_PAYMENT_COPY,
  describeBackendFailure,
} from '../packagePayment';
import {
  planTerms,
  reconcileIntentTerms,
  type PurchasablePackage,
} from '../planTerms';
import { scrubEvent } from '../../services/sentryPrivacy';
import { scrubEvent as scrubCredentials } from '../../services/sentryScrub';

jest.mock('../../services/api', () => ({ __esModule: true, default: {} }));
const mockCapture = jest.fn();
jest.mock('../../services/sentry', () => ({
  captureError: (...args: unknown[]) => mockCapture(...args),
}));

function failed(status: number, data: Record<string, unknown>) {
  return { response: { status, data: { request_id: 'aabbccdd-1234', ...data } } };
}
const coded = (status: number, code: string) => failed(status, { code, error: code });
const NO_CHARGE = /nothing was charged|not charged|did not go through/i;

beforeEach(() => jest.clearAllMocks());

describe('B-342-1 unconfirmed recurring answers never claim no charge', () => {
  it.each([
    ['PAYMENT_RETRY', 503],
    ['STRIPE_CHECKOUT_ERROR', 502],
    ['SUBSCRIPTION_SETUP_UNAVAILABLE', 503],
  ])('%s on subscription-intent: not confirmed, check the plan, support, key kept', (code, status) => {
    const n = describeBackendFailure(coded(status, code), 'subscription_intent', '1234abcd');
    expect(n.message).not.toMatch(NO_CHARGE);
    expect(n.message).not.toMatch(/trial/i);
    expect(n.message).toBe(PACKAGE_PAYMENT_COPY.notConfirmed('aabbccdd'));
    expect(n).toEqual(expect.objectContaining({ support: true, reference: 'aabbccdd', openPlan: true }));
    expect(n.retireKey).toBeUndefined();
    expect(mockCapture).toHaveBeenCalledTimes(1);
  });

  it('control: on one-time payment-intent PAYMENT_RETRY means the key was freed before any secret', () => {
    expect(describeBackendFailure(coded(503, 'PAYMENT_RETRY'), 'payment_intent', null).message).toBe(
      PACKAGE_PAYMENT_COPY.retrySameAttempt,
    );
    expect(describeBackendFailure(coded(502, 'STRIPE_CHECKOUT_ERROR'), 'payment_intent', null).cause).toBe(
      'stripe_unavailable',
    );
  });

  it.each(['subscription_intent', 'payment_intent', 'plan_action', 'claim_free'] as const)(
    'an unmapped 500 on %s is neutral, keeps support and the server reference',
    (step) => {
      const n = describeBackendFailure(coded(500, 'INTERNAL'), step, '1234abcd');
      expect(n.message).not.toMatch(NO_CHARGE);
      expect(n.message).toBe(PACKAGE_PAYMENT_COPY.unknown('aabbccdd'));
      expect(n).toEqual(expect.objectContaining({ support: true, reference: 'aabbccdd', openPlan: true }));
      expect(mockCapture.mock.calls[0][1]).toEqual(expect.objectContaining({ code: 'INTERNAL', status: 500 }));
    },
  );

  it('control: a definite refusal keeps its specific no-charge copy', () => {
    const n = describeBackendFailure(coded(409, 'COACH_NOT_CONNECTED'), 'subscription_intent', null);
    expect(n.message).toBe(PACKAGE_PAYMENT_COPY.coachNotConnected);
    expect(n.support).toBe(true); // COACH-WORDS-M: the client may have no chat with the coach yet
  });

  it.each([
    ['COACH_NOT_CONNECTED', 'coach_not_connected', PACKAGE_PAYMENT_COPY.coachNotConnected],
    ['COACH_NOT_PAYOUT_READY', 'coach_not_ready', PACKAGE_PAYMENT_COPY.coachNotReady],
  ])('COACH-WORDS-M %s: the words stay, support with the reference there is, nothing to the crash reports', (code, cause, message) => {
    const plain = { response: { status: 409, data: { code, error: code } } }; // the server sent no reference
    for (const surface of ['sheet', 'plans', 'share_link'] as const) {
      expect(describeBackendFailure(coded(409, code), 'payment_intent', '1234abcd', { surface })).toEqual({ cause, message, support: true, reference: 'aabbccdd' });
      expect(describeBackendFailure(plain, 'payment_intent', '1234abcd', { surface })).toEqual({ cause, message, support: true, reference: '1234abcd' });
      expect(describeBackendFailure(plain, 'subscription_intent', null, { surface })).toEqual({ cause, message, support: true, reference: null });
    }
    expect(mockCapture).not.toHaveBeenCalled();
  });
});

describe('B-342-2 backend #661 finished one-time replays', () => {
  it('PAYMENT_ALREADY_COMPLETE: already paid, open the plan, refresh, retire the key', () => {
    const n = describeBackendFailure(coded(409, 'PAYMENT_ALREADY_COMPLETE'), 'payment_intent', null);
    expect(n.message).toBe(PACKAGE_PAYMENT_COPY.alreadyComplete);
    expect(n).toEqual(expect.objectContaining({ openPlan: true, completed: true, retireKey: true, support: false }));
  });

  it('PAYMENT_REFUNDED_OR_IN_REVIEW: status and support, never a new charge or a no-charge claim', () => {
    const n = describeBackendFailure(coded(409, 'PAYMENT_REFUNDED_OR_IN_REVIEW'), 'payment_intent', null);
    expect(n.message).toMatch(/refunded or is under review/);
    expect(n.message).not.toMatch(NO_CHARGE);
    expect(n).toEqual(expect.objectContaining({ openPlan: true, support: true, reference: 'aabbccdd' }));
    expect(n.retireKey).toBeUndefined();
  });

  it('PAYMENT_CHECKOUT_CLOSED: the next tap starts a new checkout', () => {
    const n = describeBackendFailure(coded(409, 'PAYMENT_CHECKOUT_CLOSED'), 'payment_intent', null);
    expect(n.message).toBe(PACKAGE_PAYMENT_COPY.checkoutClosed);
    expect(n.message).not.toMatch(NO_CHARGE);
    expect(n.retireKey).toBe(true);
  });
});

describe('recurring reply codes', () => {
  it('CHECKOUT_KEY_OTHER_PLAN retires the key with its own copy', () => {
    const n = describeBackendFailure(coded(409, 'CHECKOUT_KEY_OTHER_PLAN'), 'subscription_intent', null);
    expect(n).toEqual(expect.objectContaining({ cause: 'key_other_plan', retireKey: true }));
  });

  it('SUBSCRIPTION_ATTEMPT_EXPIRED retires the key', () => {
    expect(describeBackendFailure(coded(409, 'SUBSCRIPTION_ATTEMPT_EXPIRED'), 'subscription_intent', null).retireKey).toBe(true);
  });

  it('PLAN_CHANGE_UNCONFIRMED: sent but not confirmed, refresh the plans', () => {
    const n = describeBackendFailure(coded(503, 'PLAN_CHANGE_UNCONFIRMED'), 'plan_action', null);
    expect(n.message).toBe(PACKAGE_PAYMENT_COPY.planChangeUnconfirmed);
    expect(n.reload).toBe(true);
  });

  it("today's production backend has no subscription-intent route: a specific, proven no-charge answer", () => {
    const n = describeBackendFailure(
      failed(404, { statusCode: 404, error: 'Not Found', message: 'Cannot POST /v1/checkout/subscription-intent' }),
      'subscription_intent',
      null,
    );
    expect(n.cause).toBe('renewing_unavailable');
    expect(n.message).toBe(PACKAGE_PAYMENT_COPY.renewingUnavailable);
    expect(describeBackendFailure(coded(404, 'PACKAGE_NOT_FOUND'), 'subscription_intent', null).cause).toBe(
      'package_unavailable',
    );
  });
});

describe('C-342-1 only machine labels reach Sentry', () => {
  it('a free-form code or Stripe label never enters the event', () => {
    const marker = 'synthetic-person@example.invalid private coaching note';
    describeBackendFailure(failed(500, { code: marker }), 'subscription_intent', '1234abcd');
    const [err, extra] = mockCapture.mock.calls[0];
    const event = scrubCredentials(scrubEvent({ exception: { values: [{ value: String(err.message) }] }, extra }));
    expect(JSON.stringify(event)).not.toContain('synthetic-person');
    expect(JSON.stringify(event)).not.toContain('coaching note');
    expect(extra).toEqual(expect.objectContaining({ cause: 'http_500', code: null, reference: 'aabbccdd' }));
  });
});

describe('copy rules', () => {
  it('no first person, no exclamation marks, no generic error text', () => {
    for (const v of Object.values(PACKAGE_PAYMENT_COPY)) {
      const text = typeof v === 'function' ? (v as (...a: unknown[]) => string)('ref12345', 'ref12345') : v;
      expect(text).not.toMatch(/\b(we|We|us|our|Our)\b|!|went wrong/);
    }
  });
});

describe('B-343-4 a resumed trial keeps its pinned first-charge date', () => {
  // BILLQUOTE-M: the date the client saw is the server quote's, never now + 7.
  const shownEnd = new Date(2026, 9, 11, 1, 0, 0).toISOString();
  const trial: PurchasablePackage = {
    id: 'p1', name: 'Trial plan', currency: 'usd', amountCents: 9900, renewing: true,
    interval: 'month', intervalCount: 1, oneTimeCents: 0, trialDays: 7,
    quote: { dueTodayCents: 0, currency: 'usd', firstChargeAt: shownEnd, trialEnd: shownEnd },
  };
  const plan = (trialEndsAt: string | null) => ({
    amountCents: 9900, currency: 'usd', interval: 'month' as const, intervalCount: 1,
    firstChargeCents: 0, oneTimeCents: 0, trialDays: 7, trialEndsAt,
  });
  const pinned = new Date(2026, 9, 10, 13, 0, 0);

  it('a pinned date before the shown date needs review, and the review shows the pinned date', () => {
    const r = reconcileIntentTerms(trial, plan(pinned.toISOString()), 'setup');
    expect(r).toEqual(expect.objectContaining({ changed: true, trialDateMoved: true, inconsistent: false }));
    expect(r.adopted.quote?.firstChargeAt).toBe(pinned.toISOString());
    expect(planTerms(r.adopted).firstCharge).toContain('October 10, 2026');
    expect(planTerms(trial).firstCharge).toContain('October 11, 2026');
    // Confirming the reviewed date replays the same attempt: no second review.
    expect(reconcileIntentTerms(r.adopted, plan(pinned.toISOString()), 'setup').changed).toBe(false);
  });

  it('the same calendar date, or no pinned date, needs no review', () => {
    const same = new Date(2026, 9, 11, 13, 0, 0);
    expect(reconcileIntentTerms(trial, plan(same.toISOString()), 'setup').changed).toBe(false);
    expect(reconcileIntentTerms(trial, plan(null), 'setup').changed).toBe(false);
  });

  it('with no quote no date was shown, so there is nothing to compare or review', () => {
    const r = reconcileIntentTerms({ ...trial, quote: null }, plan(pinned.toISOString()), 'setup');
    expect(r).toEqual(expect.objectContaining({ changed: false, trialDateMoved: false, inconsistent: false }));
  });
});

describe('B-342-1 (Sol, 119) a package refusal proves nothing about an earlier same-key attempt', () => {
  // Production checks availability before the idempotency key lookup, so an
  // archived package answers PACKAGE_NOT_FOUND even when the same key's
  // earlier payment went through.
  const refusal = (data: Record<string, unknown> = {}) =>
    ({ response: { status: 404, data: { error: 'PACKAGE_NOT_FOUND', ...data } } });

  it.each([['payment_intent'], ['subscription_intent']] as const)(
    '%s: no charge claim; key kept; plan, support and the attempt reference offered',
    (step) => {
      const n = describeBackendFailure(refusal({ request_id: 'ffee0011-2233' }), step, 'def01234');
      expect(n.cause).toBe('package_unavailable');
      expect(n.message).toMatch(/^This plan is no longer offered, so it cannot be started from here\./);
      expect(n.message).not.toMatch(NO_CHARGE);
      expect(n.message).toContain('quote reference def01234');
      expect(n).toEqual(expect.objectContaining({ support: true, openPlan: true, reference: 'def01234', reload: true }));
      expect(n.retireKey).toBeUndefined();
      expect(n.completed).toBeUndefined();
      expect(mockCapture).not.toHaveBeenCalled();
    },
  );

  it('share link: the same truth, its own wording, no reload', () => {
    const n = describeBackendFailure(refusal(), 'payment_intent', 'def01234', { surface: 'share_link' });
    expect(n.message).toMatch(/^This plan cannot be bought from this account\./);
    expect(n.message).not.toMatch(NO_CHARGE);
    expect(n).toEqual(expect.objectContaining({ support: true, openPlan: true, reference: 'def01234' }));
    expect(n.reload).toBeUndefined();
    expect(n.retireKey).toBeUndefined();
  });

  it('without an attempt key the server reference is used, and none at all still reads cleanly', () => {
    expect(describeBackendFailure(refusal({ request_id: 'ffee0011-2233' }), 'payment_intent', null).reference).toBe('ffee0011');
    const bare = describeBackendFailure(refusal(), 'payment_intent', null);
    expect(bare.reference).toBeNull();
    expect(bare.message).toBe(PACKAGE_PAYMENT_COPY.packageUnavailable(null));
    expect(bare.message).not.toMatch(/reference|undefined|null/);
  });

  it('controls: authoritative replay answers keep their meaning', () => {
    expect(describeBackendFailure(coded(409, 'PAYMENT_ALREADY_COMPLETE'), 'payment_intent', 'def01234').completed).toBe(true);
    expect(describeBackendFailure(coded(409, 'PAYMENT_CHECKOUT_CLOSED'), 'payment_intent', 'def01234').retireKey).toBe(true);
  });
});
