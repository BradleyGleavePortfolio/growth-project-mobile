import React, { useMemo } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme, ThemeColors } from '../../../theme/ThemeProvider';
import { layout, radius } from '../../../theme/tokens';

export function DateRangeSelector({
  selectedDays,
  onSelect,
}: {
  selectedDays: 7 | 30 | 90;
  onSelect: (days: 7 | 30 | 90) => void;
}) {
  const { colors } = useTheme();
  const drStyles = useMemo(() => makeDrStyles(colors), [colors]);
  const options: { label: string; value: 7 | 30 | 90 }[] = [
    { label: '7 days', value: 7 },
    { label: '30 days', value: 30 },
    { label: '90 days', value: 90 },
  ];
  return (
    <View style={drStyles.row}>
      {options.map((opt) => (
        <TouchableOpacity
          key={opt.value}
          style={[
            drStyles.chip,
            selectedDays === opt.value && drStyles.chipActive,
          ]}
          onPress={() => onSelect(opt.value)}
          accessibilityRole="button"
          accessibilityState={{ selected: selectedDays === opt.value }}
        >
          <Text
            style={[
              drStyles.chipText,
              selectedDays === opt.value && drStyles.chipTextActive,
            ]}
          >
            {opt.label}
          </Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

export const makeDrStyles = (colors: ThemeColors) =>
  StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: 8,
    paddingBottom: 12,
  },
  chip: {
    // As the chips of Logs (styles.foodReviewChip).
    minHeight: layout.touchMin,
    justifyContent: 'center',
    paddingVertical: 6,
    paddingHorizontal: 16,
    borderRadius: radius.chip,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  chipText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 12,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  chipTextActive: {
    color: colors.textOnPrimary, // Round 3: hex → token
  },

  });
