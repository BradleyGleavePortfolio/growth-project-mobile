/**
 * ClientPackagesScreen — packages the client's coach offers + checkout.
 *
 * Wired via `clientPaymentsApi`:
 *   - GET  /v1/clients/me/coach/packages    (packages list)
 *   - Buy: the shared purchase flow (src/hooks/usePackagePurchase.ts):
 *     renewing plans -> POST /v1/checkout/subscription-intent, one-time ->
 *     POST /v1/checkout/payment-intent, $0 -> claim-free, all through the
 *     native TGP-themed PaymentSheet (OR-113-1; no hosted Checkout).
 *   - GET  /v1/checkout/purchases           (CheckoutController — purchase history)
 *   - GET  /v1/checkout/entitlement         (CheckoutController — paid-access flag)
 *   Update card opens the native `UpdateCard` screen (OR-110-2: Stripe
 *   PaymentSheet themed with TGP tokens; no Stripe-hosted portal).
 *
 * `getPaymentStatus()` is a DERIVED call: there is no backend `/status`
 * route, so subscription state is composed from the REAL purchases list
 * (the `ClientPurchase` Prisma row carries `entitlement_active`, `status`,
 * `current_period_end`, `package_id`) joined against the packages list
 * by `package_id` for the human-readable name. Fields the backend does
 * not expose (trial_ends_at, dunning) arrive as null and the UI omits
 * the corresponding rows rather than fabricating values. The disabled
 * "Current plan" button on a card reads `status.data.package_id === pkg.id`
 * instead of a fabricated `pkg.is_current` field (round-3 audit fix; the
 * separate "Current" pill was removed by FW-MONEY-128 U-7).
 *
 * Behaviour contract:
 *  - 501 from packages OR entitlement => "Your coach has not enabled
 *    self-serve checkout yet" empty state with a "Message your coach"
 *    CTA. A real 404 / transport error is surfaced as a retryable error
 *    banner — it is no longer silently shown as "not configured" (PR-1
 *    in-app checkout fix). The true "not configured" state is derived
 *    from the explicit `not_configured` envelope plus an empty package
 *    list / inactive entitlement, never from a 404 alone.
 *  - The dunning banner is reachable only when the backend ships a real
 *    past-due signal; until then `status.dunning` is always null and the
 *    banner does not render. Its Update button opens the native
 *    `UpdateCard` screen, which in dunning also pays the open invoice
 *    (owner ruling 1A).
 *  - Each plan shows its terms before paying (PlanTermsBlock). Tapping
 *    its button runs the shared purchase flow in the native PaymentSheet
 *    (basis: Guideline 3.1.3(d), real-time 1:1 coaching). Success and the
 *    calm "still confirming" state render inline; payment-status reloads
 *    when the client continues and on focus.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SkeletonScreen } from '../../ui/skeletons/Skeleton';
import api from '../../services/api';
import { oneToOneCoachingLabel } from '../../config/purchaseSurfaces';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation, NavigationProp, ParamListBase } from '@react-navigation/native';

import {
  clientPaymentsApi,
  type ClientCoachPackage,
  type ClientPaymentStatus,
  type PaymentsResult,
} from '../../api/clientPaymentsApi';
import { useTheme } from '../../theme/ThemeProvider';
import { PrimaryButton, QuietOverline, Screen } from '../../ui';
import { PayCard, PayLoadingCard, PayPage, payText, usePayInk } from './packageDetail/PayPage';
import { ForestStatusBar } from '../../components/StatusBarBand';
import { DunningBanner as SmartDunningBanner } from '../../entitlements/dunning/DunningBanner';
import { useDunning } from '../../entitlements/dunning/DunningLockoutProvider';
import { layout, type SemanticTokens, type Tokens } from '../../theme/tokens';
import { featureFlags } from '../../config/featureFlags';
import { useEntitlement } from '../../entitlements/EntitlementProvider';
import { usePackagePurchase } from '../../hooks/usePackagePurchase';
import { asksToBuy, purchaseAtRest, useFreshRead, type FreshReadReason } from '../../hooks/useFreshRead';
import { usePaymentSheetAppearance } from '../../components/purchase/usePaymentSheetAppearance';
import PlanTermsBlock from '../../components/purchase/PlanTermsBlock';
import PurchaseFeedback, { styleCSuccess } from '../../components/purchase/PurchaseFeedback';
import { PlanActiveActions, PlanActiveBar, usePlanMoment } from '../../components/purchase/PlanActiveMoment';
import YourPlansPanel from '../../components/purchase/YourPlansPanel';
import { SupportEmailFallback, useSupportEmail } from '../../components/support/SupportEmailFallback';
import { PACKAGE_PAYMENT_COPY } from '../../lib/packagePayment';
import { BILLING_PAUSED, money, planTerms, priceLabel, sameTerms, type PurchasablePackage } from '../../lib/planTerms';
import { PastPlans, usePlanFiles } from './packageDetail/PastPlans';
import { CLIENT_PLAN_COPY, ClientPlanPage, PlanMasthead, PlanOfferCard } from './packageDetail/ClientPlanPresentation';
import { useCoachlessClient } from '../../hooks/useCoachlessClient';
import { nameOrNull } from '../../utils/userName';
import { PLANS_LOAD_ERROR } from '../../constants/packageCoachingCopy';
import { COACHLESS_TITLE, COACHLESS_BODY, COACHLESS_CTA } from '../../entitlements/PaywallSheet';

function formatMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

function formatDate(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

/**
 * MONEY-CLIENT-124: the one line under "Current plan". B-MC-2: a plan the
 * client ended (cancel at period end) or a canceled plan that still has
 * access says when it ends, never "Renews"; a one-time plan says when its
 * access runs out; a past-due plan says the payment did not go through.
 */
