/**
 * GOOGLE-SIGNIN-DIRECT-M (#ALM-E109): Continue with Google goes straight to
 * Google's account chooser, and a Google account with no TGP account is never
 * made before its owner picks coach or client.
 *
 *  - The authorize URL always asks Google for the chooser (prompt=select_account).
 *  - `checkAccount` (only when the policy advertises provider_account_check)
 *    posts create_account:false. account_exists:false comes back as
 *    { success:false, needs_role:true }: the Google session is kept for the
 *    completion only, and no user is cached.
 *  - completeGoogleSignup(role) posts {token, intended_role, create_account:true},
 *    refreshing a token that expires within 60 s (else asking Google again).
 *  - cancelGoogleSignup() drops the kept session.
 */
const mockStore = new Map<string, string>();
const mockGoogleAuth = jest.fn();
const mockOpenAuth = jest.fn();
const mockRefresh = jest.fn();
let mockExpiresAt = 0;

jest.mock("expo-auth-session", () => ({
  makeRedirectUri: () => "tgp://auth/callback",
}));
jest.mock("expo-web-browser", () => ({
  maybeCompleteAuthSession: jest.fn(),
  openAuthSessionAsync: (...a: unknown[]) => mockOpenAuth(...a),
}));
jest.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: {
      setSession: async ({
        access_token,
        refresh_token,
      }: {
        access_token: string;
        refresh_token: string;
      }) => ({
        data: {
          user: {
            id: "supa-1",
            email: "pat@example.com",
            user_metadata: { full_name: "Pat" },
          },
          session: { access_token, refresh_token, expires_at: mockExpiresAt },
        },
        error: null,
      }),
      refreshSession: (...a: unknown[]) => mockRefresh(...a),
    },
  }),
}));
jest.mock("../../services/secureStorage", () => ({
  secureStorage: {
    setItem: jest.fn(async (k: string, v: string) => void mockStore.set(k, v)),
    getItem: jest.fn(async (k: string) => mockStore.get(k) ?? null),
    removeItem: jest.fn(async (k: string) => void mockStore.delete(k)),
  },
}));
jest.mock("../../config/env", () => ({
  env: { SUPABASE_URL: "https://example.invalid", SUPABASE_ANON_KEY: "anon" },
}));
jest.mock("../../services/api", () => ({
  authApi: {
    googleAuth: (...a: unknown[]) => mockGoogleAuth(...a),
    attachInviteCode: jest.fn(),
  },
}));

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as googleAuthModule from "../googleAuth";
import { CoachSignupUnavailableError } from "../../lib/intendedRole";

// Read through a loose shape so this file compiles before the new exports exist.
type Result = Record<string, unknown>;
const mod = googleAuthModule as unknown as {
  signInWithGoogle: (options?: Record<string, unknown>) => Promise<Result>;
  completeGoogleSignup?: (role: "client" | "coach") => Promise<Result>;
  cancelGoogleSignup?: () => Promise<void>;
};
const complete = (role: "client" | "coach") => {
  expect(typeof mod.completeGoogleSignup).toBe("function");
  return mod.completeGoogleSignup!(role);
};
const cancel = () => {
  expect(typeof mod.cancelGoogleSignup).toBe("function");
  return mod.cancelGoogleSignup!();
};

const nowS = () => Math.floor(Date.now() / 1000);
const googleAnswers = (token: string, refresh: string) =>
  mockOpenAuth.mockResolvedValueOnce({
    type: "success",
    url: `tgp://auth/callback#access_token=${token}&refresh_token=${refresh}&expires_at=${mockExpiresAt}`,
  });
const NO_ACCOUNT = {
  data: {
    access_token: "server-tok",
    is_new_user: false,
    account_exists: false,
  },
};
const RETURNING = {
  data: {
    user: {
      id: "u1",
      email: "pat@example.com",
      name: "Pat",
      role: "student",
      coach_id: "c9",
    },
    is_new_user: false,
    account_exists: true,
  },
};
const NEW_COACH = {
  data: {
    user: { id: "n1", email: "pat@example.com", name: "Pat", role: "coach" },
    is_new_user: true,
  },
};
const http500 = Object.assign(
  new Error("Request failed with status code 500"),
  {
    response: { status: 500, data: { message: "Internal server error" } },
  },
);

beforeEach(async () => {
  jest.clearAllMocks();
  mockOpenAuth.mockReset();
  mockGoogleAuth.mockReset();
  mockRefresh.mockReset();
  mockStore.clear();
  await AsyncStorage.clear();
  mockExpiresAt = nowS() + 3600;
  // Drop any session a previous case kept.
  await mod.cancelGoogleSignup?.();
  mockStore.clear();
});

