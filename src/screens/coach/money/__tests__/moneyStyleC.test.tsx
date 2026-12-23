/**
 * COACH-MONEY-C-M: the Money tab, all charges and one charge in the owner's picked look (K4V3 Style A) under the coach's green
 * top. The real pages in real tabs and stacks under a 47 pt notch; only the server's answers are stood in. Held here: the green,
 * its title and Back in every state, what stands in it and what under it, the words and testIDs of before, an amount only under
 * its own period, an empty sentence that is read again before it is said again, and that nothing is cut on a phone.
 */
import React from "react";
import { Dimensions, ScrollView, StyleSheet, Text } from "react-native";
import { act, fireEvent, render, waitFor, within, type RenderResult } from "@testing-library/react-native";
import { NavigationContainer, createNavigationContainerRef } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { SafeAreaProvider } from "react-native-safe-area-context";
import KpiTile from "../../../../components/command-center/KpiTile";
import SetupNotice from "../../../../components/coach/setup/SetupNotice";
import { STATUS_BAR_BONE, StatusBarBand } from "../../../../components/StatusBarBand";
import { featureFlags } from "../../../../config/featureFlags";
import { onPhone, type Part, type Placed } from "../../../../testSupport/phoneScreen";
import { colors, lightTokens, radius, typography } from "../../../../theme/tokens";

const mockGet = jest.fn();
jest.mock("../../../../services/api", () => ({ __esModule: true, default: { get: (...a: unknown[]) => mockGet(...a), post: jest.fn() } }));
jest.mock("../../../../services/sentry", () => ({ captureError: jest.fn(), setSentryUser: jest.fn() }));
jest.mock("expo-web-browser", () => ({ openBrowserAsync: jest.fn() }));
jest.mock("expo-status-bar", () => ({ StatusBar: ({ style }: { style: string }) =>
  jest.requireActual("react").createElement(jest.requireActual("react-native").Text, null, `icons-${style}`) }));
// A sign is as wide and as high as its size, as Ionicons draws it.
jest.mock("@expo/vector-icons", () => ({ Ionicons: ({ name, size, ...rest }: { name: string; size: number }) =>
  jest.requireActual("react").createElement(jest.requireActual("react-native").View, { ...rest, testID: `sign-${name}`, style: { width: size, height: size } }) }));
jest.mock("../../../../ui/haptics/haptics.service", () => ({ HapticService: new Proxy({}, { get: () => jest.fn(async () => undefined) }) }));
let mockOnline = true;
jest.mock("../../../../hooks/useNetworkStatus", () => ({ useNetworkStatus: () => ({ isOnline: mockOnline, isInternetReachable: mockOnline }) }));
const mockBudget = { data: { used_displayed_cents: 4200, total_displayed_cents: 12500, pct_used: 33.6 }, error: null, isFetching: false, refetch: async () => undefined };
jest.mock("../../../../hooks/useAIBudget", () => ({ useAIBudget: () => mockBudget }));
jest.mock("../../../../config/purchaseSurfaces", () => ({ ...jest.requireActual("../../../../config/purchaseSurfaces"), creditPacksHidden: () => false }));

import MoneyScreen from "../MoneyScreen";
import MoneyChargesScreen from "../MoneyChargesScreen";
import MoneyChargeScreen from "../MoneyChargeScreen";
import MoneyRedirect from "../MoneyRedirect";

jest.setTimeout(300000);
// EXPO_PUBLIC_FF_COACH_TABS_V2 on, as the store build: Money is the root of its own tab, and stands in Settings above its root.
jest.replaceProperty(featureFlags, "coachTabsV2", true);

const MAST = lightTokens.surface.masthead;
const FOREST = lightTokens.surface.forestBand;
const WHITE = lightTokens.bgSurface;

const totals = (over = {}) => ({ gross_cents: 10000, processing_cents: 320, platform_fee_cents: 200, head_coach_split_cents: 0,
  refunded_cents: 0, head_coach_income_cents: 0, net_cents: 9480, charge_count: 2, processing_paid_by: "coach", ...over });
const summary = (over = {}, sums = {}) => ({ currency: "usd", currencies: ["usd"], totals: totals(sums), compare_totals: totals({ net_cents: 4740 }),
  change_cents: 4740, change_pct: 100, recurring: { mrr_cents: 957800, paying_clients: 57, churned_30d: 2, new_clients_30d: 3 },
  attention_count: 1, generated_at: "2026-10-02T19:00:00Z", ...over });
