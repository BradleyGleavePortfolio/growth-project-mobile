/**
 * LINE-NOW-M: the one place where the workout asks for the clip of an exercise (LineWorkout, for the page in front). No clip
 * is known yet, so there is none, and the numbers take its place: never an empty frame. LINE-CLIPS-M answers here.
 */
import type { SessionExercise } from '../types';
import type { LineDraw } from './LinePage';

export function useClipSlot(_exercise: SessionExercise | undefined): LineDraw | null {
  return null;
}
