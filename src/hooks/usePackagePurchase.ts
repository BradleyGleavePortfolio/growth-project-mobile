/**
 * usePackagePurchase — the ONE purchase flow behind every surface that sells
 * a coach package (Day 1 / package_prompt sheet, Membership plans, share
 * links). Owner 16:04: renewing plans are sold as real subscriptions,
 * never as a one-time charge and never refused.
 *
 *   one-time package  -> POST /v1/checkout/payment-intent  -> PaymentSheet (payment)
 *                        -> bounded wait for the entitlement -> success
 *   renewing package  -> POST /v1/checkout/subscription-intent
 *                        -> PaymentSheet in payment mode (or setup mode for a trial)
 *                        -> "Confirming your plan": bounded polling of
 *                           GET /v1/checkout/subscriptions/:id until entitled
 *                        -> success moment (or a calm "still confirming" state)
 *   $0 package        -> POST /v1/packages/:id/claim-free (never Stripe)
 *
 * Idempotency: one key per purchase attempt (package + sale kind), reused on
 * every retry, cancel, decline and price confirmation, so the backend hands
 * back the same PaymentIntent / Subscription and nobody is charged twice.
 * B-343-2: keys are kept per package, so choosing another plan never forgets
 * an unresolved one; a key is retired only when its attempt is proven
 * finished. A synchronous in-flight guard drops double taps before any
 * request. B-343-1 (Sol): every await is followed by a liveness check (still
 * mounted, same signed-in account) before the next side effect, so a flow
 * that outlived its screen or account never opens a payable sheet.
 *
 * Secrets (client secret, ephemeral key) live only in local variables of one
 * attempt: never in React state, storage, logs, Sentry or analytics.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Linking } from "react-native";
import { resolveStripePublishableKey } from "../config/stripe";
import { resolveWalletConfig } from "../config/wallets";
import { clientPaymentsApi, type ClientPurchase } from "../api/clientPaymentsApi";
import { generateIdempotencyKey } from "../utils/idempotency";
import { authEvents } from "../utils/authEvents";
import { shortReference } from "../utils/correlation";
import {
  PACKAGE_PAYMENT_COPY,
  STRIPE_RETURN_URL,
  STRIPE_URL_SCHEME,
  backendCodeOf,
  backendFieldOf,
  claimFreePackage,
  createPackagePaymentIntent,
  createSubscriptionIntent,
  describeBackendFailure,
  describeMissingPublishableKey,
  describePlanPaymentFailed,
  describeSdkMissing,
  describeSheetCrash,
  describeSheetFailure,
  fetchClientPackage,
  getClientPlan,
  isSheetCanceled,
  isUncertainSheetResult,
  listClientPlans,
  loadPackageStripeSdk,
  plansChanged,
  reportPackagePaymentFailure,
  type ClientPlan,
  type PackagePaymentNotice,
  type PaymentSheetSecrets,
  type StripeSdkError,
} from "../lib/packagePayment";
import {
  attemptPurchase,
  formatPlanDate,
  money,
  planTerms,
  purchasableFromCoachPackage,
  reconcileIntentTerms,
  saleKindOf,
  type PurchasablePackage,
  type SaleKind,
} from "../lib/planTerms";
import { maybePaid } from "./useFreshRead";

export type PurchasePhase =
  | "idle"
  | "starting"
  | "paying"
  | "confirming"
  | "confirm_slow"
  | "confirmed_pending"
  | "success";

export interface PurchaseSuccess {
  kind: "subscription" | "trial" | "one_time" | "free";
  title: string;
  body: string;
  /** C5-S1: the package bought and, when known, its purchase row. */
  packageId: string;
  purchaseId: string | null;
}

export interface PriceChange {
  pkg: PurchasablePackage;
  oldCents: number;
  newCents: number;
  /**
   * B-334-4: the review copy when more than the renewal price moved (trial,
   * one-time part, currency, cadence). Absent: the price-change copy.
   */
  message?: string;
  /** The confirm button label for a terms review. */
  confirmLabel?: string;
  /** PLANS-REREAD-3-M: the page saw the new terms itself, before anything was sent; the yes goes through its own rule. */
  atPage?: boolean;
}

export interface PurchaseState {
  phase: PurchasePhase;
  packageId: string | null;
  /** How the current attempt is sold (drives the progress copy). */
  saleKind: SaleKind | null;
  notice: PackagePaymentNotice | null;
  priceChange: PriceChange | null;
  alreadyActive: { purchaseId: string | null } | null;
  success: PurchaseSuccess | null;
  /** The calm slow-state copy (no sheet ran: never "Your card was accepted"). */
  slowMessage: string | null;
  /** B-343-1 (Opus): reading an unclear card result; never "Payment received". */
  checking: boolean;
}

export type PurchaseSurface = "sheet" | "plans" | "share_link";

export interface UsePackagePurchaseOptions {
  surface: PurchaseSurface;
  /** The phone's own payment state says that a payment failed (useDunning). */
  paymentFailed?: boolean;
  /** TGP-themed PaymentSheet appearance (OR-110-2). */
  appearance: Record<string, unknown>;
  colorScheme: "light" | "dark" | null | undefined;
  /** Waits between GET /subscriptions/:id polls. About 30 s by default. */
  planPollDelaysMs?: number[];
  /** Waits between entitlement checks after a one-time payment. About 10 s. */
  entitlementPollDelaysMs?: number[];
  /** "Check again" from the calm slow state. */
  recheckDelaysMs?: number[];
  /** Called once the plan is entitled (refresh the entitlement cache). */
  onEntitled?: () => void;
  /**
   * The surface's package list may be stale (price or terms moved, or this
   * checkout closed). `cause` is the notice's own.
   */
  onReloadNeeded?: (cause: string) => void;
  /**
   * Share links only: the link's token, sent with subscription-intent so a
   * refusal for a coach the client is not connected with is explained
   * (PACKAGE_COACH_NOT_CONNECTED). Never sent to payment-intent.
   */
  shareToken?: string | null;
  /** B-PACKAGE-135: the coach code a client with no coach joins through (both intents). */
  joinCode?: string | null;
}

