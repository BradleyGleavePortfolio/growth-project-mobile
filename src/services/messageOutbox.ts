/**
 * The Style B outbox (C3B-THREAD-R1, featureFlags.c3StyleB): the one ordered, keyed dispatcher for the client's coach
 * thread. Every Style B send goes through it: a fresh send, a tap on a failed bubble or its status line, long-press
 * Send again, and the automatic send when the app opens, the signal returns or the app comes back to the foreground
 * (useMessageOutboxDrain, mounted by ClientNavigator, so it runs whether or not the thread is open).
 *
 * - Each message gets its client_message_id when it is written and keeps it, so every send and replay is one the
 *   server dedupes (POST /messages, messaging.service insertThreadMessage; the same route with v2 on or off).
 * - One message at a time, in the order written. One that fails stops the ones after it until the client taps it;
 *   a send made during a drain queues behind it. A refusal that can never be accepted does not hold the rest (refusal).
 * - Saved per user as messages_thread_outbox_<id> in AsyncStorage: it survives leaving the thread and closing the app.
 *   Sign-out handles it like the food and workout queues (authActions SESSION-KEEP-130): one bounded try to send, the
 *   confirm names what is still unsent, then sign-out removes it, saved and in memory. Nothing waits across accounts.
 * - SHARE-B: Send to {coach} puts a share card in the same line (sendCardViaOutbox): offline it waits in the thread and
 *   sends on reconnect like a message, in either thread style, so the outbox also runs with shareSendV1 (outboxOn).
 *   A card has no text, so a refused one simply leaves.
 * - CHAT-PHOTO-LINE-M: a message can carry one to three photos (sendPhotosViaOutbox). The line saves the names of their
 *   files (services/chatPhotos), uploads each, then sends the one message under its one key. When a message leaves the
 *   line, its files go with it.
 * - An upload or a send, a text's too, that got no answer because the app went to the back is no failure: it asks for no
 *   tap and goes again by itself, under the same key.
 * - UNSENT-STAYS: each message keeps the coach it was written for (`to`). Before each send the server is asked who the coach
 *   is; for another one it is never sent. It stays, `away`, until the client deletes it, and holds nothing.
 */
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { MessagingApiError, messagingV2Api, toMessagingError, type SentPhoto, type ThreadMessage } from '../api/messagingV2Api';
import type { ShareSnapshot } from '../api/shareCardApi';
import { newClientMessageId } from '../components/messaging/threadV2';
import { featureFlags } from '../config/featureFlags';
import { isEffectivelyOnline } from '../hooks/useNetworkStatus';
import { patchUserCache, readUserCacheSync } from '../lib/userCache';
import { nameOrNull, YOUR_COACH } from '../utils/userName';
import api from './api';
import { drop, forgetUploads, letGo, stopUploads, sweep, upload, UPLOAD_PAUSED, type ChatPhoto } from './chatPhotos';

/** `name` is missing while the phone has not heard it, or the coach has none. */
export interface OutboxCoach { id: string; name?: string }

export interface OutboxItem {
  key: string;
  body: string;
  replyToId: string | null;
  createdAt: string;
  /** Not sent while online, or refused: it waits for a tap and holds the ones after it. */
  failed?: boolean;
  /** Can never be accepted as written: it holds nothing, and a tap takes its text back to the composer. */
  refused?: boolean;
  /** A share card (SHARE-B), sent alone: body is ''. */
  card?: ShareSnapshot;
  /** One to three photos kept on this phone (services/chatPhotos), sent with the words; without words body is ''. */
  photos?: ChatPhoto[];
  /** The coach it was written for. */
  to?: OutboxCoach;
  /** The client has another coach now: it never goes, and only the client takes it away. */
  away?: boolean;
}

export type OutboxEvent =
  | { type: 'sent'; row: ThreadMessage }
  /** A 2xx this build cannot read: the server has the message, so reload the thread. */
  | { type: 'taken' }
  | { type: 'stopped'; error: MessagingApiError; manual: boolean };

type Listener = (items: OutboxItem[], event?: OutboxEvent) => void;

