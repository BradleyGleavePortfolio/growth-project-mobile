/**
 * CreditPackCheckoutScreen — Stripe-webview entry point for AI credit packs.
 *
 * AI credit packs are NOT a 1:1 person-to-person service. In store builds this route
 * is replaced by the neutral NonP2PPurchaseHidden state (withNonP2PPurchaseGate
 * in CoachNavigator). digitalPurchasesHidden preserves the iOS flag/native
 * gate and hides Android release purchases pending store billing. Development
 * Android and web retain Stripe Checkout; a webview is not a store-policy
 * exception.
 *
 * Two-phase flow:
 *   1. Selection phase — render `<PackOptionsRow />` plus a custom-amount
 *      input. On select, call `coachAiBudgetApi.createCheckout()` to mint
 *      a Stripe Checkout Session URL.
 *   2. Webview phase — embed `react-native-webview` pointing at the minted
 *      URL with the same origin allow-list / deep-link parser as
 *      `BrandedCheckoutWebViewScreen`. On `success` deep link, render the
 *      SuccessReceipt component, invalidate the budget query, then route
 *      back to Coach Home. On `cancel`, return to the selection phase.
 *
 * Round-3 fix: the success state was previously a particle burst that
 * violated QUIET_LUXURY_DOCTRINE.md §3 (no celebrations). It is now a
 * quiet receipt — opacity fade-in + a single icon pulse, two metadata
 * rows ("New balance" + "Paid to TGP, through Stripe"), auto-dismiss
 * after 1800ms. Same confidence as an Amex statement.
 *
 * US-link builds (creditPackCheckoutMode 'external', owner decision 10
 * fallback): the select phase says the coach pays TGP through Stripe, the
 * minted session opens in the SYSTEM browser (Linking.openURL, never the
 * WebView), and the screen waits in the `external` phase. Stripe returns to
 * tgp://checkout/success or /cancel (sent inline, so it does not depend on
 * the server's return-URL env); a success link shows the receipt, a cancel
 * link goes back to the packs, and coming back to the app refetches the
 * budget either way. PACKS-BOTH-131: an Android build with
 * EXPO_PUBLIC_FF_ANDROID_CREDIT_PACK_LINK on takes the same path.
 *
 * Preselect (PACKS-BOTH-131): `route.params.preselect` comes from
 * AIBudgetMount, CreditMomentsHost and CreditPoolEmptyLinks. A pack amount
 * tapped on the tutorial or hard-pause card starts that pack's checkout once
 * on open (no second tap on the list); 'custom' opens with the custom-amount
 * field focused (also sent by the credit sheets' and Roman chat's "Other
 * amounts", #161-15 op 1).
 *
 * Optimistic UI: NONE. Stripe Checkout is the source of truth for payment
 * success; the budget query is invalidated only after the webhook applies
 * the credit on the backend (the React Query refetch on Coach Home picks
 * it up). The "New balance" line on the receipt is a SNAPSHOT projection
 * (previous balance + amount paid) for the glance moment; the source of
 * truth is the next budget refetch.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  AppState,
  Keyboard,
  Linking,
  View,
  Text,
  StyleSheet,
  TextInput,
  ScrollView,
  ActivityIndicator,
  Animated,
  Easing,
  Platform,
  StatusBar,
} from 'react-native';
import { placeOnPage } from '../../ui/layout/keepInView';
import { AndroidKeyboardSpace } from '../../ui/layout/KeyboardAvoidingView';
import { Ionicons } from '@expo/vector-icons';
import WebView, {
  type WebViewNavigation,
} from 'react-native-webview';
import {
  useNavigation,
  type NavigationProp,
  type ParamListBase,
  type RouteProp,
} from '@react-navigation/native';
import { useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { SafeAreaView } from 'react-native-safe-area-context';

import HapticPressable from '../../components/HapticPressable';
import { useTheme, type ThemeColors } from '../../theme/ThemeProvider';
import { layout, motion, radius, typography } from '../../theme/tokens';
import { PackOptionsRow } from '../../components/coach/ai-budget/PackOptionsRow';
import CreditPackSelection, { type PackChoice } from '../../components/coach/credits/CreditPackSelection';
import { featureFlags } from '../../config/featureFlags';
import {
  coachAiBudgetApi,
  CUSTOM_PACK_MAX_CENTS,
  CUSTOM_PACK_MIN_CENTS,
  buildCheckoutInput,
  type CreateCheckoutResponse,
} from '../../api/coachAiBudgetApi';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useAIBudget, COACH_AI_BUDGET_QUERY_KEY } from '../../hooks/useAIBudget';
import { formatCents } from '../../api/types/coachAIBudget';
import {
  CHECKOUT_ALLOWED_HOSTS,
  isOriginAllowed,
  parseReturnDeepLink,
} from '../client/BrandedCheckoutWebViewScreen';
import { parseDollarsToCents } from './creditPackCheckoutHelpers';
import { CREDIT_PACK_NON_REFUNDABLE, creditPackCheckoutMode } from '../../config/purchaseSurfaces';
import type { SettingsStackParamList } from '../../navigation/CoachNavigator';

// Re-export so consumers (tests, navigator) can verify allow-list parity.
export { CHECKOUT_ALLOWED_HOSTS };
// Re-export so older imports of `parseDollarsToCents` from this screen
// continue to work; the canonical home is `creditPackCheckoutHelpers.ts`.
export { parseDollarsToCents } from './creditPackCheckoutHelpers';

const DEFAULT_RETURN_SCHEME = 'com.growthproject.app';

/**
 * System-browser return links. The checkout DTO accepts inline http, https
 * and tgp URLs (backend credit-pack-checkout.dto.ts) and app.json registers
 * the tgp scheme, so Stripe sends the coach back here whatever the server's
 * COACH_AI_PACK_* / STRIPE_CHECKOUT_* defaults are.
 */
