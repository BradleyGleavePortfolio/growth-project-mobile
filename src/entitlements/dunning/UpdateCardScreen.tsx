import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Linking, RefreshControl, StyleSheet, Text, View } from 'react-native';
import type { LayoutChangeEvent, ScrollView } from 'react-native';
import { useTheme } from '../../theme/ThemeProvider';
import { PayCard, PayDash, PayLink, PayLinks, PayPage, PaySeal, PaySecondary, payText, usePayInk } from '../../screens/client/packageDetail/PayPage';
import { PrimaryButton } from '../../ui';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import {
  approvalFor,
  dunningApi,
  formatDunningAmount,
  formatDunningTotals,
  type ApprovedInvoice,
  type CardUpdateResponse,
  type ClientDunningStatus,
  type PaymentQuote,
} from './dunningApi';
import {
  cancelOutcomeCopy,
  cardUpdateOutcomeCopy,
  describeDunningError,
  disputeNotSettledLine,
  disputePauseFacts,
  type DunningErrorCopy,
} from './dunningErrorCopy';
import { useDunning } from './DunningLockoutProvider';
import { dunningLockoutStore } from './dunningLockoutStore';
import { SupportEmailFallback, useSupportEmail } from '../../components/support/SupportEmailFallback';
import {
  DUNNING_SUPPORT_SUBJECT,
  dunningSupportBody,
  dunningSupportReferenceNote,
  disputeScope,
  endPlanAlertBody,
  isDisputeCycle,
  isRefundCycle,
} from './DunningLockoutScreen';
import { confirmWithBank, handleStripeReturnUrl, runNativeCardUpdate } from './updateCard';

// One End my plan confirmation for both payment screens (moved next to the lockout).
export { endPlanAlertBody };

/**
 * Native "Update card" screen (OR-110-2). Target of the in-app banner, the
 * lockout screen, ClientPackages, `tgp://billing/update-card` and the
 * universal link https://app.trygrowthproject.com/billing/update-card that
 * the dunning emails carry. Reachable while locked (REACHABLE_WHILE_LOCKED;
 * the backend allow-list keeps its three routes open).
 */

export const UPDATE_CARD_ROUTE = 'UpdateCard';

export interface UpdateCardScreenProps {
  route?: { params?: { autostart?: boolean } };
  navigation?: {
    canGoBack?: () => boolean;
    goBack?: () => void;
    navigate?: (name: string, params?: object) => void;
  };
}

/** 'answered': the answer stands on the page, the plan's status is still read again; the buttons wait for it as before. */
type Busy = null | 'card' | 'bank' | 'cancel' | 'confirming' | 'answered';

/** What the screen can still do after a run that did not settle. */
type Pending =
  | null
  | { kind: 'bank'; setupIntentId: string; clientSecret: string }
  | { kind: 'unconfirmed'; setupIntentId: string }
  /** B-322-7: another plan's change was busy; the same confirm finishes it. */
  | { kind: 'in_progress'; setupIntentId: string }
  | { kind: 'approval'; setupIntentId: string; quote: PaymentQuote };

function inDunning(status: ClientDunningStatus | null | undefined): boolean {
  return Boolean(status?.enabled && (status.state === 'past_due' || status.state === 'locked'));
}

/**
 * What this screen will do with the money, said before the client acts. MONEY-WALK: the status names one missed
 * payment, `due` is what the server says a card pays now. The sentence and the figure name that one amount only.
 */