export const OUTBOX_KEY_PREFIX = 'messages_thread_outbox_';
const storageKey = (uid: string) => `${OUTBOX_KEY_PREFIX}${uid}`;
/** The coach this phone last heard of, for the name of one written with no signal. Sign-out removes it. */
export const COACH_KEY_PREFIX = 'messages_thread_coach_';

let owner: string | null = null;
let items: OutboxItem[] = [];
let heard: OutboxCoach | null = null;
let ready: Promise<void> | null = null;
let running: Promise<void> | null = null;
let rerun: { uid: string; manual: boolean } | null = null;
let sending: string | null = null;
/** The message itself is out, not its photos alone: it cannot be taken back. */
let out: string | null = null;
const listeners = new Set<Listener>();

/** No answer, a server fault or a rate limit: the message may still go; anything else is a refusal. */
export const isTransient = (e: MessagingApiError) => e.kind === 'network' || e.status >= 500 || e.status === 429;

/**
 * A refused send (backend src/messaging send path). 'retry': it can still go as written, so it keeps its place and holds
 * the rest (no answer, 5xx, 429, 408, 401, 403 blocked, 409 NO_COACH_ASSIGNED). 'unquote': the quoted message was deleted
 * (409 messaging.reply_target_unavailable), so it goes at once without it. 'permanent': any other 4xx (400, 404, 409 key reused,
 * 422 a photo that can never go). An upload that ran out or was used (NEW_LINKS) can go with new links: 'retry'.
 */
const NEW_LINKS = ['messaging.photo.key_invalid', 'messaging.photo.key_used', 'messaging.photo.missing'];
export function refusal(e: MessagingApiError): 'retry' | 'unquote' | 'permanent' {
  if (e.code === 'messaging.reply_target_unavailable') return 'unquote';
  const retry = e.kind === 'network' || e.status >= 500 || [401, 403, 408, 429].includes(e.status) || e.code === 'NO_COACH_ASSIGNED' || NEW_LINKS.includes(e.code ?? '');
  return retry ? 'retry' : 'permanent';
}

const names = (list: OutboxItem[]) => list.flatMap((i) => (i.photos ?? []).map((p) => p.name));

function commit(uid: string, next: OutboxItem[], event?: OutboxEvent): void {
  if (owner !== uid) return;
  const gone = names(items.filter((i) => !next.some((n) => n.key === i.key)));
  items = next;
  // The files go once the line is saved without them: an app closed in between never finds a message with no photo.
  void AsyncStorage.setItem(storageKey(uid), JSON.stringify(next)).then(() => drop(uid, gone), () => undefined);
  listeners.forEach((l) => l(items, event));
}

/** The message on its way right now, or null; the listeners hear of it like of every change of the line. */
export const sendingKey = (uid: string): string | null => (owner === uid ? sending : null);

function parseCoach(raw: string | null): OutboxCoach | null {
  try {
    const coach: unknown = raw ? JSON.parse(raw) : null;
    return typeof (coach as OutboxCoach | null)?.id === 'string' ? (coach as OutboxCoach) : null;
  } catch {
    return null;
  }
}

/** The coach a message written now is for, when the page does not say: a coach joined since the last one was heard of counts. */
function writtenFor(uid: string): OutboxCoach | undefined {
  const me = readUserCacheSync();
  const id = me?.id === uid ? me.coach_id : undefined;
  return id && id !== heard?.id ? { id } : heard ?? undefined;
}

/** Who the client's coach is, as the server says it now. No coach is NO_COACH_ASSIGNED, as it is for a send. */
export async function readMyCoach(): Promise<OutboxCoach> {
  try {
    const { id, name } = (await api.get<{ id?: string; name?: string }>('/v1/clients/me/coach')).data;
    const real = nameOrNull(name);
    if (id) return { id, ...(real && real.toLowerCase() !== YOUR_COACH ? { name: real } : {}) }; // the server's own words for no name
  } catch (err) {
    const error = toMessagingError(err);
    if (error.status === 404) throw new MessagingApiError('http', 409, 'NO_COACH_ASSIGNED', error.userMessage);
    if (refusal(error) === 'retry') throw error;
  }
  throw toMessagingError(null); // it names nobody: as good as no answer
}