export function currentPlanLine(d: ClientPaymentStatus): string {
  if (d.state === 'past_due') return 'The last payment did not go through.';
  if (d.state === 'canceled' || d.cancel_at_period_end) {
    // B-402-2: access ends with the billing period (Your plans shows that
    // date); access_expires_at carries a 24 h renewal pad on paid rows.
    const ends = formatDate(d.current_period_end) ?? formatDate(d.access_expires_at ?? null);
    return ends
      ? `Ends ${ends}. Nothing more is charged.`
      : 'Ends at the close of this period. Nothing more is charged.';
  }
  if (d.billing_paused) return BILLING_PAUSED;
  if (d.state === 'trialing' && d.trial_ends_at) {
    return `Trial ends ${formatDate(d.trial_ends_at)}`;
  }
  if (d.current_period_end) {
    const renews = formatDate(d.current_period_end);
    if (renews) return `Renews ${renews}`;
  }
  const until = formatDate(d.access_expires_at ?? null);
  return until ? `Access until ${until}` : '';
}

function isRenewing(pkg: ClientCoachPackage | undefined): boolean {
  if (!pkg) return false;
  return pkg.purchasable ? pkg.purchasable.renewing : pkg.type === 'recurring';
}

/** U-MC-3: buying another plan never replaces a renewing one. */
export function secondPlanNotice(currentName: string): string {
  return `${currentName} keeps renewing alongside this plan. To switch, end ${currentName} in Your plans first.`;
}

function DunningBanner({
  dunning,
  onUpdateCard,
  styles,
}: {
  dunning: NonNullable<ClientPaymentStatus['dunning']>;
  onUpdateCard: () => void;
  styles: ReturnType<typeof makeStyles>;
}) {
  const { semanticColors } = useTheme();
  return (
    <View style={styles.dunningBanner}>
      <Ionicons name="warning-outline" size={18} color={semanticColors.textPrimary} />
      <View style={{ flex: 1 }}>
        <Text style={styles.dunningText}>{dunning.summary}</Text>
        {dunning.grace_until ? (
          <Text style={styles.dunningSub}>
            Access continues until {formatDate(dunning.grace_until)}.
          </Text>
        ) : null}
      </View>
      {/* OR-110-2: always the native card screen; no portal link needed. */}
      <TouchableOpacity
        onPress={onUpdateCard}
        accessibilityRole="button"
        accessibilityLabel="Update card"
        style={styles.dunningBtn}
      >
        <Text style={styles.dunningBtnText}>Update</Text>
      </TouchableOpacity>
    </View>
  );
}

/** PLANS-REREAD-M: a read that failed keeps the answer already on the page. */
function keepDrawn<T>(was: PaymentsResult<T> | null, next: PaymentsResult<T>): PaymentsResult<T> {
  return was?.ok && !next.ok && next.reason === 'error' ? was : next;
}

/** The answers that say this coach has no plans. */
const saysNone = (r: PaymentsResult<unknown[]> | null): boolean => !!r && (r.ok ? r.data.length === 0 : r.reason === 'not_configured');

/** The parts of the current plan that Your plans draws too. */
const planKey = (r: PaymentsResult<ClientPaymentStatus> | null): string =>
  r?.ok ? JSON.stringify([r.data.purchase_id, r.data.state, r.data.current_period_end, r.data.cancel_at_period_end, r.data.billing_paused]) : '';

// U-5 plain words (approved; PLANS_LOAD_ERROR): also the coach-name retry (FR-1TO1) and the plan sheet's (FR-1TO1R2).

