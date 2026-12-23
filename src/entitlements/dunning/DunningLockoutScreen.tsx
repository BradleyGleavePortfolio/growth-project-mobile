import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useTheme } from '../../theme/ThemeProvider';
import { PayCard, PayLink, PayLinks, PayPage, PayRow, PaySection, payText, usePayInk } from '../../screens/client/packageDetail/PayPage';
import { PrimaryButton, useScreenInsets } from '../../ui';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { formatDunningAmount, formatDunningDate, type ClientDunningStatus } from './dunningApi';
import { SupportEmailFallback, useSupportEmail } from '../../components/support/SupportEmailFallback';
import { SUPPORT_EMAIL } from '../../constants/support';
import { cancelOutcomeCopy, disputePauseFacts, type DunningErrorCopy } from './dunningErrorCopy';
import { dunningLockoutStore } from './dunningLockoutStore';
import type { EndPlanOwner, EndPlanResult } from './DunningLockoutProvider';

export interface DunningLockoutScreenProps {
  status: ClientDunningStatus | null;
  loadError: DunningErrorCopy | null;
  refreshing: boolean;
  onRefresh: () => Promise<void> | void;
  /** Opens the native Update card screen (reachable while locked). */
  onUpdateCard: (surface: string) => void;
  /**
   * 2A: void the unpaid invoice and end the plan now. `owner` is bound when
   * the confirmation opens (B-353-2): a retired owner sends nothing.
   */
  onEndPlan: (surface: string, owner: EndPlanOwner) => Promise<EndPlanResult>;
  onMessageCoach: () => void;
  onOpenDataExport: () => void;
  onOpenDeleteAccount: () => void;
  onSignOut: () => void;
  /** Request id of the 403 that locked the app, for the support email. */
  supportReference: string | null;
  /** Set over a screen that stays open while locked: Back returns there. */
  onBack?: () => void;
  /** Own logging stays open (owner ruling 2026-10-08 23:5x); the lockout covers the tab bar. */
  onOpenFood?: () => void;
  onOpenTrain?: () => void;
  /** Habits and the daily check-in (Home > Habits), basic self logging too. */
  onOpenHabits?: () => void;
}

/**
 * True when the bank opened a dispute or an inquiry about a payment
 * (R-DISPUTE-PAUSE: access has ended, billing is paused, the coach decides on
 * restarting). The envelope does not say whether money was withdrawn (an
 * inquiry moves none), so no surface claims a reversal (B-353-8).
 */
export function isDisputeCycle(status: ClientDunningStatus | null | undefined): boolean {
  // Compatibility name shared by the action gates: both pauses require
  // the coach to restart, never a card update or an automatic recovery.
  return status?.kind === 'dispute' || status?.reason === 'dispute_paused' || isRefundCycle(status);
}

export function isRefundCycle(status: ClientDunningStatus | null | undefined): boolean {
  return status?.kind === 'refund' || status?.reason === 'refund_paused';
}

/** 'account' when the dispute locks the whole app, 'plan' when another plan keeps access. */
export function disputeScope(status: ClientDunningStatus | null | undefined): 'account' | 'plan' {
  return status?.state === 'locked' && !status.lock_waived ? 'account' : 'plan';
}

/** True while a payment is overdue or disputed and the plan is not ended. */
function inDunning(status: ClientDunningStatus | null | undefined): boolean {
  return Boolean(status?.enabled && (status.state === 'past_due' || status.state === 'locked'));
}

/**
 * What happened, in one calm paragraph. Never invents an amount, a date or
 * a cause: before the status loads it says only that a payment problem
 * paused the plan (the 403 does not say which kind).
 */
