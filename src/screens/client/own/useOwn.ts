/** OWN-WORKOUT-M: the client's own workouts as Train shows them: those of the server, those this phone keeps, the one that is open, and what was done before. */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { workoutSyncEvents } from '../../../offline';
import { listUnsentWorkouts, type UnsentWorkout } from '../../../offline/unsentWorkouts';
import { loadOwnDraft } from '../../../storage/ownDraft';
import { logger } from '../../../utils/logger';
import { hasWork, type OpenOwn } from '../../../utils/own/ownSteps';
import { readOwn, readRounds, type OwnRow, type Past, type SavedOwn } from '../../../utils/own/ownWorkout';
import { workoutDay } from '../../../utils/workout/workoutDay';

const newestFirst = (a: { day: string }, b: { day: string }): number => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0);
/** Newest first. One the phone still has to send, or to send again, stands in place of the server's older one. */
export function mergedOwn(rows: readonly OwnRow[], unsent: readonly UnsentWorkout[]): SavedOwn[] {
  const here = unsent.flatMap(({ key, serverId, refused, body }) => {
    const own = readOwn({ ...(body as OwnRow), id: serverId ?? undefined });
    return own ? [{ ...own, key, refused }] : [];
  }).reverse();
  const replaced = new Set(here.map((own) => own.id).filter(Boolean));
  return [...here, ...rows.filter((row) => !replaced.has(row.id ?? null)).flatMap((row) => readOwn(row) ?? [])].sort(newestFirst);
}
/** All that was trained before, the coach's workouts too, newest first: what an own workout offers. */
function before(rows: readonly OwnRow[], own: readonly SavedOwn[]): Past[] {
  const mine = new Set(own.map(({ id }) => id));
  return [...own, ...rows.filter((row) => !mine.has(row.id ?? null)).map((row) => ({ id: row.id ?? null, day: workoutDay(row), rounds: readRounds(row) }))]
    .map(({ id, day, rounds }) => ({ id, day, rounds })).sort(newestFirst);
}

export function useOwn(rows: readonly OwnRow[], userId: string | undefined): { own: SavedOwn[]; open: OpenOwn | null; past: Past[] } {
  const [unsent, setUnsent] = useState<UnsentWorkout[]>([]);
  const [open, setOpen] = useState<OpenOwn | null>(null);
  const read = useCallback(() => {
    if (!userId) return;
    listUnsentWorkouts(userId).then(setUnsent, (err: unknown) => logger.warn('useOwn', 'the queue was not read', err));
    void loadOwnDraft(userId).then((draft) => setOpen(hasWork(draft) ? draft : null));
  }, [userId]);
  useFocusEffect(read);
  useEffect(() => {
    workoutSyncEvents.on('synced', read);
    workoutSyncEvents.on('queued', read);
    return () => { workoutSyncEvents.off('synced', read); workoutSyncEvents.off('queued', read); };
  }, [read]);
  const own = useMemo(() => mergedOwn(rows, unsent), [rows, unsent]);
  const past = useMemo(() => before(rows, own), [rows, own]);
  return { own, open, past };
}
