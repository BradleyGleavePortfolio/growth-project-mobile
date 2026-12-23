jest.mock('../screens/coach/payments/CoachPackageEditScreen', () => jest.requireActual('../screens/coach/payments/Mut5CoachPackageEditScreen'));
// SWITCH-ON-M (B): the package Share link (PACKAGE-SHARE-LINK-M scope under OR-DYN-8; OR-DYN-16 O1-O8).
// S1 a live package priced in US dollars shows Share link. S2 a draft, archived or non-USD package does not (the buyer
// routes answer 404 for those). S3 with no token the screen mints one (POST /v1/coach/packages/:id/share-link) and opens
// the share sheet with buildPackageShareUrl(token); a package that already holds a token shares it with no mint. S4 the
// reply's share_url is never used. S5 a token that fails isValidPackageShareToken shows the one Alert and no sheet.
// S6 a failed mint shows the same one Alert line, and unsaved edits do not block the link (it sells the saved terms).
// FIX-1085-2, owner decision ALM-D119 Option 1 (#ALM-E131): Share shows only once the coach can take payments
// (GET /coach/connect/status reads state "active", the Get paid tick on the Home checklist and Money). Until then the
// coach sees the approved line "Finish Get paid setup to share this package." and a tap opens Get paid (CoachSetup,
// section get_paid, as Money's Connect Stripe does). G1 to G6 below. FIX-1085-3 (LO round 3 B1): as in the picked
// Option 1 drawing, the line is a plain helper line and the tap is the "Get paid" button under it.
import AsyncStorage from "@react-native-async-storage/async-storage";
import React from "react";
import { Alert, Share } from "react-native";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";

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
// The green Masthead paints the status bar on focus; no navigator here (COACH-PACKAGES-C-M).
jest.mock("../components/StatusBarBand", () => ({ ForestStatusBar: () => null }));
jest.mock("../lib/analytics", () => ({ track: jest.fn() }));
jest.mock("../utils/haptics", () => ({
  mediumTap: jest.fn(),
  successTap: jest.fn(),
  warningTap: jest.fn(),
}));
jest.mock("../hooks/useCurrentUser", () => ({
  useCurrentUser: () => ({ id: "coach_s", name: "Coach Lee" }),
}));

