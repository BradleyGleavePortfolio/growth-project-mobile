// KpiTile — single metric tile for the Coach Command Center Overview screen.
//
// Displays a numeric value with a label. The value is always ink: data is
// monochrome, and a need is said in words through `subtext` (QA-COACH-HOME-131
// removed the red / gold value colours, which also failed contrast).
//
// Doctrine: numbers over adjectives. `value` must be a number or a formatted
// string (e.g. "71%"). No emoji.

import React from 'react';
import { View, Text, StyleSheet, ViewStyle } from 'react-native';
import { colors, lightTokens, spacing, typography, radius } from '../../theme/tokens';
import { FitText } from '../../ui/text/FitText';

/** What a number has in one of two tiles side by side: 16 at the sides of the page, 8 between them, the padding inside. */
const room = (width: number) => (width - 2 * spacing.lg - spacing.sm) / 2 - 2 * spacing.md;

interface KpiTileProps {
  label: string;
  value: string | number;
  /** Optional descriptor below the value (e.g. "of 14 clients"). */
  subtext?: string;
  testID?: string;
  style?: ViewStyle;
}

export default function KpiTile({
  label,
  value,
  subtext,
  testID,
  style,
}: KpiTileProps) {
  return (
    <View
      style={[styles.tile, style]}
      testID={testID}
      accessible
      accessibilityRole="text"
      accessibilityLabel={`${label}: ${value}${subtext ? `. ${subtext}` : ''}`}
    >
      <Text style={styles.label} numberOfLines={2}>
        {label}
      </Text>
      <FitText style={styles.value} room={room}>{String(value)}</FitText>
      {subtext ? (
        <Text style={styles.subtext} numberOfLines={1}>
          {subtext}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    flex: 1,
    // White with a fine line, as every card of Money. The line takes its point from the padding: a number keeps its room.
    backgroundColor: lightTokens.bgSurface,
    borderWidth: 1,
    borderColor: lightTokens.border,
    borderRadius: radius.card,
    padding: spacing.md - 1,
    minHeight: 88,
    justifyContent: 'space-between',
  },
  label: {
    ...typography.eyebrow,
    // charcoal on white is ~10.7:1 (WCAG AA).
    color: colors.charcoal,
    marginBottom: spacing.xs,
  },
  value: {
    ...typography.h2,
    color: colors.ink,
  },
  subtext: {
    ...typography.bodySmall,
    color: colors.charcoal,
    marginTop: 2,
  },
});