export function updateCardIntro(status: ClientDunningStatus | null | undefined, due: string | null = null): string {
  const missed = formatDunningAmount(status?.amount_cents ?? null, status?.currency ?? null);
  const coach = status?.coach_name ?? 'your coach';
  if (inDunning(status) && isRefundCycle(status)) {
    if (status?.billing_paused === false) {
      return 'A full refund was completed. Access to this plan has ended. The billing pause is being completed; pull down to refresh or message your coach. Updating a card does not restart the plan.';
    }
    return `A payment for your plan with ${coach} was fully refunded. ${disputePauseFacts(
      status?.coach_name, disputeScope(status),
    )} Updating a card does not restart it.`;
  }
  if (inDunning(status) && isDisputeCycle(status)) {
    // R-DISPUTE-PAUSE (B-353-3 / B-353-7): the three facts; no charge, no
    // comeback, no support fix and no future-payment line are promised.
    // B-353-8: a dispute or inquiry, never "took back" (an inquiry moves no money).
    return `Your bank opened a dispute or inquiry about a payment${missed ? ` of ${missed}` : ''} to ${coach}. ${disputePauseFacts(
      status?.coach_name,
      disputeScope(status),
    )}`;
  }
  const unpaid = `${missed && (due ?? missed) === missed ? `Your payment of ${missed}` : 'Your last payment'} to ${coach} did not go through`;
  const charged = `Add a card that works and ${due ?? missed ?? 'the open balance'} is charged to it right away.`;
  // A plan closed for this payment is paused, also while another plan of the client keeps the app open.
  if (inDunning(status) && (status?.state === 'locked' || status?.plan_closed)) {
    return `${unpaid}, so your plan is paused. ${charged} Your plan comes back as soon as it clears.`;
  }
  if (inDunning(status)) {
    return `${unpaid}. ${charged} You keep full access while you sort it out.`;
  }
  return 'Add a new card for your plan. If a payment is overdue, it is charged to this card right away. Otherwise your next payment will use it.';
}

/**
 * B-322-6: the label names exactly what the confirm will charge, from the
 * quote read just before the sheet opens (per currency, never summed).
 */
export function sheetButtonLabel(quote: PaymentQuote | null | undefined): string {
  const total = formatDunningTotals(quote?.totals ?? []);
  return total ? `Save card and pay ${total}` : 'Save card';
}

