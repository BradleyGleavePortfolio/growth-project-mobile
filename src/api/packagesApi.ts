// Coach packages — coach-authored offerings clients can purchase.
//
// Contract alignment (audit PR149 R2):
//   • Backend list returns `{ packages: rows }`; we unwrap to a flat array.
//   • Backend archive is `DELETE /v1/coach/packages/:id`; we use that verb.
//   • Backend payload is snake_case; we map mobile camelCase ↔ backend
//     snake_case so screens keep the typed CoachPackage shape.
//   • Backend `CreatePackageDto` accepts: name, description, amount_cents,
//     currency, billing_type ('one_time'|'recurring'), billing_interval
//     ('week'|'month'|'year'), billing_interval_count, is_active. We map
//     mobile UI values ('monthly','quarterly','yearly') to backend enums.
//   • Backend `UpdatePackageDto` accepts name, description, amount_cents,
//     currency, billing_type, billing_interval, billing_interval_count (null
//     clears the cadence) and is_active. features are TODO.
//   • B-TRIALS-2: both DTOs accept `trial_days` (backend #656): 0 = no trial,
//     1..30 on a paid plan that renews. Refusals are coded 400s
//     (PACKAGE_TRIAL_DAYS_OUT_OF_RANGE / _REQUIRES_RECURRING / _NOT_ON_FREE);
//     see src/utils/packageTrial.ts.
//   • Backend checkout is `POST /v1/checkout/sessions` with `{ package_id,
//     success_url, cancel_url }`. URLs must use growthproject://,
//     com.growthproject.app://, or https:// prefixes.
//
// Every mutation sends a client-generated UUID `Idempotency-Key` header so
// retries/double-taps don't create duplicate rows or duplicate Checkout
// sessions (R19). The key is generated via the canonical generateIdempotencyKey()
// helper (src/utils/idempotency.ts) which uses crypto.getRandomValues backed
// by the react-native-get-random-values polyfill — cryptographically secure
// on a payments surface, with no Math.random fallback.

import api from '../services/api';
import { isValidPackageShareToken } from '../utils/packageShare';
import { generateIdempotencyKey } from '../utils/idempotency';

// 'weekly' is read-only in the app (C-321-5): a package created weekly on the
// web keeps its weekly billing; the editor does not offer it as a new choice.
export type PackageBillingInterval = 'one_time' | 'weekly' | 'monthly' | 'quarterly' | 'yearly';

export type PackageStatus = 'draft' | 'active' | 'archived';

// Backend deep-link prefixes allowed for checkout redirects: the backend
// allow-list (growth-project-backend checkout.controller.ts:30-38) accepts
// only `growthproject://`, `com.growthproject.app://`, and `https://` — it
// REJECTS `tgp://`. The redirect PATH must also match the in-app return
// handler: BrandedCheckoutWebViewScreen.parseReturnDeepLink() and the
// RootNavigator deep-link config both intercept `<scheme>://checkout/success`
// (with the `session_id` query param) and `<scheme>://checkout/cancel`.
//
// The previous value used the `/return` path, which NEVER matched the
// `/success` path the webview/deep-link parser expects, so a completed
// Stripe payment was never routed to CheckoutReturn (P0). We now mint the
// backend-accepted `com.growthproject.app://checkout/success` (with Stripe's
// `{CHECKOUT_SESSION_ID}` placeholder so the confirm step can re-verify the
// session) and `.../checkout/cancel`. Callers MUST pass the matching
// `returnScheme` ('com.growthproject.app') to BrandedCheckoutWebView.
export const PACKAGE_CHECKOUT_RETURN_SCHEME = 'com.growthproject.app';
export const PACKAGE_CHECKOUT_SUCCESS_URL =
  'com.growthproject.app://checkout/success?session_id={CHECKOUT_SESSION_ID}';
export const PACKAGE_CHECKOUT_CANCEL_URL = 'com.growthproject.app://checkout/cancel';

