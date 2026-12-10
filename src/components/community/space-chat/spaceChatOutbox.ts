/**
 * FX-871 (agent 169; Sol B4 and Opus B4 on m#871): the space chat outbox. Texts the viewer sent stay here until the
 * server list carries them: sending, waiting (written offline), failed (Try again reuses the same Idempotency-Key,
 * Delete drops it) or sent (the server took it; it stays, with no Delete, until the list carries it). The rows are
 * kept on the device per signed-in user (cacheStorage, so a sign-out wipes them), and the outbox runs from the first
 * space chat or Community Home of the session until sign-out: back online, waiting rows go out one at a time, oldest
 * first, whichever page is open. After an app restart they go out once the outbox starts again.
 * A refusal keeps only its class on the row, never the error (FR-871R6, m#871 Sol B871-2 / Opus B3): `rejected` (422
 * community.content.rejected: the composer takes the text back to rephrase) or `closed` (403 / 404: the page closes).
 * SPACE-REPLIES-OFF-CHAT-M (b#1275 CONTRACT 7360258456 item 3): `replies_off` (403 community.space.replies_off: a reply
 * to a space whose Replies in threads went off). The space stays open; like `rejected`, it is never sent again.
 * SC-M3 (agent 184): a reply keeps the message it answers (`reply`: its id and the quote drawn until the list has it).
 * FR-909 (LS-909 B1, LO-909 B1): once that message goes (removed, deleted, its author blocked, the space closed) the
 * row keeps only its id: the quoted words leave the row and the device (`forget`).
 * FIX-938 (LS-938 B3): a text goes out only as the account that queued it. The outbox pins that account's credential
 * subject when it starts for a user, and every send carries its publisher: the binding of its sign-in (subject and auth
 * epoch, services/accountBinding.ts) and the session generation it was read at (services/sessionFence.ts). The request
 * interceptor checks both against the credential it reads (services/api.ts), as a voice note's hops do.
 * DM-PARITY-KIT-PROPS-M (owner 203-D67): a row's `cohortId` is a chat key (one-to-one/chatTransports.ts). A key with no
 * prefix is a space and is sent as above; a `dm:` / `cc:` key goes to the transport its chat registered, with the chat id
 * alone, and waits (never the space's way) until that transport is registered.
 * COMMUNITY-MENTIONS-M (#ALM-E88): a space row keeps the places its text names (`mentions`, UTF-16 units on the trimmed
 * body) across a reload, and sends them only to spaceChatApi.send and only with communitySpaceMentions on; a dm: / cc:
 * key keeps none and its transport gets today's five arguments. A malformed kept value goes; the row stays.
 */
import { useMemo, useSyncExternalStore } from 'react';
import { Alert } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { cacheStorage } from '../../../storage/mmkv';
import { authEvents } from '../../../utils/authEvents';
import { registerSignOutQueue } from '../../../services/signOutQueues';
import { generateIdempotencyKey } from '../../../utils/idempotency';
import { isEffectivelyOnline } from '../../../hooks/useNetworkStatus';
import { describeCommunityFailure } from '../../../api/communityErrors';
import { CONTENT_REJECTED_CODE, communityErrorCode } from '../../../api/communitySafetyApi';
import { bindingIsCurrent, captureAccountBinding, isAccountChangedError } from '../../../services/accountBinding';
import { sessionGeneration, sessionWritesSettled } from '../../../services/sessionFence';
import { crisisFlagInError, crisisLineOwner, crisisLineReaches, showCrisisLineFor, withCrisisLine } from '../../../lib/communityCrisisLine';
import { isNoAccess, spaceChatApi, type SpacePublisher } from './spaceChatApi';
import type { ReplyTarget } from '../../messaging/ReplyComposer';
import { chatRoute, onChatTransport, refusalOf, type ChatRefusal } from './one-to-one/chatTransports';
import { cleanSent, type SentMention } from './mentions';
import { featureFlags } from '../../../config/featureFlags';

/** SC-M3: what a reply answers. FR-909: its author and time, so a block or a removal finds it; `gone` once it went. */
export interface SpaceReplyTarget extends ReplyTarget { authorId?: string; at?: string; gone?: boolean }

export type PendingState = 'sending' | 'waiting' | 'failed' | 'sent';
/** Why the server refused a send: its words (422 content rejected), the person is no longer let in (403 / 404), or a
 *  reply to a space that takes no replies now (403 community.space.replies_off). */
export type Refusal = 'rejected' | 'closed' | 'replies_off';
export interface PendingRow {
  localId: string; key: string; cohortId: string; body: string; createdAt: string; state: PendingState; serverId?: string;
  reason?: Refusal;
  /** SC-M3: the message this text answers, with the quote the row shows until the server list carries it. */
  reply?: SpaceReplyTarget;
  /** COMMUNITY-MENTIONS-M: the people this space text names and where (a space key only, at least one). */
  mentions?: SentMention[];
}