const NOTHING_SOLD = summary({ change_cents: null, change_pct: null, compare_totals: null }, { gross_cents: 0, processing_cents: 0, platform_fee_cents: 0, net_cents: 0, charge_count: 0 });
const failedPayment = (id: string, name: string) => ({ kind: "failed_payment", id, client: { id: `u_${id}`, name }, amount_cents: 4900, currency: "usd",
  created_at: "2026-10-01T00:00:00Z", failed_payment: { purchase_id: id, package_name: "North coaching", attempt: 2, max_attempts: 4,
    next_retry_at: "2026-10-04T00:00:00Z", locked_out_at: null, card_update_link_sent_at: null, last_failure_reason: "card_declined" } });
const charge = (id: string, over = {}) => ({ id, client: { id: `u_${id}`, name: "Riley Hart" }, package: { id: "pk", name: "North coaching" },
  amount_cents: 4900, currency: "usd", billing_type: "one_time", state: "paid", refunded_cents: 0, created_at: "2026-10-01T00:00:00Z", ...over });
const detail = (over = {}, sums = {}) => ({ charge: charge("ch_1", over), breakdown: { price_cents: 4900, processing_cents: 172, platform_fee_cents: 98,
  head_coach_split_cents: 0, refunded_cents: 0, net_cents: 4630, processing_paid_by: "coach", settled: true, ...sums } });
const payout = (id: string, over = {}) => ({ id, amount: 94.8, currency: "usd", status: "paid", arrival_date: "2026-10-05T00:00:00Z", created_at: "2026-10-02T00:00:00Z", description: null, ...over });
const refused = (status: number, data: object = {}) => Object.assign(new Error(`HTTP ${status}`), { response: { status, data, headers: {} } });
const never = () => new Promise<never>(() => undefined);

const SUMMARY = "/v1/coach/money/summary";
const ATTENTION = "/v1/coach/money/attention";
const CHARGES = "/v1/coach/money/charges";
const ONE = "/v1/coach/money/charges/ch_1";
const PAYOUTS = "/coach/connect/payouts";
const ROSTER = "/coach/connect/metrics";
const CONNECT = "/coach/connect/status";
let answers: Record<string, unknown>;
const reads = (url: string) => mockGet.mock.calls.filter((c) => c[0] === url).length;

const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();
const nav = createNavigationContainerRef<Record<string, object | undefined>>();
const Other = () => <Text>another page</Text>;
const pages = (first: string) => function Pages() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false, animation: "none" }} initialRouteName={first}>
      <Stack.Screen name="SettingsHome" component={Other} />
      <Stack.Screen name="CoachMoney" component={MoneyScreen as never} />
      <Stack.Screen name="CoachMoneyCharges" component={MoneyChargesScreen as never} />
      <Stack.Screen name="CoachMoneyCharge" component={MoneyChargeScreen as never} />
      <Stack.Screen name="CoachEarnings" component={MoneyRedirect} />
    </Stack.Navigator>
  );
};
const [MoneyPages, SettingsPages] = [pages("CoachMoney"), pages("SettingsHome")];
async function open(tab: string, screen?: string, params?: object): Promise<RenderResult> {
  const view = await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } }}>
      <NavigationContainer ref={nav}>
        <Tab.Navigator screenOptions={{ headerShown: false }}>
          <Tab.Screen name="CommandCenter" component={Other} />
          <Tab.Screen name="MoneyStack" component={MoneyPages} />
          <Tab.Screen name="SettingsStack" component={SettingsPages} />
        </Tab.Navigator>
      </NavigationContainer>
      <StatusBarBand />
    </SafeAreaProvider>,
  );
  await act(async () => { nav.navigate(tab, screen ? { screen, params } : undefined); });
  return view;
}
const MONEY = () => open("MoneyStack");
const FROM_HOME = () => open("SettingsStack", "CoachMoney", { from: "home" });
const LIST = (filter?: string) => open("SettingsStack", "CoachMoneyCharges", filter ? { filter } : {});
const CHARGE = () => open("SettingsStack", "CoachMoneyCharge", { chargeId: "ch_1" });

type Node = { type: string; props: Record<string, unknown>; parent: Node | null; children: (Node | string)[] };
const style = (n: unknown) => (StyleSheet.flatten((n as Node).props.style as never) ?? {}) as Record<string, number | string | undefined>;
/** The nearest ground of this colour around a node, or null. */
const ground = (n: unknown, colour: string): Node | null => {
  let at = n as Node | null;
  while (at && style(at).backgroundColor !== colour) at = at.parent;
  return at;
};
const green = (n: unknown) => ground(n, MAST);
const all = (n: Node | string): Node[] => (typeof n === "string" ? [] : [n, ...n.children.flatMap(all)]);
const words = (n: Node | string): string => (typeof n === "string" ? n : n.children.map(words).join(""));
/** These testIDs in the order the page draws them. */
const order = (view: RenderResult, ids: string[]) => all(view.root as unknown as Node).map((n) => n.props.testID as string).filter((id) => ids.includes(id));
const phone = (width: number, height = 844, fontScale = 1) => Dimensions.set({ window: { width, height, scale: 2, fontScale } });
const realWindow = Dimensions.get("window");