export interface CoachPackage {
  id: string;
  coachUserId: string;
  title: string;
  description: string | null;
  priceCents: number;
  currency: string; // ISO-4217 lower-case e.g. 'usd'
  billingInterval: PackageBillingInterval;
  intervalCount: number;
  trialDays: number | null;
  features: string[];
  status: PackageStatus;
  shareToken: string | null;
  subscriberCount: number;
  monthlyRevenueCents: number;
  /** False when the server did not report client count/MRR. Never display fabricated zeros. */
  statsAvailable?: boolean;
  pricingLocked?: boolean;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
  /**
   * When the package went live (backend PR-6 draft/publish lifecycle).
   * null = draft; undefined = the payload did not carry the field.
   */
  publishedAt?: string | null;
  /** START-SELF: given to everyone who joins without paying. undefined = the server does not know the choice yet. */
  welcome?: boolean;
  /** THIRTY-DAYS: clients on it see their first 30 days counted, and type in two scans. undefined = the server has no such page. */
  firstDays?: boolean;
  firstDaysScan?: boolean;
}

export interface PackageCreateInput {
  title: string;
  description?: string | null;
  priceCents: number;
  currency?: string;
  billingInterval: PackageBillingInterval;
  intervalCount?: number;
  trialDays?: number | null;
  features?: string[];
}

export type PackageUpdateInput = Partial<PackageCreateInput> & {
  status?: PackageStatus;
  firstDays?: boolean;
  firstDaysScan?: boolean;
};

export interface PackageSubscriber {
  id: string;
  userId: string;
  name: string;
  email: string;
  startedAt: string;
  status: 'active' | 'past_due' | 'canceled' | 'trialing' | 'paid' | 'pending' |
    'payment_failed' | 'expired' | 'granted' | 'revoked' | 'refunded' | 'unknown';
  rawStatus: string;
  nextRenewalAt: string | null;
  /** The agreed package price snapshot, not a lifetime total or proof of payment. */
  amountCents: number;
  currency: string;
  entitlementActive: boolean;
  /** Access is or was given, by what the server sends (false: it was not, or nothing says so). */
  hadAccess: boolean;
  cancelAtPeriodEnd: boolean;
  /** START-SELF: what the client was given of the package. undefined = the server does not say. */
  pieces?: PackagePieces;
}

/** Each piece by its name; left out = the client had one running already. */
export interface PackagePieces { given: string[]; coming: string[]; failed: string[]; left_out: string[] }

export interface PackageSubscribersResponse {
  packageId: string;
  subscribers: PackageSubscriber[];
  totalActive: number | null;
  monthlyRecurringRevenueCents: number | null;
  currency: string | null;
  nextOffset: number | null;
}

export interface PublicPackageView {
  id: string;
  title: string;
  description: string | null;
  priceCents: number;
  currency: string;
  billingInterval: PackageBillingInterval;
  intervalCount: number;
  trialDays: number | null;
  features: string[];
  coach: {
    // Backend public payload (storefront.types.ts PublicPackageData) does NOT
    // expose the coach user id — the storefront is anonymous and checkout is
    // keyed off the resolved package id + share token. Mobile must NOT invent
    // an id (IDOR is backend-owned), so this is null when absent.
    id: string | null;
    displayName: string;
    avatarUrl: string | null;
    bio: string | null;
    /** Coach is fully Stripe-Connect onboarded (KYC + payouts proven). */
    verified: boolean;
  };
  /** Stripe publishable key for the coach's connected account (web checkout). */
  stripePublishableKey: string | null;
}

// Backend `GET /v1/packages/public/join/:token` payload
// (growth-project-backend storefront.types.ts `PublicPackageData`). snake_case;
// `billing_cycle` uses 'annual' (not 'yearly') and there is NO interval_count
// or coach.id field. We adapt this to the camelCase `PublicPackageView` model
// here so screens never see the raw backend shape.
interface BackendPublicPackage {
  package_id?: string;
  package_name?: string;
  description?: string | null;
  price_cents?: number;
  currency?: string;
  billing_cycle?: 'monthly' | 'quarterly' | 'annual' | 'one_time';
  trial_days?: number | null;
  features?: string[];
  coach?: {
    display_name?: string;
    bio?: string | null;
    avatar_url?: string | null;
    verified?: boolean;
  };
  stripe_publishable_key?: string | null;
  share_link_enabled?: boolean;
}

