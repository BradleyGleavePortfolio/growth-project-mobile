/**
 * PurchaseUnpackScreen — the "here's what you just got + what's coming"
 * emotional payoff moment shown right after a successful in-app purchase
 * confirm. Decacorn/Apple-grade onboarding flourish for the drip engine:
 * the buyer sees the immediate-delivered items light up and the upcoming
 * schedule laid out, with a Done CTA into the persistent Deliverables
 * timeline.
 *
 * Wiring:
 *   CheckoutReturnScreen → (on successful confirm with a purchase_id) →
 *   navigate('PurchaseUnpack', { purchaseId, packageName? }).
 *
 * Data: `clientPaymentsApi.getPurchaseDrops(purchaseId)` — same typed
 *       contract Deliverables uses (PR-13 froze it; PR-15A ships the real
 *       backend route). Receipt header (package name, amount paid,
 *       recurring next-charge) is reconciled from
 *       `clientPaymentsApi.getPurchases()` + `getPackages()` because the
 *       drops endpoint intentionally does not carry receipt fields. The
 *       amount paid is the server's first_charge_cents for the purchase
 *       (C5-S1; amount_cents of a subscription is its renewal). With
 *       clientBillingV2 on, the header is the Style C masthead (serif
 *       name, "{amount} paid", the coach's initial) and the footer is
 *       Done with a View deliverables link.
 *
 * Sections:
 *   • Receipt header — package name, amount paid, "Next charge {date}"
 *     line for recurring purchases (one_time: omitted).
 *   • Unlocked now — status='fired' (delivered immediate) drops. Tappable
 *     per the PR-13 routing table (workout → WorkoutAssignmentDetail,
 *     meal_plan → ClientDailyMealPlan, auto_message → Messages,
 *     pdf/video → non-tappable "Saved to your library").
 *   • Coming up — pending|due drops, with `upcomingCaption` for unlock
 *     timing (immediate / on_completion / on_milestone / fire_at date).
 *
 * States: loading skeleton, calm empty (nothing released),
 * error retry banner, pull-to-refresh, graceful "purchase complete /
 * deliverables coming" when the endpoint is `not_configured` (501/404 —
 * never strands the buyer if PR-15A hasn't deployed yet).
 *
 * Flag-gating: this screen is only navigable when
 * `featureFlags.deliverables` is on; the CheckoutReturnScreen guards the
 * nav. If the flag is off, the legacy "Go to home" CTA on the confirm
 * screen still ships — the unpack screen is additive.
 *
 * Reuses the shared `DropRow` + `routeForDrop` from
 * `./deliverables/dropRow.tsx` so the routing table cannot drift from
 * the persistent Deliverables screen.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  useNavigation,
  useRoute,
  type NavigationProp,
  type ParamListBase,
  type RouteProp,
} from '@react-navigation/native';

import { SkeletonScreen } from '../../ui/skeletons/Skeleton';
import { useTheme } from '../../theme/ThemeProvider';
import { radius, type SemanticTokens, type Tokens } from '../../theme/tokens';
import { Screen } from '../../ui';
import {
  clientPaymentsApi,
  type ClientCoachPackage,
  type ClientPurchase,
  type PaymentsResult,
  type ScheduledDropView,
} from '../../api/clientPaymentsApi';
import {
  DropRow,
  buyerStatusOf,
  routeForDrop,
} from './deliverables/dropRow';
import { paidAmount } from '../../lib/planTerms';
import { featureFlags } from '../../config/featureFlags';
import { CoachMark } from '../../components/purchase/PlanActiveMoment';
import { AccentRule, PrimaryButton, TextLink } from '../../ui';
import api from '../../services/api';
import { logger } from '../../utils/logger';
import { nameOrNull } from '../../utils/userName';

type PurchaseUnpackRouteParams = {
  purchaseId: string;
  /** Optional pre-fetched package name; the screen reconciles it from
   *  `getPurchases()` + `getPackages()` if the caller doesn't pass one. */
  packageName?: string;
};

interface Receipt {
  packageName: string | null;
  amountDisplay: string | null;
  recurring: boolean;
  /** Plain ISO timestamp — the renderer formats locally. */
  nextChargeAt: string | null;
}

