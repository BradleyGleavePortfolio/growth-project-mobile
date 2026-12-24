/** LS lens, round 1 of growth-project-mobile#1220. The harness is that of money.test.tsx; the seat's cases stand at the end. */
/**
 * S-COACH-MOB-2 — TGP Money: typed client, copy, Home card, Money page,
 * charges list, charge breakdown, redirects. Every state: loading, empty
 * (no Stripe -> setup action), error with reference, offline.
 */
import React from "react";
import { act, render, fireEvent, waitFor } from "@testing-library/react-native";
import { Share } from "react-native";

const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock("../../../../services/api", () => ({
  __esModule: true,
  default: {
    get: (...a: unknown[]) => mockGet(...a),
    post: (...a: unknown[]) => mockPost(...a),
  },
}));

jest.mock("../../../../services/sentry", () => ({ captureError: jest.fn() }));

// OR-114-4: an in-memory file system and share sheet. The CSV must leave as
// a real .csv file written under the app cache.
const mockFiles = new Map<string, string>();
const mockFs = { failWrite: false };
jest.mock("expo-file-system", () => {
  const join = (parts: unknown[]) =>
    parts
      .map((p) => (typeof p === "string" ? p : (p as { uri: string }).uri))
      .join("/");
  class Directory {
    uri: string;
    constructor(...parts: unknown[]) {
      this.uri = join(parts);
    }
    get exists() {
      return [...mockFiles.keys()].some((k) => k.startsWith(`${this.uri}/`));
    }
    delete() {
      for (const k of [...mockFiles.keys()])
        if (k.startsWith(`${this.uri}/`)) mockFiles.delete(k);
    }
    create() {}
  }
  class File {
    uri: string;
    constructor(...parts: unknown[]) {
      this.uri = join(parts);
    }
    create() {
      if (mockFs.failWrite) throw new Error("No space left on device");
      mockFiles.set(this.uri, "");
    }
    write(content: string) {
      mockFiles.set(this.uri, content);
    }
  }
  return { Directory, File, Paths: { cache: { uri: "file:///cache" } } };
});
const mockSharing = {
  isAvailableAsync: jest.fn(async () => true),
  shareAsync: jest.fn(async (_uri: string, _opts: unknown) => undefined),
};
jest.mock("expo-sharing", () => ({
  isAvailableAsync: () => mockSharing.isAvailableAsync(),
  shareAsync: (uri: string, opts: unknown) => mockSharing.shareAsync(uri, opts),
}));

const mockOpenBrowser = jest.fn();
jest.mock("expo-web-browser", () => ({
  __esModule: true,
  openBrowserAsync: (...a: unknown[]) => mockOpenBrowser(...a),
}));

let mockOnline = true;
jest.mock("../../../../hooks/useNetworkStatus", () => ({
  useNetworkStatus: () => ({
    isOnline: mockOnline,
    isInternetReachable: mockOnline,
  }),
}));

const mockFocus: { current: (() => void) | null } = { current: null };
// PK-2a: null keeps the real credit-pack gate; a test may force it.
let mockPacksHidden: boolean | null = null;
jest.mock("../../../../config/purchaseSurfaces", () => {
  const actual = jest.requireActual("../../../../config/purchaseSurfaces");
  return {
    ...actual,
    creditPacksHidden: () =>
      mockPacksHidden === null ? actual.creditPacksHidden() : mockPacksHidden,
  };
});
const mockNavigate = jest.fn();
const mockReplace = jest.fn();
const mockParentNavigate = jest.fn();
// PK-2: the AI pool reads the budget query; moneyAIPool.test.tsx covers it.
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
      navigate: mockNavigate,
      replace: mockReplace,
      goBack: jest.fn(),
      canGoBack: () => true,
      // EXPO_PUBLIC_FF_COACH_TABS_V2: MoneyBack.tsx:28 reads the stack index (a pushed screen).
      getState: () => ({ index: 1, routes: [] }),
      getParent: () => ({ navigate: mockParentNavigate }),
    }),
    useIsFocused: () => true,
    useFocusEffect: (cb: () => void) => {
      const R = jest.requireActual("react");
      R.useEffect(() => {
        mockFocus.current = cb;
        cb();
      }, [cb]);
    },
  };
});