function billingCycleToInterval(
  cycle: BackendPublicPackage['billing_cycle'],
): PackageBillingInterval {
  // Backend BillingCycle ('annual') → mobile PackageBillingInterval ('yearly').
  if (cycle === 'one_time') return 'one_time';
  if (cycle === 'quarterly') return 'quarterly';
  if (cycle === 'annual') return 'yearly';
  return 'monthly';
}

/**
 * Adapt the backend public-storefront payload (snake_case `PublicPackageData`)
 * into the camelCase `PublicPackageView` the client screens consume.
 *
 * Every UI interval counts its own unit: quarterly is one quarter, not
 * three quarters. The write adapter turns quarters back into months.
 */
export function adaptPublicPackage(raw: BackendPublicPackage): PublicPackageView {
  const interval = billingCycleToInterval(raw.billing_cycle);
  return {
    id: raw.package_id ?? '',
    title: raw.package_name ?? '',
    description: raw.description ?? null,
    priceCents: raw.price_cents ?? 0,
    currency: (raw.currency ?? 'usd').toLowerCase(),
    billingInterval: interval,
    intervalCount: 1,
    trialDays: raw.trial_days ?? null,
    features: Array.isArray(raw.features) ? raw.features : [],
    coach: {
      id: null,
      displayName: raw.coach?.display_name?.trim() || 'Your Coach',
      avatarUrl: raw.coach?.avatar_url ?? null,
      bio: raw.coach?.bio ?? null,
      verified: raw.coach?.verified === true,
    },
    stripePublishableKey: raw.stripe_publishable_key ?? null,
  };
}

export interface CheckoutSessionResponse {
  url?: string;
  sessionId?: string;
  paymentIntentClientSecret?: string;
  setupIntentClientSecret?: string;
  ephemeralKey?: string;
  customerId?: string;
  publishableKey?: string;
}

// ─── helpers ────────────────────────────────────────────────────────────────

export function idemHeaders(key?: string): { headers: { 'Idempotency-Key': string } } {
  return { headers: { 'Idempotency-Key': key ?? generateIdempotencyKey() } };
}

const BILLING_TYPE_FOR_INTERVAL: Record<PackageBillingInterval, 'one_time' | 'recurring'> = {
  one_time: 'one_time',
  weekly: 'recurring',
  monthly: 'recurring',
  quarterly: 'recurring',
  yearly: 'recurring',
};

// Mobile UI billing interval → backend enum ('week' | 'month' | 'year').
// Backend rejects 'monthly' / 'quarterly' / 'yearly' (whitelist validator).
function toBackendIntervalFields(
  interval: PackageBillingInterval,
  intervalCountInput?: number,
): { billing_interval?: 'week' | 'month' | 'year'; billing_interval_count?: number } {
  if (interval === 'one_time') {
    return {};
  }
  if (interval === 'weekly') {
    return { billing_interval: 'week', billing_interval_count: intervalCountInput ?? 1 };
  }
  if (interval === 'monthly') {
    return { billing_interval: 'month', billing_interval_count: intervalCountInput ?? 1 };
  }
  if (interval === 'quarterly') {
    return { billing_interval: 'month', billing_interval_count: (intervalCountInput ?? 1) * 3 };
  }
  if (interval === 'yearly') {
    return { billing_interval: 'year', billing_interval_count: intervalCountInput ?? 1 };
  }
  return {};
}

interface BackendPackageRow {
  id?: string;
  coach_user_id?: string;
  // The backend CoachPackage row names these coach_id / interval /
  // interval_count; published_at null = a draft clients cannot buy.
  coach_id?: string;
  interval?: 'week' | 'month' | 'year' | null;
  published_at?: string | null;
  name?: string;
  title?: string;
  description?: string | null;
  amount_cents?: number;
  price_cents?: number;
  currency?: string;
  billing_type?: 'one_time' | 'recurring';
  billing_interval?: 'week' | 'month' | 'year' | PackageBillingInterval | 'quarter';
  billing_interval_count?: number;
  interval_count?: number;
  trial_days?: number | null;
  features?: string[];
  status?: PackageStatus;
  is_active?: boolean;
  share_token?: string | null;
  subscriber_count?: number;
  monthly_revenue_cents?: number;
  pricing_locked?: boolean;
  created_at?: string;
  updated_at?: string;
  archived_at?: string | null;
  welcome?: boolean;
  first_days?: boolean;
  first_days_scan?: boolean;
}

