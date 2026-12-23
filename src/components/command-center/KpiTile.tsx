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

interface KpiTileProps {
  label: string;
  value: string | number;
  /** Optional descriptor below the value (e.g. "of 14 clients"). */
  subtext?: string;
  testID?: string;
  style?: ViewStyle;
  /** On a forest card (Money, K4V3 Style A): no ground, the number in serif over its label; 'lead' is the card's first, larger one. */
  onForest?: boolean | 'lead';
}

export default function KpiTile({
  label,
  value,
  subtext,
  testID,
  style,
  onForest = false,
}: KpiTileProps) {
  const words = (
    <Text style={[styles.label, onForest && styles.labelOnForest]} numberOfLines={2}>
      {label}
    </Text>
  );
  return (
    <View
      style={[!onForest && styles.tile, style]}
      testID={testID}
      accessible
      accessibilityRole="text"
      accessibilityLabel={`${label}: ${value}${subtext ? `. ${subtext}` : ''}`}
    >
      {onForest ? null : words}
      <Text
        style={[styles.value, onForest && styles.valueOnForest, onForest === 'lead' && styles.lead]}
        numberOfLines={1}
        {...(onForest ? { adjustsFontSizeToFit: true, maxFontSizeMultiplier: 1.3 } : null)}
      >
        {value}
      </Text>
      {onForest ? words : null}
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
    backgroundColor: colors.cream,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    minHeight: 88,
    justifyContent: 'space-between',
  },
  label: {
    ...typography.eyebrow,
    // charcoal on cream is ~7.4:1 (WCAG AA); stone was ~2.1:1.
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
  labelOnForest: { ...typography.bodySmall, textTransform: 'none', color: lightTokens.textOnMastheadMuted, marginBottom: 0 },
  valueOnForest: { ...typography.h1, fontVariant: ['lining-nums'], color: lightTokens.textOnAccent },
  lead: { fontSize: 40, lineHeight: 50 },
});
