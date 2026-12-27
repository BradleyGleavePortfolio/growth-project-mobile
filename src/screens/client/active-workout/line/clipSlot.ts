/**
 * LINE-NOW-M: the one place where Now and Rest ask for the clip of an exercise. No clip is known yet, so there is none, and
 * the numbers take its place: never an empty frame. LINE-CLIPS-M answers here with a `clip` piece that draws it.
 */
import type { SessionExercise } from '../types';
import type { LineDraw } from './LinePage';

export function useClipSlot(_exercise: SessionExercise): LineDraw | null {
  return null;
}
