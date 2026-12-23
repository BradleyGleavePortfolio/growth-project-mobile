/**
 * S-COACH-MOB-2 — one charge, with how the price became the coach's net:
 * price - card processing - TGP 2% (- head coach share - refunds) = net
 * (GET /v1/coach/money/charges/:id; another coach's id is a 404 with
 * MONEY_CHARGE_NOT_FOUND and gets specific copy).
 * COACH-MONEY-C-M: the price in the green top, the client on white, the
 * coach's side of the money on forest (K4V3 A-14, A-12).
 */
import React, { useMemo, useState } from "react";
import {
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useTheme } from "../../../theme/ThemeProvider";
import {
  coachMoneyApi,
  type ChargeState,
  type MoneyCharge,
} from "../../../api/coachMoneyApi";
import {
  breakdownRows,
  spokenRow,
  cadenceLabel,
  chargeHeld,
  chargeIsProblem,
  chargeStateLabel,
  money,
  movedAwayLine,
  shortDate,
} from "../../../lib/money/moneyCopy";
import SetupNotice from "../../../components/coach/setup/SetupNotice";
import type { FriendlyError } from "../../../lib/coachSetup/errors";
import type { SettingsStackParamList } from "../../../navigation/CoachNavigator";
import { openInboxChat } from "../../../navigation/coachInbox";
import { makeStyles } from "./MoneyScreen";
import { useSection } from "./useSection";
import { MoneyLoading, MoneyTop } from "./moneyStyleC";

type Props = NativeStackScreenProps<SettingsStackParamList, "CoachMoneyCharge">;

/**
 * B-332-8 (Opus): what happened for a charge that moved no money, or null
 * when money moved (paid, refunded, disputed) or is still moving (pending).
 */
export function noMoneyMovedCopy(state: ChargeState | null): string | null {
  switch (state) {
    case "failed":
      return "The card payment did not go through, so the client was not charged and nothing from this charge reaches your payouts. Needs attention on Money shows whether TGP tries the card again.";
    case "canceled":
      return "The client started checkout but did not finish it, so nothing was charged.";
    default:
      return null;
  }
}

/**
 * Opus B-349-1: the header is one payment. A plan's price carries its
 * cadence ("$100.00 monthly"), because the breakdown below is the plan's
 * totals so far (the backend sums every payment on the plan).
 */
export function chargeHeadline(c: MoneyCharge): string {
  const price = money(c.amountCents, c.currency);
  if (c.billingType !== "recurring") return price;
  const cadence = cadenceLabel(c);
  return cadence === "Recurring"
    ? `${price} each payment`
    : `${price} ${cadence.toLowerCase()}`;
}

/**
 * m#1088 LO B1: every tap that opens this page (an alert, a banner, a
 * Notification center row or a charge row) brings a new params object, also
 * when getId moves this charge's page up from lower in the stack. Each one
 * gets a fresh page that reads the charge again and draws nothing from an
 * earlier read; Back keeps the params, so the page is kept.
 */
export default function MoneyChargeScreen(props: Props) {
  const [tap, setTap] = useState({ params: props.route.params, n: 0 });
  if (tap.params !== props.route.params) {
    setTap({ params: props.route.params, n: tap.n + 1 });
  }
  return <ChargePage key={tap.n} {...props} />;
}