function fromBackendInterval(
  raw: BackendPackageRow['billing_interval'],
  count: number,
  billingType: BackendPackageRow['billing_type'],
): PackageBillingInterval {
  if (billingType === 'one_time') return 'one_time';
  if (raw === 'week') return 'weekly';
  if (raw === 'month') {
    if (count >= 3 && count < 12 && count % 3 === 0) return 'quarterly';
    return 'monthly';
  }
  if (raw === 'year') return 'yearly';
  if (raw === 'monthly' || raw === 'quarterly' || raw === 'yearly' || raw === 'one_time') {
    return raw;
  }
  return 'monthly';
}

// S-FEE round 4: a row the backend never published is a draft. Rows without
// published_at (older payloads) keep the previous active default.
function statusOf(row: BackendPackageRow): PackageStatus {
  if (row.status) return row.status;
  if (row.archived_at || row.is_active === false) return 'archived';
  if (row.published_at === null) return 'draft';
  return 'active';
}

/** Exported for tests (C-321-5 weekly mapping). */
export function fromBackend(row: BackendPackageRow): CoachPackage {
  const count = row.billing_interval_count ?? row.interval_count ?? 1;
  // S-FEE round 4: the backend row carries `interval`; reading only
  // `billing_interval` showed every yearly package as monthly.
  const interval = fromBackendInterval(
    row.billing_interval ?? row.interval ?? undefined,
    count,
    row.billing_type,
  );
  const status = statusOf(row);
  return {
    id: row.id ?? '',
    coachUserId: row.coach_user_id ?? row.coach_id ?? '',
    title: row.name ?? row.title ?? '',
    description: row.description ?? null,
    priceCents: row.amount_cents ?? row.price_cents ?? 0,
    currency: row.currency ?? 'usd',
    billingInterval: interval,
    // A quarterly UI interval counts quarters, not months: 3 months = 1
    // quarter. Keep other month counts as monthly so no cadence is relabelled.
    intervalCount: interval === 'quarterly' &&
      (row.billing_interval ?? row.interval) === 'month' ? count / 3 : count,
    trialDays: row.trial_days ?? null,
    features: Array.isArray(row.features) ? row.features : [],
    status,
    shareToken: row.share_token ?? null,
    subscriberCount: row.subscriber_count ?? 0,
    monthlyRevenueCents: row.monthly_revenue_cents ?? 0,
    statsAvailable: typeof row.subscriber_count === 'number' &&
      typeof row.monthly_revenue_cents === 'number',
    pricingLocked: row.pricing_locked,
    createdAt: row.created_at ?? '',
    updatedAt: row.updated_at ?? '',
    archivedAt: row.archived_at ?? null,
    ...(row.published_at !== undefined ? { publishedAt: row.published_at } : {}),
    ...(typeof row.welcome === 'boolean' ? { welcome: row.welcome } : {}),
    ...(typeof row.first_days === 'boolean' ? { firstDays: row.first_days, firstDaysScan: row.first_days_scan === true } : {}),
  };
}

interface BackendCreateBody {
  name: string;
  description?: string | null;
  amount_cents: number;
  currency?: string;
  billing_type: 'one_time' | 'recurring';
  billing_interval?: 'week' | 'month' | 'year';
  billing_interval_count?: number;
  is_active?: boolean;
  // B-TRIALS-2 — free trial days (0 = none). features are not yet on the
  // backend CreatePackageDto; mobile keeps them in `PackageCreateInput`.
  trial_days?: number;
}

/** Trial days for the wire: a one-time package never carries a trial. */
function trialDaysForBackend(
  interval: PackageBillingInterval | undefined,
  days: number | null | undefined,
): number {
  if (interval === 'one_time') return 0;
  return typeof days === 'number' && Number.isInteger(days) && days > 0 ? days : 0;
}

