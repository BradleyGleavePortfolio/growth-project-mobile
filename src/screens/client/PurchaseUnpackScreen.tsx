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
 *       clientBillingV2 on, the page is MOCK-C5 C_unlocks (EDGES-C-M): the
 *       green masthead (serif name, "{amount} paid", the coach's initial,
 *       Back) and a pinned footer, Done with a View deliverables link.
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
  useWindowDimensions,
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
import { StyleCLoadingLines } from '../../ui/layout/StyleCPage';
import { useTheme } from '../../theme/ThemeProvider';
import { radius, type SemanticTokens, type Tokens } from '../../theme/tokens';
import { Screen } from '../../ui';
import { useInSight } from '../../ui/layout/useInSight';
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
  nothingListed,
  routeForDrop,
} from './deliverables/dropRow';
import { paidAmount } from '../../lib/planTerms';
import { featureFlags } from '../../config/featureFlags';
import { EdgeMasthead, edgeInk } from '../../components/EdgeMasthead';
import { EdgeSeal } from '../../components/ForestEdgePage';
import { PrimaryButton, TextLink } from '../../ui';
import { COACH_PENDING } from './packageDetail/ClientPlanPresentation';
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

/** After Retry's answer the page takes no press that leaves it for this long: a second tap meant for Retry is lost. */
const RETRY_REST_MS = 1000;

