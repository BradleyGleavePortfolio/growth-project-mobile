/** Back on a coach page's green top: give it to the shared Masthead as `trailing` (its own Back says another word). */
import React from 'react';
import { Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme/ThemeProvider';
import { mealStyles } from '../../screens/coach/meals/mealUi';

export default function GreenBack({ onPress, testID }: { onPress: () => void; testID?: string }) {
  const { semanticColors: sc } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Go back" hitSlop={8} testID={testID} onPress={onPress}
      style={({ pressed }) => [mealStyles.back, pressed && mealStyles.pressed]}>
      <Ionicons name="chevron-back" size={24} color={sc.textOnAccent} />
    </Pressable>
  );
}