export function toBackendCreate(input: PackageCreateInput): BackendCreateBody {
  const intervalFields = toBackendIntervalFields(input.billingInterval, input.intervalCount);
  // #321 (B-321-2): currency is always sent (lower-case ISO code). The
  // backend whitelist DTO required it, so a create without it was a 400.
  const body: BackendCreateBody = {
    name: input.title,
    description: input.description ?? null,
    amount_cents: input.priceCents,
    currency: (input.currency ?? 'usd').toLowerCase(),
    billing_type: BILLING_TYPE_FOR_INTERVAL[input.billingInterval],
  };
  if (intervalFields.billing_interval) body.billing_interval = intervalFields.billing_interval;
  if (intervalFields.billing_interval_count != null) {
    body.billing_interval_count = intervalFields.billing_interval_count;
  }
  // features are still rejected by the whitelist DTO; omitted until added.
  // B-TRIALS-3 (C-338-3) — no trial = field omitted (the backend default is
  // no trial), so creating a package never depends on a backend that knows
  // trial_days unless the coach actually chose a trial.
  const trialDays = trialDaysForBackend(input.billingInterval, input.trialDays);
  if (trialDays > 0) body.trial_days = trialDays;
  return body;
}

interface BackendUpdateBody {
  name?: string;
  description?: string | null;
  amount_cents?: number;
  currency?: string;
  billing_type?: 'one_time' | 'recurring';
  /** null clears the cadence (a one-time package has none). */
  billing_interval?: 'week' | 'month' | 'year' | null;
  /** null resets the count to 1. */
  billing_interval_count?: number | null;
  is_active?: boolean;
  // B-TRIALS-2 — free trial days (0 clears the trial).
  trial_days?: number;
  first_days?: boolean;
  first_days_scan?: boolean;
  // TODO(backend): UpdatePackageDto does not accept features.
}

/**
 * B-345-1 / B-345-2 (agent 118): a cadence picked after the package was made
 * reaches the server. The PATCH carries the same billing fields the create
 * body does, and a one-time price sends explicit nulls so the stored cadence
 * is cleared (backend B-629-4), which also lets a recurring package become
 * free in one PATCH.
 */
export function toBackendUpdate(input: PackageUpdateInput): BackendUpdateBody {
  const out: BackendUpdateBody = {};
  if (input.title !== undefined) out.name = input.title;
  if (input.description !== undefined) out.description = input.description;
  if (input.priceCents !== undefined) out.amount_cents = input.priceCents;
  // #321 (B-321-2): the currency is sent lower-case, like the create body.
  if (input.currency !== undefined) out.currency = input.currency.toLowerCase();
  // #321 (B-321-3): a billing change reaches the backend. The edit screen
  // passes billingInterval only when the coach changed it; the setup wizard
  // always passes the billing the coach picked.
  if (input.billingInterval !== undefined) {
    out.billing_type = BILLING_TYPE_FOR_INTERVAL[input.billingInterval];
    if (input.billingInterval === 'one_time') {
      out.billing_interval = null;
      out.billing_interval_count = null;
    } else {
      const f = toBackendIntervalFields(input.billingInterval, input.intervalCount);
      out.billing_interval = f.billing_interval ?? null;
      out.billing_interval_count = f.billing_interval_count ?? null;
    }
  }
  if (input.status !== undefined) out.is_active = input.status === 'active';
  if (input.trialDays !== undefined) {
    out.trial_days = trialDaysForBackend(input.billingInterval, input.trialDays);
  }
  if (input.firstDays !== undefined) out.first_days = input.firstDays;
  if (input.firstDaysScan !== undefined) out.first_days_scan = input.firstDaysScan;
  return out;
}

/**
 * B-TRIALS-3 (C-338-3) — the edit screen sends trial_days only when the trial
 * changed, so an edit that leaves the trial alone never depends on it.
 */
export function trialDaysChange(
  original: { billingInterval: PackageBillingInterval; trialDays: number | null },
  next: { billingInterval: PackageBillingInterval; trialDays?: number | null },
): number | undefined {
  const before = trialDaysForBackend(original.billingInterval, original.trialDays);
  const after = trialDaysForBackend(next.billingInterval, next.trialDays);
  return before === after ? undefined : after;
}

/** The server row did not take the price or billing the app sent. */
export const PACKAGE_UPDATE_NOT_APPLIED = 'PACKAGE_UPDATE_NOT_APPLIED';

