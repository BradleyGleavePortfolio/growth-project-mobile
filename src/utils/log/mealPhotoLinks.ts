/**
 * FOOD-PHOTO-M: the links to the client's photos of meals, by food. The day's read brings each food's photo with a link that
 * runs out after 15 minutes. Newer links stand here, in memory only: the one a photo comes back with when it is saved, and
 * those of a quiet read of the day when a link ran out or did not load. A sign-out lets all of them go.
 */
import { useSyncExternalStore } from 'react';
import { logApi } from '../../services/api';
import type { FoodLog, FoodPhoto } from '../../types';
import { authEvents } from '../authEvents';
import type { DailyLogEntry } from './dailyEntry';

const MINUTE = 60_000;
const links = new Map<string, FoodPhoto>();
const asked = new Map<string, number>(); // by day, when it was last read for its links
let account = 0;
let version = 0;
const told = new Set<() => void>();
const changed = () => {
  version += 1;
  told.forEach((tell) => tell());
};

const forgetAll = () => {
  account += 1;
  links.clear();
  asked.clear();
  changed();
};
authEvents.on('logout', forgetAll);
authEvents.on('login', forgetAll);

/** The server has this food's photo: the page that shows the food shows it at once. */
export function photoArrived(entryId: string, photo: FoodPhoto | null | undefined): void {
  if (!photo) return;
  links.set(entryId, photo);
  changed();
}

/**
 * New links for the photos of a day, once a minute at most. It says nothing and changes nothing else on the page: with no
 * answer the drawings stay, and the next read of the day brings the links too.
 */
export async function renewPhotos(date: string): Promise<void> {
  if (Date.now() - (asked.get(date) ?? 0) < MINUTE) return;
  asked.set(date, Date.now());
  const mine = account;
  try {
    const entries: unknown = (await logApi.getDaily(date)).data?.entries;
    if (account !== mine || !Array.isArray(entries)) return;
    (entries as DailyLogEntry[]).forEach((e) => { if (e?.photo) links.set(e.id, e.photo); });
    changed();
  } catch {
    /* no signal: the drawing stays */
  }
}

export interface FoundPhoto { entryId: string; date: string; photo: FoodPhoto }

/** The photo of the food that was logged last among these, with the link that lasts longest. */
function photoOf(logs: FoodLog[]): FoundPhoto | null {
  let found: { at: string; photo: FoundPhoto } | null = null;
  for (const l of logs) {
    const own = l.photo;
    const newer = links.get(l.id);
    const photo = own && newer ? (Date.parse(newer.expires_at) >= Date.parse(own.expires_at) ? newer : own) : newer ?? own;
    if (photo && (!found || l.createdAt >= found.at)) found = { at: l.createdAt, photo: { entryId: l.id, date: l.date, photo } };
  }
  return found?.photo ?? null;
}

const listen = (tell: () => void) => {
  told.add(tell);
  return () => { told.delete(tell); };
};
/** `photoOf` for a page that draws again when a link comes. */
export function useMealPhotos(): typeof photoOf {
  useSyncExternalStore(listen, () => version);
  return photoOf;
}
