/**
 * JoinPackageScreen (B-PACKAGE-135) — the one package a coach code carries,
 * shown once the code is accepted (JoinPackageHost). Free / prepaid say so and
 * Start; paid shows package, coach and price, and "Continue to payment" runs
 * the shared purchase flow with `join_code` (the purchase attaches the client).
 * A client package is 1:1 coaching with an individual coach
 * (config/purchaseSurfaces.ts, Guideline 3.1.3(d)): same PaymentSheet, no new path.
 * FIX712: what is due today and the trial's first charge date come only from
 * the join's server `quote` (PlanTermsBlock; none shown without one). Reopened
 * from "Finish joining" (`resumed`), the saved join shows no quote and the
 * screen re-reads it first; a `granted` answer is a finished join.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { oneToOneCoachingLabel } from '../../config/purchaseSurfaces';
import { useEntitlement } from '../../entitlements/EntitlementProvider';
import { usePackagePurchase } from '../../hooks/usePackagePurchase';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { usePaymentSheetAppearance } from '../../components/purchase/usePaymentSheetAppearance';
import PlanTermsBlock from '../../components/purchase/PlanTermsBlock';
import PurchaseFeedback, { styleCSuccess } from '../../components/purchase/PurchaseFeedback';
import { PlanActiveActions, usePlanMoment } from '../../components/purchase/PlanActiveMoment';
import CoachSharingNotice from '../../components/coachSharing/CoachSharingNotice';
import { acceptFirstSignInSharing } from '../../api/coachSharingApi';
import { useCoachSharingNotice } from '../../lib/coachSharingNotice';
import { priceLabel, purchasableFromCoachPackage, sameTerms, type PurchasablePackage } from '../../lib/planTerms';
import {
  clearPendingJoin,
  coachNameOf,
  joinChoicesOf,
  keepJoinPick,
  rereadJoin,
  type JoinOutcome,
} from '../../lib/joinPackage';
import { patchUserCache, readUserCacheSync } from '../../lib/userCache';
import { authApi } from '../../services/api';
import { queryClient } from '../../services/queryClient';
import { logger } from '../../utils/logger';
import { useTheme } from '../../theme/ThemeProvider';
import { spacing, type SemanticTokens, type Tokens } from '../../theme/tokens';
import { Headline, Lede, PrimaryButton, QuietOverline, Screen, TextLink, type ScreenEdge } from '../../ui';

// Presented as a page sheet: on iOS it already starts below the status bar.
const MODAL_EDGES: readonly ScreenEdge[] = Platform.OS === 'ios' ? ['bottom'] : ['top', 'bottom'];

/** Notices that come around a payment that may have gone through. */
const MAYBE_PAID = ['checkout_closed', 'in_progress', 'already_complete'];

/**
 * After the paid join's purchase the webhook attached the client: re-read the
 * user (coach_id) and the coachless Home. The pending join is cleared only
 * once the server shows the coach. A paid join writes no coach sharing on the
 * server, so the sharing sentence shown above the tapped "Continue to payment"
 * (`sharingVersion`) is recorded here, once the coach shows.
 */
export async function refreshAfterJoinPaid(sharingVersion: string | null = null): Promise<void> {
  const asker = readUserCacheSync()?.id;
  try {
    const me = await authApi.me();
    const coachId = (me?.data as { coach_id?: unknown } | undefined)?.coach_id;
    if (typeof coachId === 'string' && coachId) {
      await patchUserCache({ coach_id: coachId }, asker);
      await clearPendingJoin();
      if (sharingVersion) await acceptFirstSignInSharing(sharingVersion);
    }
  } catch (err) {
    logger.warn('JoinPackage', 'user refresh after payment failed', err);
  }
  await queryClient
    .invalidateQueries({ queryKey: ['coachless', 'home'] })
    .catch((err: unknown) => logger.warn('JoinPackage', 'Home refresh after payment failed', err));
}

export interface JoinPackageScreenProps {
  join: JoinOutcome;
  onClose: () => void;
  /** The saved join, reopened by "Finish joining": re-read before paying. */
  resumed?: boolean;
}

