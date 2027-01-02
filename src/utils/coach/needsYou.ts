/**
 * NEEDS-YOU-M (agent 197; GOAL planning/MOCKUP3/NEEDS-YOU-R2, list variant B, owner #197-E5): one rule for the coach
 * Home's Needs you card and the Needs you list, so the card's numbers are the list's.
 *
 * Attention: Safety (Roman's and the community's safety alerts, pinned first), Alerts (every other open alert), Gone quiet (Nudge)
 * and New this week (Say hello). Routine: check-ins to review and messages to answer, then who was read and not answered
 * (NEEDS-ANSWER-M), the longest wait first. Each open alert is one row, and each client is one row in the group of their
 * most urgent reason. The numbers are clients (COACH-MENDS-M): a client with an alert and a message counts once in each
 * area and once in `total`, which is the number the Clients page says too. Workout-change approvals are not here: they are tiles in Roman's drafts, counted there once.
 */
import { isPinnedAlert, type ActionQueueItem } from '../../services/commandCenterApi';
import { dateText } from '../date';
import type { LookupReason, UnreadByClient } from './clientLookup';
import type { RosterClient } from './clientRoster';
import { notAnswered, type WaitingByClient } from './clientLookup';

export interface NeedsClientRow {
  client: RosterClient;
  reason: LookupReason;
  /** A second reason, as a tag under the row ("Also 1 check-in to review", NY-10). */
  also?: string;
  /** NEEDS-ANSWER-M: marked Done on the list and not sent yet: the row stands in its place, with Undo. */
  done?: boolean;
}

