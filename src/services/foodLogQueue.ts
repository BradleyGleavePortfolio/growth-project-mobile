// Offline queue: foods, glasses of water and weigh-ins saved with no signal.
//
// Scope:
//   - Food logs (kinds 'search' and 'manual'), glasses of water (kind 'water')
//     and weigh-ins (kind 'weight', OFFLINE-WATER-WEIGHT-M, 191-S5) go through
//     this one queue. Habit logs are NOT queued.
//   - Queue lives in AsyncStorage under a single JSON array key; no SQLite
//     dependency. Each entry is sent with its id as `client_uuid`, and the
//     server answers a resend of a key it holds with that same entry, so a
//     replay after a crash or a lost answer never makes a second row.
//   - Every reader of foods (readQueue, readSent, getQueueLength) sees foods
//     only; glasses and weigh-ins are read with readWaterWeight and counted
//     with countWaterWeight.
//
// AsyncStorage schema:
//   Key:   `pending_food_logs_${userId}`  (or `pending_food_logs_anonymous`, foods only)
//   Value: JSON string of (PendingFoodLog | PendingWaterWeightLog)[]
//
//   { id: string;        // the idempotency key the server stores (client_uuid)
//     createdAt: number; // Date.now() when enqueued
//     parkedAt?: number; // the server refused it: kept on the phone, never resent
//     kind: 'search' | 'manual' | 'water' | 'weight';
//     log: ... }         // the save's fields (see the interfaces below)

import AsyncStorage from '@react-native-async-storage/async-storage';
import { randomUUID } from 'expo-crypto';
import { foodApi, logApi, waterApi, weightApi } from './api';
import { sendBuilt } from './builtMealSend';
import { authEpoch, captureAccountBinding } from './accountBinding';
import { sendQueued, type QueuedSendOwner } from './saveKeys';
import { sessionGeneration } from './sessionFence';
import { readUserCacheSync } from '../lib/userCache';
import type { SentMeal } from '../lib/builtMeal/types';
import { logger } from '../utils/logger';
import { emitTutorialSignal } from '../tutorial/tutorialEvents';
import { isHeld, isRetryLater, retryAfterMs } from '../offline/sync/retryLater';

const ANONYMOUS_QUEUE_KEY = 'pending_food_logs_anonymous';

// Queue key is namespaced by userId so that if two accounts share a device
// their pending logs don't cross-contaminate and a logout + login as a
// different user starts with a clean queue.
const getQueueKey = (userId?: string): string =>
  userId ? `pending_food_logs_${userId}` : ANONYMOUS_QUEUE_KEY;

/**
 * OFFLINE-FOOD-M: what the day shows for a queued food until the server's entry replaces it: its
 * name and its macros for one unit of `quantity_multiplier` (the server food item's own basis, so
 * shown = value x multiplier, as the server counts it). Items queued by older builds have none; a
 * `food` block serves instead, and a food with neither stays out of the day (the note counts it).
 */
export interface QueuedFoodShown {
  name: string;
  calories: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
}

export interface PendingSearchLog {
  kind: 'search';
  shown?: QueuedFoodShown;
  // If the food already exists in the backend, pass its id. Otherwise pass the
  // `food` block and the flush will create it first.
  foodItemId?: string;
  food?: {
    name: string;
    brand_or_restaurant: string | null;
    category: string;
    serving_description: string;
    // B4: a missing gram weight (manual entry with non-mass unit) is now
    // explicitly `null` rather than the silent `100` fallback the old code
    // used to inject; the backend treats null as unknown.
    serving_size_grams: number | null;
    nutrient_basis?: 'PER_100G' | 'PER_SERVING';
    // B4: macros are `null` when the upstream row truly didn't carry a value.
    calories: number | null;
    protein_g: number | null;
    carbs_g: number | null;
    fat_g: number | null;
    tags: string[];
    search_aliases: string[];
  };
  log: {
    date: string;
    meal_type: 'breakfast' | 'lunch' | 'dinner' | 'snack';
    quantity_multiplier: number;
    original_quantity?: number;
    original_unit?: string;
    // FOODLINK: the plan link, kept with the queued entry so it survives a relaunch. Items queued by
    // older builds have neither and flush as before.
    plan_slot_id?: string;
    fills_usual_meal?: boolean;
  };
}