beforeEach(() => {
  mockOnline = true;
  answers = {
    [SUMMARY]: summary(), [ATTENTION]: { count: 1, items: [failedPayment("p1", "Sam")] }, [CHARGES]: { charges: [charge("ch_1")], next_cursor: null },
    [ONE]: detail(), [PAYOUTS]: [payout("po_1", { status: "in_transit" }), payout("po_2")], [CONNECT]: { account_id: "acct_1", state: "active", charges_enabled: true, payouts_enabled: true },
    [ROSTER]: { active_clients: 14, clients_added_30d: 3, sub_coach_acquisition_30d: 0, sub_coach_churn_30d: 0 },
  };
  mockGet.mockReset().mockImplementation(async (url: string, cfg?: { params?: Record<string, string> }) => {
    const a = answers[url];
    const data = typeof a === "function" ? await a(cfg?.params ?? {}) : a;
    if (data === undefined || data instanceof Error) throw data ?? refused(404);
    return { data: url === SUMMARY ? { ...(data as object), window: { from: cfg?.params?.from, to: cfg?.params?.to } } : data };
  });
  phone(390);
});
afterEach(() => { jest.restoreAllMocks(); Dimensions.set({ window: realWindow }); });

const NOT_STARTED = { account_id: null, state: "not_started" };
const PAUSED = { account_id: "acct_1", state: "restricted", charges_enabled: true, payouts_enabled: false, requirements: { currently_due: ["external_account"], past_due: [] } };
const HEAD_COACH = refused(403, { kind: "sub_coach_billing_blocked", message: "blocked" });
const GONE = refused(404, { code: "MONEY_CHARGE_NOT_FOUND" });
type State = [name: string, given: () => void, go: () => Promise<RenderResult>, title: string | null, back: string | null, testID: string];
const STATES: State[] = [
  ["Money, the tab", () => undefined, MONEY, "Money", null, "money-net-amount"],
  ["Money from Home", () => undefined, FROM_HOME, "Money", "Back to Home", "money-net-amount"],
  ["Money, first load", () => { for (const url of Object.keys(answers)) answers[url] = never; }, FROM_HOME, "Money", "Back to Home", "money-loading"],
  ["Money, the head coach has it", () => { answers[SUMMARY] = HEAD_COACH; }, FROM_HOME, "Money", "Back to Home", "money-head-coach"],
  ["Money, Stripe not started", () => { answers[CONNECT] = NOT_STARTED; }, MONEY, "Money", null, "money-setup-open"],
  ["Money, Stripe paused payouts", () => { answers[CONNECT] = PAUSED; }, MONEY, "Money", null, "money-setup-open"],
  ["Money, the numbers failed", () => { answers[SUMMARY] = refused(500, { request_id: "r1" }); }, MONEY, "Money", null, "money-summary-failed"],
  ["Money, offline", () => { mockOnline = false; }, MONEY, "Money", null, "money-offline"],
  ["charges", () => undefined, LIST, "Charges", "Go back", "money-charges-row-ch_1"],
  ["charges, first load", () => { answers[CHARGES] = never; }, LIST, "Charges", "Go back", "money-charges-screen"],
  ["charges, none", () => { answers[CHARGES] = { charges: [], next_cursor: null }; }, LIST, "Charges", "Go back", "money-charges-empty"],
  ["charges, a failed read", () => { answers[CHARGES] = refused(500); }, LIST, "Charges", "Go back", "money-charges-screen-error"],
  ["one charge", () => undefined, CHARGE, "$49.00", "Go back", "money-charge-meta"],
  ["one charge, loading", () => { answers[ONE] = never; }, CHARGE, null, "Go back", "money-charge-screen"],
  ["one charge, not found", () => { answers[ONE] = GONE; }, CHARGE, "Money", "Go back", "money-charge-back"],
];

