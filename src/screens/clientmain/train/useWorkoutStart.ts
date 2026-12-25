/**
 * The one way a client starts a coach's workout: Train's Start, the workout's page and the missed-day card's "Log it for
 * {day}" all open the logger with the plan rows and their names built here.
 * CLIENT-FRESH-READ-M: a tap while a read of the workout is on its first try waits for the answer, two seconds at most, so
 * the newest exercises start; then it goes on with what is on the phone. It holds on to the workout that was tapped.
 * A workout that is under way on this phone is drawn, and opened again, with the exercises it began with (startedWorkout).
 * Train has two start buttons and one wait: the first tap has it, and the other button is off until that wait is over.
 */
import { useCallback, useEffect, useId, useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { useExerciseNames } from '../../../hooks/useExerciseNames';
import { loadActiveWorkoutSession, type PersistedActiveWorkoutSession } from '../../../storage/activeWorkoutSession';
import { assignmentPrescription } from '../../../utils/workout/assignmentPrescription';
import { buildActiveWorkoutExercises } from '../../../utils/workout/buildActiveWorkout';
import { isInProgress, resumeParams, startedPlan } from '../../../utils/workout/startedWorkout';
import type { StartParams, TrainWorkout } from './TrainToday';

const READ_WAIT_MS = 2000;

/** A read on its first try. One that failed once already (no connection too) is worth no wait. */
export const firstTry = (read: { fetchStatus?: string; failureCount?: number }) => read.fetchStatus === 'fetching' && !read.failureCount;

/** The tap that waits: whose button it was, its workout, and whether the two seconds are over. */
type Held = { by: string; workout: TrainWorkout; logDay?: string; late: boolean } | null;
export type StartWait = [Held, Dispatch<SetStateAction<Held>>];
/** The one wait of a page with more than one start button; it hands it to each of them. */
export const useStartWait = (): StartWait => useState<Held>(null);

type Start = {
  /** The newest rows: a workout that is not in them is gone. */
  rows: ReadonlyArray<TrainWorkout>;
  /** A first try of the read of those rows runs. */
  reading?: boolean;
  /** Whose started workout to look for on this phone. */
  userId?: string;
  /** The page's one wait (useStartWait); without it the button has its own. */
  wait?: StartWait;
  open: (params: StartParams) => void;
};

export function useWorkoutStart(featured: TrainWorkout | null, { rows, reading = false, userId, wait, open }: Start) {
  const me = useId();
  const own = useStartWait();
  const [holding, setHeld] = wait ?? own;
  const held = holding?.by === me ? holding : null;
  const [look, setLook] = useState<{ userId: string; saved: PersistedActiveWorkoutSession | null } | null>(null);
  const newest = held && (rows.find((r) => r.id === held.workout.id) ?? null);
  /** The workout to draw: the one that was tapped, until it opens. */
  const workout = held ? newest ?? held.workout : featured;
  const saved = look && look.userId === userId && workout && !workout.completed_at && look.saved?.assignmentId === workout.id ? look.saved : null;
  const plan = useMemo(() => {
    if (!workout) return null;
    const now = assignmentPrescription(workout);
    return (saved && startedPlan(saved, now)) || { ...now, names: null, changedSince: false };
  }, [workout, saved]);
  const ids = useMemo(() => (plan && !plan.names ? plan.exercises.map((e) => e.exercise_external_id) : []), [plan]);
  // Start waits for the names: the session copies them at Start. A workout under way has its own.
  const lookup = useExerciseNames(ids);
  const names = plan?.names ?? lookup.names;
  const loading = lookup.loading;
  // The names a change speaks of (CLIENT-SEES-CHANGE-M): what was swapped or taken out, and the rows, to tell two ids of one
  // exercise apart. Start never waits for these, and a name that is not known stays unknown: never a stand-in.
  const told = useMemo(() => {
    const old = plan ? [...[...plan.changes.marks.values()].flatMap((m) => m.was?.exercise_external_id ?? []), ...plan.changes.removed] : [];
    return plan && old.length ? [...old, ...plan.exercises.map((e) => e.exercise_external_id)] : [];
  }, [plan]);
  const known = useExerciseNames(told).names;
  const resume = !!saved && !!workout && isInProgress(saved, [workout]);

  const openNow = (logDay?: string) => {
    if (!workout || !plan) return;
    const day = logDay ? { logDay } : null;
    if (resume && saved.exercisesJson) {
      open({ ...resumeParams(saved), ...day });
      return;
    }
    const exercises = buildActiveWorkoutExercises({ exercises: plan.exercises })
      .map((e) => ({ ...e, exerciseName: names[e.exerciseId] || e.exerciseName }));
    open({
      routineId: workout.workout_plan?.id ?? workout.workout_plan_id,
      routineName: plan.name,
      exercises: JSON.stringify(exercises),
      assignmentId: workout.id,
      ...day,
    });
  };
  /** One tap: true when it is taken, so the button can answer the finger at once. While it waits the button is off. */
  const start = (logDay?: string): boolean => {
    if (!workout || loading) return false;
    if (reading && !resume) setHeld((first) => first ?? { by: me, workout, logDay, late: false });
    else openNow(logDay);
    return true;
  };

  const waiting = held !== null;
  useEffect(() => {
    if (!waiting) return undefined;
    const timer = setTimeout(() => setHeld((h) => h && { ...h, late: true }), READ_WAIT_MS);
    return () => clearTimeout(timer);
  }, [waiting, setHeld]);
  const ready = held !== null && !loading && (held.late || !reading);
  useEffect(() => {
    if (!ready) return;
    setHeld(null);
    // Done or gone by now: nothing opens, and the page draws what is true.
    if (newest && !newest.completed_at) openNow(held?.logDay);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the wait is over, with what is on the phone then
  }, [ready]);
  // Every opening looks for the started workout (the last look stays until the new one lands). Leaving the page ends the
  // wait: nothing opens over another one.
  useFocusEffect(useCallback(() => {
    let live = true;
    const landed = (s: PersistedActiveWorkoutSession | null) => { if (live && userId) setLook({ userId, saved: s }); };
    if (userId) loadActiveWorkoutSession(userId).then((r) => landed(r?.session ?? null), () => landed(null));
    return () => { live = false; setHeld((h) => (h?.by === me ? null : h)); };
  }, [userId, setHeld, me]));

  /** `off`: another start button of this page waits. */
  return { workout, plan, names, nameOf: (id: string) => known[id], loading, waiting, off: holding !== null && !waiting, resume, start };
}
