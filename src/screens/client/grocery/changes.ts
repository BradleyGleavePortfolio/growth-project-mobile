/**
 * GROCERY-PAGE-M: a tick and a removal on the grocery list, kept on this phone until the server has them. In a shop the signal
 * goes and two phones hold one list, so:
 * - a tick is written down first (AsyncStorage, this account's key, wiped at sign-out) and stands over every read of the list
 *   until a read that began after the server took it. An older answer never brings it back.
 * - no answer, no signal or a busy server: it waits, and goes out again (the page every 20 s, the app when it starts, comes back or
 *   finds its connection: hooks/useGroceryChangesSync.ts). Only the last wish for a row is sent, and it may be sent twice: the row
 *   ends the same.
 * - the server refuses it (the row is gone, taken off on the other phone): it is dropped and the list is read again.
 * SHOP-V1-M: the one list (oneList.ts) keeps its ticks here too. They go out together, PATCH /me/shopping-list, and "off" is a wish
 * that can be taken back. What is taken off on any page is out of sight at once and goes out when its Undo goes (takeOff).
 */
import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { QueryClient } from '@tanstack/react-query';
import { listsApi } from '../../../services/api';
import { readUserCacheSync } from '../../../lib/userCache';
import { isRetryLater } from '../../../offline/sync/retryLater';
import { authEvents } from '../../../utils/authEvents';
import { logger } from '../../../utils/logger';
import type { ListItem } from './lines';

export const GROCERY_KEY = ['lists', 'grocery'];
export const ONE_LIST_KEY = ['shopping-list'];
export const GROCERY_CHANGES_KEY_PREFIX = 'grocery_changes_';

/** `done`: the server has it, since this step. `late`: a send of it came back without an answer. `name`: the row's, not known after a new start.
 *  `one`: an id of the one list, a row's or one of a planned meal; `off`: off that list, or back on it. */
interface Change { checked?: boolean; remove?: true; off?: boolean; one?: true; done?: number; late?: true; name?: string }
/** What was taken off a moment ago, and the sentence that says so beside its Undo. */
interface Held { words: string; ids: string[]; one: boolean; timer: ReturnType<typeof setTimeout> }
interface Phone {
  owner: string | undefined; changes: Map<string, Change>; flying: Map<string, Promise<void>>; taps: Map<string, number>; ready: Promise<void>; writes: Promise<void>; step: number;
  held?: Held; sending: Promise<void>; next?: Promise<void>;
  /** What most kitchens have and this client has to buy (shopPage.ts CUPBOARD). This phone alone knows it. */
  needed: ReadonlySet<string>;
}

let phones = new WeakMap<QueryClient, Phone>();
authEvents.on('logout', () => { phones = new WeakMap(); });
const listeners = new Set<() => void>();
const listen = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
let told = 0;
const tell = () => { told += 1; listeners.forEach((listener) => listener()); };
export const ownerNow = () => readUserCacheSync()?.id || undefined;

/** What this phone holds for the account signed in now. Another account starts empty and reads its own key. */
function phoneOf(client: QueryClient): Phone {
  const known = phones.get(client);
  const owner = ownerNow();
  if (known && known.owner === owner) return known;
  const phone: Phone = { owner, changes: new Map(), flying: new Map(), taps: new Map(), ready: Promise.resolve(), writes: Promise.resolve(), sending: Promise.resolve(), needed: new Set(),
    step: Date.now() }; // later than any step a list kept from an earlier start was read at
  phones.set(client, phone);
  if (owner) phone.ready = bringBack(phone, owner);
  return phone;
}

const neededKey = (owner: string) => `${GROCERY_CHANGES_KEY_PREFIX}${owner}_needed`;

async function bringBack(phone: Phone, owner: string): Promise<void> {
  try {
    const kept: unknown = JSON.parse((await AsyncStorage.getItem(GROCERY_CHANGES_KEY_PREFIX + owner)) ?? '[]');
    for (const [id, checked, remove, ...one] of Array.isArray(kept) ? (kept as [string, boolean | null, boolean, (boolean | null)?][]) : []) {
      if (phone.changes.has(id)) continue;
      phone.changes.set(id, { ...(typeof checked === 'boolean' ? { checked } : null), ...(remove ? { remove: true } : null),
        ...(one.length > 0 ? { one: true, ...(typeof one[0] === 'boolean' ? { off: one[0] } : null) } : null), late: true });
    }
    phone.needed = new Set([...(JSON.parse((await AsyncStorage.getItem(neededKey(owner))) ?? '[]') as string[]), ...phone.needed]);
    tell();
  } catch (err) {
    logger.warn('GroceryChanges', 'the kept ticks could not be read', err);
  }
}

