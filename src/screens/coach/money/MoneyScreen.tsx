/**
 * S-COACH-MOB-2 — TGP Money, the coach's money page (owner 10-01 11:36:
 * "Money = a coach Home card that expands into full pages, Business metrics
 * merge into it"). Replaces the retired Earnings and Business metrics
 * screens; both old routes redirect here.
 *
 * Sections, each loaded from a live route and failing on its own:
 *   Net to you      /v1/coach/money/summary (Today / 30d / 90d / YTD with
 *                   change vs the previous period; tap for the breakdown)
 *   AI pool         /coach/ai/budget (useAIBudget, polled only while this
 *                   page is focused) and "Buy more credits" (PK-2,
 *                   MoneyAIPool; no button where packs are not sold)
 *   Needs attention /v1/coach/money/attention (failed payments with the
 *                   card-update state, disputes, Stripe requirements)
 *   Payouts         /coach/connect/payouts (next payout + recent)
 *   Business        summary.recurring (MRR, paying, churn, new) +
 *                   /coach/connect/metrics (roster counts)
 *   Recent charges  /v1/coach/money/charges (last 5, See all)
 *   Footer          Payout settings (Stripe Express dashboard), Export CSV
 *                   for taxes (/v1/coach/money/export.csv), Packages
 * A coach who sells in more than one currency switches currency; amounts in
 * different currencies are never added together (#641 B-641-3). Every
 * number is shown only under the period and currency it was loaded for
 * (B-332-1).
 * Every state is handled: loading, empty (no Stripe yet -> set up), error
 * with specific copy and a reference, offline (last numbers kept).
 * COACH-MONEY-C-M: the picked look (K4V3 Style A). The green top (MoneyTop)
 * holds the periods and the net; the cards under it are white, the business
 * numbers stand on one forest card. Before Stripe is set up the green holds
 * the setup and the net stands on white, in the same block.
 */
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useIsFocused, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import * as WebBrowser from "expo-web-browser";
import { useTheme } from "../../../theme/ThemeProvider";
import { brand, colors, layout, radius, typography, type SemanticTokens } from "../../../theme/tokens";
import {
  coachMoneyApi,
  MONEY_RANGES,
  nextPayout,
  windowsFor,
  type AttentionItem,
  type MoneyPayout,
  type MoneyRange,
  type MoneySummary,
} from "../../../api/coachMoneyApi";
import { coachSetupApi } from "../../../api/coachSetupApi";
import { connectCopy } from "../../../lib/coachSetup/connectCopy";
import {
  describeError,
  SUB_COACH_BILLING_BLOCKED,
  type FriendlyError,
} from "../../../lib/coachSetup/errors";
import { noteHeadCoachHandlesMoney } from "../../../lib/money/headCoachRole";
import {
  attentionCopy,
  breakdownRows,
  spokenRow,
  changeLine,
  chargeIsProblem,
  chargeRowLabel,
  chargeStateLabel,
  money,
  movedAwayLine,
  PAYOUT_LABEL,
  RANGE_LABEL,
  shortDate,
} from "../../../lib/money/moneyCopy";
import { captureError } from "../../../services/sentry";
import { featureFlags } from "../../../config/featureFlags";
import { creditPacksHidden } from "../../../config/purchaseSurfaces";
// §2.12 Roman payout notice, moved here from the deleted Earnings screen
// (C-332-2). Gated behind romanChat.
import RomanPayoutNotice from "../../../components/roman/RomanPayoutNotice";
import { assertStripeUrl } from "../../../utils/stripeUrlValidator";
import { useNetworkStatus } from "../../../hooks/useNetworkStatus";
import { useAIBudget } from "../../../hooks/useAIBudget";
import { useRefreshOnOpen } from "../../../hooks/useRefreshOnOpen";
import SetupNotice from "../../../components/coach/setup/SetupNotice";
import { CsvFileError, shareCsvFile } from "../../../lib/money/csvFile";
import { authEvents } from "../../../utils/authEvents";
import KpiTile from "../../../components/command-center/KpiTile";
import AlertRow from "../../../components/command-center/AlertRow";
import type { SettingsStackParamList } from "../../../navigation/CoachNavigator";
import { openInboxChat } from "../../../navigation/coachInbox";
import { useSection } from "./useSection";
import { useScreenInsets } from "../../../ui/layout/Screen";
import MoneyAIPool from "./MoneyAIPool";
import { LARGE_TEXT, MoneyLoading, MoneyTop, serifFit, StillBar } from "./moneyStyleC";

type Nav = NativeStackNavigationProp<SettingsStackParamList, "CoachMoney">;

/** Specific copy for a CSV that could not be saved or shared (OR-114-4). */
export function csvFileFailure(err: CsvFileError): FriendlyError {
  return err.reason === "write"
    ? {
        title: "Your CSV could not be saved on this phone",
        body: "Free up some space on the phone, then export again.",
        requestId: null,
        code: "MONEY_CSV_WRITE_FAILED",
        retryable: true,
      }
    : {
        title: "The share sheet did not open",
        body: "Close any other share sheet that is open, then export again.",
        requestId: null,
        code: "MONEY_CSV_SHARE_FAILED",
        retryable: true,
      };
}