export function lockoutSummary(status: ClientDunningStatus | null): string {
  const safe = 'Your data is safe and nothing has been deleted.';
  if (!status) return `Your plan is paused because of a payment problem. ${safe}`;
  const amount = formatDunningAmount(status.amount_cents ?? null, status.currency ?? null);
  const coach = status.coach_name ?? 'your coach';
  if (isRefundCycle(status)) {
    const facts = status.billing_paused === false
      ? 'Access to this plan has ended. The billing pause is being completed; pull down to refresh or message your coach.'
      : disputePauseFacts(status.coach_name, disputeScope(status));
    return `A payment for your plan with ${coach} was fully refunded. ${facts} ${safe}`;
  }
  if (isDisputeCycle(status)) {
    // R-DISPUTE-PAUSE (B-353-3 / B-353-6): the three facts, no lock date, no card fix.
    return `Your bank opened a dispute or inquiry about a payment${amount ? ` of ${amount}` : ''} to ${coach}. ${disputePauseFacts(
      status.coach_name,
      disputeScope(status),
    )} ${safe}`;
  }
  const since = formatDunningDate(status.failed_at ?? null);
  const what = amount ? `Your payment of ${amount} to ${coach}` : `Your payment to ${coach}`;
  const when = since ? ` has not gone through since ${since}` : ' has not gone through for 10 days';
  return `${what}${when}, so your plan is paused. ${safe}`;
}

/** The lockout's headline; the open logging screens' notice reuses it. */
export function lockoutTitle(status: ClientDunningStatus | null | undefined): string {
  return isDisputeCycle(status) ? 'Your access has ended' : 'Your plan is paused';
}

/**
 * The next step, true for the lock kind. A failed payment: a working card is
 * charged right away and the plan comes back once it clears (ruling D12). A
 * dispute or inquiry: only the coach restarts the plan, so the step is a
 * message to the coach; support answers questions, it does not restore access.
 */
export function lockoutNextStep(status: ClientDunningStatus | null): string {
  if (!status) return 'Pull down to load the details, or email support.';
  if (isDisputeCycle(status)) {
    const coach = status.coach_name ? `Message ${status.coach_name}` : 'Message your coach';
    return `${coach} to talk about restarting. For any other question, email ${SUPPORT_EMAIL}.`;
  }
  return 'To restore access, tap Update card and add a card that works. The card is charged right away, and your plan comes back as soon as the payment clears.';
}

/**
 * The End my plan confirmation, shared by the lockout and the Update card
 * screen. In dunning (2A) access ends now; a payment that landed in the
 * meantime keeps the paid period (backend cancel rule). A dispute or inquiry:
 * access has already ended and billing is paused (R-DISPUTE-PAUSE); the
 * screens offer no End my plan for it (D2c has no cancel route), so this
 * body only keeps any older entry point truthful. Outside dunning (option A)
 * access runs to the end of the paid period.
 */
export function endPlanAlertBody(status: ClientDunningStatus | null | undefined): string {
  const amount = formatDunningAmount(status?.amount_cents ?? null, status?.currency ?? null);
  if (inDunning(status) && isDisputeCycle(status)) {
    return `Access to this plan has already ended and its billing is paused. Your coach decides whether to restart it. If you end it, the plan ends now instead. Your data stays in your account.`;
  }
  if (inDunning(status)) {
    return `${amount ? `The unpaid ${amount} is canceled, so you are not charged for it.` : 'The unpaid balance is canceled, so you are not charged for it.'} Your access ends now. If a payment went through in the meantime, you keep the period you paid for instead. Your data stays in your account.`;
  }
  return 'Your plan ends at the end of the period you already paid for, and you will not be charged again. There is no refund for the current period. Your data stays in your account.';
}

/** Subject of every support email from the payment screens. */
export const DUNNING_SUPPORT_SUBJECT = 'Paused plan: payment help';

/** Prefilled support email body: the request reference when there is one. */
export function dunningSupportBody(reference: string | null): string {
  return reference
    ? `Request reference: ${reference}\n\n`
    : 'My plan is paused after a failed payment.\n\n';
}

/** Shown with the copy-address fallback so the reference is never lost. */
export function dunningSupportReferenceNote(reference: string | null): string | null {
  return reference ? `Include reference ${reference} in your email.` : null;
}

/** The room over an answer that is brought up: what was pressed stays in sight above it. */
const PRESSED_ROOM = 120;

/** What a press answers, under the thing that was pressed. When it opens below the phone's edge, the page moves up to it; with
 *  a row right `below`, only by what is missing and with room under it: a second tap, a little lower too, never lands on that row. */
