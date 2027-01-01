/** RUN-LOG-M: the runs Train shows: those of the server, those this phone keeps until there is a signal, and a clock that runs. */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { useQueries } from '@tanstack/react-query';
import { exerciseHistoryApi } from '../../../api/exerciseHistoryApi';
import { listUnsentWorkouts, workoutSyncEvents, type UnsentWorkout } from '../../../offline';
import { loadRunDraft } from '../../../storage/runDraft';
import { logger } from '../../../utils/logger';
import { YOUR_COACH, atStart, firstNameOrNull } from '../../../utils/userName';
import { readRun, type LoggedRunRow, type SavedRun } from '../../../utils/run/runLog';
import { isRunning, type RunAnswers } from '../../../utils/run/runAnswers';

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

export function useRuns(rows: readonly LoggedRunRow[], userId: string | undefined): { runs: SavedRun[]; clock: RunAnswers | null } {
  const [unsent, setUnsent] = useState<UnsentWorkout[]>([]);
  const [clock, setClock] = useState<RunAnswers | null>(null);
  const read = useCallback(() => {
    if (!userId) return;
    listUnsentWorkouts(userId).then(setUnsent, (err: unknown) => logger.warn('useRuns', 'the queue was not read', err));
    void loadRunDraft(userId).then((draft) => setClock(isRunning(draft) ? draft : null));
  }, [userId]);
  useFocusEffect(read);
  useEffect(() => {
    workoutSyncEvents.on('synced', read);
    workoutSyncEvents.on('queued', read);
    return () => { workoutSyncEvents.off('synced', read); workoutSyncEvents.off('queued', read); };
  }, [read]);
  const runs = useMemo(() => mergedRuns(rows, unsent), [rows, unsent]);
  return { runs, clock };
}

/** What the coach wrote back to a run, read where the app reads it already: in the history of its exercise. */
export function useRunComments(runs: readonly SavedRun[], on: boolean): (run: SavedRun | null) => { coach: string; body: string } | null {
  const names = [...new Set(runs.filter((run) => run.id).map((run) => run.kind.exercise))];
  const found = useQueries({
    queries: names.map((name) => ({
      queryKey: ['workouts', 'exercise-history', name], queryFn: () => exerciseHistoryApi.get(name), enabled: on, staleTime: 60_000, retry: false,
    })),
  });
  return (run) => {
    const said = run?.id ? found.flatMap(({ data }) => data?.sessions ?? []).find((one) => one.workout_id === run.id)?.coach_comments?.[0] : undefined;
    return said?.body ? { coach: firstNameOrNull(said.coach_name) ?? atStart(YOUR_COACH), body: said.body } : null;
  };
}