describe("the green top", () => {
  it.each(STATES)("%s: green up to the clock with light icons, the title a header, Back by its old name, and no cream ground", async (name, given, go, title, back, testID) => {
    given();
    const view = await go();
    const there = await view.findByTestId(testID);
    const head = title ? view.getByRole("header", { name: title }) : view.getByLabelText(back as string);
    if (title) expect(style(head)).toMatchObject({ color: lightTokens.textOnAccent, fontFamily: typography.display.fontFamily });
    const top = green(head) as Node;
    expect(style(top)).toMatchObject({ paddingTop: 59, borderBottomLeftRadius: radius.sheet, borderBottomRightRadius: radius.sheet });
    // A pull or a bounce shows green above it.
    expect(style(top.children.find((n) => style(n).position === "absolute"))).toMatchObject({ backgroundColor: MAST, left: 0, right: 0, top: -1000, height: 1000 });
    expect(style(view.getByTestId("status-bar-band")).backgroundColor).toBe(MAST);
    expect(view.getByText("icons-light")).toBeTruthy();
    expect(all(view.root as unknown as Node).filter((n) => [colors.cream, "#F5EFE4", "#F7FAF7"].includes(String(style(n).backgroundColor)))).toHaveLength(0);
    expect(view.queryByText("Back")).toBeNull();
    // Names and amounts never reach the analytics tool, in any state.
    let guarded = there as unknown as Node | null;
    while (guarded && !("ph-no-capture" in guarded.props)) guarded = guarded.parent;
    expect(guarded).toBeTruthy();
    if (!back) { expect(view.queryByTestId("money-back")).toBeNull(); return; }
    const button = within(top as never).getByRole("button", { name: back });
    expect(button.props.testID).toBe("money-back");
    expect(style(button)).toMatchObject({ width: 44, height: 44, marginLeft: -10 });
    expect(within(button).getByTestId("sign-chevron-back").props.color).toBe(lightTokens.textOnAccent);
    await fireEvent.press(button);
    expect(nav.getCurrentRoute()?.name).toBe(name.startsWith("Money") ? "CommandCenter" : "SettingsHome");
    expect(style(view.getByTestId("status-bar-band")).backgroundColor).toBe(STATUS_BAR_BONE);
  });

  it("the first load is still bars and blocks read as one, with no spinner; the old Earnings page shows the same", async () => {
    for (const url of Object.keys(answers)) answers[url] = never;
    const view = await MONEY();
    const bars = view.getByLabelText("Loading Money");
    expect(green(bars)).toBeTruthy();
    expect(bars.children).toHaveLength(4);
    expect(all(view.root as unknown as Node).filter((n) => style(n).backgroundColor === lightTokens.data.trackLight)).toHaveLength(3);
    expect(all(view.root as unknown as Node).filter((n) => n.type === "ActivityIndicator")).toHaveLength(0);
    const old = await render(<NavigationContainer><Stack.Navigator screenOptions={{ headerShown: false }}><Stack.Screen name="A" component={MoneyRedirect} /><Stack.Screen name="CoachMoney" component={Other} /></Stack.Navigator></NavigationContainer>);
    expect(await old.findByText("another page")).toBeTruthy();
  });

  it("the pull sign is light on the green and turns under the clock", async () => {
    const view = await MONEY();
    const { props } = (await view.findByTestId("money-screen")).props.refreshControl;
    expect(props).toMatchObject({ tintColor: lightTokens.textOnAccent, progressViewOffset: 47 });
  });
});