export const SPACE_OUTBOX_PREFIX = 'space_outbox_';
let uid: string | null = null;
let rows: PendingRow[] = [];
let online = false;
// Each sign-in (and sign-out) starts a new generation; a send still out for an earlier one never touches the rows.
let gen = 0;
let running = -1;
let flushing: Promise<void> = Promise.resolve();
let loaded: Promise<void> = Promise.resolve();
// FIX-938 B3: the account this generation's texts were queued by (its credential subject, pinned once) and the publisher
// of its current sign-in. Another account's credential never binds; a new sign-in of the same account does.
let account: string | null = null;
let bound: SpacePublisher | null = null;
let stopNet: (() => void) | null = null;
const subs = new Set<() => void>();
const onSent = new Set<(cohortId: string) => void>();
const onRefused = new Set<(cohortId: string, refusal: ChatRefusal) => void>();
// CRISIS-TEXT-SPACE-M (R5): the local ids of refused rows whose one alert already showed with the 911 / 988 line, so the
// box shows none. In memory only (never on a row, saved, logged or sent); an id leaves with its row (set) or at a rebind.
const told = new Set<string>();
/** The approved words for a text refused for its words: the thread's and the DMs' (communityErrors, by code). */
export const REJECTED_WORDS = describeCommunityFailure({ response: { status: 422, data: { code: CONTENT_REJECTED_CODE } } }, 'send_message');
/** SPACE-REPLIES-OFF-CHAT-M: the server's code for a reply to a space whose Replies in threads is off (b#1275). */
export const REPLIES_OFF_CODE = 'community.space.replies_off';
/** SROC-W1 (operator wording, #203-E15; the owner's look is owed): under such a reply's Not sent. */
export const REPLIES_OFF_LINE = 'Replies are off in this space.';
const refusal = (err: unknown): Refusal | undefined => {
  const code = communityErrorCode(err);
  return code === CONTENT_REJECTED_CODE ? 'rejected' : code === REPLIES_OFF_CODE ? 'replies_off' : isNoAccess(err) ? 'closed' : undefined;
};

function set(next: PendingRow[]): void {
  rows = next;
  told.forEach((id) => { if (!rows.some((r) => r.localId === id && r.reason === 'rejected')) told.delete(id); });
  if (uid) {
    const k = `${SPACE_OUTBOX_PREFIX}${uid}`;
    const keep = rows.filter((r) => r.state !== 'sent');
    void Promise.resolve()
      .then(() => (keep.length ? cacheStorage.set(k, JSON.stringify(keep)) : cacheStorage.delete(k)))
      .catch(() => undefined);
  }
  subs.forEach((fn) => fn());
}
const patch = (localId: string, change: Partial<PendingRow>) =>
  set(rows.map((r) => (r.localId === localId ? { ...r, ...change } : r)));

/** The sign-in a text of generation `g` goes out under: the pinned account's, or none (nothing is sent). */
async function publisher(g: number): Promise<SpacePublisher | null> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (bound && bindingIsCurrent(bound.binding) && bound.session === sessionGeneration()) return bound;
    await sessionWritesSettled();
    const session = sessionGeneration();
    const binding = await captureAccountBinding();
    if (gen !== g) return null;
    if (!binding || session !== sessionGeneration()) continue;
    account ??= binding.subject;
    if (binding.subject !== account) return null;
    bound = { binding, session };
  }
  return bound && bindingIsCurrent(bound.binding) && bound.session === sessionGeneration() ? bound : null;
}

/** DM-PARITY-KIT-PROPS-M: a space key always; a 1:1 key once its chat's transport is registered. */
const sendable = (key: string): boolean => {
  const route = chatRoute(key);
  return !route || !!route.transport;
};