export const EXTERNAL_RETURN_SCHEME = 'tgp';
export const EXTERNAL_SUCCESS_URL = 'tgp://checkout/success?session_id={CHECKOUT_SESSION_ID}';
export const EXTERNAL_CANCEL_URL = 'tgp://checkout/cancel';

/** Left over the amount box when the keyboard is up: its border and a little air. */
const ABOVE_BOX = 12;
const CHECKOUT_START_FAILED = 'Checkout could not start. Try again in a minute. Nothing was charged.';

/** Plain copy for a checkout that did not start (no raw HTTP text). */
export function checkoutStartErrorMessage(err: unknown): string {
  if (typeof err !== 'object' || err === null) return CHECKOUT_START_FAILED;
  const response = 'response' in err ? err.response : undefined;
  const status =
    typeof response === 'object' && response !== null && 'status' in response
      ? response.status
      : undefined;
  if (status === 429) {
    return 'Checkout was started several times in a minute. Wait a minute, then try again. Nothing was charged.';
  }
  if ('isAxiosError' in err && err.isAxiosError === true && response === undefined) {
    return 'TGP could not be reached. Check your connection, then try again. Nothing was charged.';
  }
  return CHECKOUT_START_FAILED;
}

type Phase =
  | { kind: 'select' }
  | { kind: 'minting'; amountCents: number }
  | { kind: 'webview'; url: string; sessionId: string; amountCents: number }
  /** US-link build: Stripe Checkout is open in the system browser. */
  | { kind: 'external'; url: string; amountCents: number }
  /**
   * Round-3: success carries `newBalanceCents`, the SNAPSHOT projection of
   * the coach's balance after the just-completed purchase. Computed in
   * `handleSuccess` BEFORE the budget query is invalidated so the value
   * reflects "previous remaining + amount paid", not whatever the next
   * refetch (which races with the backend webhook) happens to return.
   * `null` when the previous balance was unavailable at success time (rare
   * — only if the budget query was in error state when the user paid);
   * the receipt falls back to the pack amount in that case.
   */
  | { kind: 'success'; amountCents: number; newBalanceCents: number | null }
  | { kind: 'error'; message: string };

export interface CreditPackCheckoutScreenProps {
  /** SettingsStack route; `preselect` is a pack amount or 'custom'. */
  route?: RouteProp<SettingsStackParamList, 'CreditPackCheckout'>;
}

