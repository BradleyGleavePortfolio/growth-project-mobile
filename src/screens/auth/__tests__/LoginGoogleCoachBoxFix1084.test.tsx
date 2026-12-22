/**
 * FIX-1084-1 (growth-project-mobile#1084, LO and LS round 1 B1): the coach's
 * required PERM-W4 box on Login's Google role step behaves as on Create
 * account (CreateAccountScreen.tsx coachTermsMissing, showCoachTerms and
 * onDisabledPress, LO-E4 B2):
 * - a press on the waiting Continue brings the unticked box into view and
 *   moves screen-reader focus to it, and makes nothing;
 * - the tick is kept across picks and shown as kept (CreateAccount keeps it
 *   across its role changes); unticked again, a coach waits again;
 * - a role step opened again after Back starts unticked.
 * The B-TESTs (LoginGoogleCoachBoxLO1084, LS1084.loginCoachAgreement) hold
 * the box's words and the client control.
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
import { Spacing } from "../../../theme";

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

async function openRoleStep(view: Awaited<ReturnType<typeof render>>) {
  await fireEvent.press(await view.findByLabelText("Continue with Google"));
  expect(await view.findByTestId("role-choice")).toBeTruthy();
}

async function reachRoleStep(layout: Layout) {
  jest.replaceProperty(featureFlags, "firstRunV2", layout === "Style B");
  mockGetSignupPolicy.mockResolvedValue({ data: CHECK });
  mockSignInWithGoogle.mockResolvedValue(NEEDS_ROLE);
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
  await openRoleStep(view);
  return view;
}

const continueState = (view: Awaited<ReturnType<typeof reachRoleStep>>) =>
  view.getByTestId("role-choice-continue").props.accessibilityState;
const boxState = (view: Awaited<ReturnType<typeof reachRoleStep>>) =>
  view.getByTestId("login-google-coach-terms").props.accessibilityState;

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

describe.each(LAYOUTS)("FIX-1084-1: the PERM-W4 box on Login's Google role step (%s)", (layout) => {
  it("a press on the waiting Continue brings the unticked box into view and focuses it, and makes nothing", async () => {
    const { ScrollView: MockScrollView, AccessibilityInfo: MockA11y } =
      jest.requireActual<typeof import("react-native")>("react-native");
    const scrollTo = (MockScrollView.prototype as unknown as { scrollTo: jest.Mock }).scrollTo;
    const focus = jest.spyOn(MockA11y, "sendAccessibilityEvent");
    const view = await reachRoleStep(layout);
    await fireEvent.press(view.getByTestId("role-choice-coach"));
    await fireEvent(view.getByTestId("login-google-coach-terms-place"), "layout", {
      nativeEvent: { layout: { x: 0, y: 600, width: 360, height: 80 } },
    });
    expect(continueState(view)).toMatchObject({ disabled: true });
    scrollTo.mockClear();
    focus.mockClear();
    await fireEvent.press(view.getByTestId("role-choice-continue"));
    expect(scrollTo).toHaveBeenCalledWith({ y: 600 - Spacing.lg, animated: true });
    expect(focus).toHaveBeenCalledWith(expect.anything(), "focus");
    expect(mockCompleteGoogleSignup).not.toHaveBeenCalled();
    // Ticked: Continue no longer waits and makes the coach, once.
    await fireEvent.press(view.getByTestId("login-google-coach-terms"));
    expect(continueState(view)).toMatchObject({ disabled: false });
    scrollTo.mockClear();
    await fireEvent.press(view.getByTestId("role-choice-continue"));
    await waitFor(() => expect(mockCompleteGoogleSignup).toHaveBeenCalledTimes(1));
    expect(mockCompleteGoogleSignup).toHaveBeenCalledWith("coach");
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("the tick is kept across picks and shown as kept; unticked again, a coach waits again", async () => {
    const view = await reachRoleStep(layout);
    await fireEvent.press(view.getByTestId("role-choice-coach"));
    expect(boxState(view)).toMatchObject({ checked: false });
    await fireEvent.press(view.getByTestId("login-google-coach-terms"));
    // A client pick has no box, and Continue does not wait for it.
    await fireEvent.press(view.getByTestId("role-choice-client"));
    expect(view.queryByTestId("login-google-coach-terms")).toBeNull();
    expect(continueState(view)).toMatchObject({ disabled: false });
    // Back to coach: the box is on screen, ticked, as on Create account.
    await fireEvent.press(view.getByTestId("role-choice-coach"));
    expect(boxState(view)).toMatchObject({ checked: true });
    expect(continueState(view)).toMatchObject({ disabled: false });
    // Unticked by the person: no coach is made.
    await fireEvent.press(view.getByTestId("login-google-coach-terms"));
    expect(boxState(view)).toMatchObject({ checked: false });
    expect(continueState(view)).toMatchObject({ disabled: true });
    await fireEvent.press(view.getByTestId("role-choice-continue"));
    await new Promise((r) => setTimeout(r, 20));
    expect(mockCompleteGoogleSignup).not.toHaveBeenCalled();
    expect(mockEmit).not.toHaveBeenCalled();
  });

  it("a role step opened again after Back starts unticked", async () => {
    const view = await reachRoleStep(layout);
    await fireEvent.press(view.getByTestId("role-choice-coach"));
    await fireEvent.press(view.getByTestId("login-google-coach-terms"));
    await fireEvent.press(view.getByTestId("role-choice-back-back"));
    await waitFor(() => expect(mockCancelGoogleSignup).toHaveBeenCalledTimes(1));
    expect(view.queryByTestId("role-choice")).toBeNull();
    await openRoleStep(view);
    await fireEvent.press(view.getByTestId("role-choice-coach"));
    expect(boxState(view)).toMatchObject({ checked: false });
    expect(continueState(view)).toMatchObject({ disabled: true });
    await fireEvent.press(view.getByTestId("role-choice-continue"));
    await new Promise((r) => setTimeout(r, 20));
    expect(mockCompleteGoogleSignup).not.toHaveBeenCalled();
  });
});
