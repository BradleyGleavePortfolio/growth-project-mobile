// SWITCH-ON-M (B): the package Share link (PACKAGE-SHARE-LINK-M scope under OR-DYN-8; OR-DYN-16 O1-O8).
// S1 a live package priced in US dollars shows Share link. S2 a draft, archived or non-USD package does not (the buyer
// routes answer 404 for those). S3 with no token the screen mints one (POST /v1/coach/packages/:id/share-link) and opens
// the share sheet with buildPackageShareUrl(token); a package that already holds a token shares it with no mint. S4 the
// reply's share_url is never used. S5 a token that fails isValidPackageShareToken shows the one Alert and no sheet.
// S6 a failed mint shows the same one Alert line, and unsaved edits do not block the link (it sells the saved terms).
import AsyncStorage from "@react-native-async-storage/async-storage";
import React from "react";
import { Alert, Share } from "react-native";
import { fireEvent, render, waitFor } from "@testing-library/react-native";

jest.mock("../theme/ThemeProvider", () => {
  const tokens = jest.requireActual("../theme/tokens").default;
  return {
    useTheme: () => ({
      tokens,
      semanticColors: tokens.lightTokens,
      colors: jest.requireActual("../constants/colors").default,
    }),
  };
});
jest.mock("expo-font", () => ({ isLoaded: () => true }));
jest.mock("../lib/analytics", () => ({ track: jest.fn() }));
jest.mock("../utils/haptics", () => ({
  mediumTap: jest.fn(),
  successTap: jest.fn(),
  warningTap: jest.fn(),
}));
jest.mock("../hooks/useCurrentUser", () => ({
  useCurrentUser: () => ({ id: "coach_s", name: "Coach Lee" }),
}));

const mockPost = jest.fn();
const mockPatch = jest.fn();
jest.mock("../services/api", () => ({
  __esModule: true,
  default: {
    get: jest.fn(),
    post: (...a: unknown[]) => mockPost(...a),
    patch: (...a: unknown[]) => mockPatch(...a),
  },
}));

import CoachPackageEditScreen from "../screens/coach/payments/CoachPackageEditScreen";
import type { CoachPackage } from "../api/packagesApi";
import { buildPackageShareUrl } from "../utils/packageShare";

const T = "2026-10-01T12:00:00Z";
const live: CoachPackage = {
  id: "pkg_s", coachUserId: "coach_s", title: "Coaching", description: "Weekly coaching",
  priceCents: 9900, currency: "usd", billingInterval: "monthly", intervalCount: 1, trialDays: null,
  features: [], status: "active", shareToken: null, subscriberCount: 0, monthlyRevenueCents: 0,
  createdAt: T, updatedAt: T, archivedAt: null, publishedAt: T,
};
const MINT = "/v1/coach/packages/pkg_s/share-link";
// The one line for every failure (O3-O6), shaped like archive's "Could not archive" Alert.
const FAILED = ["Could not share", "The share link could not be made. Tap Share link to try again."];
const ELSEWHERE = "https://elsewhere.example/p/from-the-reply";

let reply: unknown;
const share = () => Share.share as unknown as jest.Mock;
const alerts = () => (Alert.alert as unknown as jest.Mock).mock.calls;
const open = (pkg: CoachPackage) =>
  render(
    <CoachPackageEditScreen
      navigation={{ navigate: jest.fn(), goBack: jest.fn(), dispatch: jest.fn() } as never}
      route={{ key: "s", name: "CoachPackageEdit", params: { packageId: pkg.id, initialPackage: pkg } } as never}
    />,
  );

beforeEach(async () => {
  jest.clearAllMocks();
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
  jest.spyOn(Share, "share").mockResolvedValue({ action: Share.sharedAction } as never);
  await AsyncStorage.clear();
  reply = { share_token: "tok_A1-b2", share_url: ELSEWHERE };
  mockPost.mockImplementation(async (url: string, body: unknown) => {
    if (url !== MINT) throw new Error(`unexpected POST ${url}`);
    expect(body).toEqual({});
    if (reply instanceof Error) throw reply;
    return { data: reply };
  });
});