export interface PendingManualLog {
  kind: 'manual';
  shown?: QueuedFoodShown;
  food: PendingSearchLog['food'];
  log: PendingSearchLog['log'];
  /**
   * BOWL-PHONE: a meal built at a restaurant counter: its picks, sent in place of `food`. `food` is the same meal with the
   * numbers the client saw; it is sent when the server refuses the picks for good (builtMealSend.ts).
   */
  built?: SentMeal;
}

export type PendingFoodLog = (PendingSearchLog | PendingManualLog) & {
  id: string;
  createdAt: number;
  /** Set when the server refused this entry: it stays on the phone, never resent. */
  parkedAt?: number;
};

/** OFFLINE-WATER-WEIGHT-M: a glass of water saved with no signal (the amount the server stores, in ml). */
export interface PendingWaterLog {
  kind: 'water';
  log: { date: string; amount_ml: number };
}

/** OFFLINE-WATER-WEIGHT-M: a weigh-in saved with no signal (pounds, as the server stores it). */
export interface PendingWeightLog {
  kind: 'weight';
  log: { date: string; weight_lbs: number; notes?: string };
}

export type PendingWaterWeightLog = (PendingWaterLog | PendingWeightLog) & {
  id: string;
  createdAt: number;
  parkedAt?: number;
};

/** Anything the queue holds. */
type QueuedLog = PendingFoodLog | PendingWaterWeightLog;

/** A glass or a weigh-in the server accepted at `sentAt`; a glass keeps the id its answer carried. */
export type SentWaterWeightLog = PendingWaterWeightLog & { sentAt: number; answerId?: string };

/** True for a food (kind 'search' or 'manual'); a glass or a weigh-in is never read as one. */
export const isFoodLog = (item: { kind?: unknown } | null | undefined): item is PendingFoodLog =>
  !!item && (item.kind === 'search' || item.kind === 'manual');

const isWaterWeightLog = (item: { kind?: unknown } | null | undefined): item is PendingWaterWeightLog =>
  !!item && (item.kind === 'water' || item.kind === 'weight');

const waiting = <T extends { parkedAt?: number }>(queue: T[]) => queue.filter((q) => !q.parkedAt);

// ─── Low-level helpers (always take an explicit key) ──────────────────────

async function readQueueForKey(key: string): Promise<QueuedLog[]> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    logger.warn('FoodLogQueue', 'readQueue failed', err);
    return [];
  }
}

async function writeQueueForKey(
  key: string,
  queue: QueuedLog[],
): Promise<void> {
  await AsyncStorage.setItem(key, JSON.stringify(queue));
}

// ─── Owner capture / fence (S6 R3) ────────────────────────────────────────
//
// Every operation resolves the owning user id ONCE, up front, and keeps
// reading and writing the queue keyed by that captured owner. Before any
// write-back it re-checks that the owner is unchanged: if a sign-out or an
// account switch landed between the read and the write, the write is refused
// (the entry is NOT re-keyed to whoever is signed in now and never folded into
// another account's queue). `readUserCacheSync()` is the in-process identity
// mirror: on the AsyncStorage-shim build it is null until the cache has been
// hydrated, in which case the entry lands in the anonymous queue, exactly as
// before — this fence narrows attribution, it never widens it.

/** Current owner id, or undefined for the anonymous queue. */
function currentOwnerId(): string | undefined {
  return readUserCacheSync()?.id || undefined;
}

export class FoodLogQueueOwnerChangedError extends Error {
  constructor() {
    super('food-log queue owner changed during operation; write refused');
    this.name = 'FoodLogQueueOwnerChangedError';
  }
}

