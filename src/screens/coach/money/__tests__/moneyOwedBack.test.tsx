/**
 * COACH-NET-M: a refund or a chargeback can cost a coach more than the share
 * that was sent back: TGP's 2%, every Stripe fee, and any share Stripe refused
 * to reverse. The server takes that off "Net to you" and names it
 * (owed_back_cents, COACH-NET-BE): 0 when there is none, null when it cannot
 * tell, and missing on a server that does not send it yet. The phone draws one
 * row for it, so the rows add up to the net while the money is still owed and
 * after it was taken, and it never works the net out itself.
 *
 * A 100.00 sale: Stripe 3.20, TGP 2.00, coach 94.80. Fully refunded, it costs
 * the coach 5.20 more. A 49.00 sale: 1.72, 0.98, coach 46.30.
 */
import React from "react";
import { fireEvent, render, within } from "@testing-library/react-native";

const mockGet = jest.fn();
jest.mock("../../../../services/api", () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a), post: jest.fn() },
}));
jest.mock("../../../../services/sentry", () => ({ captureError: jest.fn() }));
jest.mock("expo-web-browser", () => ({
  __esModule: true,
  openBrowserAsync: jest.fn(),
}));
jest.mock("../../../../hooks/useNetworkStatus", () => ({
  useNetworkStatus: () => ({ isOnline: true, isInternetReachable: true }),
}));
jest.mock("../../../../hooks/useAIBudget", () => ({
  useAIBudget: () => ({
    data: undefined,
    error: null,
    isFetching: false,
    refetch: async () => undefined,
  }),
}));
jest.mock("@react-navigation/native", () => {
  const actual = jest.requireActual("@react-navigation/native");
  return {
    ...actual,
    useNavigation: () => ({
      navigate: jest.fn(),
      replace: jest.fn(),
      goBack: jest.fn(),
      canGoBack: () => true,
      getState: () => ({ index: 1, routes: [] }),
      getParent: () => ({ navigate: jest.fn() }),
    }),
    useIsFocused: () => true,
    useFocusEffect: (cb: () => void) => {
      const R = jest.requireActual("react");
      R.useEffect(() => {
        cb();
      }, [cb]);
    },
  };
});

import MoneyScreen from "../MoneyScreen";
import MoneyChargeScreen from "../MoneyChargeScreen";
import {
  coachMoneyApi,
  MoneyPayloadError,
  toSummary,
} from "../../../../api/coachMoneyApi";
import { breakdownRows } from "../../../../lib/money/moneyCopy";

const ROW = "Refund and chargeback costs";

/** Wire amounts: every key gets the server's `_cents` ending. */
const wire = (amounts: Record<string, number>) =>
  Object.fromEntries(
    Object.entries(amounts).map(([k, v]) => [`${k}_cents`, v]),
  );

/** `owed` left out = a server that does not send the number. */
function wireTotals(over: Record<string, number> = {}, owed?: unknown) {
  return {
    ...wire({
      gross: 0,
      processing: 0,
      platform_fee: 0,
      head_coach_split: 0,
      refunded: 0,
      head_coach_income: 0,
      net: 0,
      ...over,
    }),
    charge_count: 1,
    processing_paid_by: "coach",
    ...(owed === undefined ? {} : { owed_back_cents: owed }),
  };
}

const wireSummary = (over: Record<string, unknown> = {}) => ({
  currency: "usd",
  window: { from: "2026-11-22T00:00:00Z", to: "2026-12-22T00:00:00Z" },
  totals: wireTotals(),
  compare_totals: null,
  change_cents: null,
  change_pct: null,
  recurring: {
    mrr_cents: 0,
    paying_clients: 0,
    churned_30d: 0,
    new_clients_30d: 0,
  },
  attention_count: 0,
  generated_at: "2026-12-22T00:00:00Z",
  ...over,
});