export default function CreditPackCheckoutScreen({
  route,
}: CreditPackCheckoutScreenProps = {}): React.ReactElement {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const queryClient = useQueryClient();
  const { data: budget } = useAIBudget();

  const [phase, setPhase] = useState<Phase>({ kind: 'select' });
  const [customInput, setCustomInput] = useState<string>('');
  // The chosen tile lives beside the typed amount, so a cancelled or failed
  // checkout comes back to the same choice.
  const [packChoice, setPackChoice] = useState<PackChoice>({ cents: null, custom: route?.params?.preselect === 'custom' });
  const external = creditPackCheckoutMode() === 'external';
  const concierge = featureFlags.coachAiCredits;
  const reducedMotion = useReducedMotion();
  // Buy sits under the custom amount: once the number pad is up, scroll it
  // into view (iOS insets come from automaticallyAdjustKeyboardInsets), and again once Android has shortened the page
  // for it, which comes after that event.
  const selectScroll = useRef<ScrollView>(null);
  const customRef = useRef<TextInput>(null);
  /** Towards Buy, at the end of the page, but never past the amount box in use (on a short phone, or with large text). */
  const showBuy = useCallback(() => {
    const box = placeOnPage(selectScroll.current, customRef.current);
    if (!box) selectScroll.current?.scrollToEnd({ animated: !reducedMotion });
    else selectScroll.current?.scrollTo({ y: Math.max(0, box.top - ABOVE_BOX), animated: !reducedMotion }); // the phone stops at the end of the page
  }, [reducedMotion]);
  const buyIntoView = () => {
    if (concierge && Keyboard.isVisible()) showBuy();
  };
  useEffect(() => {
    if (!concierge) return undefined;
    const sub = Keyboard.addListener('keyboardDidShow', showBuy);
    return () => sub.remove();
  }, [concierge, showBuy]);
  // Other amounts only opens the field and then leaves (#161-8 op 1), so focus
  // moves into the field: the cursor and number pad, and the screen reader.
  // The sheets' and Roman chat's Other amounts arrive the same way (#161-15).
  const focusCustom = useRef(concierge && route?.params?.preselect === 'custom');
  const choosePack = useCallback((next: PackChoice) => {
    focusCustom.current = next.custom;
    setPackChoice(next);
  }, []);
  useEffect(() => {
    const input = customRef.current;
    if (!focusCustom.current || !input) return;
    focusCustom.current = false;
    input.focus();
    if (Platform.OS !== 'web') AccessibilityInfo.sendAccessibilityEvent(input, 'focus');
  }, [packChoice.custom]);

  const packOptions = useMemo(
    () => budget?.pack_options_cents ?? [1000, 2500, 9900],
    [budget?.pack_options_cents],
  );
  const bounds = budget?.custom_pack_bounds_cents ?? {
    min: CUSTOM_PACK_MIN_CENTS,
    max: CUSTOM_PACK_MAX_CENTS,
  };
  // The custom Buy stays disabled ("Enter an amount") until the typed amount is
  // a valid pack (#161-8 op 1); handleSelect still checks it again.
  const typedCents = parseDollarsToCents(customInput);
  const validCustomCents =
    typedCents !== null && typedCents >= bounds.min && typedCents <= bounds.max ? typedCents : null;

  const mintCheckout = useCallback(
    async (amountCents: number) => {
      setPhase({ kind: 'minting', amountCents });
      try {
        // Cents → tier mapping happens at the API boundary (`buildCheckoutInput`)
        // so the rest of this screen keeps speaking in cents while the wire
        // contract carries the discriminated `tier` the backend's
        // class-validator @IsIn(...) requires.
        const res = await coachAiBudgetApi.createCheckout(
          external
            ? buildCheckoutInput(amountCents, {
                success_url: EXTERNAL_SUCCESS_URL,
                cancel_url: EXTERNAL_CANCEL_URL,
              })
            : buildCheckoutInput(amountCents),
        );
        const data: CreateCheckoutResponse = res.data;
        if (!data?.checkout_url) {
          throw new Error('Checkout session URL missing');
        }
        // Reject any URL not in the same origin allow-list as the existing
        // client checkout webview. The backend should only emit Stripe URLs,
        // but defence-in-depth — never trust a remote URL.
        if (!isOriginAllowed(data.checkout_url)) {
          throw new Error('Checkout URL origin not allowed');
        }
        if (external) {
          // System browser (Safari), never the in-app WebView.
          await Linking.openURL(data.checkout_url);
          setPhase({ kind: 'external', url: data.checkout_url, amountCents });
          return;
        }
        setPhase({
          kind: 'webview',
          url: data.checkout_url,
          sessionId: data.checkout_session_id,
          amountCents,
        });
      } catch (err) {
        setPhase({ kind: 'error', message: checkoutStartErrorMessage(err) });
      }
    },
    [external],
  );

  // Preselect: a pack tapped on the tutorial or hard-pause card starts its
  // checkout here once. Unknown amounts land on the list.
  const preselect = route?.params?.preselect;
  const preselectHandled = useRef(false);
  useEffect(() => {
    if (preselectHandled.current) return;
    preselectHandled.current = true;
    if (typeof preselect === 'number' && packOptions.includes(preselect)) {
      mintCheckout(preselect);
    }
  }, [preselect, packOptions, mintCheckout]);

  const handleSelect = useCallback(
    (choice: number | 'custom') => {
      if (choice === 'custom') {
        const cents = parseDollarsToCents(customInput);
        if (cents === null) {
          setPhase({
            kind: 'error',
            message: `Enter an amount between ${formatCents(bounds.min)} and ${formatCents(bounds.max)}.`,
          });
          return;
        }
        if (cents < bounds.min || cents > bounds.max) {
          setPhase({
            kind: 'error',
            message: `Custom packs must be between ${formatCents(bounds.min)} and ${formatCents(bounds.max)}.`,
          });
          return;
        }
        mintCheckout(cents);
        return;
      }
      mintCheckout(choice);
    },
    [customInput, bounds.min, bounds.max, mintCheckout],
  );

  const handleSuccess = useCallback(
    (amountCents: number) => {
      // Quiet success haptic — `Haptics.notificationAsync` Success is the
      // single tactile cue for the purchase-confirm moment. Doctrine §5
      // caps motion at one decel fade; this haptic is the only beat.
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => undefined,
      );
      // Round-3: snapshot the projected new balance BEFORE invalidating the
      // budget query. `budget` is the hook's data at the moment the
      // user completed checkout; once we invalidate, the cache may show
      // stale-while-revalidating data or undefined depending on React
      // Query's state — neither is what we want on the receipt. The
      // snapshot is the deterministic "what you just paid for" value.
      const previousRemaining = budget?.remaining_displayed_cents;
      const newBalanceCents =
        typeof previousRemaining === 'number'
          ? previousRemaining + amountCents
          : null;
      // Invalidate budget so Coach Home re-fetches with the new pack credit.
      // The backend webhook applies the credit asynchronously — invalidating
      // here triggers a refetch but the UI must tolerate the credit not
      // being visible for a few seconds while the webhook fires.
      queryClient.invalidateQueries({ queryKey: COACH_AI_BUDGET_QUERY_KEY });
      setPhase({ kind: 'success', amountCents, newBalanceCents });
    },
    [queryClient, budget],
  );

  const handleCancel = useCallback(() => {
    setPhase({ kind: 'select' });
  }, []);

  // External phase: Stripe's return link reaches the app through Linking, and
  // returning to the app refetches the budget (the webhook applies the pack).
  useEffect(() => {
    if (phase.kind !== 'external') return undefined;
    const amountCents = phase.amountCents;
    const linkSub = Linking.addEventListener('url', ({ url }) => {
      const link = parseReturnDeepLink(url, EXTERNAL_RETURN_SCHEME);
      if (!link) return;
      if (link.outcome === 'success') handleSuccess(amountCents);
      else handleCancel();
    });
    const appSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        queryClient.invalidateQueries({ queryKey: COACH_AI_BUDGET_QUERY_KEY });
      }
    });
    return () => {
      linkSub.remove();
      appSub.remove();
    };
  }, [phase, handleSuccess, handleCancel, queryClient]);

  const reopenExternal = useCallback(() => {
    if (phase.kind !== 'external') return;
    Linking.openURL(phase.url).catch(() => {
      setPhase({
        kind: 'error',
        message: 'The browser did not open. Try again. Nothing was charged.',
      });
    });
  }, [phase]);

  const handleWebViewNavigation = useCallback(
    (nav: WebViewNavigation) => {
      const link = parseReturnDeepLink(nav.url, DEFAULT_RETURN_SCHEME);
      if (!link) return;
      if (link.outcome === 'success') {
        if (phase.kind === 'webview') handleSuccess(phase.amountCents);
      } else {
        handleCancel();
      }
    },
    [handleCancel, handleSuccess, phase],
  );

  const handleShouldStartLoad = useCallback(
    (request: { url: string }) => {
      const link = parseReturnDeepLink(request.url, DEFAULT_RETURN_SCHEME);
      if (link) {
        if (link.outcome === 'success' && phase.kind === 'webview') {
          handleSuccess(phase.amountCents);
        } else if (link.outcome === 'cancel') {
          handleCancel();
        }
        return false;
      }
      return isOriginAllowed(request.url);
    },
    [phase, handleSuccess, handleCancel],
  );

  const customField = (
    <View style={styles.customRow}>
      <Text style={styles.customLabel}>Custom amount</Text>
      <View style={styles.customInputWrap} testID="credit-pack-custom-field">
        <Text style={styles.customInputPrefix}>$</Text>
        <TextInput
          ref={customRef}
          value={customInput}
          onChangeText={(text) => {
            setCustomInput(text);
            // A typed amount keeps the custom path open once the suggestion loads.
            if (text) setPackChoice((c) => (c.custom ? c : { ...c, custom: true }));
          }}
          keyboardType="decimal-pad"
          placeholder="25.00"
          placeholderTextColor={colors.textMuted}
          style={styles.customInput}
          autoFocus={preselect === 'custom'}
          testID="credit-pack-custom-input"
          accessibilityLabel="Custom credit pack amount in dollars"
        />
      </View>
      <Text style={styles.customBounds}>
        Between {formatCents(bounds.min)} and {formatCents(bounds.max)}
      </Text>
    </View>
  );

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar barStyle={concierge ? 'dark-content' : 'light-content'} />
      <View style={[styles.header, concierge && styles.conciergeHeader]}>
        <HapticPressable
          intent="light"
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          style={styles.headerBtn}
          testID="credit-pack-back"
        >
          <Ionicons name="chevron-back" size={24} color={concierge ? colors.textPrimary : colors.textOnPrimary} />
        </HapticPressable>
        <Text style={[styles.headerTitle, concierge && styles.conciergeHeaderTitle]}>Buy AI Credits</Text>
        <View style={styles.headerBtn} />
      </View>

      {phase.kind === 'select' && (
        <AndroidKeyboardSpace><ScrollView
          ref={selectScroll}
          contentContainerStyle={[styles.selectionBody, concierge && styles.conciergeBody]}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          onLayout={buyIntoView}
          testID="credit-pack-select"
        >
          <Text style={[styles.heading, concierge && styles.conciergeHeading]}>Pick a pack</Text>
          <Text style={styles.helper}>
            {concierge
              ? 'You pay face value. $10 of credit is $10 of AI usage.'
              : 'You pay face value. $10 of credit = $10 of AI usage — no multiplier math.'}
          </Text>
          {external ? (
            <Text style={styles.helper} testID="credit-pack-pays-tgp">
              You pay TGP the pack price through Stripe checkout, which opens in your
              browser.
            </Text>
          ) : null}
          {concierge ? (
            <CreditPackSelection
              options={packOptions}
              onSelect={handleSelect}
              customField={customField}
              customCents={validCustomCents}
              choice={packChoice}
              onChoice={choosePack}
            />
          ) : (
            <>
              <PackOptionsRow options={packOptions} onSelect={handleSelect} />
              {customField}
            </>
          )}
        </ScrollView></AndroidKeyboardSpace>
      )}

      {phase.kind === 'minting' && (
        <View style={[styles.body, styles.centered]} testID="credit-pack-minting">
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.helper}>Starting secure checkout…</Text>
        </View>
      )}

      {phase.kind === 'webview' && (
        <WebView
          source={{ uri: phase.url }}
          // P1-1 fix: tighten the outer WebView origin gate from the
          // wildcard `https://*` to the same Stripe host allow-list that
          // `onShouldStartLoadWithRequest` (line below) and the mint-time
          // `isOriginAllowed` check enforce. The wildcard would have been
          // the only line of defence if the JS-side checks were ever
          // accidentally removed in a refactor; this closes that gap.
          originWhitelist={CHECKOUT_ALLOWED_HOSTS.map((h) => `https://${h}`)}
          onNavigationStateChange={handleWebViewNavigation}
          onShouldStartLoadWithRequest={handleShouldStartLoad}
          javaScriptEnabled
          domStorageEnabled
          sharedCookiesEnabled
          thirdPartyCookiesEnabled
          mixedContentMode="never"
          style={styles.webview}
          testID="credit-pack-webview"
          {...(Platform.OS === 'ios'
            ? { allowsInlineMediaPlayback: true, decelerationRate: 'normal' as const }
            : {})}
        />
      )}

      {phase.kind === 'external' && (
        <View style={[styles.body, styles.centered]} testID="credit-pack-external">
          <Ionicons name="open-outline" size={36} color={colors.primary} />
          <Text style={styles.errorTitle}>Finish paying in your browser</Text>
          <Text style={styles.errorBody}>
            Stripe checkout for {formatCents(phase.amountCents)} is open in your browser. You pay
            TGP {formatCents(phase.amountCents)}. It is added to your AI credits once Stripe
            confirms the payment.
          </Text>
          <Text style={styles.errorBody} testID="credit-pack-external-non-refundable">
            {CREDIT_PACK_NON_REFUNDABLE}
          </Text>
          <HapticPressable
            intent="medium"
            onPress={() => navigation.goBack()}
            accessibilityRole="button"
            accessibilityLabel="Done"
            style={styles.retryBtn}
            testID="credit-pack-external-done"
          >
            <Text style={styles.retryBtnText}>Done</Text>
          </HapticPressable>
          <HapticPressable
            intent="light"
            onPress={reopenExternal}
            accessibilityRole="button"
            accessibilityLabel="Open checkout in the browser again"
            style={styles.secondaryBtn}
            testID="credit-pack-external-reopen"
          >
            <Text style={styles.secondaryBtnText}>Open checkout again</Text>
          </HapticPressable>
        </View>
      )}

      {phase.kind === 'success' && (
        <SuccessReceipt
          amountCents={phase.amountCents}
          newBalanceCents={phase.newBalanceCents}
          colors={colors}
          styles={styles}
          onDone={() => navigation.goBack()}
        />
      )}

      {phase.kind === 'error' && (
        <View style={[styles.body, styles.centered]} testID="credit-pack-error">
          <Ionicons name="alert-circle" size={36} color={colors.error} />
          <Text style={styles.errorTitle}>Checkout did not start</Text>
          <Text style={styles.errorBody}>{phase.message}</Text>
          <HapticPressable
            intent="medium"
            onPress={() => setPhase({ kind: 'select' })}
            accessibilityRole="button"
            accessibilityLabel="Try again"
            style={styles.retryBtn}
            testID="credit-pack-retry"
          >
            <Text style={styles.retryBtnText}>Try again</Text>
          </HapticPressable>
        </View>
      )}
    </SafeAreaView>
  );
}

