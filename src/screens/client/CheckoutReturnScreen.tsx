/**
 * CheckoutReturnScreen — handles the deep-link return from Stripe Checkout.
 *
 * Routes (the Stripe return scheme minted by packagesApi):
 *   com.growthproject.app://checkout/success?session_id=<sid> → 'success'
 *   com.growthproject.app://checkout/cancel                   → 'cancel'
 *
 * On success we call `GET /v1/checkout/sessions/:id/confirm` (the real
 * CheckoutController confirm route) to verify the session actually
 * completed before showing a celebratory state — Stripe webhooks may not
 * have landed by the time the user is back in the app, so we re-fetch
 * payment status from the backend. On cancel we route back to the
 * packages screen without a celebration.
 *
 * History: this previously did `POST /clients/me/coach/checkout/confirm`,
 * which is both the wrong verb AND a non-existent path on the backend.
 * The 404 used to be swallowed as `reason: 'not_configured'`, which
 * silently kept the buyer in "confirmation pending" forever even though
 * the charge had succeeded. Both bugs are fixed here.
 */

import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Animated, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useNavigation, NavigationProp, ParamListBase, RouteProp, useRoute } from '@react-navigation/native';

import {
  clientPaymentsApi,
  type ClientPaymentStatus,
} from '../../api/clientPaymentsApi';
import { useTheme } from '../../theme/ThemeProvider';
import { PrimaryButton } from '../../ui';
import { PayCard, PayLink, PayLinks, PayLoadingCard, PayPage, PaySeal, payInk, payText } from './packageDetail/PayPage';
import { featureFlags } from '../../config/featureFlags';

type CheckoutReturnRoute = RouteProp<
  Record<string, { outcome?: 'success' | 'cancel'; session_id?: string } | undefined>,
  string
>;

