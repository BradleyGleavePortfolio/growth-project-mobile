/** REAL-MENDS-1: "New workout with Roman" saves a workout before anything is in it. Left again with nothing in it, it goes. */
import type { QueryClient } from '@tanstack/react-query';
import { workoutBuilderApi, type WorkoutPlan } from '../../api/workoutBuilderApi';
import { NEW_WORKOUT_NAME } from '../../components/coach/ai-builder/aiBuilderCopy';
import { refreshSavedWorkouts } from '../../hooks/usePrograms';

/** As it was made for Roman, by the server's own copy. Anything the coach or Roman put in, and a place in a program, keeps it. */
const isEmpty = (p: WorkoutPlan): boolean => Array.isArray(p.exercises) && p.exercises.length === 0
  && p.name === NEW_WORKOUT_NAME && p.type === 'strength' && p.duration_estimate_minutes == null && !p.day_note && !p.program_id;

/** Without an answer it stays: an empty workout in the list is better than one that is missing. */
export async function dropIfEmpty(qc: QueryClient, planId: string): Promise<void> {
  try {
    if (!isEmpty((await workoutBuilderApi.getPlan(planId)).data)) return;
    await workoutBuilderApi.archivePlan(planId);
    void qc.invalidateQueries({ queryKey: ['workout-plans'] });
    refreshSavedWorkouts(qc);
  } catch {
    // It stays.
  }
}