/** Write `key` (a list of `owner`) only if `owner` is still the signed-in identity. */
async function writeFenced(
  owner: string | undefined,
  key: string,
  queue: QueuedLog[],
): Promise<void> {
  if (currentOwnerId() !== owner) throw new FoodLogQueueOwnerChangedError();
  await writeQueueForKey(key, queue);
}

// Queue changes run one at a time, each on the latest stored queue, so a food
// logged while a send is in flight is never overwritten by an older copy.
let lastChange: Promise<unknown> = Promise.resolve();

/** Apply `change` to the stored list under `key` of `owner` (fenced) and return the result. */
function changeList<T extends QueuedLog>(owner: string | undefined, key: string, change: (q: T[]) => T[]) {
  const run = lastChange.then(async () => {
    const next = change((await readQueueForKey(key)) as T[]);
    await writeFenced(owner, key, next);
    return next;
  });
  lastChange = run.catch(() => undefined);
  return run;
}

function changeQueue(owner: string | undefined, change: (q: QueuedLog[]) => QueuedLog[]) {
  return changeList(owner, getQueueKey(owner), change);
}

// ─── Sent, not yet read back (FIX-931R2, LS-931R2B B1) ────────────────────
//
// A queued food the server accepted leaves the queue, but the day on screen
// still needs it until a read of its day comes back holding it: with the
// signal gone again, a restart or a revisit of that day must not lose it. It
// is kept here, per account (signed-out ids are erased with the queue's,
// authActions PER_USER_KEY_PREFIXES), and dropped by the first good read of
// its day (settleSent). Bounded: the newest SENT_KEEP only.

export const SENT_KEY_PREFIX = 'sent_food_logs_';
const SENT_KEEP = 50;
const getSentKey = (userId: string): string => `${SENT_KEY_PREFIX}${userId}`;

/** A queued food the server accepted at `sentAt`, shown until a read of its day holds it. */
export type SentFoodLog = PendingFoodLog & { sentAt: number };

/** The signed-in owner's sent foods no read of their day has reached yet (foods only). */
export async function readSent(): Promise<SentFoodLog[]> {
  const owner = currentOwnerId();
  return owner ? ((await readQueueForKey(getSentKey(owner))).filter(isFoodLog) as SentFoodLog[]) : [];
}

/**
 * A read of `date` reached the server: its sent foods are settled, except one that read cannot
 * have held (`keep`: sent after the read began, and not in it). Returns what stays.
 */
export async function settleSent(date: string, keep: (item: SentFoodLog) => boolean): Promise<SentFoodLog[]> {
  const owner = currentOwnerId();
  if (!owner) return [];
  // OFFLINE-WATER-WEIGHT-M (W9): a food read settles foods only; a sent glass or weigh-in waits for its own read.
  const next = await changeList<QueuedLog>(owner, getSentKey(owner), (sent) =>
    sent.filter((s) => s && s.log && (!isFoodLog(s) || s.log.date !== date || keep(s as SentFoodLog))));
  return next.filter(isFoodLog) as SentFoodLog[];
}

/**
 * OFFLINE-WATER-WEIGHT-M: a good water read of `date` reached the server holding the entry ids `held`: a sent glass of
 * that day settles once the read holds the id its answer carried. A glass with no answer id settles on a read that
 * began after it was sent (`readStartedAt`), as a food does. Returns the glasses and weigh-ins still held as sent.
 */
export async function settleSentWater(date: string, held: Set<string>, readStartedAt: number): Promise<SentWaterWeightLog[]> {
  const owner = currentOwnerId();
  if (!owner) return [];
  const settled = (s: QueuedLog) => {
    if (s.kind !== 'water' || s.log.date !== date) return false;
    const sent = s as SentWaterWeightLog;
    return sent.answerId ? held.has(sent.answerId) : sent.sentAt < readStartedAt;
  };
  const next = await changeList<QueuedLog>(owner, getSentKey(owner), (sent) => sent.filter((s) => s && s.log && !settled(s)));
  return next.filter(isWaterWeightLog) as SentWaterWeightLog[];
}

