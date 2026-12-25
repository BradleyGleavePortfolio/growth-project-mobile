/**
 * What a one-to-one chat keeps when the newest page is read again (both chats). The server answers with the newest
 * THREAD_PAGE messages this reader may see, so a page that is not full is the whole chat. In what a page covers the
 * server's answer counts: what it no longer sends is gone, an edited message shows its new words.
 */
import type { ThreadPhotos } from './threadV2';

export const THREAD_PAGE = 100;

export interface Row {
  id: string;
  sender_role: 'coach' | 'client';
  created_at: string;
  pending?: boolean;
  v2?: { deleted?: boolean; photos?: ThreadPhotos };
}
const at = (m: Row) => new Date(m.created_at).getTime();

const withPhotos = <M extends Row>(m: M, photos: ThreadPhotos): M => ({ ...m, v2: { ...m.v2, photos } });
const LINK_ENDS_MS = 60_000;

/**
 * Every read brings another link for the same photo. The picture on the page keeps the one it has until a minute before
 * that runs out, so nothing flashes and nothing loads twice; one without a link takes the new one.
 */
export function withLinks<M extends Row>(was: M | undefined, now: M): M {
  const [old, fresh] = [was?.v2?.photos, now.v2?.photos];
  if (!old || !fresh || !(new Date(old.expiresAt).getTime() - Date.now() > LINK_ENDS_MS)) return now;
  const kept = fresh.items.map((p, i) => ({ ...p, url: old.items[i]?.url ?? p.url }));
  return withPhotos(now, { ...fresh, items: kept, expiresAt: old.items.some((p) => p.url) ? old.expiresAt : fresh.expiresAt });
}

/** The row without the links of its photos: without that one (it did not load), or without any, as the phone keeps it. The shape stays. */
export function withoutLink<M extends Row>(m: M, url?: string): M {
  const photos = m.v2?.photos;
  if (!photos) return m;
  return withPhotos(m, { ...photos, ...(url ? {} : { kept: true }), items: photos.items.map((p) => (url && p.url !== url ? p : { ...p, url: null })) });
}

/** A row whose photos were asked for again: their links, or that it was deleted. An edit or a delete made meanwhile stays. */
export function withPhotosOf<M extends Row>(m: M, answer: M): M {
  if (answer.v2?.deleted) return answer;
  return m.v2?.photos && answer.v2?.photos ? withLinks(m, withPhotos(m, answer.v2.photos)) : m;
}

/** One row per message, the incoming one where both have it, oldest first. */
export function mergeById<M extends Row>(existing: M[], incoming: M[]): M[] {
  const map = new Map<string, M>();
  existing.forEach((m) => map.set(m.id, m));
  incoming.forEach((m) => map.set(m.id, withLinks(map.get(m.id), m)));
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
  const had = new Map(there.map((m) => [m.id, m]));
  return mergeById(stay, page.map((m) => withLinks(had.get(m.id), m)));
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

/** What the phone keeps for the next start: the newest page and what still waits to be sent. No link to a photo is kept. */
export function forNextStart<M extends Row>(rows: M[]): M[] {
  const old = new Set(rows.filter((m) => !m.pending).slice(0, -THREAD_PAGE));
  return rows.filter((m) => !old.has(m)).map((m) => withoutLink(m));
}

/** The newest message from the other side, or null. */
export const newestFrom = (rows: Row[], side: Row['sender_role']): string | null =>
  [...rows].reverse().find((m) => m.sender_role === side && !m.pending)?.id ?? null;