export default function JoinPackageScreen({ join: given, onClose, resumed = false }: JoinPackageScreenProps) {
  // The server's answer for the join it re-read (null: the re-read failed).
  const [reread, setReread] = useState<{ of: JoinOutcome; join: JoinOutcome | null } | null>(null);
  useEffect(() => {
    if (!resumed) return undefined;
    let live = true;
    void rereadJoin(given).then((fresh) => {
      if (live) setReread({ of: given, join: fresh });
    });
    return () => {
      live = false;
    };
  }, [given, resumed]);
  const rereading = resumed && reread?.of !== given;
  const unread = resumed && reread?.of === given && !reread.join;
  const shown = useRef<JoinOutcome | null>(given);
  useEffect(() => {
    shown.current = given;
    return () => { shown.current = null; };
  }, [given]);
  const join = (reread?.of === given ? reread.join : null) ?? given;
  // CODE-PACKAGES-PICK (#ALM-E109): the coach's paid packages to pick from (none: the one package).
  const choices = useMemo(() => joinChoicesOf(join), [join]);
  const [pick, setPick] = useState<{ of: JoinOutcome; id: string } | null>(null);
  const pickedId = pick?.of === join ? pick.id : join.package.id;
  const pkg = (pickedId !== join.package.id && choices.find((c) => c.id === pickedId)) || join.package;
  const { semanticColors, tokens } = useTheme();
  const rowStyles = useMemo(() => makeRowStyles(semanticColors, tokens), [semanticColors, tokens]);
  const { refreshEntitlement } = useEntitlement();
  const { appearance, colorScheme } = usePaymentSheetAppearance();
  const coach = coachNameOf(join);
  const packageName = pkg.name.trim() || 'This package';
  const paid = join.status === 'checkout_required';
  const sellable = useMemo(() => purchasableFromCoachPackage(pkg), [pkg]);
  const sharingVersion = useCoachSharingNotice();
  // The sharing sentence the client saw when they tapped "Continue to payment"; sent once.
  const sharedAtTap = useRef<string | null>(null);
  const refresh = useCallback(() => {
    void refreshEntitlement().catch((err: unknown) =>
      logger.warn('JoinPackage', 'entitlement refresh failed', err),
    );
  }, [refreshEntitlement]);
  // CODE-PACKAGES-FOLLOWUP (LS C2): with rows, a package the coach removed (PACKAGE_NOT_FOUND) or
  // whose terms moved re-reads the join as the resume path does; the pick stays while it is listed.
  // FIX-1087-1 (LS B1, LO C1): the rows and the pay button wait for that re-read, as for the resume one.
  const [reloading, setReloading] = useState(false);
  const readAgain = () => {
    const of = given;
    setReloading(true);
    return rereadJoin({ ...join, package: pkg })
      .then((fresh) => {
        if (fresh) setReread((r) => (r && r.of !== of ? r : { of, join: fresh }));
        return fresh;
      })
      .finally(() => setReloading(false));
  };
  const reloadJoin = (cause?: string) => {
    // COACH-NET-M: not for a closed checkout, nor (PLANS-REREAD-3-M) for a payment still being set up or already
    // complete. A client who has just paid would be answered "granted", which this page draws as a free package
    // with nothing to pay.
    if (cause && MAYBE_PAID.includes(cause)) return;
    void readAgain();
  };
  const purchase = usePackagePurchase({
    surface: 'sheet',
    joinCode: join.code,
    appearance,
    colorScheme,
    onEntitled: refresh,
    onReloadNeeded: choices.length >= 2 ? reloadJoin : undefined,
  });

  const leave = useCallback(() => {
    purchase.reset();
    refresh();
    const shared = sharedAtTap.current;
    sharedAtTap.current = null;
    void refreshAfterJoinPaid(shared);
    onClose();
  }, [onClose, purchase, refresh]);
  const start = useCallback(() => {
    refresh();
    onClose();
  }, [onClose, refresh]);

  // REFUND-WORDS-2-M: "Finish joining" could not read the join when it opened, so the tap reads it first. Other terms or other
  // words of the coach are asked about; still no answer: the saved plan, as before, and the server checks its price.
  const pay = async () => {
    if (reloading || !sellable) return;
    sharedAtTap.current = sharingVersion;
    const { notice } = purchase.state;
    const readFirst = unread && !notice?.checkAgain && !(notice && MAYBE_PAID.includes(notice.cause)); // as reloadJoin
    const fresh = readFirst ? await readAgain() : null;
    if (shown.current !== given) return; // closed meanwhile
    if (!fresh) return void purchase.start(sellable);
    const now = fresh.status === 'checkout_required' && fresh.package.id === sellable.id ? purchasableFromCoachPackage(fresh.package) : null;
    if (!now) return; // another plan, or nothing to pay: the page says so
    if (sameTerms(now, sellable)) void purchase.start(now);
    else purchase.askNewTerms(sellable, now);
  };

  // The pay button is pinned, so under long words its question would open out of sight: the page goes to it, as far as it must.
  const area = useRef<ScrollView>(null);
  const reduced = useReducedMotion();
  const asks = purchase.state.priceChange !== null;

  const phase = purchase.state.phase;
  const paidFor = phase === 'success' || phase === 'confirm_slow' || phase === 'confirmed_pending';
  const hidePay = !sellable || paidFor || asks;
  // No switch mid-payment, after it, while the resume re-read is in flight, or while an unclear card
  // result waits for "Check again" (CODE-PACKAGES-FOLLOWUP, LO C1): never a second package by mistake.
  const locked =
    purchase.busy ||
    rereading ||
    reloading ||
    !!purchase.state.notice?.checkAgain ||
    paidFor;
  const choose = (id: string) => {
    if (locked || id === pickedId) return;
    setPick({ of: join, id });
    purchase.clearNotice();
    keepJoinPick(join, id);
  };

  // With rows the terms sit in the picked row's card, right after its radio and outside it, so screen readers
  // reach them (FIX-1087-1, LO C2 = LS C2); with no list or a list of one, where they were.
  // REFUND-WORDS-M: over them the coach's own words about the plan, whole, a refund rule with them. They stay while the page
  // asks for a yes to new terms (REFUND-WORDS-2-M); the old terms do not.
  const words = sellable && !paidFor && pkg.description?.trim() ? (
    <Lede size="small" style={styles.gap} testID="join-package-words">{pkg.description}</Lede>
  ) : null;
  const terms = sellable && !hidePay ? <>{words}<PlanTermsBlock pkg={sellable} /></> : words;

  // LS-914R2 B2: the success actions take the pinned footer (C5).
  const successShown = styleCSuccess(purchase);
  const moment = usePlanMoment(successShown);

  const footer = successShown ? (
    <PlanActiveActions moment={moment} onContinue={leave} />
  ) : paid ? (
    <View>
      {hidePay ? null : (
        <>
          <CoachSharingNotice version={sharingVersion} coachName={join.coach.first_name} />
          <PrimaryButton
            label="Continue to payment"
            onPress={() => void pay()}
            loading={purchase.busy || rereading || reloading}
            testID="join-package-pay"
          />
        </>
      )}
      {phase === 'success' ? null : (
        <TextLink label="Not now" onPress={onClose} disabled={purchase.busy} testID="join-package-not-now" />
      )}
    </View>
  ) : (
    <PrimaryButton label="Start" onPress={start} testID="join-package-start" />
  );

  return (
    <Screen inModal edges={MODAL_EDGES} contentStyle={Platform.OS === 'ios' && styles.sheetTop} footer={footer} scrollRef={area} testID="join-package">
      <QuietOverline>{oneToOneCoachingLabel(join.coach.first_name)}</QuietOverline>
      {paid ? (
        <>
          <Headline level="h1" testID="join-package-title">{packageName}</Headline>
          {sellable ? (
            <Lede testID="join-package-price">{priceLabel(sellable)}</Lede>
          ) : (
            <Lede>{`This package cannot be paid for in the app right now. Ask ${coach} for a new code.`}</Lede>
          )}
          <Lede size="small" style={styles.gap}>
            {`Joining ${coach} finishes when the payment goes through.`}
          </Lede>
          {choices.length >= 2 ? (
            <View style={styles.gap}>
              {choices.map((c) => {
                const label = priceLabel(purchasableFromCoachPackage(c) as PurchasablePackage);
                const selected = c.id === pkg.id;
                const withTerms = selected && terms !== null;
                return (
                  <React.Fragment key={c.id}>
                    <Pressable
                      style={[
                        rowStyles.packageCard,
                        selected && rowStyles.packageCardSelected,
                        withTerms && rowStyles.packageCardOverTerms,
                      ]}
                      onPress={() => choose(c.id)}
                      accessibilityRole="radio"
                      accessibilityLabel={`${c.name}, ${label}`}
                      accessibilityState={{ selected, disabled: locked }}
                      testID={`join-package-option-${c.id}`}
                    >
                      <Text style={rowStyles.packageName}>{c.name}</Text>
                      <Text style={rowStyles.packagePrice}>{label}</Text>
                    </Pressable>
                    {withTerms ? (
                      <View style={rowStyles.packageTerms} testID={`join-package-terms-${c.id}`}>
                        {terms}
                      </View>
                    ) : null}
                  </React.Fragment>
                );
              })}
            </View>
          ) : null}
          {choices.length >= 2 ? null : terms}
          <View
            style={asks ? styles.gap : undefined}
            onLayout={(e) => { if (asks) area.current?.scrollTo({ y: e.nativeEvent.layout.y, animated: !reduced }); }}
            testID="join-package-question"
          >
            <PurchaseFeedback purchase={purchase} onContinue={leave} onOpenPlan={leave} moment={successShown ? moment : undefined} />
          </View>
        </>
      ) : (
        <>
          <Headline level="h1" testID="join-package-title">
            {join.grant_mode === 'prepaid' ? 'This package is paid for' : 'This package is free'}
          </Headline>
          <Lede testID="join-package-body">
            {join.grant_mode === 'prepaid'
              ? `${packageName} with ${coach}. There is nothing to pay in the app.`
              : `${packageName} with ${coach}. There is nothing to pay.`}
          </Lede>
        </>
      )}
    </Screen>
  );
}

