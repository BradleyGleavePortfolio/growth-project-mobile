/**
 * GOOGLE-FOLLOWUP-M (#ALM-E135): the Stripe window in Get paid opens with
 * WebBrowser.openAuthSessionAsync, Apple's secure sign-in window on iPhone.
 * preferEphemeralSession: true keeps Apple's "Wants to Use ... to Sign In" box
 * from showing before Stripe's page. The return still comes by redirect URL.
 *
 *  t3  the Stripe window passes { preferEphemeralSession: true }.
 *  t7  its URL and redirect are unchanged.
 */
import React from "react";
import { render, fireEvent, waitFor } from "@testing-library/react-native";

const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock("../../../../services/api", () => ({
  __esModule: true,
  default: {
    get: (...a: unknown[]) => mockGet(...a),
    post: (...a: unknown[]) => mockPost(...a),
    put: jest.fn(),
  },
}));
jest.mock("../../../../services/sentry", () => ({
  captureError: jest.fn(),
  setSentryUser: jest.fn(),
}));
const mockOpenAuth = jest.fn();
jest.mock("expo-web-browser", () => ({
  __esModule: true,
  openAuthSessionAsync: (...a: unknown[]) => mockOpenAuth(...a),
}));

import GetPaidPanel, { CONNECT_RETURN_PREFIX } from "../GetPaidPanel";
import { PAUSED } from "../../../../lib/coachSetup/connectCopy";

const STRIPE_URL = "https://connect.stripe.com/setup/e/acct_1/abc";

beforeEach(() => {
  mockGet.mockReset();
  mockPost.mockReset();
  mockOpenAuth.mockReset();
  mockGet.mockResolvedValueOnce({ data: { account_id: null } });
  mockPost.mockImplementation(async (url: string) => {
    if (url === "/coach/connect/onboarding-link") {
      return { data: { url: STRIPE_URL, expires_at: null } };
    }
    return {
      data: {
        account_id: "acct_1",
        state: "pending_verification",
        details_submitted: true,
        refreshed: true,
      },
    };
  });
  mockOpenAuth.mockResolvedValue({
    type: "success",
    url: "tgp://connect/onboarding/return",
  });
});

async function openStripe() {
  const r = await render(<GetPaidPanel />);
  await r.findByText("Get paid with Stripe");
  await fireEvent.press(r.getByTestId("get-paid-open"));
  await waitFor(() => expect(mockOpenAuth).toHaveBeenCalledTimes(1));
  await r.findByText("Stripe is checking your details");
}

describe("GOOGLE-FOLLOWUP-M: Get paid's Stripe window", () => {
  it("t3 the Stripe window passes preferEphemeralSession: true", async () => {
    await openStripe();
    expect(mockOpenAuth.mock.calls[0]).toHaveLength(3);
    expect(mockOpenAuth.mock.calls[0][2]).toEqual({ preferEphemeralSession: true });
  });

  it("t7 the Stripe window's URL and redirect are unchanged", async () => {
    await openStripe();
    expect(CONNECT_RETURN_PREFIX).toBe("tgp://connect/onboarding");
    expect(mockOpenAuth.mock.calls[0].slice(0, 2)).toEqual([
      STRIPE_URL,
      "tgp://connect/onboarding",
    ]);
  });
});

// COACH-WORDS-M: Stripe can pause an account for a reason alone and list nothing to send. The page then says "Open Stripe to see
// what it says.", so the button has to open Stripe there too, and the page the coach comes back to has to be read anew.
describe("Stripe lists nothing: the button opens Stripe all the same", () => {
  const status = (charges: boolean, payouts: boolean, state = "restricted") => ({
    data: {
      account_id: "acct_1",
      state,
      charges_enabled: charges,
      payouts_enabled: payouts,
      details_submitted: true,
      disabled_reason: state === "active" ? null : "under_review",
      action_required: false,
      requirements: { currently_due: [], past_due: [], current_deadline: null },
      refreshed: true,
    },
  });
  it.each([
    ["payouts", true, false],
    ["payments", false, true],
    ["both", false, false],
  ] as const)("%s paused: Stripe's page opens, and Back shows what Stripe says then", async (what, charges, payouts) => {
    mockGet.mockReset().mockResolvedValueOnce(status(charges, payouts));
    let lifted = false;
    mockPost.mockImplementation(async (url: string) =>
      url === "/coach/connect/onboarding-link"
        ? { data: { url: STRIPE_URL, expires_at: null } }
        : lifted
          ? status(true, true, "active")
          : status(charges, payouts),
    );
    const r = await render(<GetPaidPanel />);
    await r.findByText(PAUSED[what].unlisted);
    await fireEvent.press(r.getByRole("button", { name: "Update details with Stripe" }));
    await waitFor(() => expect(mockPost).toHaveBeenLastCalledWith("/coach/connect/status/refresh"));
    expect(mockOpenAuth).toHaveBeenCalledTimes(1);
    expect(mockOpenAuth.mock.calls[0][0]).toBe(STRIPE_URL);
    expect(r.getByText(PAUSED[what].unlisted)).toBeTruthy(); // nothing changed at Stripe
    lifted = true;
    await fireEvent.press(r.getByRole("button", { name: "Update details with Stripe" }));
    await r.findByText("You are ready to get paid");
  });
});