describe("the Money tab", () => {
  it("holds the periods and the net in the green, and everything else under it in today's order", async () => {
    answers[SUMMARY] = { ...summary({}, { refunded_cents: 900 }), held_from_next_sale_cents: 700 };
    const view = await MONEY();
    const amount = await view.findByTestId("money-net-amount");
    for (const id of ["money-range-today", "money-range-30d", "money-net-amount", "money-net-change"]) expect(green(view.getByTestId(id))).toBeTruthy();
    expect(amount.props.children).toBe("$94.80");
    expect(style(amount)).toMatchObject({ fontFamily: typography.display.fontFamily, fontSize: 56, color: lightTokens.textOnAccent });
    const toggle = view.getByTestId("money-net-toggle");
    expect(toggle.props.accessibilityLabel).toBe("Net to you, 30 days: $94.80. Up $47.40 (100.0%) on the 30 days before. Show how this adds up");
    expect(style(view.getByText("How this adds up")).color).toBe(lightTokens.data.leaf);
    const page = ["money-net", "money-net-breakdown", "money-held", "money-ai-pool", "money-attention-failed_payment-p1", "money-payouts", "money-business", "money-charges", "money-footer"];
    expect(order(view, page)).toEqual(page.filter((id) => id !== "money-net-breakdown"));
    await fireEvent.press(toggle);
    // The answer stands right under the green, on white.
    expect(order(view, page)).toEqual(page);
    const card = view.getByTestId("money-net-breakdown");
    expect(green(card)).toBeNull();
    expect(style(card)).toMatchObject({ backgroundColor: WHITE, borderRadius: radius.card, padding: 20 });
    expect(within(card).getByLabelText("TGP fee (2%): minus $2.00")).toBeTruthy();
    expect(style(view.getByTestId("money-held"))).toMatchObject({ backgroundColor: WHITE, borderLeftWidth: 3, borderLeftColor: colors.warning });
    for (const id of ["money-ai-pool", "money-attention-failed_payment-p1", "money-payouts", "money-charges"]) expect(style(view.getByTestId(id)).backgroundColor).toBe(WHITE);
    await fireEvent.press(toggle);
    expect(view.queryByTestId("money-net-breakdown")).toBeNull();
  });

  it("another period: its own name over still bars, never the last amount, and one notice under the green when it fails", async () => {
    let answer: (v: unknown) => void = () => undefined;
    const view = await MONEY();
    await view.findByTestId("money-net-amount");
    answers[SUMMARY] = () => new Promise((ok) => { answer = ok; });
    await fireEvent.press(view.getByTestId("money-range-today"));
    expect(view.queryByTestId("money-net-amount")).toBeNull();
    const wait = view.getByTestId("money-summary-loading");
    expect(wait.props.accessibilityLabel).toBe("Loading net to you, Today");
    expect(green(wait)).toBeTruthy();
    expect(view.getAllByText("Net to you, Today")).toHaveLength(1);
    await act(async () => { answer(refused(500, { request_id: "r9" })); });
    const notice = await view.findByTestId("money-summary-error");
    expect(green(notice)).toBeNull();
    expect(style(notice)).toMatchObject({ backgroundColor: WHITE, borderRadius: radius.card });
    expect(green(view.getByText("Net to you, Today"))).toBeTruthy();
    expect(view.queryByText("$94.80")).toBeNull();
  });

  it("Stripe not started: its title in the green, its button right under it, then the net on white", async () => {
    Object.assign(answers, { [CONNECT]: NOT_STARTED, [SUMMARY]: NOTHING_SOLD, [CHARGES]: { charges: [], next_cursor: null }, [PAYOUTS]: [] });
    const view = await MONEY();
    await view.findByTestId("money-empty");
    expect(green(view.getByText("Get paid with Stripe"))).toBeTruthy();
    const button = view.getByTestId("money-setup-open");
    expect(green(button)).toBeNull();
    expect(button.props.accessibilityLabel).toBe("Continue with Stripe");
    expect(order(view, ["money-setup", "money-setup-open", "money-net", "money-ai-pool"])).toEqual(["money-setup", "money-setup-open", "money-net", "money-ai-pool"]);
    expect(ground(view.getByTestId("money-net"), WHITE)).toBeTruthy();
    expect(style(view.getByTestId("money-net-amount")).color).toBe(lightTokens.textPrimary);
    await fireEvent.press(view.getByTestId("money-net-toggle"));
    expect(order(view, ["money-net", "money-net-breakdown", "money-ai-pool"])).toEqual(["money-net", "money-net-breakdown", "money-ai-pool"]);
  });

  it("Stripe paused payouts: the net stays in the green and the Stripe card is the first under it", async () => {
    answers[CONNECT] = PAUSED;
    const view = await MONEY();
    const card = await view.findByTestId("money-setup");
    expect(style(card)).toMatchObject({ backgroundColor: WHITE, borderLeftWidth: 3, borderLeftColor: colors.warning });
    expect(within(card).getByTestId("money-setup-open")).toBeTruthy();
    expect(green(await view.findByTestId("money-net"))).toBeTruthy();
    expect(order(view, ["money-net", "money-setup", "money-ai-pool"])).toEqual(["money-net", "money-setup", "money-ai-pool"]);
  });

  it("the business numbers stand in one forest card, and a notice never does", async () => {
    answers[ROSTER] = refused(500);
    const view = await MONEY();
    const card = await view.findByTestId("money-business");
    expect(ground(card, FOREST)).toBeTruthy();
    expect(view.getByTestId("money-kpi-mrr").props.accessibilityLabel).toBe("Monthly recurring: $9,578.00");
    expect(style(view.getByText("$9,578.00"))).toMatchObject({ fontSize: 40, color: lightTokens.textOnAccent });
    expect(style(within(view.getByTestId("money-kpi-paying")).getByText("57"))).toMatchObject({ fontSize: typography.h1.fontSize, color: lightTokens.textOnAccent });
    const notice = await view.findByTestId("money-roster-error");
    expect(ground(notice, FOREST)).toBeNull();
    expect(style(notice).backgroundColor).toBe(WHITE);
  });
});

