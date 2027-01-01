/**
 * LAST-MENDS-6: whom this coach nudged today, so the client's row says "Nudged today" once the form is closed, also after
 * a new start of the app. The server has no list of a coach's own nudges (it counts them together with messages), so the
 * phone keeps its own: cacheStorage (cleared on sign-out), per coach, for the phone's day alone.
 */
import { useEffect, useMemo } from 'react';
import { create } from 'zustand';
import { cacheStorage } from '../storage/mmkv';
import { bucketDateLocal } from '../utils/date';

export const NUDGED_TODAY = 'Nudged today';
interface Kept { day: string; ids: string[] }
const useKept = create<{ byCoach: Record<string, Kept> }>(() => ({ byCoach: {} }));
const keyOf = (coachId: string) => `coach_nudged_today:${coachId}`;
const today = () => bucketDateLocal(new Date());
const ofToday = (k: Kept | undefined): string[] => (k?.day === today() ? k.ids : []);

const add = (coachId: string, ids: string[]): Kept => {
  const kept = { day: today(), ids: [...new Set([...ofToday(useKept.getState().byCoach[coachId]), ...ids])] };
  useKept.setState(({ byCoach }) => ({ byCoach: { ...byCoach, [coachId]: kept } }));
  return kept;
};

async function saved(coachId: string): Promise<string[]> {
  try {
    const raw = JSON.parse((await cacheStorage.getStringAsync(keyOf(coachId))) ?? 'null') as Kept | null;
    return raw && Array.isArray(raw.ids) ? ofToday(raw).filter((id) => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

/** The server took a nudge from this coach to this client. */
export async function markNudged(coachId: string | undefined, clientId: string): Promise<void> {
  if (!coachId) return;
  add(coachId, [clientId]); // on the row at once
  const kept = add(coachId, await saved(coachId)); // with those of today from before a new start
  await Promise.resolve(cacheStorage.set(keyOf(coachId), JSON.stringify(kept))).catch(() => undefined);
}

/** The clients this coach nudged today. */
export function useNudgedToday(coachId: string | undefined): ReadonlySet<string> {
  useEffect(() => {
    if (coachId) void saved(coachId).then((ids) => { if (ids.length) add(coachId, ids); });
  }, [coachId]);
  const kept = useKept((s) => (coachId ? s.byCoach[coachId] : undefined));
  const day = today(); // a list left open over midnight starts empty
  return useMemo(() => new Set(kept?.day === day ? kept.ids : []), [kept, day]);
}