// ─── Success receipt view (quiet-luxury) ─────────────────────────────────────

interface SuccessProps {
  amountCents: number;
  /** SNAPSHOT projection (previous remaining + amount paid). null when
   *  the previous remaining was unavailable at success time. */
  newBalanceCents: number | null;
  colors: ThemeColors;
  styles: ReturnType<typeof makeStyles>;
  onDone: () => void;
}

/**
 * SuccessReceipt — the quiet-luxury success state for the credit-pack purchase.
 *
 * Replaces the prior particle burst that violated QUIET_LUXURY_DOCTRINE.md §3
 * (no celebrations, no particle bursts). The visual language is now an Amex
 * statement or Loro Piana confirmation page — confident, restrained, and
 * over in under two seconds.
 *
 * Motion (doctrine §5 — capped at base=400ms decel, single forest accent):
 *   1. Wrapper opacity 0 → 1 over `motion.duration.base` (400ms) with
 *      `Easing.out(Easing.cubic)` (the `decel` curve from tokens).
 *   2. ONE icon pulse: scale 1.0 → 1.02 → 1.0 over 600ms total
 *      (300ms out, 300ms back) with `Easing.inOut(Easing.cubic)`. The
 *      pulse fires once after the wrapper fade completes; it is the
 *      only animated cue besides the fade.
 * Nothing else animates. No translateY, no rotate, no springs, no
 * particles. Both animations use `useNativeDriver: true` so the
 * tactile haptic (fired in handleSuccess) and the visual settle land
 * on the same frame.
 *
 * Auto-dismiss: 1800ms after mount the wrapper calls `onDone()` which
 * routes the coach back to Coach Home. The receipt is meant to be
 * glanced at, not lingered on — Coach Home's refetch will surface the
 * actual confirmed balance once the backend webhook applies the credit.
 */
