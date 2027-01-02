/**
 * threadV2 — pure helpers for the messaging v2 thread screens (flag
 * `messaging_core_v2`): bubble side from `sender_id` (the thread routes send
 * no `sender_role`; also right with the flag OFF), the v2 row fields, and the
 * long-press actions per the backend rules (edit and delete: author, inside
 * 48 hours, live message; edit needs text; pins are thread-shared). SHARE-B (featureFlags.shareSendV1): a row's
 * share card, drawn by both bubbles. CHAT-PHOTO-SEE-M: a row's photos, drawn by the Style B bubble. CHECKIN-BUTTON-M: a row
 * that asks for a check-in, for the button under its words in both bubbles.
 */
import { randomUUID } from 'expo-crypto';
import type { ActionMenuOption } from './ActionMenu';
import type { BubbleMessage } from './MessageBubble';
import { EDIT_WINDOW_MS, type InboxLastMessage, type ReplyPreview } from '../../api/messagingV2Api';
import { readShareCard, type ShareSnapshot } from '../../api/shareCardApi';
import { featureFlags } from '../../config/featureFlags';
import { PHOTO_WORD } from '../community/space-chat/SpaceReplyQuote';

export type SenderRole = 'coach' | 'client';

/**
 * One to three photos of a message (CHAT-PHOTO-BE: card_type 'photo'). A link is another one at every read and good until
 * `expiresAt`; null where there is none. `words`: the body is what the person wrote, else it only names the photos. `kept`:
 * from the phone's own copy, and no read has answered for it yet.
 */
export interface ThreadPhotos {
  items: { url: string | null; width: number; height: number }[];
  expiresAt: string;
  words: boolean;
  kept?: boolean;
  /** The phone's own files of a message this page sent: they stand until the server's pictures are `there` (useOwnPhotos). */
  own?: { uris: string[]; there: () => void };
}

export interface ThreadV2Fields {
  reply_to: ReplyPreview | null;
  deleted: boolean;
  edited_at: string | null;
  pinned_at: string | null;
  client_message_id: string | null;
  drafted?: boolean;
  card?: ShareSnapshot;
  photos?: ThreadPhotos;
  /** The message asks for a check-in (card_type 'check_in', with no switch). `ref`: the piece of the package that asks; null in one to many clients. */
  checkIn?: { ref: string | null };
}

export function resolveSenderRole(r: Record<string, unknown>, selfId: string | undefined, selfRole: SenderRole): SenderRole {
  const other: SenderRole = selfRole === 'coach' ? 'client' : 'coach';
  if (typeof r.sender_id === 'string' && r.sender_id && selfId) return r.sender_id === selfId ? selfRole : other;
  if (r.sender_role === 'coach' || r.sender_role === 'client') return r.sender_role;
  return other;
}

const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);

type Loose = Record<string, unknown> | null | undefined;
const isSize = (v: unknown): v is number => typeof v === 'number' && v > 0 && Number.isFinite(v);

/** The photos of a row's `card`; undefined for any other card and for a shape this build does not know: the body stands alone. */
function readPhotos(card: unknown): ThreadPhotos | undefined {
  const c = card as Loose;
  const said = (c?.card_type === 'photo' ? c.snapshot : null) as Loose;
  const list: unknown[] = Array.isArray(said?.photos) ? said.photos : [];
  const items = (list as Loose[]).flatMap((p) => (isSize(p?.width) && isSize(p.height) && (p.url === null || str(p.url))
    ? [{ url: str(p.url), width: p.width, height: p.height }] : []));
  if (!said || !list.length || list.length > 3 || items.length < list.length) return undefined;
  return { items, expiresAt: str(said.expires_at) ?? '', words: said.words !== false };
}

/** Whether a row's `card` asks for a check-in. Its snapshot is left alone: the message's own words say all, and what it holds may grow. */
function readCheckIn(card: unknown): ThreadV2Fields['checkIn'] {
  const c = card as Loose;
  return c?.card_type === 'check_in' ? { ref: str(c.ref_id) } : undefined;
}

export function readThreadV2Fields(r: Record<string, unknown>): ThreadV2Fields {
  const rt = r.reply_to && typeof r.reply_to === 'object' ? (r.reply_to as Record<string, unknown>) : null;
  const kinds = ['text', 'voice', 'deleted', 'unavailable'];
  const reply_to: ReplyPreview | null =
    rt && typeof rt.id === 'string' && typeof rt.kind === 'string' && kinds.includes(rt.kind)
      ? {
          id: rt.id,
          sender_id: str(rt.sender_id),
          kind: rt.kind as ReplyPreview['kind'],
          preview: typeof rt.preview === 'string' ? rt.preview : '',
          ...(rt.has_image === true ? { has_image: true } : {}),
        }
      : null;
  return {
    reply_to,
    deleted: r.deleted === true || !!str(r.deleted_at),
    edited_at: str(r.edited_at),
    pinned_at: str(r.pinned_at),
    client_message_id: str(r.client_message_id),
    drafted: r.ai_draft_id != null && !str(r.voice_url),
    card: featureFlags.shareSendV1 ? readShareCard(r.card) : undefined,
    photos: readPhotos(r.card),
    checkIn: readCheckIn(r.card),
  };
}