interface PurchaseUnpackContentProps {
  coachName: string | null;
  dropsResult: PaymentsResult<ScheduledDropView[]>;
  receipt: Receipt;
  refreshing: boolean;
  onRefresh: () => void;
  onRetry: () => Promise<void>;
  onOpenDrop: (drop: ScheduledDropView) => void;
  onDone: () => void;
  onGoToDeliverables: () => void;
  onBack?: () => void;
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
  onOpenDrop: openDrop,
  onDone,
  onGoToDeliverables,
  onBack,
  styles,
  semanticColors,
  tokens,
}: PurchaseUnpackContentProps) {
  const v2 = featureFlags.clientBillingV2;
  // 'asks' while Retry runs, 'rests' when its answer has only just come: the button that was pressed stays busy in both.
  const [retry, setRetry] = useState<'asks' | 'rests' | null>(null);
  useEffect(() => {
    const timer = retry === 'rests' ? setTimeout(() => setRetry(null), RETRY_REST_MS) : undefined;
    return () => clearTimeout(timer);
  }, [retry]);
  const held = retry !== null;
  const onOpenDrop = (drop: ScheduledDropView) => { if (!held) openDrop(drop); };
  const askAgain = () => { setRetry('asks'); void onRetry().finally(() => setRetry('rests')); };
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

  // The buttons are pinned; with little room, in points of the reader's own text size, they follow the page. A note must
  // be in sight (useInSight): where it does not end over the buttons its mark makes way, then the buttons follow it.
  const { height, fontScale } = useWindowDimensions();
  const roomy = height / Math.max(1, fontScale || 1) >= 600;
  const note = !dropsResult.ok ? dropsResult.reason : visible.unlocked.length + visible.coming.length === 0 ? 'empty' : null;
  const { step, page: box, screen, mark } = useInSight(v2 ? note : null, 0, roomy ? 2 : 1, 2);
  const pinned = roomy && step < 2;
  const seal = (icon: React.ComponentProps<typeof EdgeSeal>['icon']) => (step ? null : <EdgeSeal icon={icon} />);

  // ─── Receipt header ──────────────────────────────────────────────────
  const ReceiptHeader = v2 ? null : (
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

  // One page for every state. clientBillingV2: the green masthead over the paper, `actions` pinned under a hairline
  // (C_unlocks); with it off `actions` is left out and each state keeps its own row of buttons.
  // Each state is a page of its own (key), so it opens at its top.
  const page = (testID: string, words: string, actions: React.ReactNode, body: React.ReactNode) => (
    <View key={testID} style={styles.fill} {...box}>
      <Screen
        {...screen}
        edges={v2 ? [] : ['top']}
        testID={testID}
        contentStyle={styles.content}
        centerContent={v2 && testID !== 'purchase-unpack-list'} // a note stands in the middle of the paper
        header={v2 ? <UnpackMasthead receipt={receipt} words={words} coachName={coachName} onBack={onBack} /> : undefined}
        keyboardAware={!v2}
        footer={v2 && pinned ? <><View style={styles.footerLine} />{actions}</> : undefined}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={semanticColors.accent}
          />
        }
      >
        {body}
        {v2 && !pinned ? <View style={styles.flowing}>{actions}</View> : null}
      </Screen>
    </View>
  );
  const done = <PrimaryButton label="Done" loading={held} onPress={onDone} testID="purchase-unpack-done" />;
  // With nothing that names the plan the page's own words stand on the green, and the note leaves them out.
  const nameless = v2 && !receipt.packageName && !receipt.amountDisplay;
  const noteTitle = (words: string) => (nameless ? <View style={{ height: 12 }} /> : <Text style={[styles.emptyTitle, step > 0 && { marginTop: 0 }]}>{words}</Text>);

  // ─── States: graceful + error ────────────────────────────────────────
  if (!dropsResult.ok && dropsResult.reason === 'not_configured') {
    // 404/501 — PR-15A hasn't deployed yet OR coach hasn't enabled
    // deliverables. NEVER strand the buyer with an error banner; the
    // purchase was successful, surface that calmly.
    return page('purchase-unpack-not-configured', 'Purchase complete', done, (
      <>
        {ReceiptHeader}
        <View style={styles.empty} {...mark}>
          {v2 ? seal('cube-outline') : <Ionicons name="cube-outline" size={36} color={semanticColors.textMuted} />}
          {noteTitle('Purchase complete')}
          <Text style={styles.emptyBody}>
            Items appear in Deliverables when they are released.
          </Text>
        </View>
        {v2 ? null : <View style={styles.footerCtas}>
          <TouchableOpacity
            style={styles.ctaPrimary}
            onPress={onDone}
            accessibilityRole="button"
            testID="purchase-unpack-done"
          >
            <Text style={styles.ctaPrimaryText}>Done</Text>
          </TouchableOpacity>
        </View>}
      </>
    ));
  }

  if (!dropsResult.ok) {
    const again = (
      <>
        <PrimaryButton label="Retry" accessibilityLabel="Retry loading what's included" loading={held} onPress={askAgain} testID="purchase-unpack-retry" />
        <TextLink label="Done" onPress={onDone} tone="accent" testID="purchase-unpack-done" />
      </>
    );
    return page('purchase-unpack-error', 'What is included did not load', again, (
      <>
        {ReceiptHeader}
        <View style={styles.empty} {...mark}>
          {v2 ? seal('cloud-offline-outline') : <Ionicons name="alert-circle-outline" size={36} color={tokens.colors.error} />}
          {noteTitle('What is included did not load')}
          <Text style={styles.emptyBody}>
            Your purchase went through. Check your connection and try again,
            or open Deliverables from your packages screen later.
          </Text>
          {v2 ? null : <TouchableOpacity
            style={styles.retryBtn}
            onPress={onRetry}
            accessibilityRole="button"
            accessibilityLabel="Retry loading what's included"
            testID="purchase-unpack-retry"
          >
            <Text style={styles.retryBtnText}>Retry</Text>
          </TouchableOpacity>}
        </View>
        {v2 ? null : <View style={styles.footerCtas}>
          <TouchableOpacity
            style={styles.ctaSecondary}
            onPress={onDone}
            accessibilityRole="button"
            testID="purchase-unpack-done"
          >
            <Text style={styles.ctaSecondaryText}>Done</Text>
          </TouchableOpacity>
        </View>}
      </>
    ));
  }

  // ─── Empty (no buyer-visible drops yet) ──────────────────────────────
  if (visible.unlocked.length === 0 && visible.coming.length === 0) {
    return page('purchase-unpack-empty', 'Nothing released yet.', done, (
      <>
        {ReceiptHeader}
        <View style={styles.empty} {...mark}>
          {v2 ? seal('hourglass-outline') : <Ionicons name="hourglass-outline" size={36} color={semanticColors.textMuted} />}
          {noteTitle('Nothing released yet.')}
          <Text style={styles.emptyBody}>
            {coachName ? `Items appear here when ${coachName} releases them.` : 'Items appear here when they are released.'}
          </Text>
        </View>
        {v2 ? null : <View style={styles.footerCtas}>
          <TouchableOpacity
            style={styles.ctaPrimary}
            onPress={onDone}
            accessibilityRole="button"
            testID="purchase-unpack-done"
          >
            <Text style={styles.ctaPrimaryText}>Done</Text>
          </TouchableOpacity>
        </View>}
      </>
    ));
  }

  // ─── Healthy: unlocked + coming sections ─────────────────────────────
  const ready = (
    <>
      {done}
      <TextLink label="View deliverables" onPress={() => { if (!held) onGoToDeliverables(); }} tone="accent" testID="purchase-unpack-go-to-deliverables" />
    </>
  );
  return page('purchase-unpack-list', 'Purchase complete', ready, (
    <>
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

      {v2 ? null : (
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
    </>
  ));
}

/** C_unlocks' masthead: the plan's name, else what was paid, else the page's own words; two still bars while it reads (null). */
function UnpackMasthead({ receipt, words, coachName, onBack }: { receipt: Receipt; words: string | null; coachName: string | null; onBack?: () => void }) {
  const paid = receipt.amountDisplay ? `${receipt.amountDisplay} paid` : undefined;
  return (
    <View testID="purchase-unpack-receipt">
      <EdgeMasthead title={receipt.packageName ?? paid ?? words} sub={receipt.packageName ? paid : undefined} coach={coachName ?? COACH_PENDING} onBack={onBack} />
    </View>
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

  // The page stays under its tab. If it said there is nothing yet, it reads again on the way back and does not say so meanwhile.
  const nothing = !!dropsResult && nothingListed(dropsResult);
  useEffect(() => {
    if (!nothing) return undefined;
    return navigation.addListener?.('focus', () => {
      setDropsResult(null);
      void load(() => isAliveRef.current);
    });
  }, [nothing, navigation, load]);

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
    // And this page goes, unseen behind Home: the You tab opens on its own first page again (PAIR-MENDS-M).
    (navigation as unknown as { popToTop?: () => void }).popToTop?.();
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

  const onBack = navigation.canGoBack?.() ? () => navigation.goBack() : undefined;

  if (!dropsResult) {
    if (!featureFlags.clientBillingV2) return <SkeletonScreen count={6} testID="purchase-unpack-skeleton" />;
    return (
      <View style={styles.fill}>
        <UnpackMasthead receipt={receipt} words={null} coachName={coachName} onBack={onBack} />
        <View style={styles.lines} testID="purchase-unpack-skeleton"><StyleCLoadingLines rows={6} /></View>
      </View>
    );
  }

  return (
    <PurchaseUnpackContent
      coachName={coachName}
      dropsResult={dropsResult}
      receipt={receipt}
      refreshing={refreshing}
      onRefresh={onRefresh}
      onRetry={() => load(() => isAliveRef.current)}
      onOpenDrop={onOpenDrop}
      onDone={onDone}
      onGoToDeliverables={onGoToDeliverables}
      onBack={onBack}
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
      color: edgeInk(semanticColors),
      marginTop: 18,
      marginBottom: 4,
    },
    sectionSub: {
      ...tokens.typography.bodySmall,
      color: edgeInk(semanticColors),
      marginBottom: 4,
    },
    empty: { alignItems: 'center', paddingTop: 24, marginBottom: 24 }, // it ends with its words (useInSight)
    emptyTitle: {
      ...tokens.typography.h2,
      color: semanticColors.textPrimary,
      marginTop: 20,
      textAlign: 'center',
    },
    emptyBody: {
      ...tokens.typography.body,
      color: edgeInk(semanticColors),
      textAlign: 'center',
      marginTop: 8,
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
    // MOCK-C5 C_unlocks (clientBillingV2): the page while it loads, the pinned footer's hairline, actions that follow.
    fill: { flex: 1, backgroundColor: semanticColors.bgPrimary },
    lines: { flex: 1, overflow: 'hidden', paddingHorizontal: 24, paddingTop: 12 },
    footerLine: { height: StyleSheet.hairlineWidth, marginHorizontal: -24, marginTop: -12, marginBottom: 4, backgroundColor: semanticColors.border },
    flowing: { gap: 8, marginTop: 28 },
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
