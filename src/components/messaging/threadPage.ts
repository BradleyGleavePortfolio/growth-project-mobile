/**
 * What a one-to-one chat keeps when the newest page is read again (both chats). The server answers with the newest
 * THREAD_PAGE messages this reader may see, so a page that is not full is the whole chat. In what a page covers the
 * server's answer counts: what it no longer sends is gone, an edited message shows its new words.
 */
export const THREAD_PAGE = 100;

interface Row {
  id: string;
  sender_role: 'coach' | 'client';
  created_at: string;
  pending?: boolean;
}
const at = (m: Row) => new Date(m.created_at).getTime();

/** One row per message, the incoming one where both have it, oldest first. */
export function mergeById<M extends Row>(existing: M[], incoming: M[]): M[] {
  const map = new Map<string, M>();
  existing.forEach((m) => map.set(m.id, m));
  incoming.forEach((m) => map.set(m.id, m));
  return Array.from(map.values()).sort((a, b) => at(a) - at(b));
}

/**
 * Whether a page and what is there meet: its oldest message is on the page already. Any other shared message is not
 * enough: the reader's own, just sent, can be in both with a hundred unread ones between it and the rest.
 */
const joins = (there: Row[], page: Row[]) => page.length >= THREAD_PAGE && there.some((m) => m.id === page[0].id);

/**
 * The chat after the newest page was read. Older messages stay if the page joins them; one of the same millisecond as
 * the page's oldest counts as older. If it does not join, the page stands alone: no gap that Load older would step over.
 * `asked` is what was there when the read began: a message that came after that, newer than the page, stays too.
 */
export function withNewestPage<M extends Row>(there: M[], page: M[], asked: M[]): M[] {
  const [answered, known] = [new Set(page.map((m) => m.id)), new Set(asked.map((m) => m.id))];
  const [joined, oldest, newest] = [joins(there, page), page.length ? at(page[0]) : 0, page.length ? at(page[page.length - 1]) : 0];
  const stay = there.filter((m) => !m.pending && !answered.has(m.id) && ((joined && at(m) <= oldest) || (!known.has(m.id) && at(m) >= newest)));
  return mergeById(stay, page);
}

/**
 * The server's answer to a pin, an unpin, an edit or a delete goes into its row, also one the newest page no longer
 * covers. Only what these change: that answer comes without the words of the quote and without the card.
 */
export function withAnswer<M extends Row & { body: string; v2?: { deleted: boolean; edited_at: string | null; pinned_at: string | null } }>(there: M[], answer: M): M[] {
  const now = answer.v2;
  if (!now) return there;
  return there.map((m) => (m.id === answer.id && m.v2
    ? { ...m, body: answer.body, v2: { ...m.v2, deleted: now.deleted, edited_at: now.edited_at, pinned_at: now.pinned_at } }
    : m));
}

/** Whether Load older has something to bring after that read; `before` is the answer until then. */
export const olderAfter = (before: boolean, there: Row[], page: Row[]) => page.length >= THREAD_PAGE && (before || !joins(there, page));

/** What the phone keeps for the next start: the newest page and what still waits to be sent. */
export function forNextStart<M extends Row>(rows: M[]): M[] {
  const old = new Set(rows.filter((m) => !m.pending).slice(0, -THREAD_PAGE));
  return rows.filter((m) => !old.has(m));
}

/** The newest message from the other side, or null. */
export const newestFrom = (rows: Row[], side: Row['sender_role']): string | null =>
  [...rows].reverse().find((m) => m.sender_role === side && !m.pending)?.id ?? null;