export const PLAN_POLL_DELAYS_MS = [
  0, 1000, 1500, 2000, 2500, 3000, 4000, 5000, 5000, 6000,
];
export const ENTITLEMENT_POLL_DELAYS_MS = [0, 1500, 2500, 3000, 3000];
export const RECHECK_DELAYS_MS = [0, 2000, 4000];
const MERCHANT_DISPLAY_NAME = "TGP Fitness";

const IDLE: PurchaseState = {
  phase: "idle",
  packageId: null,
  saleKind: null,
  notice: null,
  priceChange: null,
  alreadyActive: null,
  success: null,
  slowMessage: null,
  checking: false,
};

type SheetOutcome =
  | { kind: "done" }
  | { kind: "canceled" }
  | { kind: "notice"; notice: PackagePaymentNotice }
  // B-334-3: the sheet was presented but ended without a clear answer (the
  // native call threw, timed out, lost the connection, or failed without
  // any card detail). The payment may have committed: read before telling.
  | { kind: "uncertain"; cause: string; stripe: StripeSdkError | null }
  // The screen or the signed-in account went away: stop without a side effect.
  | { kind: "stale" };

const STALE: SheetOutcome = { kind: "stale" };

const wait = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

function infoNotice(cause: string, message: string): PackagePaymentNotice {
  return { cause, message, support: false, reference: null, tone: "info" };
}

function dateCopy(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : formatPlanDate(d);
}

/** B-343-2: the attempt identity a key belongs to (package + sale kind). */
/** A purchase row is in force: paid (or active) and its access granted. */
function ownRowInForce(row: { status: string; entitlement_active?: boolean | null }): boolean {
  return row.entitlement_active === true && (row.status === "paid" || row.status === "active");
}

function attemptId(pkg: PurchasablePackage): string {
  return `${pkg.id}:${saleKindOf(pkg)}`;
}

/** B-334-4: the price-change / terms-review state for an adopted package. */
function priceChangeFor(
  pkg: PurchasablePackage,
  adopted: PurchasablePackage,
  trialRemoved = pkg.trialDays > 0 && adopted.trialDays === 0,
  trialDateMoved = false,
): PriceChange {
  const onlyPrice =
    adopted.amountCents !== pkg.amountCents &&
    adopted.oneTimeCents === pkg.oneTimeCents &&
    adopted.currency === pkg.currency &&
    adopted.interval === pkg.interval &&
    adopted.intervalCount === pkg.intervalCount &&
    adopted.trialDays === pkg.trialDays &&
    adopted.words === pkg.words;
  if (onlyPrice) {
    return {
      pkg: adopted,
      oldCents: pkg.amountCents,
      newCents: adopted.amountCents,
    };
  }
  return {
    pkg: adopted,
    oldCents: pkg.amountCents,
    newCents: adopted.amountCents,
    message: trialRemoved
      ? PACKAGE_PAYMENT_COPY.termsReviewTrialRemoved
      : trialDateMoved && adopted.amountCents === pkg.amountCents
        ? PACKAGE_PAYMENT_COPY.termsReviewTrialDate
        : PACKAGE_PAYMENT_COPY.termsReview,
    confirmLabel: planTerms(adopted).cta,
  };
}