/** OFFLINE-WATER-WEIGHT-M: a good weight history read holds these keys (client_uuid): those sent weigh-ins settle. */
export async function settleSentWeighIns(held: Set<string>): Promise<SentWaterWeightLog[]> {
  const owner = currentOwnerId();
  if (!owner) return [];
  const next = await changeList<QueuedLog>(owner, getSentKey(owner), (sent) =>
    sent.filter((s) => s && s.log && !(s.kind === 'weight' && held.has(s.id))));
  return next.filter(isWaterWeightLog) as SentWaterWeightLog[];
}

export async function enqueue(
  entry: PendingSearchLog | PendingManualLog,
  // FOOD-1-M R3: the save's client key when an online try already sent one (utils/log/saveKey).
  id: string = `pfl_${randomUUID()}`,
): Promise<void> {
  const item: PendingFoodLog = {
    ...entry,
    // Crypto UUID instead of Math.random so two parallel enqueues on a fast
    // device can never collide and produce duplicate idempotency keys (R19).
    id,
    createdAt: Date.now(),
  };
  await changeQueue(currentOwnerId(), (queue) => [...queue, item]);
  // Client tutorial: an entry accepted by the offline queue counts as the
  // client's first logged meal (it is saved and will sync).
  emitTutorialSignal('meal_logged');
}

/**
 * OFFLINE-WATER-WEIGHT-M: a glass of water or a weigh-in saved with no signal, in `owner`'s queue. `owner` is the
 * signed-in member the screen saves for: with none, or with another member signed in now, nothing is written (the
 * queue's owner fence refuses it), so a glass or a weigh-in is never in the anonymous queue or another account's.
 * `id`: the save's key when an online try already sent one (a kept key), so the server keeps one row.
 */
export async function enqueueWaterWeight(
  owner: string,
  entry: PendingWaterLog | PendingWeightLog,
  id: string = `pfl_${randomUUID()}`,
): Promise<void> {
  if (!owner) throw new FoodLogQueueOwnerChangedError();
  const item: PendingWaterWeightLog = { ...entry, id, createdAt: Date.now() };
  await changeQueue(owner, (queue) => [...queue, item]);
}

/** Foods waiting to be sent; `includeParked` also counts the ones the server refused. Foods only. */
export async function getQueueLength(opts: { includeParked?: boolean } = {}): Promise<number> {
  const queue = (await readQueueForKey(getQueueKey(currentOwnerId()))).filter(isFoodLog);
  return (opts.includeParked ? queue : waiting(queue)).length;
}

/** OFFLINE-FOOD-M: every food on this phone for the signed-in owner, waiting and refused (parkedAt). Foods only. */
export async function readQueue(): Promise<PendingFoodLog[]> {
  return (await readQueueForKey(getQueueKey(currentOwnerId()))).filter(isFoodLog);
}

/**
 * OFFLINE-WATER-WEIGHT-M: the signed-in owner's glasses and weigh-ins on this phone: `queue` waiting and refused
 * (parkedAt), `sent` accepted and not read back yet. Never the anonymous queue.
 */
export async function readWaterWeight(): Promise<{ queue: PendingWaterWeightLog[]; sent: SentWaterWeightLog[] }> {
  const owner = currentOwnerId();
  if (!owner) return { queue: [], sent: [] };
  const [queue, sent] = await Promise.all([readQueueForKey(getQueueKey(owner)), readQueueForKey(getSentKey(owner))]);
  return { queue: queue.filter(isWaterWeightLog), sent: sent.filter(isWaterWeightLog) as SentWaterWeightLog[] };
}

/** OFFLINE-WATER-WEIGHT-M: glasses and weigh-ins waiting to be sent; `includeParked` also counts refused ones. */
export async function countWaterWeight(opts: { includeParked?: boolean } = {}): Promise<{ water: number; weighIns: number }> {
  const owner = currentOwnerId();
  if (!owner) return { water: 0, weighIns: 0 };
  const all = (await readQueueForKey(getQueueKey(owner))).filter(isWaterWeightLog);
  const left = opts.includeParked ? all : waiting(all);
  return { water: left.filter((q) => q.kind === 'water').length, weighIns: left.filter((q) => q.kind === 'weight').length };
}

