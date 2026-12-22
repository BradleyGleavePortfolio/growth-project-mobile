/**
 * DISPUTE-WORDS-M (#ALM-E166): the Money page's dispute row says who answers
 * the bank. The charge is on TGP's own Stripe account (separate charges and
 * transfers), so TGP answers; the coach only sends proof. The words are the
 * approved ones, to the letter. Only the two states that still wait for an
 * answer ask for proof or draw the bank's deadline, and only a deadline that
 * is still ahead is drawn.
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
const mockOpenInboxChat = jest.fn();
jest.mock("../../../../navigation/coachInbox", () => ({
  ...jest.requireActual("../../../../navigation/coachInbox"),
  openInboxChat: (...a: unknown[]) => mockOpenInboxChat(...a),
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
import { toAttentionItem } from "../../../../api/coachMoneyApi";
import { SUPPORT_EMAIL } from "../../../../constants/support";
import { attentionCopy } from "../../../../lib/money/moneyCopy";

// Noon UTC reads as the same day in every time zone the tests run in.
const AHEAD = "2099-01-04T12:00:00Z";
const PAST = "2020-01-04T12:00:00Z";

const PROOF = `TGP answers the bank for you. Email proof of your coaching, such as the program you built or session dates, to ${SUPPORT_EMAIL} as soon as you can.`;
const DEADLINE = "The bank's deadline is Jan 4.";

/** One dispute as GET /v1/coach/money/attention sends it. */
function dispute(over: Record<string, unknown> = {}) {
  return {
    kind: "dispute",
    id: "dispute:d1",
    client: { id: "u_sam", name: "Sam Rivera" },
    amount_cents: 20000,
    currency: "usd",
    created_at: "2026-12-20T00:00:00Z",
    dispute: {
      purchase_id: "p1",
      status: "needs_response",
      reason: "product_not_received",
      evidence_due_by: AHEAD,
      ...over,
    },
  };
}

const copyOf = (over: Record<string, unknown> = {}) =>
  attentionCopy(toAttentionItem(dispute(over))!);

describe("d1 a dispute that still waits for an answer", () => {
  describe.each(["needs_response", "warning_needs_response"])("%s", (status) => {
    it("with a deadline ahead: the state, the reason, who answers and where proof goes, the bank's deadline", () => {
      expect(copyOf({ status }).lines).toEqual([
        "$200.00. Needs a response.",
        "Reason given: Product not received.",
        PROOF,
        DEADLINE,
      ]);
    });

    it.each([
      ["no deadline", null],
      ["a past deadline", PAST],
    ])("with %s: the same lines, the deadline left out", (_n, evidence_due_by) => {
      expect(copyOf({ status, evidence_due_by }).lines).toEqual([
        "$200.00. Needs a response.",
        "Reason given: Product not received.",
        PROOF,
      ]);
    });
  });

  it("with no reason from the bank: the proof line follows the state", () => {
    expect(copyOf({ reason: null }).lines).toEqual([
      "$200.00. Needs a response.",
      PROOF,
      DEADLINE,
    ]);
  });

  it("the deadline line goes the moment the deadline is reached", () => {
    const due = Date.parse(AHEAD);
    const now = jest.spyOn(Date, "now");
    try {
      now.mockReturnValue(due - 1);
      expect(copyOf().lines).toContain(DEADLINE);
      now.mockReturnValue(due);
      expect(copyOf().lines).not.toContain(DEADLINE);
    } finally {
      now.mockRestore();
    }
  });
});

describe("d2 every other state asks for nothing and draws no deadline", () => {
  describe.each([
    ["under_review", "Under review with the bank"],
    ["warning_under_review", "Under review with the bank"],
    ["won", "Won"],
    ["lost", "Lost"],
    ["warning_closed", "Warning closed"],
    ["closed", "Closed"],
  ])("%s", (status, shown) => {
    it.each([
      ["a date ahead", AHEAD],
      ["no date", null],
      ["a past date", PAST],
    ])("with %s", (_n, evidence_due_by) => {
      expect(copyOf({ status, evidence_due_by }).lines).toEqual([
        `$200.00. ${shown}.`,
        "Reason given: Product not received.",
      ]);
    });
  });
});

describe("d3 the title and the button stay as they were", () => {
  it.each(["needs_response", "warning_needs_response", "under_review"])(
    "%s",
    (status) => {
      const c = copyOf({ status });
      expect(c.title).toBe("Sam Rivera disputed a charge");
      expect(c.action).toBe("message_client");
      expect(c.actionLabel).toBe("Message Sam Rivera");
    },
  );
});

describe("d4 the row on the Money page", () => {
  const ROW = "money-attention-dispute-dispute:d1";
  const MESSAGE = `$200.00. Needs a response. Reason given: Product not received. ${PROOF} ${DEADLINE}`;

  async function openMoney() {
    mockOpenInboxChat.mockReset();
    mockGet.mockReset();
    mockGet.mockImplementation(async (url: string) => {
      if (url === "/v1/coach/money/attention")
        return { data: { count: 1, items: [dispute()] } };
      throw Object.assign(new Error("not in this test"), {
        response: { status: 404, data: {}, headers: {} },
      });
    });
    const ui = await render(<MoneyScreen />);
    return { row: await ui.findByTestId(ROW) };
  }

  it("a screen reader hears the title, the state, the reason, who answers, the deadline, then the button", async () => {
    const { row } = await openMoney();
    expect(row.props.accessibilityLabel).toBe(
      `Sam Rivera disputed a charge. ${MESSAGE} Message Sam Rivera.`,
    );
  });

  it("draws every word: neither the title nor the lines are held to a number of lines", async () => {
    const { row } = await openMoney();
    const title = within(row).getByText("Sam Rivera disputed a charge");
    const message = within(row).getByText(MESSAGE);
    // 0 is React Native's "no limit".
    expect(title.props.numberOfLines).toBe(0);
    expect(message.props.numberOfLines).toBe(0);
  });

  it("a tap still opens the client's chat", async () => {
    const { row } = await openMoney();
    await fireEvent.press(row);
    expect(mockOpenInboxChat).toHaveBeenCalledTimes(1);
    expect(mockOpenInboxChat.mock.calls[0].slice(1)).toEqual([
      "u_sam",
      "Sam Rivera",
    ]);
  });
});
