/**
 * MONEY-WHITE-M: every card of Money, and of the pages one tap below it, is white with a fine line and round corners,
 * as "Packages and prices" is drawn. Each card is named here with its ground (the pattern of schemePanels994.test.tsx),
 * no part of these pages is sand, and every word is read on the ground it really stands on.
 */
import React from "react";
import { StyleSheet } from "react-native";
import { render } from "@testing-library/react-native";

const mockGet = jest.fn();
jest.mock("../../../../services/api", () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a), post: jest.fn(async () => ({ data: {} })) },
}));
jest.mock("../../../../services/sentry", () => ({ captureError: jest.fn(), setSentryUser: jest.fn() }));
jest.mock("expo-web-browser", () => ({ __esModule: true, openBrowserAsync: jest.fn() }));
let mockOnline = true;
jest.mock("../../../../hooks/useNetworkStatus", () => ({
  useNetworkStatus: () => ({ isOnline: mockOnline, isInternetReachable: mockOnline }),
}));
jest.mock("../../../../hooks/useAIBudget", () => ({
  useAIBudget: () => ({
    data: { used_displayed_cents: 1840, total_displayed_cents: 12500, pct_used: 14.7 }, error: null, isFetching: false, refetch: async () => undefined,
  }),
}));
let mockCoach = 0; // the app keeps the last word on each coach: another one in each case
jest.mock("../../../../hooks/useCurrentUser", () => ({ useCurrentUser: () => ({ id: `coach-${mockCoach}`, role: "coach" }) }));
jest.mock("@react-navigation/native", () => ({
  ...jest.requireActual("@react-navigation/native"),
  useNavigation: () => ({
    navigate: jest.fn(),
    goBack: jest.fn(),
    canGoBack: () => true,
    getState: () => ({ index: 1, routes: [] }),
    getParent: () => undefined,
  }),
  useIsFocused: () => true,
  useFocusEffect: (cb: () => void) => {
    jest.requireActual("react").useEffect(() => { cb(); }, [cb]);
  },
}));

import MoneyScreen from "../MoneyScreen";
import MoneyChargeScreen from "../MoneyChargeScreen";
import MoneyChargesScreen from "../MoneyChargesScreen";
import CoachSetupScreen from "../../setup/CoachSetupScreen";
import AlertRow from "../../../../components/command-center/AlertRow";

const WHITE = "#FFFDF8";
const SAND = "#F1E8D5";
const LINE = "#DCD5CC";
const CAMEL = "#B08D57";
const GOLD = "#C5A253";
/** The drawing's card, "Packages and prices". */
const CARD = { backgroundColor: WHITE, borderWidth: 1, borderColor: LINE, borderRadius: 16 };

const DAY = "2026-10-01T00:00:00Z";
const refused = (status: number, data: object = {}) => Object.assign(new Error(`HTTP ${status}`), { response: { status, data, headers: {} } });
const TOTALS = {
  gross_cents: 10000, processing_cents: 320, platform_fee_cents: 200, head_coach_split_cents: 0, refunded_cents: 0,
  head_coach_income_cents: 0, net_cents: 9480, charge_count: 2, processing_paid_by: "coach",
};
const CHARGE = {
  id: "ch_1", client: { id: "u_sam", name: "Sam" }, package: { id: "pk", name: "North coaching" }, amount_cents: 4900, currency: "usd",
  billing_type: "recurring", billing_interval: "month", billing_interval_count: 1, state: "paid", refunded_cents: 0, created_at: DAY,
};
const BREAKDOWN = {
  price_cents: 14700, processing_cents: 400, platform_fee_cents: 300, head_coach_split_cents: 0, refunded_cents: 0, net_cents: 14000,
  processing_paid_by: "coach", settled: true,
};
const ATTENTION = {
  count: 2,
  items: [
    {
      kind: "failed_payment", id: "p1", client: { id: "u_sam", name: "Sam" }, amount_cents: 4900, currency: "usd", created_at: DAY,
      failed_payment: {
        purchase_id: "p1", package_name: "North coaching", attempt: 2, max_attempts: 4, next_retry_at: "2026-10-04T00:00:00Z",
        locked_out_at: null, card_update_link_sent_at: null, last_failure_reason: "card_declined",
      },
    },
    {
      kind: "stripe_requirements", id: "acct", client: null, amount_cents: null, currency: null, created_at: null,
      stripe_requirements: { currently_due: ["external_account"], past_due: [], current_deadline: "2026-10-20T00:00:00Z", disabled_reason: null },
    },
  ],
};
const READY = { account_id: "acct_1", state: "active", charges_enabled: true, payouts_enabled: true };
const payout = (id: string, status: string) => ({ id, amount: 94.8, currency: "usd", status, arrival_date: "2026-10-05T00:00:00Z", created_at: DAY, description: null });