/**
 * B-345-2: the PATCH answer is the package as the server now stores it. When
 * the app sent a billing choice, the row must carry exactly that price and
 * billing type (and, for a recurring price, that cadence) before anything
 * reports it as saved. A row that disagrees,
 * or that does not say, fails closed with PACKAGE_UPDATE_NOT_APPLIED (an older
 * server that ignores a field must never look like a saved change).
 */
export function pricingAppliedMismatch(
  sent: BackendUpdateBody,
  row: BackendPackageRow | null | undefined,
): string | null {
  if (sent.billing_type === undefined) return null;
  if (!row || typeof row !== 'object') return 'row';
  if (sent.amount_cents !== undefined && row.amount_cents !== sent.amount_cents) {
    return 'amount_cents';
  }
  if (row.billing_type !== sent.billing_type) return 'billing_type';
  // One-time: billing_type alone decides how a client pays; a leftover cadence
  // on the row is never charged (the server also clears it, B-629-4).
  if (sent.billing_type === 'one_time') return null;
  if ((row.billing_interval ?? row.interval) !== sent.billing_interval) {
    return 'billing_interval';
  }
  const count = row.billing_interval_count ?? row.interval_count;
  return count === sent.billing_interval_count ? null : 'billing_interval_count';
}

function notAppliedError(field: string): Error {
  return Object.assign(new Error('package update not applied'), {
    response: {
      status: 409,
      data: { code: PACKAGE_UPDATE_NOT_APPLIED, field },
    },
  });
}

/**
 * True only for a package a client can actually buy or join: active, not
 * archived and published. A draft (published_at null) or archived package is
 * not live. Rows from a payload without `published_at` fall back to status.
 */
export function isLivePackage(p: CoachPackage): boolean {
  if (p.status !== 'active' || p.archivedAt) return false;
  if (p.publishedAt === undefined) return true;
  return typeof p.publishedAt === 'string' && p.publishedAt.length > 0;
}

/** START-SELF: the one package this coach gives to everyone who joins without paying, as the server gives it: live and free. */
export function isWelcomePackage(p: CoachPackage): boolean {
  return p.welcome === true && p.priceCents === 0 && isLivePackage(p);
}

/** Raw mutation replies have no statistics; keep the last measured values. */
export function preservePackageStats(next: CoachPackage, saved: CoachPackage): CoachPackage {
  if (next.statsAvailable !== false) return next;
  return {
    ...next, subscriberCount: saved.subscriberCount,
    monthlyRevenueCents: saved.monthlyRevenueCents, statsAvailable: saved.statsAvailable,
    pricingLocked: saved.pricingLocked,
  };
}

interface BackendSubscriber {
  id: string;
  client_user_id: string;
  client?: { name?: string | null; email?: string | null };
  status: string;
  billing_type: string;
  amount_cents: number;
  currency: string;
  entitlement_active: boolean;
  cancel_at_period_end: boolean;
  current_period_end?: string | null;
  access_expires_at?: string | null;
  created_at: string;
  pieces?: PackagePieces;
}
interface BackendSubscribersPage {
  package_id?: string;
  currency?: string;
  subscriber_count?: number;
  monthly_revenue_cents?: number;
  next_offset?: number | null;
  subscribers: BackendSubscriber[];
}
const SUBSCRIBER_STATUSES: readonly PackageSubscriber['status'][] = [
  'active', 'past_due', 'canceled', 'trialing', 'paid', 'pending',
  'payment_failed', 'expired', 'granted', 'revoked', 'refunded',
];
/** COACH-NET-M: a plan's first payment still open, or never made in time. */
const FIRST_PAYMENT_STATUSES: ReadonlyMap<string, PackageSubscriber['status']> = new Map([
  ['incomplete', 'pending'],
  ['incomplete_expired', 'expired'],
]);
function subscriberStatus(sent: string, access: boolean): PackageSubscriber['status'] {
  // PLANS-REREAD-M: 'trialing' with no access is a trial whose card was never saved (backend
  // isNeverEntitledAttempt), so it has not started and nothing is paid.
  if (sent === 'trialing' && !access) return 'pending';
  const known = SUBSCRIBER_STATUSES.find((s) => s === sent);
  return known ?? FIRST_PAYMENT_STATUSES.get(sent) ?? 'unknown';
}

