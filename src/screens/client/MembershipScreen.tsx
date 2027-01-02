/**
 * MembershipScreen — the client's membership and access surface.
 *
 * CF-MONEY-MEMBER-128 (FW-MONEY-128 B-3, U-4): STATUS is the client's real
 * plan, never the coach link alone. The plan read is
 * clientPaymentsApi.getPaymentStatus() (purchases joined with the coach's
 * packages); when it fails, the server entitlement the app already holds
 * (useEntitlement) decides, and an unknown state says so. The one forest
 * primary action opens ClientPackages, where Your plans holds the next
 * charge, Update card and End my plan. Pull to refresh and coming back to
 * the screen read everything again. Billing actions stay on ClientPackages.
 */

import React, { useCallback, useEffect, useState, useRef } from 'react';
import { View, Text, StyleSheet, Linking, RefreshControl } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation, NavigationProp, ParamListBase } from '@react-navigation/native';
import HapticPressable from '../../components/HapticPressable';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { readUserCacheSync } from '../../lib/userCache';
import { aiApi, AIStructuredContext, usersApi } from '../../services/api';
import { clientPaymentsApi, type ClientPaymentStatus, type PaymentsResult } from '../../api/clientPaymentsApi';
import { useEntitlement } from '../../entitlements/EntitlementProvider';
import { nonP2PPurchasesHidden } from '../../config/purchaseSurfaces';
import { BILLING_PAUSED } from '../../lib/planTerms';
import { HELP_CONTACT_URL } from '../../config/env';

import { layout, radius, typography } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeProvider';
import { HapticService } from '../../ui/haptics/haptics.service';
import { PayCard, PayDash, PayLoadingCard, PayPage, PayRowFace, PaySection, payText, usePayInk } from './packageDetail/PayPage';
import { nameOrNull } from '../../utils/userName';
type FoundingInfo = { rank: number; total: number; isFoundingMember: boolean };
type PlanRead = PaymentsResult<ClientPaymentStatus>;

export interface MembershipStatusView {
  value: string;
  planName: string | null;
  detail: string | null;
  /** A plan is on the account (it may be ending or past due). */
  hasPlan: boolean;
}

function formatDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

/**
 * The plan's one line: the rules and words of ClientPackages' Current plan
 * line (currentPlanLine), kept here so Membership does not depend on that
 * screen's module.
 */
function planLine(d: ClientPaymentStatus): string | null {
  if (d.state === 'past_due') return 'To keep this plan, update your card in Your plans.';
  if (d.state === 'canceled' || d.cancel_at_period_end) {
    const ends = formatDate(d.current_period_end) ?? formatDate(d.access_expires_at);
    return ends
      ? `Ends ${ends}. Nothing more is charged.`
      : 'Ends at the close of this period. Nothing more is charged.';
  }
  if (d.billing_paused) return BILLING_PAUSED;
  const trialEnds = d.state === 'trialing' ? formatDate(d.trial_ends_at) : null;
  if (trialEnds) return `Trial ends ${trialEnds}`;
  const renews = formatDate(d.current_period_end);
  if (renews) return `Renews ${renews}`;
  const until = formatDate(d.access_expires_at);
  return until ? `Access until ${until}` : null;
}

/** B-3: what STATUS says. A coach link alone is never Active. */
export function membershipStatus(input: {
  hasCoach: boolean;
  coachName: string | null | undefined;
  plan: PlanRead | null;
  entitlementActive: boolean | null;
}): MembershipStatusView {
  const { hasCoach, coachName, plan, entitlementActive } = input;
  if (!hasCoach) {
    return {
      value: 'Awaiting coach access',
      planName: null,
      detail: 'Access starts when a coach invite is attached to this account.',
      hasPlan: false,
    };
  }
  if (plan !== null && plan.ok && plan.data.state !== 'none') {
    return {
      value: plan.data.state === 'past_due' ? 'Payment did not go through' : 'Active',
      planName: plan.data.package_name,
      detail: planLine(plan.data),
      hasPlan: true,
    };
  }
  // B-535-SOL-D-130-1 (Sol): a plan read that succeeded and found no plan is the truth. The entitlement the
  // app already holds can predate a refund, so it decides only while the plan read is missing or failed.
  if (entitlementActive === true && !plan?.ok) {
    return {
      value: 'Active',
      planName: null,
      detail: coachName ? `Access provided by ${coachName}.` : 'Access provided by your coach.',
      hasPlan: false,
    };
  }
  if (plan?.ok || entitlementActive === false) {
    return {
      value: 'No active plan',
      planName: null,
      detail: 'To start one, open View coaching plans or message your coach.',
      hasPlan: false,
    };
  }
  return { value: 'Status unavailable', planName: null, detail: null, hasPlan: false };
}