const CHARGE = {
  id: "ch_1",
  client: { id: "u_sam", name: "Sam Rivera" },
  package: { id: "pk", name: "Twelve weeks" },
  amount_cents: 10000,
  currency: "usd",
  billing_type: "one_time",
  state: "refunded",
  refunded_cents: 10000,
  created_at: "2026-12-10T12:00:00Z",
};

function wireCharge(owed?: unknown, charge: Record<string, unknown> = {}) {
  return {
    charge: { ...CHARGE, ...charge },
    breakdown: {
      ...wire({
        price: 10000,
        processing: 320,
        platform_fee: 200,
        head_coach_split: 0,
        refunded: 9480,
        net: owed === undefined || owed === null ? 0 : -520,
      }),
      processing_paid_by: "coach",
      settled: true,
      ...(owed === undefined ? {} : { owed_back_cents: owed }),
    },
  };
}

const readTotals = (raw: unknown) =>
  toSummary(wireSummary({ totals: raw })).totals;

/** What Money hands to the rows, from the totals as the server sends them. */
function rowsOf(raw: unknown) {
  const t = readTotals(raw);
  return breakdownRows({ ...t, priceCents: t.grossCents });
}
const labels = (rows: ReturnType<typeof breakdownRows>) =>
  rows.map((r) => r.label);
const added = (rows: ReturnType<typeof breakdownRows>) =>
  rows.reduce((sum, r) => sum + r.sign * r.cents, 0);

beforeEach(() => {
  mockGet.mockReset();
});

describe("o1 the number is read, never guessed", () => {
  const VALUES = [
    ["missing (an older server)", undefined, null],
    ["null", null, null],
    ["0", 0, 0],
    ["5.20", 520, 520],
  ] as const;

  it.each(VALUES)("the period's totals: %s", (_n, sent, read) => {
    expect(readTotals(wireTotals({}, sent)).owedBackCents).toBe(read);
  });

  it.each(VALUES)("the comparison's totals: %s", (_n, sent, read) => {
    const s = toSummary(
      wireSummary({ compare_totals: wireTotals({}, sent), change_cents: 0 }),
    );
    expect(s.compareTotals?.owedBackCents).toBe(read);
  });

  it.each(VALUES)("one charge: %s", async (_n, sent, read) => {
    mockGet.mockResolvedValue({ data: wireCharge(sent) });
    expect((await coachMoneyApi.charge("ch_1")).owedBackCents).toBe(read);
  });

  const BAD = [
    ["text", "520"],
    ["a decimal", 5.2],
    ["a yes or no", true],
  ] as const;
  const fieldOf = (e: unknown) =>
    e instanceof MoneyPayloadError ? e.field : `not refused: ${String(e)}`;

  it.each(BAD)("%s in the totals fails the read by name", (_n, sent) => {
    let caught: unknown = "read";
    try {
      readTotals(wireTotals({}, sent));
    } catch (e) {
      caught = e;
    }
    expect(fieldOf(caught)).toBe("totals.owed_back_cents");
  });

  it.each(BAD)("%s in one charge fails the read by name", async (_n, sent) => {
    mockGet.mockResolvedValue({ data: wireCharge(sent) });
    const caught = await coachMoneyApi.charge("ch_1").catch((e: unknown) => e);
    expect(fieldOf(caught)).toBe("breakdown.owed_back_cents");
  });
});