export default function ClientPackagesScreen() {
  const { semanticColors, tokens } = useTheme();
  const ink = usePayInk();
  const styles = useMemo(() => makeStyles(semanticColors, tokens), [semanticColors, tokens]);
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const noCoach = useCoachlessClient();

  // Launch: plans are 1:1 person-to-person coaching (Guideline
  // 3.1.3(d)), so the screen names the individual coach.
  // FR-1TO1 (LS B1): the approved inclusion names the coach, so nothing is sold until the coach is
  // read; a failed read shows the plans error with a retry instead of a nameless Buy.
  // BUY-NONAME-M: an answered read whose name is empty, spaces or an address is a coach we know but
  // cannot name: coachName stays null (every line then says "your coach") and the plans are sold.
  const [coachName, setCoachName] = useState<string | null>(null);
  const [coachRead, setCoachRead] = useState(false);
  const [coachNameFailed, setCoachNameFailed] = useState(false);
  const mountedRef = React.useRef(true);
  const coachAsk = React.useRef(0); // the newest ask; an older one (another account's) is never shown
  const readCoachName = useCallback(() => {
    const mine = ++coachAsk.current;
    setCoachNameFailed(false);
    api
      .get<{ name?: unknown }>('/v1/clients/me/coach')
      .then((res) => {
        const name = res?.data?.name;
        if (!mountedRef.current || mine !== coachAsk.current) return;
        // The server always answers `name` as text; anything else is not its answer, so the read failed.
        if (typeof name !== 'string') {
          setCoachNameFailed(true);
          return;
        }
        setCoachName(nameOrNull(name));
        setCoachRead(true);
      })
      .catch(() => {
        if (mountedRef.current && mine === coachAsk.current) setCoachNameFailed(true);
      });
  }, []);
  const signedOut = React.useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    // Once for each coach: as the page opens, or when one is joined from it. Nothing of an earlier coach stays.
    if (noCoach) { coachAsk.current += 1; setCoachName(null); setCoachRead(false); alone.current = true; }
    else if (!signedOut.current) readCoachName();
    return () => {
      mountedRef.current = false;
    };
  }, [readCoachName, noCoach]);

  const [packages, setPackages] = useState<PaymentsResult<ClientCoachPackage[]> | null>(null);
  const [status, setStatus] = useState<PaymentsResult<ClientPaymentStatus> | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [plansTick, setPlansTick] = useState(0);
  // FW-MONEY-128 U-7: purchase ids Your plans shows (null until it answers).
  const [shownPlanIds, setShownPlanIds] = useState<string[] | null>(null);
  const [openPlanId, setOpenPlanId] = useState<string | null>(null);
  const [plansTitled, setPlansTitled] = useState(false); // its title stands, over cards or over a list that failed
  const onShownPlans = useCallback((ids: string[] | null, titled: boolean) => { setShownPlanIds(ids); setPlansTitled(titled); }, []);
  const [person, setPerson] = useState(0); // another number for each sign-in and sign-out
  const planFiles = usePlanFiles(featureFlags.deliverables ? plansTick : 0, person);
  // FW-MONEY-128 B-1: the refund line's own support action.
  const refundSupport = useSupportEmail('Refund request');

  // The plan whose Buy was tapped last, and the plan page that was open then (null: the list).
  const [tappedId, setTappedId] = useState<string | null>(null);
  const tappedOn = React.useRef<string | null>(null);
  // PLANS-REREAD-M: every read of this page goes through one rule (useFreshRead).
  const drawnPlan = React.useRef('');
  // "No plans" is said of the newest read alone, once it has answered: a coach may have been joined since the last one.
  const plansAsk = React.useRef(0);
  const alone = React.useRef(false); // the page stood without a coach: a list that failed then is no news of the one joined since
  const askPlans = useCallback(async (why: FreshReadReason) => {
    const mine = ++plansAsk.current;
    setPackages((was) => (saysNone(was) || (alone.current && !was?.ok) ? null : was));
    const [pkgs, st] = await Promise.all([
      clientPaymentsApi.getPackages(),
      clientPaymentsApi.getPaymentStatus(),
    ]);
    return {
      good: pkgs.ok && st.ok,
      show: () => {
        if (mine === plansAsk.current || (pkgs.ok && pkgs.data.length > 0)) setPackages((was) => keepDrawn(was, pkgs));
        setStatus((was) => keepDrawn(was, st));
        // Your plans reads again with the page; after a return to the front only when the plan changed.
        const plan = planKey(st);
        if (why === 'page' || why === 'notice' || (why === 'foreground' && st.ok && plan !== drawnPlan.current))
          setPlansTick((t) => t + 1);
        if (st.ok) drawnPlan.current = plan;
      },
    };
  }, []);
  const focused = React.useRef(false);
  const canRead = React.useRef<() => boolean>(() => false);
  const { read, mayBuy, sayYes, held, failed, reading } = useFreshRead(askPlans, {
    canRead: () => canRead.current(),
    goOn: (was) => {
      const pkg = packages?.ok ? packages.data.find((p) => p.id === was.id) : undefined;
      // The plan page it was tapped on was closed meanwhile.
      if (!pkg?.purchasable || openPlanId !== tappedOn.current) return;
      if (!status?.ok || status.data.package_id === pkg.id) return;
      if (sameTerms(pkg.purchasable, was)) handleBuy(pkg);
      else purchase.askNewTerms(was, pkg.purchasable);
    },
    onAccountChange: (signedIn) => {
      // Nothing of the last person stays: the page starts over.
      setPackages(null);
      setStatus(null);
      setShownPlanIds(null);
      setOpenPlanId(null);
      setTappedId(null);
      setCoachName(null);
      setCoachRead(false);
      setPerson((n) => n + 1);
      setPlansTick(0);
      drawnPlan.current = '';
      coachAsk.current += 1;
      signedOut.current = !signedIn;
      if (!signedIn) return;
      readCoachName();
      void load();
    },
  });
  const load = useCallback(() => read('page'), [read]);

  useEffect(() => {
    void load();
  }, [load]);

  // Refresh on focus — covers the case where the user returns from the
  // Stripe Checkout sheet via the success / cancel deep link. A coach joined on another tab is already on this phone,
  // so the page draws again at once (noCoach) and does not say there is none while it reads.
  const [, drawAgain] = useState(0);
  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      drawAgain((n) => n + 1);
      void load();
      return () => {
        focused.current = false;
      };
    }, [load]),
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const { refreshEntitlement } = useEntitlement();

  // B-402-1: after End my plan / Keep my plan succeeds, Current plan, the
  // buy buttons and the second-plan notice re-read payment status. Only the
  // status is re-read: bumping plansTick would clear the panel's receipt.
  // MONEY-WALK: an unpaid plan that was ended asks for no payment any more, so the payment card above re-reads too.
  const dunning = useDunning();
  const refreshDunning = dunning?.refresh;
  const onPlanChanged = useCallback(() => {
    void read('plan');
    void refreshEntitlement().catch(() => false);
    void refreshDunning?.();
  }, [read, refreshDunning, refreshEntitlement]);
  const { appearance, colorScheme } = usePaymentSheetAppearance();
  // A failed payment, not a pause after a refund or a dispute: only then a new card helps.
  const owed = dunning?.status;
  const paymentFailed = !!owed?.enabled && owed.state !== 'none' && owed.kind === 'payment';
  const purchase = usePackagePurchase({
    surface: 'plans',
    paymentFailed,
    appearance,
    colorScheme,
    onEntitled: () => {
      void refreshEntitlement().catch(() => false);
    },
    onReloadNeeded: () => {
      void read('notice');
    },
  });
  canRead.current = () => focused.current && purchaseAtRest(purchase);

  // PLANS-REREAD-M: the closed checkout's package is the current plan now, so "choose the plan again" is done.
  const { packageId: noticeFor } = purchase.state;
  const { clearNotice } = purchase;
  const boughtMeanwhile =
    asksToBuy(purchase) && !!noticeFor && !!status?.ok && status.data.package_id === noticeFor;
  const paidMeanwhile = purchase.state.notice?.cause === 'plan_payment_open' && !paymentFailed;
  useEffect(() => {
    if (boughtMeanwhile || paidMeanwhile) clearNotice();
  }, [boughtMeanwhile, paidMeanwhile, clearNotice]);

  /** A tap that buys, on Buy or on "Continue at" a new price. */
  const tapFor = useCallback((id: string) => {
    setTappedId(id);
    tappedOn.current = openPlanId;
  }, [openPlanId]);
  const handleBuy = useCallback(
    (pkg: ClientCoachPackage) => {
      if (!pkg.purchasable) return;
      tapFor(pkg.id);
      if (noticeFor && noticeFor !== pkg.id) clearNotice(); // what was said or asked about another plan is over
      if (mayBuy(pkg.purchasable)) void purchase.start(pkg.purchasable);
    },
    [purchase, mayBuy, tapFor, noticeFor, clearNotice],
  );
  const handleYes = useCallback((pkg: PurchasablePackage) => {
    tapFor(pkg.id);
    sayYes(pkg);
  }, [tapFor, sayYes]);

  // After success, the slow state, or "Open your plan": back to the list,
  // reloaded so the Current plan card shows the new plan.
  const finishPurchase = useCallback(() => {
    setOpenPlanId(null);
    setTappedId(null);
    purchase.reset();
    void read('notice');
  }, [purchase, read]);

  // C5 Style C: from the success moment to what the purchase unlocks.
  const boughtName = packages?.ok ? packages.data.find((p) => p.id === noticeFor)?.name : undefined;
  const seeUnlocks = useCallback(
    (purchaseId: string) => {
      finishPurchase();
      navigation.navigate('PurchaseUnpack', { purchaseId, packageName: boughtName });
    },
    [finishPurchase, navigation, boughtName],
  );
  // LS-914R2 B2 / LS-914R3 B2: the success actions always sit in one pinned
  // host (C5): the plan page footer while that page is open, else a bar pinned
  // under the list (the page was closed while the payment was confirming).
  // The moment is read once here for the content and the actions.
  const successShown = styleCSuccess(purchase);
  const moment = usePlanMoment(successShown);
  const listSuccess = successShown && openPlanId !== successShown.packageId;

  const handleUpdateCard = useCallback(() => {
    // OR-110-2: the native card screen (Stripe PaymentSheet, TGP theme)
    // replaces the Stripe-hosted portal webview. In dunning it also pays the
    // open invoice right away (1A).
    navigation.navigate('UpdateCard', { autostart: true });
  }, [navigation]);

  const handleMessageCoach = useCallback(() => {
    const parent = navigation.getParent?.();
    if (parent?.navigate) {
      parent.navigate('Home', { screen: 'Messages' });
    } else {
      navigation.navigate('Messages' as never);
    }
  }, [navigation]);

  const onBack = navigation.canGoBack?.() ? () => navigation.goBack() : undefined;
  const openFiles = (purchaseId: string, packageName: string | null) =>
    navigation.navigate('Deliverables', { purchaseId, packageName: packageName ?? undefined });
  /** PLAN-FILES-DOOR-M: the plans with files that have none of these cards. null: the page has no plan cards. */
  const pastPlans = (cards: string[] | null) =>
    featureFlags.deliverables ? <PastPlans key={person} files={planFiles} onSale={packages?.ok ? packages.data : []} cards={cards} titled={plansTitled} onOpen={openFiles} /> : null;
  if (noCoach) {
    return (
      <PayPage title={COACHLESS_TITLE} onBack={onBack} backTestID="client-packages-back"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={semanticColors.accent} />}>
        <PayCard edge="top" testID="client-packages-coachless" style={{ gap: 16 }}>
          <Text style={[payText.body, { color: ink.body, marginTop: 6 }]}>{COACHLESS_BODY}</Text>
          <PrimaryButton
            label={COACHLESS_CTA}
            haptic={false}
            onPress={() => navigation.getParent()?.navigate('Home', {
              screen: 'Messages', params: { openCoachCode: true },
            })}
          />
        </PayCard>
        {pastPlans(null)}
      </PayPage>
    );
  }

  // An empty list that is read again leaves the page of a plan in hand, or of one just ended, as it is; a still card stands in the list's place.
  if (!status || (!packages && !shownPlanIds && !(status.ok && status.data.state !== 'none'))) {
    if (!featureFlags.clientBillingV2) return <SkeletonScreen count={5} />;
    // C_loading: the loaded page's own title and Back, over still cards.
    return (
      <PayPage title={oneToOneCoachingLabel(coachName)} coach={coachName} onBack={onBack} backTestID="client-packages-back" topGap={layout.statusBarGap}>
        {[0, 1, 2].map((i) => <PayLoadingCard key={i} rows={1} testID="client-packages-loading" />)}
      </PayPage>
    );
  }

  // PR-1: derive "your coach has not enabled self-serve checkout" from
  // real backend signal, not from a 404. The explicit 501 → not_configured
  // envelope on EITHER packages or payment-status is one signal; an empty
  // published package list + `state: 'none'` from a healthy payment-status
  // call is the other. A 404 / transport error on either now arrives as
  // `reason: 'error'` and lands in the retryable error branches below
  // instead of being silently mapped to the calm "not enabled yet" gate.
  const statusUnavailable = !status.ok && status.reason === 'not_configured';
  const statusNone = status.ok && status.data.state === 'none';
  const notConfigured = saysNone(packages) && (statusUnavailable || statusNone);
  const currentId = status.ok && status.data.state !== 'none' ? status.data.purchase_id : null;
  // Only for a plan Your plans does not show (one-time or complimentary plans, or when that list did not load).
  const currentCard = status.ok && status.data.state !== 'none' && status.data.package_name &&
    shownPlanIds !== null && !(currentId && shownPlanIds.includes(currentId)) ? status.data : null;
  // PR-13 buyer-facing Deliverables entry, on every plan's card (PLAN-FILES-DOOR-M):
  // gated by `featureFlags.deliverables` and a real purchase id.
  const viewIncluded = (purchaseId: string, packageName: string | null) =>
    featureFlags.deliverables && planFiles.listed[purchaseId] !== false ? (
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={`View what's included in your plan${packageName ? `, ${packageName}` : ''}`}
        testID="view-deliverables-cta"
        onPress={() => openFiles(purchaseId, packageName)}
        style={styles.currentPlanCta}
      >
        <Text style={styles.currentPlanCtaText}>View what&apos;s included</Text>
        <Ionicons name="chevron-forward" size={16} color={semanticColors.accent} />
      </TouchableOpacity>
    ) : null;

  // A read that failed says so at the plan that is open, else at the one tapped last (a purchase starts with a
  // tap), else, or when that plan has left the list, above the list.
  const rereadId = openPlanId ?? tappedId;
  const rereadFor = packages?.ok && packages.data.some((p) => p.id === rereadId) ? rereadId : null;
  const rereadRetry = failed ? (
    <TouchableOpacity onPress={load} style={styles.errorBanner} accessibilityRole="button" testID="plans-reread-retry">
      <Ionicons name="alert-circle-outline" size={18} color={semanticColors.textPrimary} />
      <Text style={styles.errorBannerText}>{PLANS_LOAD_ERROR}</Text>
    </TouchableOpacity>
  ) : null;

  return (
    <>{featureFlags.clientBillingV2 ? <ForestStatusBar /> : null}<Screen
      edges={['top']}
      contentStyle={[styles.content, featureFlags.clientBillingV2 && { backgroundColor: semanticColors.bgPrimary }]}
      style={featureFlags.clientBillingV2 ? { backgroundColor: semanticColors.surface.masthead } : undefined}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={featureFlags.clientBillingV2 ? semanticColors.textOnMastheadMuted : semanticColors.accent} />
      }
    >
      {/* U-MC-5: the More stack hides headers, so the screen brings its own
          back control (cross-tab opens have nothing to go back to). */}
      {featureFlags.clientBillingV2 ? (
        <PlanMasthead title={oneToOneCoachingLabel(coachName)} coach={coachName}
          onBack={navigation.canGoBack?.() ? () => navigation.goBack() : undefined} />
      ) : <>
      {navigation.canGoBack?.() ? (
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={styles.backBtn}
          accessibilityRole="button"
          accessibilityLabel="Back"
          testID="client-packages-back"
        >
          <Ionicons name="arrow-back" size={24} color={semanticColors.textPrimary} />
        </TouchableOpacity>
      ) : null}
      <Text style={styles.header} testID="client-packages-header">
        {oneToOneCoachingLabel(coachName)}
      </Text>
      </>}
      <Text style={styles.subheader}>
        Each plan is personal coaching delivered one to one by your coach.
        Payment is handled by Stripe's secure checkout. Your card never
        touches TGP Fitness servers.
      </Text>

      {/* Past-due / dunning banner */}
      {status.ok && status.data.dunning ? (
        <DunningBanner
          dunning={status.data.dunning}
          onUpdateCard={handleUpdateCard}
          styles={styles}
        />
      ) : null}

      {/* Smart Dunning v2 Days 0-9 notice (GET /v1/checkout/dunning). The
          legacy banner above only renders from payment-status, whose dunning
          field is always null today. */}
      <SmartDunningBanner surface="ClientPackagesScreen" />

      {/* Renewing plans: next charge, End my plan / Keep my plan, and (U-7)
          what each plan includes, so a renewing plan shows once. */}
      <YourPlansPanel
        reloadKey={plansTick}
        onUpdateCard={handleUpdateCard}
        onPlanChanged={onPlanChanged}
        onShownPlans={onShownPlans}
        renderPlanExtra={(plan) => viewIncluded(plan.purchaseId, plan.packageName)}
      />

      {/* Current plan summary */}
      {currentCard ? (
        <View style={styles.currentPlanCard} testID="current-plan-card">
          <Text style={styles.currentPlanLabel}>Current plan</Text>
          <Text style={styles.currentPlanName}>{currentCard.package_name}</Text>
          <Text style={styles.currentPlanSub} testID="current-plan-line">
            {currentPlanLine(currentCard)}
          </Text>
          {currentId ? viewIncluded(currentId, currentCard.package_name) : null}
        </View>
      ) : null}
      {status.ok && shownPlanIds ? pastPlans(currentCard && currentId ? [...shownPlanIds, currentId] : shownPlanIds) : null}

      {/* Packages list */}
      {notConfigured ? (
        <View style={styles.gate}>
          <Ionicons name="cube-outline" size={36} color={semanticColors.textMuted} />
          <Text style={styles.gateTitle}>No self-serve plans yet</Text>
          <Text style={styles.gateBody}>
            Your coach handles access directly. Message them to start or
            change a plan. No payment is taken inside the app until they
            enable it.
          </Text>
          <TouchableOpacity
            style={styles.cta}
            onPress={handleMessageCoach}
            accessibilityRole="button"
            accessibilityLabel="Message your coach"
          >
            <Text style={styles.ctaText}>Message your coach</Text>
          </TouchableOpacity>
        </View>
      ) : !packages ? (
        <PayLoadingCard rows={1} testID="client-packages-loading" />
      ) : packages.ok ? (
        packages.data.length === 0 ? (
          <View style={styles.gate}>
            <Text style={styles.gateTitle}>No plans available right now</Text>
            <Text style={styles.gateBody}>
              Your coach hasn't published a plan yet. Message them to ask
              what's available.
            </Text>
            <TouchableOpacity
              style={styles.cta}
              onPress={handleMessageCoach}
              accessibilityRole="button"
              accessibilityLabel="Message your coach"
            >
              <Text style={styles.ctaText}>Message your coach</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>{rereadFor ? null : rereadRetry}{packages.data.map((pkg) => {
            const active = purchase.state.packageId === pkg.id;
            // PLANS-REREAD-M: the busy look also while the read a notice (or this tap) waits for is running.
            const busy = (active && purchase.busy) || (reading && rereadFor === pkg.id);
            const anyBusy = purchase.busy;
            const sellable = pkg.purchasable ?? null;
            // PR-1 round 3: "current package" comes from the real backend
            // ClientPurchase row surfaced via getPaymentStatus().package_id,
            // not from a fabricated `is_current` field on the package row
            // (the backend CoachPackage schema has no such column —
            // backend prisma/schema.prisma:2942-3000).
            const current = status.ok && status.data.package_id === pkg.id;
            // U-MC-3: a live renewing plan keeps charging when another plan
            // is bought (each plan is its own subscription), so say so.
            const st = status.ok ? status.data : null;
            const renewingName =
              st &&
              !current &&
              st.package_name &&
              (st.state === 'active' || st.state === 'trialing' || st.state === 'past_due') &&
              !st.cancel_at_period_end &&
              isRenewing(packages.data.find((p) => p.id === st.package_id))
                ? st.package_name
                : null;
            const retryHere = rereadFor === pkg.id ? rereadRetry : null;
            const feedback = active || retryHere ? <>
              {active ? (
                <PurchaseFeedback
                  purchase={purchase}
                  onContinue={finishPurchase}
                  onOpenPlan={finishPurchase}
                  onUpdateCard={() => { setOpenPlanId(null); handleUpdateCard(); }}
                  onSayYes={handleYes}
                  onSeeUnlocks={seeUnlocks}
                  moment={successShown ? moment : undefined}
                />
              ) : null}
              {retryHere}
            </> : null;
            // LO-1310-1 C1 (OR-1221-C1): no plan is sold while a payment's result is unclear (its notice
            // offers Check again): an earlier key could otherwise pay a second plan, as on the join rows.
            // FR-1TO1 (LS B1): no sale until the coach is read (BUY-NONAME-M: with or without a saved name).
            // PLANS-REREAD-M: nor until the read a notice asked for has answered well (`held`).
            const blocked = current || anyBusy || held || !sellable || !!purchase.state.notice?.checkAgain || !coachRead;
            const action = !sellable && !current ? null : active && (purchase.state.phase === 'success' ||
              purchase.state.phase === 'confirm_slow' ||
              purchase.state.phase === 'confirmed_pending' ||
              purchase.state.priceChange) ? null : (
              <TouchableOpacity
                style={[styles.buyBtn, blocked && styles.buyBtnDisabled]}
                onPress={() => (blocked ? undefined : handleBuy(pkg))}
                disabled={blocked}
                accessibilityRole="button"
                accessibilityState={{ disabled: blocked, busy }}
                accessibilityLabel={current ? 'Current plan' : sellable
                  ? `${planTerms(sellable).cta}, ${pkg.name}` : `${pkg.name} is not available to buy in the app`}
                testID={`buy-plan-${pkg.id}`}
              >
                {busy ? <ActivityIndicator color={semanticColors.textOnDisabled} /> : (
                  <Text style={[styles.buyBtnText, blocked && styles.buyBtnTextDisabled]}>
                    {current ? 'Current plan' : sellable ? planTerms(sellable).cta : ''}
                  </Text>
                )}
              </TouchableOpacity>
            );
            const details = (outcome: React.ReactNode) => <>
              {sellable && !current ? <PlanTermsBlock pkg={sellable} testID={`plan-terms-${pkg.id}`} /> : null}
              {sellable && renewingName ? (
                <Text style={styles.pkgDesc} testID={`plan-second-${pkg.id}`}>{secondPlanNotice(renewingName)}</Text>
              ) : null}
              {outcome}
              {sellable && !current && coachNameFailed ? (
                <TouchableOpacity onPress={readCoachName} style={styles.errorBanner} accessibilityRole="button"
                  testID={`plan-coach-retry-${pkg.id}`}>
                  <Ionicons name="alert-circle-outline" size={18} color={semanticColors.textPrimary} />
                  <Text style={styles.errorBannerText}>{PLANS_LOAD_ERROR}</Text>
                </TouchableOpacity>
              ) : null}
              {!sellable && !current ? (
                <Text style={styles.pkgDesc} testID={`plan-unsellable-${pkg.id}`}>
                  Your coach sets this plan up directly. Message your coach to join it.
                </Text>
              ) : null}
            </>;
            if (featureFlags.clientBillingV2) {
              // Leaving the success moment is Done, so it never mounts (haptic, ring) a second time on the list.
              const closePlan = () => (active && purchase.state.phase === 'success' ? finishPurchase() : setOpenPlanId(null));
              const shown = retryHere || (active && (purchase.state.phase !== 'idle' || purchase.state.notice || purchase.state.priceChange));
              const displayPrice = sellable ? priceLabel(sellable) : formatMoney(pkg.price ?? 0, pkg.currency);
              return <React.Fragment key={pkg.id}>
                <PlanOfferCard name={pkg.name} price={displayPrice} description={pkg.description}
                  features={pkg.features ?? []} coach={coachName} testID={`plan-offer-${pkg.id}`}
                  onOpen={() => setOpenPlanId(pkg.id)} />
                {openPlanId !== pkg.id ? feedback : null}
                {openPlanId === pkg.id ? (
                  <Modal visible testID="client-plan-modal" statusBarTranslucent presentationStyle="fullScreen" animationType="none" backdropColor={semanticColors.bgPrimary} onRequestClose={closePlan}>
                    <ClientPlanPage name={pkg.name} price={displayPrice} description={pkg.description}
                      features={pkg.features ?? []} coach={coachName} onBack={closePlan}
                      outcome={feedback} outcomeKey={shown ? purchase.state.phase : null}
                      footer={active && successShown ? (
                        <PlanActiveActions moment={moment} onContinue={finishPurchase} onSeeUnlocks={seeUnlocks} />
                      ) : action ? <>
                        {sellable?.quote && !current ? (
                          <View style={styles.dueToday} testID="plan-due-today" accessible
                            accessibilityLabel={`${CLIENT_PLAN_COPY.due}, ${money(sellable.quote.dueTodayCents, sellable.quote.currency)}`}>
                            <Text style={styles.pkgDesc}>{CLIENT_PLAN_COPY.due}</Text>
                            <Text style={styles.dueAmount}>{money(sellable.quote.dueTodayCents, sellable.quote.currency)}</Text>
                          </View>
                        ) : null}
                        {action}
                      </> : undefined}
                    >
                      {sellable && !current ? <QuietOverline style={{ marginBottom: 12 }} accessibilityRole="header">{CLIENT_PLAN_COPY.billing}</QuietOverline> : null}
                      {details(null)}
                    </ClientPlanPage>
                  </Modal>
                ) : null}
              </React.Fragment>;
            }
            return (
              <View key={pkg.id} style={styles.pkgCard}>
                <View style={styles.pkgHeader}>
                  <Text style={styles.pkgName}>{pkg.name}</Text>
                </View>
                <Text style={styles.pkgPrice}>
                  {sellable ? priceLabel(sellable) : formatMoney(pkg.price ?? 0, pkg.currency)}
                </Text>
                {pkg.description ? (
                  <Text style={styles.pkgDesc}>{pkg.description}</Text>
                ) : null}
                {/* FR-1TO1 (LO B1): every package includes 1:1 coaching with its coach, listed first. */}
                <View style={styles.pkgFeatures}>
                  {[oneToOneCoachingLabel(coachName), ...(pkg.features ?? [])].map((feat, i) => (
                    <View key={i} style={styles.pkgFeatureRow}>
                      <Ionicons name="checkmark" size={14} color={semanticColors.accent} />
                      <Text style={styles.pkgFeatureText} testID={i === 0 ? `plan-one-to-one-${pkg.id}` : undefined}>{feat}</Text>
                    </View>
                  ))}
                </View>
                {details(feedback)}
                {action}
              </View>
            );
          })}</>
        )
      ) : packages.reason === 'error' ? (
        <TouchableOpacity
          onPress={load}
          style={styles.errorBanner}
          accessibilityRole="button"
          testID="client-packages-error"
        >
          <Ionicons name="alert-circle-outline" size={18} color={semanticColors.textPrimary} />
          {/* U-5: plain words; the transport text stays in the logs. */}
          <Text style={styles.errorBannerText}>{PLANS_LOAD_ERROR}</Text>
        </TouchableOpacity>
      ) : null}

      <Text style={styles.fineprint}>
        Payments are processed securely by Stripe inside the app. A renewing
        plan can be ended at any time in Your plans when it shows End my
        plan. If a plan has a refund rule, it stands on the plan&apos;s page.
        Refunds are issued by the TGP Fitness team; to ask for one, email support.
      </Text>
      <TouchableOpacity
        onPress={() => void refundSupport.open()}
        style={styles.supportAction}
        accessibilityRole="button"
        accessibilityLabel={`${PACKAGE_PAYMENT_COPY.supportAction} about a refund`}
        testID="plans-refund-support"
      >
        <Text style={styles.supportActionText}>{PACKAGE_PAYMENT_COPY.supportAction}</Text>
      </TouchableOpacity>
      <SupportEmailFallback
        handle={refundSupport}
        textStyle={styles.fineprint}
        linkColor={semanticColors.accentText}
        testID="plans-refund-support-fallback"
        centered
      />
    </Screen>{listSuccess ? (
      <PlanActiveBar moment={moment} onContinue={finishPurchase} onSeeUnlocks={seeUnlocks} ownsBottom={false} />
    ) : null}</>
  );
}