export function UpdateCardScreen({ route, navigation }: UpdateCardScreenProps) {
  const dunning = useDunning();
  const { semanticColors, colorScheme } = useTheme();
  const ink = usePayInk();
  const status = dunning?.status ?? null;
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<DunningErrorCopy | null>(null);
  const [result, setResult] = useState<{
    response: CardUpdateResponse;
    setupIntentId: string;
  } | null>(null);
  const [quote, setQuote] = useState<PaymentQuote | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  // The total read before the card form is what a card would pay, until a part of it went through or a new amount waits for a yes.
  const quoteTotal = formatDunningTotals(quote?.totals ?? []);
  /** What the server says is due now: a new amount that waits for a yes, the rest once a part was paid, or the total read before the card form. */
  const newest = pending?.kind === 'approval' ? pending.quote.totals : result?.response.paid_totals.length ? result.response.due_totals : [];
  const due = formatDunningTotals(newest) ?? quoteTotal;
  const quoteStale =
    Boolean(result?.response.paid_totals.length) ||
    (pending?.kind === 'approval' && formatDunningTotals(pending.quote.totals) !== quoteTotal);
  const approvedRef = useRef<ApprovedInvoice[]>([]);
  const autostarted = useRef(false);
  const pressed = useRef(Boolean(route?.params?.autostart));
  // B-353-2: every action is owned by this mounted screen and the auth
  // generation it started under. After any await, a retired owner writes no
  // state, shows nothing, and starts no further request or native step.
  const aliveRef = useRef(true);
  useEffect(
    () => () => {
      aliveRef.current = false;
    },
    [],
  );
  const claimOwner = useCallback(() => {
    const generation = dunningLockoutStore.currentGeneration();
    return () => aliveRef.current && generation === dunningLockoutStore.currentGeneration();
  }, []);

  // Bank redirects during 3DS come back on tgp://stripe-redirect.
  useEffect(() => {
    const sub = Linking.addEventListener('url', ({ url }) => {
      void handleStripeReturnUrl(url);
    });
    return () => sub.remove();
  }, []);

  const settle = useCallback(
    async (next: Awaited<ReturnType<typeof runNativeCardUpdate>>, isCurrent: () => boolean) => {
      if (next.kind === 'retired' || !isCurrent()) return;
      setBusy((was) => (was === 'confirming' ? 'answered' : was)); // nothing is confirmed any more: the line gives its place to the answer
      setPending(null);
      if (next.kind === 'error') {
        setError(next.error);
      } else if (next.kind === 'done') {
        setResult({
          response: next.response,
          setupIntentId: next.setupIntentId,
        });
        if (next.response.outcome === 'approval_required' && next.response.quote) {
          setPending({
            kind: 'approval',
            setupIntentId: next.setupIntentId,
            quote: next.response.quote,
          });
        } else if (next.response.outcome === 'in_progress') {
          setPending({ kind: 'in_progress', setupIntentId: next.setupIntentId });
        } else if (next.response.outcome === 'requires_action' && next.response.payment_intent_client_secret) {
          setPending({
            kind: 'bank',
            setupIntentId: next.setupIntentId,
            clientSecret: next.response.payment_intent_client_secret,
          });
        }
      } else if (next.kind === 'bank_pending') {
        if (next.response)
          setResult({
            response: next.response,
            setupIntentId: next.setupIntentId,
          });
        setError(next.error);
        setPending({
          kind: 'bank',
          setupIntentId: next.setupIntentId,
          clientSecret: next.clientSecret,
        });
      } else if (next.kind === 'unconfirmed') {
        setError(next.error);
        setPending({ kind: 'unconfirmed', setupIntentId: next.setupIntentId });
      }
      // Re-read either way: a payment may have cleared the lock, and a
      // failure may have been a lost answer on a payment that went through.
      if (next.kind !== 'canceled') await dunning?.refresh();
    },
    [dunning],
  );

  /** Every screen action runs through here so no rejection goes uncaught (autostart included). */
  const run = useCallback(
    async (kind: Exclude<Busy, null>, work: (isCurrent: () => boolean) => Promise<void>) => {
      if (busy) return;
      const isCurrent = claimOwner();
      setBusy(kind);
      setError(null);
      try {
        await work(isCurrent);
      } catch (err) {
        if (isCurrent()) setError(describeDunningError(err, kind === 'card' ? 'update_card' : 'confirm_card'));
      } finally {
        if (isCurrent()) setBusy(null);
      }
    },
    [busy, claimOwner],
  );

  const startCard = useCallback(
    () =>
      run('card', async (isCurrent) => {
        pressed.current = true;
        setResult(null);
        setPending(null);
        if (quoteStale) setQuote(null); // the old total does not come back while the new one is read
        // B-322-6: read what is owed right now, before the sheet opens.
        let fresh: PaymentQuote;
        try {
          fresh = await dunningApi.getPaymentQuote();
        } catch (err) {
          if (isCurrent()) setError(describeDunningError(err, 'update_card'));
          return;
        }
        if (!isCurrent()) return;
        setQuote(fresh);
        approvedRef.current = approvalFor(fresh);
        await settle(
          await runNativeCardUpdate({
            surface: 'UpdateCardScreen',
            colorScheme,
            primaryButtonLabel: sheetButtonLabel(fresh),
            approved: approvedRef.current,
            onConfirming: () => {
              if (isCurrent()) setBusy('confirming');
            },
            isCurrent,
          }),
          isCurrent,
        );
      }),
    [colorScheme, quoteStale, run, settle],
  );

  const resume = useCallback(
    () =>
      run(pending?.kind === 'bank' ? 'bank' : 'confirming', async (isCurrent) => {
        if (!pending) return;
        if (pending.kind === 'approval') {
          // Re-approve the fresh amounts the server just quoted, same card.
          setQuote(pending.quote);
          approvedRef.current = approvalFor(pending.quote);
        }
        await settle(
          await confirmWithBank({
            surface: 'UpdateCardScreen',
            setupIntentId: pending.setupIntentId,
            clientSecret: pending.kind === 'bank' ? pending.clientSecret : null,
            approved: approvedRef.current,
            onConfirming: () => {
              if (isCurrent()) setBusy('confirming');
            },
            // B-322-1: what already went through stays named on a retry.
            lastKnown: result?.setupIntentId === pending.setupIntentId ? result.response : null,
            isCurrent,
          }),
          isCurrent,
        );
      }),
    [pending, result, run, settle],
  );

  useEffect(() => {
    if (route?.params?.autostart && !autostarted.current) {
      autostarted.current = true;
      void startCard();
    }
  }, [route?.params?.autostart, startCard]);

  // The email, a push and the payment notice open this page without the press: what a card pays now is read for the first
  // look too, and again with each new status, until the press reads it for the card form. Not read: the status speaks.
  const owes = inDunning(status) && !isDisputeCycle(status) && !isRefundCycle(status);
  useEffect(() => {
    if (pressed.current) return undefined;
    if (!owes) {
      setQuote(null);
      return undefined;
    }
    const isCurrent = claimOwner();
    let newestRead = true;
    dunningApi.getPaymentQuote().then(
      (read) => {
        if (newestRead && !pressed.current && isCurrent()) setQuote(read);
      },
      () => undefined,
    );
    return () => {
      newestRead = false;
    };
  }, [claimOwner, owes, status]);

  const leave = useCallback(() => {
    if (navigation?.canGoBack?.()) navigation.goBack?.();
    else navigation?.navigate?.('Home');
  }, [navigation]);

  const endPlan = useCallback(() => {
    if (!dunning || busy) return;
    // B-353-2: owned from the moment the confirmation opens, by this screen,
    // this account and the plan it shows. Accepted after the screen left or
    // the account changed, it sends nothing.
    const isCurrent = claimOwner();
    const purchaseId = status?.purchase_id ?? null;
    Alert.alert(inDunning(status) ? 'End your plan now?' : 'End your plan?', endPlanAlertBody(status), [
      { text: 'Keep my plan', style: 'cancel' },
      {
        text: 'End my plan',
        style: 'destructive',
        onPress: () => {
          if (!isCurrent()) return;
          setBusy('cancel');
          setError(null);
          void dunning
            .endPlan('UpdateCardScreen', { purchaseId, isCurrent })
            .then((out) => {
              // B-353-2: a retired screen shows no late answer and does not navigate.
              if (!isCurrent() || ('retired' in out && out.retired)) return;
              if (out.ok) {
                const c = cancelOutcomeCopy(out.response, { dispute: isDisputeCycle(status) });
                Alert.alert(c.title, c.body);
                leave();
              } else if (out.error) {
                setError(out.error);
              }
            })
            .finally(() => {
              if (isCurrent()) setBusy(null);
            });
        },
      },
    ]);
  }, [dunning, busy, status, leave, claimOwner]);

  const supportReference = error?.reference ?? null;
  const supportEmail = useSupportEmail(
    DUNNING_SUPPORT_SUBJECT,
    dunningSupportBody(supportReference),
  );
  const supportReferenceNote = dunningSupportReferenceNote(supportReference);

  // The buttons are pinned, so what they answer leads the page (C_declined, C_success), and the page comes to its top
  // each time something new stands there, the same words a second time included.
  const reduced = useReducedMotion();
  const page = useRef<ScrollView>(null);
  const showFrom = useCallback((y: number) => page.current?.scrollTo({ y, animated: !reduced }), [reduced]);
  const said = useRef<unknown[]>([]);
  useEffect(() => {
    const now = [error, busy === 'confirming', result];
    const isNew = now.some((n, i) => n && n !== said.current[i]);
    said.current = now;
    if (isNew) showFrom(0);
  });
  // What Email support opens stands under that answer: its first layout, and each press after it, brings it into view.
  const supportTop = useRef<number | null>(null);
  const supportOpen = supportEmail.state !== 'idle';
  useEffect(() => {
    if (!supportOpen) supportTop.current = null;
  }, [supportOpen]);
  const placeSupport = (e: LayoutChangeEvent) => {
    const first = supportTop.current === null;
    supportTop.current = e.nativeEvent.layout.y;
    if (first) showFrom(supportTop.current);
  };
  const contactSupport = useCallback(() => {
    void supportEmail.open().then(() => {
      if (supportTop.current !== null) showFrom(supportTop.current);
    });
  }, [supportEmail, showFrom]);

  // B-353-2: disputes the confirm reports (or the quote read before the card
  // form named) stay in the outcome with the R-DISPUTE-PAUSE facts.
  const outcome = result ? cardUpdateOutcomeCopy(result.response, quote?.disputes ?? []) : null;
  const dispute = isDisputeCycle(status);
  const quoteDisputeNote = !outcome && !dispute && quote ? disputeNotSettledLine(quote.disputes) : null;
  const settled = !pending && result && ['paid', 'saved', 'processing'].includes(result.response.outcome);
  const needsBank = pending?.kind === 'bank';
  const resumeLabel =
    pending?.kind === 'approval'
      ? `Pay ${formatDunningTotals(pending.quote.totals) ?? 'the new amount'}`
      : pending?.kind === 'unconfirmed'
        ? 'Check my payment again'
        : pending?.kind === 'in_progress'
          ? 'Check again'
          : null;
  const addLabel = result?.response.outcome === 'declined' ? 'Try a different card' : 'Add a card';
  // C-353-2: "declined" only for a failed payment and before this visit saved a card.
  const cardOnFile = status?.card_last4
    ? `The card on file ends in ${status.card_last4}${inDunning(status) && !dispute && !result ? ' and was declined' : ''}.`
    : null;

  // C_fixcard's amount card. The figure is the one the intro (or the line above the button) already names; it is
  // hidden from screen readers, and it goes once money has moved, a new amount waits for approval, or no card can fix the plan.
  const figure =
    inDunning(status) && !dispute && !settled && !quoteStale && pending?.kind !== 'approval'
      ? (quoteTotal ?? formatDunningAmount(status?.amount_cents ?? null, status?.currency ?? null))
      : null;
  /** A payment still processing is no good news yet: a clock, never the filled check. */
  const arrived = result?.response.outcome === 'paid' || result?.response.outcome === 'saved';
  const small = [payText.small, { color: ink.quiet }];
  // Right over a button that saves a card. While another step waits, the first button saves none, so the line stays up in the page.
  const quoteLine = quoteTotal && !settled && !quoteStale ? (
    <Text style={small} testID="update-card-quote">
      {`Saving this card pays ${quoteTotal} now.`}
    </Text>
  ) : null;

  return (
    <PayPage
      testID="update-card-screen"
      eyebrow="Payment"
      title="Update your card"
      coach={status?.coach_name ?? null}
      onBack={leave}
      backTestID="update-card-back"
      refreshControl={
        <RefreshControl refreshing={Boolean(dunning?.refreshing)} onRefresh={() => void dunning?.refresh()} tintColor={semanticColors.accent} />
      }
      scrollRef={page}
      footer={
        <>
          {pending ? null : quoteLine}
          {settled ? (
            <PrimaryButton label="Done" onPress={leave} haptic={false} testID="update-card-done" />
          ) : resumeLabel ? (
            <PrimaryButton label={resumeLabel} onPress={resume} disabled={busy !== null} loading={busy !== null} haptic={false} wrap awaitable testID="update-card-resume" />
          ) : needsBank ? (
            <PrimaryButton label="Confirm with my bank" onPress={resume} disabled={busy !== null} loading={busy === 'bank'} haptic={false} wrap awaitable testID="update-card-confirm-bank" />
          ) : null}
          {needsBank ? (
            <PaySecondary label="Use a different card" onPress={startCard} disabled={busy !== null} testID="update-card-different" />
          ) : null}
          {settled || needsBank ? null : resumeLabel ? (
            <PaySecondary label={addLabel} onPress={startCard} disabled={busy !== null} loading={busy === 'card'} testID="update-card-add" />
          ) : (
            <PrimaryButton label={addLabel} onPress={startCard} disabled={busy !== null} loading={busy === 'card'} haptic={false} wrap awaitable testID="update-card-add" />
          )}
          <PayLinks>
            {dispute && inDunning(status) && dunning ? (
              <PayLink
                label={status?.coach_name ? `Message ${status.coach_name}` : 'Message your coach'}
                onPress={dunning.messageCoach}
                testID="update-card-message-coach"
              />
            ) : null}
            {/* R-DISPUTE-PAUSE: no End my plan for a dispute or inquiry (D2c has no cancel route). */}
            {inDunning(status) && !dispute && status?.purchase_id && !settled ? (
              <PayLink label="End my plan instead" onPress={endPlan} disabled={busy !== null} busy={busy === 'cancel'} testID="update-card-end-plan" />
            ) : null}
            <PayLink label="Email support" onPress={contactSupport} testID="update-card-support" />
          </PayLinks>
        </>
      }
    >
      {error ? (
        <PayCard edge="none">
          <Text style={[payText.body, { color: ink.body }]} testID="update-card-error" accessibilityRole="alert">
            {error.message}
          </Text>
        </PayCard>
      ) : null}
      {busy === 'confirming' ? (
        <PayCard edge="none">
          <Text style={[payText.body, { color: ink.body }]} testID="update-card-confirming" accessibilityRole="alert">
            Confirming your payment with the server. This can take a few seconds.
          </Text>
        </PayCard>
      ) : null}
      {outcome ? (
        <PayCard edge={outcome.tone === 'done' ? 'top' : 'none'} testID={`update-card-result-${result?.response.outcome}`} role="alert">
          {outcome.tone === 'done' ? <PaySeal icon={arrived ? 'checkmark' : 'time-outline'} filled={arrived} /> : null}
          <Text style={[payText.cardTitle, { color: semanticColors.textPrimary }, outcome.tone === 'done' && payText.center]}>{outcome.title}</Text>
          <Text style={[payText.body, { color: ink.body }, outcome.tone === 'done' && payText.center]}>{outcome.body}</Text>
        </PayCard>
      ) : null}
      {supportOpen ? (
        <View style={styles.support} onLayout={placeSupport}>
          <SupportEmailFallback handle={supportEmail} textStyle={small} linkColor={semanticColors.accentText} testID="update-card-support-fallback" />
          {supportReferenceNote ? (
            <Text style={small} selectable testID="update-card-support-reference">
              {supportReferenceNote}
            </Text>
          ) : null}
        </View>
      ) : null}
      <Text style={[payText.body, { color: ink.body }]} testID="update-card-intro">
        {updateCardIntro(status, due)}
      </Text>
      {cardOnFile || figure ? (
        <PayCard edge="top">
          <View style={styles.amount}>
            {cardOnFile ? <Text style={[small, styles.amountText]}>{cardOnFile}</Text> : null}
            {figure ? (
              <Text style={[payText.figure, { color: semanticColors.textPrimary }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden testID="update-card-figure">
                {figure}
              </Text>
            ) : null}
          </View>
          <PayDash />
        </PayCard>
      ) : null}
      {pending ? quoteLine : null}
      {quoteDisputeNote ? (
        <Text style={small} testID="update-card-quote-dispute">
          {quoteDisputeNote}
        </Text>
      ) : null}
      <Text style={small}>
        Card details go straight to Stripe, the payment provider. TGP Fitness never sees your full card number.
      </Text>
    </PayPage>
  );
}

export default UpdateCardScreen;

const styles = StyleSheet.create({
  support: { gap: 8 },
  amount: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 16, rowGap: 4, paddingTop: 6 },
  amountText: { flexGrow: 1, flexShrink: 0, flexBasis: 150 }, // shrink 0: with 1 a phone never turns the row
});
