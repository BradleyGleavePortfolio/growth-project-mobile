/**
 * S-COACH — what the coach reads about their Stripe payout setup. Built only
 * from the live Connect status (see coachSetupApi.toConnectView).
 */
import type { ConnectState, ConnectView } from "../../api/coachSetupApi";

/** Stands wherever a link, a code or an invite would be shared, until Get paid is finished (shareStop.ts). */
export const FINISH_GET_PAID = "Finish Get paid setup to share your link.";
/** Over the codes meanwhile: it promises nothing that is held back (COACH-WORDS-M). */
export const JOIN_WITH_A_CODE =
  "Clients who join with a code are connected to you.";
/** The same for a member of a team, whom Get paid refuses (COACH-WORDS-M): the codes follow the head coach, the member's own link never opens. */
export const INVITE_WITH_A_CODE = "Invite clients with a code instead.";
export const HEAD_COACH_GET_PAID =
  "Your head coach needs to finish Get paid setup first.";

/**
 * What Stripe has paused, in the state "restricted". A new sale needs payments and payouts (growth-project-backend
 * src/connect/connect-readiness.ts); a client who already pays goes on. `listed`: Stripe names what to send, `by` the day as the
 * coach reads it. `unlisted`: Stripe gives a reason alone (deriveConnectState), so there is nothing to send.
 */
export const PAUSED = {
  payouts: {
    title: "Stripe has paused your payouts",
    listed: (by: string | null) =>
      `New clients cannot pay you, and Stripe holds your earnings, until you send these.${by ? ` Send them by ${by}.` : ""}`,
    unlisted:
      "New clients cannot pay you, and Stripe holds your earnings, until Stripe lifts this. Open Stripe to see what it says.",
  },
  payments: {
    title: "Stripe has paused new payments",
    listed: (by: string | null) =>
      `Clients cannot pay you until you send these to Stripe${by ? ` by ${by}` : ""}. Money you already earned still pays out.`,
    unlisted:
      "Clients cannot pay you until Stripe lifts this. Open Stripe to see what it says. Money you already earned still pays out.",
  },
  both: {
    title: "Stripe needs a little more from you",
    listed: (by: string | null) =>
      `Clients cannot pay you and payouts are paused until you send these to Stripe${by ? ` by ${by}` : ""}.`,
    unlisted:
      "Clients cannot pay you and payouts are paused until Stripe lifts this. Open Stripe to see what it says.",
  },
};

const LABELS: Array<[RegExp, string]> = [
  [/^external_account/, "Bank account for payouts"],
  [/verification\.(additional_)?document/, "Photo ID"],
  [/(id_number|ssn_last_4)/, "Social Security number"],
  [/\.dob\./, "Date of birth"],
  [/\.address\./, "Home address"],
  [/\.(first_name|last_name)$/, "Legal name"],
  [/\.phone$/, "Phone number"],
  [/\.email$/, "Email address"],
  [
    /^business_profile\.(url|product_description)/,
    "Website or a short description of your coaching",
  ],
  [/^business_profile\.mcc/, "Type of business"],
  [/^business_type/, "Type of business"],
  [/^company\./, "Business details"],
  [/^tos_acceptance/, "Accept Stripe terms"],
  [/^representative|^owners|^directors|^executives/, "Business owner details"],
];

/** Human label for one Stripe requirement key. Exported for tests. */
export function requirementLabel(key: string): string {
  for (const [re, label] of LABELS) if (re.test(key)) return label;
  return "Other details Stripe asks for";
}

/** Distinct labels in a stable order. */
export function requirementLabels(keys: string[]): string[] {
  const out: string[] = [];
  for (const k of keys) {
    const l = requirementLabel(k);
    if (!out.includes(l)) out.push(l);
  }
  return out;
}