const makeStyles = (semanticColors: SemanticTokens, tokens: Tokens) =>
  StyleSheet.create({
    // Screen owns the inset top (insets.top + 12).
    content: { paddingHorizontal: 24, paddingBottom: 40 },
    dueToday: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    dueAmount: { ...tokens.typography.h2, color: semanticColors.textPrimary, fontVariant: ['tabular-nums'] },
    center: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: semanticColors.bgPrimary,
    },
    backBtn: { width: 44, height: 44, justifyContent: 'center', marginLeft: -10, marginTop: -12 },
    header: { ...tokens.typography.h1, color: semanticColors.textPrimary, marginBottom: 12 },
    subheader: {
      ...tokens.typography.bodySmall,
      fontSize: 13,
      color: semanticColors.textMuted,
      lineHeight: 18,
      marginBottom: 24,
    },
    dunningBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: semanticColors.bgPrimary,
      padding: 12,
      borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: semanticColors.border,
      marginBottom: 16,
    },
    dunningText: { ...tokens.typography.bodySmall, color: semanticColors.textPrimary, fontSize: 13 },
    dunningSub: { ...tokens.typography.bodySmall, color: semanticColors.textMuted, fontSize: 13, marginTop: 4 },
    dunningBtn: {
      minHeight: 44, justifyContent: 'center',
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: tokens.radius.button,
    },
    dunningBtnText: { ...tokens.typography.bodyMd, color: semanticColors.accentText, fontSize: 13 },
    currentPlanCard: {
      paddingVertical: 24,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderColor: semanticColors.border,
      marginBottom: 16,
    },
    currentPlanLabel: {
      ...tokens.typography.eyebrow,
      fontSize: 11,
      color: semanticColors.textMuted,
      textTransform: 'uppercase',
      letterSpacing: 0.4,
      marginBottom: 4,
    },
    currentPlanName: { ...tokens.typography.h2, color: semanticColors.textPrimary },
    currentPlanSub: { ...tokens.typography.bodySmall, fontSize: 13, color: semanticColors.textMuted, marginTop: 8 },
    currentPlanCta: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 12,
      minHeight: 44,
      paddingTop: 12,
      borderTopWidth: 1,
      borderTopColor: semanticColors.border,
    },
    currentPlanCtaText: {
      ...tokens.typography.bodyMd,
      fontSize: 14,
      color: semanticColors.accent,
      fontWeight: '600',
    },
    errorBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: semanticColors.bgPrimary,
      paddingVertical: 10,
      paddingHorizontal: 12,
      minHeight: 44, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: semanticColors.border,
      marginBottom: 12,
    },
    errorBannerText: { ...tokens.typography.bodySmall, color: semanticColors.textPrimary, fontSize: 13, flex: 1 },
    gate: { alignItems: 'center', paddingVertical: 36, paddingHorizontal: 16 },
    gateTitle: { ...tokens.typography.h2, color: semanticColors.textPrimary, marginTop: 12 },
    gateBody: {
      ...tokens.typography.bodySmall,
      fontSize: 14,
      color: semanticColors.textMuted,
      textAlign: 'center',
      marginTop: 8,
      lineHeight: 20,
    },
    cta: {
      marginTop: 20,
      backgroundColor: semanticColors.accent,
      borderRadius: tokens.radius.button, minHeight: 44, justifyContent: 'center',
      paddingHorizontal: 20,
      paddingVertical: 12,
    },
    ctaText: { ...tokens.typography.bodyMd, color: semanticColors.textOnAccent, fontSize: 14 },
    pkgCard: {
      paddingVertical: 24,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderColor: semanticColors.border,
      marginBottom: 12,
    },
    pkgHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    pkgName: { ...tokens.typography.h2, color: semanticColors.textPrimary, flex: 1 },
    pkgPrice: { ...tokens.typography.h2, fontVariant: ['tabular-nums'], color: semanticColors.textPrimary, marginTop: 6 },
    pkgDesc: { ...tokens.typography.bodySmall, fontSize: 13, color: semanticColors.textMuted, marginTop: 8, lineHeight: 18 },
    pkgFeatures: { marginTop: 10, gap: 6 },
    pkgFeatureRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    pkgFeatureText: { ...tokens.typography.bodySmall, fontSize: 13, color: semanticColors.textPrimary, flex: 1 },
    buyBtn: {
      marginTop: 14,
      backgroundColor: semanticColors.accent,
      paddingVertical: 12,
      borderRadius: tokens.radius.button, minHeight: 44, justifyContent: 'center',
      alignItems: 'center',
    },
    // Explicit disabled fill + label tokens (no parent opacity). The previous
    // opacity-on-textMuted treatment composited to ~2.05–2.24:1 for the 14px
    // semibold label; disabledBg + textOnDisabled clear AA in both modes.
    buyBtnDisabled: { backgroundColor: semanticColors.disabledBg },
    buyBtnText: { ...tokens.typography.bodyMd, color: semanticColors.textOnAccent, fontSize: 14 },
    buyBtnTextDisabled: { color: semanticColors.textOnDisabled },
    fineprint: {
      ...tokens.typography.bodySmall, fontSize: 13,
      color: semanticColors.textMuted,
      textAlign: 'center',
      marginTop: 20,
      lineHeight: 20,
    },
    supportAction: { minHeight: 44, justifyContent: 'center', alignSelf: 'center' },
    supportActionText: {
      ...tokens.typography.bodySmall, fontSize: 13,
      color: semanticColors.accentText,
      textDecorationLine: 'underline',
    },
  });
