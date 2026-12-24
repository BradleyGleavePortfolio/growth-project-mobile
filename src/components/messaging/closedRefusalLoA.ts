/**
 * BLOCK-ALL-M: which failed requests mean "this conversation is closed to me". Pure (no React Native), so the query
 * client's retry rule reads it too: a closed answer is final, never retried (FX-872: no box while a refusal retries).
 */

import { authEvents } from '../../utils/authEvents';

/** Backend answers that mean "closed to you" (messaging-errors.ts, community-safety, community.service, posts). The
 * query cache saves an error's own `code` only when it is one of these or another value a reader compares it with. */
export const CLOSED_CODES: ReadonlySet<string> = new Set([
  'messaging.blocked', // edit / pin / react with a block on either side
  'community.dm.blocked_by_you', // a DM to someone I blocked
  'community.dm.blocked_by_them', // a DM with someone who blocked me (#169-5, b#1145)
  'community.dm.not_found', // a DM with a member who is not there (left, banned, never joined)
  'community.workspace.no_access', // banned, or no longer a member
  'community.cohort.no_access',
  'community.post.not_found', // the Hall or a post the viewer can no longer open (a ban reads as not found)
  'community.challenge.not_found', // a challenge's notes after a ban or a block
]);
/** The coaching send refusal carries no code, only this text (backend messaging.service sendAsCoach / sendAsClient). */
export const COACHING_BLOCKED = 'Messages cannot be sent to blocked users';

type ErrLike = {
  status?: number;
  code?: unknown;
  userMessage?: unknown;
  cause?: unknown;
  response?: { status?: number; data?: { code?: unknown; error?: unknown; message?: unknown } };
};

/** True when a failed request means this conversation is closed to the viewer (axios errors, MessagingApiError, and
 * CommunityApiError, which keeps the axios error as `cause`). */
export function isClosedRefusal(err: unknown, depth = 0): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as ErrLike;
  if (depth < 2 && e.cause && isClosedRefusal(e.cause, depth + 1)) return true;
  const data = e.response?.data;
  const code = typeof data?.code === 'string' ? data.code : e.code;
  if (typeof code === 'string' && CLOSED_CODES.has(code)) return true;
  const status = e.response?.status ?? e.status;
  return status === 403 && (data?.error === 'BLOCKED' || data?.message === COACHING_BLOCKED || e.userMessage === COACHING_BLOCKED);
}

/** b#1141 CONTRACT 6370968268: a coaching thread read answers `200 []` with `x-conversation-closed` (`blocked_by_you` or
 * `blocked_by_them`) while either person blocks; no header means open. The value is BLOCK-TELL's (m#877) to word. */
export function closedByHeader(res: unknown): boolean {
  const h = (res as { headers?: { get?: (n: string) => unknown; [k: string]: unknown } } | null)?.headers;
  if (!h) return false;
  return !!(typeof h.get === 'function' ? h.get('x-conversation-closed') : h['x-conversation-closed']);
}

/** Refusals this session already got, by the other person's id: leaving and coming back keeps the chat closed. Cleared
 * when I unblock that person or the server's own row says open again (FX-872, Opus B4).
 *
 * BLOCK-MY-COACH-M-2: refusals and reads stand in one order. "Open" ends a refusal only when it was asked for after that
 * refusal: a read asked for before it can land later, and a chat must never open by it. */
let order = 0;
const refusedWith = new Map<string, number>();
const listeners = new Set<() => void>();

export const closedRefusals = {
  /** The place of a read in the order: take it before the read is asked for. */
  next: () => ++order,
  /** `openAt`: the place of a read that said open; only a refusal after it counts. */
  has: (userId: string | null | undefined, openAt = 0) => !!userId && (refusedWith.get(userId) ?? 0) > openAt,
  /** Returns the place of this refusal. */
  add(userId: string | null | undefined): number {
    const at = order; // BREAK A: a refusal takes no place of its own
    if (userId) {
      refusedWith.set(userId, at);
      listeners.forEach((l) => l());
    }
    return at;
  },
  clear(userId: string | null | undefined, openAt = order) {
    if (!userId || (refusedWith.get(userId) ?? Infinity) > openAt) return;
    refusedWith.delete(userId);
    listeners.forEach((l) => l());
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },
  /** Sign-out: the next person on this phone starts with none. */
  clearAll() {
    if (refusedWith.size === 0) return;
    refusedWith.clear();
    listeners.forEach((l) => l());
  },
};
// Optional calls: some suites replace authEvents with a partial stub.
authEvents?.on?.('logout', () => closedRefusals.clearAll());
