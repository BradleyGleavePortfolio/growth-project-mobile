/**
 * useWorkoutsToday — what the rings Home reads of the client's training (RINGS-TODAY-M): on this phone the workout under
 * way and the finished ones the server has not answered for, then the server's two lists. The phone is read first and shown
 * at once, so a set marked in the logger is on Home with no signal too. A failed read keeps the last good one of the same
 * person and the same day; with none, null. It reads on focus, on a return to the app (`again`), when the day turns, and
 * when the queue has sent a workout.
 * Each good read of the coach's list also goes into the saved list Train, You and the Food day read (useMyWorkoutAssignments),
 * and Home holds that one: the phone closes the app in a gym with no signal, and opened again the ring counts from it.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { listSentAssignments, listUnsentCompletions, workoutSyncEvents, type UnsentCompletion } from '../../../offline';
import { workoutApi } from '../../../services/api';
import { queryClient } from '../../../services/queryClient';
import type { ClientWorkoutAssignmentWithPlan } from '../../../api/workoutBuilderApi';
import { readMyAssignments } from '../../../hooks/useWorkoutBuilder';
import { loadActiveWorkoutSession, type PersistedActiveWorkoutSession } from '../../../storage/activeWorkoutSession';
import { bucketDateLocal } from '../../../utils/date';
import { assignmentPlanName } from '../../../utils/workout/assignmentPrescription';
import { dayPlan } from '../../../utils/workout/nextAssignment';
import { drawnPlanName } from '../../../utils/workout/planDisplayName';
import { isInProgress } from '../../../utils/workout/startedWorkout';
import { assignmentDay } from '../../../utils/workout/workoutDay';
import { isWorkoutDoneToday, type WorkoutRowLike } from '../../../utils/workout/workoutDoneToday';
import type { KeptAssignments } from './movements';

/** The logger writes a change down half a second after it (ActiveWorkoutScreen PERSIST_DEBOUNCE_MS): Home looks once more. */
const LOGGER_HAS_WRITTEN_MS = 700;

/** useMyWorkoutAssignments's own key. */
const ASSIGNMENTS = ['assignments', 'me'];

export interface WorkoutsToday {
  history: WorkoutRowLike[] | null;
  assignments: ClientWorkoutAssignmentWithPlan[] | null;
  active: PersistedActiveWorkoutSession | null;
  unsent: UnsentCompletion[] | null;
  /** For the ring alone, once the server has not answered: the coach's list this phone keeps, when it is this person's and was read today. */
  kept: KeptAssignments | null;
  /** The server has answered, or has failed to: the page need not wait any longer. */
  settled: boolean;
}
/** `sent`: it has left the phone, and no list in hand was read since; `gone`: the read of the phone that no longer had it. */
type Sent = UnsentCompletion & { gone: number };
type Known = Omit<WorkoutsToday, 'kept'> & { userId?: string; day: string; sent: Sent[]; sentSince: string[] | null };

const nothing = (userId: string | undefined, day: string): Known =>
  ({ userId, day, history: null, assignments: null, active: null, unsent: null, sent: [], sentSince: null, settled: false });

/** The saved list, held and never asked for here: Home reads the server itself and puts its answer in. */
function useKeptList(userId: string | undefined, day: string): ClientWorkoutAssignmentWithPlan[] | null {
  const { data, dataUpdatedAt } = useQuery<ClientWorkoutAssignmentWithPlan[]>(
    { queryKey: ASSIGNMENTS, queryFn: readMyAssignments, enabled: false }, queryClient,
  );
  const good = !!userId && Array.isArray(data) && bucketDateLocal(new Date(dataUpdatedAt)) === day && data.every((a) => a?.client_id === userId);
  return good ? data : null;
}

