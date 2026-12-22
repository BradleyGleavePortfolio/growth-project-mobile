/**
 * GOOGLE-SIGNIN-DIRECT-M p1: GET /auth/signup-policy advertises
 * `provider_account_check: true` once POST /auth/google accepts
 * `create_account: false` (GOOGLE-SIGNIN-DIRECT-BE). Only a literal `true`
 * turns the check on; an old server, a failed GET and a malformed body keep
 * it off, so Login keeps today's card there.
 */
import {
  __resetSignupPolicyCacheForTests,
  getLastKnownSignupPolicy,
  loadSignupPolicy,
  normalizeSignupPolicy,
  STRICT_SIGNUP_POLICY,
  UNKNOWN_SIGNUP_POLICY,
} from "../signupPolicy";

// Read through a cast so this file compiles before the field exists.
const accountCheck = (policy: unknown): unknown =>
  (policy as { providerAccountCheck?: unknown } | null)?.providerAccountCheck;

const BASE = {
  invite_code_required: false,
  providers: ["email", "google", "apple"],
  role_choice: true,
};

describe("p1 the policy field parses (provider_account_check)", () => {
  beforeEach(() => __resetSignupPolicyCacheForTests());

  it("p1 a literal true turns providerAccountCheck on; anything else leaves it off", () => {
    expect(
      accountCheck(
        normalizeSignupPolicy({ ...BASE, provider_account_check: true }),
      ),
    ).toBe(true);
    for (const value of [undefined, false, "true", 1, null, {}]) {
      const raw =
        value === undefined ? BASE : { ...BASE, provider_account_check: value };
      expect(accountCheck(normalizeSignupPolicy(raw)) === true).toBe(false);
    }
    // The field never changes what the policy already said.
    const p = normalizeSignupPolicy({ ...BASE, provider_account_check: true });
    expect(p.googleEnabled).toBe(true);
    expect(p.roleChoice).toBe(true);
    expect(p.inviteCodeRequired).toBe(false);
  });

  it("p1 the strict and unknown policies set it false", () => {
    expect(accountCheck(STRICT_SIGNUP_POLICY)).toBe(false);
    expect(accountCheck(UNKNOWN_SIGNUP_POLICY)).toBe(false);
    expect(accountCheck(normalizeSignupPolicy(null))).toBe(false);
  });

  it("p1 the last known policy keeps it for the next screen", async () => {
    await loadSignupPolicy(async () => ({
      data: { ...BASE, provider_account_check: true },
    }));
    expect(accountCheck(getLastKnownSignupPolicy())).toBe(true);
    const failed = await loadSignupPolicy(async () => {
      throw new Error("network");
    });
    expect(failed.source).toBe("last_known");
    expect(accountCheck(failed.policy)).toBe(true);
  });
});
