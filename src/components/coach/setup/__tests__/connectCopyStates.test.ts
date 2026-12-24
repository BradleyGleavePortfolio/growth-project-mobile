/**
 * S-COACH-3 (agent 113) — truthful Connect status copy. Stripe's charges and
 * payouts are separate switches; each state's copy says exactly what works
 * today. The restricted / pending cases failed at 83ee0e46 ("Send these to
 * Stripe to start taking payments" while clients could already pay, and no
 * mention that payouts were paused).
 * COACH-WORDS-M: the server sells only when charges AND payouts are on
 * (growth-project-backend src/connect/connect-readiness.ts), so a text says
 * that clients can pay today only then. A client who already pays goes on.
 */
import {
  connectCopy,
  payoutsPaused,
} from "../../../../lib/coachSetup/connectCopy";
import type { ConnectView } from "../../../../api/coachSetupApi";

const view = (over: Partial<ConnectView>): ConnectView => ({
  state: "restricted",
  accountId: "acct_1",
  chargesEnabled: false,
  payoutsEnabled: false,
  detailsSubmitted: true,
  actionRequired: true,
  currentlyDue: ["external_account"],
  pastDue: [],
  eventuallyDue: [],
  pendingVerification: [],
  deadline: null,
  disabledReason: null,
  refreshed: true,
  ...over,
});

describe("connectCopy is truthful for every Stripe switch combination", () => {
  it("restricted, charges on, payouts off: payouts are paused, and new clients cannot pay", () => {
    const c = connectCopy(view({ chargesEnabled: true }));
    expect(c.title).toBe("Stripe has paused your payouts");
    expect(c.body).toBe(payoutsPaused(null));
    expect(c.action).toBe("Update details with Stripe");
    expect(c.due).toEqual(["Bank account for payouts"]);
  });

  it.each([
    ["2027-01-15T18:00:00Z", "January 15, 2027"],
    ["soon", null], // a deadline that is no date is not said
    ["", null],
  ])("restricted, charges on, payouts off, to be sent by %j", (deadline, by) => {
    const c = connectCopy(view({ chargesEnabled: true, deadline }));
    expect(c.body).toBe(payoutsPaused(by));
    expect(c.body.includes("January 15, 2027")).toBe(by !== null);
  });

  // The server also says "restricted" for a reason alone (deriveConnectState), for example while Stripe reviews an account.
  it.each([null, "2027-01-15T18:00:00Z"])("restricted, charges on, payouts off, and Stripe lists nothing (deadline %s): nothing is asked for", (deadline) => {
    const c = connectCopy(
      view({
        chargesEnabled: true,
        actionRequired: false,
        currentlyDue: [],
        disabledReason: "under_review",
        deadline,
      }),
    );
    expect(c.due).toEqual([]);
    expect(c.title).toBe("Stripe has paused your payouts");
    expect(c.body).toBe(payoutsPaused(null, false));
    expect(c.body).not.toMatch(/send|these|January/i);
    expect(c.body).toMatch(/^New clients cannot pay you/);
  });

  it("restricted, charges off, payouts on: new payments are paused, earned money still pays out", () => {
    const c = connectCopy(view({ payoutsEnabled: true }));
    expect(c.title).toBe("Stripe has paused new payments");
    expect(c.body).toMatch(/Clients cannot pay you/);
    expect(c.body).toMatch(/still pays out/);
  });

  it("restricted, both off: says both, with the deadline", () => {
    const c = connectCopy(view({ deadline: "2026-11-01T00:00:00Z" }));
    expect(c.body).toMatch(/Clients cannot pay you and payouts are paused/);
    expect(c.body).toMatch(/by .*2026/);
  });

  it("pending verification says the same with charges on: no client can pay until Stripe has finished", () => {
    const charging = connectCopy(
      view({
        state: "pending_verification",
        chargesEnabled: true,
        actionRequired: false,
      }),
    );
    const waiting = connectCopy(
      view({ state: "pending_verification", actionRequired: false }),
    );
    expect(waiting.body).toMatch(
      /Clients can pay you once Stripe has finished/,
    );
    expect(charging).toEqual(waiting);
  });

  // The mixes the server can send: "active" is both on, every other state is
  // one of them off (deriveConnectState), and these two have both off.
  const NO_ACCOUNT = ["not_started", "deauthorized"];
  const MIXES = (
    [
      "not_started",
      "details_needed",
      "pending_verification",
      "restricted",
      "active",
      "deauthorized",
    ] as const
  ).flatMap((state) =>
    [true, false].flatMap((charges) =>
      [true, false]
        .filter((payouts) => (state === "active") === (charges && payouts))
        .filter((payouts) => !NO_ACCOUNT.includes(state) || !(charges || payouts))
        .flatMap((payouts) =>
          [null, "2027-01-15T18:00:00Z"].map(
            (deadline) => [state, charges, payouts, deadline] as const,
          ),
        ),
    ),
  );
  it.each(MIXES)(
    "%s, charges %s, payouts %s, deadline %s: says that clients can pay today only when both are on",
    (state, chargesEnabled, payoutsEnabled, deadline) => {
      const { title, body } = connectCopy(
        view({ state, chargesEnabled, payoutsEnabled, deadline }),
      );
      const says =
        /Clients can pay you now|Clients can pay you,|Clients can still pay you/.test(
          `${title} ${body}`,
        );
      expect(says).toBe(chargesEnabled && payoutsEnabled);
    },
  );

  it("no copy speaks as we, none has an exclamation mark", () => {
    for (const state of [
      "not_started",
      "details_needed",
      "pending_verification",
      "restricted",
      "active",
      "deauthorized",
    ] as const) {
      for (const charges of [true, false])
        for (const payouts of [true, false]) {
          const c = connectCopy(
            view({ state, chargesEnabled: charges, payoutsEnabled: payouts }),
          );
          expect(`${c.title} ${c.body}`).not.toMatch(
            /\b(we|We|us|our|Our)\b|!/,
          );
        }
    }
  });
});
