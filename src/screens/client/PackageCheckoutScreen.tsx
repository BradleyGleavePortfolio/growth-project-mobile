/**
 * PackageCheckoutScreen — client-facing landing page for a coach's package
 * share link (`tgp://p/:token`). Renders the offering and its terms, then
 * sells it through the shared purchase flow (src/hooks/usePackagePurchase.ts)
 * in the native, TGP-themed Stripe PaymentSheet (OR-113-1: no hosted
 * Checkout, no in-app browser):
 *   renewing -> POST /v1/checkout/subscription-intent -> PaymentSheet
 *               (payment, or setup for a trial) -> "Confirming your plan"
 *   one-time -> POST /v1/checkout/payment-intent -> PaymentSheet
 *   $0       -> POST /v1/packages/:id/claim-free
 *
 * The checkout routes sell only the signed-in client's own coach's packages;
 * a share link from another coach answers PACKAGE_NOT_FOUND, shown with its
 * own copy (see the B-RECUR-MOB report, CONTRACT GAP).
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { oneToOneCoachingLabel } from '../../config/purchaseSurfaces';
import { Ionicons } from '@expo/vector-icons';
// Filing basis: Guideline 3.1.3(d). A client package is real-time 1:1
// coaching with an individual coach, so it may be paid outside IAP. The
// transport (here the native PaymentSheet) confers NO exemption by itself.
import type { NavigationProp, ParamListBase, RouteProp } from '@react-navigation/native';

import { publicPackagesApi, PublicPackageView } from '../../api/packagesApi';
import { clientPaymentsApi, type ClientPurchase } from '../../api/clientPaymentsApi';
import { errorCode, errorStatus } from '../../types/common';
import { isValidPackageShareToken } from '../../utils/packageShare';
import { mediumTap } from '../../utils/haptics';
import { useEntitlement } from '../../entitlements/EntitlementProvider';
import { usePackagePurchase } from '../../hooks/usePackagePurchase';
import { asksToBuy, purchaseAtRest, useFreshRead } from '../../hooks/useFreshRead';
import { usePaymentSheetAppearance } from '../../components/purchase/usePaymentSheetAppearance';
import PlanTermsBlock from '../../components/purchase/PlanTermsBlock';
import PurchaseFeedback, { styleCSuccess } from '../../components/purchase/PurchaseFeedback';
import { PlanActiveBar, usePlanMoment } from '../../components/purchase/PlanActiveMoment';
import { SupportEmailFallback, useSupportEmail } from '../../components/support/SupportEmailFallback';
import { PACKAGE_PAYMENT_COPY } from '../../lib/packagePayment';
import { isCurrentPlan, planTerms, purchasableFromPublicPackage, sameTerms } from '../../lib/planTerms';
import { track } from '../../lib/analytics';
import { useTheme } from '../../theme/ThemeProvider';
import { layout, radius, type SemanticTokens, type Tokens } from '../../theme/tokens';
import { Screen, type ScreenEdge } from '../../ui';
import { ForestStatusBar } from '../../components/StatusBarBand';
import { nameOrNull } from '../../utils/userName';

// Presented as a modal: on iOS a page sheet that already starts below the
// status bar, so only Android (full-screen, edge-to-edge) takes the top inset.
const MODAL_EDGES: readonly ScreenEdge[] = Platform.OS === 'ios' ? [] : ['top'];
import PackageDetailSurface, {
  type PackageDetailViewModel,
} from './packageDetail/PackageDetailSurface';

type ParamList = {
  PackageCheckout: { shareToken: string };
};

interface Props {
  navigation: NavigationProp<ParamListBase>;
  route: RouteProp<ParamList, 'PackageCheckout'>;
}

/** An email address saved as the coach's name is no name: the page then says "your coach". */
const withRealName = (p: PublicPackageView): PublicPackageView =>
  p?.coach && !nameOrNull(p.coach.displayName) ? { ...p, coach: { ...p.coach, displayName: '' } } : p;

// Adapt the public buyer model into the shared surface's normalized shape.
function toDetailViewModel(p: PublicPackageView): PackageDetailViewModel {
  return {
    id: p.id,
    title: p.title,
    description: p.description,
    priceCents: p.priceCents,
    currency: p.currency,
    billingInterval: p.billingInterval,
    intervalCount: p.intervalCount,
    trialDays: p.trialDays,
    features: p.features,
    coach: { displayName: p.coach.displayName, bio: p.coach.bio },
  };
}