describe("o2 the row", () => {
  // Every row a period can have today.
  const FULL = {
    gross: 10000,
    processing: 320,
    platform_fee: 200,
    head_coach_split: 500,
    refunded: 8980,
    head_coach_income: 700,
  };
  const TODAY = [
    "Clients paid",
    "Card processing (Stripe)",
    "TGP fee (2%)",
    "Head coach share",
    "Refunds and chargebacks",
    "Your share of your team's sales",
    "Net to you",
  ];

  it.each([
    ["no number", undefined],
    ["null", null],
    ["0", 0],
    ["below 0, which the server never sends", -520],
  ])("with %s: today's exact list of rows", (_n, owed) => {
    expect(labels(rowsOf(wireTotals({ ...FULL, net: 700 }, owed)))).toEqual(
      TODAY,
    );
  });

  it("above 0: one row, taken away, after team income and right before the net", () => {
    const rows = rowsOf(wireTotals({ ...FULL, net: 180 }, 520));
    expect(labels(rows)).toEqual([
      ...TODAY.slice(0, 6),
      ROW,
      TODAY[6],
    ]);
    expect(rows[6]).toMatchObject({ cents: 520, sign: -1 });
    expect(rows[6].note).toBe("The fees on sales that were refunded or charged back.");
  });

  // Every net below is the server's (COACH-NET-BE's own cases).
  it.each([
    [
      "a period with only the refund of an earlier sale",
      { refunded: 9480, net: -10000 },
      520,
    ],
    [
      "a refund whose costs are still owed",
      { gross: 10000, processing: 320, platform_fee: 200, refunded: 9480, net: -520 },
      520,
    ],
    [
      "the same costs after a later sale paid them",
      { gross: 14900, processing: 492, platform_fee: 298, refunded: 9480, net: 4110 },
      520,
    ],
    [
      "a lost dispute with its 15.00 fee",
      { gross: 10000, processing: 320, platform_fee: 200, refunded: 9480, net: -2020 },
      2020,
    ],
    [
      "team income that has to go back",
      { head_coach_income: 500, net: 0 },
      500,
    ],
    [
      "own sales, a head coach share and team income",
      { ...FULL, net: 180 },
      520,
    ],
    [
      "the test mode run of 12-22",
      { gross: 21794, processing: 872, platform_fee: 430, refunded: 6289, net: 11194 },
      3009,
    ],
  ])("%s: the rows add up to the net", (_n, amounts, owed) => {
    const rows = rowsOf(wireTotals(amounts, owed));
    const net = rows[rows.length - 1];
    expect(net).toMatchObject({ key: "net", cents: amounts.net });
    expect(added(rows)).toBe(amounts.net);
  });

  it("the net is the server's own, also when the rows cannot explain it", () => {
    const rows = rowsOf(wireTotals({ gross: 10000, net: 1 }, 520));
    expect(rows[rows.length - 1].cents).toBe(1);
  });
});

describe("o3 on the Money page", () => {
  const HELD_WORDS =
    "Still owed back on refunds and chargebacks. It can include money from those sales that was already paid out to your bank, plus the TGP 2% and Stripe fees on them. TGP takes it from your next sales, on top of their usual fees.";

  async function openRows(summary: Record<string, unknown>) {
    mockGet.mockImplementation(
      async (url: string, cfg?: { params?: Record<string, string> }) => {
        const p = cfg?.params;
        const answers: Record<string, unknown> = {
          "/v1/coach/money/summary": {
            ...wireSummary(summary),
            window: { from: p?.from, to: p?.to },
          },
          "/v1/coach/money/attention": { count: 0, items: [] },
          "/v1/coach/money/charges": { charges: [], next_cursor: null },
          "/coach/connect/payouts": [],
          "/coach/connect/metrics": {
            active_clients: 1,
            clients_added_30d: 0,
          },
          "/coach/connect/status": {
            account_id: "acct",
            state: "active",
            charges_enabled: true,
            payouts_enabled: true,
          },
        };
        return { data: answers[url] };
      },
    );
    const r = await render(<MoneyScreen />);
    await fireEvent.press(await r.findByTestId("money-net-toggle"));
    return r;
  }

  const owedPeriod = { gross: 10000, processing: 320, platform_fee: 200, refunded: 9480, net: -520 };
  const takenPeriod = { gross: 14900, processing: 492, platform_fee: 298, refunded: 9480, net: 4110 };

  it("while it is still owed: the row, and the hold below it in the words it has today", async () => {
    const r = await openRows({
      totals: wireTotals(owedPeriod, 520),
      held_from_next_sale_cents: 520,
    });
    const rows = within(r.getByTestId("money-net-breakdown"));
    expect(rows.getByText(ROW)).toBeTruthy();
    // Twice: this row's cost, and the net, which is below 0 here.
    expect(rows.getAllByText("-$5.20")).toHaveLength(2);
    const held = within(r.getByTestId("money-held"));
    expect(held.getByText("Held from your next sales: $5.20")).toBeTruthy();
    expect(held.getByText(HELD_WORDS)).toBeTruthy();
  });

  it("after it was taken: the row stays, and nothing is held", async () => {
    const r = await openRows({
      totals: wireTotals(takenPeriod, 520),
      held_from_next_sale_cents: 0,
    });
    const rows = within(r.getByTestId("money-net-breakdown"));
    expect(rows.getByText(ROW)).toBeTruthy();
    expect(rows.getByText("-$5.20")).toBeTruthy();
    expect(rows.getByText("$41.10")).toBeTruthy();
    expect(r.queryByTestId("money-held")).toBeNull();
  });

  it.each([
    ["a server that does not send it", undefined],
    ["a period with none", 0],
  ])("%s: no such row", async (_n, owed) => {
    const r = await openRows({ totals: wireTotals(takenPeriod, owed) });
    expect(
      within(r.getByTestId("money-net-breakdown")).queryByText(ROW),
    ).toBeNull();
  });
});