export function usePackagePurchase(opts: UsePackagePurchaseOptions) {
  const {
    surface,
    appearance,
    colorScheme,
    planPollDelaysMs = PLAN_POLL_DELAYS_MS,
    entitlementPollDelaysMs = ENTITLEMENT_POLL_DELAYS_MS,
    recheckDelaysMs = RECHECK_DELAYS_MS,
  } = opts;
  const [state, setState] = useState<PurchaseState>(IDLE);

  // Latest callbacks without re-creating the flow on every render.
  const optsRef = useRef(opts);
  useEffect(() => {
    optsRef.current = opts;
  });

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  /** B-343-2: one key per package + sale kind, kept until proven finished. */
  const attemptsRef = useRef(new Map<string, string>());
  const inFlightRef = useRef(false);
  /** B-343-1 (Sol): bumped on sign-out / sign-in; a flow of another account stops. */
  const epochRef = useRef(0);
  /** The plan being confirmed (for Check again). Ids only, never secrets. */
  const confirmingRef = useRef<{
    purchaseId: string;
    pkg: PurchasablePackage;
    trial: boolean;
    /** B-334-3: the card step ended without a clear answer. */
    uncertain: boolean;
    /** Short reference of the attempt (support), never a secret. */
    ref: string | null;
    /** No sheet ran (backend mode 'none'). */
    noSheet?: boolean;
  } | null>(null);
  /** B-334-3: a one-time payment whose card step ended without a clear answer. */
  const oneTimeUnknownRef = useRef<{
    pkg: PurchasablePackage;
    ref: string | null;
    /** LS-PAYFAIL B7: this attempt's purchase row, pinned on first sight. */
    purchaseId: string | null;
  } | null>(null);

  const set = useCallback((patch: Partial<PurchaseState>) => {
    if (mountedRef.current) setState((s) => ({ ...s, ...patch }));
  }, []);

  useEffect(() => {
    // Keys, reads and notices belong to the account that started them.
    const onAccountChange = () => {
      epochRef.current += 1;
      attemptsRef.current.clear();
      maybePaid.clear();
      confirmingRef.current = null;
      oneTimeUnknownRef.current = null;
      if (mountedRef.current) setState(IDLE);
    };
    authEvents.on("logout", onAccountChange);
    authEvents.on("login", onAccountChange);
    return () => {
      authEvents.off("logout", onAccountChange);
      authEvents.off("login", onAccountChange);
    };
  }, []);

  const attemptKeyFor = useCallback((pkg: PurchasablePackage): string => {
    const id = attemptId(pkg);
    const cur = attemptsRef.current.get(id);
    if (cur) return cur;
    const next = generateIdempotencyKey();
    attemptsRef.current.set(id, next);
    return next;
  }, []);
  const retireAttempt = useCallback((pkg: PurchasablePackage) => {
    attemptsRef.current.delete(attemptId(pkg));
  }, []);

  const finishSuccess = useCallback(
    (success: PurchaseSuccess, pkg?: PurchasablePackage) => {
      if (pkg) retireAttempt(pkg);
      confirmingRef.current = null;
      oneTimeUnknownRef.current = null;
      plansChanged(); // You's Your plans row reads the plans again
      try {
        optsRef.current.onEntitled?.();
      } catch {
        // a cache refresh can never break the success moment
      }
      set({
        phase: "success",
        success,
        notice: null,
        priceChange: null,
        alreadyActive: null,
        checking: false,
      });
    },
    [retireAttempt, set],
  );

  const showNotice = useCallback(
    (n: PackagePaymentNotice, pkg?: PurchasablePackage) => {
      // B-342-2 / B-343-3: the backend's machine flags drive the next step.
      if (pkg && n.retireKey) retireAttempt(pkg);
      if (pkg && n.cause === "in_progress") maybePaid.add(pkg.id);
      if (n.completed) {
        try {
          optsRef.current.onEntitled?.();
        } catch {
          // best effort
        }
      }
      set({ phase: "idle", notice: n, checking: false });
      if (n.reload) {
        try {
          optsRef.current.onReloadNeeded?.(n.cause);
        } catch {
          // best effort
        }
      }
    },
    [retireAttempt, set],
  );

  // ── PaymentSheet ──────────────────────────────────────────────────────────
  const runSheet = useCallback(
    async (
      secrets: PaymentSheetSecrets,
      mode: "payment" | "setup",
      pkg: PurchasablePackage,
      ref: string | null,
      live: () => boolean,
    ): Promise<SheetOutcome> => {
      const sdk = loadPackageStripeSdk();
      if (!sdk) return { kind: "notice", notice: describeSdkMissing() };
      // The backend key always matches the secret key that minted the
      // intent (same mode, same account); the build key is the fallback.
      const publishableKey =
        secrets.publishableKey || resolveStripePublishableKey();
      if (!publishableKey)
        return { kind: "notice", notice: describeMissingPublishableKey(ref) };
      const wallet = resolveWalletConfig({
        currency: pkg.currency,
        publishableKey,
      });

      let init: { error?: StripeSdkError } | undefined;
      try {
        await sdk.initStripe({
          publishableKey,
          ...(wallet.merchantIdentifier
            ? { merchantIdentifier: wallet.merchantIdentifier }
            : {}),
          urlScheme: STRIPE_URL_SCHEME,
          setReturnUrlSchemeOnAndroid: true,
        });
        if (!live()) return STALE;
        init = await sdk.initPaymentSheet({
          merchantDisplayName: MERCHANT_DISPLAY_NAME,
          customerId: secrets.customerId,
          customerEphemeralKeySecret: secrets.ephemeralKey,
          ...(mode === "setup"
            ? {
                setupIntentClientSecret: secrets.clientSecret,
                primaryButtonLabel: "Start free trial",
              }
            : { paymentIntentClientSecret: secrets.clientSecret }),
          returnURL: STRIPE_RETURN_URL,
          allowsDelayedPaymentMethods: false,
          style: colorScheme === "dark" ? "alwaysDark" : "alwaysLight",
          appearance,
          ...(wallet.applePay ? { applePay: wallet.applePay } : {}),
          ...(wallet.googlePay ? { googlePay: wallet.googlePay } : {}),
        });
      } catch {
        // B-343-1 (Sol, 119): a rejected init is fenced like a fulfilled one.
        if (!live()) return STALE;
        return {
          kind: "notice",
          notice: describeSheetCrash("sheet_init", ref),
        };
      }
      if (!live()) return STALE;
      if (init?.error) {
        return {
          kind: "notice",
          notice: describeSheetFailure(init.error, "sheet_init", ref, mode),
        };
      }
      let presented: { error?: StripeSdkError } | undefined;
      // Bank authentication can leave the app. Unlike Update card, these
      // purchase surfaces had no listener to hand the bank's return to the
      // native SDK, leaving PaymentSheet waiting after a successful return.
      // Subscribe before presentation and only for this sheet's lifetime.
      const bankReturn = Linking.addEventListener("url", ({ url }) => {
        const normalized = url.toLowerCase();
        if (
          !live() ||
          !(
            normalized === STRIPE_RETURN_URL ||
            normalized.startsWith(`${STRIPE_RETURN_URL}?`) ||
            normalized.startsWith(`${STRIPE_RETURN_URL}#`)
          )
        ) return;
        // The callback URL may contain payment details: never log it.
        // A failed callback leaves the existing uncertain-result recovery
        // in charge; it must never manufacture a paid result.
        void Promise.resolve()
          .then(() => {
            if (live()) return sdk.handleURLCallback?.(url);
            return false;
          })
          .catch(() => undefined);
      });
      try {
        presented = await sdk.presentPaymentSheet();
        if (!presented?.error || isUncertainSheetResult(presented.error))
          maybePaid.add(pkg.id);
      } catch {
        maybePaid.add(pkg.id);
        if (!live()) return STALE;
        // The native call threw after the sheet was shown: the payment may
        // have committed (B-334-3).
        return {
          kind: "uncertain",
          cause: "sheet_present_threw",
          stripe: null,
        };
      } finally {
        bankReturn.remove();
      }
      if (!live()) return STALE;
      if (presented?.error) {
        if (isSheetCanceled(presented.error)) return { kind: "canceled" };
        if (isUncertainSheetResult(presented.error)) {
          return {
            kind: "uncertain",
            cause:
              presented.error.code === "Timeout"
                ? "sheet_present_timeout"
                : presented.error.type === "api_connection_error"
                  ? "sheet_present_connection"
                  : "sheet_present_unknown",
            stripe: presented.error,
          };
        }
        return {
          kind: "notice",
          notice: describeSheetFailure(
            presented.error,
            "sheet_present",
            ref,
            mode,
          ),
        };
      }
      return { kind: "done" };
    },
    [appearance, colorScheme],
  );

  // ── Confirming a subscription ─────────────────────────────────────────────
  const successForPlan = useCallback(
    (
      plan: ClientPlan,
      pkg: PurchasablePackage,
      trial: boolean,
    ): PurchaseSuccess => {
      const amount = money(
        plan.amountCents || pkg.amountCents,
        plan.currency || pkg.currency,
      );
      if (trial || plan.state === "trialing") {
        // The server's date only (the plan, else the quote); never worked out.
        const date =
          dateCopy(plan.trialEndsAt) ?? dateCopy(pkg.quote?.firstChargeAt);
        return {
          kind: "trial",
          packageId: pkg.id,
          purchaseId: plan.purchaseId,
          title: PACKAGE_PAYMENT_COPY.successTrialTitle,
          body: PACKAGE_PAYMENT_COPY.successBody(
            plan.packageName || pkg.name,
            date ? PACKAGE_PAYMENT_COPY.firstChargeOn(amount, date) : null,
          ),
        };
      }
      const next = dateCopy(plan.nextChargeAt);
      return {
        kind: "subscription",
        packageId: pkg.id,
        purchaseId: plan.purchaseId,
        title: PACKAGE_PAYMENT_COPY.successTitle,
        body: PACKAGE_PAYMENT_COPY.successBody(
          plan.packageName || pkg.name,
          next ? PACKAGE_PAYMENT_COPY.nextChargeOn(amount, next) : null,
        ),
      };
    },
    [],
  );

  /**
   * "done" = success or notice shown; "pending" = still confirming after the
   * delays (show the slow state); "stale" = the screen, the account or the
   * attempt went away (B-343-1 Sol): no further read, callback or state.
   */
  const pollPlan = useCallback(
    async (delays: number[]): Promise<"done" | "pending" | "stale"> => {
      const c = confirmingRef.current;
      if (!c) return "stale";
      // An account change clears confirmingRef, so identity covers the epoch.
      const gone = () => !mountedRef.current || confirmingRef.current !== c;
      for (const delay of delays) {
        if (delay > 0) await wait(delay);
        if (gone()) return "stale";
        let plan: ClientPlan | null = null;
        try {
          plan = await getClientPlan(c.purchaseId);
        } catch {
          // Stripe or the network is slow; the card step already finished.
          // Fenced like a fulfilled read before the next request.
          if (gone()) return "stale";
          continue;
        }
        // C-334-3: unmounted or superseded while the read was in flight.
        if (gone()) return "stale";
        if (!plan) continue;
        if (
          plan.entitlementActive &&
          (plan.state === "active" ||
            plan.state === "trialing" ||
            plan.state === "past_due")
        ) {
          finishSuccess(successForPlan(plan, c.pkg, c.trial), c.pkg);
          return "done";
        }
        if (plan.state === "payment_failed") {
          confirmingRef.current = null;
          showNotice(describePlanPaymentFailed());
          return "done";
        }
        if (plan.state === "ended") {
          confirmingRef.current = null;
          const ref = shortReference(c.purchaseId);
          const n: PackagePaymentNotice = {
            cause: "plan_ended_while_confirming",
            message: PACKAGE_PAYMENT_COPY.endedWhileConfirming(ref),
            support: true,
            reference: ref,
          };
          reportPackagePaymentFailure("plan_poll", n);
          showNotice(n);
          return "done";
        }
      }
      return gone() ? "stale" : "pending";
    },
    [finishSuccess, showNotice, successForPlan],
  );

  /** The calm slow state, with copy that matches what actually happened. */
  const showSlow = useCallback(() => {
    const c = confirmingRef.current;
    try {
      optsRef.current.onEntitled?.();
    } catch {
      // best effort
    }
    set({
      phase: "confirm_slow",
      slowMessage: c?.noSheet ? PACKAGE_PAYMENT_COPY.confirmSlowNoSheet : null,
      checking: false,
    });
  }, [set]);

  /** B-334-3: the outcome is not known; never claims that nothing was charged. */
  const showOutcomeUnknown = useCallback(
    (cause: string, ref: string | null, stripe: StripeSdkError | null) => {
      const n: PackagePaymentNotice = {
        cause,
        message: PACKAGE_PAYMENT_COPY.outcomeUnknown(ref),
        support: true,
        reference: ref,
        checkAgain: true,
      };
      reportPackagePaymentFailure("sheet_present", n, { stripe });
      set({ phase: "idle", notice: n, checking: false });
    },
    [set],
  );

  /**
   * B-334-3: the card sheet of a subscription ended without a clear answer.
   * Read the plan (bounded) and tell only what the backend and Stripe show:
   * entitled -> success; paid / processing / card saved -> keep confirming;
   * awaiting payment / card -> nothing was charged (the same key replays the
   * same attempt); anything else -> outcome unknown, Check again.
   */
  const settleUncertain = useCallback(
    async (stripe: StripeSdkError | null, cause: string): Promise<void> => {
      const c = confirmingRef.current;
      if (!c) return;
      set({ phase: "confirming", notice: null });
      for (const delay of recheckDelaysMs) {
        if (delay > 0) await wait(delay);
        if (!mountedRef.current) return;
        if (confirmingRef.current !== c) return;
        let plan: ClientPlan | null = null;
        try {
          plan = await getClientPlan(c.purchaseId);
        } catch {
          if (!mountedRef.current || confirmingRef.current !== c) return;
          continue;
        }
        if (!mountedRef.current || confirmingRef.current !== c) return;
        if (!plan) continue;
        if (
          plan.entitlementActive &&
          (plan.state === "active" ||
            plan.state === "trialing" ||
            plan.state === "past_due")
        ) {
          finishSuccess(successForPlan(plan, c.pkg, c.trial), c.pkg);
          return;
        }
        if (plan.state === "payment_failed") {
          confirmingRef.current = null;
          showNotice(describePlanPaymentFailed());
          return;
        }
        if (plan.state === "ended" || plan.checkoutState === "ended") {
          // B-343-6 (Sol): ended (canceled) is not proof that no payment of
          // this plan ever succeeded: no no-charge claim, support + reference.
          confirmingRef.current = null;
          retireAttempt(c.pkg);
          const ref = shortReference(c.purchaseId);
          const n: PackagePaymentNotice = {
            cause: "plan_ended_while_confirming",
            message: PACKAGE_PAYMENT_COPY.endedWhileConfirming(ref),
            support: true,
            reference: ref,
          };
          reportPackagePaymentFailure("plan_poll", n);
          showNotice(n);
          return;
        }
        if (
          plan.checkoutState === "paid" ||
          plan.checkoutState === "processing" ||
          plan.checkoutState === "card_saved"
        ) {
          // The card step did finish: the webhook is on its way.
          retireAttempt(c.pkg);
          confirmingRef.current = { ...c, uncertain: false };
          if ((await pollPlan(planPollDelaysMs)) === "pending") showSlow();
          return;
        }
        if (
          plan.checkoutState === "awaiting_payment" ||
          plan.checkoutState === "awaiting_card"
        ) {
          // Stripe shows no payment and no saved card: proven not charged.
          // The key stays, so the next tap replays the same attempt.
          confirmingRef.current = null;
          showNotice({
            cause: "sheet_not_finished",
            message: c.trial
              ? PACKAGE_PAYMENT_COPY.sheetNotFinishedTrial
              : PACKAGE_PAYMENT_COPY.sheetNotFinished,
            support: false,
            reference: null,
          });
          return;
        }
      }
      if (!mountedRef.current || confirmingRef.current !== c) return;
      showOutcomeUnknown(cause, c.ref, stripe);
    },
    [
      finishSuccess,
      planPollDelaysMs,
      pollPlan,
      recheckDelaysMs,
      retireAttempt,
      set,
      showNotice,
      showOutcomeUnknown,
      showSlow,
      successForPlan,
    ],
  );

  /**
   * B-334-3: a one-time card sheet ended without a clear answer. Read the
   * client's purchases (bounded): this attempt's own row, paid and entitled,
   * means it went through (LS-PAYFAIL B7: an older purchase of the package
   * never does); otherwise the outcome is unknown (Check again).
   */
  const settleOneTimeUnknown = useCallback(
    async (stripe: StripeSdkError | null, cause: string): Promise<void> => {
      const u = oneTimeUnknownRef.current;
      if (!u) return;
      set({ phase: "confirming", notice: null, checking: true });
      for (const delay of entitlementPollDelaysMs) {
        if (delay > 0) await wait(delay);
        if (!mountedRef.current || oneTimeUnknownRef.current !== u) return;
        try {
          const res = await clientPaymentsApi.getPurchases();
          if (!mountedRef.current || oneTimeUnknownRef.current !== u) return;
          const mine = res.ok ? attemptPurchase(res.data, u.pkg.id, u.purchaseId) : null;
          if (mine) u.purchaseId = mine.id;
          if (mine && ownRowInForce(mine)) {
            finishSuccess(
              {
                kind: "one_time",
                packageId: u.pkg.id,
                purchaseId: mine.id,
                title: PACKAGE_PAYMENT_COPY.successTitle,
                body: PACKAGE_PAYMENT_COPY.successBody(u.pkg.name, null),
              },
              u.pkg,
            );
            return;
          }
        } catch {
          // keep reading; the outcome stays unknown until proven
        }
      }
      if (!mountedRef.current || oneTimeUnknownRef.current !== u) return;
      showOutcomeUnknown(cause, u.ref, stripe);
    },
    [entitlementPollDelaysMs, finishSuccess, set, showOutcomeUnknown],
  );

  /**
   * LS-914R2 B3 / LO-914R2 B1: after a clear one-time sheet, only this
   * purchase's own row (this package, newest attempt, pinned once seen) says
   * it is in force; another plan's account-wide access never does. Returns
   * that row's id, or null when the bounded wait ends without it.
   */
  const waitForOwnRow = useCallback(
    async (packageId: string, live: () => boolean): Promise<string | null> => {
      let pinned: string | null = null;
      for (const delay of entitlementPollDelaysMs) {
        if (delay > 0) await wait(delay);
        if (!live()) return null;
        try {
          const res = await clientPaymentsApi.getPurchases();
          if (!live()) return null;
          const mine: ClientPurchase | null = res.ok
            ? attemptPurchase(res.data, packageId, pinned)
            : null;
          if (mine) pinned = mine.id;
          if (mine && ownRowInForce(mine)) return mine.id;
        } catch {
          // keep polling; the payment itself is already confirmed
        }
      }
      return null;
    },
    [entitlementPollDelaysMs],
  );

  // ── The three sale kinds ──────────────────────────────────────────────────
  const claimFree = useCallback(
    async (pkg: PurchasablePackage, live: () => boolean) => {
      // B-343-6 (Opus): a reroute from a paid kind is a free claim now; the
      // progress copy must never say "Payment received".
      set({ phase: "confirming", saleKind: "free" });
      let active: boolean;
      try {
        active = await claimFreePackage(pkg.id);
      } catch (err) {
        if (!live()) return;
        showNotice(
          describeBackendFailure(err, "claim_free", null, { surface, paymentFailed: optsRef.current.paymentFailed }),
          pkg,
        );
        return;
      }
      if (!live()) return;
      if (!active) {
        showNotice(
          infoNotice("free_pending", PACKAGE_PAYMENT_COPY.freePending),
        );
        return;
      }
      finishSuccess({
        kind: "free",
        packageId: pkg.id,
        purchaseId: null,
        title: PACKAGE_PAYMENT_COPY.successFreeTitle,
        body: PACKAGE_PAYMENT_COPY.successBody(pkg.name, null),
      });
    },
    [finishSuccess, set, showNotice, surface],
  );

  const buyOneTime = useCallback(
    async (pkg: PurchasablePackage, live: () => boolean) => {
      if (!loadPackageStripeSdk()) {
        showNotice(describeSdkMissing());
        return;
      }
      const key = attemptKeyFor(pkg);
      const ref = shortReference(key);
      let secrets: PaymentSheetSecrets;
      try {
        secrets = await createPackagePaymentIntent(pkg.id, key, optsRef.current.joinCode ?? null);
      } catch (err) {
        if (!live()) return;
        // The coach made the plan free since the list loaded.
        if (backendCodeOf(err) === "PACKAGE_IS_FREE") {
          await claimFree({ ...pkg, amountCents: 0 }, live);
          return;
        }
        showNotice(
          describeBackendFailure(err, "payment_intent", ref, { surface }),
          pkg,
        );
        return;
      }
      if (!live()) return;
      set({ phase: "paying" });
      const outcome = await runSheet(secrets, "payment", pkg, ref, live);
      if (outcome.kind === "stale" || !live()) return;
      if (outcome.kind === "canceled") {
        set({ phase: "idle" });
        return;
      }
      if (outcome.kind === "notice") {
        showNotice(outcome.notice);
        return;
      }
      if (outcome.kind === "uncertain") {
        // Keep the key: a retry gets the same PaymentIntent, never a second one.
        oneTimeUnknownRef.current = { pkg, ref, purchaseId: null };
        await settleOneTimeUnknown(outcome.stripe, outcome.cause);
        return;
      }
      retireAttempt(pkg);
      set({ phase: "confirming", checking: false });
      const ownId = await waitForOwnRow(pkg.id, live);
      if (!live()) return;
      if (ownId) {
        finishSuccess({
          kind: "one_time",
          packageId: pkg.id,
          purchaseId: ownId,
          title: PACKAGE_PAYMENT_COPY.successTitle,
          body: PACKAGE_PAYMENT_COPY.successBody(pkg.name, null),
        });
      } else {
        try {
          optsRef.current.onEntitled?.();
        } catch {
          // best effort
        }
        set({ phase: "confirmed_pending" });
      }
    },
    [
      attemptKeyFor,
      claimFree,
      finishSuccess,
      retireAttempt,
      runSheet,
      set,
      settleOneTimeUnknown,
      showNotice,
      surface,
      waitForOwnRow,
    ],
  );

  const resolvePriceChange = useCallback(
    async (
      pkg: PurchasablePackage,
      err: unknown,
    ): Promise<PriceChange | null> => {
      const fromBody = backendFieldOf(err, "amount_cents");
      if (
        typeof fromBody === "number" &&
        Number.isInteger(fromBody) &&
        fromBody > 0
      ) {
        // B-334-4: adopt every current term the backend sent, not only the
        // renewal price (one-time part, currency, cadence).
        const int = (field: string, min: number): number | null => {
          const v = backendFieldOf(err, field);
          return typeof v === "number" && Number.isInteger(v) && v >= min
            ? v
            : null;
        };
        const cur = backendFieldOf(err, "currency");
        const iv = backendFieldOf(err, "interval");
        const currency =
          typeof cur === "string" && /^[a-z]{3}$/i.test(cur)
            ? cur.toLowerCase()
            : pkg.currency;
        // BILLQUOTE-M: the body's today's charge is the no-trial one; the old
        // quote no longer holds, so a trial or an unknown amount shows none.
        const today = int("first_charge_cents", 0);
        const adopted: PurchasablePackage = {
          ...pkg,
          amountCents: fromBody,
          oneTimeCents: int("one_time_cents", 0) ?? pkg.oneTimeCents,
          currency,
          quote:
            today !== null && pkg.trialDays === 0
              ? {
                  dueTodayCents: today,
                  currency,
                  firstChargeAt: null,
                  trialEnd: null,
                }
              : null,
          interval:
            iv === "week" || iv === "month" || iv === "year"
              ? iv
              : pkg.interval,
          intervalCount: int("interval_count", 1) ?? pkg.intervalCount,
        };
        return priceChangeFor(pkg, adopted);
      }
      // The error envelope dropped the price: read the package again.
      try {
        const raw = await fetchClientPackage(pkg.id);
        const fresh = purchasableFromCoachPackage(raw);
        if (fresh && fresh.renewing && fresh.amountCents > 0) {
          // Zero trial days stay zero: a removed trial is never resurrected.
          return priceChangeFor(pkg, { ...pkg, ...fresh });
        }
      } catch {
        // fall through to the reload notice
      }
      return null;
    },
    [],
  );

  const resolveExistingPlan = useCallback(
    async (pkg: PurchasablePackage, err: unknown): Promise<string | null> => {
      const fromBody = backendFieldOf(err, "purchase_id");
      if (typeof fromBody === "string" && fromBody) return fromBody;
      try {
        const plans = await listClientPlans();
        const live = plans.find(
          (p) =>
            p.packageId === pkg.id &&
            (p.state === "active" ||
              p.state === "trialing" ||
              p.state === "past_due"),
        );
        return live?.purchaseId ?? null;
      } catch {
        return null;
      }
    },
    [],
  );

  const buySubscription = useCallback(
    async (pkg: PurchasablePackage, live: () => boolean) => {
      if (!loadPackageStripeSdk()) {
        showNotice(describeSdkMissing());
        return;
      }
      let key = attemptKeyFor(pkg);
      let ref = shortReference(key);
      const request = (k: string) =>
        createSubscriptionIntent(
          pkg.id,
          k,
          pkg.amountCents,
          optsRef.current.shareToken ?? null,
          pkg.oneTimeCents,
          optsRef.current.joinCode ?? null,
        );
      let intent;
      try {
        try {
          intent = await request(key);
        } catch (first) {
          // The attempt behind this key has ended on the server (expired or
          // retired): its key is dead. Start once more with a fresh key.
          if (
            backendCodeOf(first) !== "SUBSCRIPTION_ATTEMPT_EXPIRED" ||
            !live()
          )
            throw first;
          retireAttempt(pkg);
          key = attemptKeyFor(pkg);
          ref = shortReference(key);
          intent = await request(key);
        }
      } catch (err) {
        if (!live()) return;
        const code = backendCodeOf(err);
        // The coach made the plan free since the list loaded.
        if (code === "PACKAGE_IS_FREE") {
          retireAttempt(pkg);
          await claimFree({ ...pkg, amountCents: 0 }, live);
          return;
        }
        if (code === "PACKAGE_ALREADY_INCLUDED") {
          retireAttempt(pkg);
          set({
            phase: "idle",
            alreadyActive: { purchaseId: null },
            notice: describeBackendFailure(err, "subscription_intent", ref, {
              surface,
            }),
          });
          return;
        }
        if (code === "PACKAGE_PRICE_CHANGED") {
          const change = await resolvePriceChange(pkg, err);
          if (!live()) return;
          if (change) {
            set({ phase: "idle", priceChange: change, notice: null });
            return;
          }
        }
        if (code === "SUBSCRIPTION_ALREADY_ACTIVE") {
          const purchaseId = await resolveExistingPlan(pkg, err);
          if (!live()) return;
          set({
            phase: "idle",
            alreadyActive: { purchaseId },
            notice: describeBackendFailure(err, "subscription_intent", ref, {
              surface,
            }),
          });
          return;
        }
        // Never resend a dead key (SUBSCRIPTION_ATTEMPT_EXPIRED and other
        // retireKey answers): the next tap starts a new attempt.
        showNotice(
          describeBackendFailure(err, "subscription_intent", ref, { surface }),
          pkg,
        );
        return;
      }
      if (!live()) return;
      // B-334-4: the terms the backend is about to charge must be the terms
      // the client saw. Any difference (trial no longer offered, today's
      // charge, one-time part, currency, cadence) is reviewed first; the
      // confirm replays the SAME key, so it is the same attempt.
      const reconciled = reconcileIntentTerms(pkg, intent.plan, intent.mode);
      if (reconciled.inconsistent) {
        const n: PackagePaymentNotice = {
          cause: "intent_terms_inconsistent",
          message: PACKAGE_PAYMENT_COPY.unknown(ref),
          support: true,
          reference: ref,
        };
        reportPackagePaymentFailure("subscription_intent", n, { status: 200 });
        showNotice(n);
        return;
      }
      if (reconciled.changed) {
        set({
          phase: "idle",
          notice: null,
          priceChange: priceChangeFor(
            pkg,
            reconciled.adopted,
            reconciled.trialRemoved,
            reconciled.trialDateMoved,
          ),
        });
        return;
      }
      const confirming = {
        purchaseId: intent.purchaseId,
        pkg: reconciled.adopted,
        trial: intent.mode === "setup",
        uncertain: false,
        ref,
      };
      if (intent.mode === "none") {
        // B-654-6: Stripe needs nothing from the client; confirm the plan.
        retireAttempt(pkg);
        confirmingRef.current = { ...confirming, noSheet: true };
        set({ phase: "confirming" });
        if ((await pollPlan(planPollDelaysMs)) === "pending") showSlow();
        return;
      }
      set({ phase: "paying" });
      const outcome = await runSheet(intent, intent.mode, pkg, ref, live);
      if (outcome.kind === "stale" || !live()) return;
      if (outcome.kind === "canceled") {
        set({ phase: "idle" });
        return;
      }
      if (outcome.kind === "notice") {
        showNotice(outcome.notice);
        return;
      }
      if (outcome.kind === "uncertain") {
        // B-334-3: keep the purchase and the key; read before telling.
        confirmingRef.current = { ...confirming, uncertain: true };
        await settleUncertain(outcome.stripe, outcome.cause);
        return;
      }
      // The card step finished: this attempt's key is spent. A later tap on
      // the same plan gets SUBSCRIPTION_ALREADY_ACTIVE or the open attempt.
      retireAttempt(pkg);
      confirmingRef.current = confirming;
      set({ phase: "confirming" });
      if ((await pollPlan(planPollDelaysMs)) === "pending") showSlow();
    },
    [
      attemptKeyFor,
      claimFree,
      planPollDelaysMs,
      pollPlan,
      resolveExistingPlan,
      resolvePriceChange,
      retireAttempt,
      runSheet,
      set,
      settleUncertain,
      showNotice,
      showSlow,
      surface,
    ],
  );

  // ── Public API ────────────────────────────────────────────────────────────
  const start = useCallback(
    async (pkg: PurchasablePackage): Promise<void> => {
      if (inFlightRef.current) return; // double tap: one attempt only
      inFlightRef.current = true;
      const epoch = epochRef.current;
      const live = () => mountedRef.current && epochRef.current === epoch;
      // A new tap supersedes an earlier unknown outcome; its key (kept per
      // package) still makes the backend replay that same attempt.
      confirmingRef.current = null;
      oneTimeUnknownRef.current = null;
      setState({
        ...IDLE,
        phase: "starting",
        packageId: pkg.id,
        saleKind: saleKindOf(pkg),
      });
      try {
        const kind = saleKindOf(pkg);
        if (kind === "free") await claimFree(pkg, live);
        else if (kind === "one_time") await buyOneTime(pkg, live);
        else await buySubscription(pkg, live);
      } catch {
        if (!live()) return;
        // Anything not mapped above (e.g. no secure random source for the key).
        const key = attemptsRef.current.get(attemptId(pkg));
        const ref = key ? shortReference(key) : null;
        const n: PackagePaymentNotice = {
          cause: "unexpected",
          message: PACKAGE_PAYMENT_COPY.unknown(ref),
          support: true,
          reference: ref,
        };
        reportPackagePaymentFailure("config", n);
        showNotice(n);
      } finally {
        inFlightRef.current = false;
      }
    },
    [buyOneTime, buySubscription, claimFree, showNotice],
  );

  /** PLANS-REREAD-3-M: the terms moved while a tap waited for the page's read: ask first, as the checkout does. */
  const askNewTerms = useCallback(
    (was: PurchasablePackage, now: PurchasablePackage) => {
      setState({
        ...IDLE,
        packageId: now.id,
        saleKind: saleKindOf(now),
        priceChange: { ...priceChangeFor(was, now), atPage: true },
      });
    },
    [],
  );

  /** Continue at the new price after PACKAGE_PRICE_CHANGED (same attempt key). */
  const confirmNewPrice = useCallback(async () => {
    const change = state.priceChange;
    if (!change) return;
    await start(change.pkg);
  }, [start, state.priceChange]);

  /**
   * From the calm slow state, or an unknown card-step outcome (B-334-3):
   * read the plan (or the one-time purchase) again, bounded.
   */
  const checkAgain = useCallback(async () => {
    if (inFlightRef.current) return;
    const c = confirmingRef.current;
    const oneTime = oneTimeUnknownRef.current;
    if (!c && !oneTime) return;
    inFlightRef.current = true;
    try {
      if (c?.uncertain) {
        await settleUncertain(null, "outcome_unknown_recheck");
      } else if (c) {
        set({ phase: "confirming", notice: null });
        if ((await pollPlan(recheckDelaysMs)) === "pending") showSlow();
      } else {
        await settleOneTimeUnknown(null, "outcome_unknown_recheck");
      }
    } finally {
      inFlightRef.current = false;
    }
  }, [
    pollPlan,
    recheckDelaysMs,
    set,
    settleOneTimeUnknown,
    settleUncertain,
    showSlow,
  ]);

  const reset = useCallback(() => {
    if (inFlightRef.current) return;
    setState(IDLE);
  }, []);

  /** Clear a notice when the client picks another plan. */
  const clearNotice = useCallback(() => {
    if (inFlightRef.current) return;
    setState((s) => (s.phase === "idle" ? { ...IDLE } : s));
  }, []);

  const busy =
    state.phase === "starting" ||
    state.phase === "paying" ||
    state.phase === "confirming";
  return {
    state,
    busy,
    start,
    askNewTerms,
    confirmNewPrice,
    checkAgain,
    reset,
    clearNotice,
  };
}

export type PackagePurchase = ReturnType<typeof usePackagePurchase>;