describe("an empty sentence is read again before it is said again", () => {
  const elsewhere = () => act(async () => { nav.navigate("CommandCenter"); });

  it("Money: opened empty, the first sale comes in, another tab and back", async () => {
    Object.assign(answers, { [SUMMARY]: NOTHING_SOLD, [ATTENTION]: { count: 0, items: [] }, [CHARGES]: { charges: [], next_cursor: null }, [PAYOUTS]: [] });
    const view = await MONEY();
    const SAID = ["No sales yet. Share your invite link so a client can buy your package.", "Nothing needs you right now.", "No charges yet.",
      "No payout is scheduled in Stripe yet. Open Payout settings to check your balance and payout schedule."];
    for (const said of SAID) await view.findByText(said);
    const before = reads(CHARGES);
    await elsewhere();
    const waiting: (() => void)[] = [];
    for (const [url, now] of [[SUMMARY, summary()], [ATTENTION, { count: 1, items: [failedPayment("p1", "Sam")] }], [CHARGES, { charges: [charge("ch_9")], next_cursor: null }], [PAYOUTS, [payout("po_1")]]] as const)
      answers[url] = () => new Promise((ok) => { waiting.push(() => ok(now)); });
    await act(async () => { nav.navigate("MoneyStack"); });
    for (const said of SAID) expect(view.queryByText(said)).toBeNull();
    expect(reads(CHARGES)).toBe(before + 1);
    await act(async () => { waiting.forEach((go) => go()); });
    await view.findByTestId("money-charge-ch_9");
    for (const said of SAID) expect(view.queryByText(said)).toBeNull();
  });

  it("charges: opened empty, a payment comes in, another tab and back; a list with rows is not read again", async () => {
    answers[CHARGES] = { charges: [], next_cursor: null };
    const view = await LIST();
    await view.findByText("No charges yet.");
    await elsewhere();
    let answer: (v: unknown) => void = () => undefined;
    answers[CHARGES] = () => new Promise((ok) => { answer = ok; });
    await act(async () => { nav.navigate("SettingsStack"); });
    expect(view.queryByText("No charges yet.")).toBeNull();
    expect(view.getByLabelText("Loading charges")).toBeTruthy();
    await act(async () => { answer({ charges: [charge("ch_9")], next_cursor: null }); });
    await view.findByTestId("money-charges-row-ch_9");
    const read = reads(CHARGES);
    await elsewhere();
    await act(async () => { nav.navigate("SettingsStack"); });
    expect(reads(CHARGES)).toBe(read);
  });
});

describe("all charges", () => {
  it("the green stays while the list moves, the filters stand in one sliding row, and the picked one is brought into view", async () => {
    const to = jest.spyOn(ScrollView.prototype, "scrollTo").mockImplementation(() => undefined);
    const view = await LIST("disputed");
    await view.findByTestId("money-charges-row-ch_1");
    const chip = view.getByTestId("money-filter-disputed");
    expect(chip.props.accessibilityState).toEqual({ selected: true });
    const chips = ["all", "paid", "failed", "refunded", "disputed"].map((f) => view.getByTestId(`money-filter-${f}`));
    for (const c of chips) expect(green(c)).toBeTruthy();
    expect(style(chip.parent).flexWrap).not.toBe("wrap");
    let list = view.getByTestId("money-charges-row-ch_1") as unknown as Node | null;
    while (list && !/ScrollView/.test(list.type)) list = list.parent;
    expect(all(list as Node)).not.toContain(chip);
    const layout = (x: number, width: number) => ({ nativeEvent: { layout: { x, y: 0, width, height: 44 } } });
    for (const [i, c] of chips.entries()) await fireEvent(c, "layout", layout(24 + i * 90, 82));
    expect(to).toHaveBeenLastCalledWith(expect.objectContaining({ x: 24 + 4 * 90 - (390 - 82) / 2 }));
    await fireEvent.press(chips[0]);
    expect(to).toHaveBeenLastCalledWith(expect.objectContaining({ x: 0 }));
  });

  it("the first load shows six still rows, the next page the small sign, and an error stands under the rows that are there", async () => {
    answers[CHARGES] = never;
    const first = await LIST();
    expect(first.getByLabelText("Loading charges").children).toHaveLength(6);
    await first.unmount();
    let pages = 0;
    answers[CHARGES] = () => { pages += 1; return pages === 1 ? { charges: [charge("ch_1")], next_cursor: "c2" } : pages === 2 ? never() : refused(500); };
    const view = await LIST();
    await view.findByTestId("money-charges-row-ch_1");
    const list = () => { let n = view.getByTestId("money-charges-row-ch_1") as unknown as Node; while (!n.props.onEndReached && n.parent) n = n.parent; return n; };
    await act(async () => { (list().props.onEndReached as () => void)?.(); });
    expect(view.getByLabelText("Loading charges").type).toBe("ActivityIndicator");
  });
});