function AnswerInSight({ page, under = 0, below = false, children }: {
  page: React.RefObject<ScrollView | null>; under?: number; below?: boolean; children: React.ReactNode;
}) {
  const { bottom } = useScreenInsets();
  const reduced = useReducedMotion();
  const box = useRef<View>(null);
  const [room, setRoom] = useState(0); // kept when its words get shorter ("Address copied"): nothing comes up to the finger
  return (
    <View
      ref={box}
      style={{ minHeight: room, marginBottom: below ? 12 : 0 }}
      onLayout={({ nativeEvent: { layout } }) => {
        if (layout.height <= room) return;
        setRoom(layout.height);
        // The ref of a scroll view is the native view itself; React Native's types say less.
        (page.current as unknown as View | null)?.measureInWindow((_left, from, _wide, view) => box.current?.measureInWindow((_x, top, _w, tall) => {
          // The answer ends over the home bar's strip, or as far into it as the pressed row stood: the finger can be there. The
          // lower edge is the page's own: Android counts these places from under the status bar, the window's height does not.
          const edge = Math.max(from + view - bottom, Math.min(top, from + view));
          const by = Math.min(below ? top + tall - edge : Infinity, top - from - PRESSED_ROOM);
          // Never back, unless what was pressed has left the view.
          if (top + tall > edge && (by > 0 || top <= from)) page.current?.scrollTo({ y: under + layout.y - (top - from) + by, animated: !reduced });
        }));
      }}
    >
      {children}
    </View>
  );
}