/**
 * The server said who the coach is, to the chat or to the line. What was written for another one stays here as not sent,
 * and the saved account learns the new coach.
 */
export async function coachIs(uid: string, coach: OutboxCoach): Promise<void> {
  await hydrateOutbox(uid);
  if (owner !== uid) return;
  const next = items.map((i) => {
    if (i.to && i.to.id !== coach.id) return i.away ? i : { ...i, away: true, failed: false };
    return i.to && (i.to.name || !coach.name) ? i : { ...i, to: coach };
  });
  if (next.some((i, at) => i !== items[at])) commit(uid, next);
  if (heard?.id !== coach.id || heard.name !== coach.name) {
    heard = coach;
    void AsyncStorage.setItem(`${COACH_KEY_PREFIX}${uid}`, JSON.stringify(coach)).catch(() => undefined);
  }
  const me = readUserCacheSync();
  if (me?.id === uid && me.coach_id !== coach.id) void patchUserCache({ coach_id: coach.id }, uid).catch(() => undefined);
}

function parse(raw: string | null): OutboxItem[] {
  try {
    const list: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((i) => typeof i?.key === 'string' && typeof i?.body === 'string') : [];
  } catch {
    return [];
  }
}

async function onlineNow(): Promise<boolean> {
  try {
    const s = await NetInfo.fetch();
    return isEffectivelyOnline({ isOnline: !!s.isConnected, isInternetReachable: s.isInternetReachable });
  } catch {
    return true;
  }
}

/** Reads the signed-in client's saved outbox once (async: the AsyncStorage shim has no synchronous read). */
export function hydrateOutbox(uid: string): Promise<void> {
  if (owner !== uid) {
    releaseOutbox();
    owner = uid;
  }
  if (!ready) {
    const read: Promise<void> = Promise.all([AsyncStorage.getItem(storageKey(uid)), AsyncStorage.getItem(`${COACH_KEY_PREFIX}${uid}`)]).then(([raw, coach]) => {
      if (owner !== uid) return;
      heard = parseCoach(coach);
      const [saved, to] = [parse(raw), writtenFor(uid)];
      // An older build saved no coach: it was the one this phone knows as it starts. Saved at once, before it learns another.
      items = to ? saved.map((i) => (i.to ? i : { ...i, to })) : saved;
      if (to && saved.some((i) => !i.to)) void AsyncStorage.setItem(storageKey(uid), JSON.stringify(items)).catch(() => undefined);
      listeners.forEach((l) => l(items));
      // Only the line as it is read now can say which files are left over; once it was let go, it says nothing.
      void sweep(uid, (name) => ready !== read || names(items).includes(name));
    }, () => undefined);
    ready = read;
  }
  return ready;
}

/** Sign-out (before it removes the saved list) or another account: forget the copy in memory and fence its writes. */
export function releaseOutbox(): void {
  owner = null;
  items = [];
  heard = null;
  ready = null;
  rerun = null;
  sending = null;
  stopUploads();
}

export const readOutbox = (uid: string): OutboxItem[] => (owner === uid ? items : []);

/**
 * What is saved for this account and not on the server yet, refused ones included (the sign-out confirm names it): the
 * messages, and the photos. Photos without words are no message beside themselves.
 */
export async function outboxLength(uid: string): Promise<{ messages: number; photos: number }> {
  await hydrateOutbox(uid);
  const waiting = readOutbox(uid);
  return { messages: waiting.filter((i) => i.body || !i.photos?.length).length, photos: names(waiting).length };
}

/** Sign-out's one try (authActions.sendUnsyncedLogs): every message that can still go, in order, as written. */
export async function sendOutboxBeforeSignOut(uid: string): Promise<void> {
  await hydrateOutbox(uid);
  commit(uid, items.map((i) => (i.refused ? i : { ...i, failed: false })));
  return drainOutbox(uid);
}