function buildReceipt(
  purchaseId: string,
  purchases: ClientPurchase[],
  packages: ClientCoachPackage[],
  packageNameOverride: string | null,
): Receipt {
  const purchase = purchases.find((p) => p.id === purchaseId) ?? null;
  const pkg = purchase
    ? packages.find((p) => p.id === purchase.package_id) ?? null
    : null;
  const packageName = packageNameOverride ?? pkg?.name ?? null;
  // "{amount} paid" is what the server says THIS purchase's checkout charged
  // (first_charge_cents), never the package's price or a subscription's
  // renewal. Unknown, not in force, or a trial that has charged nothing: none.
  const amountDisplay = purchase ? paidAmount(purchase) : null;
  // `interval` on the CoachPackage is the source of truth for recurring vs
  // one_time (the purchase row carries the period_end but not the type).
  const recurring = !!pkg && pkg.type === 'recurring';
  const nextChargeAt =
    recurring && purchase && !purchase.cancel_at_period_end
      ? purchase.current_period_end
      : null;
  return { packageName, amountDisplay, recurring, nextChargeAt };
}

/**
 * Format the recurring-next-charge ISO timestamp into a short locale
 * date ("Jun 29" same year, "Jun 29, 2027" cross-year).
 *
 * PR-15B audit P3-3 — accepts an optional `nowMs` so the year
 * comparison is deterministic in tests. Defaults to `Date.now()` in
 * production. The same-year-omit-year behaviour mirrors PR-13's
 * `formatDeliveredAt` so the two screens read consistently.
 */
function formatChargeDate(iso: string | null, nowMs: number = Date.now()): string | null {
  if (!iso) return null;
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return null;
  const d = new Date(ts);
  const sameYear = d.getFullYear() === new Date(nowMs).getFullYear();
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: sameYear ? undefined : 'numeric',
  });
}

interface PurchaseUnpackContentProps {
  coachName: string | null;
  dropsResult: PaymentsResult<ScheduledDropView[]>;
  receipt: Receipt;
  refreshing: boolean;
  onRefresh: () => void;
  onRetry: () => void;
  onOpenDrop: (drop: ScheduledDropView) => void;
  onDone: () => void;
  onGoToDeliverables: () => void;
  styles: ReturnType<typeof makeStyles>;
  semanticColors: SemanticTokens;
  tokens: Tokens;
}