export interface ConnectCopy {
  title: string;
  body: string;
  /** Button label for the main action, or null when there is nothing to do. */
  action: string | null;
  tone: "neutral" | "progress" | "attention" | "done";
  /** Items Stripe needs now (labels), for a list under the body. */
  due: string[];
}

/** A day to send by. One before today is none: nobody can keep to it, and what is due stays due. */
export function dayToSendBy(iso: string | null | undefined): Date | null {
  const d = new Date(iso ?? "");
  return d.getTime() >= new Date().setHours(0, 0, 0, 0) ? d : null;
}

function formatDeadline(iso: string | null): string | null {
  const d = dayToSendBy(iso);
  if (!d) return null;
  return d.toLocaleDateString(undefined, {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

export function connectCopy(view: ConnectView): ConnectCopy {
  const due = requirementLabels([...view.pastDue, ...view.currentlyDue]);
  const deadline = formatDeadline(view.deadline);
  const byState: Record<ConnectState, () => ConnectCopy> = {
    not_started: () => ({
      title: "Get paid with Stripe",
      body:
        "Stripe collects your bank account and ID on a secure page, then sends your earnings to your bank. " +
        "It takes about 5 minutes.",
      action: "Continue with Stripe",
      tone: "neutral",
      due: [],
    }),
    details_needed: () => ({
      title: "Finish your Stripe details",
      body: "You started with Stripe. Finish the remaining details and you can take payments.",
      action: "Continue with Stripe",
      tone: "attention",
      due,
    }),
    // S-COACH-3: charges and payouts are separate switches at Stripe; the
    // copy never claims one works when Stripe has it off. COACH-WORDS-M: a new
    // sale needs both (growth-project-backend src/connect/connect-readiness.ts),
    // so only "active" says that clients can pay today.
    pending_verification: () => ({
      title: "Stripe is checking your details",
      body: "This usually takes a few minutes, and can take up to 2 business days. Clients can pay you once Stripe has finished. You can keep setting up while you wait.",
      action: null,
      tone: "progress",
      due: [],
    }),
    restricted: () => {
      const paused =
        view.chargesEnabled === view.payoutsEnabled
          ? PAUSED.both
          : view.chargesEnabled
            ? PAUSED.payouts
            : PAUSED.payments;
      return {
        title: paused.title,
        body: due.length > 0 ? paused.listed(deadline) : paused.unlisted,
        action: "Update details with Stripe",
        tone: "attention",
        due,
      };
    },
    active: () =>
      // B-329-4: an account that can charge today can still owe Stripe
      // details (currently or past due, with a deadline). Keep the truthful
      // "can take payments" state, but surface what is due and the action so
      // the coach fixes it before Stripe pauses payments or payouts.
      view.actionRequired || due.length > 0
        ? {
            title: "Stripe needs an update from you",
            body: deadline
              ? `Clients can pay you now. Send these to Stripe by ${deadline} so payments and payouts keep running.`
              : "Clients can pay you now. Send these to Stripe so payments and payouts keep running.",
            action: "Update details with Stripe",
            tone: "attention",
            due,
          }
        : {
            title: "You are ready to get paid",
            body: view.payoutsEnabled
              ? "Clients can pay you, and Stripe sends your earnings to your bank."
              : "Clients can pay you. Stripe will start payouts once your bank account is confirmed.",
            action: null,
            tone: "done",
            due: [],
          },
    deauthorized: () => ({
      title: "Your Stripe account is disconnected",
      body: "Clients cannot pay you right now. Connect Stripe again to take payments.",
      action: "Connect Stripe again",
      tone: "attention",
      due: [],
    }),
  };
  return byState[view.state]();
}

/**
 * The title while Stripe checks or has paused something, else null. Stripe is connected then, so what other pages say of
 * Get paid is this and not "Connect Stripe".
 */
export function stripeHolds(view: ConnectView): string | null {
  return view.state === "pending_verification" || view.state === "restricted"
    ? connectCopy(view).title
    : null;
}