/** Writes what still waits, one write after the other, and never for an account that has left. */
function keep(phone: Phone): void {
  const { owner } = phone;
  if (!owner) return;
  const row = (id: string, c: Change) => [id, c.checked ?? null, !!c.remove, ...(c.one ? [c.off ?? null] : [])];
  phone.writes = phone.writes.then(() => phone.ready).then(async () => {
    if (ownerNow() !== owner) return;
    const { held } = phone;
    const waiting = [...(held?.ids ?? []).map((id) => row(id, held?.one ? { ...phone.changes.get(id), one: true, off: true } : { remove: true })),
      ...[...phone.changes].filter(([id, c]) => c.done === undefined && !held?.ids.includes(id)).map(([id, c]) => row(id, c))];
    if (waiting.length > 0) await AsyncStorage.setItem(GROCERY_CHANGES_KEY_PREFIX + owner, JSON.stringify(waiting));
    else await AsyncStorage.removeItem(GROCERY_CHANGES_KEY_PREFIX + owner);
  }).catch((err) => logger.warn('GroceryChanges', 'the ticks could not be kept', err));
}

/** The rows with what this phone holds over them. `began`: the step at which their read began; what the server had by then is in them. */
function over(phone: Phone, rows: ListItem[], began?: number): ListItem[] {
  return rows.flatMap((row) => {
    const change = phone.changes.get(row.id);
    if (!change || (change.done !== undefined && began !== undefined && change.done < began)) return [row];
    if (change.remove) return [];
    return [change.checked === undefined || change.checked === row.is_checked ? row : { ...row, is_checked: change.checked }];
  });
}

/**
 * The list's one read (owner 10-07, CF-ONE-LIST-128): the grocery rows, then the rows a client saved on the old Shopping list. The
 * shopping read runs only after the grocery read succeeds, so a failed load costs one request. The Kitchen reads it too.
 */
export async function fetchOneList({ client }: { client: QueryClient }): Promise<ListItem[]> {
  const phone = phoneOf(client);
  await phone.ready;
  const began = (phone.step += 1);
  const grocery = (await listsApi.getList('grocery')).data as ListItem[];
  const shopping = (await listsApi.getList('shopping')).data as ListItem[];
  const groceryIds = new Set(grocery.map((item) => item.id));
  const rows = over(phone, [...grocery, ...shopping.filter((item) => !groceryIds.has(item.id)).map((item) => ({ ...item, list_type: 'shopping' as const }))], began);
  for (const [id, change] of phone.changes) if (!change.one && change.done !== undefined && change.done < began) phone.changes.delete(id);
  return rows;
}

const draw = (client: QueryClient, phone: Phone) => { if (phones.get(client) === phone) client.setQueryData<ListItem[]>(GROCERY_KEY, (rows) => rows && over(phone, rows)); };

function change(client: QueryClient, ids: string[], next: Pick<Change, 'checked' | 'remove'>): void {
  const phone = phoneOf(client);
  const rows = client.getQueryData<ListItem[]>(GROCERY_KEY) ?? [];
  for (const id of ids) {
    const checked = phone.changes.get(id)?.checked;
    phone.changes.set(id, { ...(checked === undefined ? null : { checked }), ...next, name: rows.find((row) => row.id === id)?.name });
  }
  keep(phone);
  // A read on its way began before this: it is stopped, and puts back what it found, so the list is drawn once more after it.
  const stopped = client.cancelQueries({ queryKey: GROCERY_KEY });
  draw(client, phone);
  void stopped.then(() => draw(client, phone));
  void Promise.all(ids.map((id) => send(phone, id))).then(() => reread(client, phone));
}
/** `one`: the ids are of the one list. */
export function tick(client: QueryClient, ids: string[], checked: boolean, one = false): void {
  const phone = phoneOf(client);
  const tap = (phone.step += 1);
  for (const id of ids) if (checked) phone.taps.set(id, tap); else phone.taps.delete(id);
  if (one) changeOne(client, ids, { checked }); else change(client, ids, { checked });
}
/** Of the rows of one ticked line, the ones its last tap had ticked: what was bought before stays bought. After a new start all. */
export function untick(client: QueryClient, ids: string[], one = false): void {
  const { taps } = phoneOf(client);
  const last = Math.max(0, ...ids.map((id) => taps.get(id) ?? 0));
  tick(client, ids.filter((id) => (taps.get(id) ?? 0) === last), false, one);
}
export const remove = (client: QueryClient, ids: string[]): void => change(client, ids, { remove: true });