function PurchaseUnpackContent({
  coachName,
  dropsResult,
  receipt,
  refreshing,
  onRefresh,
  onRetry,
  onOpenDrop,
  onDone,
  onGoToDeliverables,
  styles,
  semanticColors,
  tokens,
}: PurchaseUnpackContentProps) {
  const visible = useMemo(() => {
    if (!dropsResult.ok)
      return { unlocked: [] as ScheduledDropView[], coming: [] as ScheduledDropView[] };
    const unlocked: ScheduledDropView[] = [];
    const coming: ScheduledDropView[] = [];
    for (const drop of dropsResult.data) {
      const status = buyerStatusOf(drop);
      if (status === 'delivered') unlocked.push(drop);
      else if (status === 'upcoming') coming.push(drop);
    }
    unlocked.sort((a, b) => {
      const ta = a.fired_at ? Date.parse(a.fired_at) : 0;
      const tb = b.fired_at ? Date.parse(b.fired_at) : 0;
      return tb - ta;
    });
    coming.sort((a, b) => {
      const ta = a.fire_at ? Date.parse(a.fire_at) : Number.POSITIVE_INFINITY;
      const tb = b.fire_at ? Date.parse(b.fire_at) : Number.POSITIVE_INFINITY;
      return ta - tb;
    });
    return { unlocked, coming };
  }, [dropsResult]);

  // ─── Receipt header ──────────────────────────────────────────────────
  const ReceiptHeader = featureFlags.clientBillingV2 ? (
    <View testID="purchase-unpack-receipt">
      <View style={styles.mastRow}>
        <View style={styles.mastText}>
          {receipt.packageName ? (
            <Text style={styles.mastName} accessibilityRole="header">
              {receipt.packageName}
            </Text>
          ) : null}
          {receipt.amountDisplay ? (
            <Text style={styles.mastPaid}>{receipt.amountDisplay} paid</Text>
          ) : null}
        </View>
        <CoachMark name={coachName} size={44} />
      </View>
      <AccentRule />
    </View>
  ) : (
    <View style={styles.receiptCard} testID="purchase-unpack-receipt">
      <View style={styles.celebrateRow}>
        <Ionicons name="checkmark-circle" size={28} color={tokens.colors.forest} />
        <Text style={styles.celebrateText}>You&apos;re in</Text>
      </View>
      {receipt.packageName ? (
        <Text style={styles.packageName}>{receipt.packageName}</Text>
      ) : null}
      {receipt.amountDisplay ? (
        <Text style={styles.amount}>{receipt.amountDisplay} paid</Text>
      ) : null}
      {receipt.recurring && receipt.nextChargeAt ? (
        <Text
          style={styles.nextCharge}
          testID="purchase-unpack-next-charge"
          accessibilityLabel={`Next charge ${formatChargeDate(receipt.nextChargeAt) ?? ''}`}
        >
          Next charge {formatChargeDate(receipt.nextChargeAt)}
        </Text>
      ) : null}
    </View>
  );

  // ─── States: graceful + error ────────────────────────────────────────
  if (!dropsResult.ok && dropsResult.reason === 'not_configured') {
    // 404/501 — PR-15A hasn't deployed yet OR coach hasn't enabled
    // deliverables. NEVER strand the buyer with an error banner; the
    // purchase was successful, surface that calmly.
    return (
      <Screen
        edges={['top']}
        testID="purchase-unpack-not-configured"
        contentStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={semanticColors.accent}
          />
        }
      >
        {ReceiptHeader}
        <View style={styles.empty}>
          <Ionicons name="cube-outline" size={36} color={semanticColors.textMuted} />
          <Text style={styles.emptyTitle}>Purchase complete</Text>
          <Text style={styles.emptyBody}>
            Items appear in Deliverables when they are released.
          </Text>
        </View>
        <View style={styles.footerCtas}>
          <TouchableOpacity
            style={styles.ctaPrimary}
            onPress={onDone}
            accessibilityRole="button"
            testID="purchase-unpack-done"
          >
            <Text style={styles.ctaPrimaryText}>Done</Text>
          </TouchableOpacity>
        </View>
      </Screen>
    );
  }

  if (!dropsResult.ok) {
    return (
      <Screen
        edges={['top']}
        testID="purchase-unpack-error"
        contentStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={semanticColors.accent}
          />
        }
      >
        {ReceiptHeader}
        <View style={styles.empty}>
          <Ionicons name="alert-circle-outline" size={36} color={tokens.colors.error} />
          <Text style={styles.emptyTitle}>What is included did not load</Text>
          <Text style={styles.emptyBody}>
            Your purchase went through. Check your connection and try again,
            or open Deliverables from your packages screen later.
          </Text>
          <TouchableOpacity
            style={styles.retryBtn}
            onPress={onRetry}
            accessibilityRole="button"
            accessibilityLabel="Retry loading what's included"
            testID="purchase-unpack-retry"
          >
            <Text style={styles.retryBtnText}>Retry</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.footerCtas}>
          <TouchableOpacity
            style={styles.ctaSecondary}
            onPress={onDone}
            accessibilityRole="button"
            testID="purchase-unpack-done"
          >
            <Text style={styles.ctaSecondaryText}>Done</Text>
          </TouchableOpacity>
        </View>
      </Screen>
    );
  }

  // ─── Empty (no buyer-visible drops yet) ──────────────────────────────
  if (visible.unlocked.length === 0 && visible.coming.length === 0) {
    return (
      <Screen
        edges={['top']}
        testID="purchase-unpack-empty"
        contentStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={semanticColors.accent}
          />
        }
      >
        {ReceiptHeader}
        <View style={styles.empty}>
          <Ionicons name="hourglass-outline" size={36} color={semanticColors.textMuted} />
          <Text style={styles.emptyTitle}>Nothing released yet.</Text>
          <Text style={styles.emptyBody}>
            {coachName ? `Items appear here when ${coachName} releases them.` : 'Items appear here when they are released.'}
          </Text>
        </View>
        <View style={styles.footerCtas}>
          <TouchableOpacity
            style={styles.ctaPrimary}
            onPress={onDone}
            accessibilityRole="button"
            testID="purchase-unpack-done"
          >
            <Text style={styles.ctaPrimaryText}>Done</Text>
          </TouchableOpacity>
        </View>
      </Screen>
    );
  }

  // ─── Healthy: unlocked + coming sections ─────────────────────────────
  return (
    <Screen
      edges={['top']}
      testID="purchase-unpack-list"
      contentStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor={semanticColors.accent}
        />
      }
    >
      {ReceiptHeader}

      {visible.unlocked.length > 0 ? (
        <>
          <Text style={styles.sectionTitle}>Ready now</Text>
          <Text style={styles.sectionSub}>
            Ready to use. Tap to open.
          </Text>
          {visible.unlocked.map((drop) => (
            <DropRow
              key={drop.id}
              drop={drop}
              variant="delivered"
              onPress={onOpenDrop}
            />
          ))}
        </>
      ) : null}

      {visible.coming.length > 0 ? (
        <>
          <Text style={styles.sectionTitle}>Coming up</Text>
          <Text style={styles.sectionSub}>
            Released on a schedule your coach set.
          </Text>
          {visible.coming.map((drop) => (
            <DropRow
              key={drop.id}
              drop={drop}
              variant="upcoming"
              onPress={onOpenDrop}
            />
          ))}
        </>
      ) : null}

      {featureFlags.clientBillingV2 ? (
        <View style={styles.footerV2}>
          <PrimaryButton label="Done" onPress={onDone} testID="purchase-unpack-done" />
          <TextLink
            label="View deliverables"
            onPress={onGoToDeliverables}
            testID="purchase-unpack-go-to-deliverables"
          />
        </View>
      ) : (
      <View style={styles.footerCtas}>
        <TouchableOpacity
          style={styles.ctaSecondary}
          onPress={onGoToDeliverables}
          accessibilityRole="button"
          testID="purchase-unpack-go-to-deliverables"
        >
          <Text style={styles.ctaSecondaryText}>View deliverables</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.ctaPrimary}
          onPress={onDone}
          accessibilityRole="button"
          testID="purchase-unpack-done"
        >
          <Text style={styles.ctaPrimaryText}>Done</Text>
        </TouchableOpacity>
      </View>
      )}
    </Screen>
  );
}

