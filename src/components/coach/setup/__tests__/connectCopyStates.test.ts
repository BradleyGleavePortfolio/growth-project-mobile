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
jest.mock("../../../../services/api", () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() } }));
import { PAUSED, connectCopy, stripeHolds } from "../../../../lib/coachSetup/connectCopy";
import type { ConnectView } from "../../../../api/coachSetupApi";
import { attentionCopy } from "../../../../lib/money/moneyCopy";
import { buildChecklist, toChecklistStatus } from "../CoachSetupChecklist";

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

// The sample days are still to come on this day, whenever the suite runs.
beforeEach(() => { jest.useFakeTimers({ now: new Date("2026-12-24T12:00:00Z") }); });
afterAll(() => { jest.useRealTimers(); });

/** Money's row "Stripe needs a few details". */
const row = (currentDeadline: string | null, payoutsPaused = false) =>
  attentionCopy({
    kind: "stripe_requirements", id: "acct", client: null, amountCents: null, currency: "usd", createdAt: null, failedPayment: null, dispute: null,
    stripeRequirements: { currentlyDue: ["external_account"], pastDue: [], currentDeadline, disabledReason: null },
  }, payoutsPaused).lines;

// SMALL-TRUTHS-M (C2 of LS, C1 and N1 of LO on growth-project-mobile#1220): the coach has connected Stripe already.
describe("while Stripe checks, or has paused something, no other line asks to connect Stripe", () => {
  const home = (connect: ConnectView) =>
    buildChecklist(toChecklistStatus({ connect, livePackageTitle: "", hasClient: false, paid: false, sharedLink: false, errors: [] }))[0];
  it.each([
    ["checks", { state: "pending_verification", actionRequired: false, currentlyDue: [] }, "Stripe is checking your details"],
    ["checks, payments on", { state: "pending_verification", chargesEnabled: true, actionRequired: false, currentlyDue: [] }, "Stripe is checking your details"],
    ["paused payouts, a list", { chargesEnabled: true }, "Stripe has paused your payouts"],
    ["paused payouts, no list", { chargesEnabled: true, actionRequired: false, currentlyDue: [] }, "Stripe has paused your payouts"],
    ["paused payments", { payoutsEnabled: true }, "Stripe has paused new payments"],
  ] as const)("Stripe %s: Home's step says so and stays open", (_name, over, title) => {
    const v = view(over as Partial<ConnectView>);
    expect(stripeHolds(v)).toBe(title);
    expect(home(v)).toMatchObject({ detail: `${title}.`, done: false });
  });
  it.each([
    ["not_started", "Connect Stripe so clients can pay you."], ["deauthorized", "Connect Stripe so clients can pay you."],
    ["details_needed", "Stripe needs a few more details from you."], ["active", "Stripe is ready to pay you."],
  ] as const)("%s: as today", (state, detail) => {
    const v = view({ state, actionRequired: state === "details_needed", chargesEnabled: state === "active", payoutsEnabled: state === "active" });
    expect(stripeHolds(v)).toBeNull();
    expect(home(v).detail).toBe(detail);
  });
  it("Money's row says that payouts are paused, with a day or without, and no longer how to keep them running", () => {
    for (const day of [null, "2025-01-15T18:00:00Z", "2099-01-15T18:00:00Z"])
      expect(row(day, true)).toEqual(["Stripe asks for: Bank account for payouts.", "Stripe has paused your payouts."]);
    expect(row("2099-01-15T18:00:00Z")).toEqual(["Stripe asks for: Bank account for payouts.", "Finish by Jan 15 to keep payouts running."]);
  });
});