export function useWorkoutsToday(userId: string | undefined, day: string, again: unknown): WorkoutsToday {
  const [known, setKnown] = useState<Known>(() => nothing(userId, day));
  const [sentNow, setSentNow] = useState(0);
  const asked = useRef({ userId, day });
  asked.current = { userId, day };
  const reads = useRef(0);
  const keptList = useKeptList(userId, day);

  /** Another person's answer, or yesterday's, never lands. */
  const learn = useCallback((change: (k: Known) => Partial<Known>) => {
    if (asked.current.userId !== userId || asked.current.day !== day) return;
    setKnown((was) => {
      const k = was.userId === userId && was.day === day ? was : nothing(userId, day);
      return { ...k, ...change(k) };
    });
  }, [userId, day]);

  const readPhone = useCallback(async (): Promise<number> => {
    if (!userId) return 0;
    const read = (reads.current += 1);
    // The workout under way first: one that is finished in between is in the queue by then.
    const active = (await loadActiveWorkoutSession(userId).catch(() => null))?.session ?? null;
    const unsent = await listUnsentCompletions(userId).catch(() => null);
    const sentSince = await listSentAssignments(userId).catch(() => null); // after it: one that is sent in between is here
    if (read !== reads.current) return read; // a newer look is on its way
    learn((k) => {
      if (!unsent) return { active, sentSince };
      const left = (k.unsent ?? []).filter((u) => !u.refused && !unsent.some((n) => n.key === u.key));
      return { active, unsent, sentSince, sent: [...k.sent.filter((s) => !unsent.some((n) => n.key === s.key)), ...left.map((u) => ({ ...u, gone: read }))] };
    });
    return read;
  }, [userId, learn]);

  useFocusEffect(useCallback(() => {
    if (!userId) return undefined;
    let over = false;
    void (async () => {
      // The server after the phone: a workout that is sent in between is in one of the two.
      const read = await readPhone();
      if (over) return;
      const [history, assignments] = await Promise.allSettled([workoutApi.getAll(20), readMyAssignments()]);
      if (over) return;
      if (assignments.status === 'fulfilled') queryClient.setQueryData(ASSIGNMENTS, assignments.value);
      learn((k) => ({
        settled: true,
        history: history.status === 'fulfilled' ? (history.value.data as WorkoutRowLike[] | undefined) || [] : k.history,
        assignments: assignments.status === 'fulfilled' ? assignments.value : k.assignments,
        sent: history.status === 'fulfilled' && assignments.status === 'fulfilled' ? k.sent.filter((s) => s.gone > read) : k.sent,
      }));
    })();
    const later = setTimeout(() => { void readPhone(); }, LOGGER_HAS_WRITTEN_MS);
    return () => {
      over = true;
      clearTimeout(later);
    };
  }, [userId, readPhone, learn, again, sentNow]));

  // The queue: 'queued', a row of it changed; 'synced', the server has something new. Home listens under the logger too.
  useEffect(() => {
    if (!userId) return undefined;
    const changed = () => { void readPhone(); };
    const synced = () => setSentNow((n) => n + 1);
    workoutSyncEvents.on('queued', changed);
    workoutSyncEvents.on('synced', synced);
    return () => {
      workoutSyncEvents.off('queued', changed);
      workoutSyncEvents.off('synced', synced);
    };
  }, [userId, readPhone]);

  const now = known.userId === userId && known.day === day ? known : nothing(userId, day);
  return {
    ...now, unsent: now.unsent && [...now.unsent, ...now.sent], kept: keptList && { list: keptList, sentSince: now.settled ? now.sentSince : null },
  };
}

/** What Home's one button is about. */
export interface WorkoutOffer {
  exists: boolean | 'loading';
  /** The saved workout to go on with. */
  active: PersistedActiveWorkoutSession | null;
  /** The coach's workout to start. */
  next: { id: string; name: string } | null;
  /** HOME-NEXT-STEP: no workout is left today: the next one to come, or null. Missing while one is left, or while nobody knows. */
  after?: { id: string; name: string; day: string } | null;
  hasCoachPlan: boolean;
  /** A workout was done today. */
  done?: boolean;
}

/**
 * CLIENT-DAY-FIXES-M, TRAIN-DONE: the rings Home offers the workout Train's day leads with (dayPlan), and never the next
 * day's. One that is finished and still on this phone is done. Once a workout is done today only another one of today is offered.
 */
export function workoutOffer({ history, assignments, active, unsent, settled }: WorkoutsToday, today: string): WorkoutOffer {
  const finished = unsent ?? [];
  const { lead: open, next } = dayPlan((assignments ?? []).filter((a) => !finished.some((u) => u.assignmentId === a.id)), today);
  const done = finished.some((u) => u.day === today) || isWorkoutDoneToday(history ?? [], today);
  const name = open && drawnPlanName(assignmentPlanName(open)?.trim(), 'home');
  // CLIENT-FRESH-READ-M: opened with nothing entered, and the coach changed its exercises since: nothing to resume.
  const saved = active && isInProgress(active, assignments) ? active : null;
  const left = !assignments || !!saved || (!!open && (!done || assignmentDay(open) === today));
  return {
    // Only two good lists with nothing on them say that there is no workout; a failed read keeps workouts reachable.
    exists: !settled ? 'loading' : !history || !assignments || history.length > 0 || finished.length > 0 || !!open || !!next || !!saved,
    active: saved,
    next: open && name && (!done || assignmentDay(open) === today) ? { id: open.id, name } : null,
    after: left ? undefined : next && { id: next.id, name: drawnPlanName(assignmentPlanName(next)?.trim() || 'Workout', 'home'), day: assignmentDay(next) },
    hasCoachPlan: !!assignments?.some((a) => !!a.workout_plan),
    done,
  };
}