export default function CheckoutReturnScreen() {
  const theme = useTheme();
  const { semanticColors } = theme;
  const body = [payText.body, payText.center, { color: payInk(theme).body }];
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const route = useRoute<CheckoutReturnRoute>();
  const outcome = route.params?.outcome ?? 'success';
  const sessionId = route.params?.session_id;

  const [status, setStatus] = useState<ClientPaymentStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(outcome === 'success');

  // ─── Success peak-moment (PR-18 M1 R2 P0) ────────────────────────────────
  // The paid confirmation is the peak of the buyer journey. Rather than a
  // static icon + line + button (an "Empty Confirmation" anti-pattern), we
  // fire a single calibrated success haptic and animate a brief, premium
  // closure moment: the check badge springs in, then the copy + CTA reveal.
  // Everything degrades to its final state on the first frame when the user
  // has Reduce Motion enabled (or in the test harness), so the screen is
  // never gated on animation completing.
  const badgeScale = useRef(new Animated.Value(0.6)).current;
  const badgeOpacity = useRef(new Animated.Value(0)).current;
  const contentOpacity = useRef(new Animated.Value(0)).current;
  const contentTranslate = useRef(new Animated.Value(12)).current;
  const didCelebrate = useRef(false);
  // PR-15B — once the confirm lands and we have a real ClientPurchase id,
  // we forward the buyer to the PurchaseUnpack screen for the
  // "here's what you just got" moment. The unpack screen is gated behind
  // `featureFlags.deliverables` (same flag the persistent Deliverables
  // surface uses) so this is a no-op in production until ops flips it.
  const [didUnpackNav, setDidUnpackNav] = useState(false);

  useEffect(() => {
    if (outcome !== 'success') return;
    let cancelled = false;
    (async () => {
      // The confirm endpoint reports `paid` but does NOT carry the
      // ClientPurchase row id (see clientPaymentsApi.confirmCheckoutSession
      // — `purchase_id: null` by design). For the PR-15B unpack
      // navigation we need a real purchase id, so on a successful confirm
      // we ALSO call getPaymentStatus() which reads from
      // GET /v1/checkout/purchases and returns the active purchase id.
      // This is one extra call only on the success path; on cancel /
      // missing session id we already did getPaymentStatus directly.
      const confirmRes = sessionId
        ? await clientPaymentsApi.confirmCheckoutSession(sessionId)
        : await clientPaymentsApi.getPaymentStatus();
      if (cancelled) return;
      if (!confirmRes.ok) {
        if (confirmRes.reason === 'not_configured') {
          setError(
            'Payment status could not be checked in this version. Open Membership to check your plan, or contact support.',
          );
        } else {
          setError(confirmRes.message);
        }
        setLoading(false);
        return;
      }
      let confirmedStatus = confirmRes.data;
      // If we don't already have a purchase_id (confirm response doesn't
      // include it), reconcile with getPaymentStatus() to find the active
      // ClientPurchase row id.
      if (!confirmedStatus.purchase_id) {
        const statusRes = await clientPaymentsApi.getPaymentStatus();
        if (cancelled) return;
        if (statusRes.ok && statusRes.data.purchase_id) {
          confirmedStatus = {
            ...confirmedStatus,
            purchase_id: statusRes.data.purchase_id,
            package_id: confirmedStatus.package_id ?? statusRes.data.package_id,
            package_name:
              confirmedStatus.package_name ?? statusRes.data.package_name,
            current_period_end:
              confirmedStatus.current_period_end ??
              statusRes.data.current_period_end,
          };
        }
      }
      setStatus(confirmedStatus);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [outcome, sessionId]);

  // PR-15B nav handoff: once we have a confirmed `paid` status + a real
  // ClientPurchase id and the deliverables flag is enabled, swap the
  // unpack screen IN PLACE of the confirmation screen. We use
  // `navigation.replace` (when available on the native stack) instead
  // of `navigate` so a back-swipe from PurchaseUnpack lands on the
  // caller (More tab / packages screen / deep-link origin), not on
  // the bare "You are subscribed" confirm screen — the buyer just
  // completed the purchase, so re-presenting the confirm state on
  // back-swipe would be a weird dead-end. Falls back to `navigate` on
  // navigator types that don't expose `replace` (bottom-tab parents).
  useEffect(() => {
    if (didUnpackNav) return;
    if (!featureFlags.deliverables) return;
    if (outcome !== 'success') return;
    if (!status) return;
    const isPaying = status.state === 'active' || status.state === 'trialing';
    if (!isPaying) return;
    if (!status.purchase_id) return;
    setDidUnpackNav(true);
    const params = {
      purchaseId: status.purchase_id,
      packageName: status.package_name ?? undefined,
    };
    const navAny = navigation as unknown as {
      replace?: (n: string, p: typeof params) => void;
      navigate: (n: string, p: typeof params) => void;
    };
    if (typeof navAny.replace === 'function') {
      navAny.replace('PurchaseUnpack', params);
    } else {
      navAny.navigate('PurchaseUnpack', params);
    }
  }, [didUnpackNav, outcome, status, navigation]);

  const isPaying = status?.state === 'active' || status?.state === 'trialing';

  // Fire the success haptic + reveal animation exactly once, the moment a
  // confirmed paying state lands. Guarded by `didCelebrate` so a re-render
  // (or a status reconcile) cannot double-fire the haptic.
  useEffect(() => {
    if (outcome !== 'success') return;
    if (loading || error) return;
    if (!isPaying) return;
    if (didCelebrate.current) return;
    didCelebrate.current = true;

    // Success haptic — fire-and-forget; never block the UI on it and never
    // let a missing haptic engine (simulator) throw.
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
      () => {},
    );

    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduceMotion) => {
        if (cancelled) return;
        if (reduceMotion) {
          badgeScale.setValue(1);
          badgeOpacity.setValue(1);
          contentOpacity.setValue(1);
          contentTranslate.setValue(0);
          return;
        }
        Animated.sequence([
          Animated.parallel([
            Animated.spring(badgeScale, {
              toValue: 1,
              friction: 5,
              tension: 120,
              useNativeDriver: true,
            }),
            Animated.timing(badgeOpacity, {
              toValue: 1,
              duration: 220,
              useNativeDriver: true,
            }),
          ]),
          Animated.parallel([
            Animated.timing(contentOpacity, {
              toValue: 1,
              duration: 280,
              useNativeDriver: true,
            }),
            Animated.timing(contentTranslate, {
              toValue: 0,
              duration: 280,
              useNativeDriver: true,
            }),
          ]),
        ]).start();
      })
      .catch(() => {
        // If the reduce-motion probe fails, fall back to the final state so
        // the confirmation is never stuck invisible.
        badgeScale.setValue(1);
        badgeOpacity.setValue(1);
        contentOpacity.setValue(1);
        contentTranslate.setValue(0);
      });
    return () => {
      cancelled = true;
    };
  }, [
    outcome,
    loading,
    error,
    isPaying,
    badgeScale,
    badgeOpacity,
    contentOpacity,
    contentTranslate,
  ]);

  const goUnpack = () => {
    // Primary next-step: take the buyer straight into "here's what you got"
    // when we have a real purchase to unpack and the deliverables surface is
    // live. Otherwise fall back to home. Only ONE primary decision is shown.
    if (featureFlags.deliverables && status?.purchase_id) {
      const params = {
        purchaseId: status.purchase_id,
        packageName: status.package_name ?? undefined,
      };
      const navAny = navigation as unknown as {
        replace?: (n: string, p: typeof params) => void;
        navigate: (n: string, p: typeof params) => void;
      };
      if (typeof navAny.replace === 'function') navAny.replace('PurchaseUnpack', params);
      else navAny.navigate('PurchaseUnpack', params);
      return;
    }
    goHome();
  };

  const goPackages = () => {
    // The packages screen lives on the MoreStack; navigate via parent to hop tabs.
    const parent = navigation.getParent?.();
    if (parent?.navigate) {
      parent.navigate('MoreTab', { screen: 'ClientPackages' });
    } else {
      navigation.navigate('ClientPackages' as never);
    }
  };
  const goHome = () => {
    const parent = navigation.getParent?.();
    if (parent?.navigate) {
      parent.navigate('Home');
    } else {
      navigation.navigate('Home' as never);
    }
  };

  if (outcome === 'cancel') {
    return (
      <PayPage title="Checkout canceled" footer={<PrimaryButton label="Back to plans" onPress={goPackages} haptic={false} />}>
        <PayCard edge="top" style={styles.card}>
          <PaySeal icon="close" />
          <Text style={body}>
            No charge was made. You can try again whenever you're ready.
          </Text>
        </PayCard>
      </PayPage>
    );
  }

  if (loading) {
    return (
      <PayPage title="Confirming payment…">
        <ActivityIndicator color={semanticColors.accent} size="large" style={styles.checking} />
        <Text style={body}>
          Checking payment and access status.
        </Text>
        <View style={styles.still}><PayLoadingCard edge="none" testID="checkout-return-loading" /></View>
      </PayPage>
    );
  }

  if (error) {
    return (
      <PayPage title="Payment confirmation unavailable" footer={<PrimaryButton label="Go to home" onPress={goHome} haptic={false} />}>
        <PayCard edge="top" style={styles.card}>
          <PaySeal icon="alert" />
          <Text style={body}>
            The app could not verify this payment. {error}
          </Text>
          <Text style={body}>
            Check Membership for the current plan status. Contact support if a
            charge appears without access.
          </Text>
        </PayCard>
      </PayPage>
    );
  }

  // Confirmed-paid peak moment. The check badge springs in, then the
  // package-specific copy + single primary next-step reveal. One primary
  // decision only ("See what's included" when there's something to unpack,
  // else "Go to home"); a quiet secondary link is non-competing.
  if (isPaying) {
    const packageName = status?.package_name?.trim();
    const hasUnpack = featureFlags.deliverables && !!status?.purchase_id;
    const primaryLabel = hasUnpack ? "See what's included" : 'Go to home';
    const reveal = { opacity: contentOpacity, transform: [{ translateY: contentTranslate }] };
    return (
      <PayPage
        eyebrow="You're in"
        title={packageName ? `Welcome to ${packageName}` : "You're subscribed"}
        footer={
          <Animated.View style={reveal}>
            <PrimaryButton label={primaryLabel} onPress={hasUnpack ? goUnpack : goHome} haptic={false} />
            {hasUnpack ? <PayLinks><PayLink label="Go to home" onPress={goHome} /></PayLinks> : null}
          </Animated.View>
        }
      >
        <PayCard edge="top" style={styles.card}>
          <Animated.View style={{ opacity: badgeOpacity, transform: [{ scale: badgeScale }] }}>
            <PaySeal icon="checkmark" filled />
          </Animated.View>
          <Animated.View style={reveal}>
            <Text style={body}>
              {packageName
                ? `Your spot in ${packageName} is confirmed. Here's what happens next.`
                : 'Your subscription is confirmed. Here\'s what happens next.'}
            </Text>
          </Animated.View>
        </PayCard>
      </PayPage>
    );
  }

  // Paid but not yet entitled (webhook lag) — calm "almost there" state.
  return (
    <PayPage title="Access not confirmed" footer={<PrimaryButton label="Go to home" onPress={goHome} haptic={false} />}>
      <PayCard edge="top" style={styles.card}>
        <PaySeal icon="time-outline" />
        <Text style={body}>
          {status?.package_name
            ? `Access to ${status.package_name} is not confirmed yet. Check Membership for the current plan status.`
            : 'Access is not confirmed yet. Check Membership for the current plan status.'}
        </Text>
      </PayCard>
    </PayPage>
  );
}

const styles = StyleSheet.create({
  card: { gap: 16, paddingVertical: 24 },
  checking: { marginTop: 24, marginBottom: 8 },
  still: { marginTop: 16 },
});