/** One send at a time, oldest first, so a space reads in the order the texts were written; resolves when it ends. */
function flush(): Promise<void> {
  if (running !== gen) flushing = drain();
  return flushing;
}
async function drain(): Promise<void> {
  if (running === gen || !online || !uid) return;
  const g = gen;
  running = g;
  try {
    for (;;) {
      const next = rows.filter((r) => r.state === 'waiting' && sendable(r.cohortId)).sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
      if (!next || !online || gen !== g) break;
      const route = chatRoute(next.cohortId);
      patch(next.localId, { state: 'sending' });
      const under = await publisher(g);
      if (gen !== g) break;
      if (!under) {
        patch(next.localId, { state: 'waiting' });
        break;
      }
      let owner: string | null = null; // CRISIS-TEXT-SPACE-M: who wrote it, read as the send starts
      try { owner = crisisLineOwner(); } catch { /* an unreadable user cache: no line, the queue as today */ }
      try {
        const sent = route?.transport
          ? await (route.transport.send as (...a: unknown[]) => Promise<{ id: string }>)(route.chatId, next.body, next.key, next.reply?.id, under, next.mentions)
          : await spaceChatApi.send(next.cohortId, next.body, next.key, next.reply?.id, under, featureFlags.communitySpaceMentions ? next.mentions : undefined);
        if (gen !== g) break;
        patch(next.localId, { state: 'sent', serverId: sent.id });
        onSent.forEach((fn) => fn(next.cohortId));
        route?.transport?.reread?.(next.cohortId);
      } catch (err) {
        if (gen !== g) break;
        // B3: its sign-in ended on the way (the send was called back, or never left): it goes again under the next
        // sign-in of the same account, with the same Idempotency-Key.
        if (!bindingIsCurrent(under.binding) || isAccountChangedError((err as { cause?: unknown })?.cause)) {
          bound = null;
          patch(next.localId, { state: 'waiting' });
          continue;
        }
        // Lost the connection on the way: it waits for the next reconnect; any answer from the server is a failure.
        const dropped = (err as { kind?: string })?.kind === 'network' && !online;
        const reason = dropped ? undefined : refusal(err);
        // CRISIS-TEXT-SPACE-M: a 422 the crisis check marked (b#1232). Refused for its words: its one alert now, the line
        // first, for the account that wrote it, before the row fails (the box then takes the words back with no second
        // alert). Any other marked 422 (only a photo's today): the line alone, as every other writer shows it.
        if (reason === 'rejected' && crisisFlagInError(err)) {
          if (crisisLineReaches(owner)) {
            told.add(next.localId);
            Alert.alert(REJECTED_WORDS.title, withCrisisLine(REJECTED_WORDS.message, err));
          }
        } else if (crisisFlagInError(err)) showCrisisLineFor((err as { cause?: { response?: { data?: unknown } } }).cause?.response?.data, owner);
        patch(next.localId, { state: dropped ? 'waiting' : 'failed', reason });
        // SC-M3: a reply's 404 can be its message gone (the server answers both alike): Not sent here, and the next
        // read of the list says whether the space closed.
        if (reason === 'closed' && !next.reply) {
          const why = refusalOf(err);
          onRefused.forEach((fn) => fn(next.cohortId, why));
          route?.transport?.onRefused?.(next.cohortId, why);
        }
      }
    }
  } finally {
    if (running === g) running = -1;
  }
}

export function setSpaceOutboxOnline(next: boolean): void {
  online = next;
  if (next) void flush();
}

function reset(): void {
  uid = null;
  gen += 1;
  account = null;
  bound = null;
  set([]);
  void Promise.resolve()
    .then(() => cacheStorage.getAllKeys())
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith(SPACE_OUTBOX_PREFIX)).map((k) => cacheStorage.delete(k))))
    .catch(() => undefined);
}
// Only a sign-out wipes the queue. 'login' is the same account re-reading its session (AddCoachCode, a house
// package, a plan renewal), so it keeps the queue (LO-938R2 B1); a real sign-in emits no name, and startSpaceOutbox
// rebinds to the new account and its own saved queue.
try {
  authEvents.on('logout', reset);
} catch {
  // A test double without named events; a real sign-out still wipes the cache store.
}

const valid = (r: Partial<PendingRow>): r is PendingRow =>
  typeof r?.localId === 'string' && typeof r.key === 'string' && typeof r.cohortId === 'string' &&
  typeof r.body === 'string' && typeof r.createdAt === 'string' &&
  (r.reply === undefined || (typeof r.reply?.id === 'string' && typeof r.reply.body === 'string' && typeof r.reply.authorLabel === 'string'));
const REFUSALS: readonly unknown[] = ['rejected', 'closed', 'replies_off'];
/** COMMUNITY-MENTIONS-M: a row keeps well-formed places on a space key only; anything else goes and the row stays. */
function withMentions<R extends { cohortId: string; mentions?: unknown }>(r: R, mentions: unknown): Omit<R, 'mentions'> & { mentions?: SentMention[] } {
  const { mentions: _old, ...rest } = r;
  const kept = cleanSent(mentions);
  return kept?.length ? { ...rest, mentions: kept } : rest;
}