import path from "path";
// The installed SDK's own touch extractor (what PostHogProvider runs with
// autocapture on; App.tsx keeps it off). Loaded by path because the
// package does not export the subpath.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { autocaptureFromTouchEvent } = require(
  path.resolve(
    __dirname,
    "../../../../../node_modules/posthog-react-native/dist/autocapture.js",
  ),
) as {
  autocaptureFromTouchEvent: (
    e: unknown,
    posthog: { autocapture: jest.Mock },
  ) => void;
};
import { Text } from "react-native";
import {
  MoneyPayloadError,
  nextPayout,
  parseJsonErrorBody,
  toAttentionItem,
  toCharge,
  toPayout,
  toSummary,
  windowsFor,
  type AttentionItem,
} from "../../../../api/coachMoneyApi";
import {
  attentionCopy,
  breakdownRows,
  cadenceLabel,
  changeLine,
  chargeStateLabel,
  FILTER_LABEL,
  PAYOUT_LABEL,
} from "../../../../lib/money/moneyCopy";
import {
  describeError,
  isSubCoachBillingBlocked,
} from "../../../../lib/coachSetup/errors";
import MoneyScreen from "../MoneyScreen";
import MoneyChargesScreen from "../MoneyChargesScreen";
import MoneyChargeScreen from "../MoneyChargeScreen";
import MoneyRedirect from "../MoneyRedirect";
import MoneyHomeCard from "../../../../components/coach/money/MoneyHomeCard";
import { authEvents } from "../../../../utils/authEvents";
import { featureFlags } from "../../../../config/featureFlags";

// Pins EXPO_PUBLIC_FF_COACH_TABS_V2 off: Message client opens the chat over Clients here (coachInbox.ts:18 sends it to Messages when on).
jest.replaceProperty(featureFlags, "coachTabsV2", false);

function httpError(status: number, data?: Record<string, unknown>) {
  return Object.assign(new Error(`HTTP ${status}`), {
    response: { status, data: data ?? {}, headers: {} },
  });
}

const totals = (over: Record<string, unknown> = {}) => ({
  gross_cents: 10000,
  processing_cents: 320,
  platform_fee_cents: 200,
  head_coach_split_cents: 0,
  refunded_cents: 0,
  head_coach_income_cents: 0,
  net_cents: 9480,
  charge_count: 2,
  processing_paid_by: "coach",
  ...over,
});

const SUMMARY = {
  currency: "usd",
  window: { from: "2026-09-02T00:00:00Z", to: "2026-10-02T00:00:00Z" },
  totals: totals(),
  compare_totals: totals({ net_cents: 4740 }),
  change_cents: 4740,
  change_pct: 100,
  recurring: {
    mrr_cents: 9800,
    paying_clients: 2,
    churned_30d: 1,
    new_clients_30d: 2,
  },
  attention_count: 2,
  generated_at: "2026-10-02T19:00:00Z",
};

const ATTENTION = {
  count: 2,
  items: [
    {
      kind: "failed_payment",
      id: "p1",
      client: { id: "u_sam", name: "Sam" },
      amount_cents: 4900,
      currency: "usd",
      created_at: "2026-10-01T00:00:00Z",
      failed_payment: {
        purchase_id: "p1",
        package_name: "North coaching",
        attempt: 2,
        max_attempts: 4,
        next_retry_at: "2026-10-04T00:00:00Z",
        locked_out_at: null,
        card_update_link_sent_at: null,
        last_failure_reason: "card_declined",
      },
    },
    {
      kind: "stripe_requirements",
      id: "acct",
      client: null,
      amount_cents: null,
      currency: null,
      created_at: null,
      stripe_requirements: {
        currently_due: ["external_account"],
        past_due: [],
        current_deadline: "2026-10-20T00:00:00Z",
        disabled_reason: null,
      },
    },
  ],
};

