/**
 * LO-1084-1 B1 (B-TEST, growth-project-mobile#1084 @ d56a1d8e): a coach made
 * from Login's new Google role step must first tick the coach's required box,
 * PERM-W4 (owner #184-E5 op 1; built by STORE-E4, m#913), as every coach
 * sign-up on Create account must (email, Apple and Google wait for it:
 * CreateAccountScreen.tsx coachTermsMissing, and handleGoogleSignup returns
 * while it is unticked). At d56a1d8e the Login role step shows no box, and
 * Continue after "I coach clients" makes the coach account at once.
 *
 * The box's words are the approved PERM-W4 text, as COACH_SIGNUP_AGREEMENT_LABEL
 * in CreateAccountScreen.tsx holds them (no new words).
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
const mockEmit = jest.fn();
jest.mock("../../../utils/authEvents", () => ({
  authEvents: { emit: () => mockEmit() },
}));

import { Alert } from "react-native";
import LoginScreen from "../LoginScreen";
import { __resetSignupPolicyCacheForTests } from "../../../lib/signupPolicy";
import { featureFlags } from "../../../config/featureFlags";
import { HapticService } from "../../../ui/haptics/haptics.service";

// PERM-W4, the coach's one required box (owner #184-E5 op 1), word for word.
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
const NEEDS_ROLE = { success: false, needs_role: true, provider_subject: "supa-1" };
const NEW_COACH = {
  success: true,
  is_new_user: true,
  server_confirmed: true,
  provider_subject: "supa-1",
  user: { id: "n1", role: "coach" },
};
const LAYOUTS = ["legacy", "Style B"] as const;
type Layout = (typeof LAYOUTS)[number];

async function reachRoleStep(layout: Layout) {
  jest.replaceProperty(featureFlags, "firstRunV2", layout === "Style B");
  mockGetSignupPolicy.mockResolvedValue({ data: CHECK });
  mockSignInWithGoogle.mockResolvedValueOnce(NEEDS_ROLE);
  const nav = {
    navigate: jest.fn(),
    replace: jest.fn(),
    goBack: jest.fn(),
    canGoBack: jest.fn(() => false),
  };
  const view = await render(
    <LoginScreen navigation={nav as never} route={{ key: "l", name: "Login" } as never} />,
  );
  await waitFor(() => expect(mockGetSignupPolicy).toHaveBeenCalled());
  await new Promise((r) => setTimeout(r, 10));
  await fireEvent.press(await view.findByLabelText("Continue with Google"));
  await waitFor(() => expect(mockSignInWithGoogle).toHaveBeenCalledTimes(1));
  expect(await view.findByTestId("role-choice")).toBeTruthy();
  return { nav, ...view };
}

beforeEach(async () => {
  jest.clearAllMocks();
  mockSignInWithGoogle.mockReset();
  mockCompleteGoogleSignup.mockReset().mockResolvedValue(NEW_COACH);
  mockCancelGoogleSignup.mockReset().mockResolvedValue(undefined);
  __resetSignupPolicyCacheForTests();
  await AsyncStorage.clear();
  jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  for (const k of ["selection", "softImpact", "mediumImpact", "success", "error"] as const) {
    jest.spyOn(HapticService, k).mockResolvedValue(undefined);
  }
});
afterEach(() => jest.restoreAllMocks());

describe.each(LAYOUTS)("LO-1084-1 B1: the coach's PERM-W4 box on Login's Google role step (%s)", (layout) => {
  it("B1 no coach account is made from the role step before the PERM-W4 box is ticked", async () => {
    const view = await reachRoleStep(layout);
    await fireEvent.press(view.getByTestId("role-choice-coach"));
    await fireEvent.press(view.getByTestId("role-choice-continue"));
    await new Promise((r) => setTimeout(r, 20));
    expect(mockCompleteGoogleSignup).not.toHaveBeenCalledWith("coach");
    expect(mockEmit).not.toHaveBeenCalled();
  });

  it("B1 the coach pick shows the PERM-W4 box, and once it is ticked Continue makes the coach", async () => {
    const view = await reachRoleStep(layout);
    await fireEvent.press(view.getByTestId("role-choice-coach"));
    const box = await view.findByLabelText(PERM_W4);
    await fireEvent.press(box);
    await fireEvent.press(view.getByTestId("role-choice-continue"));
    await waitFor(() => expect(mockCompleteGoogleSignup).toHaveBeenCalledWith("coach"));
    await waitFor(() => expect(mockEmit).toHaveBeenCalledTimes(1));
  });
});
