/**
 * RUN-LOG-M: the runs Train shows: those of the server, those this phone keeps until there is a signal, and a clock that runs.
 * OWN-WORKOUT-M: and the same of the client's own workouts, the one that is open, and what was done before.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { exerciseHistoryApi } from '../../../api/exerciseHistoryApi';
import { workoutSyncEvents } from '../../../offline';
import { listUnsentWorkouts, type UnsentWorkout } from '../../../offline/unsentWorkouts';
import { loadOwnDraft } from '../../../storage/ownDraft';
import { loadRunDraft } from '../../../storage/runDraft';
import { logger } from '../../../utils/logger';
import { YOUR_COACH, atStart, firstNameOrNull } from '../../../utils/userName';
import { readRun, type LoggedRunRow, type SavedRun } from '../../../utils/run/runLog';
import { isRunning, type RunAnswers } from '../../../utils/run/runAnswers';
import { hasWork, type OpenOwn } from '../../../utils/own/ownSteps';
import { readOwn, readRounds, type OwnRow, type Past, type SavedOwn } from '../../../utils/own/ownWorkout';
import { workoutDay } from '../../../utils/workout/workoutDay';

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
/** The same of the client's own workouts. */
export function mergedOwn(rows: readonly OwnRow[], unsent: readonly UnsentWorkout[]): SavedOwn[] {
  const here = unsent.flatMap(({ key, serverId, refused, body }) => {
    const own = readOwn({ ...(body as OwnRow), id: serverId ?? undefined });
    return own ? [{ ...own, key, refused }] : [];
  }).reverse();
  const replaced = new Set(here.map((own) => own.id).filter(Boolean));
  return [...here, ...rows.filter((row) => !replaced.has(row.id ?? null)).flatMap((row) => readOwn(row) ?? [])].sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0));
}
/** All that was trained before, the coach's workouts too, newest first: what an own workout offers. */
function before(rows: readonly OwnRow[], own: readonly SavedOwn[]): Past[] {
  const mine = new Set(own.map(({ id }) => id));
  return [...own, ...rows.filter((row) => !mine.has(row.id ?? null)).map((row) => ({ id: row.id ?? null, day: workoutDay(row), rounds: readRounds(row) }))]
    .map(({ id, day, rounds }) => ({ id, day, rounds })).sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0));
}
/** The newest of each kind. */
export const lastOfEachKind = (runs: readonly SavedRun[]): SavedRun[] => runs.filter((run, i) => runs.findIndex((one) => one.kind === run.kind) === i);

export function useRuns(rows: readonly OwnRow[], userId: string | undefined): { runs: SavedRun[]; clock: RunAnswers | null; own: SavedOwn[]; openOwn: OpenOwn | null; past: Past[] } {
  const [unsent, setUnsent] = useState<UnsentWorkout[]>([]);
  const [clock, setClock] = useState<RunAnswers | null>(null);
  const [openOwn, setOpenOwn] = useState<OpenOwn | null>(null);
  const read = useCallback(() => {
    if (!userId) return;
    listUnsentWorkouts(userId).then(setUnsent, (err: unknown) => logger.warn('useRuns', 'the queue was not read', err));
    void loadRunDraft(userId).then((draft) => setClock(isRunning(draft) ? draft : null));
    void loadOwnDraft(userId).then((draft) => setOpenOwn(hasWork(draft) ? draft : null));
  }, [userId]);
  useFocusEffect(read);
  useEffect(() => {
    workoutSyncEvents.on('synced', read);
    workoutSyncEvents.on('queued', read);
    return () => { workoutSyncEvents.off('synced', read); workoutSyncEvents.off('queued', read); };
  }, [read]);
  const runs = useMemo(() => mergedRuns(rows, unsent), [rows, unsent]);
  const own = useMemo(() => mergedOwn(rows, unsent), [rows, unsent]);
  const past = useMemo(() => before(rows, own), [rows, own]);
  return { runs, clock, own, openOwn, past };
}

export const useRunComment = (run: SavedRun | null, on: boolean) => useWorkoutComment(run?.kind.exercise ?? '', run?.id, on);
/** What the coach wrote back to a workout, read where the app reads it already: in the history of its (first) exercise. */
export function useWorkoutComment(name: string, id: string | null | undefined, on: boolean): { coach: string; body: string } | null {
  const { data } = useQuery({ queryKey: ['workouts', 'exercise-history', name], queryFn: () => exerciseHistoryApi.get(name), enabled: on && !!id && !!name, staleTime: 60_000, retry: false });
  const said = id ? data?.sessions?.find((one) => one.workout_id === id)?.coach_comments?.[0] : undefined;
  return said?.body ? { coach: firstNameOrNull(said.coach_name) ?? atStart(YOUR_COACH), body: said.body } : null;
}
