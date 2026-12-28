/**
 * PACKAGE-SHARE-M: "Packages and prices" stands in Money's first view, right under the earnings, with the number of
 * packages on sale. The number is quiet: none while it loads, when it fails and when nothing is on sale.
 */
import React from "react";
import { StyleSheet } from "react-native";
import { act, fireEvent, render, waitFor, within } from "@testing-library/react-native";

const mockGet = jest.fn();
jest.mock("../../../../services/api", () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a), post: jest.fn() },
}));
jest.mock("../../../../services/sentry", () => ({ captureError: jest.fn() }));
jest.mock("expo-web-browser", () => ({ __esModule: true, openBrowserAsync: jest.fn() }));
jest.mock("../../../../hooks/useNetworkStatus", () => ({
  useNetworkStatus: () => ({ isOnline: true, isInternetReachable: true }),
}));
jest.mock("../../../../hooks/useAIBudget", () => ({
  useAIBudget: () => ({ data: undefined, error: null, isFetching: false, refetch: async () => undefined }),
}));
const mockNavigate = jest.fn();
let mockFocus: () => void = () => undefined;
jest.mock("@react-navigation/native", () => ({
  ...jest.requireActual("@react-navigation/native"),
  useNavigation: () => ({
    navigate: mockNavigate,
    goBack: jest.fn(),
    canGoBack: () => true,
    getState: () => ({ index: 1, routes: [] }),
    getParent: () => undefined,
  }),
  useIsFocused: () => true,
  useFocusEffect: (cb: () => void) => {
    jest.requireActual("react").useEffect(() => {
      mockFocus = cb;
      cb();
    }, [cb]);
  },
}));

import MoneyScreen from "../MoneyScreen";

const LIST = "/v1/coach/packages";
const DAY = "2026-10-01T00:00:00Z";
const row = (id: string, over: object = {}) => ({ id, name: id, amount_cents: 18000, currency: "usd", interval: "month", is_active: true, published_at: DAY, archived_at: null, ...over });
const MIX = [
  row("a"),
  row("b", { currency: "gbp" }),
  row("draft", { published_at: null }),
  row("old", { is_active: false, archived_at: DAY }),
];
const refused = (status: number, data: object = {}) => Object.assign(new Error(`HTTP ${status}`), { response: { status, data, headers: {} } });
const TOTALS = { gross_cents: 10000, processing_cents: 320, platform_fee_cents: 200, head_coach_split_cents: 0, refunded_cents: 0, head_coach_income_cents: 0, net_cents: 9480, charge_count: 2, processing_paid_by: "coach" };

let packages: () => unknown;
let member = false;
let stripe: () => unknown;
beforeEach(() => {
  jest.clearAllMocks();
  packages = () => ({ packages: MIX });
  member = false;
  stripe = () => ({ account_id: "acct_1", state: "active", charges_enabled: true, payouts_enabled: true });
  mockGet.mockImplementation(async (url: string, cfg?: { params?: Record<string, string> }) => {
    if (url === LIST) return { data: await packages() };
    if (member) throw refused(403, { kind: "sub_coach_billing_blocked" });
    if (url === "/v1/coach/money/summary")
      return {
        data: {
          currency: "usd", window: { from: cfg?.params?.from, to: cfg?.params?.to }, totals: TOTALS, compare_totals: TOTALS, change_cents: 0, change_pct: null,
          recurring: { mrr_cents: 0, paying_clients: 1, churned_30d: 0, new_clients_30d: 0 }, attention_count: 0, held_from_next_sale_cents: 0, generated_at: DAY,
        },
      };
    if (url === "/coach/connect/status") return { data: await stripe() };
    throw refused(404);
  });
});

const reads = () => mockGet.mock.calls.filter(([url]) => url === LIST).length;
const open = async () => {
  const view = await render(<MoneyScreen />);
  await view.findByTestId("money-net-amount");
  return view;
};
type Node = { props: Record<string, unknown>; children?: unknown[] };
const ids = (n: unknown): string[] => (typeof n !== "object" || n === null ? [] : [String((n as Node).props.testID ?? ""), ...((n as Node).children ?? []).flatMap(ids)]).filter(Boolean);