/** Starts (or keeps) the outbox for the signed-in user: reads the kept rows and follows the connection. */
export function startSpaceOutbox(userId: string | null): void {
  if (!userId || uid === userId) return;
  uid = userId;
  gen += 1;
  const g = gen;
  account = null;
  bound = null;
  void publisher(g).catch(() => undefined);
  rows = [];
  told.clear();
  subs.forEach((fn) => fn());
  loaded = cacheStorage.getStringAsync(`${SPACE_OUTBOX_PREFIX}${userId}`).then((raw) => {
    if (gen !== g || !raw) return;
    const kept = (JSON.parse(raw) as Partial<PendingRow>[]).filter(valid)
      .map((r): PendingRow => (r.state === 'failed'
        ? { ...r, reason: REFUSALS.includes(r.reason) ? r.reason : undefined }
        : { ...r, state: 'waiting', serverId: undefined, reason: undefined }))
      .map((r): PendingRow => withMentions(r, r.mentions));
    set([...kept, ...rows.filter((r) => !kept.some((k) => k.localId === r.localId))]);
    void flush();
  }).catch(() => undefined);
  if (!stopNet) {
    stopNet = NetInfo.addEventListener((s) =>
      setSpaceOutboxOnline(isEffectivelyOnline({ isOnline: !!s.isConnected, isInternetReachable: s.isInternetReachable ?? null })));
  }
}

/**
 * FIX-942 (LO-942 B1, LS-942 B3): the sign-out confirm (services/signOutQueues) counts this account's
 * texts still only on this phone: waiting, failed (refused too) and on their way. It starts this account's outbox.
 */
async function spaceOutboxLength(userId: string): Promise<number> {
  startSpaceOutbox(userId);
  await loaded;
  return rows.filter((r) => r.state !== 'sent').length;
}
/** The sign-out's one try: every text the server has not refused goes again, oldest first, as this account. */
async function sendSpaceOutboxBeforeSignOut(userId: string): Promise<void> {
  await spaceOutboxLength(userId);
  set(rows.map((r) => (r.state === 'failed' && !r.reason ? { ...r, state: 'waiting' } : r)));
  const s = await NetInfo.fetch();
  online = isEffectivelyOnline({ isOnline: !!s.isConnected, isInternetReachable: s.isInternetReachable ?? null });
  await flush();
}
registerSignOutQueue('space-texts', { count: spaceOutboxLength, send: sendSpaceOutboxBeforeSignOut });
// DM-PARITY-KIT-PROPS-M: a 1:1 chat's transport registering sends what waited for it.
onChatTransport(() => { void flush(); });

export const spaceOutbox = {
  add(cohortId: string, body: string, reply?: SpaceReplyTarget, mentions?: readonly SentMention[]): void {
    const k = generateIdempotencyKey();
    const row: PendingRow = { localId: k, key: k, cohortId, body, createdAt: new Date().toISOString(), state: 'waiting', ...(reply ? { reply } : {}) };
    set([...rows, withMentions(row, mentions)]);
    void flush();
  },
  retry(localId: string): void {
    patch(localId, { state: 'waiting', reason: undefined });
    void flush();
  },
  /**
   * Only a row the server never took leaves (waiting, not sent). One on its way stays (its send cannot be called back),
   * and so does one the server took (FR-871R7, m#879 Sol B879-3: everyone sees it); the server row's Delete is the real one.
   */
  discard(localId: string): void {
    set(rows.filter((r) => r.localId !== localId || r.state === 'sending' || r.state === 'sent'));
  },
  /** FR-909: the rows whose answered message went keep its id only (no words in memory or on the device). */
  forget(gone: (r: PendingRow) => boolean): void {
    const hit = (r: PendingRow) => !!r.reply && !r.reply.gone && gone(r);
    if (rows.some(hit)) set(rows.map((r) => (hit(r) && r.reply ? { ...r, reply: { id: r.reply.id, body: '', authorLabel: '', gone: true } } : r)));
  },
  /** CRISIS-TEXT-SPACE-M (R5): this refused row's one alert already showed, with the line first (the box shows none). */
  refusalShown(localId: string): boolean {
    return told.has(localId);
  },
  /** A sent row leaves once the server list carries it. */
  settle(serverIds: Set<string>): void {
    if (rows.some((r) => r.serverId && serverIds.has(r.serverId))) set(rows.filter((r) => !(r.serverId && serverIds.has(r.serverId))));
  },
  onSent(fn: (cohortId: string) => void): () => void {
    onSent.add(fn);
    return () => { onSent.delete(fn); };
  },
  /**
   * A send the server refused with 403 / 404: the person is no longer let into that space (or that 1:1 chat). The
   * listener hears the chat key and the refusal's status, code and message (DM-PARITY-KIT-PROPS-M).
   */
  onRefused(fn: (cohortId: string, refusal: ChatRefusal) => void): () => void {
    onRefused.add(fn);
    return () => { onRefused.delete(fn); };
  },
};

const subscribe = (fn: () => void) => { subs.add(fn); return () => { subs.delete(fn); }; };
const snapshot = () => rows;

/** This space's outbox rows, in the order they were written. */
export function useSpaceOutbox(cohortId: string): PendingRow[] {
  const all = useSyncExternalStore(subscribe, snapshot, snapshot);
  return useMemo(() => all.filter((r) => r.cohortId === cohortId), [all, cohortId]);
}