describe("o4 on one charge's page", () => {
  async function openCharge(data: unknown) {
    mockGet.mockResolvedValue({ data });
    const r = await render(
      <MoneyChargeScreen
        navigation={{ goBack: jest.fn(), navigate: jest.fn() } as never}
        route={
          {
            key: "k",
            name: "CoachMoneyCharge",
            params: { chargeId: "ch_1" },
          } as never
        }
      />,
    );
    await r.findByTestId("money-charge-breakdown");
    return r;
  }
  const spoken = (r: Awaited<ReturnType<typeof openCharge>>) =>
    within(r.getByTestId("money-charge-breakdown"))
      .getAllByLabelText(/: (minus )?-?\$/)
      .map((n) => n.props.accessibilityLabel);

  it("draws the row and speaks it as taken away, right before the net", async () => {
    const r = await openCharge(wireCharge(520));
    expect(
      within(r.getByTestId("money-charge-breakdown")).getByText(ROW),
    ).toBeTruthy();
    expect(spoken(r)).toEqual([
      "Clients paid: $100.00",
      "Card processing (Stripe): minus $3.20",
      "TGP fee (2%): minus $2.00",
      "Refunds and chargebacks: minus $94.80",
      "Refund and chargeback costs: minus $5.20. The fees on sales that were refunded or charged back.",
      "Net to you: -$5.20",
    ]);
  });

  it("a plan keeps its own first row", async () => {
    const r = await openCharge(
      wireCharge(520, {
        billing_type: "recurring",
        billing_interval: "month",
        billing_interval_count: 1,
      }),
    );
    expect(spoken(r)[0]).toBe("Clients paid so far: $100.00");
    expect(spoken(r)).toContain(
      "Refund and chargeback costs: minus $5.20. The fees on sales that were refunded or charged back.",
    );
  });

  it.each([
    ["a server that does not send it", undefined],
    ["a charge with none", 0],
  ])("%s: the rows it has today", async (_n, owed) => {
    const r = await openCharge(wireCharge(owed));
    expect(spoken(r).map((l: string) => l.split(":")[0])).toEqual([
      "Clients paid",
      "Card processing (Stripe)",
      "TGP fee (2%)",
      "Refunds and chargebacks",
      "Net to you",
    ]);
  });
});