function ChargePage({ navigation, route }: Props) {
  const { semanticColors: sc } = useTheme();
  const styles = useMemo(() => makeStyles(sc), [sc]);
  const id = route.params.chargeId;
  const detail = useSection(
    () => coachMoneyApi.charge(id),
    "load this charge",
    [id],
  );
  // m#1088 LS N2: draw only the charge this page's route names.
  const d = detail.data?.charge.id === id ? detail.data : null;

  if (!d && !detail.error) {
    return (
      <MoneyLoading label="Loading this charge" testID="money-charge-screen" bars={[["65%", 40], ["35%", 18]]} />
    );
  }
  if (!d) {
    return (
      <View ph-no-capture style={styles.page} testID="money-charge-screen">
        <ScrollView style={styles.page} contentContainerStyle={styles.inner}>
          <MoneyTop title="Money" />
          <View style={styles.alone}>
            <SetupNotice
              card
              error={detail.error as FriendlyError}
              onRetry={() => void detail.reload()}
              testID="money-charge-error"
            />
          </View>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            style={styles.linkBtn}
            accessibilityRole="button"
            testID="money-charge-back"
          >
            <Text style={styles.link}>Back to Money</Text>
          </TouchableOpacity>
        </ScrollView>
      </View>
    );
  }

  const c = d.charge;
  const plan = c.billingType === "recurring";
  const rows = breakdownRows({
    priceCents: d.priceCents,
    processingCents: d.processingCents,
    platformFeeCents: d.platformFeeCents,
    headCoachSplitCents: d.headCoachSplitCents,
    refundedCents: d.refundedCents,
    owedBackCents: d.owedBackCents,
    netCents: d.netCents,
    processingPaidBy: d.processingPaidBy,
  }).map((r) =>
    // Opus B-349-1: on a plan the first row is every payment so far.
    plan && r.key === "price" ? { ...r, label: "Clients paid so far" } : r,
  );
  // B-332-8 (Opus): a failed payment or an unfinished checkout moved no
  // money, so it never shows "Clients paid" or "check back once it clears".
  // Opus B-349-1: a failed renewal on a plan that has been paid before
  // keeps the earlier payments; only the latest payment failed.
  // HELD-RENEWAL-M: TGP holds this renewal until the coach's Stripe account
  // can take payments (the server's waiting_on). It is not a failed payment:
  // no failed label, no "No money moved", no Needs attention pointer.
  const held = chargeHeld(c);
  const paidBefore = plan && d.settled;
  const latestFailed = paidBefore && c.state === "failed" && !held;
  const noMoney = latestFailed || held ? null : noMoneyMovedCopy(c.state);
  // Sol B-349-1: pending means no payment has gone through yet (for example
  // a free trial that has not billed), so there is no paid-money equation.
  // LO-1202B B1: a plan paid before keeps its totals so far instead.
  const pending = (c.state === "pending" || held) && !paidBefore;
  const problem = chargeIsProblem(c);
  const note = [styles.card, problem ? styles.problemEdge : styles.goldEdge];
  const scheduled = `Price, not paid yet: ${money(d.priceCents, c.currency)}`;

  return (
    <View ph-no-capture style={styles.page}>
      <ScrollView
        style={styles.page}
        contentContainerStyle={styles.inner}
        testID="money-charge-screen"
      >
        <MoneyTop title={chargeHeadline(c)}>
          <View style={problem ? styles.pill : null}>
            <Text style={problem ? styles.pillText : styles.netSub}>
              {chargeStateLabel(c)}
            </Text>
          </View>
        </MoneyTop>
        <View style={styles.card}>
          <Text style={styles.serif}>{c.client.name}</Text>
          <Text style={styles.rowSub} testID="money-charge-meta">
            {[c.packageName, cadenceLabel(c), shortDate(c.createdAt)]
              .filter(Boolean)
              .join(", ")}
          </Text>
          {movedAwayLine(c) ? (
            <Text style={styles.rowSub} testID="money-charge-moved">
              {movedAwayLine(c)}
            </Text>
          ) : null}
        </View>
        {noMoney ? (
          <View style={note} testID="money-charge-no-money">
            <Text style={styles.cardTitle}>No money moved</Text>
            <Text style={styles.body}>{noMoney}</Text>
          </View>
        ) : null}
        {latestFailed ? (
          <View style={note} testID="money-charge-latest-failed">
            <Text style={styles.cardTitle}>Latest payment failed</Text>
            <Text style={styles.body}>
              The latest payment on this plan did not go through. Earlier
              payments are counted below. Needs attention on Money shows whether
              TGP tries the card again.
            </Text>
          </View>
        ) : null}
        {held ? (
          <View style={note} testID="money-charge-held">
            <Text style={styles.body}>
              {paidBefore
                ? "1 renewal is waiting on your Stripe account. Fix it in Stripe, and TGP tries again. Earlier payments are counted below."
                : "1 renewal is waiting on your Stripe account. Fix it in Stripe, and TGP tries again."}
            </Text>
          </View>
        ) : null}
        {pending ? (
          <View style={styles.card} testID="money-charge-breakdown">
            <Text style={styles.body} testID="money-charge-unsettled">
              {held
                ? "No payment has gone through for this yet, so nothing has reached your payouts. The fee breakdown appears here after the first payment."
                : "No payment has gone through for this yet, so nothing has reached your payouts. A free trial is billed when it ends. The fee breakdown appears here after the first payment."}
            </Text>
            <View style={[styles.bRow, styles.priceDue]} accessible accessibilityLabel={scheduled}>
              <Text style={styles.bLabel}>Price, not paid yet</Text>
              <Text style={styles.bLabel}>
                {money(d.priceCents, c.currency)}
              </Text>
            </View>
          </View>
        ) : null}
        {noMoney || pending ? null : (
          <View style={styles.forest} testID="money-charge-breakdown">
            <Text style={styles.forestTitle} accessibilityRole="header">
              {plan ? "This plan so far" : "How this adds up to your net"}
            </Text>
            {plan ? (
              <Text style={styles.forestNote} testID="money-charge-plan-totals">
                Totals for every payment on this plan so far, not only the one
                above.
              </Text>
            ) : null}
            {!d.settled ? (
              <Text style={styles.forestNote} testID="money-charge-fees-pending">
                Stripe has not posted the fees for this charge yet, so the
                amounts below are not final.
              </Text>
            ) : null}
            {rows.map((r) => (
              <View
                key={r.key}
                style={[styles.bRow, styles.forestLine]}
                accessible
                accessibilityLabel={spokenRow(r, c.currency)}
              >
                <Text style={[styles.bLabel, r.sign === 0 ? styles.forestTotal : styles.forestLabel]}>
                  {r.label}
                </Text>
                <Text style={[styles.bLabel, styles.forestAmount, r.sign === 0 && styles.forestTotal]}>
                  {r.sign < 0 ? "-" : ""}
                  {money(r.cents, c.currency)}
                </Text>
                {r.note ? <Text style={[styles.bNote, styles.forestLabel]}>{r.note}</Text> : null}
              </View>
            ))}
          </View>
        )}
        {c.client.id ? (
          <TouchableOpacity
            onPress={() => openInboxChat(navigation, c.client.id, c.client.name)}
            style={styles.primary}
            accessibilityRole="button"
            accessibilityLabel={`Message ${c.client.name}`}
            testID="money-charge-message"
          >
            <Text style={styles.primaryText}>Message {c.client.name}</Text>
          </TouchableOpacity>
        ) : null}
      </ScrollView>
    </View>
  );
}