interface LoadError {
  title: string;
  body: string;
  /** The server answered that this link sells nothing now, so there is no plan to keep on the page. */
  gone?: boolean;
  /** Something can be done about it, so the way out is a mail to support. */
  support?: boolean;
}

function loadErrorOf(err: unknown): LoadError {
  const httpCode = errorStatus(err);
  // Also a 404 (backend storefront.service.ts): the link is good, its coach cannot take payments yet.
  if (errorCode(err) === 'PACKAGE_UNAVAILABLE') {
    return { title: 'Not available yet', body: PACKAGE_PAYMENT_COPY.coachNotConnected, gone: true, support: true };
  }
  if (httpCode === 404) {
    return {
      title: 'Link not found',
      body: 'This package link has expired or been removed. Ask your coach for an updated link.',
      gone: true,
    };
  }
  if (errorCode(err) === 'PACKAGES_NOT_CONFIGURED') {
    return {
      title: 'Not available yet',
      body: 'Coach plans are not switched on for this app yet. Message the coach who shared the link.',
      gone: true,
    };
  }
  if (httpCode === undefined) {
    return {
      title: 'You are offline',
      body: 'This plan could not load because the phone is offline. Check your connection, then choose Try again.',
    };
  }
  return NOT_LOADED;
}
const NOT_LOADED: LoadError = {
  title: 'Could not load this plan',
  body: 'This plan did not load. Choose Try again in a minute, or message the coach who shared the link.',
};