export function DunningLockoutScreen({
  status,
  loadError,
  refreshing,
  onRefresh,
  onUpdateCard,
  onEndPlan,
  onMessageCoach,
  onOpenDataExport,
  onOpenDeleteAccount,
  onSignOut,
  supportReference,
  onBack,
  onOpenFood,
  onOpenTrain,
  onOpenHabits,
}: DunningLockoutScreenProps) {
  const { semanticColors } = useTheme();
  const ink = usePayInk();
  const [ending, setEnding] = useState(false);
  const [endError, setEndError] = useState<DunningErrorCopy | null>(null);
  // B-353-1: a lockout that went away (account switch, unlock) never shows a
  // late End my plan answer or writes state.
  const aliveRef = useRef(true);
  useEffect(
    () => () => {
      aliveRef.current = false;
    },
    [],
  );
  const dispute = isDisputeCycle(status);

  const handleUpdateCard = useCallback(() => {
    onUpdateCard('DunningLockoutScreen');
  }, [onUpdateCard]);

  const handleEndPlan = useCallback(() => {
    if (ending) return;
    // B-353-2: the confirmation belongs to this screen, this account and the
    // plan on screen when it opened. Accepted after any of them is gone, it
    // sends nothing.
    const generation = dunningLockoutStore.currentGeneration();
    const isCurrent = () => aliveRef.current && generation === dunningLockoutStore.currentGeneration();
    const owner: EndPlanOwner = { purchaseId: status?.purchase_id ?? null, isCurrent };
    Alert.alert('End your plan now?', endPlanAlertBody(status), [
      { text: 'Keep my plan', style: 'cancel' },
      {
        text: 'End my plan',
        style: 'destructive',
        onPress: () => {
          if (!isCurrent()) return;
          setEnding(true);
          setEndError(null);
          void onEndPlan('DunningLockoutScreen', owner)
            .then((out) => {
              if (!isCurrent() || ('retired' in out && out.retired)) return;
              if (out.ok) {
                const c = cancelOutcomeCopy(out.response, { dispute });
                Alert.alert(c.title, c.body);
              } else if (out.error) {
                setEndError(out.error);
              }
            })
            .finally(() => {
              if (isCurrent()) setEnding(false);
            });
        },
      },
    ]);
  }, [ending, onEndPlan, status, dispute]);

  const reference = endError?.reference ?? loadError?.reference ?? supportReference;
  const supportEmail = useSupportEmail(DUNNING_SUPPORT_SUBJECT, dunningSupportBody(reference));
  const referenceNote = dunningSupportReferenceNote(reference);
  const page = useRef<ScrollView>(null);
  const [rowsTop, setRowsTop] = useState(0);
  const [asked, setAsked] = useState(0);
  const handleContactSupport = useCallback(() => {
    setAsked((n) => n + 1); // pressed again, what it opened is brought into view again
    void supportEmail.open();
  }, [supportEmail]);

  // C-353-2: "declined" only for a failed payment, never for a dispute.
  const card = status?.card_last4 && status && !dispute ? ` The card ending ${status.card_last4} was declined.` : '';
  const coachLabel = status?.coach_name ? `Message ${status.coach_name}` : 'Message your coach';

  const small = [payText.small, { color: ink.quiet }];

  return (
    <PayPage
      overlay
      testID="dunning-lockout-screen"
      eyebrow="Payment"
      title={lockoutTitle(status)}
      coach={status?.coach_name ?? null}
      onBack={onBack}
      backTestID="dunning-lockout-back"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      scrollRef={page}
    >
      <Text style={[payText.body, { color: ink.body }]} testID="dunning-lockout-summary">
        {lockoutSummary(status)}
        {card}
      </Text>
      <Text style={small} testID="dunning-lockout-next-step">
        {lockoutNextStep(status)}
      </Text>
      {loadError ? (
        <PayCard edge="none">
          <Text style={[payText.body, { color: ink.body }]} testID="dunning-lockout-load-error">
            {loadError.message}
          </Text>
        </PayCard>
      ) : null}

      {/* R-DISPUTE-PAUSE: for a dispute or inquiry the coach is the only way
          back, so Message coach leads and there is no card or End my plan
          path (D2c sends neither route). */}
      {dispute ? (
        <PrimaryButton label={coachLabel} onPress={onMessageCoach} haptic={false} wrap testID="dunning-lockout-message-coach" />
      ) : (
        <View>
          <PrimaryButton label="Update card" onPress={handleUpdateCard} haptic={false} testID="dunning-lockout-update-card" />
          <PayLinks>
            <PayLink label={coachLabel} onPress={onMessageCoach} testID="dunning-lockout-message-coach" />
            <PayLink label="End my plan" onPress={handleEndPlan} disabled={ending} busy={ending} testID="dunning-lockout-end-plan" />
          </PayLinks>
        </View>
      )}
      {endError ? (
        <AnswerInSight page={page}>
          <PayCard edge="none">
            <Text style={[payText.body, { color: ink.body }]} testID="dunning-lockout-end-error">
              {endError.message}
            </Text>
          </PayCard>
        </AnswerInSight>
      ) : null}

      <View onLayout={(e) => setRowsTop(e.nativeEvent.layout.y)}>
        <PaySection>{dispute ? 'Still available' : 'Still available while your plan is paused'}</PaySection>
        {onOpenFood ? <PayRow icon="restaurant-outline" label="Log food" onPress={onOpenFood} testID="dunning-lockout-food" /> : null}
        {onOpenTrain ? <PayRow icon="barbell-outline" label="Log a workout" onPress={onOpenTrain} testID="dunning-lockout-train" /> : null}
        {onOpenHabits ? <PayRow icon="checkmark-outline" label="Habits and check-in" onPress={onOpenHabits} testID="dunning-lockout-habits" /> : null}
        <PayRow icon="download-outline" label="Download my data" onPress={onOpenDataExport} testID="dunning-lockout-data-export" />
        <PayRow icon="trash-outline" label="Delete my account" onPress={onOpenDeleteAccount} testID="dunning-lockout-delete-account" />
        <PayRow icon="mail-outline" label="Email support" onPress={handleContactSupport} testID="dunning-lockout-support" />
        {supportEmail.state !== 'idle' ? (
          <AnswerInSight key={asked} page={page} under={rowsTop} below>
            <SupportEmailFallback handle={supportEmail} textStyle={small} linkColor={semanticColors.accentText} testID="dunning-lockout-support-fallback" />
            {referenceNote ? (
              <Text style={small} selectable testID="dunning-lockout-support-reference">
                {referenceNote}
              </Text>
            ) : null}
          </AnswerInSight>
        ) : null}
        <PayRow icon="log-out-outline" label="Sign out" onPress={onSignOut} testID="dunning-lockout-sign-out" />
      </View>

      {dispute ? null : <Text style={small}>Already paid? Pull down to check again.</Text>}
    </PayPage>
  );
}