export interface NeedsAreas {
  safety: ActionQueueItem[];
  alerts: ActionQueueItem[];
  quiet: NeedsClientRow[];
  fresh: NeedsClientRow[];
  routine: NeedsClientRow[];
  attention: number;
  routineCount: number;
  total: number;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const waitedSince = ({ reason }: NeedsClientRow) => (reason.since ? Date.parse(reason.since) : 0);

// Existing red-risk names: backend queue, phone queue, and legacy Home/list fixtures.
const RED_RISK_TYPES: readonly string[] = ['risk_red_transition', 'high_churn_risk', 'risk_red'];

/** Open alerts only: safety, then red risk, then other alerts; server order within each priority. */
export function openAlerts(items: ReadonlyArray<ActionQueueItem> | null | undefined): ActionQueueItem[] {
  const open = (items ?? []).filter((i) => i.dismissed_at === null);
  const ordinary = open.filter((i) => !isPinnedAlert(i));
  return [
    ...open.filter(isPinnedAlert),
    ...ordinary.filter((i) => RED_RISK_TYPES.includes(i.alert_type)),
    ...ordinary.filter((i) => !RED_RISK_TYPES.includes(i.alert_type)),
  ];
}

/**
 * `rows`: the active roster with each client's Needs you reason (needsYouReason), in the list's order.
 * `alerts`: the open alerts (null while unread, or when the read failed: no alert items then).
 * `blockedIds`: a blocked client's Reply is no action, so a waiting message never leads their row.
 * `waiting`: who was not answered, as `rows` had it (useWaiting).
 */
export function needsYouAreas(
  rows: ReadonlyArray<{ client: RosterClient; reason: LookupReason }>,
  unread: UnreadByClient,
  alerts: ReadonlyArray<ActionQueueItem> | null,
  blockedIds: ReadonlySet<string> = new Set(),
  waiting: WaitingByClient = {},
): NeedsAreas {
  const all = openAlerts(alerts);
  const safety = all.filter(isPinnedAlert);
  const others = all.filter((i) => !isPinnedAlert(i));
  const quiet: NeedsClientRow[] = [];
  const fresh: NeedsClientRow[] = [];
  const routine: NeedsClientRow[] = [];
  for (const { client, reason } of rows) {
    if (reason.action === 'nudge') quiet.push({ client, reason });
    else if (reason.action === 'hello') fresh.push({ client, reason });
    else if (reason.action === 'review') {
      // ND-9 (GOAL N2): the drawn Routine row leads with Reply when a message waits; the check-ins become its tag.
      const messages = unread[client.id] ?? 0;
      const lead: LookupReason | null = messages > 0 && !blockedIds.has(client.id)
        ? { text: plural(messages, 'new message', 'new messages'), action: 'reply', ok: false }
        : waiting[client.id] ? notAnswered(waiting[client.id]) : null;
      routine.push(lead ? { client, reason: lead, also: `Also ${reason.text}` } : { client, reason });
    } else if (reason.action === 'reply') routine.push({ client, reason });
  }
  // GOAL N1: Gone quiet reads longest quiet first (8, 6, then 4 days); the sort is stable for equal days.
  quiet.sort((a, b) => (a.client.activity?.lastActiveOn ?? '').localeCompare(b.client.activity?.lastActiveOn ?? ''));
  routine.sort((a, b) => waitedSince(a) - waitedSince(b)); // stable: the rows without a time keep their order, first
  const clientsIn = (...more: NeedsClientRow[][]) => new Set([...all.map((i) => i.client_id), ...more.flat().map((r) => r.client.id)]).size;
  return {
    safety, alerts: others, quiet, fresh, routine,
    attention: clientsIn(quiet, fresh), routineCount: routine.length, total: clientsIn(quiet, fresh, routine),
  };
}

/** What a client's most urgent open alert says on their own row of Clients: a safety alert never its message. Null: none is open. */
export function alertLine(alerts: ReadonlyArray<ActionQueueItem> | null, clientId: string): string | null {
  const first = openAlerts(alerts).find((i) => i.client_id === clientId);
  return first ? (isPinnedAlert(first) ? 'Safety alert' : alertLeadText(first)) : null;
}

export type NeedsLead =
  | { kind: 'safety'; name: string }
  | { kind: 'alert'; name: string; text: string }
  | { kind: 'client'; row: NeedsClientRow };

/**
 * The Home lead's words for an alert (GOAL H4 "Hana Kim · Crossed into the red risk band"): the server's message
 * without the client's name already beside it and without a trailing "(82%)." figure; otherwise the message as sent.
 */
export function alertLeadText(i: Pick<ActionQueueItem, 'client_name' | 'message'>): string {
  let t = i.message.trim();
  const name = i.client_name.trim();
  if (name && t.toLowerCase().startsWith(`${name.toLowerCase()} `)) t = t.slice(name.length + 1);
  t = t.replace(/\s*\([^()]*\)\.?$/, '').replace(/\.$/, '').trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : i.message;
}

/** The Home card's lead: the list's first row (Attention before Routine). */
export function needsLead(a: NeedsAreas): NeedsLead | null {
  if (a.safety[0]) return { kind: 'safety', name: a.safety[0].client_name };
  if (a.alerts[0]) return { kind: 'alert', name: a.alerts[0].client_name, text: alertLeadText(a.alerts[0]) };
  const row = a.quiet[0] ?? a.fresh[0] ?? a.routine[0];
  return row ? { kind: 'client', row } : null;
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** An alert's time (GOAL N1): "Today, 7:10 am", "Yesterday", "Wed, Oct 21". Empty for a bad date. */
export function alertWhen(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '';
  const days = Math.round((startOfDay(now) - startOfDay(d)) / 86_400_000);
  if (days <= 0) {
    const h = d.getHours();
    return `Today, ${h % 12 === 0 ? 12 : h % 12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
  }
  if (days === 1) return 'Yesterday';
  return dateText(d, 'shortDay');
}

/** A safety alert's time (GOAL N1 "Sent 2 h ago"): minutes, then hours, then the day. */
export function sentAgo(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '';
  const min = Math.max(0, Math.floor((now.getTime() - d.getTime()) / 60_000));
  if (min < 60) return `Sent ${Math.max(1, min)} min ago`;
  if (min < 24 * 60) return `Sent ${Math.floor(min / 60)} h ago`;
  const when = alertWhen(iso, now);
  return `Sent ${when === 'Yesterday' ? 'yesterday' : when}`;
}