export default function PackageCheckoutScreen({ navigation, route }: Props) {
  const { semanticColors, tokens } = useTheme();
  const styles = useMemo(() => makeStyles(semanticColors, tokens), [semanticColors, tokens]);
  const { shareToken } = route.params;
  const [pkg, setPkg] = useState<PublicPackageView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<LoadError | null>(null);
  // PLANS-REREAD-M: the client's purchases, once a notice or a return to the front has read them.
  const [purchases, setPurchases] = useState<ClientPurchase[]>([]);
  const [rereadError, setRereadError] = useState<LoadError>(NOT_LOADED);
  const { refreshEntitlement } = useEntitlement();
  const { appearance, colorScheme } = usePaymentSheetAppearance();

  const supportEmail = useSupportEmail(PACKAGE_PAYMENT_COPY.supportSubject(null));

  const load = useCallback(async () => {
    setError(null);
    setLoading(true);
    // Defense-in-depth: a missing/null shareToken should never reach the API.
    // The backend share-token endpoint is a Wave 4 dependency (not yet
    // shipped), so the only valid path here today is a fully-formed token
    // that the validator accepts. Anything else gets a clear "not yet active"
    // message instead of a silent 404.
    if (shareToken == null || shareToken === '') {
      setError({
        title: 'This link is not yet active',
        body: 'This coach package link is not active yet. Ask your coach for an updated link.',
      });
      setLoading(false);
      return;
    }
    if (!isValidPackageShareToken(shareToken)) {
      setError({
        title: 'Link not valid',
        body: 'This link is not valid. Ask your coach for an updated link.',
      });
      setLoading(false);
      return;
    }
    try {
      const res = await publicPackagesApi.getByShareToken(shareToken);
      setPkg(withRealName(res.data));
    } catch (err) {
      setError(loadErrorOf(err));
    } finally {
      setLoading(false);
    }
  }, [shareToken]);

  useEffect(() => {
    track('package_checkout_opened', { share_token: shareToken });
    load();
  }, [load, shareToken]);

  // PLANS-REREAD-M: the plan and the client's purchases again. A failed read keeps the plan and the notice
  // that are drawn. PLANS-REREAD-2-M: the plan each time, so a tap that waited goes on at the price shown.
  const askAgain = useCallback(
    async () => {
      const [bought, plan] = await Promise.all([
        clientPaymentsApi.getPurchases(),
        publicPackagesApi.getByShareToken(shareToken).then(
          (res) => ({ pkg: withRealName(res.data), error: null }),
          (err: unknown) => ({ pkg: null, error: loadErrorOf(err) }),
        ),
      ]);
      return {
        good: bought.ok && (!plan.error || !!plan.error.gone),
        show: () => {
          if (bought.ok) setPurchases(bought.data);
          if (plan.pkg) setPkg(plan.pkg);
          if (plan.error?.gone) setError(plan.error);
          setRereadError(plan.error ?? NOT_LOADED);
        },
      };
    },
    [shareToken],
  );
  const canRead = useRef<() => boolean>(() => false);
  const { read, mayBuy, sayYes, held, failed, reading } = useFreshRead(askAgain, {
    canRead: () => canRead.current(),
    goOn: (was) => {
      if (!sellable || bought || navigation.isFocused?.() === false) return;
      if (sameTerms(sellable, was)) handlePay();
      else purchase.askNewTerms(was, sellable);
    },
    onAccountChange: () => setPurchases([]),
  });

  const purchase = usePackagePurchase({
    surface: 'share_link',
    shareToken,
    appearance,
    colorScheme,
    onEntitled: () => {
      void refreshEntitlement().catch(() => false);
    },
    onReloadNeeded: () => {
      void read('notice');
    },
  });
  canRead.current = () => !!pkg && !loading && !error && purchaseAtRest(purchase);
  const bought = !!pkg && isCurrentPlan(purchases, pkg.id);
  // The closed checkout's package is a current plan now, so "choose the plan again" is done.
  const { clearNotice } = purchase;
  const boughtMeanwhile = bought && asksToBuy(purchase);
  useEffect(() => {
    if (boughtMeanwhile) clearNotice();
  }, [boughtMeanwhile, clearNotice]);
  const sellable = useMemo(() => (pkg ? purchasableFromPublicPackage(pkg) : null), [pkg]);

  const handlePay = useCallback(() => {
    if (!sellable || !mayBuy(sellable)) return;
    mediumTap();
    track('package_checkout_started', {
      share_token: shareToken,
      sale: sellable.renewing ? 'subscription' : 'one_time',
    });
    void purchase.start(sellable);
  }, [purchase, sellable, shareToken, mayBuy]);

  const leave = useCallback(() => {
    purchase.reset();
    void read('notice'); // Back can lead here again: what was just paid is not for sale
    // Membership plans (same More stack): the new plan shows there.
    navigation.navigate('ClientPackages');
  }, [navigation, purchase, read]);

  // C5 Style C: close this sheet onto Membership plans, then open what the
  // purchase unlocks above it (Back lands on the list with the new plan).
  const seeUnlocks = useCallback(
    (purchaseId: string) => {
      leave();
      navigation.navigate('PurchaseUnpack', { purchaseId, packageName: pkg?.title });
    },
    [leave, navigation, pkg?.title],
  );

  const phase = purchase.state.phase;
  const hidePay =
    phase === 'success' ||
    phase === 'confirm_slow' ||
    phase === 'confirmed_pending' ||
    purchase.state.priceChange !== null;
  // LS-914R2 B2: the success actions sit in a pinned bar under the detail (C5).
  const successShown = pkg ? styleCSuccess(purchase) : null;
  const moment = usePlanMoment(successShown);

  // FR-1TO1 (LS B2): with the package shown, the bar joins the C5 Style C deep-forest masthead below.
  const onMast = !!pkg && !loading && !error;
  const barInk = onMast ? semanticColors.textOnAccent : semanticColors.textPrimary;
  // Where the page takes the top inset (MODAL_EDGES), the green bar reaches up to the strip behind the clock, green too.
  const underClock = onMast && Platform.OS !== 'ios';
  return (
    <Screen edges={MODAL_EDGES} scroll={false} contentStyle={styles.bare}>
      {underClock ? <ForestStatusBar /> : null}
      <View style={[styles.topBar, onMast && { backgroundColor: semanticColors.surface.masthead }, underClock && styles.underClock]}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={styles.backBtn}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="close" size={24} color={barInk} />
        </TouchableOpacity>
        <Text style={[styles.topTitle, { color: barInk }]} testID="package-checkout-title">
          {oneToOneCoachingLabel(pkg?.coach?.displayName)}
        </Text>
        <View style={styles.backBtn} />
      </View>

      {loading ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator color={semanticColors.accent} />
        </View>
      ) : error ? (
        <View style={styles.errorWrap}>
          <Ionicons name="alert-circle-outline" size={32} color={semanticColors.textMuted} />
          <Text style={styles.errorTitle}>{error.title}</Text>
          <Text style={styles.errorBody}>{error.body}</Text>
          <TouchableOpacity style={styles.retryBtn} onPress={() => void load()} accessibilityRole="button">
            <Text style={styles.retryText}>Try again</Text>
          </TouchableOpacity>
          {error.support ? (
            <>
              <TouchableOpacity style={styles.supportBtn} onPress={() => void supportEmail.open()} accessibilityRole="button">
                <Text style={styles.supportText}>{PACKAGE_PAYMENT_COPY.supportAction}</Text>
              </TouchableOpacity>
              <SupportEmailFallback handle={supportEmail} textStyle={styles.errorBody} linkColor={semanticColors.accentText} />
            </>
          ) : null}
        </View>
      ) : pkg ? (
        <PackageDetailSurface
          package={toDetailViewModel(pkg)}
          mode="buyer"
          onPay={handlePay}
          paying={purchase.busy || reading}
          payOff={held}
          currentPlan={bought}
          payLabel={sellable ? planTerms(sellable).cta : undefined}
          hidePay={hidePay || !sellable}
          purchaseSlot={
            <>
              {sellable && !hidePay && !bought ? <PlanTermsBlock pkg={sellable} /> : null}
              <PurchaseFeedback
                purchase={purchase}
                onContinue={leave}
                onOpenPlan={leave}
                onSayYes={sayYes}
                onSeeUnlocks={seeUnlocks}
                moment={successShown ? moment : undefined}
              />
              {failed ? (
                <View style={styles.reread}>
                  <Text style={styles.errorBody}>{rereadError.body}</Text>
                  <TouchableOpacity style={styles.retryBtn} onPress={() => void read('page')}
                    accessibilityRole="button" testID="share-reread-retry">
                    <Text style={styles.retryText}>Try again</Text>
                  </TouchableOpacity>
                </View>
              ) : null}
            </>
          }
        />
      ) : null}
      {successShown ? (
        <PlanActiveBar moment={moment} onContinue={leave} onSeeUnlocks={seeUnlocks} />
      ) : null}
    </Screen>
  );
}