export default function MoneyScreen({
  route,
}: {
  route?: { params?: SettingsStackParamList["CoachMoney"] };
} = {}) {
  const { semanticColors: sc } = useTheme();
  const styles = useMemo(() => makeStyles(sc), [sc]);
  const clock = useScreenInsets().top;
  const { width, fontScale } = useWindowDimensions();
  const navigation = useNavigation<Nav>();
  // B-332-7: the navigator passes the route; Back returns to Home when the
  // Home card opened this page.
  const fromHome = route?.params?.from === "home";
  const { isOnline } = useNetworkStatus();
  const [range, setRange] = useState<MoneyRange>("30d");
  // null = the server's default currency (USD when the coach has any).
  const [currency, setCurrency] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<FriendlyError | null>(null);
  const [exportedAsText, setExportedAsText] = useState(false);
  // An export that finishes after the screen closed (sign-out swaps the
  // stack) or after a newer export started never opens a share sheet or
  // writes state: the CSV belongs to the session that asked for it.
  const mountedRef = useRef(true);
  const exportEpoch = useRef(0);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  // B-340-1 (Sol): a sign-in or sign-out while an export is in flight ends
  // that export (the CSV belongs to the session that asked for it), and the
  // button is usable again.
  useEffect(() => {
    const endExport = () => {
      exportEpoch.current += 1;
      if (!mountedRef.current) return;
      setExporting(false);
      setExportedAsText(false);
    };
    authEvents.on("login", endExport);
    authEvents.on("logout", endExport);
    return () => {
      authEvents.off("login", endExport);
      authEvents.off("logout", endExport);
    };
  }, []);
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [opening, setOpening] = useState(false);
  const [dashError, setDashError] = useState<FriendlyError | null>(null);

  // B-332-1: every summary is tagged with the period and currency it was
  // loaded for. Numbers are shown only under their own period's name; a
  // slow or failed switch never relabels the previous period's money.
  const summary = useSection(
    async () => ({
      range,
      currency,
      summary: await coachMoneyApi.summary(range, { currency }),
    }),
    "load your Money numbers",
    [range, currency],
  );
  // B-332-4 (Sol): the currencies this coach has, remembered from the last
  // summary that loaded, so a failed or slow currency switch never removes
  // the way back to a currency that works.
  const [knownCurrencies, setKnownCurrencies] = useState<{
    list: string[];
    serverDefault: string | null;
  }>({ list: [], serverDefault: null });
  const loadedSummary = summary.data;
  useEffect(() => {
    if (!loadedSummary) return;
    const sm = loadedSummary.summary;
    setKnownCurrencies((prev) => ({
      list: sm.currencies.length > 0 ? sm.currencies : prev.list,
      serverDefault:
        loadedSummary.currency === null ? sm.currency : prev.serverDefault,
    }));
  }, [loadedSummary]);
  const attention = useSection(
    () => coachMoneyApi.attention(),
    "load what needs your attention",
    [],
  );
  const charges = useSection(
    () => coachMoneyApi.charges("all", { limit: 5 }),
    "load your recent charges",
    [],
  );
  const payouts = useSection(
    () => coachMoneyApi.payouts(10),
    "load your payouts",
    [],
  );
  const roster = useSection(
    () => coachMoneyApi.roster(),
    "load your client numbers",
    [],
  );
  const connect = useSection(
    () => coachSetupApi.connectStatus(),
    "check your Stripe status",
    [],
  );
  // The same query as the Coach Home meter, so a bought pack (checkout
  // invalidates it) shows here on return.
  const isFocused = useIsFocused();
  const aiBudget = useAIBudget({ enabled: isFocused });
  const refetchAi = aiBudget.refetch;

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([
      summary.reload(),
      attention.reload(),
      charges.reload(),
      payouts.reload(),
      roster.reload(),
      connect.reload(),
      refetchAi(),
    ]);
    setRefreshing(false);
  }, [summary, attention, charges, payouts, roster, connect, refetchAi]);

  const messageClient = (a: AttentionItem) => {
    if (a.client) openInboxChat(navigation, a.client.id, a.client.name);
  };
  const openStripeSetup = () =>
    navigation.navigate("CoachSetup", { section: "get_paid" });

  const openPayoutSettings = async () => {
    setOpening(true);
    setDashError(null);
    try {
      const url = await coachMoneyApi.dashboardLink();
      assertStripeUrl(url, "MoneyScreen.payoutSettings");
      await WebBrowser.openBrowserAsync(url);
    } catch (err) {
      setDashError(describeError(err, "open your payout settings"));
    } finally {
      setOpening(false);
    }
  };

  // The newest payout Stripe has put in the bank, for the Roman notice.
  const lastPaid =
    payouts.data
      ?.filter((p) => p.status === "paid" && p.arrivalDate)
      .sort(
        (a, b) =>
          Date.parse(b.arrivalDate as string) -
          Date.parse(a.arrivalDate as string),
      )[0] ?? null;
  const c = connect.data;
  const stripeActive = c?.state === "active";
  const tagged = summary.data;
  // The summary for exactly the period and currency on screen, or null.
  const s =
    tagged && tagged.range === range && tagged.currency === currency
      ? tagged.summary
      : null;
  // Business figures (MRR, paying, new, canceled) do not depend on the
  // period, so the last summary in the same currency can show them.
  const business =
    s ?? (tagged && tagged.currency === currency ? tagged.summary : null);
  const largeText = fontScale > LARGE_TEXT;
  const currencies =
    business && business.currencies.length > 0
      ? business.currencies
      : knownCurrencies.list;
  const shownCurrency = business?.currency ?? null;
  // The chip that is selected: the requested currency, else the one the
  // server chose by default.
  const selectedCurrency =
    currency ?? shownCurrency ?? knownCurrencies.serverDefault;
  // C-332-11 (Opus): "No sales yet" only when the charges list actually
  // loaded and is empty, never while it loads or after it failed.
  // While another period or this one again is read, its room stays (Said).
  const noSalesYet =
    (s ? s.totals.chargeCount === 0 : summary.error === null) &&
    charges.data !== null &&
    charges.error === null &&
    charges.data.charges.length === 0;
  // B-332-9 (Opus): an active sub-coach's money is the head coach's. Once
  // any section says so, the page shows that once, with no sections, no
  // payout settings and no export.
  const headCoachHandles = [
    summary,
    attention,
    charges,
    payouts,
    roster,
    connect,
  ].some((x) => x.error?.code === SUB_COACH_BILLING_BLOCKED);
  const summaryLoaded = summary.data !== null;
  useEffect(() => {
    if (headCoachHandles) noteHeadCoachHandlesMoney(true);
    else if (summaryLoaded) noteHeadCoachHandlesMoney(false);
  }, [headCoachHandles, summaryLoaded]);
  // LO-1088-3 B1: each time Money is opened again its sections read again,
  // so a payout alert tapped onto a Money page opened earlier shows the
  // payout as the server holds it now. useRefreshOnOpen: a refocus (the
  // alert's tap, the Money tab, Back from a page over Money) and a return to
  // the foreground while Money is in front (a push tapped with the app in
  // the background). MONEY-FIRST-FOCUS-M (m#1088 round 4 B1): the first focus
  // reads too (readFirstFocus). With coachTabsV2 on, a purchase, refund or
  // dispute link draws Money beneath its page, where Money reads but has no
  // focus; its first focus can be a payout alert tap hours later. At a
  // focused mount every section is still loading, so the guard below sends
  // nothing and the mount stays one read. It reads as a pull does, the last
  // numbers kept under the refresh spinner, but sends no
  // section whose read is still running (the mount's, a pull's, an earlier
  // open's, a Retry, a new period): that read answers, and useSection shows
  // only the newest read's answer. Not on the head coach notice, which has
  // no pull to refresh either.
  useRefreshOnOpen(() => {
    const idle = [summary, attention, charges, payouts, roster, connect].filter(
      (x) => !x.loading,
    );
    if (refreshing || headCoachHandles || idle.length === 0) return;
    setRefreshing(true);
    void Promise.all(idle.map((x) => x.reload())).then(() =>
      setRefreshing(false),
    );
  }, { readFirstFocus: true });
  const anyLoaded = [summary, attention, charges, payouts, connect].some(
    (x) => x.loadedAt !== null,
  );
  const firstLoad =
    !anyLoaded && [summary, connect].some((x) => x.loading) && isOnline;

  // PK-2: on both Money states, the page's one "Buy more credits" (PK-2a: two
  // taps from the Money tab). Hidden like every credit-pack entry where the
  // build may not sell packs. While the Stripe setup card shows its filled
  // button, buying is the quiet text action, so one filled button per page.
  const aiPool = (
    <View style={styles.pool}>
      <MoneyAIPool
        query={aiBudget}
        onBuy={creditPacksHidden() ? undefined : () => navigation.navigate("CreditPackCheckout", undefined)}
        quiet={!!c && !stripeActive}
      />
    </View>
  );

  if (headCoachHandles) {
    return (
      <View ph-no-capture style={styles.page}>
        <ScrollView
          style={styles.page}
          contentContainerStyle={styles.inner}
          testID="money-screen"
        >
          <MoneyTop title="Money" toHome={fromHome} />
          <View
            style={styles.card}
            testID="money-head-coach"
            accessible
            accessibilityLabel="Money is handled by your head coach. Their practice takes payments and receives payouts for the clients you coach. Ask your head coach about payments."
          >
            <Text style={styles.serif}>
              Money is handled by your head coach
            </Text>
            <Text style={styles.body}>
              Your head coach&apos;s practice takes payments and receives
              payouts for the clients you coach. Ask your head coach about
              payments.
            </Text>
          </View>
          {aiPool}
        </ScrollView>
      </View>
    );
  }

  if (firstLoad) {
    return <MoneyLoading title="Money" toHome={fromHome} label="Loading Money" testID="money-loading" />;
  }

  const loadedTime = (at: number | null) =>
    at
      ? new Date(at).toLocaleTimeString(undefined, {
          hour: "numeric",
          minute: "2-digit",
        })
      : null;
  const lastLoaded = loadedTime(summary.loadedAt);
  // LO C3 = LS C1 (m#1088 round 4): payouts kept from an earlier read that
  // could not be refreshed say when, as the summary and Business do.
  const payoutsLoaded =
    payouts.error && payouts.data ? loadedTime(payouts.loadedAt) : null;

  // C-332-4 / C-641-4 / OR-114-4: the selected period, in the selected
  // currency, as the server's tax CSV, handed to the share sheet as a real
  // .csv file (lib/money/csvFile.ts). Only where the system cannot share
  // files does it go out as text, and the screen says so.
  const exportCsv = async () => {
    const epoch = ++exportEpoch.current;
    const current = () => mountedRef.current && exportEpoch.current === epoch;
    setExporting(true);
    setExportError(null);
    setExportedAsText(false);
    try {
      const w = windowsFor(range, new Date());
      const out = await coachMoneyApi.exportCsv(
        { from: w.from, to: w.to },
        currency ?? shownCurrency,
      );
      if (!current()) return;
      // B-340-1: the helper re-checks `current` before it writes or shares.
      const how = await shareCsvFile(out.csv, out.filename, current);
      if (current() && how !== "canceled") setExportedAsText(how === "text");
    } catch (err) {
      if (!current()) return;
      if (err instanceof CsvFileError) {
        setExportError(csvFileFailure(err));
        captureError(err, {
          area: "coach_money",
          action: `export_csv_${err.reason}`,
        });
      } else {
        setExportError(describeError(err, "export your money as a CSV file"));
        if (!(err as { response?: unknown } | null)?.response)
          captureError(err, { area: "coach_money", action: "export_csv" });
      }
    } finally {
      if (current()) setExporting(false);
    }
  };

  // Before Stripe is set up (A-21) the green holds the setup and the net
  // stands on white; in every other state the net is in the green (A-22).
  const notStarted = c?.state === "not_started";
  const setup = c && !stripeActive ? connectCopy(c) : null;
  const setupButton = setup ? (
    <TouchableOpacity
      style={styles.primary}
      onPress={openStripeSetup}
      accessibilityRole="button"
      accessibilityLabel={setup.action ?? "Set up payouts"}
      testID="money-setup-open"
    >
      <Text style={styles.primaryText}>{setup.action ?? "Set up payouts"}</Text>
    </TouchableOpacity>
  ) : null;

  // The business numbers after the first, in today's order, two in a row.
  const team = roster.data?.team;
  const hasTeam = !!team && (team.acquired30d > 0 || team.churned30d > 0);
  const tiles = !business ? [] : [
    { label: "Paying clients", value: business.recurring.payingClients, testID: "money-kpi-paying" },
    { label: "New paying, 30 days", value: business.recurring.newClients30d, testID: "money-kpi-new" },
    { label: "Canceled, 30 days", value: business.recurring.churned30d, testID: "money-kpi-churn" },
    ...(roster.data ? [
      { label: "Clients on your roster", value: roster.data.rosterClients, testID: "money-kpi-roster" },
      { label: "Joined, 30 days", value: roster.data.joined30d, testID: "money-kpi-joined" },
    ] : []),
    ...(hasTeam ? [
      { label: "Your team gained, 30 days", value: team.acquired30d, testID: "money-kpi-team-acquired" },
      { label: "Your team lost, 30 days", value: team.churned30d, testID: "money-kpi-team-churned" },
    ] : []),
  ];
  // Two in a row while half the card holds a label on two lines, else one under the other.
  const oneColumn = (width - 2 * layout.gutter - 2 * CARD_PADDING) / 2 - TILE_GAP < (hasTeam ? 120 : 104) * fontScale;

  const look = notStarted ? netOnWhite(styles, sc) : styles;
  const netPart = (
    <View style={styles.net} testID="money-net">
      <View
        style={styles.chips}
        accessibilityRole="tablist"
        accessibilityLabel="Time period"
      >
        {MONEY_RANGES.map((r) => (
          <TouchableOpacity
            key={r}
            onPress={() => setRange(r)}
            style={[look.chip, styles.period, r === range && look.chipOn]}
            accessibilityRole="tab"
            accessibilityState={{ selected: r === range }}
            accessibilityLabel={RANGE_LABEL[r]}
            testID={`money-range-${r}`}
          >
            <Text style={[look.chipText, r === range && look.chipTextOn]}>
              {RANGE_LABEL[r]}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
      {currencies.length > 1 ? (
        <View
          style={styles.chips}
          accessibilityRole="tablist"
          accessibilityLabel="Currency"
          testID="money-currencies"
        >
          {currencies.map((cur) => {
            const on = cur === selectedCurrency;
            return (
              <TouchableOpacity
                key={cur}
                onPress={() => setCurrency(cur)}
                style={[look.chip, on && look.chipOn]}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`Show amounts in ${cur.toUpperCase()}`}
                testID={`money-currency-${cur}`}
              >
                <Text style={[look.chipText, on && look.chipTextOn]}>
                  {cur.toUpperCase()}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      ) : null}
      {s ? (
        <NetBlock
          s={s}
          range={range}
          loading={summary.loading}
          open={showBreakdown}
          onToggle={() => setShowBreakdown((v) => !v)}
          room={notStarted ? 2 * CARD_PADDING : 0}
          styles={look}
        />
      ) : summary.error ? (
        <Text style={look.netEyebrow}>Net to you, {RANGE_LABEL[range]}</Text>
      ) : (
        // The period's own name over still bars, as high as the amount, its
        // line and its link: the top does not jump when a period is picked.
        <View
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={`Loading net to you, ${RANGE_LABEL[range]}`}
          testID="money-summary-loading"
        >
          <Text style={look.netEyebrow}>Net to you, {RANGE_LABEL[range]}</Text>
          <View style={styles.netWait}>
            <StillBar width="65%" height={50} onWhite={notStarted} />
            <StillBar width="85%" height={16} onWhite={notStarted} />
          </View>
        </View>
      )}
      {noSalesYet ? (
        <Said reading={summary.loading || charges.loading}>
          <View testID="money-empty">
            <Text style={look.netSub}>
              {stripeActive
                ? "No sales yet. Share your invite link so a client can buy your package."
                : "No sales yet. Connect Stripe so clients can pay you, or start with a free package."}
            </Text>
            <TouchableOpacity
              onPress={() =>
                stripeActive
                  ? navigation.navigate("CoachSetup", { section: "invite" })
                  : openStripeSetup()
              }
              style={styles.linkBtn}
              accessibilityRole="button"
              testID="money-empty-action"
            >
              <Text style={look.netLink}>
                {stripeActive ? "Share your invite link" : "Connect Stripe"}
              </Text>
            </TouchableOpacity>
          </View>
        </Said>
      ) : null}
    </View>
  );

  return (
    <View ph-no-capture style={styles.page}>
      <ScrollView
        style={styles.page}
        contentContainerStyle={styles.inner}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void onRefresh()}
            tintColor={sc.textOnAccent}
            progressViewOffset={clock} // the page starts at the top of the glass: the sign turns under the clock
          />
        }
        testID="money-screen"
      >
        <MoneyTop title="Money" toHome={fromHome}>
          {!isOnline ? (
            <View
              style={styles.offline}
              accessibilityRole="alert"
              testID="money-offline"
            >
              <Text style={styles.offlineTitle}>You are offline</Text>
              <Text style={styles.offlineBody}>
                {lastLoaded
                  ? `These are the numbers from ${lastLoaded}. Pull down to refresh once you are back online.`
                  : "Connect to the internet, then pull down to load your numbers."}
              </Text>
            </View>
          ) : null}
          {setup && notStarted ? (
            <View style={styles.net} testID="money-setup">
              <Text style={styles.setupTitle}>{setup.title}</Text>
              <Text style={styles.netSub}>{setup.body}</Text>
            </View>
          ) : null}
          {notStarted ? null : netPart}
        </MoneyTop>

        {notStarted ? setupButton : null}
        {notStarted ? <View style={styles.card}>{netPart}</View> : null}
        {/* Right under the net it explains, so the answer to the tap is in sight. */}
        {s && showBreakdown ? <Breakdown s={s} styles={styles} /> : null}

        {/* Stripe setup state: the setup action when payouts are not ready. */}
        {setup && !notStarted ? (
          <View style={[styles.card, styles.goldEdge]} testID="money-setup">
            <Text style={styles.cardTitle}>{setup.title}</Text>
            <Text style={styles.body}>{setup.body}</Text>
            <View style={styles.inCard}>{setupButton}</View>
          </View>
        ) : null}
        {connect.error && !c ? (
          <View style={styles.alone}>
            <SetupNotice
              card
              error={connect.error}
              onRetry={() => void connect.reload()}
              testID="money-connect-error"
            />
          </View>
        ) : null}

        {s && s.heldFromNextSaleCents !== null && s.heldFromNextSaleCents > 0 ? (
          // Sol B-349-2: the hold is everything still owed back on refunds and
          // chargebacks, not fees only.
          <View style={[styles.card, styles.goldEdge]} testID="money-held">
            <Text style={styles.cardTitle}>
              Held from your next sales:{" "}
              {money(s.heldFromNextSaleCents, s.currency)}
            </Text>
            <Text style={styles.bNote}>
              Still owed back on refunds and chargebacks. It can include money
              from those sales that was already paid out to your bank, plus the
              TGP 2% and Stripe fees on them. TGP takes it from your next sales,
              on top of their usual fees.
            </Text>
          </View>
        ) : null}

        {summary.error && s ? (
          <View style={styles.card} testID="money-summary-stale">
            <Text style={styles.body}>
              {lastLoaded
                ? `These are the numbers from ${lastLoaded}. They could not be refreshed.`
                : "These numbers could not be refreshed."}
            </Text>
            <SetupNotice
              error={summary.error}
              onRetry={() => void summary.reload()}
              testID="money-summary-error"
            />
          </View>
        ) : summary.error ? (
          <View style={styles.alone} testID="money-summary-failed">
            <SetupNotice
              card
              error={summary.error}
              onRetry={() => void summary.reload()}
              testID="money-summary-error"
            />
          </View>
        ) : null}

        {aiPool}

        {/* Needs attention */}
        <Text style={styles.h2} accessibilityRole="header">
          Needs attention
          {attention.data && attention.data.count > 0
            ? ` (${attention.data.count})`
            : ""}
        </Text>
        {attention.error && !attention.data ? (
          <View style={styles.alone}>
            <SetupNotice
              card
              error={attention.error}
              onRetry={() => void attention.reload()}
              testID="money-attention-error"
            />
          </View>
        ) : attention.data ? (
          attention.data.items.length === 0 ? (
            <View style={styles.card}>
              <Said reading={attention.loading} label="Loading what needs your attention">
                <Text style={styles.body} testID="money-attention-empty">
                  Nothing needs you right now.
                </Text>
              </Said>
            </View>
          ) : (
            attention.data.items.map((a) => {
              const copy = attentionCopy(a);
              const act =
                copy.action === "update_stripe"
                  ? openStripeSetup
                  : () => messageClient(a);
              return (
                <AlertRow
                  key={`${a.kind}-${a.id}`}
                  clientName={copy.title}
                  message={copy.lines.join(" ")}
                  messageLines={0}
                  titleLines={0}
                  actionLabel={
                    copy.action === "message_client" && !a.client
                      ? undefined
                      : copy.actionLabel
                  }
                  onPress={act}
                  testID={`money-attention-${a.kind}-${a.id}`}
                  style={styles.alert}
                />
              );
            })
          )
        ) : (
          <ActivityIndicator
            color={sc.accent}
            accessibilityLabel="Loading what needs your attention"
          />
        )}

        {/* Payouts */}
        <Text style={styles.h2} accessibilityRole="header">
          Payouts
        </Text>
        <View style={styles.card} testID="money-payouts">
          {payoutsLoaded ? (
            <Text style={[styles.bNote, styles.staleLine]} testID="money-payouts-stale">
              {`These are the numbers from ${payoutsLoaded}. They could not be refreshed.`}
            </Text>
          ) : null}
          {payouts.error && !payouts.data ? (
            <SetupNotice
              error={payouts.error}
              onRetry={() => void payouts.reload()}
              testID="money-payouts-error"
            />
          ) : payouts.data ? (
            <>
              {featureFlags.romanChat &&
              lastPaid != null &&
              shortDate(lastPaid.arrivalDate) ? (
                <RomanPayoutNotice
                  amount={money(lastPaid.amountCents, lastPaid.currency)}
                  sentOn={shortDate(lastPaid.arrivalDate) as string}
                  mode="default"
                  testID="roman-payout-card"
                />
              ) : null}
              <PayoutsBlock
                list={payouts.data}
                reading={payouts.loading}
                stripeActive={stripeActive}
                styles={styles}
              />
            </>
          ) : (
            <ActivityIndicator
              color={sc.accent}
              accessibilityLabel="Loading payouts"
            />
          )}
        </View>

        {/* Business (the old Business metrics, folded in) */}
        <Text style={styles.h2} accessibilityRole="header">
          Business
        </Text>
        {business ? (
          <View style={styles.forest} testID="money-business">
            {summary.error && lastLoaded ? (
              // C-332-6: kept from an earlier load; say when.
              <Text style={styles.forestNote} testID="money-business-stale">
                {`These are the numbers from ${lastLoaded}. They could not be refreshed.`}
              </Text>
            ) : null}
            <KpiTile
              onForest="lead"
              label="Monthly recurring"
              value={money(business.recurring.mrrCents, business.currency)}
              testID="money-kpi-mrr"
            />
            {pairs(tiles).map((pair) => (
              <View key={pair[0].testID} style={[styles.tiles, oneColumn && styles.tilesDown]}>
                {pair.map((tile, i) => (
                  <KpiTile
                    key={tile.testID}
                    onForest
                    {...tile}
                    style={oneColumn ? (i ? styles.tileUnder : undefined) : i ? styles.tileRight : styles.tileLeft}
                  />
                ))}
              </View>
            ))}
          </View>
        ) : null}
        {business && !roster.data && roster.error ? (
          <View style={styles.alone}>
            <SetupNotice
              card
              error={roster.error}
              onRetry={() => void roster.reload()}
              testID="money-roster-error"
            />
          </View>
        ) : null}

        {/* Recent charges */}
        <Text style={styles.h2} accessibilityRole="header">
          Recent charges
        </Text>
        <View style={[styles.card, styles.listCard]} testID="money-charges">
          {charges.error && !charges.data ? (
            <SetupNotice
              error={charges.error}
              onRetry={() => void charges.reload()}
              testID="money-charges-error"
            />
          ) : charges.data ? (
            charges.data.charges.length === 0 ? (
              <View style={styles.listLine}>
                <Said reading={charges.loading} label="Loading recent charges">
                  <Text style={styles.body}>No charges yet.</Text>
                </Said>
              </View>
            ) : (
              charges.data.charges.map((ch) => (
                <TouchableOpacity
                  key={ch.id}
                  style={[styles.row, largeText && styles.rowDown]}
                  onPress={() =>
                    navigation.navigate("CoachMoneyCharge", { chargeId: ch.id })
                  }
                  accessibilityRole="button"
                  accessibilityLabel={chargeRowLabel(ch)}
                  testID={`money-charge-${ch.id}`}
                >
                  <View style={largeText ? null : styles.rowText}>
                    <Text style={styles.rowTitle}>{ch.client.name}</Text>
                    <Text style={styles.rowSub}>
                      {[ch.packageName, shortDate(ch.createdAt)]
                        .filter(Boolean)
                        .join(", ")}
                    </Text>
                    {movedAwayLine(ch) ? (
                      <Text style={styles.rowSub}>{movedAwayLine(ch)}</Text>
                    ) : null}
                  </View>
                  <View style={largeText ? null : styles.chargeRowEnd}>
                    <Text style={styles.rowAmount}>
                      {money(ch.amountCents, ch.currency)}
                    </Text>
                    <Text
                      style={[
                        styles.rowSub,
                        !largeText && styles.rowEndText,
                        chargeIsProblem(ch) && styles.problem,
                      ]}
                    >
                      {chargeStateLabel(ch)}
                    </Text>
                  </View>
                </TouchableOpacity>
              ))
            )
          ) : (
            <View style={styles.listLine}>
              <ActivityIndicator
                color={sc.accent}
                accessibilityLabel="Loading recent charges"
              />
            </View>
          )}
          <TouchableOpacity
            onPress={() => navigation.navigate("CoachMoneyCharges", {})}
            style={styles.seeAll}
            accessibilityRole="button"
            accessibilityLabel="See all charges"
            testID="money-charges-all"
          >
            <Text style={styles.link}>See all charges</Text>
          </TouchableOpacity>
        </View>

        {/* Footer */}
        <View style={styles.footer} testID="money-footer">
          <TouchableOpacity
            onPress={() =>
              stripeActive ? void openPayoutSettings() : openStripeSetup()
            }
            disabled={opening}
            style={styles.footerRow}
            accessibilityRole="button"
            accessibilityLabel="Payout settings"
            accessibilityHint={
              stripeActive
                ? "Opens your Stripe payout dashboard"
                : "Opens Stripe setup. Payout settings open once Stripe has approved your account"
            }
            accessibilityState={{ busy: opening, disabled: opening }}
            testID="money-payout-settings"
          >
            <View style={styles.rowText}>
              <Text style={styles.footerText}>
                {opening ? "Opening payout settings" : "Payout settings"}
              </Text>
              {!stripeActive ? (
                <Text style={styles.rowSub}>Finish Stripe setup first</Text>
              ) : null}
            </View>
            <Arrow />
          </TouchableOpacity>
          {dashError ? (
            <SetupNotice
              card
              error={dashError}
              onRetry={() => void openPayoutSettings()}
              testID="money-payout-settings-error"
            />
          ) : null}
          <TouchableOpacity
            onPress={() => void exportCsv()}
            disabled={exporting}
            style={styles.footerRow}
            accessibilityRole="button"
            accessibilityLabel={`Export CSV for taxes, ${RANGE_LABEL[range]}`}
            accessibilityHint="Sales, refunds and chargebacks for the selected period, ready for your accountant"
            accessibilityState={{ busy: exporting, disabled: exporting }}
            testID="money-export-csv"
          >
            <View style={styles.rowText}>
              <Text style={styles.footerText}>
                {exporting ? "Preparing your CSV" : "Export CSV for taxes"}
              </Text>
              <Text style={styles.rowSub}>
                {RANGE_LABEL[range]}
                {shownCurrency ? `, ${shownCurrency.toUpperCase()}` : ""}
              </Text>
            </View>
            <Arrow />
          </TouchableOpacity>
          {exportError ? (
            <SetupNotice
              card
              error={exportError}
              onRetry={() => void exportCsv()}
              testID="money-export-csv-error"
            />
          ) : null}
          {exportedAsText && !exportError ? (
            <Text
              style={[styles.rowSub, styles.underRow]}
              accessibilityLiveRegion="polite"
              testID="money-export-csv-text"
            >
              This device cannot attach files from TGP, so the CSV was shared as
              text. Paste it into a spreadsheet, or export again on a phone that
              can share files.
            </Text>
          ) : null}
          <TouchableOpacity
            onPress={() => navigation.navigate("CoachPackagesList")}
            style={[styles.footerRow, styles.footerLast]}
            accessibilityRole="button"
            accessibilityLabel="Packages"
            testID="money-packages"
          >
            <Text style={[styles.footerText, styles.rowText]}>Packages</Text>
            <Arrow />
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
}

type Styles = ReturnType<typeof makeStyles>;
/** The room inside a card, and beside the thin line between two business numbers. */
const [CARD_PADDING, TILE_GAP] = [20, 16];
/** The amount grows with the text up to here: beyond it no line of a phone holds it. */
const AMOUNT_CAP = 1.3;

const pairs = <T,>(list: T[]): T[][] =>
  list.flatMap((_, i) => (i % 2 ? [] : [list.slice(i, i + 2)]));

/** The arrow at the end of a row that opens a page; the row says what it does. */
const Arrow = () => (
  <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <Ionicons name="chevron-forward" size={20} color={colors.graphite} />
  </View>
);

/**
 * An empty sentence is not said while the page reads again (this tab stays
 * open under the others): its room stays, so nothing under it moves.
 */
function Said({ reading, label, children }: { reading: boolean; label?: string; children: React.ReactNode }) {
  const { semanticColors: sc } = useTheme();
  return (
    <View>
      <View
        style={reading ? { opacity: 0 } : null}
        pointerEvents={reading ? "none" : "auto"}
        accessibilityElementsHidden={reading}
        importantForAccessibility={reading ? "no-hide-descendants" : "auto"}
      >
        {children}
      </View>
      {reading && label ? (
        <ActivityIndicator style={StyleSheet.absoluteFill} color={sc.accent} accessibilityLabel={label} />
      ) : null}
    </View>
  );
}

function NetBlock({
  s,
  range,
  loading,
  open,
  onToggle,
  room,
  styles,
}: {
  s: MoneySummary;
  range: MoneyRange;
  loading: boolean;
  open: boolean;
  onToggle: () => void;
  /** What the card around the block takes of the page's width. */
  room: number;
  styles: Styles;
}) {
  const { width, fontScale } = useWindowDimensions();
  const change = changeLine(range, s.changeCents, s.changePct, s.currency);
  const net = money(s.totals.netCents, s.currency);
  const fontSize = serifFit(net, width - 2 * layout.gutter - room, 56, Math.min(fontScale, AMOUNT_CAP));
  return (
    <TouchableOpacity
      onPress={onToggle}
      accessibilityRole="button"
      accessibilityState={{ expanded: open, busy: loading }}
      accessibilityLabel={`Net to you, ${RANGE_LABEL[range]}: ${net}. ${change ?? ""}. ${open ? "Hide" : "Show"} how this adds up`}
      testID="money-net-toggle"
    >
      <Text style={styles.netEyebrow}>Net to you, {RANGE_LABEL[range]}</Text>
      <Text
        style={[styles.netAmount, { fontSize }]}
        numberOfLines={1}
        adjustsFontSizeToFit
        maxFontSizeMultiplier={AMOUNT_CAP}
        testID="money-net-amount"
      >
        {net}
      </Text>
      {change ? (
        <Text style={styles.netSub} testID="money-net-change">
          {change}
        </Text>
      ) : null}
      <Text style={styles.netLink}>
        {open ? "Hide how this adds up" : "How this adds up"}
      </Text>
    </TouchableOpacity>
  );
}

function Breakdown({ s, styles }: { s: MoneySummary; styles: Styles }) {
  const rows = breakdownRows({
    priceCents: s.totals.grossCents,
    processingCents: s.totals.processingCents,
    platformFeeCents: s.totals.platformFeeCents,
    headCoachSplitCents: s.totals.headCoachSplitCents,
    refundedCents: s.totals.refundedCents,
    headCoachIncomeCents: s.totals.headCoachIncomeCents,
    owedBackCents: s.totals.owedBackCents,
    heldFromNextSaleCents: s.heldFromNextSaleCents,
    netCents: s.totals.netCents,
    processingPaidBy: s.totals.processingPaidBy,
  });
  return (
    <View style={styles.card} testID="money-net-breakdown">
      {rows.map((r, i) => (
        <View
          key={r.key}
          style={[styles.bRow, i === 0 && styles.first]}
          accessible
          accessibilityLabel={spokenRow(r, s.currency)}
        >
          <Text style={[styles.bLabel, r.sign === 0 && styles.bTotal]}>
            {r.label}
          </Text>
          <Text style={[styles.bLabel, r.sign === 0 && styles.bTotal]}>
            {r.sign < 0 ? "-" : ""}
            {money(r.cents, s.currency)}
          </Text>
          {r.note ? <Text style={styles.bNote}>{r.note}</Text> : null}
        </View>
      ))}
      <Text style={styles.bNote}>
        Counts sales made in this period, minus refunds and chargebacks made
        in this period, including those on earlier sales.
      </Text>
    </View>
  );
}

function PayoutsBlock({
  list,
  reading,
  stripeActive,
  styles,
}: {
  list: MoneyPayout[];
  reading: boolean;
  stripeActive: boolean;
  styles: Styles;
}) {
  const next = nextPayout(list);
  const largeText = useWindowDimensions().fontScale > LARGE_TEXT;
  if (list.length === 0) {
    return (
      <Said reading={reading} label="Loading payouts">
        <Text style={styles.body} testID="money-payouts-empty">
          {stripeActive
            ? "No payout is scheduled in Stripe yet. Open Payout settings to check your balance and payout schedule."
            : "Payouts start once Stripe has approved your account."}
        </Text>
      </Said>
    );
  }
  return (
    <View>
      {next ? (
        <View style={styles.next} testID="money-next-payout">
          <Text style={styles.eyebrow}>Next payout</Text>
          <Text style={styles.nextAmount} maxFontSizeMultiplier={AMOUNT_CAP}>
            {money(next.amountCents, next.currency)}
          </Text>
          <Text style={styles.rowSub}>
            {next.arrivalDate
              ? `Expected in your bank on ${shortDate(next.arrivalDate)}`
              : PAYOUT_LABEL[next.status]}
          </Text>
        </View>
      ) : null}
      {list.slice(0, 5).map((p, i) => (
        <View
          key={p.id}
          style={[styles.payout, largeText && styles.rowDown, i === 0 && !next && styles.first]}
          accessible
          accessibilityLabel={`${money(p.amountCents, p.currency)}, ${PAYOUT_LABEL[p.status]}${
            p.arrivalDate ? `, ${shortDate(p.arrivalDate)}` : ""
          }`}
        >
          <View style={largeText ? null : styles.rowText}>
            <Text style={styles.rowTitle}>
              {money(p.amountCents, p.currency)}
            </Text>
            {p.failureMessage ? (
              <Text style={[styles.rowSub, styles.problem]}>
                {p.failureMessage}
              </Text>
            ) : null}
          </View>
          <View style={largeText ? null : styles.chargeRowEnd}>
            <Text
              style={[
                styles.rowSub,
                !largeText && styles.rowEndText,
                (p.status === "failed" || p.status === "canceled") &&
                  styles.problem,
              ]}
            >
              {PAYOUT_LABEL[p.status]}
            </Text>
            <Text style={styles.rowSub}>{shortDate(p.arrivalDate) ?? ""}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

const semibold = typography.micro.fontFamily;
const small = { ...typography.bodySmall, color: colors.graphite } as const;
const line = StyleSheet.hairlineWidth;

const caps = { ...typography.caption, fontFamily: semibold, fontWeight: "600", textTransform: "uppercase" } as const;
const link = { ...typography.body, fontFamily: semibold, fontWeight: "600" } as const;

export const makeStyles = (sc: SemanticTokens) =>
  StyleSheet.create({
    // The page: the green top first, then cards with 16 between them.
    page: { flex: 1, backgroundColor: sc.bgPrimary },
    inner: { paddingHorizontal: layout.gutter, paddingBottom: 48, gap: 16 },
    h2: { ...typography.h2, color: sc.textPrimary, marginTop: 12, marginBottom: -4 },
    card: {
      borderWidth: line,
      borderColor: sc.border,
      borderRadius: radius.card,
      backgroundColor: sc.bgSurface,
      padding: CARD_PADDING,
    },
    // Gold (and red, on a charge) only as the edge of a card.
    goldEdge: { borderLeftWidth: 3, borderLeftColor: colors.warning },
    problemEdge: { borderLeftWidth: 3, borderLeftColor: colors.error },
    // SetupNotice and the AI pool bring room of their own.
    alone: { marginVertical: -8 },
    pool: { marginBottom: -12 },
    alert: {
      backgroundColor: sc.bgSurface,
      borderTopWidth: line,
      borderRightWidth: line,
      borderBottomWidth: line,
      borderTopColor: sc.border,
      borderRightColor: sc.border,
      borderBottomColor: sc.border,
      padding: CARD_PADDING,
      marginBottom: 0,
    },
    serif: { ...typography.h2, color: sc.textPrimary, marginBottom: 4 },
    cardTitle: { ...typography.bodyMd, fontFamily: semibold, fontWeight: "600", color: sc.textPrimary },
    body: { ...typography.body, color: colors.graphite },
    // In the green.
    offline: {
      borderWidth: 1,
      borderColor: sc.surface.forestBandLine,
      borderRadius: radius.button,
      padding: 12,
      marginTop: 4,
    },
    offlineTitle: { ...typography.bodyMd, color: sc.textOnAccent },
    offlineBody: { ...typography.bodySmall, color: sc.textOnMastheadMuted },
    setupTitle: { ...typography.h1, color: sc.textOnAccent },
    net: { gap: 6 },
    netEyebrow: { ...caps, color: sc.textOnMastheadMuted, marginTop: 8 },
    netAmount: { ...typography.display, fontSize: 56, lineHeight: 70, fontVariant: ["lining-nums"], color: sc.textOnAccent },
    netSub: { ...typography.body, color: sc.textOnMastheadMuted },
    netLink: { ...link, marginTop: 6, color: sc.data.leaf },
    netWait: { height: 128, paddingTop: 10, gap: 14 },
    chips: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 4 },
    chip: {
      minHeight: 44,
      minWidth: 44,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 14,
      borderWidth: 1,
      borderRadius: radius.button,
      borderColor: sc.data.plannedOnDark,
    },
    period: { flexGrow: 1, paddingHorizontal: 7 }, // the four stand on one line from 360 on
    chipOn: { backgroundColor: sc.bgSurface, borderColor: sc.bgSurface },
    chipText: { ...typography.bodySmall, fontFamily: typography.bodyMd.fontFamily, fontWeight: "500", color: sc.textOnAccent },
    chipTextOn: { color: sc.textPrimary },
    primary: {
      backgroundColor: sc.accent,
      borderRadius: radius.button,
      minHeight: layout.buttonHeight,
      paddingHorizontal: 16,
      paddingVertical: 8,
      alignItems: "center",
      justifyContent: "center",
    },
    primaryText: { ...typography.bodyMd, color: sc.textOnAccent, textAlign: "center" },
    inCard: { marginTop: 16 },
    linkBtn: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
    link: { ...link, color: sc.accentText },
    // Rows: a thin line over each but the first.
    listCard: { paddingVertical: 4 },
    row: {
      flexDirection: "row",
      alignItems: "center",
      minHeight: 64,
      paddingVertical: 10,
      borderBottomWidth: line,
      borderBottomColor: sc.border,
    },
    rowDown: { flexDirection: "column", alignItems: "flex-start", justifyContent: "center" },
    listLine: { minHeight: 64, justifyContent: "center", borderBottomWidth: line, borderBottomColor: sc.border },
    seeAll: { minHeight: 52, justifyContent: "center" },
    payout: {
      flexDirection: "row",
      alignItems: "center",
      minHeight: 56,
      paddingVertical: 8,
      borderTopWidth: line,
      borderTopColor: sc.border,
    },
    next: { paddingBottom: 14 },
    nextAmount: { ...typography.h1, fontVariant: ["lining-nums"], color: sc.textPrimary },
    eyebrow: { ...caps, color: colors.graphite },
    first: { borderTopWidth: 0, paddingTop: 0 },
    rowText: { flex: 1, marginRight: 8 },
    // A charge row's state label ("Waiting on your Stripe account") can be
    // long; it wraps inside at most half the row so the client name keeps the
    // other half.
    chargeRowEnd: { alignItems: "flex-end", flexShrink: 1, maxWidth: "50%" },
    rowEndText: { textAlign: "right" },
    rowTitle: { ...typography.bodyMd, lineHeight: 22, color: sc.textPrimary },
    rowAmount: { ...typography.bodyMd, lineHeight: 22, fontFamily: semibold, fontWeight: "600", color: sc.textPrimary },
    rowSub: { ...small, lineHeight: 20 },
    problem: { color: colors.error },
    // The business numbers on one forest card.
    forest: { borderRadius: radius.card, backgroundColor: sc.surface.forestBand, padding: CARD_PADDING },
    forestNote: { ...typography.bodySmall, color: sc.textOnMastheadMuted, marginBottom: 8 },
    forestTitle: { ...typography.h4, color: sc.textOnAccent, marginBottom: 8 },
    forestLine: { borderTopColor: brand[500] },
    forestLabel: { color: sc.textOnMastheadMuted },
    forestAmount: { color: sc.textOnAccent },
    forestTotal: { fontFamily: semibold, fontWeight: "600", color: sc.textOnAccent },
    // A charge's state in the green: a problem on a small white pill.
    pill: { alignSelf: "flex-start", borderRadius: radius.chip, backgroundColor: sc.bgSurface, paddingHorizontal: 12, paddingVertical: 4 },
    pillText: { ...typography.bodySmall, fontFamily: semibold, fontWeight: "600", color: colors.error },
    tiles: { flexDirection: "row", borderTopWidth: line, borderTopColor: brand[500], marginTop: 14 },
    tilesDown: { flexDirection: "column" },
    tileLeft: { flex: 1, paddingTop: 12, paddingRight: TILE_GAP },
    tileRight: { flex: 1, paddingTop: 12, paddingLeft: TILE_GAP, borderLeftWidth: line, borderLeftColor: brand[500] },
    tileUnder: { marginTop: 14, paddingTop: 12, borderTopWidth: line, borderTopColor: brand[500] },
    // How it adds up: label left, amount right.
    bRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: "space-between",
      columnGap: 12,
      paddingVertical: 10,
      borderTopWidth: line,
      borderTopColor: sc.border,
    },
    bLabel: { ...typography.body, lineHeight: 24, color: sc.textPrimary },
    priceDue: { marginTop: 12, paddingBottom: 0 },
    bTotal: { fontFamily: semibold, fontWeight: "600" },
    bNote: { width: "100%", ...small, marginTop: 4 },
    staleLine: { marginTop: 0, marginBottom: 12 },
    // Plain rows on the sand.
    footer: { marginTop: 8 },
    footerRow: {
      flexDirection: "row",
      alignItems: "center",
      minHeight: 60,
      paddingVertical: 10,
      borderTopWidth: line,
      borderTopColor: sc.border,
    },
    footerLast: { borderBottomWidth: line, borderBottomColor: sc.border },
    footerText: { ...typography.h4, color: sc.textPrimary },
    underRow: { paddingBottom: 12 },
  });

/** The net block on white, before Stripe is set up: the same block with dark words. */
const netOnWhite = (styles: Styles, sc: SemanticTokens) => ({
  ...styles,
  chip: { ...styles.chip, borderColor: sc.border },
  chipOn: { backgroundColor: sc.accent, borderColor: sc.accent },
  chipText: { ...styles.chipText, color: sc.textPrimary },
  chipTextOn: { color: sc.textOnAccent },
  netEyebrow: { ...styles.netEyebrow, color: colors.graphite },
  netAmount: { ...styles.netAmount, color: sc.textPrimary },
  netSub: { ...styles.netSub, color: colors.graphite },
  netLink: { ...styles.netLink, color: sc.accentText },
});