const reread = async (client: QueryClient, phone: Phone) => {
  if (phones.get(client) !== phone) return;
  // A server without the one list is not asked for it after each tick.
  await Promise.all([client.invalidateQueries({ queryKey: GROCERY_KEY }), client.getQueryData(ONE_LIST_KEY) ? client.invalidateQueries({ queryKey: ONE_LIST_KEY }) : undefined]);
};

/** One send for a row at a time: a second wish made on the way goes out after the first has ended, never beside it. */
function send(phone: Phone, id: string): Promise<void> {
  const flying = phone.flying.get(id) ?? sendRow(phone, id).finally(() => { phone.flying.delete(id); });
  phone.flying.set(id, flying);
  return flying;
}
async function sendRow(phone: Phone, id: string): Promise<void> {
  for (;;) {
    const asked = phone.changes.get(id);
    if (!asked || asked.done !== undefined || ownerNow() !== phone.owner) return;
    let end: 'done' | 'later' | 'refused' = 'done';
    try {
      await (asked.remove ? listsApi.deleteItem(id) : listsApi.updateItem(id, { is_checked: asked.checked }));
    } catch (err) {
      end = isRetryLater(err) ? 'later' : 'refused';
    }
    const now = phone.changes.get(id);
    if (now !== asked && end !== 'later') continue; // the client changed their mind on the way
    if (end === 'refused') phone.changes.delete(id);
    else phone.changes.set(id, end === 'later' ? { ...now, late: true } : { ...now, late: undefined, done: (phone.step += 1) });
    keep(phone);
    tell();
    return;
  }
}

// ─── The one list ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
interface OneRows { items: { id: string; name: string }[] }
const IDS_IN_A_CALL = 1000;

function changeOne(client: QueryClient, ids: string[], next: Pick<Change, 'checked' | 'off'>): void {
  const phone = phoneOf(client);
  const names = new Map(client.getQueryData<OneRows>(ONE_LIST_KEY)?.items.map(({ id, name }) => [id, name]));
  for (const id of ids) {
    const { checked, off } = phone.changes.get(id) ?? {};
    phone.changes.set(id, { ...(checked === undefined ? null : { checked }), ...(off === undefined ? null : { off }), ...next, one: true, name: names.get(id) });
  }
  keep(phone);
  tell();
  void sendOnes(phone).then(() => reread(client, phone));
}

/** One run at a time. A wish made during a run goes out with it or with the next one, which all who ask meanwhile share. */
function sendOnes(phone: Phone): Promise<void> {
  phone.next ??= phone.sending.then(() => {
    phone.next = undefined;
    phone.sending = sendOnesNow(phone);
    return phone.sending;
  });
  return phone.next;
}
async function sendOnesNow(phone: Phone): Promise<void> {
  for (;;) {
    const waiting = [...phone.changes].filter(([, c]) => c.one && c.done === undefined);
    if (waiting.length === 0 || ownerNow() !== phone.owner) return;
    const [[, { checked, off }]] = waiting;
    const asked = waiting.filter(([, c]) => c.checked === checked && c.off === off).slice(0, IDS_IN_A_CALL);
    let end: 'done' | 'later' | 'refused' = 'done';
    try {
      await listsApi.changeOneList({ ids: asked.map(([id]) => id), ...(checked === undefined ? null : { is_checked: checked }), ...(off === undefined ? null : { off }) });
    } catch (err) {
      end = isRetryLater(err) ? 'later' : 'refused';
    }
    for (const [id, was] of asked) {
      const now = phone.changes.get(id);
      if (end === 'later') phone.changes.set(id, { ...now, late: true });
      else if (now !== was) continue; // the client changed their mind on the way: the next round takes it
      else if (end === 'refused') phone.changes.delete(id);
      else phone.changes.set(id, { ...now, late: undefined, done: (phone.step += 1) });
    }
    keep(phone);
    tell();
    if (end === 'later') return;
  }
}

