/**
 * GOOGLE-FOLLOWUP-M part 2 (m#1084 round 2 follow-ups), Login's Google role step:
 *
 * (a) LS-1084-2 C1: the handler's own lock for an unticked coach
 *     (handleGoogleLogin returns while the PERM-W4 box is unticked). Continue's
 *     gate stops every real press first, so this file swaps the UI kit's
 *     PrimaryButton for one that always calls onPress: only the lock then stands
 *     between an unticked coach and an account.
 * (b) LS-1084-2 C2 = LO-1084-2 C1: the box names the Terms of Service and the
 *     Privacy Policy, so the role step shows Login's own legal line, with both
 *     links, under Continue (as Create account's footer does). No new words.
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
jest.mock("../../../utils/googleAuth", () => ({
  signInWithGoogle: (...a: unknown[]) => mockSignInWithGoogle(...a),
  completeGoogleSignup: (...a: unknown[]) => mockCompleteGoogleSignup(...a),
  cancelGoogleSignup: jest.fn(async () => undefined),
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
const mockOpenTerms = jest.fn();
const mockOpenPrivacy = jest.fn();
jest.mock("../../../lib/legalLinks", () => ({
  openTermsOfService: () => mockOpenTerms(),
  openPrivacyPolicyPage: () => mockOpenPrivacy(),
}));
// (a): a Continue that ignores its own gate (disabled, onDisabledPress, loading).
jest.mock("../../../ui", () => {
  const actual = jest.requireActual("../../../ui");
  const ReactLocal = jest.requireActual("react");
  const RN = jest.requireActual("react-native");
  return {
    ...actual,
    PrimaryButton: ({ label, onPress, testID }: { label: string; onPress: () => void; testID?: string }) =>
      ReactLocal.createElement(
        RN.Pressable,
        { onPress, testID, accessibilityRole: "button", accessibilityLabel: label },
        ReactLocal.createElement(RN.Text, null, label),
      ),
  };
});

import { Alert } from "react-native";
import LoginScreen from "../LoginScreen";
import { __resetSignupPolicyCacheForTests } from "../../../lib/signupPolicy";
import { featureFlags } from "../../../config/featureFlags";
import { HapticService } from "../../../ui/haptics/haptics.service";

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
const LEGAL = "By continuing, you agree to the Terms of Service and the Privacy Policy.";
const LAYOUTS = ["legacy", "Style B"] as const;
type Layout = (typeof LAYOUTS)[number];

async function reachRoleStep(layout: Layout) {
  jest.replaceProperty(featureFlags, "firstRunV2", layout === "Style B");
  mockGetSignupPolicy.mockResolvedValue({ data: CHECK });
  mockSignInWithGoogle.mockResolvedValue(NEEDS_ROLE);
  const nav = { navigate: jest.fn(), replace: jest.fn(), goBack: jest.fn(), canGoBack: jest.fn(() => false) };
  const view = await render(
    <LoginScreen navigation={nav as never} route={{ key: "l", name: "Login" } as never} />,
  );
  await waitFor(() => expect(mockGetSignupPolicy).toHaveBeenCalled());
  await new Promise((r) => setTimeout(r, 10));
  await fireEvent.press(await view.findByLabelText("Continue with Google"));
  expect(await view.findByTestId("role-choice")).toBeTruthy();
  return view;
}

beforeEach(async () => {
  jest.clearAllMocks();
  mockSignInWithGoogle.mockReset();
  mockCompleteGoogleSignup.mockReset().mockResolvedValue(NEW_COACH);
  __resetSignupPolicyCacheForTests();
  await AsyncStorage.clear();
  jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  for (const k of ["selection", "softImpact", "mediumImpact", "success", "error"] as const) {
    jest.spyOn(HapticService, k).mockResolvedValue(undefined);
  }
});
afterEach(() => jest.restoreAllMocks());

describe.each(LAYOUTS)("GOOGLE-FOLLOWUP-M: Login's Google role step (%s)", (layout) => {
  it("(a) the handler's own lock: an unticked coach makes no account even when Continue's gate is bypassed", async () => {
    const view = await reachRoleStep(layout);
    await fireEvent.press(view.getByTestId("role-choice-coach"));
    await fireEvent.press(view.getByTestId("role-choice-continue"));
    await new Promise((r) => setTimeout(r, 20));
    expect(mockCompleteGoogleSignup).not.toHaveBeenCalled();
    // The step stays open; once the box is ticked the same press makes the coach.
    expect(view.getByTestId("role-choice")).toBeTruthy();
    await fireEvent.press(view.getByTestId("login-google-coach-terms"));
    await fireEvent.press(view.getByTestId("role-choice-continue"));
    await waitFor(() => expect(mockCompleteGoogleSignup).toHaveBeenCalledTimes(1));
    expect(mockCompleteGoogleSignup).toHaveBeenCalledWith("coach");
  });

  it("(b) the role step shows Login's legal line with the Terms and Privacy links, for every pick", async () => {
    const view = await reachRoleStep(layout);
    for (const pick of [null, "role-choice-client", "role-choice-coach"]) {
      if (pick) await fireEvent.press(view.getByTestId(pick));
      const line = view.getByTestId("login-legal");
      expect(line).toHaveTextContent(LEGAL);
    }
    await fireEvent.press(view.getByTestId("login-terms-link"));
    expect(mockOpenTerms).toHaveBeenCalledTimes(1);
    await fireEvent.press(view.getByTestId("login-privacy-link"));
    expect(mockOpenPrivacy).toHaveBeenCalledTimes(1);
    expect(view.getByTestId("login-terms-link").props.accessibilityRole).toBe("link");
    expect(view.getByTestId("login-privacy-link").props.accessibilityRole).toBe("link");
    // Nothing is made by reading them.
    expect(mockCompleteGoogleSignup).not.toHaveBeenCalled();
  });
});