const mockGet = jest.fn();
const mockPost = jest.fn();
const mockPatch = jest.fn();
jest.mock("../services/api", () => ({
  __esModule: true,
  default: {
    get: (...a: unknown[]) => mockGet(...a),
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

const STATUS = "/coach/connect/status";
// The owner-approved line (#ALM-E131), byte for byte.
const LINE = "Finish Get paid setup to share this package.";

let reply: unknown;
// What GET /coach/connect/status answers: a body, an Error to throw, or a promise to wait on.
let payments: unknown;
const share = () => Share.share as unknown as jest.Mock;
const alerts = () => (Alert.alert as unknown as jest.Mock).mock.calls;
const statusReads = () => mockGet.mock.calls.filter(([url]) => url === STATUS).length;
const makeNav = () => ({ navigate: jest.fn(), goBack: jest.fn(), dispatch: jest.fn() });
const open = (pkg: CoachPackage, navigation: object = makeNav()) =>
  render(
    <CoachPackageEditScreen
      navigation={navigation as never}
      route={{ key: "s", name: "CoachPackageEdit", params: { packageId: pkg.id, initialPackage: pkg } } as never}
    />,
  );

beforeEach(async () => {
  jest.clearAllMocks();
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
  jest.spyOn(Share, "share").mockResolvedValue({ action: Share.sharedAction } as never);
  await AsyncStorage.clear();
  reply = { share_token: "tok_A1-b2", share_url: ELSEWHERE };
  payments = { state: "active", charges_enabled: true, payouts_enabled: true };
  mockGet.mockImplementation(async (url: string) => {
    if (url !== STATUS) throw new Error(`unexpected GET ${url}`);
    const answer = await payments;
    if (answer instanceof Error) throw answer;
    return { data: answer };
  });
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
    expect(await s.findByLabelText("Share package link")).toBeTruthy();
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
    await fireEvent.press(await s.findByLabelText("Share package link"));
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
    await fireEvent.press(await s.findByLabelText("Share package link"));
    await waitFor(() => expect(share()).toHaveBeenCalledTimes(1));
    expect(mockPost).not.toHaveBeenCalled();
    expect(share().mock.calls[0][0].url).toBe(buildPackageShareUrl("tok_old"));
  });

  it("S4 the reply's share_url is never used: the token alone builds the link", async () => {
    const s = await open(live);
    await fireEvent.press(await s.findByLabelText("Share package link"));
    await waitFor(() => expect(share()).toHaveBeenCalledTimes(1));
    expect(JSON.stringify(share().mock.calls)).not.toContain("elsewhere.example");
    expect(share().mock.calls[0][0].url).toBe(buildPackageShareUrl("tok_A1-b2"));
  });

  it("S4 a reply with only share_url shows the one Alert and no share sheet", async () => {
    reply = { share_url: ELSEWHERE };
    const s = await open(live);
    await fireEvent.press(await s.findByLabelText("Share package link"));
    await waitFor(() => expect(alerts()).toEqual([FAILED]));
    expect(share()).not.toHaveBeenCalled();
  });

  it.each([["an empty token", ""], ["a slash", "has/slash"], ["dot segments", "../up"], ["a long token", "x".repeat(129)], ["a number", 42], ["null", null]] as const)(
    "S5 a token with %s from the server shows the one Alert and no share sheet",
    async (_name, token) => {
      reply = { share_token: token, share_url: ELSEWHERE };
      const s = await open(live);
      await fireEvent.press(await s.findByLabelText("Share package link"));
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
    await fireEvent.press(await s.findByLabelText("Share package link"));
    await waitFor(() => expect(alerts()).toEqual([FAILED]));
    expect(share()).not.toHaveBeenCalled();
  });

  it("S6 unsaved edits do not block the link: it mints and shares the saved package", async () => {
    const s = await open(live);
    await fireEvent.changeText(s.getByPlaceholderText("e.g. 12-week transformation"), "Renamed");
    await fireEvent.changeText(s.getByPlaceholderText("199.00"), "199");
    await fireEvent.press(await s.findByLabelText("Share package link"));
    await waitFor(() => expect(share()).toHaveBeenCalledTimes(1));
    expect(mockPost).toHaveBeenCalledWith(MINT, {});
    expect(mockPatch).not.toHaveBeenCalled();
    expect(alerts()).toEqual([]);
    // The message names the saved package, not the unsaved title.
    expect(share().mock.calls[0][0].message).toBe(`Join my coaching package: Coaching\n${buildPackageShareUrl("tok_A1-b2")}`);
  });
});

describe("FIX-1085-2, ALM-D119 Option 1 (#ALM-E131): Share waits until the coach can take payments", () => {
  const noShare = (s: Awaited<ReturnType<typeof open>>) => {
    expect(s.queryByLabelText("Share package link")).toBeNull();
    expect(s.queryByText("Share link")).toBeNull();
  };

  it.each([
    ["not started", { state: "not_started", charges_enabled: false, payouts_enabled: false }],
    ["details needed", { state: "details_needed", charges_enabled: false, payouts_enabled: false }],
    ["waiting on Stripe", { state: "pending_verification", charges_enabled: false, payouts_enabled: false }],
    ["restricted", { state: "restricted", charges_enabled: true, payouts_enabled: false }],
    ["disconnected", { state: "deauthorized", charges_enabled: false, payouts_enabled: false }],
  ] as const)(
    "G1 a coach whose Get paid is %s sees no Share, sees exactly the approved line, and a tap on Get paid opens Get paid",
    async (_name, body) => {
      payments = body;
      const nav = makeNav();
      const s = await open(live, nav);
      expect(await s.findByText(LINE)).toBeTruthy();
      noShare(s);
      // The drawing's two "Get paid" texts: the approved line, and the button under it. Nothing else.
      expect(s.queryAllByText(/Get paid/)).toHaveLength(2);
      expect(s.getAllByText("Get paid")).toHaveLength(1);
      expect(s.queryByRole("button", { name: LINE })).toBeNull();
      await fireEvent.press(s.getByRole("button", { name: "Get paid" }));
      expect(nav.navigate).toHaveBeenCalledTimes(1);
      expect(nav.navigate).toHaveBeenCalledWith("CoachSetup", { section: "get_paid" });
      expect(mockPost).not.toHaveBeenCalled();
      expect(share()).not.toHaveBeenCalled();
    },
  );

  it("G2 a coach who can take payments sees Share as today and not the line", async () => {
    const s = await open(live);
    await fireEvent.press(await s.findByLabelText("Share package link"));
    await waitFor(() => expect(share()).toHaveBeenCalledTimes(1));
    expect(share().mock.calls[0][0].url).toBe(buildPackageShareUrl("tok_A1-b2"));
    expect(s.queryByText(LINE)).toBeNull();
    expect(s.queryByText("Try again")).toBeNull();
    expect(statusReads()).toBe(1);
  });

  it("G3 while the payments read is loading, neither Share nor the line shows and the screen stays up", async () => {
    let answer: (body: unknown) => void = () => undefined;
    payments = new Promise((resolve) => {
      answer = resolve;
    });
    const s = await open(live);
    await waitFor(() => expect(statusReads()).toBe(1));
    expect(s.getByTestId("coach-package-edit")).toBeTruthy();
    expect(s.getByLabelText("Save changes")).toBeTruthy();
    noShare(s);
    expect(s.queryByText(LINE)).toBeNull();
    await act(async () => answer({ state: "active", charges_enabled: true, payouts_enabled: true }));
    expect(await s.findByLabelText("Share package link")).toBeTruthy();
  });

  it.each([
    ["no connection", Object.assign(new Error("Network Error"), { code: "ERR_NETWORK" })],
    ["a 500", Object.assign(new Error("Server Error"), { response: { status: 500, data: {} } })],
  ] as const)("G4 when the payments read fails (%s), Share stays hidden and Try again reads it again", async (_name, err) => {
    payments = err;
    const s = await open(live);
    expect(await s.findByText("This could not be checked just now.")).toBeTruthy();
    noShare(s);
    expect(s.queryByText(LINE)).toBeNull();
    payments = { state: "active", charges_enabled: true, payouts_enabled: true };
    await fireEvent.press(s.getByLabelText("Try again"));
    expect(await s.findByLabelText("Share package link")).toBeTruthy();
    expect(s.queryByText("This could not be checked just now.")).toBeNull();
    expect(statusReads()).toBe(2);
  });

  it("G5 a sub-coach (money is the head coach's) sees no Share, no line and no Try again", async () => {
    payments = Object.assign(new Error("Forbidden"), {
      response: { status: 403, data: { kind: "sub_coach_billing_blocked" } },
    });
    const s = await open(live);
    await waitFor(() => expect(statusReads()).toBe(1));
    await act(async () => undefined);
    noShare(s);
    expect(s.queryByText(LINE)).toBeNull();
    expect(s.queryByText("Try again")).toBeNull();
    expect(s.queryByText("This could not be checked just now.")).toBeNull();
  });

  it("G6 back from Get paid the screen reads again: Share shows once ready, and a failed re-read keeps it", async () => {
    let onFocus: () => void = () => undefined;
    const nav = {
      ...makeNav(),
      addListener: jest.fn((event: string, cb: () => void) => {
        if (event === "focus") onFocus = cb;
        return () => undefined;
      }),
    };
    payments = { state: "details_needed", charges_enabled: false, payouts_enabled: false };
    const s = await open(live, nav);
    expect(await s.findByText(LINE)).toBeTruthy();
    await fireEvent.press(s.getByRole("button", { name: "Get paid" }));
    payments = { state: "active", charges_enabled: true, payouts_enabled: true };
    await act(async () => onFocus());
    expect(await s.findByLabelText("Share package link")).toBeTruthy();
    expect(s.queryByText(LINE)).toBeNull();
    payments = Object.assign(new Error("Network Error"), { code: "ERR_NETWORK" });
    await act(async () => onFocus());
    await waitFor(() => expect(statusReads()).toBe(3));
    await act(async () => undefined);
    expect(s.getByLabelText("Share package link")).toBeTruthy();
    expect(s.queryByText("This could not be checked just now.")).toBeNull();
  });

  it.each([
    ["a draft", { publishedAt: null }],
    ["an archived package", { status: "archived", archivedAt: T }],
    ["a package priced in pounds", { currency: "gbp" }],
  ] as const)("G7 %s makes no payments read and shows neither Share nor the line", async (_name, patch) => {
    const s = await open({ ...live, ...(patch as Partial<CoachPackage>) });
    await act(async () => undefined);
    expect(statusReads()).toBe(0);
    noShare(s);
    expect(s.queryByText(LINE)).toBeNull();
  });
});
