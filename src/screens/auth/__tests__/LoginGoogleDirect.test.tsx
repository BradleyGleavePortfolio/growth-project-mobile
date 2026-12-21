/**
 * GOOGLE-SIGNIN-DIRECT-M (#ALM-E109, #203-E164): when the signup policy
 * advertises provider_account_check (and role choice), the first tap on
 * Continue with Google goes straight to Google's account chooser, with no
 * "Already have an account?" card. A returning account signs straight in; a
 * Google account with no TGP account sees CreateAccount's role step here and
 * the account is made with the role picked. An old server, or a policy that
 * is still unknown, keeps today's card and today's no-argument call.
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
const mockSetUserCache = jest.fn((_u?: unknown) => Promise.resolve());
jest.mock("../../../lib/userCache", () => ({
  setUserCache: (u: unknown) => mockSetUserCache(u),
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
import {
  __resetSignupPolicyCacheForTests,
  loadSignupPolicy,
} from "../../../lib/signupPolicy";
import { SIGNUP_ROLE_NOTICE_KEY } from "../../../lib/signupRoleNotice";
import { featureFlags } from "../../../config/featureFlags";
import { HapticService } from "../../../ui/haptics/haptics.service";

const OLD_SERVER = {
  invite_code_required: false,
  providers: ["email", "google", "apple"],
  role_choice: true,
  role_choice_field: "intended_role",
  role_choice_values: ["client", "coach"],
};
const CHECK = { ...OLD_SERVER, provider_account_check: true };
const LAYOUTS = ["legacy", "Style B"] as const;
type Layout = (typeof LAYOUTS)[number];

const RETURNING = {
  success: true,
  is_new_user: false,
  server_confirmed: true,
  user: { id: "u1", role: "student", coach_id: "c9" },
};
const NEEDS_ROLE = {
  success: false,
  needs_role: true,
  provider_subject: "supa-1",
};
const CANCELLED = { success: false, error: "Sign-in was cancelled" };

async function renderLogin(layout: Layout, policy: object | null) {
  jest.replaceProperty(featureFlags, "firstRunV2", layout === "Style B");
  if (policy) mockGetSignupPolicy.mockResolvedValue({ data: policy });
  else mockGetSignupPolicy.mockReturnValue(new Promise(() => undefined));
  const nav = {
    navigate: jest.fn(),
    replace: jest.fn(),
    goBack: jest.fn(),
    canGoBack: jest.fn(() => false),
  };
  const utils = await render(
    <LoginScreen
      navigation={nav as never}
      route={{ key: "l", name: "Login" } as never}
    />,
  );
  await waitFor(() => expect(mockGetSignupPolicy).toHaveBeenCalled());
  await new Promise((r) => setTimeout(r, 10));
  return { nav, ...utils };
}

async function reachRoleStep(layout: Layout) {
  mockSignInWithGoogle.mockResolvedValueOnce(NEEDS_ROLE);
  const view = await renderLogin(layout, CHECK);
  await fireEvent.press(await view.findByLabelText("Continue with Google"));
  await waitFor(() => expect(mockSignInWithGoogle).toHaveBeenCalledTimes(1));
  return view;
}

beforeEach(async () => {
  jest.clearAllMocks();
  mockSignInWithGoogle.mockReset();
  mockCompleteGoogleSignup.mockReset();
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

describe.each(LAYOUTS)("GOOGLE-SIGNIN-DIRECT-M on Login (%s)", (layout) => {
  it("t1 the first tap calls Google at once with the account check, no card", async () => {
    mockSignInWithGoogle.mockResolvedValueOnce(RETURNING);
    const view = await renderLogin(layout, CHECK);
    await fireEvent.press(await view.findByLabelText("Continue with Google"));
    await waitFor(() => expect(mockSignInWithGoogle).toHaveBeenCalledTimes(1));
    expect(mockSignInWithGoogle).toHaveBeenCalledWith({ checkAccount: true });
    expect(view.queryByTestId("existing-account-confirm")).toBeNull();
  });

  it("t3 a returning account signs straight in (no role step, no RoleSelection)", async () => {
    mockSignInWithGoogle.mockResolvedValueOnce(RETURNING);
    const view = await renderLogin(layout, CHECK);
    await fireEvent.press(await view.findByLabelText("Continue with Google"));
    await waitFor(() => expect(mockEmit).toHaveBeenCalledTimes(1));
    expect(mockSignInWithGoogle).toHaveBeenCalledWith({ checkAccount: true });
    expect(mockSetUserCache).toHaveBeenCalledWith(RETURNING.user);
    expect(view.nav.replace).not.toHaveBeenCalled();
    expect(view.queryByTestId("role-choice")).toBeNull();
    expect(mockCompleteGoogleSignup).not.toHaveBeenCalled();
  });

  it("t4 no account: the role step, then the coach pick is made a coach and enters the app", async () => {
    const view = await reachRoleStep(layout);
    expect(await view.findByTestId("role-choice")).toBeTruthy();
    expect(view.getByText("How will you use TGP Fitness?")).toBeTruthy();
    expect(view.getByText("I'm here to train")).toBeTruthy();
    expect(view.getByText("I coach clients")).toBeTruthy();
    expect(view.queryByTestId("existing-account-confirm")).toBeNull();
    // Continue does nothing until a role is picked.
    await fireEvent.press(view.getByTestId("role-choice-continue"));
    expect(mockCompleteGoogleSignup).not.toHaveBeenCalled();
    mockCompleteGoogleSignup.mockResolvedValueOnce({
      success: true,
      is_new_user: true,
      server_confirmed: true,
      provider_subject: "supa-1",
      user: { id: "n1", role: "coach" },
    });
    await fireEvent.press(view.getByTestId("role-choice-coach"));
    // PERM-W4 (FIX-1084-1): a coach ticks the required box first, as on Create account.
    await fireEvent.press(view.getByTestId("login-google-coach-terms"));
    await fireEvent.press(view.getByTestId("role-choice-continue"));
    await waitFor(() =>
      expect(mockCompleteGoogleSignup).toHaveBeenCalledWith("coach"),
    );
    await waitFor(() => expect(mockEmit).toHaveBeenCalledTimes(1));
    expect(mockSetUserCache).toHaveBeenCalledWith({ id: "n1", role: "coach" });
    expect(view.nav.replace).not.toHaveBeenCalled();
    expect(await AsyncStorage.getItem(SIGNUP_ROLE_NOTICE_KEY)).toBeNull();
  });

  it("t4 no account: the client pick lands on RoleSelection as CreateAccount does, with no notice", async () => {
    const view = await reachRoleStep(layout);
    mockCompleteGoogleSignup.mockResolvedValueOnce({
      success: true,
      is_new_user: true,
      server_confirmed: true,
      provider_subject: "supa-1",
      user: { id: "n2", role: "student" },
    });
    await fireEvent.press(await view.findByTestId("role-choice-client"));
    expect(
      view.getByText("No coach code yet? You can add one after you sign up."),
    ).toBeTruthy();
    await fireEvent.press(view.getByTestId("role-choice-continue"));
    await waitFor(() =>
      expect(mockCompleteGoogleSignup).toHaveBeenCalledWith("client"),
    );
    await waitFor(() =>
      expect(view.nav.replace).toHaveBeenCalledWith("RoleSelection"),
    );
    expect(view.nav.replace).not.toHaveBeenCalledWith("RoleSelection", {
      signupNotice: "new_account_from_sign_in",
    });
    expect(await AsyncStorage.getItem(SIGNUP_ROLE_NOTICE_KEY)).toBeNull();
    expect(await AsyncStorage.getItem("needs_role_selection")).toBe("true");
    expect(mockEmit).not.toHaveBeenCalled();
  });

  it("t4 a refused coach pick says so on Login and leaves no account", async () => {
    const view = await reachRoleStep(layout);
    mockCompleteGoogleSignup.mockResolvedValueOnce({
      success: false,
      error: "Coach sign-up is not available right now",
      error_code: "coach_signup_unavailable",
    });
    await fireEvent.press(await view.findByTestId("role-choice-coach"));
    // PERM-W4 (FIX-1084-1): a coach ticks the required box first, as on Create account.
    await fireEvent.press(view.getByTestId("login-google-coach-terms"));
    await fireEvent.press(view.getByTestId("role-choice-continue"));
    await waitFor(() =>
      expect(mockCompleteGoogleSignup).toHaveBeenCalledWith("coach"),
    );
    expect(
      await view.findByText(
        /Coach sign-up is not available right now\. No account was created\./,
      ),
    ).toBeTruthy();
    expect(view.queryByTestId("role-choice")).toBeNull();
    expect(view.getByLabelText("Continue with Google")).toBeTruthy();
    expect(mockEmit).not.toHaveBeenCalled();
    expect(view.nav.replace).not.toHaveBeenCalled();
  });

  it("t5 an old server keeps the card, and its continue calls Google with no argument", async () => {
    mockSignInWithGoogle.mockResolvedValueOnce(RETURNING);
    const view = await renderLogin(layout, OLD_SERVER);
    await fireEvent.press(await view.findByLabelText("Continue with Google"));
    expect(await view.findByTestId("existing-account-confirm")).toBeTruthy();
    expect(mockSignInWithGoogle).not.toHaveBeenCalled();
    await fireEvent.press(view.getByTestId("existing-account-continue"));
    await waitFor(() => expect(mockSignInWithGoogle).toHaveBeenCalledTimes(1));
    expect(mockSignInWithGoogle).toHaveBeenCalledWith();
  });

  it("t5 a live policy still unknown (cached one without the check) keeps the card and the no-argument call", async () => {
    mockSignInWithGoogle.mockResolvedValueOnce(RETURNING);
    jest.replaceProperty(featureFlags, "firstRunV2", layout === "Style B");
    mockGetSignupPolicy.mockReturnValue(new Promise(() => undefined));
    // Google is shown from a cached policy that predates the check.
    await loadSignupPolicy(async () => ({ data: OLD_SERVER }));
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
    await fireEvent.press(await view.findByLabelText("Continue with Google"));
    expect(await view.findByTestId("existing-account-confirm")).toBeTruthy();
    await fireEvent.press(view.getByTestId("existing-account-continue"));
    await waitFor(() => expect(mockSignInWithGoogle).toHaveBeenCalledWith());
  });

  it("t5 the check without role choice changes nothing: no card, no argument", async () => {
    mockSignInWithGoogle.mockResolvedValueOnce(RETURNING);
    const view = await renderLogin(layout, { ...CHECK, role_choice: false });
    await fireEvent.press(await view.findByLabelText("Continue with Google"));
    await waitFor(() => expect(mockSignInWithGoogle).toHaveBeenCalledTimes(1));
    expect(mockSignInWithGoogle).toHaveBeenCalledWith();
    expect(view.queryByTestId("existing-account-confirm")).toBeNull();
  });

  it("t6 a cancel at Google leaves the person on Login: no card, no account, no message", async () => {
    mockSignInWithGoogle.mockResolvedValueOnce(CANCELLED);
    const view = await renderLogin(layout, CHECK);
    await fireEvent.press(await view.findByLabelText("Continue with Google"));
    await waitFor(() =>
      expect(mockSignInWithGoogle).toHaveBeenCalledWith({ checkAccount: true }),
    );
    expect(view.getByLabelText("Continue with Google")).toBeTruthy();
    expect(view.queryByTestId("existing-account-confirm")).toBeNull();
    expect(view.queryByTestId("role-choice")).toBeNull();
    expect(Alert.alert).not.toHaveBeenCalled();
    expect(mockEmit).not.toHaveBeenCalled();
    expect(view.nav.replace).not.toHaveBeenCalled();
  });

  it("t6 Back on the role step drops the kept session and returns to Login, no account", async () => {
    const view = await reachRoleStep(layout);
    await fireEvent.press(await view.findByTestId("role-choice-coach"));
    await fireEvent.press(view.getByTestId("role-choice-back-back"));
    await waitFor(() =>
      expect(mockCancelGoogleSignup).toHaveBeenCalledTimes(1),
    );
    expect(view.queryByTestId("role-choice")).toBeNull();
    expect(view.getByLabelText("Continue with Google")).toBeTruthy();
    expect(mockCompleteGoogleSignup).not.toHaveBeenCalled();
    expect(mockEmit).not.toHaveBeenCalled();
    expect(view.nav.replace).not.toHaveBeenCalled();
  });

  it("t7 a waiting invite code stays waiting: never sent, never cleared", async () => {
    await AsyncStorage.setItem("pending_invite_code", "SMOKE01");
    const view = await reachRoleStep(layout);
    expect(mockSignInWithGoogle).toHaveBeenCalledWith({ checkAccount: true });
    mockCompleteGoogleSignup.mockResolvedValueOnce({
      success: true,
      is_new_user: true,
      server_confirmed: true,
      user: { id: "n2", role: "student" },
    });
    await fireEvent.press(await view.findByTestId("role-choice-client"));
    await fireEvent.press(view.getByTestId("role-choice-continue"));
    await waitFor(() =>
      expect(view.nav.replace).toHaveBeenCalledWith("RoleSelection"),
    );
    expect(mockCompleteGoogleSignup).toHaveBeenCalledWith("client");
    expect(mockCompleteGoogleSignup.mock.calls[0]).toHaveLength(1);
    expect(await AsyncStorage.getItem("pending_invite_code")).toBe("SMOKE01");
  });
});

// Class-first: every Login tap that can make a Google account. After this job
// only the role-step completion may create one, and only with the role picked.
describe("class: every Login tap that can make a Google account", () => {
  it.each([
    [
      "first tap, check advertised (t1)",
      CHECK,
      "first",
      [{ checkAccount: true }],
    ],
    ["card continue, old server (t5)", OLD_SERVER, "card", []],
    ["role-step completion (t4)", CHECK, "complete", ["coach"]],
  ] as const)("%s", async (_label, policy, tap, args) => {
    mockSignInWithGoogle.mockResolvedValue(
      tap === "complete" ? NEEDS_ROLE : RETURNING,
    );
    mockCompleteGoogleSignup.mockResolvedValue({
      success: true,
      is_new_user: true,
      server_confirmed: true,
      user: { id: "n1", role: "coach" },
    });
    const view = await renderLogin("legacy", policy);
    await fireEvent.press(await view.findByLabelText("Continue with Google"));
    if (tap === "card")
      await fireEvent.press(
        await view.findByTestId("existing-account-continue"),
      );
    if (tap === "complete") {
      await fireEvent.press(await view.findByTestId("role-choice-coach"));
      await fireEvent.press(view.getByTestId("login-google-coach-terms"));
      await fireEvent.press(view.getByTestId("role-choice-continue"));
      await waitFor(() =>
        expect(mockCompleteGoogleSignup).toHaveBeenCalledTimes(1),
      );
      expect(mockCompleteGoogleSignup.mock.calls[0]).toEqual(args);
      expect(mockSignInWithGoogle.mock.calls).toEqual([
        [{ checkAccount: true }],
      ]);
      return;
    }
    await waitFor(() => expect(mockSignInWithGoogle).toHaveBeenCalledTimes(1));
    expect(mockSignInWithGoogle.mock.calls[0]).toEqual(args);
    expect(mockCompleteGoogleSignup).not.toHaveBeenCalled();
  });
});