function adaptSubscribers(id: string, raw: BackendSubscribersPage): PackageSubscribersResponse {
  return {
    packageId: raw.package_id ?? id,
    totalActive: typeof raw.subscriber_count === 'number' ? raw.subscriber_count : null,
    monthlyRecurringRevenueCents: typeof raw.monthly_revenue_cents === 'number'
      ? raw.monthly_revenue_cents : null,
    currency: raw.currency ?? null,
    nextOffset: raw.next_offset ?? null,
    subscribers: raw.subscribers.map((p) => ({
      id: p.id, userId: p.client_user_id, name: p.client?.name ?? '',
      email: p.client?.email ?? '', startedAt: p.created_at,
      status: subscriberStatus(p.status, p.entitlement_active),
      rawStatus: p.status, amountCents: p.amount_cents, currency: p.currency,
      entitlementActive: p.entitlement_active, cancelAtPeriodEnd: p.cancel_at_period_end,
      // On a one-time purchase the server writes this date only when it gives access; a renewing plan
      // carries Stripe's date either way, so there it proves nothing.
      hadAccess: p.entitlement_active || (p.billing_type === 'one_time' && !!p.access_expires_at),
      nextRenewalAt: p.billing_type === 'recurring' && !p.cancel_at_period_end &&
        (['active', 'past_due'].includes(p.status) || (p.status === 'trialing' && p.entitlement_active))
        ? p.current_period_end ?? null : null,
      pieces: p.pieces,
    })),
  };
}

// ─── coach API ──────────────────────────────────────────────────────────────

export const coachPackagesApi = {
  list: async () => {
    const res = await api.get<{ packages?: BackendPackageRow[] } | BackendPackageRow[]>(
      '/v1/coach/packages',
      { params: { include_archived: true } },
    );
    const rows = Array.isArray(res.data)
      ? res.data
      : Array.isArray(res.data?.packages)
      ? (res.data!.packages as BackendPackageRow[])
      : [];
    return { ...res, data: rows.map(fromBackend) };
  },

  // TODO(backend): `GET /v1/coach/packages/:id` not yet deployed.
  // CoachPackageEditScreen passes the list row through nav params instead.
  get: async (id: string) => {
    const res = await api.get<BackendPackageRow>(
      `/v1/coach/packages/${encodeURIComponent(id)}`,
    );
    return { ...res, data: fromBackend(res.data) };
  },

  create: async (input: PackageCreateInput, idempotencyKey?: string) => {
    const res = await api.post<BackendPackageRow>(
      '/v1/coach/packages',
      toBackendCreate(input),
      idemHeaders(idempotencyKey),
    );
    return { ...res, data: fromBackend(res.data) };
  },

  update: async (
    id: string,
    input: PackageUpdateInput,
    idempotencyKey?: string,
  ) => {
    const body = toBackendUpdate(input);
    const res = await api.patch<BackendPackageRow>(
      `/v1/coach/packages/${encodeURIComponent(id)}`,
      body,
      idemHeaders(idempotencyKey),
    );
    const mismatch = pricingAppliedMismatch(body, res?.data);
    if (mismatch) throw notAppliedError(mismatch);
    return { ...res, data: fromBackend(res.data) };
  },

  // Put a draft on sale (`POST /v1/coach/packages/:id/publish`), the same
  // route the setup wizard calls (coachSetupApi.publishPackage; B-347-3 "Make
  // <name> live" in the editor). The backend applies the $19.99 floor to a
  // package that was never on sale and answers PACKAGE_PRICE_BELOW_MINIMUM /
  // PACKAGE_ARCHIVED with a code. Idempotent.
  publish: async (id: string, idempotencyKey?: string) => {
    const res = await api.post<BackendPackageRow>(
      `/v1/coach/packages/${encodeURIComponent(id)}/publish`,
      {},
      idemHeaders(idempotencyKey),
    );
    return { ...res, data: fromBackend(res.data) };
  },

  // START-SELF: give this free package to everyone who joins without paying, in the place of an earlier choice, or stop.
  setWelcome: async (id: string, on: boolean) => {
    const res = await api.put<BackendPackageRow>(`/v1/coach/packages/${encodeURIComponent(id)}/welcome`, { on });
    return { ...res, data: fromBackend(res.data) };
  },

  // Mint or read the package's share token (`POST /v1/coach/packages/:id/share-link`,
  // share-link.controller.ts: naturally idempotent, the same token on every call). Only
  // `share_token` is passed on: the reply's `share_url` is never used (OR-DYN-16 O4), the
  // phone builds the link with buildPackageShareUrl after isValidPackageShareToken.
  mintShareLink: async (id: string) => {
    const res = await api.post<{ share_token?: unknown; share_url?: unknown }>(
      `/v1/coach/packages/${encodeURIComponent(id)}/share-link`,
      {},
    );
    return { ...res, data: { shareToken: res.data?.share_token } };
  },

  // Take a package off sale (`POST /v1/coach/packages/:id/unpublish`).
  // Existing buyers keep access; the package can be republished later.
  unpublish: async (id: string, idempotencyKey?: string) => {
    const res = await api.post<BackendPackageRow>(
      `/v1/coach/packages/${encodeURIComponent(id)}/unpublish`,
      {},
      idemHeaders(idempotencyKey),
    );
    return { ...res, data: fromBackend(res.data) };
  },

  archive: async (id: string, idempotencyKey?: string) => {
    const res = await api.delete<BackendPackageRow | { ok?: true }>(
      `/v1/coach/packages/${encodeURIComponent(id)}`,
      idemHeaders(idempotencyKey),
    );
    const body = res.data as BackendPackageRow | { ok?: true } | undefined;
    const row: BackendPackageRow =
      body && typeof body === 'object' && 'id' in (body as BackendPackageRow)
        ? (body as BackendPackageRow)
        : { id, is_active: false, status: 'archived' };
    return { ...res, data: fromBackend(row) };
  },

  // The live route returns allow-listed snake_case purchase rows, not
  // PackageSubscriber. A package price is never labelled as total paid.
  subscribers: async (id: string, offset = 0) => {
    const res = await api.get<BackendSubscribersPage>(
      `/v1/coach/packages/${encodeURIComponent(id)}/subscribers`,
      { params: { offset } },
    );
    return { ...res, data: adaptSubscribers(id, res.data) };
  },

  // C-332-2: the old split-ledger earnings client is gone; every coach
  // money figure comes from TGP Money (src/api/coachMoneyApi.ts).
};

