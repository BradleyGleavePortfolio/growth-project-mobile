import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, type ThemeColors } from '../../../theme/ThemeProvider';

// The chips of both client pickers. Every one has rows (utils/workout/exerciseSearch.ts).
export const MUSCLES = [
  'All',
  'chest',
  'back',
  'shoulders',
  'legs',
  'biceps',
  'triceps',
  'core',
  'full body',
  'cardio',
  'stretching',
];

// Muscle-group palette — built from theme colors at component scope so the
// mapping always reflects the active theme.
export function makeMuscleColors(colors: ThemeColors): Record<string, string> {
  return {
    chest: colors.error,
    back: colors.info,
    shoulders: colors.warning,
    legs: colors.muscleLegs,
    biceps: colors.streak,
    triceps: colors.muscleTriceps,
    core: colors.muscleCore,
    'full body': colors.muscleFullBody,
    cardio: colors.muscleCardio,
    stretching: colors.textMuted,
  };
}

export function lookupMuscleColor(map: Record<string, string>, muscle: string, fallback: string): string {
  return map[muscle.toLowerCase()] ?? fallback;
}

/** The coloured square of a row: its muscle's colour. The list has no pictures. */
export function ExerciseImage({ muscle, size = 80 }: { muscle: string; size?: number }) {
  const { colors } = useTheme();
  const muscleColors = useMemo(() => makeMuscleColors(colors), [colors]);
  const bgColor = lookupMuscleColor(muscleColors, muscle, colors.textSecondary);
  return (
    <View
      style={[
        exerciseImageStyles.placeholder,
        { width: size, height: size, borderRadius: 4, backgroundColor: bgColor },
      ]}
    >
      <Ionicons name="barbell-outline" size={size * 0.45} color="rgba(255,255,255,0.9)" />
    </View>
  );
}

export const exerciseImageStyles = StyleSheet.create({
  placeholder: {
    justifyContent: 'center',
    alignItems: 'center',
  },
});
