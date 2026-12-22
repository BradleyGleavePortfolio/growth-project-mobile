/**
 * GOOGLE-FOLLOWUP-M part 2 (d) (m#1084 N: LO-1084-1 N4, LS-1084-1 N2): an app
 * closed on Login's Google role step left the Google sign-in's tokens in
 * SecureStore with no user cache. The role step cannot be finished on the next
 * launch (its Google session lived in memory only), so the next launch signs out
 * cleanly: googleAuth drops those tokens when it loads. A finished sign-in, a
 * returning account and Back are untouched. Each "launch" is a fresh module
 * registry; storage is shared across them, as on a phone.
 */
const mockSecure = new Map<string, string>();
const mockAsync = new Map<string, string>();
const mockGoogleAuth = jest.fn();
const mockOpenAuth = jest.fn();

jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async (k: string) => mockAsync.get(k) ?? null),
    setItem: jest.fn(async (k: string, v: string) => void mockAsync.set(k, v)),
    removeItem: jest.fn(async (k: string) => void mockAsync.delete(k)),
  },
}));
jest.mock("expo-auth-session", () => ({ makeRedirectUri: () => "tgp://auth/callback" }));
jest.mock("expo-web-browser", () => ({
  maybeCompleteAuthSession: jest.fn(),
  openAuthSessionAsync: (...a: unknown[]) => mockOpenAuth(...a),
}));
jest.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: {
      setSession: async ({ access_token }: { access_token: string }) => ({
        data: {
          user: { id: "supa-1", email: "pat@example.com" },
          session: { access_token, expires_at: Math.floor(Date.now() / 1000) + 3600 },
        },
        error: null,
      }),
    },
  }),
}));
jest.mock("../../services/secureStorage", () => ({
  secureStorage: {
    setItem: jest.fn(async (k: string, v: string) => void mockSecure.set(k, v)),
    getItem: jest.fn(async (k: string) => mockSecure.get(k) ?? null),
    removeItem: jest.fn(async (k: string) => void mockSecure.delete(k)),
  },
}));
jest.mock("../../config/env", () => ({
  env: { SUPABASE_URL: "https://example.invalid", SUPABASE_ANON_KEY: "anon" },
}));
jest.mock("../../services/api", () => ({
  authApi: { googleAuth: (...a: unknown[]) => mockGoogleAuth(...a), attachInviteCode: jest.fn() },
}));

type GoogleAuthModule = typeof import("../googleAuth");

/** A Supabase-shaped access token for one auth user (only its `sub` is read). */
function jwt(sub: string): string {
  const enc = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${enc({ alg: "ES256" })}.${enc({ sub })}.sig`;
}
const GOOGLE_TOKEN = jwt("supa-1");

/** One app launch: a fresh copy of googleAuth, loaded as the app loads it. */
async function launch(): Promise<GoogleAuthModule> {
  let mod: GoogleAuthModule | undefined;
  jest.isolateModules(() => {
    mod = require("../googleAuth");
  });
  // Let anything googleAuth starts on load settle.
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
  return mod!;
}

const NO_ACCOUNT = { data: { access_token: "tok-1", is_new_user: false, account_exists: false } };
const RETURNING = {
  data: { user: { id: "u1", email: "pat@example.com", name: "Pat", role: "student" }, is_new_user: false, account_exists: true },
};
const NEW_CLIENT = { data: { user: { id: "n1", email: "pat@example.com", name: "Pat", role: "student" }, is_new_user: true } };

const tokens = () => [mockSecure.has("supabase_token"), mockSecure.has("supabase_refresh_token")];

beforeEach(() => {
  mockSecure.clear();
  mockAsync.clear();
  mockGoogleAuth.mockReset();
  mockOpenAuth.mockReset();
  mockOpenAuth.mockResolvedValue({
    type: "success",
    url: `tgp://auth/callback#access_token=${GOOGLE_TOKEN}&refresh_token=ref-1`,
  });
});

describe("GOOGLE-FOLLOWUP-M (d): an app closed on Login's Google role step", () => {
  it("the next launch drops the role step's leftover Google tokens (signed out cleanly)", async () => {
    const first = await launch();
    mockGoogleAuth.mockResolvedValueOnce(NO_ACCOUNT);
    await expect(first.signInWithGoogle({ checkAccount: true })).resolves.toMatchObject({ needs_role: true });
    // The role step is open: the tokens are kept for Continue, with no user cache.
    expect(tokens()).toEqual([true, true]);
    expect(mockAsync.has("user_data")).toBe(false);
    // The app is closed here. Next launch:
    await launch();
    expect(tokens()).toEqual([false, false]);
    expect(mockAsync.has("user_data")).toBe(false);
  });

  it("a launch while this run's own role step is open keeps its tokens", async () => {
    const first = await launch();
    mockGoogleAuth.mockResolvedValueOnce(NO_ACCOUNT);
    await first.signInWithGoogle({ checkAccount: true });
    // The same run asks again (as on load): the step's session is live, so nothing is dropped.
    await first.dropUnfinishedGoogleSignup();
    expect(tokens()).toEqual([true, true]);
  });

  it("a sign-up finished on the role step stays signed in at the next launch", async () => {
    const first = await launch();
    mockGoogleAuth.mockResolvedValueOnce(NO_ACCOUNT).mockResolvedValueOnce(NEW_CLIENT);
    await first.signInWithGoogle({ checkAccount: true });
    await expect(first.completeGoogleSignup("client")).resolves.toMatchObject({ success: true });
    await launch();
    expect(tokens()).toEqual([true, true]);
    expect(mockAsync.has("user_data")).toBe(true);
  });

  it("a returning Google account stays signed in at the next launch", async () => {
    const first = await launch();
    mockGoogleAuth.mockResolvedValueOnce(RETURNING);
    await expect(first.signInWithGoogle({ checkAccount: true })).resolves.toMatchObject({ success: true });
    await launch();
    expect(tokens()).toEqual([true, true]);
  });

  it("another account's session stored over the step's tokens is never dropped", async () => {
    const first = await launch();
    mockGoogleAuth.mockResolvedValueOnce(NO_ACCOUNT);
    await first.signInWithGoogle({ checkAccount: true });
    // Another account's session replaces the step's tokens (its user cache lives elsewhere).
    mockSecure.set("supabase_token", jwt("someone-else"));
    mockSecure.set("supabase_refresh_token", "ref-other");
    await launch();
    expect(mockSecure.get("supabase_token")).toBe(jwt("someone-else"));
    expect(mockSecure.get("supabase_refresh_token")).toBe("ref-other");
  });

  it("Back on the role step leaves nothing for the next launch", async () => {
    const first = await launch();
    mockGoogleAuth.mockResolvedValueOnce(NO_ACCOUNT);
    await first.signInWithGoogle({ checkAccount: true });
    await first.cancelGoogleSignup();
    expect(tokens()).toEqual([false, false]);
    // A later session on this phone (another sign-in) survives the next launch.
    mockSecure.set("supabase_token", GOOGLE_TOKEN);
    mockSecure.set("supabase_refresh_token", "ref-2");
    await launch();
    expect(tokens()).toEqual([true, true]);
  });
});
