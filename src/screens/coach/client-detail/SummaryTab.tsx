import React from 'react';
import { Text, TouchableOpacity, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import CoachAiSection from '../../../components/coach/CoachAiSection';
import RomanFace from '../../../components/roman/RomanFace';
import { consultationQueryKey, loadClientConsultation } from '../../../api/coachConsultationApi';
import { MAYBE_OLD, UNREAD, foodLimitsOf, limitsInFile, ownWords, saysSomethingElse } from '../../../utils/coach/foodLimits';
import type { ThemeColors } from '../../../theme/ThemeProvider';
import type { ClientProfile, WeightLog } from '../../../types';
import type { FileAnswer } from './useClientDetailData';
import { LARGE_TEXT, type ClientDetailStyles } from './styles';
import { MacroCard } from './MacroCard';
import { ProfileRow } from './ProfileRow';
import { ConsultationSummaryCard } from './ConsultationSummaryCard';
import { useCurrentMacrosForClient } from '../../../hooks/useMacros';
import { buildProfileRows, type ProfileValues } from '../../client/profileDisplay';
import { screenById } from '../../../lib/consultation/definitions';
import { useCoachTeamStatus } from '../../../hooks/useCoachRoleType';
import { useHeadCoachHandlesMoney } from '../../../lib/money/headCoachRole';
import { resolveCoachTargets } from '../../../utils/coach/foodReview';
import { notKnownLine, type NotKnown } from '../../../utils/log/notKnown';

/**
 * The rows of "Profile", from the client's row as the server stores it (its prisma/schema.prisma, UserProfile), in the
 * words the client reads on Profile and, for fitness, at sign-up. The server fills goal, activity and fitness in before
 * anyone is asked: they are the client's own only once sign-up is finished. Weights are pounds, as on every coach page.
 * The profile keeps the weight of sign-up or Edit profile, so "Weight" is the newest day the client weighed in on, the one the
 * tab Progress calls Latest; without a weigh-in in the answer the profile's own stands under its own name.
 */
function profileFacts(row: ProfileValues | null, weighIns: WeightLog[]): [string, string | undefined][] {
  const said = (values: ProfileValues | null, label: string) => buildProfileRows(null, values).find((r) => r.label === label && !r.missing)?.value;
  const says = (label: string) => said(row, label);
  const newest = [...weighIns].sort((a, b) => a.date.localeCompare(b.date)).pop();
  const weighed = said({ current_weight_lbs: newest?.weight }, 'Current weight');
  const kept = says('Current weight');
  const own = (value: string | undefined) => (row?.onboardingCompleted === true ? value : undefined);
  const fitness = screenById('T1')?.options?.find((o) => o.value === (row as { workout_experience?: string } | null)?.workout_experience)?.label;
  return [
    ['Goal', own(says('Goal'))], ['Activity', own(says('Activity level'))], [weighed || !kept ? 'Weight' : 'Profile weight', weighed ?? kept],
    ['Target', says('Target weight')], ['Fitness', own(fitness)],
  ];
}

/** "Something else" in the file: what the client wrote, from the sign-up answers, which the card under it reads too. */
function SomethingElseRow({ clientId, says }: { clientId: string; says: (other?: string) => string }) {
  const { data } = useQuery({ queryKey: consultationQueryKey(clientId), queryFn: () => loadClientConsultation(clientId), meta: { persist: false }, retry: false, staleTime: 30_000 });
  return <ProfileRow label="Food limits" value={says(data?.kind === 'ok' ? ownWords(data.view) : undefined)} />;
}

export function SummaryTab({
  profile,
  answer,
  weightLogs,
  totals,
  clientId,
  clientName,
  nudgeSuccess,
  onOpenMessages,
  onOpenNudge,
  nudgeClosed,
  onOpenMacrosReview,
  onOpenWorkoutBuilder,
  onOpenAskAi,
  onOpenPayments,
  onBook,
  openWorkoutRequest,
  onWorkoutRequestHandled,
  colors,
  styles,
}: {
  profile: ClientProfile | null;
  /** What the last read of the file brought: `none` is no answer, `old` an answer of before. */
  answer: FileAnswer;
  weightLogs: WeightLog[];
  totals: { calories: number; protein: number; carbs: number; fat: number; notKnown?: NotKnown | null };
  clientId: string;
  clientName: string;
  nudgeSuccess: boolean;
  onOpenMessages: () => void;
  /** NUDGE-GATE-M: omitted (no Send Nudge) unless the server has answered that this pair is open. */
  onOpenNudge?: () => void;
  /** NUDGE-GATE-M: the chat's closed line, drawn under the actions when a block either way closes the pair. */
  nudgeClosed?: React.ReactNode;
  onOpenMacrosReview: () => void;
  onOpenWorkoutBuilder: () => void;
  /**
   * Stream 2 — opens the AskAiActionSheet for this client. Optional so
   * existing usages of SummaryTab in other contexts (e.g. unit tests
   * that don't mount the sheet wiring) don't have to supply it. When
   * omitted, the "Ask AI" pill is not shown.
   */
  onOpenAskAi?: () => void;
  /** COACH-PAY-M-130: opens the client's payments; omitted (no pill) while coach_payment_actions is off. */
  onOpenPayments?: () => void;
  /** COACH-BOOK-M: books a session with this client; absent (no pill) while the pair is not known to be open, and for an archived client. */
  onBook?: () => void;
  /** AIB-6: open the AI program generator once (from the Workouts tab entry). */
  openWorkoutRequest?: boolean;
  onWorkoutRequestHandled?: (opened: boolean) => void;
  colors: ThemeColors;
  styles: ClientDetailStyles;
}) {
  const large = useWindowDimensions().fontScale > LARGE_TEXT;
  const pill = [styles.actionPill, large && styles.wholeRow];
  const currentTarget = useCurrentMacrosForClient(clientId);
  const targets = !currentTarget.isLoading && !currentTarget.isError
    ? resolveCoachTargets(currentTarget.data, profile)
    : null;
  const calTarget = targets?.calories ?? 0;
  const without = notKnownLine(totals.notKnown);
  const calPct = calTarget > 0 ? Math.round((totals.calories / calTarget) * 100) : 0;
  const limits = answer === 'none' ? UNREAD : foodLimitsOf(profile);
  const saysLimits = (other?: string) => `${limitsInFile(limits, clientName.split(' ')[0], other)}${answer === 'old' && limits.kind !== 'unread' ? `. ${MAYBE_OLD}` : ''}`;

  return (
    <>
      {/* Calorie Ring Card */}
      <View style={styles.calorieCard}>
        <View style={[styles.calorieMain, large && [styles.wraps, { justifyContent: 'center' }]]}>
          <Text style={styles.calorieValue}>{Math.round(totals.calories)}</Text>
          <Text style={styles.calorieTarget}>/ {calTarget || '—'} kcal</Text>
        </View>
        <View style={styles.caloriePctBg}>
          <View style={[styles.caloriePctFill, { width: `${Math.min(100, calPct)}%` }]} />
        </View>
        <Text style={styles.caloriePctText}>
          {currentTarget.isLoading ? 'Loading daily target…'
            : currentTarget.isError ? 'Daily target unavailable'
            : calTarget > 0 ? `${calPct}% of daily target` : 'No daily target available'}
        </Text>
        {currentTarget.isError ? (
          <TouchableOpacity style={styles.textAction} onPress={() => void currentTarget.refetch()} accessibilityRole="button">
            <Text style={styles.actionPillText}>Retry target</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Macro Cards */}
      <View style={[styles.macroGrid, large && { flexWrap: 'wrap' }]}>
        <MacroCard label="Protein" value={totals.protein} target={targets?.protein ?? undefined} unit="g" color={colors.protein} />
        <MacroCard label="Carbs" value={totals.carbs} target={targets?.carbs ?? undefined} unit="g" color={colors.carbs} />
        <MacroCard label="Fat" value={totals.fat} target={targets?.fat ?? undefined} unit="g" color={colors.fat} />
      </View>
      {without ? <Text style={[styles.caloriePctText, { marginTop: -10, marginBottom: 20 }]}>{without}</Text> : null}

      {/* Profile Info */}
      <Text style={styles.sectionTitle}>Profile</Text>
      <View style={styles.profileGrid}>
        {profileFacts(profile as unknown as ProfileValues | null, weightLogs).map(([label, value]) => (
          <ProfileRow key={label} label={label} value={value ?? '—'} />
        ))}
      </View>

      {/* B14, FOOD-LIMITS-M: what the client cannot or will not eat, before the coach gives a meal plan. */}
      <View ph-no-capture style={styles.profileGrid}>
        {saysSomethingElse(limits) ? <SomethingElseRow clientId={clientId} says={saysLimits} /> : <ProfileRow label="Food limits" value={saysLimits()} />}
      </View>

      {/* S-REACH: the client's consultation answers, one tap away. */}
      <ConsultationSummaryCard clientId={clientId} clientName={clientName} colors={colors} />

      {/* Coach → Client actions */}
      <Text style={styles.sectionTitle}>Actions</Text>
      <View style={styles.actionsRow}>
        <TouchableOpacity
          style={pill}
          onPress={onOpenMessages}
          accessibilityRole="button"
          accessibilityLabel="Open messages"
        >
          <Ionicons name="chatbubble-outline" size={18} color={colors.primary} />
          <Text style={styles.actionPillText}>Messages</Text>
        </TouchableOpacity>
        {onOpenNudge ? (
          <TouchableOpacity
            style={pill}
            onPress={onOpenNudge}
            accessibilityRole="button"
            accessibilityLabel="Send nudge notification"
          >
            <Ionicons name="notifications-outline" size={18} color={colors.primary} />
            <Text style={styles.actionPillText}>Send Nudge</Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity
          style={pill}
          onPress={onOpenMacrosReview}
          accessibilityRole="button"
          accessibilityLabel="Review client macros"
        >
          <Ionicons name="nutrition-outline" size={18} color={colors.primary} />
          <Text style={styles.actionPillText}>Macros</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={pill}
          onPress={onOpenWorkoutBuilder}
          accessibilityRole="button"
          accessibilityLabel="Open client workouts"
        >
          <Ionicons name="barbell-outline" size={18} color={colors.primary} />
          <Text style={styles.actionPillText}>Workouts</Text>
        </TouchableOpacity>
        {onOpenPayments ? <PaymentsPill onPress={onOpenPayments} colors={colors} styles={styles} style={pill} /> : null}
        {/* Stream 2 — opens the Ask-AI sheet. Shown only when a caller wires
            it; ClientDetailScreen does not (see the note there). */}
        {onOpenAskAi ? (
          <TouchableOpacity
            style={pill}
            onPress={onOpenAskAi}
            accessibilityRole="button"
            accessibilityLabel="Ask Roman to draft a check-in nudge"
            testID="summary-tab-ask-ai-pill"
          >
            <RomanFace size={20} />
            <Text style={styles.actionPillText}>Ask Roman</Text>
          </TouchableOpacity>
        ) : null}
        {/* Last: it comes in when the server has answered, and moves nothing. */}
        {onBook ? (
          <TouchableOpacity style={styles.actionPill} onPress={onBook} accessibilityRole="button" accessibilityLabel="Book a session">
            <Ionicons name="calendar-outline" size={18} color={colors.primary} />
            <Text style={styles.actionPillText}>Book a session</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      {nudgeClosed ?? null}
      {nudgeSuccess && (
        <View style={styles.successBanner} accessibilityLiveRegion="polite">
          <Ionicons name="checkmark-circle" size={16} color={colors.success} />
          <Text style={styles.successBannerText}>Nudge sent</Text>
        </View>
      )}

      {/* Coach AI v1 — generate workout / weekly insight drafts.
          Hides the CTAs when /coach/ai/status reports ready=false. */}
      <CoachAiSection
        clientId={clientId}
        clientName={clientName}
        openWorkoutRequest={openWorkoutRequest}
        onWorkoutRequestHandled={onWorkoutRequestHandled}
      />
    </>
  );
}

/**
 * COACH-PAY-M-130: hidden for an active sub-coach, whose head coach's practice
 * handles money (every payments route answers 403 sub_coach_billing_blocked).
 * Mounted only while coach_payment_actions is on, so the roster read runs then.
 */
function PaymentsPill({ onPress, colors, styles, style }: { onPress: () => void; colors: ThemeColors; styles: ClientDetailStyles; style: StyleProp<ViewStyle> }) {
  const team = useCoachTeamStatus();
  const headCoachHandlesMoney = useHeadCoachHandlesMoney();
  if (team.role === 'sub_coach' || headCoachHandlesMoney) return null;
  return (
    <TouchableOpacity
      style={style}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Open payments, refunds and billing"
      testID="summary-tab-payments-pill"
    >
      <Ionicons name="card-outline" size={18} color={colors.primary} />
      <Text style={styles.actionPillText}>Payments</Text>
    </TouchableOpacity>
  );
}
