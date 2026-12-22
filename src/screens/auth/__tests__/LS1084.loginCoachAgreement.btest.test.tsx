/**
 * LS-1084-1 B1 (growth-project-mobile#1084 @ d56a1d8e): the Login role step
 * makes a coach account with no coach agreement box.
 *
 * On Create account a coach signs up (email, Apple or Google) only once the
 * required PERM-W4 box is ticked (STORE-E4, owner #184-E5 op 1, #186-P3 op 1;
 * CreateAccountScreen.tsx coachTermsMissing). The new Login role step reuses
 * CreateAccount's role step but not that box: picking "I coach clients" and
 * tapping Continue posts create_account:true at once, so a new coach gets an
 * account without ever agreeing to the Terms and the service and plan notices.
 *
 * The client pick is the control: clients have no box at sign-up (their
 * PERM-W1 box is "Before we start"), so it must still go through at once.
 */
import React from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { fireEvent, render, waitFor } from "@testing-library/react-native";

const mockGetSignupPolicy = jest.fn();
jest.mock("../../../services/api", () => ({
  authApi: {
    getSignupPolicy: (...a: unknown[]) => mockGetSignupPolicy(...a),
    login: jest.fn(),
  },
}));
jest.mock("../../../utils/appleAuth", () => ({ signInWithApple: jest.fn() }));
const mockSignInWithGoogle = jest.fn();
const mockCompleteGoogleSignup = jest.fn();
const mockCancelGoogleSignup = jest.fn();
jest.mock("../../../utils/googleAuth", () => ({
  signInWithGoogle: (...a: unknown[]) => mockSignInWithGoogle(...a),
  completeGoogleSignup: (...a: unknown[]) => mockCompleteGoogleSignup(...a),
  cancelGoogleSignup: (...a: unknown[]) => mockCancelGoogleSignup(...a),
}));
jest.mock("../../../components/AppleSignInButton", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("../../../services/secureStorage", () => ({
  secureStorage: {
    setItem: jest.fn(() => Promise.resolve()),
    getItem: jest.fn(() => Promise.resolve(null)),
    removeItem: jest.fn(() => Promise.resolve()),
  },
}));
jest.mock("../../../lib/userCache", () => ({
  setUserCache: jest.fn(() => Promise.resolve()),
}));
jest.mock("../../../services/queryClient", () => ({
  purgePersistedQueryCacheForAllUsers: jest.fn(() => Promise.resolve()),
}));
jest.mock("../../../lib/analytics", () => ({
  track: jest.fn(),
  identify: jest.fn(),
}));
jest.mock("../../../theme/ThemeProvider", () => ({
  useTheme: () => ({
    semanticColors: jest.requireActual("../../../theme/tokens").lightTokens,
    colors: new Proxy({}, { get: () => "#000000" }),
  }),
}));
jest.mock("../../../utils/authEvents", () => ({
  authEvents: { emit: jest.fn() },
}));

import { Alert } from "react-native";
import LoginScreen from "../LoginScreen";
import { __resetSignupPolicyCacheForTests } from "../../../lib/signupPolicy";
import { featureFlags } from "../../../config/featureFlags";
import { HapticService } from "../../../ui/haptics/haptics.service";

// PERM-W4, the coach's one required box, exactly as approved and as
// CreateAccountScreen.tsx COACH_SIGNUP_AGREEMENT_LABEL shows it.
const PERM_W4 =
  "I agree to the Terms of Service and Privacy Policy, and TGP Fitness may send me service and plan notices. Photos I post in Community are checked for safety by OpenAI.";

const CHECK = {
  invite_code_required: false,
  providers: ["email", "google", "apple"],
  role_choice: true,
  role_choice_field: "intended_role",
  role_choice_values: ["client", "coach"],
  provider_account_check: true,
};
const LAYOUTS = ["legacy", "Style B"] as const;
type Layout = (typeof LAYOUTS)[number];

async function reachRoleStep(layout: Layout) {
  jest.replaceProperty(featureFlags, "firstRunV2", layout === "Style B");
  mockGetSignupPolicy.mockResolvedValue({ data: CHECK });
  mockSignInWithGoogle.mockResolvedValueOnce({
    success: false,
    needs_role: true,
    provider_subject: "supa-1",
  });
  const nav = {
    navigate: jest.fn(),
    replace: jest.fn(),
    goBack: jest.fn(),
    canGoBack: jest.fn(() => false),
  };
  const view = await render(
    <LoginScreen
      navigation={nav as never}
      route={{ key: "l", name: "Login" } as never}
    />,
  );
  await waitFor(() => expect(mockGetSignupPolicy).toHaveBeenCalled());
  await new Promise((r) => setTimeout(r, 10));
  await fireEvent.press(await view.findByLabelText("Continue with Google"));
  await waitFor(() => expect(mockSignInWithGoogle).toHaveBeenCalledTimes(1));
  expect(await view.findByTestId("role-choice")).toBeTruthy();
  return view;
}

beforeEach(async () => {
  jest.clearAllMocks();
  mockSignInWithGoogle.mockReset();
  mockCompleteGoogleSignup.mockReset().mockResolvedValue({
    success: true,
    is_new_user: true,
    server_confirmed: true,
    provider_subject: "supa-1",
    user: { id: "n1", role: "coach" },
  });
  mockCancelGoogleSignup.mockReset().mockResolvedValue(undefined);
  __resetSignupPolicyCacheForTests();
  await AsyncStorage.clear();
  jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  for (const k of [
    "selection",
    "softImpact",
    "mediumImpact",
    "success",
    "error",
  ] as const) {
    jest.spyOn(HapticService, k).mockResolvedValue(undefined);
  }
});
afterEach(() => jest.restoreAllMocks());

describe.each(LAYOUTS)("LS-1084-1 B1 Login role step, coach agreement (%s)", (layout) => {
  it("B1 a coach pick shows the required PERM-W4 box and makes no account until it is ticked", async () => {
    const view = await reachRoleStep(layout);
    await fireEvent.press(view.getByTestId("role-choice-coach"));
    // As on Create account: the coach's required box is on screen ...
    expect(view.queryByText(PERM_W4)).not.toBeNull();
    // ... and Continue makes nothing while it is unticked.
    await fireEvent.press(view.getByTestId("role-choice-continue"));
    await new Promise((r) => setTimeout(r, 20));
    expect(mockCompleteGoogleSignup).not.toHaveBeenCalled();
  });

  it("control: a client pick needs no box and is made at once", async () => {
    const view = await reachRoleStep(layout);
    await fireEvent.press(view.getByTestId("role-choice-client"));
    expect(view.queryByText(PERM_W4)).toBeNull();
    await fireEvent.press(view.getByTestId("role-choice-continue"));
    await waitFor(() =>
      expect(mockCompleteGoogleSignup).toHaveBeenCalledWith("client"),
    );
  });
});
