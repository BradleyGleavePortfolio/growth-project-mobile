/** COACH-PACKAGE-PARTS-C-M: one round choice of the package form: no ground and a thin edge, the chosen one forest. */
import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useTheme } from '../../../../theme/ThemeProvider';
import { layout, radius, typography } from '../../../../theme/tokens';

export default function PickPill({ label, selected, onPress, disabled = false, accessibilityLabel }: {
  label: string; selected: boolean; onPress: () => void; disabled?: boolean; accessibilityLabel?: string;
}) {
  const { semanticColors: sc } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected, disabled }}
      style={({ pressed }) => [s.pill, { borderColor: sc.border }, selected && { backgroundColor: sc.accent, borderColor: sc.accent }, (disabled || pressed) && s.dim]}
    >
      <Text style={[s.text, { color: selected ? sc.textOnAccent : sc.textPrimary }]}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  // In a row that wraps, a long name takes a second line.
  pill: { minHeight: layout.touchMin, justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 8, borderWidth: 1, borderRadius: radius.chip },
  dim: { opacity: 0.6 },
  text: { ...typography.bodySmall, fontFamily: typography.micro.fontFamily, fontWeight: '600' },
});
