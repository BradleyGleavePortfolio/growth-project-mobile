/**
 * DM-PARITY-KIT-PROPS-M (owner 203-D67, #ALM-E56): the chat-key registry that lets the four 1:1 chats share the space
 * chat's outbox and photo queue. A chat key with no prefix is a space (its cohort id) and goes the space's way, as
 * before; `dm:<threadId>` (a client-to-client or coach community DM) and `cc:<conversationId>` (the coaching chat) go to
 * the transport their chat registers, with the chat id alone. A 1:1 key whose transport is not registered is never sent
 * the space's way: it waits until the transport registers. The transports (their routes) come with the 1:1 rows.
 */
import { communityErrorCode } from '../../../../api/communitySafetyApi';
import type { SpacePublisher } from '../spaceChatApi';
import type { SpacePhotoLink } from '../spaceChatPhotoApi';

export type ChatPrefix = 'dm' | 'cc';

/** What a refused send said: its HTTP status, the server's code and its message (when the server gave them). */
export interface ChatRefusal { status?: number; code?: string; message?: string }

/** One 1:1 chat kind's way to the server. `send` is required; the rest are used where the chat has them. */
export interface ChatTransport {
  /** Sends one text as the publisher it was queued under, with its Idempotency-Key; resolves to the server's id. */
  send(chatId: string, body: string, idempotencyKey: string, parentMessageId: string | undefined, by: SpacePublisher): Promise<{ id: string }>;
  /** A send refused with 403 / 404 (the chat is closed to this person), with the refusal's code and message. */
  onRefused?(key: string, refusal: ChatRefusal): void;
  /** The chat's list should read again (a text or a photo was taken). */
  reread?(key: string): void;
  /** A photo's upload link (call 1 of 3). Without it a 1:1 photo is Not sent. */
  issueUploadLink?(chatId: string, sizeBytes: number, by: SpacePublisher): Promise<SpacePhotoLink>;
  /** The photo message (call 3 of 3), with its Idempotency-Key; resolves to the server's id. */
  createPhoto?(chatId: string, photo: { key: string; width: number; height: number }, idempotencyKey: string, by: SpacePublisher): Promise<{ id: string }>;
}

export interface ChatRoute { prefix: ChatPrefix; chatId: string; transport?: ChatTransport }

const KEY = /^(dm|cc):(.+)$/;
const transports = new Map<ChatPrefix, ChatTransport>();
const listeners = new Set<() => void>();

/** The chat key of a 1:1 chat. */
export const chatKey = (prefix: ChatPrefix, chatId: string): string => `${prefix}:${chatId}`;

/** Where a chat key goes: null for a space (no prefix), else its prefix, chat id and registered transport (if any). */
export function chatRoute(key: string): ChatRoute | null {
  const m = KEY.exec(key);
  if (!m) return null;
  const prefix = m[1] as ChatPrefix;
  return { prefix, chatId: m[2], transport: transports.get(prefix) };
}

/** A 1:1 chat kind's transport; returns its unregister (which leaves a newer transport for the prefix in place). */
export function registerChatTransport(prefix: ChatPrefix, transport: ChatTransport): () => void {
  transports.set(prefix, transport);
  listeners.forEach((fn) => fn());
  return () => {
    if (transports.get(prefix) === transport) transports.delete(prefix);
  };
}

/** Hears every registration (the outbox sends what waited for it). */
export function onChatTransport(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** The status, code and message of a refused request (the error, or the response its cause chain carries). */
export function refusalOf(err: unknown): ChatRefusal {
  let status: number | undefined;
  let message: string | undefined;
  let cur: unknown = err;
  for (let i = 0; i < 4 && cur && typeof cur === 'object'; i += 1) {
    const e = cur as { status?: unknown; response?: { status?: unknown; data?: { message?: unknown } }; cause?: unknown };
    if (status === undefined && typeof e.status === 'number' && e.status > 0) status = e.status;
    if (e.response) {
      if (status === undefined && typeof e.response.status === 'number') status = e.response.status;
      if (typeof e.response.data?.message === 'string') message = e.response.data.message;
      break;
    }
    cur = e.cause;
  }
  return { status, code: communityErrorCode(err), message };
}