/** An inbox row's last line, coach and client inboxes: a card-only message (SHARE-B) has no preview, so it is named. */
export function inboxLine(m: InboxLastMessage): string {
  if (m.kind === 'deleted') return 'Message deleted';
  if (m.kind === 'voice') return 'Voice note';
  if (m.preview) return m.preview;
  if (m.has_image) return PHOTO_WORD; // DM-PARITY-CC-KINDS-M: a photo with no caption, as space chat names it
  return featureFlags.shareSendV1 && m.card_type === 'share' ? 'Shared a card' : 'Message';
}

/** Text shown inside a reply quote for each server quote kind. */
export function replyQuoteText(reply: ReplyPreview): string {
  if (reply.kind === 'deleted') return 'Message deleted';
  if (reply.kind === 'unavailable') return 'Message unavailable';
  if (reply.kind === 'voice') return reply.preview || 'Voice note';
  return reply.preview || (reply.has_image ? PHOTO_WORD : 'Message');
}

type LocalParent = { id: string; body: string; sender_role: SenderRole } | null | undefined;

/** Bubble fields for a row: the server quote wins over the local lookup. */
export function bubbleV2Fields(v2: ThreadV2Fields | undefined, clientUserId: string | undefined, local: LocalParent): Pick<BubbleMessage, 'parent' | 'deleted' | 'edited' | 'pinned' | 'drafted' | 'card' | 'photos' | 'checkIn'> {
  const q = v2?.reply_to;
  const parent = q
    ? { id: q.id, body: replyQuoteText(q), sender_role: (q.sender_id && q.sender_id === clientUserId ? 'client' : 'coach') as SenderRole }
    : local
      ? { id: local.id, body: local.body, sender_role: local.sender_role }
      : null;
  return { parent, deleted: v2?.deleted, edited: !!v2?.edited_at, pinned: !!v2?.pinned_at, drafted: v2?.drafted, card: v2?.card, photos: v2?.photos, checkIn: v2?.checkIn };
}

export function withinEditWindow(createdAt: string, now: number = Date.now()): boolean {
  const t = new Date(createdAt).getTime();
  return Number.isFinite(t) && now - t < EDIT_WINDOW_MS;
}

export function newClientMessageId(): string {
  return randomUUID();
}

export interface MessageActionInput {
  isMine: boolean;
  pending: boolean;
  deleted: boolean;
  hasText: boolean;
  pinned: boolean;
  createdAt: string;
  /** Unsent, and it can be taken out of the line (a message with photos). */
  removable?: boolean;
  /** Unsent for good: it was written for an earlier coach (UNSENT-STAYS). */
  stays?: boolean;
  now?: number;
}

const OPT: Record<string, ActionMenuOption> = {
  retry: { key: 'retry', label: 'Send again', icon: 'refresh' },
  reply: { key: 'reply', label: 'Reply', icon: 'return-up-back-outline' },
  copy: { key: 'copy', label: 'Copy', icon: 'copy-outline' },
  edit: { key: 'edit', label: 'Edit', icon: 'create-outline' },
  pin: { key: 'pin', label: 'Pin', icon: 'pin' },
  unpin: { key: 'unpin', label: 'Unpin', icon: 'pin-outline' },
  remove: { key: 'remove', label: 'Delete', icon: 'trash-outline', destructive: true },
  delete: { key: 'delete', label: 'Delete for everyone', icon: 'trash-outline', destructive: true },
  report: { key: 'report', label: 'Report Message', icon: 'flag-outline', destructive: true },
};

export function messageActionOptions(m: MessageActionInput): ActionMenuOption[] {
  // An unsent message can only be sent again (same key: never a duplicate), copied (a card has no text) or taken out.
  if (m.pending) return [...(m.stays ? [] : [OPT.retry]), ...(m.hasText ? [OPT.copy] : []), ...(m.removable ? [OPT.remove] : [])];
  if (m.deleted) return m.isMine ? [] : [OPT.report];
  const own = m.isMine && withinEditWindow(m.createdAt, m.now);
  const keys = ['reply', m.hasText && 'copy', own && m.hasText && 'edit', m.pinned ? 'unpin' : 'pin', own && 'delete', !m.isMine && 'report'];
  return keys.filter((k): k is string => !!k).map((k) => OPT[k]);
}