export default function PurchaseUnpackScreen() {
  const { semanticColors, tokens } = useTheme();
  const styles = useMemo(() => makeStyles(semanticColors, tokens), [semanticColors, tokens]);
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const route = useRoute<
    RouteProp<Record<string, PurchaseUnpackRouteParams>, string>
  >();
  const { purchaseId, packageName: packageNameParam } = route.params ?? {
    purchaseId: '',
  };

  const [dropsResult, setDropsResult] = useState<
    PaymentsResult<ScheduledDropView[]> | null
  >(null);
  const [receipt, setReceipt] = useState<Receipt>({
    packageName: packageNameParam ?? null,
    amountDisplay: null,
    recurring: false,
    nextChargeAt: null,
  });
  const [refreshing, setRefreshing] = useState(false);
  const [coachName, setCoachName] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    api.get<{ name?: string }>('/v1/clients/me/coach').then((res) => {
      if (alive) setCoachName(nameOrNull(res.data.name));
    }).catch(() => { logger.warn('PurchaseUnpackScreen', 'Coach name did not load'); });
    return () => { alive = false; };
  }, []);

  // PR-15B audit P3-2 — cancel-safe load. A fast back-out (the buyer
  // taps "Done" or swipes back before the three parallel fetches
  // settle) must not setState on an unmounted component. We thread a
  // shared `isAliveRef` from the mounting useEffect so both the
  // initial load and the pull-to-refresh path bail out cleanly.
  const isAliveRef = React.useRef(true);
  const load = useCallback(
    async (isAlive: () => boolean) => {
      if (!purchaseId) {
        if (isAlive()) setDropsResult({ ok: true, data: [] });
        return;
      }
      // Drops + receipt fetched in parallel — the receipt header
      // should render even if the drops request lags, but they're
      // typically both fast. Receipt failures degrade silently (the
      // header just hides the optional rows); drops failures show the
      // error banner.
      const [drops, purchases, packages] = await Promise.all([
        clientPaymentsApi.getPurchaseDrops(purchaseId),
        clientPaymentsApi.getPurchases(),
        clientPaymentsApi.getPackages(),
      ]);
      if (!isAlive()) return;
      setDropsResult(drops);
      setReceipt(
        buildReceipt(
          purchaseId,
          purchases.ok ? purchases.data : [],
          packages.ok ? packages.data : [],
          packageNameParam ?? null,
        ),
      );
    },
    [purchaseId, packageNameParam],
  );

  useEffect(() => {
    isAliveRef.current = true;
    void load(() => isAliveRef.current);
    return () => {
      isAliveRef.current = false;
    };
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load(() => isAliveRef.current);
    if (isAliveRef.current) setRefreshing(false);
  }, [load]);

  const onOpenDrop = useCallback(
    (drop: ScheduledDropView) => routeForDrop(drop, navigation),
    [navigation],
  );

  const onDone = useCallback(() => {
    // Done returns the buyer to the app home — they can re-open the
    // unpack moment via the Deliverables timeline if needed (it persists).
    const parent = navigation.getParent?.();
    if (parent?.navigate) {
      (parent as unknown as { navigate: (n: string) => void }).navigate('Home');
    } else {
      (navigation as unknown as { navigate: (n: string) => void }).navigate(
        'Home',
      );
    }
  }, [navigation]);

  const onGoToDeliverables = useCallback(() => {
    (
      navigation as unknown as {
        navigate: (n: string, p: { purchaseId: string; packageName?: string }) => void;
      }
    ).navigate('Deliverables', {
      purchaseId,
      packageName: receipt.packageName ?? undefined,
    });
  }, [navigation, purchaseId, receipt.packageName]);

  if (!dropsResult) {
    return <SkeletonScreen count={6} testID="purchase-unpack-skeleton" />;
  }

  return (
    <PurchaseUnpackContent
      coachName={coachName}
      dropsResult={dropsResult}
      receipt={receipt}
      refreshing={refreshing}
      onRefresh={onRefresh}
      onRetry={() => void load(() => isAliveRef.current)}
      onOpenDrop={onOpenDrop}
      onDone={onDone}
      onGoToDeliverables={onGoToDeliverables}
      styles={styles}
      semanticColors={semanticColors} tokens={tokens}
    />
  );
}