describe("SWITCH-ON-M (B): the package Share link", () => {
  it("S1 a live package priced in US dollars shows Share link", async () => {
    const s = await open(live);
    expect(s.getByLabelText("Share package link")).toBeTruthy();
    expect(s.getByText("Share link")).toBeTruthy();
  });

  it.each([
    ["a draft", { publishedAt: null }],
    ["an archived package", { status: "archived", archivedAt: T }],
    ["a package priced in pounds", { currency: "gbp" }],
  ] as const)("S2 %s shows no Share link, even with a token", async (_name, patch) => {
    const s = await open({ ...live, shareToken: "tok_old", ...(patch as Partial<CoachPackage>) });
    expect(s.queryByLabelText("Share package link")).toBeNull();
    expect(s.queryByText("Share link")).toBeNull();
  });

  it("S3 with no token the screen mints one and shares buildPackageShareUrl(token); a second tap reuses it", async () => {
    const s = await open(live);
    await fireEvent.press(s.getByLabelText("Share package link"));
    await waitFor(() => expect(share()).toHaveBeenCalledTimes(1));
    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(mockPost).toHaveBeenCalledWith(MINT, {});
    const url = buildPackageShareUrl("tok_A1-b2");
    expect(share().mock.calls[0][0]).toEqual({ message: `Join my coaching package: Coaching\n${url}`, url });
    expect(alerts()).toEqual([]);
    await fireEvent.press(s.getByLabelText("Share package link"));
    await waitFor(() => expect(share()).toHaveBeenCalledTimes(2));
    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(share().mock.calls[1][0].url).toBe(url);
  });

  it("S3 a package that already holds a token shares it with no mint", async () => {
    const s = await open({ ...live, shareToken: "tok_old" });
    await fireEvent.press(s.getByLabelText("Share package link"));
    await waitFor(() => expect(share()).toHaveBeenCalledTimes(1));
    expect(mockPost).not.toHaveBeenCalled();
    expect(share().mock.calls[0][0].url).toBe(buildPackageShareUrl("tok_old"));
  });

  it("S4 the reply's share_url is never used: the token alone builds the link", async () => {
    const s = await open(live);
    await fireEvent.press(s.getByLabelText("Share package link"));
    await waitFor(() => expect(share()).toHaveBeenCalledTimes(1));
    expect(JSON.stringify(share().mock.calls)).not.toContain("elsewhere.example");
    expect(share().mock.calls[0][0].url).toBe(buildPackageShareUrl("tok_A1-b2"));
  });

  it("S4 a reply with only share_url shows the one Alert and no share sheet", async () => {
    reply = { share_url: ELSEWHERE };
    const s = await open(live);
    await fireEvent.press(s.getByLabelText("Share package link"));
    await waitFor(() => expect(alerts()).toEqual([FAILED]));
    expect(share()).not.toHaveBeenCalled();
  });

  it.each([["an empty token", ""], ["a slash", "has/slash"], ["dot segments", "../up"], ["a long token", "x".repeat(129)], ["a number", 42], ["null", null]] as const)(
    "S5 a token with %s from the server shows the one Alert and no share sheet",
    async (_name, token) => {
      reply = { share_token: token, share_url: ELSEWHERE };
      const s = await open(live);
      await fireEvent.press(s.getByLabelText("Share package link"));
      await waitFor(() => expect(alerts()).toEqual([FAILED]));
      expect(share()).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["no connection", Object.assign(new Error("Network Error"), { code: "ERR_NETWORK" })],
    ["a 404", Object.assign(new Error("Not Found"), { response: { status: 404, data: { message: "Not Found" } } })],
    ["a 429", Object.assign(new Error("Too Many Requests"), { response: { status: 429, data: {} } })],
  ] as const)("S6 a failed mint (%s) shows the same one Alert line and no share sheet", async (_name, err) => {
    reply = err;
    const s = await open(live);
    await fireEvent.press(s.getByLabelText("Share package link"));
    await waitFor(() => expect(alerts()).toEqual([FAILED]));
    expect(share()).not.toHaveBeenCalled();
  });

  it("S6 unsaved edits do not block the link: it mints and shares the saved package", async () => {
    const s = await open(live);
    await fireEvent.changeText(s.getByPlaceholderText("e.g. 12-week transformation"), "Renamed");
    await fireEvent.changeText(s.getByPlaceholderText("199.00"), "199");
    await fireEvent.press(s.getByLabelText("Share package link"));
    await waitFor(() => expect(share()).toHaveBeenCalledTimes(1));
    expect(mockPost).toHaveBeenCalledWith(MINT, {});
    expect(mockPatch).not.toHaveBeenCalled();
    expect(alerts()).toEqual([]);
    // The message names the saved package, not the unsaved title.
    expect(share().mock.calls[0][0].message).toBe(`Join my coaching package: Coaching\n${buildPackageShareUrl("tok_A1-b2")}`);
  });
});
