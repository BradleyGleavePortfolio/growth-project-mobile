/**
 * SleepRecoveryErrorState — shown when the samples query fails. Per Bradley LAW
 * (#36 surfaced failures, #50 graceful degradation): a clear, actionable retry +
 * a "last synced" line when cached data exists. NEVER a swallowed error, NEVER
 * a placeholder/not-yet-built message, NEVER a bare spinner.
 *
 * Copy stays calm and reassuring (UX gate §5.6) — we tell the user their data
 * is safe and offer a single obvious action.
 */

import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { ThemeColors } from '../../../../theme/ThemeProvider';
import { colors as brand, layout, lightTokens, radius, spacing, typography } from '../../../../theme/tokens';

export interface SleepRecoveryErrorStateProps {
  colors: ThemeColors;
  onRetry: () => void;
  /** Relative time of the last cached sync, e.g. "2 hours ago". Optional. */
  lastSyncedLabel?: string | null;
  testID?: string;
}

export function SleepRecoveryErrorState({
  onRetry,
  lastSyncedLabel,
  testID,
}: SleepRecoveryErrorStateProps) {
  const message = lastSyncedLabel
    ? `Showing your last synced data from ${lastSyncedLabel}.`
    : "The health server did not answer just now. Your data is safe — try again.";

  return (
    <View style={styles.wrap} testID={testID ?? 'sleep-recovery-error'}>
      <Ionicons name="cloud-offline-outline" size={36} color={brand.forest} />
      <Text style={styles.message} testID="sleep-recovery-error-message">
        {message}
      </Text>
      <TouchableOpacity
        style={styles.cta}
        onPress={onRetry}
        accessibilityRole="button"
        accessibilityLabel="Try again"
        testID="sleep-recovery-error-retry"
      >
        <Text style={styles.ctaText}>Try again</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: layout.gutter, paddingVertical: spacing['3xl'], gap: spacing.lg },
  message: { ...typography.body, color: brand.graphite, textAlign: 'center' },
  cta: {
    backgroundColor: brand.forest,
    minHeight: layout.buttonHeight,
    justifyContent: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing['2xl'],
    borderRadius: radius.button,
  },
  ctaText: { ...typography.bodyMd, color: lightTokens.textOnAccent, textAlign: 'center' },
});

export default SleepRecoveryErrorState;