function SuccessReceipt({
  amountCents,
  newBalanceCents,
  colors,
  styles,
  onDone,
}: SuccessProps) {
  const dismissTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fade = useRef(new Animated.Value(0)).current;
  const iconScale = useRef(new Animated.Value(1)).current;
  // mounted ref: the icon pulse runs as the fade-in's onComplete callback,
  // which can fire AFTER the component unmounts in tests (or in
  // production if the coach navigates away mid-fade). Without this guard
  // the Animated.sequence would attempt to attach to a detached fiber
  // and emit a noisy `Unable to find node on an unmounted component`
  // warning that Jest treats as a test failure.
  const mounted = useRef(true);

  React.useEffect(() => {
    mounted.current = true;
    // Phase 1: opacity fade-in.
    Animated.timing(fade, {
      toValue: 1,
      duration: motion.duration.base, // 400ms — doctrine §5 default
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(() => {
      // Phase 2: single icon pulse. 600ms total (no token at this exact
      // value — `base` is 400 and `slow` is 800; doctrine §5 allows
      // explicit values when between tokens. The pulse is intentionally
      // subtler than a `slow` reveal but more deliberate than a snap).
      // Guarded by `mounted` so an unmount during the fade does not
      // attach a follow-on animation to a detached fiber.
      if (!mounted.current) return;
      Animated.sequence([
        Animated.timing(iconScale, {
          toValue: 1.02,
          duration: 300,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(iconScale, {
          toValue: 1,
          duration: 300,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start();
    });

    dismissTimer.current = setTimeout(onDone, 1800);
    return () => {
      mounted.current = false;
      if (dismissTimer.current) clearTimeout(dismissTimer.current);
    };
  }, [fade, iconScale, onDone]);

  // Fallback: when the previous-balance snapshot was unavailable (the hook
  // was in error state at success time), surface the pack amount alone.
  // Never show NaN, undefined, or a wrong number — silence is better than
  // a misleading balance on a receipt.
  const balanceDisplay =
    typeof newBalanceCents === 'number'
      ? formatCents(newBalanceCents)
      : formatCents(amountCents);

  // Accessibility: each metadata row composes label + value into a single
  // a11y label so screen readers say "New balance, twelve fifty" rather
  // than landing on disjoint nodes.
  const balanceA11y = `New balance, ${balanceDisplay}`;
  // Who was paid, not a receipt-email claim: whether Stripe emails a receipt
  // depends on a Stripe account setting the app cannot see.
  const receiptA11y = 'Paid to TGP, through Stripe.';

  return (
    <Animated.View
      style={[styles.successWrap, { opacity: fade }]}
      testID="credit-pack-success"
    >
      <View style={styles.successContent}>
        <Animated.View
          style={[styles.successIconWrap, { transform: [{ scale: iconScale }] }]}
        >
          <Ionicons name="checkmark-circle" size={56} color={colors.success} />
        </Animated.View>
        <Text style={styles.successTitle}>Payment complete</Text>
        <Text style={styles.successBody}>
          {formatCents(amountCents)} of AI credit is on its way to your account. It is added to
          your AI credits once Stripe confirms the payment.
        </Text>

        <View style={styles.metaHairline} />

        <View
          style={styles.metaRow}
          accessible
          accessibilityLabel={balanceA11y}
          testID="credit-pack-success-balance-row"
        >
          <Text style={styles.metaLabel}>New balance</Text>
          <Text style={styles.metaValue} testID="credit-pack-success-balance-value">
            {balanceDisplay}
          </Text>
        </View>

        <View
          style={styles.metaRow}
          accessible
          accessibilityLabel={receiptA11y}
          testID="credit-pack-success-receipt-row"
        >
          <Text style={styles.metaLabel}>Paid to</Text>
          <Text style={styles.metaValue}>TGP, through Stripe</Text>
        </View>
      </View>
    </Animated.View>
  );
}

// ─── styles ─────────────────────────────────────────────────────────────────

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.background },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 12,
      paddingVertical: 10,
      backgroundColor: colors.primaryDark,
    },
    headerBtn: { width: layout.touchMin, height: layout.touchMin, alignItems: 'center', justifyContent: 'center' },
    conciergeHeader: { backgroundColor: colors.background, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
    conciergeHeaderTitle: { ...typography.bodyMd, color: colors.textPrimary },
    conciergeHeading: { ...typography.h2 },
    selectionBody: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 24, paddingBottom: layout.gutter, gap: 16 },
    conciergeBody: { paddingHorizontal: layout.gutter },
    headerTitle: {
      flex: 1,
      color: colors.textOnPrimary,
      fontSize: 17,
      fontWeight: '600',
      textAlign: 'center',
    },
    body: {
      flex: 1,
      paddingHorizontal: 20,
      paddingTop: 24,
      gap: 16,
    },
    centered: { alignItems: 'center', justifyContent: 'center', gap: 12 },
    heading: {
      fontSize: 24,
      fontWeight: '600',
      color: colors.textPrimary,
      letterSpacing: 0.2,
    },
    helper: {
      fontSize: 14,
      color: colors.textSecondary,
      lineHeight: 20,
    },
    customRow: { marginTop: 8, gap: 6 },
    customLabel: { fontSize: 13, color: colors.textSecondary, fontWeight: '600' },
    customInputWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.input,
      paddingHorizontal: 12,
      paddingVertical: 0,
      backgroundColor: colors.surface,
      gap: 6,
    },
    customInputPrefix: {
      color: colors.textSecondary,
      fontSize: 16,
      fontWeight: '600',
    },
    customInput: {
      flex: 1,
      minHeight: layout.touchMin,
      color: colors.textPrimary,
      fontSize: 16,
      paddingVertical: Platform.OS === 'ios' ? 4 : 0,
    },
    customBounds: { fontSize: 12, color: colors.textMuted },
    webview: { flex: 1, backgroundColor: colors.background },
    errorTitle: { fontSize: 18, fontWeight: '600', color: colors.textPrimary },
    errorBody: {
      fontSize: 14,
      color: colors.textSecondary,
      textAlign: 'center',
      lineHeight: 20,
      paddingHorizontal: 32,
    },
    retryBtn: {
      minHeight: layout.touchMin,
      justifyContent: 'center',
      marginTop: 12,
      paddingHorizontal: 24,
      paddingVertical: 12,
      borderRadius: radius.button,
      backgroundColor: colors.primary,
    },
    retryBtnText: {
      color: colors.textOnPrimary,
      fontWeight: '600',
      fontSize: 15,
    },
    secondaryBtn: { minHeight: layout.touchMin, justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 12 },
    secondaryBtnText: { color: colors.primary, fontWeight: '600', fontSize: 15 },
    successWrap: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.background,
    },
    successContent: {
      alignItems: 'stretch',
      gap: 12,
      paddingHorizontal: 24,
      // Cap the width so the meta rows align like a printed receipt
      // rather than stretching edge-to-edge on tablets.
      maxWidth: 360,
      width: '100%',
    },
    successIconWrap: { marginBottom: 4, alignSelf: 'center' },
    // Doctrine §1: display weight ≤ 500. Was '600' (banned for display).
    // Pulls the family + size + letterSpacing from tokens so a future
    // typography change doesn't have to special-case this screen.
    successTitle: {
      ...typography.h2,
      color: colors.textPrimary,
      textAlign: 'center',
    },
    successBody: {
      ...typography.body,
      color: colors.textSecondary,
      textAlign: 'center',
    },
    // R3: quiet receipt rows. Hairline above, label muted on left, value
    // ink on right. Same visual register the rest of the app uses for
    // label/value lists.
    metaHairline: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.border,
      marginVertical: 12,
      width: '100%',
    },
    metaRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'baseline',
      width: '100%',
    },
    metaLabel: {
      ...typography.bodySmall,
      color: colors.textMuted,
    },
    metaValue: {
      ...typography.bodyMd,
      color: colors.textPrimary,
    },
  });
}