let answers: Record<string, unknown>;
beforeEach(() => {
  mockCoach += 1;
  mockOnline = true;
  answers = {
    "/v1/coach/packages": { packages: [] },
    "/v1/coach/money/summary": {
      currency: "usd", window: { from: DAY, to: DAY }, totals: TOTALS, compare_totals: TOTALS, change_cents: 0, change_pct: null,
      recurring: { mrr_cents: 9800, paying_clients: 2, churned_30d: 1, new_clients_30d: 2 }, attention_count: 2, held_from_next_sale_cents: 0, generated_at: DAY,
    },
    "/v1/coach/money/attention": ATTENTION,
    "/v1/coach/money/charges": { charges: [CHARGE, { ...CHARGE, id: "ch_2", state: "failed" }], next_cursor: null },
    "/v1/coach/money/charges/ch_1": { charge: CHARGE, breakdown: BREAKDOWN },
    "/coach/connect/payouts": [payout("po_1", "in_transit"), payout("po_2", "failed")],
    "/coach/connect/metrics": { active_clients: 7, clients_added_30d: 3, sub_coach_acquisition_30d: 1, sub_coach_churn_30d: 1 },
    "/coach/connect/status": READY,
    "/coaches/me/invite-link": { code: "TGP-LNKK234", url: "https://example.com/join/TGP-LNKK234", share_needs_get_paid: false },
  };
  mockGet.mockImplementation(async (url: string, cfg?: { params?: Record<string, string> }) => {
    const answer = answers[url];
    if (answer === undefined) throw refused(404);
    if (answer instanceof Error) throw answer;
    return { data: url.endsWith("/summary") ? { ...(answer as object), window: { from: cfg?.params?.from, to: cfg?.params?.to } } : answer };
  });
});

type View = Awaited<ReturnType<typeof render>>;
const nav = { navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true, getParent: () => undefined, addListener: () => () => undefined } as never;
const PAGES: Record<string, () => React.ReactElement> = {
  money: () => <MoneyScreen />,
  charge: () => <MoneyChargeScreen navigation={nav} route={{ key: "k", name: "CoachMoneyCharge", params: { chargeId: "ch_1" } } as never} />,
  charges: () => <MoneyChargesScreen navigation={nav} route={{ key: "k", name: "CoachMoneyCharges", params: {} } as never} />,
  getPaid: () => <CoachSetupScreen navigation={nav} route={{ key: "k", name: "CoachSetup", params: { section: "get_paid" } } as never} />,
  invite: () => <CoachSetupScreen navigation={nav} route={{ key: "k", name: "CoachSetup", params: { section: "invite" } } as never} />,
};

/** page, state, how it comes about, the card to wait for, and every card that stands there then. */
const STATES: Array<[string, string, () => void, string, string[]]> = [
  ["money", "a coach who is paid", () => undefined, "money-kpi-team-churned", [
    "money-net", "money-packages", "money-ai-pool", "money-payouts", "money-charges",
    "money-kpi-mrr", "money-kpi-paying", "money-kpi-new", "money-kpi-churn", "money-kpi-roster", "money-kpi-joined", "money-kpi-team-acquired", "money-kpi-team-churned",
  ]],
  ["money", "before Stripe is set up", () => {
    answers["/coach/connect/status"] = { account_id: null, state: "not_started", charges_enabled: false, payouts_enabled: false };
  }, "money-setup", ["money-setup", "money-net", "money-packages", "money-ai-pool", "money-payouts", "money-charges"]],
  ["money", "a member of a team", () => {
    for (const url of ["summary", "attention", "charges"]) answers[`/v1/coach/money/${url}`] = refused(403, { kind: "sub_coach_billing_blocked" });
  }, "money-head-coach", ["money-head-coach", "money-ai-pool"]],
  ["charge", "a plan that is paid", () => undefined, "money-charge-breakdown", ["money-charge-client", "money-charge-breakdown"]],
  ["charge", "the latest payment failed", () => {
    answers["/v1/coach/money/charges/ch_1"] = { charge: { ...CHARGE, state: "failed" }, breakdown: BREAKDOWN };
  }, "money-charge-latest-failed", ["money-charge-client", "money-charge-latest-failed", "money-charge-breakdown"]],
  ["charge", "no money moved", () => {
    answers["/v1/coach/money/charges/ch_1"] = {
      charge: { ...CHARGE, billing_type: "one_time", billing_interval: null, billing_interval_count: null, state: "failed" },
      breakdown: { ...BREAKDOWN, price_cents: 4900, processing_cents: 0, platform_fee_cents: 0, net_cents: 0, processing_paid_by: "none", settled: false },
    };
  }, "money-charge-no-money", ["money-charge-client", "money-charge-no-money"]],
  ["charge", "a renewal that waits on the coach", () => {
    answers["/v1/coach/money/charges/ch_1"] = { charge: { ...CHARGE, state: "failed", waiting_on: "coach_account" }, breakdown: BREAKDOWN };
  }, "money-charge-held", ["money-charge-client", "money-charge-held", "money-charge-breakdown"]],
  ["getPaid", "ready", () => undefined, "setup-get-paid", ["setup-get-paid"]],
  ["invite", "the link", () => undefined, "setup-invite", ["setup-invite"]],
  ["invite", "stopped until Get paid is finished", () => {
    answers["/coaches/me/invite-link"] = { code: "TGP-LNKK234", url: "https://example.com/join/TGP-LNKK234", share_needs_get_paid: true };
  }, "share-needs-get-paid", ["setup-invite"]],
];

