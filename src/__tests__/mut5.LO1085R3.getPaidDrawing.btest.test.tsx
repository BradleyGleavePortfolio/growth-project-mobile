jest.mock('../screens/coach/payments/CoachPackageEditScreen', () => jest.requireActual('../screens/coach/payments/Mut5CoachPackageEditScreen'));
// B-TEST LO-1085-3 B1 (AUDIT LO round 3, m#1085). Owner decision ALM-D119 Option 1 (#ALM-E131: "share before get
// paid is finished - stops you from sharing is correct") was picked from Picture 2 of the decision pack. Its Option 1
// drawing ("Coach screen: Share waits until Get paid is finished") shows, in the place of Share link:
//   - the approved line "Finish Get paid setup to share this package." as a plain helper line, and under it
//   - an outlined button "Get paid" (card icon) that opens Get paid.
// #ALM-E116 waives before and after pictures only "if the built screens are exactly that". At c8f70a01 the line
// itself is the tap target (an accent link row with a chevron) and there is no "Get paid" button, so the built
// screen is not the picked drawing. Red at c8f70a01; green once the screen matches the drawing.
import AsyncStorage from "@react-native-async-storage/async-storage";
import React from "react";
import { Alert, Share } from "react-native";
import { fireEvent, render } from "@testing-library/react-native";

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
jest.mock("../services/api", () => ({
  __esModule: true,
  default: {
    get: (...a: unknown[]) => mockGet(...a),
    post: (...a: unknown[]) => mockPost(...a),
    patch: jest.fn(),
  },
}));

import CoachPackageEditScreen from "../screens/coach/payments/CoachPackageEditScreen";
import type { CoachPackage } from "../api/packagesApi";

const T = "2026-10-01T12:00:00Z";
const live: CoachPackage = {
  id: "pkg_s", coachUserId: "coach_s", title: "Coaching", description: "Weekly coaching",
  priceCents: 9900, currency: "usd", billingInterval: "monthly", intervalCount: 1, trialDays: null,
  features: [], status: "active", shareToken: null, subscriberCount: 0, monthlyRevenueCents: 0,
  createdAt: T, updatedAt: T, archivedAt: null, publishedAt: T,
};
const STATUS = "/coach/connect/status";
// The owner-approved line (#ALM-E131), byte for byte.
const LINE = "Finish Get paid setup to share this package.";

let payments: unknown;
beforeEach(async () => {
  jest.clearAllMocks();
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
  jest.spyOn(Share, "share").mockResolvedValue({ action: Share.sharedAction } as never);
  await AsyncStorage.clear();
  mockGet.mockImplementation(async (url: string) => {
    if (url !== STATUS) throw new Error(`unexpected GET ${url}`);
    return { data: payments };
  });
  mockPost.mockImplementation(async (url: string) => {
    throw new Error(`unexpected POST ${url}`);
  });
});

describe("LO-1085-3 B1: a coach who cannot take payments yet sees the picked Option 1 drawing", () => {
  it.each([
    ["not started", { state: "not_started", charges_enabled: false, payouts_enabled: false }],
    ["details needed", { state: "details_needed", charges_enabled: false, payouts_enabled: false }],
    ["waiting on Stripe", { state: "pending_verification", charges_enabled: false, payouts_enabled: false }],
    ["restricted", { state: "restricted", charges_enabled: true, payouts_enabled: false }],
    ["disconnected", { state: "deauthorized", charges_enabled: false, payouts_enabled: false }],
  ] as const)(
    "Get paid %s: the approved line as a helper line, and a Get paid button under it that opens Get paid",
    async (_name, body) => {
      payments = body;
      const navigation = { navigate: jest.fn(), goBack: jest.fn(), dispatch: jest.fn() };
      const s = await render(
        <CoachPackageEditScreen
          navigation={navigation as never}
          route={{ key: "b1", name: "CoachPackageEdit", params: { packageId: live.id, initialPackage: live } } as never}
        />,
      );
      // The approved line is on screen, byte for byte, as the drawing's helper line (not itself the button).
      expect(await s.findByText(LINE)).toBeTruthy();
      expect(s.queryByRole("button", { name: LINE })).toBeNull();
      // The drawing's outlined "Get paid" button opens Get paid, the target Money's Connect Stripe uses.
      const getPaid = s.getByRole("button", { name: "Get paid" });
      await fireEvent.press(getPaid);
      expect(navigation.navigate).toHaveBeenCalledTimes(1);
      expect(navigation.navigate).toHaveBeenCalledWith("CoachSetup", { section: "get_paid" });
      // Still no way to share.
      expect(s.queryByLabelText("Share package link")).toBeNull();
      expect(s.queryByText("Share link")).toBeNull();
      expect(mockPost).not.toHaveBeenCalled();
      expect(Share.share).not.toHaveBeenCalled();
    },
  );
});