const makeStyles = (semanticColors: SemanticTokens, tokens: Tokens) =>
  StyleSheet.create({
    bare: { paddingHorizontal: 0, paddingBottom: 0 },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingTop: Platform.OS === 'ios' ? 12 : 0,
      paddingBottom: 12,
    },
    underClock: { marginTop: -layout.statusBarGap, paddingTop: layout.statusBarGap }, // over Screen's own gap
    backBtn: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
    topTitle: {
      fontFamily: tokens.typography.eyebrow.fontFamily,
      fontSize: 13,
      fontWeight: '500',
      color: semanticColors.textPrimary,
    },
    loadingWrap: { paddingVertical: 60, alignItems: 'center' },
    errorWrap: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: 32,
      gap: 12,
    },
    errorTitle: {
      fontFamily: tokens.typography.h3.fontFamily,
      fontSize: 18,
      fontWeight: '500',
      color: semanticColors.textPrimary,
      textAlign: 'center',
    },
    errorBody: {
      ...tokens.typography.bodySmall,
      fontSize: 13,
      color: semanticColors.textMuted,
      textAlign: 'center',
      lineHeight: 18,
    },
    reread: { alignItems: 'center', marginBottom: 16 },
    retryBtn: {
      marginTop: 8,
      paddingHorizontal: 18,
      paddingVertical: 10,
      borderRadius: radius.button,
      borderWidth: 1,
      borderColor: semanticColors.accent,
      minHeight: 44, justifyContent: 'center', backgroundColor: semanticColors.accent,
    },
    retryText: { ...tokens.typography.bodyMd, color: semanticColors.textOnAccent, fontSize: 14 },
    supportBtn: { minHeight: 44, justifyContent: 'center' },
    supportText: { ...tokens.typography.bodyMd, color: semanticColors.accentText, fontSize: 14, textDecorationLine: 'underline' },
  });