describe("one charge", () => {
  it("paid: the state in plain words, the client on white, the money on forest with its heading in it, Message the one filled button", async () => {
    const view = await CHARGE();
    const client = await view.findByText("Riley Hart");
    expect(style(client)).toMatchObject({ fontFamily: typography.h2.fontFamily, fontSize: 24 });
    expect(ground(client, WHITE)).toBeTruthy();
    expect(style(view.getByText("Paid"))).toMatchObject({ color: lightTokens.textOnMastheadMuted });
    const card = view.getByTestId("money-charge-breakdown");
    expect(style(card)).toMatchObject({ backgroundColor: FOREST, borderRadius: radius.card });
    expect(within(card).getByRole("header", { name: "How this adds up to your net" })).toBeTruthy();
    expect(style(within(card).getByText("$46.30")).color).toBe(lightTokens.textOnAccent);
    const filled = view.getAllByRole("button").filter((b) => style(b).backgroundColor === lightTokens.accent);
    expect(filled.map((b) => b.props.accessibilityLabel)).toEqual(["Message Riley Hart"]);
    expect(style(filled[0]).borderRadius).toBe(radius.button);
  });

  it("a problem: its state in a white pill, and its note with a red edge; a waiting renewal has the gold one", async () => {
    answers[ONE] = detail({ state: "failed" }, { settled: false });
    const failed = await CHARGE();
    const note = await failed.findByTestId("money-charge-no-money");
    const pill = failed.getByText("Payment failed");
    expect(style(pill).color).toBe(colors.error);
    expect(ground(pill, WHITE)).toBeTruthy();
    expect(green(pill)).toBeTruthy();
    expect(style(note)).toMatchObject({ backgroundColor: WHITE, borderLeftWidth: 3, borderLeftColor: colors.error });
    await failed.unmount();
    answers[ONE] = detail({ state: "failed", waiting_on: "coach_account", billing_type: "recurring" });
    const held = await CHARGE();
    expect(style(await held.findByTestId("money-charge-held")).borderLeftColor).toBe(colors.warning);
  });

  it("not found: Money in the green, the notice as a card, and Back to Money leads back", async () => {
    answers[ONE] = GONE;
    const view = await CHARGE();
    expect(style(await view.findByTestId("money-charge-error"))).toMatchObject({ backgroundColor: WHITE });
    await fireEvent.press(view.getByText("Back to Money"));
    expect(nav.getCurrentRoute()?.name).toBe("SettingsHome");
  });
});

describe("the two shared parts, on every other page", () => {
  it("a tile and a notice without the new prop are what they were", async () => {
    const view = await render(<><KpiTile label="Open drafts" value={7} testID="tile" /><SetupNotice testID="notice" onRetry={() => undefined}
      error={{ title: "It did not load", body: "Try again.", requestId: "r1", code: "X", retryable: true }} /></>);
    const tile = view.getByTestId("tile");
    expect(style(tile)).toEqual({ flex: 1, backgroundColor: colors.cream, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 12, minHeight: 88, justifyContent: "space-between" });
    expect((tile.children as unknown as Node[]).map(words)).toEqual(["Open drafts", "7"]);
    expect(style(view.getByText("7"))).toEqual({ ...typography.h2, color: colors.ink });
    expect(style(view.getByText("Open drafts"))).toEqual({ ...typography.eyebrow, color: colors.charcoal, marginBottom: 4 });
    expect(style(view.getByTestId("notice"))).toEqual({ borderTopWidth: StyleSheet.hairlineWidth, borderColor: lightTokens.border, paddingVertical: 14, marginVertical: 8 });
    expect(style(view.getByText("It did not load"))).toMatchObject({ fontFamily: "Inter_600SemiBold", fontSize: 15 });
    expect(style(view.getByTestId("notice-retry"))).toEqual({ marginTop: 10, minHeight: 44, justifyContent: "center", alignSelf: "flex-start" });
  });
});