// Pure-helper test surface.
export const __test = {
  buildReceipt,
  formatChargeDate,
};

const makeStyles = (semanticColors: SemanticTokens, tokens: Tokens) =>
  StyleSheet.create({
    // Screen owns the inset top (insets.top + 12) and the page colour.
    content: { paddingHorizontal: 24, paddingBottom: 40 },
    receiptCard: {
      backgroundColor: semanticColors.bgSurface,
      borderRadius: radius.card,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: semanticColors.border,
      padding: 16,
      marginBottom: 20,
    },
    celebrateRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginBottom: 8,
    },
    celebrateText: {
      ...tokens.typography.h2,
      color: semanticColors.textPrimary,
    },
    packageName: {
      ...tokens.typography.bodyMd,
      color: semanticColors.textPrimary,
      marginTop: 2,
    },
    amount: {
      fontSize: 14,
      color: semanticColors.textMuted,
      marginTop: 4,
    },
    nextCharge: {
      fontSize: 13,
      color: semanticColors.textMuted,
      marginTop: 4,
    },
    sectionTitle: {
      ...tokens.typography.eyebrow,
      color: semanticColors.textMuted,
      marginTop: 18,
      marginBottom: 4,
    },
    sectionSub: {
      fontSize: 12,
      color: semanticColors.textMuted,
      marginBottom: 8,
    },
    empty: { alignItems: 'center', paddingVertical: 36, paddingHorizontal: 12 },
    emptyTitle: {
      ...tokens.typography.h3,
      color: semanticColors.textPrimary,
      marginTop: 12,
      textAlign: 'center',
    },
    emptyBody: {
      fontSize: 14,
      color: semanticColors.textMuted,
      textAlign: 'center',
      marginTop: 8,
      lineHeight: 20,
    },
    retryBtn: {
      marginTop: 18,
      backgroundColor: semanticColors.accent,
      paddingHorizontal: 20,
      paddingVertical: 10,
      minHeight: 44,
      justifyContent: 'center',
      borderRadius: radius.button,
    },
    retryBtnText: { ...tokens.typography.bodyMd, color: semanticColors.textOnAccent, fontSize: 14 },
    footerCtas: {
      flexDirection: 'row',
      gap: 10,
      marginTop: 28,
    },
    // C5 Style C (clientBillingV2): masthead and footer.
    mastRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
    mastText: { flex: 1 },
    mastName: { ...tokens.typography.h1, color: semanticColors.textPrimary },
    mastPaid: {
      ...tokens.typography.body,
      color: semanticColors.textMuted,
      fontVariant: ['tabular-nums'],
      marginTop: 2,
    },
    footerV2: { marginTop: 28, gap: 8, alignItems: 'center' },
    ctaPrimary: {
      flex: 1,
      backgroundColor: semanticColors.accent,
      paddingVertical: 14,
      minHeight: 54,
      justifyContent: 'center',
      borderRadius: radius.button,
      alignItems: 'center',
    },
    ctaPrimaryText: {
      ...tokens.typography.bodyMd,
      color: semanticColors.textOnAccent,
      fontSize: 15,
    },
    ctaSecondary: {
      flex: 1,
      borderWidth: 1,
      borderColor: semanticColors.border,
      paddingVertical: 14,
      minHeight: 54,
      justifyContent: 'center',
      borderRadius: radius.button,
      alignItems: 'center',
      backgroundColor: semanticColors.bgSurface,
    },
    ctaSecondaryText: {
      ...tokens.typography.bodyMd,
      color: semanticColors.textPrimary,
      fontSize: 15,
    },
  });