export function subscribeOutbox(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** A fresh send: written at the end with its own key, then sent in turn. `to`: the coach the page shows. */
export async function sendViaOutbox(uid: string, body: string, replyToId: string | null, to?: OutboxCoach): Promise<void> {
  await hydrateOutbox(uid);
  commit(uid, [...items, { key: newClientMessageId(), body, replyToId, createdAt: new Date().toISOString(), to: to ?? writtenFor(uid) }]);
  return drainOutbox(uid);
}

/**
 * A message with one to three photos of services/chatPhotos (kept for this account), its words ('' for none) and its
 * quote, written at the end of the line. The line takes the files over from the tray that held them.
 */
export async function sendPhotosViaOutbox(uid: string, message: { body: string; photos: ChatPhoto[]; replyToId: string | null; to?: OutboxCoach }): Promise<void> {
  const photos = message.photos.map(({ name, width, height, size }) => ({ name, width, height, size }));
  await hydrateOutbox(uid);
  letGo(uid, photos.map((p) => p.name)); // before the listeners hear of it: a page may hold them from there on
  commit(uid, [...items, { key: newClientMessageId(), body: message.body, photos, replyToId: message.replyToId, createdAt: new Date().toISOString(), to: message.to ?? writtenFor(uid) }]);
  return drainOutbox(uid);
}

/**
 * Takes a message that failed, waits or has only its photos on their way out of the line, its photos too, and lets the ones
 * after it go. False when the message itself is out, or not in the line any more: nothing was done.
 */
export function removeFromOutbox(uid: string, key: string): boolean {
  const item = readOutbox(uid).find((i) => i.key === key);
  if (!item || out === key) return false;
  commit(uid, items.filter((i) => i !== item));
  if (sending === key) stopUploads(); // sendInOrder sees that it has left, and goes on with the next one
  else if (item.failed && !item.refused) void drainOutbox(uid);
  return true;
}

/** The outbox runs with Style B (every send) or with Send to {coach} (SHARE-B: cards, in either thread style). */
export const outboxOn = (): boolean => featureFlags.c3StyleB || featureFlags.shareSendV1;

/**
 * Send to {coach} (SHARE-B): the card joins the end of the line under the sheet's key (a second tap sends that one again,
 * from the head), and the answer says where it stands: on the server, waiting for the signal, failed, or refused.
 */
export async function sendCardViaOutbox(uid: string, card: ShareSnapshot, key: string): Promise<'sent' | 'waiting' | 'failed' | 'refused'> {
  await hydrateOutbox(uid);
  if (!readOutbox(uid).some((i) => i.key === key)) commit(uid, [...items, { key, body: '', card, replyToId: null, createdAt: new Date().toISOString(), to: writtenFor(uid) }]);
  await drainOutbox(uid, true);
  const left = readOutbox(uid).find((i) => i.key === key);
  if (left?.away) { // the sheet is open and says so: the next tap is for the coach it names then
    removeFromOutbox(uid, key);
    return 'failed';
  }
  return !left ? 'sent' : left.refused ? 'refused' : left.failed ? 'failed' : 'waiting';
}

/** A refused message leaves the outbox and is returned, for its text to go back to the composer. */
export function takeBackRefused(uid: string, key: string): OutboxItem | undefined {
  const item = readOutbox(uid).find((i) => i.key === key && i.refused && !i.away);
  if (item) commit(uid, items.filter((i) => i !== item));
  return item;
}

/** Drops messages a thread read shows the server already has, and lets the ones that a lost reply held go at once. */
export function settleOutbox(uid: string, serverKeys: Array<string | null | undefined>): void {
  const before = readOutbox(uid);
  const next = before.filter((i) => !serverKeys.includes(i.key));
  if (next.length === before.length) return;
  commit(uid, next);
  void drainOutbox(uid);
}

/** Sends the outbox in order. `manual` (a tap or Send again) also sends a failed first message. */
export function drainOutbox(uid: string, manual = false): Promise<void> {
  if (running) {
    rerun = { uid, manual: manual || (rerun?.uid === uid && rerun.manual) };
    return running;
  }
  running = (async () => {
    try {
      let next = { uid, manual };
      for (;;) {
        await hydrateOutbox(next.uid);
        await sendInOrder(next.uid, next.manual);
        if (!rerun) return;
        next = rerun; // perhaps another account's: it signed in while the last one's upload was still in the air
        rerun = null;
      }
    } finally {
      running = null;
    }
  })();
  return running;
}

/** No answer while the app was in the back: paused, as an upload is. */
async function answered<T>(ask: () => Promise<T>): Promise<T> {
  let wasBack = AppState.currentState === 'background';
  const app = AppState.addEventListener('change', (state) => { wasBack = wasBack || state === 'background'; });
  try {
    return await ask();
  } catch (err) {
    const error = toMessagingError(err);
    throw wasBack && error.kind === 'network' ? new MessagingApiError('network', 0, UPLOAD_PAUSED, error.userMessage) : error;
  } finally {
    app.remove();
  }
}

/** The message itself, after its photos. */
const send = (head: OutboxItem, photos?: SentPhoto[]): Promise<ThreadMessage> => answered(async () => {
  out = head.key;
  try {
    return await messagingV2Api.sendMessage({ role: 'client' }, { body: head.body, card: head.card, photos, clientMessageId: head.key, replyToId: head.replyToId });
  } finally {
    out = null;
  }
});

async function sendInOrder(uid: string, manual: boolean): Promise<void> {
  const mine = () => owner === uid && readUserCacheSync()?.id === uid;
  let renewed: string | null = null;
  while (mine()) {
    const head = items.find((i) => !i.refused && !i.away);
    if (!head || (head.failed && !manual)) return;
    /** Asked after each step of a photo message: another account, or a line it left meanwhile, ends it there. */
    const still = () => mine() && items.some((i) => i.key === head.key);
    /** Asked right before a send, and before photos go up: is the coach still the one it was written for? */
    const meant = async () => {
      const coach = await answered(readMyCoach);
      if (mine()) await coachIs(uid, coach);
      return still() && !items.some((i) => i.key === head.key && i.away);
    };
    sending = head.key;
    items = [...items];
    listeners.forEach((l) => l(items));
    try {
      let photos: SentPhoto[] | undefined;
      if (head.photos && !(await meant())) { sending = null; continue; }
      for (const photo of head.photos ?? []) photos = [...(photos ?? []), await upload({ role: 'client' }, uid, photo, still)];
      if (!(await meant())) { sending = null; continue; }
      const row = await send(head, photos);
      sending = null;
      if (head.photos && !mine()) return; // this account's next start asks again under the same key and hears of it
      commit(uid, items.filter((i) => i.key !== head.key), { type: 'sent', row });
    } catch (err) {
      const error = toMessagingError(err);
      sending = null;
      if (head.photos && !still()) continue;
      if (error.code === UPLOAD_PAUSED) {
        commit(uid, items.map((i) => (i.key === head.key ? { ...i, failed: false } : i)));
        return; // useMessageOutboxDrain sends on return, also when the app is back already
      }
      if (head.photos) {
        // PLAN of CHAT-PHOTO-BE: after a refusal that names the photo the next try goes with new links, the first at once.
        if (error.code?.startsWith('messaging.photo.')) forgetUploads(uid, names([head]));
        if (NEW_LINKS.includes(error.code ?? '') && renewed !== head.key) {
          renewed = head.key;
          continue;
        }
      }
      if (error.kind === 'contract') {
        commit(uid, items.filter((i) => i.key !== head.key), { type: 'taken' });
        continue;
      }
      const how = refusal(error);
      if (how !== 'retry') {
        const unquote = how === 'unquote' && !!head.replyToId;
        const next = items.map((i) => (i.key !== head.key ? i : unquote ? { ...i, replyToId: null } : { ...i, failed: true, refused: true }));
        commit(uid, next, unquote ? undefined : { type: 'stopped', error, manual });
        continue;
      }
      // Offline it keeps waiting for the signal; online, or refused, it waits for a tap.
      const failed = error.code === 'NO_COACH_ASSIGNED' ? !!head.failed : !isTransient(error) || (await onlineNow());
      commit(uid, items.map((i) => (i.key === head.key ? { ...i, failed } : i)), { type: 'stopped', error, manual });
      return;
    }
  }
}