export default function MembershipScreen() {
  const { semanticColors } = useTheme();
  const ink = usePayInk();
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const currentUser = useCurrentUser();
  const { entitlementActive, refreshEntitlement } = useEntitlement();
  const [coach, setCoach] = useState<AIStructuredContext['coach'] | null>(null);
  const [founding, setFounding] = useState<FoundingInfo | null>(null);
  const [plan, setPlan] = useState<PlanRead | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [reachable, setReachable] = useState(true);
  const mounted = useRef(true);
  const loadedOnce = useRef(false);
  const saysNoneYet = useRef(false);

  // The reads are independent and run in parallel; any one may fail without
  // blanking the screen.
  const load = useCallback(async () => {
    const [ctxResult, foundingResult, planResult] = await Promise.allSettled([
      aiApi.getStructuredContext(),
      usersApi.getFoundingNumber(),
      clientPaymentsApi.getPaymentStatus(),
    ]);
    if (!mounted.current) return;
    if (ctxResult.status === 'fulfilled') {
      setCoach(ctxResult.value.data?.coach ?? null);
    }
    if (foundingResult.status === 'fulfilled') {
      setFounding(foundingResult.value.data ?? null);
    }
    setPlan(
      planResult.status === 'fulfilled'
        ? planResult.value
        : { ok: false, reason: 'error', message: 'Plan details could not be loaded.' },
    );
    // Both failing is the unreachable state; one alone still leaves useful data.
    setReachable(!(ctxResult.status === 'rejected' && foundingResult.status === 'rejected'));
    loadedOnce.current = true;
    setLoading(false);
  }, []);

  useEffect(() => {
    mounted.current = true;
    void load();
    return () => {
      mounted.current = false;
    };
  }, [load]);

  // Back from Your plans (a plan bought or ended, a card updated): read it again. "No active plan" and "Awaiting coach
  // access" are not said while that read runs: the plan may have been bought, or the coach joined, on another page.
  useFocusEffect(
    useCallback(() => {
      if (!loadedOnce.current) return;
      if (saysNoneYet.current) setLoading(true);
      void load();
    }, [load]),
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([load(), refreshEntitlement()]);
    if (mounted.current) setRefreshing(false);
  }, [load, refreshEntitlement]);

  const coachName = nameOrNull(coach?.name) ?? coach?.business_name;
  // Joining a coach on another tab writes the coach on this phone, not into the account this page took when it opened.
  const hasCoach = Boolean((readUserCacheSync() ?? currentUser)?.coach_id);
  const status = membershipStatus({ hasCoach, coachName, plan, entitlementActive });
  saysNoneYet.current = status.value === 'No active plan' || status.value === 'Awaiting coach access';
  const notice =
    hasCoach && plan !== null && !plan.ok
      ? 'Plan details could not be loaded. Pull down to try again.'
      : !reachable
        ? 'Some details could not be loaded. Pull down to try again.'
        : null;
  const plansLabel = status.hasPlan ? 'Your plans' : 'View coaching plans';
  const memberSince = currentUser?.createdAt
    ? new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(
        new Date(currentUser.createdAt),
      )
    : null;

  // The masthead's Back keeps the light touch this page's Back always had.
  const onBack = () => {
    void HapticService.softImpact();
    navigation.goBack();
  };

  const onContactCoach = () => {
    // The Messages screen is the in-app channel to the coach. It's already
    // registered on the Home stack — go to the Home tab and push Messages.
    const parent = navigation.getParent?.();
    if (parent?.navigate) {
      parent.navigate('Home', { screen: 'Messages' });
    } else {
      navigation.navigate('Messages' as never);
    }
  };

  const small = [payText.small, { color: ink.quiet }];
  const serif = [payText.cardTitle, { color: semanticColors.textPrimary }];

  return (
    <PayPage
      testID="membership"
      title="Membership"
      coach={coachName ?? null}
      onBack={onBack}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={semanticColors.accent} />
      }
    >
      {loading ? (
        <PayLoadingCard testID="membership-loading" />
      ) : (
        <>
          <PayCard edge="left">
            {/* Status: the real plan (B-3) */}
            <View style={styles.status} testID="membership-status">
              <Text style={[typography.eyebrow, { color: ink.quiet }]}>STATUS</Text>
              {status.planName ? (
                <View style={styles.statusRow}>
                  <View style={[styles.dot, { borderColor: semanticColors.accentText }, status.value === 'Active' && { backgroundColor: semanticColors.accentText }]} />
                  <Text style={[styles.statusText, { color: semanticColors.textPrimary }]}>{status.value}</Text>
                </View>
              ) : (
                <Text style={serif}>{status.value}</Text>
              )}
              {status.planName ? <Text style={serif}>{status.planName}</Text> : null}
              {status.detail ? <Text style={[payText.body, { color: ink.body }]}>{status.detail}</Text> : null}
              {notice ? (
                <Text style={small} accessibilityLiveRegion="polite">
                  {notice}
                </Text>
              ) : null}
              {founding?.isFoundingMember && founding.rank > 0 ? (
                <View style={styles.statusRow}>
                  <Ionicons name="bookmark" size={14} color={semanticColors.accentText} />
                  <Text style={[small, styles.shrink]}>
                    Founding member · No. {founding.rank} of {founding.total}
                  </Text>
                </View>
              ) : null}
            </View>

            {/* The one forest primary action (U-4): ClientPackages, where Your
                plans holds the next charge, Update card and End my plan. */}
            <HapticPressable
              intent="medium"
              style={[styles.primaryAction, { backgroundColor: semanticColors.accent }]}
              onPress={() => navigation.navigate('ClientPackages')}
              accessibilityRole="button"
              accessibilityLabel={plansLabel}
              accessibilityHint="Opens your plans and the plans your coach offers"
              testID="membership-plans"
            >
              <Text style={[styles.primaryActionLabel, { color: semanticColors.textOnAccent }]}>{plansLabel}</Text>
            </HapticPressable>

            {/* Detail rows */}
            <View>
              {currentUser?.email ? (
                <DetailRow label="ACCOUNT" value={currentUser.email} />
              ) : null}
              {coachName ? <DetailRow label="COACH" value={coachName} /> : null}
              {memberSince ? (
                <DetailRow label="MEMBER SINCE" value={memberSince} />
              ) : null}
            </View>
          </PayCard>

          {/* How it works */}
          <View style={styles.explain}>
            <PaySection>How access works</PaySection>
            <Text style={[payText.body, { color: ink.body }]}>
              TGP Fitness is a coach-managed platform. Your coach
              invites you, sets your training and nutrition plan, and may
              offer plans you can buy in the app. A plan bought in the app
              shows above. A renewing plan can be ended at any time in Your
              plans. For questions about a plan, message your coach.
            </Text>
          </View>

          <View>
            <HapticPressable
              intent="light"
              style={[styles.row, { borderBottomColor: semanticColors.border }]}
              onPress={onContactCoach}
              accessibilityRole="button"
              accessibilityLabel="Message your coach"
              accessibilityHint="Opens the in-app messages channel to your coach"
            >
              <PayRowFace icon="chatbubble-outline" label="Message your coach" />
            </HapticPressable>

            {/* Secondary — the contact support page for general inquiries.
                HUNT-09-124: the site root is not a page (it answers "Page
                not available"), so this opens /help/contact.
                Audit #304 C2: not rendered on hidden iOS builds. A website
                link from the membership/billing context reads as steering to
                an external purchase (Guideline 3.1.1). The permitted 1:1
                coaching path is the in-app ClientPackages screen. */}
            {nonP2PPurchasesHidden() ? null : (
              <HapticPressable
                testID="membership-website-link"
                intent="light"
                style={[styles.row, { borderBottomColor: semanticColors.border }]}
                onPress={() =>
                  Linking.openURL(HELP_CONTACT_URL).catch(() => undefined)
                }
                accessibilityRole="link"
                accessibilityLabel="Contact support"
                accessibilityHint="Opens the contact support page in your browser"
              >
                <PayRowFace icon="help-circle-outline" label="Contact support" />
              </HapticPressable>
            )}
          </View>
        </>
      )}
    </PayPage>
  );
}