const flat = (node: { props: Record<string, unknown> }) => (StyleSheet.flatten(node.props.style as never) ?? {}) as Record<string, unknown>;
const open = async (page: string, waitFor?: string): Promise<View> => {
  const view = await render(PAGES[page]());
  if (waitFor) await view.findByTestId(waitFor);
  return view;
};

type Host = { type: string; props: Record<string, unknown>; children: Array<Host | string> | null };
type Word = { words: string; color: string; ground: string };
/** Every node of the page with the ground it stands on, and every word with its own color on that ground. */
function read(view: View): { fills: string[]; words: Word[] } {
  const fills: string[] = [];
  const words: Word[] = [];
  const walk = (node: Host | string, ground: string, color: string): void => {
    if (typeof node === "string") {
      if (/[A-Za-z0-9]/.test(node)) words.push({ words: node, color, ground });
      return;
    }
    const style = flat(node);
    const own = typeof style.backgroundColor === "string" ? style.backgroundColor : null;
    if (own) fills.push(own.toUpperCase());
    for (const child of node.children ?? []) walk(child, own ?? ground, typeof style.color === "string" ? style.color : color);
  };
  const tree = view.toJSON() as unknown as Host | Host[];
  for (const top of Array.isArray(tree) ? tree : [tree]) walk(top, WHITE, "#000000");
  return { fills, words };
}
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
function readsOnWhite(view: View): void {
  const { fills, words } = read(view);
  expect(fills).toContain(WHITE);
  expect(fills).not.toContain(SAND);
  expect(words.length).toBeGreaterThan(3);
  expect(words.filter((w) => contrast(w.color, w.ground) < 4.5)).toEqual([]);
}

describe.each(STATES)("%s, %s", (page, _state, set, waitFor, cards) => {
  beforeEach(() => set());

  it("each card is the drawn one: white, a fine line, round corners", async () => {
    const view = await open(page, waitFor);
    expect(Object.fromEntries(cards.map((id) => [id, flat(view.getByTestId(id))]))).toEqual(Object.fromEntries(cards.map((id) => [id, expect.objectContaining(CARD)])));
  });

  it("no part of the page is sand, and every word reads on its ground", async () => {
    readsOnWhite(await open(page, waitFor));
  });
});

it("the list of charges stands on the page itself: rows, no card, nothing sand", async () => {
  readsOnWhite(await open("charges", "money-charges-row-ch_1"));
});

it("what needs the coach is a white card with the same line; its camel edge stays", async () => {
  const view = await open("money", "money-attention-failed_payment-p1");
  for (const id of ["money-attention-failed_payment-p1", "money-attention-stripe_requirements-acct"])
    expect(flat(view.getByTestId(id))).toMatchObject({ ...CARD, borderLeftWidth: 3, borderLeftColor: CAMEL });
});

it.each([["money", "money-offline"], ["charges", "money-charges-offline"]])("without a connection the notice on %s is white too and keeps its gold line", async (page, id) => {
  mockOnline = false;
  const view = await open(page, id);
  expect(flat(view.getByTestId(id))).toMatchObject({ ...CARD, borderColor: GOLD });
  readsOnWhite(view);
});

it("the chosen chip and the filled button stay green", async () => {
  answers["/coach/connect/status"] = { account_id: null, state: "not_started", charges_enabled: false, payouts_enabled: false };
  const view = await open("money", "money-setup-open");
  expect(flat(view.getByTestId("money-range-30d")).backgroundColor).toBe("#2C4A36");
  expect(flat(view.getByTestId("money-setup-open")).backgroundColor).toBe("#2C4A36");
});

it("the row outside Money keeps its look: this page asks for the white one", async () => {
  const view = await render(<AlertRow clientName="Sam" message="No check-in for 6 days." onPress={() => undefined} testID="row" />);
  expect(flat(view.getByTestId("row"))).toMatchObject({ backgroundColor: SAND, borderLeftWidth: 3 });
});
