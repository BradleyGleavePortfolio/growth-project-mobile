/**
 * CALL-PAGE: a coach's private notes on a client, kept on this phone until the server has them.
 * - Save writes the note down first (AsyncStorage, this account's own key, wiped at sign-out) and it stands on the page over every read
 *   that began before the server took it. An older answer never takes it away.
 * - The note's id is made here, once, and the server keeps one note for one id: sent twice, it is one note.
 * - No signal, no answer or an answer that settles nothing: it waits and goes out again when the app starts, comes back or finds its connection
 *   (hooks/useClientNotesSync.ts). Only the last wish for a note is sent, one note at a time, in the order they were written.
 * - The server refuses it, because the client is no longer this coach's: it goes, for the coach may not see it any more.
 */
import { useMemo, useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { callPageApi, type CallNote, type CallPage } from '../../../api/callPageApi';
import { readUserCacheSync } from '../../../lib/userCache';
import { queryClient } from '../../../services/queryClient';
import { errorMessage, errorStatus } from '../../../types/common';
import { authEvents } from '../../../utils/authEvents';
import { logger } from '../../../utils/logger';

export const CLIENT_NOTES_KEY_PREFIX = 'client_notes_unsent_';
export const NOTE_MAX = 2000;
/** Everything that is read for the page of one client. */
export const callPageKey = (clientId: string) => ['call-page', clientId];

/** The last wish for one note. `fresh`: no read has brought it yet. `tried`: it may be on the server. `done`: it is, since this step. */
interface Change extends CallNote { client: string; fresh: boolean; gone?: true; tried?: true; done?: number }
interface Phone { owner: string | undefined; list: readonly Change[]; ready: Promise<void>; writes: Promise<void>; sending: Promise<void> | null; step: number }

let held: Phone | null = null;
authEvents.on('logout', () => { held = null; });
const listeners = new Set<() => void>();
const listen = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const ownerNow = () => readUserCacheSync()?.id || undefined;

/** What this phone holds for the account signed in now. Another account starts empty and reads its own key. */
function phoneNow(): Phone {
  const owner = ownerNow();
  if (held && held.owner === owner) return held;
  const phone: Phone = { owner, list: [], ready: Promise.resolve(), writes: Promise.resolve(), sending: null, step: 0 };
  held = phone;
  if (owner) phone.ready = bringBack(phone, owner);
  return phone;
}

async function bringBack(phone: Phone, owner: string): Promise<void> {
  try {
    const kept: unknown = JSON.parse((await AsyncStorage.getItem(CLIENT_NOTES_KEY_PREFIX + owner)) ?? '[]');
    const older = (Array.isArray(kept) ? (kept as Change[]) : []).filter((c) => typeof c?.id === 'string' && typeof c.client === 'string' && typeof c.body === 'string');
    put(phone, [...older.filter((c) => !phone.list.some((n) => n.id === c.id)).map((c) => ({ ...c, tried: true as const })), ...phone.list]);
  } catch (err) {
    logger.warn('ClientNotes', 'the kept notes could not be read', err);
  }
}

function put(phone: Phone, list: readonly Change[]): void {
  phone.list = list;
  listeners.forEach((listener) => listener());
}

/** Writes what still waits, one write after the other, and never for an account that has left. */
function keep(phone: Phone): void {
  const { owner } = phone;
  if (!owner) return;
  phone.writes = phone.writes.then(() => phone.ready).then(async () => {
    if (ownerNow() !== owner) return;
    const waiting = phone.list.filter((c) => c.done === undefined);
    if (waiting.length) await AsyncStorage.setItem(CLIENT_NOTES_KEY_PREFIX + owner, JSON.stringify(waiting));
    else await AsyncStorage.removeItem(CLIENT_NOTES_KEY_PREFIX + owner);
  }).catch((err) => logger.warn('ClientNotes', 'the notes could not be kept', err));
}

function wish(clientId: string, note: CallNote, fresh: boolean, gone?: true): void {
  const phone = phoneNow();
  const was = phone.list.find((c) => c.id === note.id);
  const next: Change = { ...note, client: clientId, fresh: was?.fresh ?? fresh, ...(gone && { gone }), ...(was?.tried && { tried: true }) };
  // Written and deleted before it ever left the phone: there is nothing to send.
  const nothing = gone && next.fresh && !next.tried;
  put(phone, was && !nothing ? phone.list.map((c) => (c === was ? next : c)) : [...phone.list.filter((c) => c !== was), ...(nothing ? [] : [next])]);
  keep(phone);
  void sendNotes();
}
/** `fresh`: written just now, so no read has it. */
export const saveNote = (clientId: string, note: CallNote, fresh: boolean): void => wish(clientId, note, fresh);
export const deleteNote = (clientId: string, note: CallNote): void => wish(clientId, note, false, true);

/** The client or the note is not this coach's any more. Anything else waits: a server without the address answers 404 in words of its own, and a closed account can open again. */
const refused = (err: unknown) => [400, 404].includes(errorStatus(err) ?? 0) && !/^Cannot /.test(errorMessage(err));

/** Sends what waits, until nothing does or no answer comes. One run at a time; what is written meanwhile goes with it. */
export function sendNotes(): Promise<void> {
  const phone = phoneNow();
  phone.sending ??= (async () => {
    await phone.ready;
    const clients = new Set<string>();
    for (;;) {
      const asked = phone.list.find((c) => c.done === undefined);
      if (!asked || ownerNow() !== phone.owner) break;
      const swap = (change: Partial<Change> | null) => put(phone, phone.list.flatMap((c) => (c.id !== asked.id ? [c] : change ? [{ ...c, ...change }] : [])));
      let end: 'done' | 'later' | 'refused' = 'done';
      swap({ tried: true });
      const sent = phone.list.find((c) => c.id === asked.id);
      try {
        await (asked.gone ? callPageApi.deleteNote(asked.client, asked.id) : callPageApi.saveNote(asked.client, asked));
      } catch (err) {
        end = refused(err) ? 'refused' : 'later';
      }
      if (end === 'later') break;
      if (phone.list.find((c) => c.id === asked.id) !== sent) continue; // changed again on the way: the newer wish goes next
      if (end === 'refused') logger.warn('ClientNotes', 'a note was refused: the client is not with this coach');
      swap(end === 'done' ? { done: (phone.step += 1) } : null);
      keep(phone);
      clients.add(asked.client);
    }
    phone.sending = null;
    for (const id of clients) void queryClient.invalidateQueries({ queryKey: callPageKey(id) });
    await phone.writes; // who waits for the send (sign-out) finds the phone's own list as it now is
  })();
  return phone.sending;
}

/** How many notes of this account are not on the server yet (the sign-out question names them). */
export async function countNotes(userId: string): Promise<number> {
  const phone = phoneNow();
  await phone.ready;
  return phone.owner === userId ? phone.list.filter((c) => c.done === undefined).length : 0;
}

/** One read of the server, and when it began: what the server took after that is not in it and still stands over it. */
export async function readWithNotes<T extends object>(read: () => Promise<T>): Promise<T & { began: number }> {
  const phone = phoneNow();
  await phone.ready;
  const began = phone.step;
  return { ...(await read()), began };
}

/** The changes of one client's notes that a read which began then does not have. */
export function useNoteChanges(clientId: string, began = 0): readonly Change[] {
  const list = useSyncExternalStore(listen, () => phoneNow().list, () => phoneNow().list);
  return useMemo(() => list.filter((c) => c.client === clientId && (c.done === undefined || c.done > began)), [list, clientId, began]);
}
export const waits = (changes: readonly Change[], id: string) => changes.some((c) => c.id === id && c.done === undefined);

const newest = (a: CallNote, b: CallNote) => (a.written_at < b.written_at ? 1 : a.written_at > b.written_at ? -1 : a.id < b.id ? 1 : -1);

/** The rows with what this phone holds over them, newest first. */
export function withChanges(rows: readonly CallNote[], changes: readonly Change[]): CallNote[] {
  return [...rows.filter((r) => !changes.some((c) => c.id === r.id)), ...changes.filter((c) => !c.gone).map(({ id, body, agreed, written_at }) => ({ id, body, agreed, written_at }))].sort(newest);
}

/** The notes of the page with what this phone holds over them: the three newest, the last one agreed, and how many there are. */
export function notesNow(notes: CallPage['notes'], changes: readonly Change[]): CallPage['notes'] {
  const known = [...notes.latest, ...(notes.agreed ? [notes.agreed] : [])];
  const all = withChanges(known, changes);
  const more = changes.reduce((n, c) => n + (c.gone ? (c.fresh ? 0 : -1) : c.fresh && !known.some((k) => k.id === c.id) ? 1 : 0), 0);
  return { latest: all.filter((n) => !n.agreed).slice(0, 3), agreed: all.find((n) => n.agreed) ?? null, total: Math.max(all.length, notes.total + more) };
}
