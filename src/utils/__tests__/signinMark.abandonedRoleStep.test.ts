/**
 * SIGNIN-MARK-FOLLOWUP-M (LO-1093 F1): account A stopped at the role step (its user is in the app's user cache), then
 * a new Google or Apple account B signs in on the same phone. The helpers wrote B only to the legacy `user_data` key,
 * which the user cache reads only when it holds nobody, so the role step and the setup finish worked on A's identity.
 * The real googleAuth, appleAuth and lib/userCache; only the windows, the network and secure storage are mocked.
 */
import { Platform } from "react-native";

const mockSecure = new Map<string, string>();
jest.mock("../../services/secureStorage", () => ({
  secureStorage: {
    setItem: jest.fn(async (k: string, v: string) => void mockSecure.set(k, v)),
    getItem: jest.fn(async (k: string) => mockSecure.get(k) ?? null),
    removeItem: jest.fn(async (k: string) => void mockSecure.delete(k)),
  },
}));
const mockGoogleAuth = jest.fn();
const mockPost = jest.fn();
jest.mock("../../services/api", () => ({
  __esModule: true,
  authApi: { googleAuth: (...a: unknown[]) => mockGoogleAuth(...a), attachInviteCode: jest.fn() },
  default: { post: (...a: unknown[]) => mockPost(...a) },
}));
jest.mock("expo-auth-session", () => ({ makeRedirectUri: () => "tgp://auth/callback" }));
jest.mock("expo-web-browser", () => ({
  maybeCompleteAuthSession: jest.fn(),
  openAuthSessionAsync: jest.fn(async () => ({
    type: "success",
    url: "tgp://auth/callback#access_token=tok-B&refresh_token=ref-B",
  })),
}));
jest.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: {
      setSession: async () => ({
        data: { user: { id: "supa-B" }, session: { expires_at: Math.floor(Date.now() / 1000) + 3600 } },
        error: null,
      }),
    },
  }),
}));
jest.mock("../../config/env", () => ({
  env: { SUPABASE_URL: "https://example.invalid", SUPABASE_ANON_KEY: "anon" },
}));
jest.mock("expo-apple-authentication", () => ({
  AppleAuthenticationScope: { FULL_NAME: 0, EMAIL: 1 },
  signInAsync: jest.fn(async () => ({ identityToken: "apple-B", user: "apple-sub-B" })),
  isAvailableAsync: jest.fn(async () => true),
}));

import AsyncStorage from "@react-native-async-storage/async-storage";
import { clearUserCache, readUserCache } from "../../lib/userCache";
import { signInWithApple } from "../appleAuth";
import { completeGoogleSignup, signInWithGoogle } from "../googleAuth";

const A = { id: "client-A", email: "ana.mail.test", name: "Ana", role: "student", coach_id: "coach-of-A" };
const B = { id: "client-B", email: "ben.mail.test", name: "Ben", role: "student" };
const NEW_B = { data: { access_token: "tok-B", refresh_token: "ref-B", user: B, is_new_user: true } };

beforeEach(async () => {
  Platform.OS = "ios";
  mockSecure.clear();
  mockGoogleAuth.mockReset();
  mockPost.mockReset();
  await clearUserCache();
  await AsyncStorage.clear();
  // A signed up with Google or Apple and the app was closed on the role step; the next start read (and moved) A.
  await AsyncStorage.setItem("user_data", JSON.stringify(A));
  expect((await readUserCache())?.id).toBe(A.id);
});

it.each([
  ["Google on Create account", async () => {
    mockGoogleAuth.mockResolvedValueOnce(NEW_B);
    return signInWithGoogle();
  }],
  ["Google on Login, after its role step", async () => {
    mockGoogleAuth.mockResolvedValueOnce({ data: { account_exists: false } }).mockResolvedValueOnce(NEW_B);
    await expect(signInWithGoogle({ checkAccount: true })).resolves.toMatchObject({ needs_role: true });
    return completeGoogleSignup("client");
  }],
  ["Apple", async () => {
    mockPost.mockResolvedValueOnce(NEW_B);
    return signInWithApple();
  }],
] as const)("%s: the role step and every later read work on B, with nothing of A's", async (_way, signIn) => {
  await expect(signIn()).resolves.toMatchObject({ success: true, is_new_user: true });
  expect(await readUserCache()).toEqual(B);
  expect(mockSecure.get("supabase_token")).toBe("tok-B");
});