/**
 * OFFLINE-FOOD-M: the member removes a food saved offline (waiting or refused) from this phone, the
 * same Remove they use on any food in the day. A send already in flight may still land; the server's
 * entry then shows on the next read, under the same key, once.
 */
export async function dropQueued(id: string): Promise<void> {
  const owner = currentOwnerId();
  await changeQueue(owner, (queue) => queue.filter((q) => q.id !== id));
  // A food already sent but not read back yet is held as sent: Remove takes it off this phone too.
  if (owner) await changeList<QueuedLog>(owner, getSentKey(owner), (sent) => sent.filter((q) => q.id !== id));
}

export async function clearQueue(): Promise<void> {
  // Removes only the queue of the owner captured here and now.
  await AsyncStorage.removeItem(getQueueKey(currentOwnerId()));
}

// ─── Anonymous-queue handover ─────────────────────────────────────────────

/**
 * On successful login, fold any items that were enqueued before the user was
 * known (the `pending_food_logs_anonymous` queue) into the freshly-signed-in
 * user's queue. The anonymous key is removed once the merge is durable.
 *
 * Silent deletion would lose user data — keep this behaviour explicit so any
 * future contributor can grep for the merge path.
 */
export async function mergeAnonymousQueueIntoUser(userId: string): Promise<{
  merged: number;
}> {
  if (!userId) return { merged: 0 };
  const anonymous = await readQueueForKey(ANONYMOUS_QUEUE_KEY);
  if (anonymous.length === 0) return { merged: 0 };

  const userKey = getQueueKey(userId);
  const userQueue = await readQueueForKey(userKey);
  // Anonymous items come first (FIFO); they were created before any of the
  // user's items by definition.
  const merged = [...anonymous, ...userQueue];
  await writeQueueForKey(userKey, merged);
  await AsyncStorage.removeItem(ANONYMOUS_QUEUE_KEY);
  return { merged: anonymous.length };
}

// ─── Flush ────────────────────────────────────────────────────────────────

// The server asked for a pause (Retry-After): no send before this time.
let retryNotBefore = 0;

// `days`: the days of the foods it sent (MEALPLAN-PAGE-FRESH-M, SWEEP-INT-CLIENT N1), so their logs are read again.
type FlushResult = { flushed: number; remaining: number; parked: number; days: string[] };

// REFINE-972 (B2): one flush at a time on this phone. The sync, a day read and the sign-out try all send through
// here; a caller that arrives while a flush runs for the same owner shares that flush and sends nothing itself, so
// an item is never read and sent by two flushes at once (a hand-typed food's POST /foods keeps no key). A caller for
// another owner never takes that result: it waits for the running flush to end, then sends its own owner's queue.
let running: { owner: string | undefined | typeof NOBODY; done: Promise<unknown> } | null = null;
const NOBODY = Symbol('no flush');

/**
 * WEIGH-IN-FIX-M: runs `work` once the flush that runs now has ended, and lets none begin before `work` has. A flush sends
 * the copy it read at its start, so an entry taken out beside it would still be sent.
 */
export function withoutFlush<T>(work: () => Promise<T>): Promise<T> {
  const before = running ? running.done.catch(() => undefined) : Promise.resolve();
  const done = before.then(work);
  const mine = { owner: NOBODY, done } as const;
  const end = () => { if (running === mine) running = null; };
  running = mine;
  done.then(end, end);
  return done;
}