const CHARGES = {
  charges: [
    {
      id: "ch_1",
      client: { id: "u_sam", name: "Sam" },
      package: { id: "pk", name: "North coaching" },
      amount_cents: 4900,
      currency: "usd",
      billing_type: "recurring",
      state: "paid",
      refunded_cents: 0,
      created_at: "2026-10-01T00:00:00Z",
    },
  ],
  next_cursor: null,
};

const ACTIVE = {
  account_id: "acct_1",
  state: "active",
  charges_enabled: true,
  payouts_enabled: true,
};

function routeGets(over: Record<string, unknown | Error> = {}) {
  const map: Record<string, unknown> = {
    "/v1/coach/money/summary": SUMMARY,
    "/v1/coach/money/attention": ATTENTION,
    "/v1/coach/money/charges": CHARGES,
    "/coach/connect/payouts": [
      {
        id: "po_1",
        amount: 94.8,
        currency: "usd",
        status: "in_transit",
        arrival_date: "2026-10-05T00:00:00Z",
        created_at: "2026-10-02T00:00:00Z",
        description: null,
      },
    ],
    "/coach/connect/metrics": {
      active_clients: 7,
      clients_added_30d: 3,
      sub_coach_acquisition_30d: 0,
      sub_coach_churn_30d: 0,
    },
    "/coach/connect/status": ACTIVE,
    ...over,
  };
  mockGet.mockImplementation(
    async (url: string, cfg?: { params?: Record<string, string> }) => {
      const v = map[url];
      if (v instanceof Error) throw v;
      if (v === undefined) throw httpError(404);
      if (typeof v === "function") return { data: await v(cfg) };
      return { data: url === SUMMARY_URL ? echoWindow(v, cfg) : v };
    },
  );
}

const SUMMARY_URL = "/v1/coach/money/summary";
/** The backend echoes the window it was asked for (coach-money.service). */
function echoWindow(
  v: unknown,
  cfg?: { params?: Record<string, string> },
): unknown {
  const p = cfg?.params;
  if (!p || !v || typeof v !== "object") return v;
  return { ...(v as object), window: { from: p.from, to: p.to } };
}

beforeEach(() => {
  mockFiles.clear();
  mockFs.failWrite = false;
  mockSharing.isAvailableAsync.mockClear();
  mockSharing.shareAsync.mockClear();
  mockGet.mockReset();
  mockPost.mockReset();
  mockNavigate.mockReset();
  mockReplace.mockReset();
  mockParentNavigate.mockReset();
  mockOpenBrowser.mockReset();
  mockOnline = true;
  mockPacksHidden = null;
});

/** LS lens, round 1 of growth-project-mobile#1220: what Money says of Stripe in the top card and under a month without a sale. */
const NO_SALE = {
  "/v1/coach/money/summary": { ...SUMMARY, totals: totals({ net_cents: 0, charge_count: 0, gross_cents: 0 }), compare_totals: null, change_cents: null, change_pct: null, attention_count: 0 },
  "/v1/coach/money/attention": { count: 0, items: [] },
  "/v1/coach/money/charges": { charges: [], next_cursor: null },
  "/coach/connect/payouts": [],
};
const none = { currently_due: [], past_due: [], eventually_due: [], pending_verification: [], current_deadline: null };
it.each([
  ["Stripe checks", { state: "pending_verification", disabled_reason: null }, "Stripe is checking your details"],
  ["Stripe has paused payouts and lists nothing", { state: "restricted", disabled_reason: "under_review" }, "Stripe has paused your payouts"],
])("F5 %s: the line about sales does not ask a connected coach to connect Stripe", async (_n, over, title) => {
  routeGets({ ...NO_SALE, "/coach/connect/status": { account_id: "acct_1", charges_enabled: true, payouts_enabled: false, details_submitted: true, action_required: false, requirements: none, ...over } });
  const r = await render(<MoneyScreen />);
  await r.findByText(title);
  await r.findByTestId("money-empty");
  expect(r.queryAllByText(/Clients can (still )?pay you (now|,)/)).toHaveLength(0);
  expect(r.queryAllByText(/Connect Stripe/)).toHaveLength(0);
});