// ─── public / client-facing API ─────────────────────────────────────────────

export const publicPackagesApi = {
  // Backend route is `GET /v1/packages/public/join/:token`
  // (storefront-public.controller.ts: @Controller('v1/packages/public')
  // + @Get('join/:token')). It returns the snake_case `PublicPackageData`
  // payload, which we adapt into the camelCase `PublicPackageView` before any
  // consumer sees it. The earlier `/v1/packages/:shareToken` route was a TODO
  // that was never deployed.
  getByShareToken: async (shareToken: string) => {
    if (!isValidPackageShareToken(shareToken)) {
      return Promise.reject(new Error('INVALID_SHARE_TOKEN'));
    }
    const res = await api.get<BackendPublicPackage>(
      `/v1/packages/public/join/${encodeURIComponent(shareToken)}`,
    );
    return { ...res, data: adaptPublicPackage(res.data) };
  },

  // Backend `POST /v1/checkout/sessions` requires:
  //   { package_id: <uuid>, success_url, cancel_url }
  // URLs must start with growthproject:// | com.growthproject.app:// | https://
  createCheckoutSession: (
    packageId: string,
    body: { successUrl?: string; cancelUrl?: string } = {},
    idempotencyKey?: string,
  ) => {
    if (typeof packageId !== 'string' || packageId.length === 0) {
      return Promise.reject(new Error('INVALID_PACKAGE_ID'));
    }
    const successUrl = body.successUrl ?? PACKAGE_CHECKOUT_SUCCESS_URL;
    const cancelUrl = body.cancelUrl ?? PACKAGE_CHECKOUT_CANCEL_URL;
    return api.post<CheckoutSessionResponse>(
      '/v1/checkout/sessions',
      {
        package_id: packageId,
        success_url: successUrl,
        cancel_url: cancelUrl,
      },
      idemHeaders(idempotencyKey),
    );
  },
};