// Flush the queue to the backend. Returns the number of successfully flushed
// entries. On "try again later" (retryLater.ts) we stop flushing, leave the
// rest queued and wait out any Retry-After. A refused item is parked (kept for
// the sign-out warning, never resent) so one broken payload can't freeze the queue.
// FIX-972: exported as `flush`. It sends nothing itself; the one send is `flush` below, by the name the save-day
// guard knows (food1mSaveSites.test.ts DAYLESS: each queued entry keeps the day stored when it was queued).
function flushOneAtATime(): Promise<FlushResult> {
  const owner = currentOwnerId();
  if (running && running.owner === owner) return running.done as Promise<FlushResult>;
  const before = running ? running.done.catch(() => undefined) : Promise.resolve();
  // Cleared before any caller sees the result, so a flush called after one has ended always sends.
  const mine: { owner: string | undefined; done: Promise<FlushResult> } = {
    owner,
    done: before.then(flush).finally(() => {
      if (running === mine) running = null;
    }),
  };
  running = mine;
  return mine.done;
}
export { flushOneAtATime as flush };

async function flush(): Promise<FlushResult> {
  // P2-1: capture the userId once at the top of flush so a sign-out mid-flush
  // cannot cause us to read from user A's key and write back into user B's.
  // S6 R3: additionally, every write-back below is fenced on that captured
  // owner still being the signed-in identity; an owner change mid-flush stops
  // the flush and leaves the remaining items where they are.
  const userId = currentOwnerId();
  const key = getQueueKey(userId);
  // FIX-972R2 (B1): the sign-in and the session this flush sends for, taken in the same tick as the owner. Every send
  // below, and its 401 replay, is bound to them (sendAs, api.ts queuedSendConfig): it goes out only with this owner's
  // credential in this session; otherwise nothing is sent (AccountChangedError, retry later) and the entry stays queued.
  const signIn = authEpoch();
  const session = sessionGeneration();
  const credential = userId ? captureAccountBinding().catch(() => null) : Promise.resolve(null);

  let queue = await readQueueForKey(key);
  const sendOwner: QueuedSendOwner = { binding: await credential, session };
  let flushed = 0;
  let parked = 0;
  const days = new Set<string>();
  // Nothing is sent while the server's Retry-After runs.
  let stopped = isHeld(retryNotBefore);
  // FIX-972R2 (B1): a sign-in or sign-out while the queue and the credential were read: this flush sends nothing.
  if (userId && (authEpoch() !== signIn || sessionGeneration() !== session)) {
    logger.warn('FoodLogQueue', 'flush stopped: queue owner changed');
    stopped = true;
  }
  /** FIX-972R2 (B1): starts one send bound to this flush's owner. The anonymous queue's sends are not bound. */
  function sendAs<T>(start: () => T): T {
    return userId ? sendQueued(sendOwner, start) : start();
  }

  /**
   * Apply `change` to the captured owner's latest stored queue. Returns false
   * (and leaves memory + disk untouched) when the owner changed: the item stays
   * queued for its real owner and the flush stops.
   */
  const commit = async (change: (q: QueuedLog[]) => QueuedLog[]): Promise<boolean> => {
    try {
      queue = await changeQueue(userId, change);
    } catch (err) {
      if (!(err instanceof FoodLogQueueOwnerChangedError)) throw err;
      logger.warn('FoodLogQueue', 'flush stopped: queue owner changed');
      stopped = true;
      return false;
    }
    return true;
  };

  /** Keep an accepted item as sent (fenced). False when the owner changed: the flush stops. */
  const keepSent = async (item: QueuedLog, answerId?: string): Promise<boolean> => {
    if (!userId) return true;
    try {
      const sent = { ...item, sentAt: Date.now(), ...(answerId ? { answerId } : {}) };
      await changeList<QueuedLog>(userId, getSentKey(userId), (list) =>
        [...list.filter((x) => x.id !== item.id), sent].slice(-SENT_KEEP));
    } catch (err) {
      if (err instanceof FoodLogQueueOwnerChangedError) {
        logger.warn('FoodLogQueue', 'flush stopped: queue owner changed');
        stopped = true;
        return false;
      }
      // A storage failure here never costs the send: the item still leaves the queue.
      logger.warn('FoodLogQueue', 'keeping a sent food failed', err);
    }
    return true;
  };

  for (const item of [...queue]) {
    if (stopped) break;
    if (item.parkedAt) continue;
    // Owner changed since capture (sign-out / account switch): the item must
    // not be POSTed under another account's JWT, and nothing is written back.
    if (currentOwnerId() !== userId) {
      logger.warn('FoodLogQueue', 'flush stopped: queue owner changed');
      stopped = true;
      break;
    }
    try {
      // OFFLINE-WATER-WEIGHT-M: a glass and a weigh-in are sent by their own call, with the entry's id as the key,
      // and never reach the food branch below. Accepted, refused and "try again later" follow the same rule.
      if (item.kind === 'water' || item.kind === 'weight') {
        if (!userId) throw new FoodLogQueueOwnerChangedError();
        const answer = item.kind === 'water'
          ? await sendAs(() => waterApi.log({ amount_ml: item.log.amount_ml, date: item.log.date }, item.id))
          : await sendAs(() => weightApi.log({ weight_lbs: item.log.weight_lbs, date: item.log.date, notes: item.log.notes }, item.id));
        const answerId = (answer?.data as { id?: unknown } | undefined)?.id;
        if (!(await keepSent(item, typeof answerId === 'string' ? answerId : undefined))) break;
        if (await commit((q) => q.filter((x) => x.id !== item.id))) flushed++;
        continue;
      }
      // BOWL-PHONE: a built meal goes with its picks, as an ordinary food only when the server refuses them for good.
      if (item.kind === 'manual' && item.built && item.food) {
        await sendBuilt({ id: item.id, food: item.food, log: item.log, built: item.built }, sendAs);
        if (!(await keepSent(item))) break;
        days.add(item.log.date);
        if (await commit((q) => q.filter((x) => x.id !== item.id))) flushed++;
        continue;
      }
      let foodItemId: string | undefined;
      if (item.kind === 'search' && item.foodItemId) {
        foodItemId = item.foodItemId;
      } else if (item.food) {
        const food = item.food;
        const res = await sendAs(() => foodApi.create(food));
        foodItemId = res.data?.id;
      }
      if (!foodItemId) throw new Error('Could not resolve food item id');
      await sendAs(() => logApi.logFood({
        date: item.log.date,
        meal_type: item.log.meal_type,
        food_item_id: foodItemId,
        quantity_multiplier: item.log.quantity_multiplier,
        original_quantity: item.log.original_quantity,
        original_unit: item.log.original_unit,
        ...(item.log.plan_slot_id ? { plan_slot_id: item.log.plan_slot_id } : {}),
        ...(item.log.fills_usual_meal ? { fills_usual_meal: true } : {}),
        // Pass the queue entry's client-side id as the idempotency key so
        // the backend upserts on retry rather than creating a duplicate row.
        client_uuid: item.id,
      }));
      // The server accepted the item. If the owner changed before the local
      // write-back, the item stays queued for its owner (idempotent by
      // `client_uuid` on retry) rather than touching another account's key.
      // FIX-931R2 (B1): it is kept as sent first, so it is on this phone at every
      // moment until a read of its day holds it (both copies share one id; the day
      // shows it once).
      if (!(await keepSent(item))) break;
      days.add(item.log.date);
      if (await commit((q) => q.filter((x) => x.id !== item.id))) flushed++;
    } catch (err) {
      if (!isRetryLater(err)) {
        logger.warn('FoodLogQueue', 'flush: parking item the server refused', {
          id: item.id,
          err,
        });
        const park = (q: QueuedLog[]) => q.map((x) => (x.id === item.id ? { ...x, parkedAt: Date.now() } : x));
        if (await commit(park)) parked++;
        continue;
      }
      const wait = retryAfterMs(err);
      if (wait > 0) retryNotBefore = Date.now() + wait;
      logger.warn('FoodLogQueue', 'flush stopped on transient error', err);
      stopped = true;
    }
  }
  return { flushed, remaining: waiting(queue).length, parked, days: [...days] };
}