/** The step a read of the one list begins at. What the list that is there (`had`) was read after is in it, and is let go. */
export async function beginRead(client: QueryClient, had: number | undefined): Promise<number> {
  const phone = phoneOf(client);
  await phone.ready;
  for (const [id, { one, done }] of phone.changes) if (one && done !== undefined && had !== undefined && done < had) phone.changes.delete(id);
  return (phone.step += 1);
}
/** What this phone wants of an id over a list whose read began at that step. */
export function wishOf(client: QueryClient, id: string, began: number): { checked?: boolean; off?: boolean } {
  const { changes, held } = phoneOf(client);
  const c = changes.get(id);
  const wish = !c || (c.done !== undefined && c.done < began) ? {} : { checked: c.checked, off: c.remove ?? c.off };
  return held?.ids.includes(id) ? { ...wish, off: true } : wish;
}
/** Changes with every wish and every answer to one: a page that draws the wishes reads it, and is drawn again. */
export const useWishes = (): number => useSyncExternalStore(listen, () => told, () => told);

const UNDO_MS = 8000;
/** Out of sight now, on every page. It is sent when its Undo goes: after eight seconds, with the next one or at sign-out. It is
 *  written down at once, so it is not lost when the app ends before that. */
export function takeOff(client: QueryClient, words: string, ids: string[], one: boolean): void {
  finishTakeOff(client);
  const phone = phoneOf(client);
  phone.held = { words, ids, one, timer: setTimeout(() => finishTakeOff(client), UNDO_MS) };
  keep(phone);
  tell();
}
export function undoTakeOff(client: QueryClient): void {
  const phone = phoneOf(client);
  clearTimeout(phone.held?.timer);
  phone.held = undefined;
  keep(phone);
  tell();
}
export function finishTakeOff(client: QueryClient): void {
  const { held } = phoneOf(client);
  if (!held) return;
  undoTakeOff(client);
  if (held.one) changeOne(client, held.ids, { off: true }); else remove(client, held.ids);
}
/** What Undo can still bring back. */
export const useTakenOff = (client: QueryClient): { words: string; ids: string[] } | undefined => useSyncExternalStore(listen, () => phoneOf(client).held, () => phoneOf(client).held);

/** The client needs this food of the cupboard, or has it after all. */
export function need(client: QueryClient, key: string, on: boolean): void {
  const phone = phoneOf(client);
  const { owner } = phone;
  phone.needed = new Set([...phone.needed].filter((known) => known !== key).concat(on ? [key] : []));
  tell();
  if (!owner) return;
  phone.writes = phone.writes.then(() => phone.ready).then(() => (ownerNow() === owner ? AsyncStorage.setItem(neededKey(owner), JSON.stringify([...phone.needed])) : undefined))
    .catch((err) => logger.warn('GroceryChanges', 'a food that is needed could not be kept', err));
}
export const useNeeded = (client: QueryClient): ReadonlySet<string> => useSyncExternalStore(listen, () => phoneOf(client).needed, () => phoneOf(client).needed);

export const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** True while a tick or a removal of a row with this name is not on the server: a single add would join the row there and go with it. */
export const nameWaits = (client: QueryClient, name: string): boolean =>
  [...phoneOf(client).changes.values()].some((c) => c.done === undefined && (c.name === undefined || sameName(c.name, name)));

const waitingOf = (phone: Phone, rows = false) => [...phone.changes].filter(([, c]) => c.done === undefined && !(rows && c.one)).map(([id]) => id);

/** Sends what waits, rows of the two old lists six at a time, then reads the list again. True when nothing waits any more. */
export async function sendAll(client: QueryClient): Promise<boolean> {
  const phone = phoneOf(client);
  await phone.ready;
  const some = waitingOf(phone).length > 0;
  await sendOnes(phone);
  const ids = waitingOf(phone, true);
  for (let at = 0; at < ids.length; at += 6) {
    const six = ids.slice(at, at + 6);
    await Promise.all(six.map((id) => send(phone, id)));
    if (six.every((id) => phone.changes.get(id)?.late)) break; // no signal: the rest waits too
  }
  if (some) await reread(client, phone);
  return waitingOf(phone).length === 0;
}

/** How many ticks and removals of this account are not on the server yet (the sign-out question names them). */
export async function countWaiting(client: QueryClient, userId: string): Promise<number> {
  const phone = phoneOf(client);
  await phone.ready;
  return phone.owner === userId ? waitingOf(phone).length : 0;
}

/** What was kept from an earlier start stands over the saved list at once, before the first read answers. */
export async function bringBackChanges(client: QueryClient): Promise<void> {
  const phone = phoneOf(client);
  await phone.ready;
  draw(client, phone);
}

/** True while a tick or a removal that came back without an answer waits on this phone. */
export function useChangesWait(client: QueryClient): boolean {
  const late = () => [...phoneOf(client).changes.values()].some((c) => c.late && c.done === undefined);
  return useSyncExternalStore(listen, late, late);
}