// sheetTop: clear of the sheet's round corner on an iPhone (PHONE-FINDS-M).
const styles = StyleSheet.create({ gap: { marginTop: spacing.md }, sheetTop: { paddingTop: spacing.lg } });

// The package row of PackageSelectionSheet.tsx (packageCard, packageCardSelected, packageName, packagePrice).
const makeRowStyles = (semanticColors: SemanticTokens, tokens: Tokens) =>
  StyleSheet.create({
    packageCard: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderColor: semanticColors.border,
      paddingVertical: 20,
      paddingHorizontal: 8,
      minHeight: 44,
      marginBottom: 12,
      backgroundColor: semanticColors.bgPrimary,
    },
    packageCardSelected: {
      borderColor: semanticColors.accent,
      borderTopWidth: 2,
      paddingTop: 20 + StyleSheet.hairlineWidth - 2,
      backgroundColor: semanticColors.bgPrimary,
    },
    // The picked card's bottom moves below its terms (packageTerms), so the card looks as one.
    packageCardOverTerms: { paddingBottom: 0, marginBottom: 0 },
    packageTerms: {
      paddingHorizontal: 8,
      paddingBottom: 20,
      marginBottom: 12,
      backgroundColor: semanticColors.bgPrimary,
    },
    packageName: {
      fontFamily: tokens.typography.h2.fontFamily,
      fontSize: 24,
      color: semanticColors.textPrimary,
      marginBottom: 4,
    },
    packagePrice: {
      fontFamily: tokens.typography.h2.fontFamily,
      fontSize: 24,
      fontVariant: ['tabular-nums'],
      color: semanticColors.textMuted,
      marginBottom: 6,
    },
  });
