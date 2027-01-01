/** RUN-LOG-M: the runs Train shows: those of the server and those this phone keeps until there is a signal. */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { exerciseHistoryApi } from '../../../api/exerciseHistoryApi';
import { workoutSyncEvents } from '../../../offline';
import { listUnsentWorkouts, type UnsentWorkout } from '../../../offline/unsentWorkouts';
import { logger } from '../../../utils/logger';
import { YOUR_COACH, atStart, firstNameOrNull } from '../../../utils/userName';
import { readRun, type LoggedRunRow, type SavedRun } from '../../../utils/run/runLog';

/** Newest first. A run the phone still has to send, or to send again, stands in place of the server's older one. */
export function mergedRuns(rows: readonly LoggedRunRow[], unsent: readonly UnsentWorkout[]): SavedRun[] {
  const here = unsent.flatMap(({ key, serverId, refused, body }) => {
    const run = readRun({ ...(body as LoggedRunRow), id: serverId ?? undefined });
    return run ? [{ ...run, key, refused }] : [];
  });
  const replaced = new Set(here.map((run) => run.id).filter(Boolean));
  const runs = rows.filter((row) => !replaced.has(row.id ?? null)).flatMap((row) => readRun(row) ?? []);
  const at = (run: SavedRun) => `${run.day} ${String(run.began ?? 0).padStart(15, '0')}`;
  return [...here, ...runs].sort((a, b) => (at(a) < at(b) ? 1 : at(a) > at(b) ? -1 : 0));
}
/** The newest of each kind. */
export const lastOfEachKind = (runs: readonly SavedRun[]): SavedRun[] => runs.filter((run, i) => runs.findIndex((one) => one.kind === run.kind) === i);

export function useRuns(rows: readonly LoggedRunRow[], userId: string | undefined): { runs: SavedRun[] } {
  const [unsent, setUnsent] = useState<UnsentWorkout[]>([]);
  const read = useCallback(() => {
    if (!userId) return;
    listUnsentWorkouts(userId).then(setUnsent, (err: unknown) => logger.warn('useRuns', 'the queue was not read', err));
  }, [userId]);
  useFocusEffect(read);
  useEffect(() => {
    workoutSyncEvents.on('synced', read);
    workoutSyncEvents.on('queued', read);
    return () => { workoutSyncEvents.off('synced', read); workoutSyncEvents.off('queued', read); };
  }, [read]);
  const runs = useMemo(() => mergedRuns(rows, unsent), [rows, unsent]);
  return { runs };
}

/** What the coach wrote back to a run, read where the app reads it already: in the history of its exercise. */
export function useRunComment(run: SavedRun | null, on: boolean): { coach: string; body: string } | null {
  const name = run?.kind.exercise ?? '';
  const { data } = useQuery({ queryKey: ['workouts', 'exercise-history', name], queryFn: () => exerciseHistoryApi.get(name), enabled: on && !!run?.id, staleTime: 60_000, retry: false });
  const said = run?.id ? data?.sessions?.find((one) => one.workout_id === run.id)?.coach_comments?.[0] : undefined;
  return said?.body ? { coach: firstNameOrNull(said.coach_name) ?? atStart(YOUR_COACH), body: said.body } : null;
}
