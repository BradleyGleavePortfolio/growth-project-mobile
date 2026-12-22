/**
 * GOOGLE-SIGNIN-DIRECT-M: the POST /auth/google bodies (CONTRACT).
 *  - The first tap, only when the policy advertises provider_account_check:
 *    {token, create_account:false}.
 *  - The role-step completion: {token, intended_role, create_account:true}.
 *  - Every other call, and every old server: today's bodies, no create_account.
 */
jest.mock("axios", () => {
  const instance = {
    get: jest.fn(),
    post: jest.fn(),
    put: jest.fn(),
    patch: jest.fn(),
    delete: jest.fn(),
    interceptors: {
      request: { use: jest.fn() },
      response: { use: jest.fn() },
    },
    defaults: { headers: { common: {} } },
  };
  return {
    __esModule: true,
    default: { create: jest.fn(() => instance) },
    __instance: instance,
  };
});

const axiosMock = jest.requireMock("axios") as {
  __instance: { post: jest.Mock };
};

// A loose signature so this file compiles before the fifth argument exists.
type GoogleAuthCall = (
  token: string,
  inviteCode?: string,
  intendedRole?: "client" | "coach",
  coachSharingNotice?: string,
  createAccount?: boolean,
) => Promise<unknown>;
// eslint-disable-next-line @typescript-eslint/no-var-requires
const googleAuth = require("../api").authApi.googleAuth as GoogleAuthCall;

const unknownRole = Object.assign(
  new Error("Request failed with status code 400"),
  {
    response: {
      status: 400,
      data: { message: ["property intended_role should not exist"] },
    },
  },
);

beforeEach(() => {
  axiosMock.__instance.post.mockReset().mockResolvedValue({ data: {} });
});

describe("POST /auth/google bodies (GOOGLE-SIGNIN-DIRECT-M CONTRACT)", () => {
  it("t1 the first tap with the check advertised posts {token, create_account:false} and nothing else", async () => {
    await googleAuth("TOK", undefined, undefined, undefined, false);
    expect(axiosMock.__instance.post).toHaveBeenCalledTimes(1);
    expect(axiosMock.__instance.post).toHaveBeenCalledWith("/auth/google", {
      token: "TOK",
      create_account: false,
    });
  });

  it.each(["client", "coach"] as const)(
    "t4 the %s pick posts {token, intended_role, create_account:true}",
    async (role) => {
      await googleAuth("TOK", undefined, role, undefined, true);
      expect(axiosMock.__instance.post).toHaveBeenCalledTimes(1);
      expect(axiosMock.__instance.post).toHaveBeenCalledWith("/auth/google", {
        token: "TOK",
        create_account: true,
        intended_role: role,
      });
    },
  );

  it("t4 a client pick refused intended_role is retried once and keeps create_account:true", async () => {
    axiosMock.__instance.post
      .mockRejectedValueOnce(unknownRole)
      .mockResolvedValueOnce({ data: {} });
    await googleAuth("TOK", undefined, "client", undefined, true);
    expect(axiosMock.__instance.post).toHaveBeenCalledTimes(2);
    expect(axiosMock.__instance.post.mock.calls[0][1]).toEqual({
      token: "TOK",
      create_account: true,
      intended_role: "client",
    });
    expect(axiosMock.__instance.post.mock.calls[1][1]).toEqual({
      token: "TOK",
      create_account: true,
    });
  });

  it("t4 a coach pick refused intended_role is never retried as a client", async () => {
    axiosMock.__instance.post.mockRejectedValueOnce(unknownRole);
    await expect(
      googleAuth("TOK", undefined, "coach", undefined, true),
    ).rejects.toMatchObject({
      code: "coach_signup_unavailable",
    });
    expect(axiosMock.__instance.post).toHaveBeenCalledTimes(1);
    expect(axiosMock.__instance.post.mock.calls[0][1]).toEqual({
      token: "TOK",
      create_account: true,
      intended_role: "coach",
    });
  });

  it.each([
    ["no extra field", ["TOK"], { token: "TOK" }],
    [
      "an invite code",
      ["TOK", "SMOKE01"],
      { token: "TOK", invite_code: "SMOKE01" },
    ],
    [
      "a role from CreateAccount",
      ["TOK", undefined, "coach"],
      { token: "TOK", intended_role: "coach" },
    ],
    [
      "a code and the sharing sentence",
      ["TOK", "SMOKE01", undefined, "v1"],
      { token: "TOK", invite_code: "SMOKE01", coach_sharing_notice: "v1" },
    ],
  ] as const)(
    "t5 an old server or no check: %s keeps today's body, never create_account",
    async (_label, args, body) => {
      await (googleAuth as (...a: unknown[]) => Promise<unknown>)(...args);
      expect(axiosMock.__instance.post).toHaveBeenCalledWith(
        "/auth/google",
        body,
      );
      expect(axiosMock.__instance.post.mock.calls[0][1]).not.toHaveProperty(
        "create_account",
      );
    },
  );
});
