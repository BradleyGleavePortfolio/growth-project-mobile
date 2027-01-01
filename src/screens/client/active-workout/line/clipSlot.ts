/**
 * LINE-CLIPS-M: the one place where the pages of the workout ask for the clip of an exercise: the piece that draws it, or null
 * for the page without one. A tap on the clip opens "How to do it".
 */
import { createElement } from 'react';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import type { WorkoutStackParamList } from '../../../../navigation/ClientNavigator';
import { ClipPlayer } from './ClipPlayer';
import type { LineDraw } from './LinePage';
import { useClip, type ClipOf } from './useClips';

/** NEW, spoken only. */
export const howItGoes = (name: string) => `${name}, how it goes`;

export function useClipSlot(exercise: ClipOf | null | undefined): LineDraw | null {
  const navigation = useNavigation<NavigationProp<WorkoutStackParamList>>();
  const clip = useClip(exercise);
  if (!exercise || !clip) return null;
  const { id, shape, player, onFirstPicture } = clip;
  // The page before a workout also stands in Home and in the Calendar, which do not hold the exercise's page: no tap there.
  const pages: string[] | undefined = navigation.getState?.()?.routeNames;
  const onPress = !pages || pages.includes('ExerciseDetail') ? () => navigation.navigate('ExerciseDetail', { idOrSlug: id }) : undefined;
  return {
    kind: 'clip',
    shape,
    draw: (_row, colors) => createElement(ClipPlayer, { player, spoken: howItGoes(exercise.exerciseName), color: colors.panel, onFirstPicture, onPress }),
  };
}
