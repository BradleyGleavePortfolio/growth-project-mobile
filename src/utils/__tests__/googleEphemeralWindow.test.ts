/**
 * GOOGLE-FOLLOWUP-M (#ALM-E135, "STOP THE POP-UPS"): on iPhone,
 * WebBrowser.openAuthSessionAsync opens Apple's secure sign-in window, and Apple
 * shows its own "<app> Wants to Use <site> to Sign In" box first because that
 * window shares Safari's sign-ins. preferEphemeralSession: true opens a private
 * window that shares nothing, and Apple shows no box. (Android ignores the option.)
 *
 *  t1  Google sign-in (signInWithGoogle, and completeGoogleSignup when it has to
 *      ask Google again) passes { preferEphemeralSession: true }.
 *  t2  The Google re-check before Delete account (reauthenticateWithGoogle) does too.
 *  t7  The URL and the redirect of both calls are unchanged.
 */
const mockOpenAuth = jest.fn();

jest.mock("expo-auth-session", () => ({
  makeRedirectUri: () => "tgp://auth/callback",
}));
jest.mock("expo-web-browser", () => ({
  maybeCompleteAuthSession: jest.fn(),
  openAuthSessionAsync: (...a: unknown[]) => mockOpenAuth(...a),
}));
jest.mock("@supabase/supabase-js", () => ({
  createClient: () => ({ auth: { setSession: jest.fn(), refreshSession: jest.fn() } }),
}));
jest.mock("../../services/secureStorage", () => ({
  secureStorage: {
    setItem: jest.fn(async () => undefined),
    getItem: jest.fn(async () => null),
    removeItem: jest.fn(async () => undefined),
  },
}));
jest.mock("../../config/env", () => ({
  env: { SUPABASE_URL: "https://example.invalid", SUPABASE_ANON_KEY: "anon" },
}));
jest.mock("../../services/api", () => ({
  authApi: { googleAuth: jest.fn(), attachInviteCode: jest.fn() },
}));

import {
  cancelGoogleSignup,
  completeGoogleSignup,
  signInWithGoogle,
} from "../googleAuth";
import { reauthenticateWithGoogle } from "../googleReauth";

const GOOGLE_URL =
  "https://example.invalid/auth/v1/authorize?provider=google" +
  "&redirect_to=tgp%3A%2F%2Fauth%2Fcallback&prompt=select_account";
const REDIRECT = "tgp://auth/callback";

beforeEach(async () => {
  mockOpenAuth.mockReset();
  // A cancel at Google ends each flow before anything is posted or stored.
  mockOpenAuth.mockResolvedValue({ type: "cancel" });
  await cancelGoogleSignup();
});

describe("GOOGLE-FOLLOWUP-M: Google's windows ask iPhone for a private session", () => {
  it("t1 Google sign-in passes preferEphemeralSession: true", async () => {
    await expect(signInWithGoogle()).resolves.toMatchObject({ success: false });
    expect(mockOpenAuth).toHaveBeenCalledTimes(1);
    expect(mockOpenAuth.mock.calls[0]).toHaveLength(3);
    expect(mockOpenAuth.mock.calls[0][2]).toEqual({ preferEphemeralSession: true });
  });

  it("t1 completing a new Google account that has to ask Google again passes it too", async () => {
    // No kept session: completeGoogleSignup opens Google's window again.
    await expect(completeGoogleSignup("client")).resolves.toMatchObject({ success: false });
    expect(mockOpenAuth).toHaveBeenCalledTimes(1);
    expect(mockOpenAuth.mock.calls[0][2]).toEqual({ preferEphemeralSession: true });
  });

  it("t2 the Google re-check before Delete account passes preferEphemeralSession: true", async () => {
    await expect(reauthenticateWithGoogle()).resolves.toEqual({ success: false, cancelled: true });
    expect(mockOpenAuth).toHaveBeenCalledTimes(1);
    expect(mockOpenAuth.mock.calls[0]).toHaveLength(3);
    expect(mockOpenAuth.mock.calls[0][2]).toEqual({ preferEphemeralSession: true });
  });

  it("t7 the URL and the redirect of both Google windows are unchanged", async () => {
    await signInWithGoogle();
    await reauthenticateWithGoogle();
    expect(mockOpenAuth).toHaveBeenCalledTimes(2);
    expect(mockOpenAuth.mock.calls[0].slice(0, 2)).toEqual([GOOGLE_URL, REDIRECT]);
    expect(mockOpenAuth.mock.calls[1].slice(0, 2)).toEqual([GOOGLE_URL, REDIRECT]);
  });
});