it("one tap from the first view: right under the earnings and over the AI credits, once on the page", async () => {
  const view = await open();
  const all = ids(view.getByTestId("money-screen"));
  const at = all.indexOf("money-packages");
  expect(at).toBeGreaterThan(all.indexOf("money-net"));
  expect(at).toBeLessThan(all.indexOf("money-ai-pool"));
  expect(all.filter((id) => id === "money-packages")).toHaveLength(1);
  expect(view.queryByText("Packages")).toBeNull(); // the row that was last on the page
  // A white card with round corners, as drawn; Money's older cards are cream.
  expect(StyleSheet.flatten(view.getByTestId("money-packages").props.style)).toMatchObject({ backgroundColor: "#FFFDF8", borderRadius: 16, minHeight: 60, marginBottom: 12 });
  await fireEvent.press(view.getByTestId("money-packages"));
  expect(mockNavigate.mock.calls).toEqual([["CoachPackagesList"]]);
});

it("counts the packages on sale, not a draft and not an archived one, and says it", async () => {
  const view = await open();
  expect(await view.findByText("2 selling")).toBeTruthy();
  expect(view.getByTestId("money-packages").props.accessibilityLabel).toBe("Packages and prices, 2 selling");
});

it.each([
  ["while it loads", () => new Promise(() => undefined)],
  ["when it fails", () => Promise.reject(refused(500))],
  ["when it is refused", () => Promise.reject(refused(404, { error: "PACKAGES_NOT_CONFIGURED" }))],
  ["when none is on sale", () => ({ packages: MIX.slice(2) })],
  ["when there is none", () => ({ packages: [] })],
])("no number %s, no error either, and the row still opens the list", async (_n, answer) => {
  packages = answer;
  const view = await open();
  await act(async () => undefined);
  const line = within(view.getByTestId("money-packages"));
  expect(line.getByText("Packages and prices")).toBeTruthy();
  expect(line.queryByText(/selling/)).toBeNull();
  expect(view.getByTestId("money-packages").props.accessibilityLabel).toBe("Packages and prices");
  await fireEvent.press(view.getByTestId("money-packages"));
  expect(mockNavigate).toHaveBeenCalledWith("CoachPackagesList");
});

// "2 selling" beside "Get paid with Stripe" would not be true: clients cannot buy yet.
it.each([
  ["has not begun", () => ({ account_id: null, state: "not_started", charges_enabled: false, payouts_enabled: false })],
  ["is half done", () => ({ account_id: "acct_1", state: "details_needed", charges_enabled: false, payouts_enabled: false })],
  ["is being checked", () => ({ account_id: "acct_1", state: "pending_verification", charges_enabled: false, payouts_enabled: false })],
  ["is held by Stripe", () => ({ account_id: "acct_1", state: "restricted", charges_enabled: false, payouts_enabled: false })],
  ["is still asked", () => new Promise(() => undefined)],
  ["cannot be read", () => Promise.reject(refused(500))],
])("no number while Get paid %s, and the row still opens the list", async (_n, answer) => {
  stripe = answer;
  const view = await open();
  await act(async () => undefined);
  expect(reads()).toBe(1);
  expect(view.queryByText(/selling/)).toBeNull();
  expect(view.getByTestId("money-packages").props.accessibilityLabel).toBe("Packages and prices");
  await fireEvent.press(view.getByTestId("money-packages"));
  expect(mockNavigate).toHaveBeenCalledWith("CoachPackagesList");
});

it("is read again on return and on a pull; a read that fails leaves no old number", async () => {
  const view = await open();
  await view.findByText("2 selling");
  expect(reads()).toBe(1);
  packages = () => ({ packages: [row("a")] });
  await act(async () => mockFocus());
  await view.findByText("1 selling");
  expect(reads()).toBe(2);
  packages = () => Promise.reject(refused(500));
  await act(async () => view.getByTestId("money-screen").props.refreshControl.props.onRefresh());
  await waitFor(() => expect(view.queryByText(/selling/)).toBeNull());
  expect(reads()).toBe(3);
});

it("a member of a team has no row, as before", async () => {
  member = true;
  const view = await render(<MoneyScreen />);
  await view.findByTestId("money-head-coach");
  expect(view.queryByTestId("money-packages")).toBeNull();
});