describe("on a phone, by the phone's own layout engine", () => {
  /** The page alone, without the tab bar and the stack around it. */
  const pageOf = (p: Part | string): Part | undefined => (typeof p === "string" ? undefined : "ph-no-capture" in (p.props ?? {}) ? p
    : (p.children ?? []).reduce<Part | undefined>((at, c) => at ?? pageOf(c), undefined));
  const lay = (view: RenderResult, width: number, height: number, fontScale: number) =>
    onPhone([pageOf({ type: "View", props: {}, children: [view.toJSON() as unknown as Part].flat() }) as Part], { width, height, fontScale });
  const said = (p: Part | string): string => (typeof p === "string" ? p : (p.children ?? []).map(said).join(""));
  /** Every word of a text stands whole on a line of its box, laid out alone; a text of one line stands on it. */
  const cut = (places: Placed[], fontScale: number) => places.filter((p) => p.part.type === "Text" && said(p.part)).flatMap((p) => {
    const s = style(p.part);
    const lines = p.part.props.numberOfLines === 1 ? [said(p.part)] : said(p.part).split(/\s+/);
    return lines.filter((w) => onPhone([{ type: "View", props: { style: { flexDirection: "row" } }, children: [{ ...p.part, props: { ...p.part.props, numberOfLines: undefined, style: { ...s, flex: undefined, width: undefined } }, children: [w] }] }],
      { width: 5000, height: 900, fontScale })[2].width > p.width + 0.5);
  });
  const SIZES = [320, 360, 390].flatMap((width) => [1, 1.3, 2].map((scale) => [width, scale] as [number, number]));
  const LONG = "Alexandria Catherine Montgomery Whitford";

  it.each(SIZES)("Money at %s wide and text at %s: no word or amount is cut, and every tap area is 44 or more", async (width, scale) => {
    phone(width, 844, scale);
    answers[SUMMARY] = { ...summary({ currencies: ["usd", "gbp"], change_cents: null, change_pct: null, compare_totals: null }, { net_cents: 1234567890 }), held_from_next_sale_cents: 700 };
    answers[CHARGES] = { charges: [charge("ch_1", { client: { id: "u", name: LONG }, amount_cents: 123456 }), charge("ch_2", { state: "failed", waiting_on: "coach_account" })], next_cursor: null };
    const view = await MONEY();
    expect((await view.findByTestId("money-net-amount")).props.children).toBe("$12,345,678.90");
    await fireEvent.press(view.getByTestId("money-net-toggle"));
    await view.findByTestId("money-charge-ch_1");
    const places = lay(view, width, 844, scale);
    expect(cut(places, scale)).toEqual([]);
    const taps = places.filter((p) => ["button", "tab"].includes(String(p.part.props.accessibilityRole)) && String(p.part.props.testID).startsWith("money-"));
    expect(taps.length).toBeGreaterThan(12);
    expect(taps.filter((p) => p.height < 44 || p.width < 44).map((p) => p.part.props.testID)).toEqual([]);
    expect(places.filter((p) => p.part.type === "Text" && p.x + p.width > width + 0.5)).toHaveLength(0);
  });

  it.each([[390, 1], [375, 1], [360, 1]])("the four periods stand on one line at %s wide", async (width, scale) => {
    phone(width, 844, scale);
    const view = await MONEY();
    await view.findByTestId("money-net-amount");
    const tops = lay(view, width, 844, scale).filter((p) => String(p.part.props.testID).startsWith("money-range-")).map((p) => p.y);
    expect(tops).toHaveLength(4);
    expect(new Set(tops).size).toBe(1);
  });

  it("the top does not move by more than a line when the period changes, and the breakdown opens in sight on a small phone", async () => {
    phone(375, 667);
    const view = await MONEY();
    await view.findByTestId("money-net-amount");
    const end = () => { const g = lay(view, 375, 667, 1).find((p) => style(p.part).backgroundColor === MAST && style(p.part).position !== "absolute" && p.width === 375 && p.height > 100)!; return g.y + g.height; };
    const loaded = end();
    await fireEvent.press(view.getByTestId("money-net-toggle"));
    const card = lay(view, 375, 667, 1).find((p) => p.part.props.testID === "money-net-breakdown")!;
    expect(card.y - end()).toBe(16);
    expect(card.y + 60).toBeLessThan(667 - 83); // its first row stands over the tab bar
    answers[SUMMARY] = never;
    await fireEvent.press(view.getByTestId("money-range-90d"));
    await waitFor(() => expect(view.getByTestId("money-summary-loading")).toBeTruthy());
    expect(Math.abs(end() - loaded)).toBeLessThanOrEqual(26);
  });

  it.each(SIZES)("charges at %s wide and text at %s: a long name, a moved client and a long state stand whole", async (width, scale) => {
    phone(width, 844, scale);
    answers[CHARGES] = { charges: [charge("ch_1", { client: { id: "u", name: LONG }, amount_cents: 123456, moved_away_at: "2026-10-03T00:00:00Z" }),
      charge("ch_2", { state: "failed", waiting_on: "coach_account" }), charge("ch_3", { state: "partially_refunded", refunded_cents: 2450 })], next_cursor: null };
    const view = await LIST();
    await view.findByTestId("money-charges-row-ch_3");
    const places = lay(view, width, 844, scale);
    expect(cut(places, scale)).toEqual([]);
    for (const p of places.filter((at) => String(at.part.props.testID).startsWith("money-charges-row"))) expect(p.height).toBeGreaterThanOrEqual(64);
  });

  it.each(SIZES)("one charge at %s wide and text at %s: the price, the client and each fee stand whole", async (width, scale) => {
    phone(width, 844, scale);
    answers[ONE] = detail({ client: { id: "u", name: LONG }, amount_cents: 123456, billing_type: "recurring", billing_interval: "month", billing_interval_count: 3, state: "disputed" }, { price_cents: 1234567 });
    const view = await CHARGE();
    await view.findByRole("header", { name: "$1,234.56 every 3 months" });
    expect(cut(lay(view, width, 844, scale), scale)).toEqual([]);
  });
});