// PLANS-REREAD-M: what the row is, in one line under it.
describe("o5 the line under the row", () => {
  const FEES = "The fees on sales that were refunded or charged back.";
  const OPEN = "The part still open is held from your next sales.";
  const noteOf = (
    held: number | null | undefined,
    owed: number | null | undefined = 520,
    refunded = 9480,
  ) =>
    breakdownRows({
      ...readTotals(wireTotals({ gross: 10000, refunded, net: -520 }, owed)),
      priceCents: 10000,
      heldFromNextSaleCents: held,
    }).find((r) => r.key === "owed_back")?.note;

  it("something is still held: both sentences", () => {
    expect(noteOf(520)).toBe(`${FEES} ${OPEN}`);
  });

  it.each([
    ["0", 0],
    ["null (an older server)", null],
    ["not known on this page", undefined],
  ])("held is %s: the fees only", (_n, held) => {
    expect(noteOf(held)).toBe(FEES);
  });

  // Stripe refused to take the share back, or the fees were more than the sale: the row is then
  // not only fees on refunded sales, so the first sentence would not be true.
  it("nothing was taken back: the fees sentence is left out", () => {
    expect(noteOf(10000, 10000, 0)).toBe(OPEN);
    expect(noteOf(0, 10000, 0)).toBeUndefined();
  });

  it.each([
    ["missing", undefined],
    ["null", null],
    ["0", 0],
  ])("the row's own number is %s: no row and no line", (_n, owed) => {
    const rows = breakdownRows({
      ...readTotals(wireTotals({ gross: 10000, refunded: 9480 }, owed)),
      priceCents: 10000,
      heldFromNextSaleCents: 520,
    });
    expect(rows.some((r) => r.key === "owed_back" || r.note)).toBe(false);
  });

  const page = (held: number | null) =>
    mockGet.mockImplementation(async (url: string, cfg?: { params?: Record<string, string> }) => {
      const answers: Record<string, unknown> = {
        "/v1/coach/money/summary": {
          ...wireSummary({
            totals: wireTotals({ gross: 10000, processing: 320, platform_fee: 200, refunded: 9480, net: -520 }, 520),
            held_from_next_sale_cents: held,
          }),
          window: { from: cfg?.params?.from, to: cfg?.params?.to },
        },
        "/v1/coach/money/attention": { count: 0, items: [] },
        "/v1/coach/money/charges": { charges: [], next_cursor: null },
        "/coach/connect/payouts": [],
        "/coach/connect/metrics": { active_clients: 1, clients_added_30d: 0 },
        "/coach/connect/status": { account_id: "acct", state: "active", charges_enabled: true, payouts_enabled: true },
      };
      return { data: answers[url] };
    });

  it.each([
    ["with something held", 520, `${FEES} ${OPEN}`],
    ["with nothing held", 0, FEES],
  ])("on Money, %s: drawn, and each row taken away is spoken with minus", async (_n, held, line) => {
    page(held);
    const r = await render(<MoneyScreen />);
    await fireEvent.press(await r.findByTestId("money-net-toggle"));
    const rows = within(r.getByTestId("money-net-breakdown"));
    expect(rows.getByText(line)).toBeTruthy();
    expect(
      rows.getAllByLabelText(/: (minus )?-?\$/).map((n) => n.props.accessibilityLabel),
    ).toEqual([
      "Clients paid: $100.00",
      "Card processing (Stripe): minus $3.20",
      "TGP fee (2%): minus $2.00",
      "Refunds and chargebacks: minus $94.80",
      `Refund and chargeback costs: minus $5.20. ${line}`,
      "Net to you: -$5.20",
    ]);
  });

  it("on one charge's page: the fees line is drawn, and nothing about the hold", async () => {
    mockGet.mockResolvedValue({ data: wireCharge(520) });
    const r = await render(
      <MoneyChargeScreen
        navigation={{ goBack: jest.fn(), navigate: jest.fn() } as never}
        route={{ key: "k", name: "CoachMoneyCharge", params: { chargeId: "ch_1" } } as never}
      />,
    );
    const rows = within(await r.findByTestId("money-charge-breakdown"));
    expect(rows.getByText(FEES)).toBeTruthy();
    expect(rows.queryByText(new RegExp(OPEN))).toBeNull();
  });
});