describe("t2 the authorize URL asks Google for the account chooser", () => {
  it.each([
    ["the first tap with the check", { checkAccount: true }],
    ["an old server (no argument)", undefined],
    ["CreateAccount with a role", { intendedRole: "client" }],
  ])("t2 %s: the URL ends &prompt=select_account", async (_label, options) => {
    googleAnswers("tok-1", "ref-1");
    mockGoogleAuth.mockResolvedValueOnce(RETURNING);
    await mod.signInWithGoogle(options as Record<string, unknown> | undefined);
    const url = String(mockOpenAuth.mock.calls[0][0]);
    expect(
      url.startsWith(
        "https://example.invalid/auth/v1/authorize?provider=google&redirect_to=",
      ),
    ).toBe(true);
    expect(url.endsWith("&prompt=select_account")).toBe(true);
  });
});

describe("t3 a returning account signs straight in", () => {
  it("t3 the check posts create_account:false and the existing account comes back signed in", async () => {
    googleAnswers("tok-1", "ref-1");
    mockGoogleAuth.mockResolvedValueOnce(RETURNING);
    const result = await mod.signInWithGoogle({ checkAccount: true });
    expect(mockGoogleAuth).toHaveBeenCalledTimes(1);
    expect(mockGoogleAuth).toHaveBeenCalledWith(
      "tok-1",
      undefined,
      undefined,
      undefined,
      false,
    );
    expect(result).toMatchObject({
      success: true,
      is_new_user: false,
      server_confirmed: true,
      provider_subject: "supa-1",
    });
    expect(result.needs_role).toBeUndefined();
    expect(
      JSON.parse((await AsyncStorage.getItem("user_data")) ?? "null"),
    ).toMatchObject({ id: "u1", role: "student" });
    expect(mockStore.get("supabase_token")).toBe("tok-1");
  });
});

describe("t4 no account: the role step comes first, then the account is made with the pick", () => {
  it("t4 account_exists:false returns needs_role, keeps the session, caches no user", async () => {
    googleAnswers("tok-1", "ref-1");
    mockGoogleAuth.mockResolvedValueOnce(NO_ACCOUNT);
    const result = await mod.signInWithGoogle({ checkAccount: true });
    expect(result).toMatchObject({ success: false, needs_role: true });
    expect(result.user).toBeUndefined();
    expect(result.access_token).toBeUndefined();
    expect(await AsyncStorage.getItem("user_data")).toBeNull();
    expect(mockStore.get("supabase_token")).toBe("tok-1");
    expect(mockStore.get("supabase_refresh_token")).toBe("ref-1");
  });

  it.each(["client", "coach"] as const)(
    "t4 the %s pick posts intended_role with create_account:true on the kept token, no second chooser",
    async (role) => {
      googleAnswers("tok-1", "ref-1");
      mockGoogleAuth.mockResolvedValueOnce(NO_ACCOUNT);
      await mod.signInWithGoogle({ checkAccount: true });
      mockGoogleAuth.mockResolvedValueOnce(
        role === "coach"
          ? NEW_COACH
          : {
              data: {
                user: {
                  id: "n2",
                  email: "pat@example.com",
                  name: "Pat",
                  role: "student",
                },
                is_new_user: true,
              },
            },
      );
      const result = await complete(role);
      expect(mockOpenAuth).toHaveBeenCalledTimes(1);
      expect(mockGoogleAuth).toHaveBeenCalledTimes(2);
      expect(mockGoogleAuth).toHaveBeenLastCalledWith(
        "tok-1",
        undefined,
        role,
        undefined,
        true,
      );
      expect(result).toMatchObject({
        success: true,
        is_new_user: true,
        server_confirmed: true,
        provider_subject: "supa-1",
      });
      expect(
        JSON.parse((await AsyncStorage.getItem("user_data")) ?? "null"),
      ).toMatchObject({ id: role === "coach" ? "n1" : "n2" });
    },
  );

  it("t4 the completion keeps today's failures: a refused coach pick drops the session", async () => {
    googleAnswers("tok-1", "ref-1");
    mockGoogleAuth.mockResolvedValueOnce(NO_ACCOUNT);
    await mod.signInWithGoogle({ checkAccount: true });
    mockGoogleAuth.mockRejectedValueOnce(new CoachSignupUnavailableError());
    const result = await complete("coach");
    expect(result).toMatchObject({
      success: false,
      error_code: "coach_signup_unavailable",
      provider_subject: "supa-1",
    });
    expect(mockStore.has("supabase_token")).toBe(false);
    expect(await AsyncStorage.getItem("user_data")).toBeNull();
  });

  it("t4 the completion keeps today's failures: a coach pick with no server answer is unconfirmed", async () => {
    googleAnswers("tok-1", "ref-1");
    mockGoogleAuth.mockResolvedValueOnce(NO_ACCOUNT);
    await mod.signInWithGoogle({ checkAccount: true });
    mockGoogleAuth.mockRejectedValueOnce(http500);
    const result = await complete("coach");
    expect(result).toMatchObject({
      success: false,
      error_code: "coach_signup_unconfirmed",
      provider_email: "pat@example.com",
    });
    expect(mockStore.has("supabase_token")).toBe(false);
    expect(mockStore.has("supabase_refresh_token")).toBe(false);
    expect(await AsyncStorage.getItem("user_data")).toBeNull();
  });
});