/** A fact of the card over its dashed line; a value too long for its line moves under its label, never cut. */
function DetailRow({ label, value }: { label: string; value: string }) {
  const { semanticColors } = useTheme();
  return (
    <>
      <View style={styles.detailRow}>
        <Text style={[typography.eyebrow, { color: usePayInk().quiet }]}>{label}</Text>
        <Text style={[payText.small, styles.detailValue, { color: semanticColors.textPrimary }]}>{value}</Text>
      </View>
      <PayDash />
    </>
  );
}

const styles = StyleSheet.create({
  status: { gap: 6 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  statusText: { ...typography.bodyMd, lineHeight: 22, letterSpacing: 0, flexShrink: 1 },
  shrink: { flexShrink: 1 },
  dot: { width: 8, height: 8, borderRadius: radius.chip, borderWidth: 1.5 },
  primaryAction: { borderRadius: radius.button, minHeight: layout.buttonHeight, paddingVertical: 14, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  primaryActionLabel: { ...typography.bodyMd, lineHeight: 22, textAlign: 'center' },
  detailRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 16, rowGap: 2, paddingVertical: 11 },
  detailValue: { flexGrow: 1, flexShrink: 0, maxWidth: '100%', minWidth: 0, textAlign: 'right' }, // shrink 0: with 1 a phone never turns the row
  explain: { gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: layout.rowMinHeight, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth },
});