describe("connectCopy is truthful for every Stripe switch combination", () => {
  it("restricted, charges on, payouts off: payouts are paused, and new clients cannot pay", () => {
    const c = connectCopy(view({ chargesEnabled: true }));
    expect(c.title).toBe("Stripe has paused your payouts");
    expect(c.body).toBe(PAUSED.payouts.listed(null));
    expect(c.action).toBe("Update details with Stripe");
    expect(c.due).toEqual(["Bank account for payouts"]);
  });

  it.each([
    ["2027-01-15T18:00:00Z", "January 15, 2027"],
    ["soon", null], // a deadline that is no date is not said
    ["", null],
  ])("restricted, charges on, payouts off, to be sent by %j", (deadline, by) => {
    const c = connectCopy(view({ chargesEnabled: true, deadline }));
    expect(c.body).toBe(PAUSED.payouts.listed(by));
    expect(c.body.includes("January 15, 2027")).toBe(by !== null);
  });

  // SMALL-TRUTHS-M (LS C1 of growth-project-mobile#1220): payouts are most often paused because that day is over.
  it("a day to send by that is over is not said; today still is", () => {
    jest.setSystemTime(new Date(2027, 0, 15, 14));
    for (const [day, by] of [[14, null], [15, "January 15, 2027"], [16, "January 16, 2027"]] as const) {
      const deadline = new Date(2027, 0, day, 9).toISOString();
      expect(connectCopy(view({ chargesEnabled: true, deadline })).body).toBe(PAUSED.payouts.listed(by));
      expect(connectCopy(view({ payoutsEnabled: true, deadline })).body).toBe(PAUSED.payments.listed(by));
      expect(connectCopy(view({ deadline })).body).toBe(PAUSED.both.listed(by));
      expect(connectCopy(view({ state: "active", chargesEnabled: true, payoutsEnabled: true, deadline })).body).toMatch(by ? /to Stripe by January/ : /these to Stripe so/);
      expect(row(deadline).join(" ").includes("keep payouts running")).toBe(by !== null);
    }
  });

  // The server also says "restricted" for a reason alone (deriveConnectState), for example while Stripe reviews an account.
  const nothingListed = { actionRequired: false, currentlyDue: [], disabledReason: "under_review" };
  it.each([
    ["payouts", true, false, "Stripe has paused your payouts"],
    ["payments", false, true, "Stripe has paused new payments"],
    ["both", false, false, "Stripe needs a little more from you"],
  ] as const)("restricted, %s paused, and Stripe lists nothing: nothing is asked for, with a deadline or without", (what, chargesEnabled, payoutsEnabled, title) => {
    for (const deadline of [null, "2027-01-15T18:00:00Z"]) {
      const c = connectCopy(view({ ...nothingListed, chargesEnabled, payoutsEnabled, deadline }));
      expect(c).toEqual({ title, body: PAUSED[what].unlisted, action: "Update details with Stripe", tone: "attention", due: [] });
      expect(c.body).not.toMatch(/\bsend\b|these|January/i);
    }
    // One thing overdue is a list, too.
    const listed = connectCopy(view({ ...nothingListed, chargesEnabled, payoutsEnabled, pastDue: ["external_account"] }));
    expect(listed.body).toBe(PAUSED[what].listed(null));
  });

  it("the words the owner and the operator settled, letter for letter", () => {
    expect(PAUSED.payouts.listed("January 15, 2027")).toBe("New clients cannot pay you, and Stripe holds your earnings, until you send these. Send them by January 15, 2027.");
    expect(PAUSED.payouts.listed(null)).toBe("New clients cannot pay you, and Stripe holds your earnings, until you send these.");
    expect(PAUSED.payouts.unlisted).toBe("New clients cannot pay you, and Stripe holds your earnings, until Stripe lifts this. Open Stripe to see what it says.");
    expect(PAUSED.payments.unlisted).toBe("Clients cannot pay you until Stripe lifts this. Open Stripe to see what it says. Money you already earned still pays out.");
    expect(PAUSED.both.unlisted).toBe("Clients cannot pay you and payouts are paused until Stripe lifts this. Open Stripe to see what it says.");
  });

  it("restricted, charges off, payouts on: new payments are paused, earned money still pays out", () => {
    const c = connectCopy(view({ payoutsEnabled: true }));
    expect(c.title).toBe("Stripe has paused new payments");
    expect(c.body).toBe("Clients cannot pay you until you send these to Stripe. Money you already earned still pays out."); // as on main
  });

  it("restricted, both off: says both, with the deadline", () => {
    const c = connectCopy(view({ deadline: "2099-11-01T18:00:00Z" }));
    expect(c.body).toMatch(/Clients cannot pay you and payouts are paused/);
    expect(c.body).toMatch(/by .*2099/);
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