describe("t5 old server or no check: today's call", () => {
  it("t5 signInWithGoogle() posts the four arguments it always did and signs in", async () => {
    googleAnswers("tok-1", "ref-1");
    mockGoogleAuth.mockResolvedValueOnce(RETURNING);
    const result = await mod.signInWithGoogle();
    expect(mockGoogleAuth).toHaveBeenCalledWith(
      "tok-1",
      undefined,
      undefined,
      undefined,
    );
    expect(mockGoogleAuth.mock.calls[0]).toHaveLength(4);
    expect(result).toMatchObject({ success: true, is_new_user: false });
  });
});

describe("t6 a cancel leaves no account and no session", () => {
  it("t6 cancelGoogleSignup drops the kept session; nothing is cached", async () => {
    googleAnswers("tok-1", "ref-1");
    mockGoogleAuth.mockResolvedValueOnce(NO_ACCOUNT);
    await mod.signInWithGoogle({ checkAccount: true });
    await cancel();
    expect(mockStore.has("supabase_token")).toBe(false);
    expect(mockStore.has("supabase_refresh_token")).toBe(false);
    expect(await AsyncStorage.getItem("user_data")).toBeNull();
    expect(mockGoogleAuth).toHaveBeenCalledTimes(1);
  });

  it("t6 after a cancel, a completion never reuses the dropped token: Google is asked again", async () => {
    googleAnswers("tok-1", "ref-1");
    mockGoogleAuth.mockResolvedValueOnce(NO_ACCOUNT);
    await mod.signInWithGoogle({ checkAccount: true });
    await cancel();
    googleAnswers("tok-9", "ref-9");
    mockGoogleAuth.mockResolvedValueOnce(NEW_COACH);
    await complete("coach");
    expect(mockOpenAuth).toHaveBeenCalledTimes(2);
    expect(mockGoogleAuth).toHaveBeenLastCalledWith(
      "tok-9",
      undefined,
      "coach",
      undefined,
      true,
    );
  });
});

describe("t8 an expired token is refreshed before the completion", () => {
  it("t8 a token within 60 s of expiry is refreshed, and the fresh token is posted and stored", async () => {
    mockExpiresAt = nowS() + 30;
    googleAnswers("tok-1", "ref-1");
    mockGoogleAuth.mockResolvedValueOnce(NO_ACCOUNT);
    await mod.signInWithGoogle({ checkAccount: true });
    mockRefresh.mockResolvedValueOnce({
      data: {
        session: {
          access_token: "tok-2",
          refresh_token: "ref-2",
          expires_at: nowS() + 3600,
        },
        user: { id: "supa-1", email: "pat@example.com" },
      },
      error: null,
    });
    mockGoogleAuth.mockResolvedValueOnce(NEW_COACH);
    const result = await complete("coach");
    expect(mockRefresh).toHaveBeenCalledWith({ refresh_token: "ref-1" });
    expect(mockOpenAuth).toHaveBeenCalledTimes(1);
    expect(mockGoogleAuth).toHaveBeenLastCalledWith(
      "tok-2",
      undefined,
      "coach",
      undefined,
      true,
    );
    expect(mockStore.get("supabase_token")).toBe("tok-2");
    expect(mockStore.get("supabase_refresh_token")).toBe("ref-2");
    expect(result).toMatchObject({ success: true, access_token: "tok-2" });
  });

  it("t8 a refresh that fails asks Google again instead of posting an expired token", async () => {
    mockExpiresAt = nowS() - 5;
    googleAnswers("tok-1", "ref-1");
    mockGoogleAuth.mockResolvedValueOnce(NO_ACCOUNT);
    await mod.signInWithGoogle({ checkAccount: true });
    mockRefresh.mockResolvedValueOnce({
      data: { session: null, user: null },
      error: { message: "Invalid Refresh Token" },
    });
    mockExpiresAt = nowS() + 3600;
    googleAnswers("tok-3", "ref-3");
    mockGoogleAuth.mockResolvedValueOnce(NEW_COACH);
    const result = await complete("coach");
    expect(mockOpenAuth).toHaveBeenCalledTimes(2);
    expect(
      String(mockOpenAuth.mock.calls[1][0]).endsWith("&prompt=select_account"),
    ).toBe(true);
    expect(mockGoogleAuth).toHaveBeenLastCalledWith(
      "tok-3",
      undefined,
      "coach",
      undefined,
      true,
    );
    expect(
      mockGoogleAuth.mock.calls.some((c) => c[0] === "tok-1" && c[4] === true),
    ).toBe(false);
    expect(result).toMatchObject({ success: true });
  });
});
