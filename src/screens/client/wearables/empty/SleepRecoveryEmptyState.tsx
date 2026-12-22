/**
 * SleepRecoveryEmptyState — shown when the user has no S&R data yet. Per
 * Bradley LAW it is the SKELETON OF THE REAL LAYOUT (a recovery-ring outline +
 * card placeholders) with a value-first prompt + Connect CTA — NEVER a spinner,
 * NEVER a placeholder/not-yet-built message.
 *
 * Copy is reassurance-first (UX gate §5.6): "Connect a tracker and we'll show
 * your recovery story."
 */

import React, { useMemo } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import type { ThemeColors } from '../../../../theme/ThemeProvider';
import { colors as brand, layout, lightTokens, radius as corner, spacing, typography } from '../../../../theme/tokens';

export interface SleepRecoveryEmptyStateProps {
  colors: ThemeColors;
  /** Navigates to the Connections hub. Required — the CTA must do something. */
  onConnect: () => void;
  testID?: string;
}

export function SleepRecoveryEmptyState({ colors, onConnect, testID }: SleepRecoveryEmptyStateProps) {
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const size = 200;
  const strokeWidth = 14;
  const radius = (size - strokeWidth) / 2;

  return (
    <View style={styles.wrap} testID={testID ?? 'sleep-recovery-empty'}>
      {/* Skeleton of the real ring hero — outline only, no value. */}
      <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={size} height={size}>
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={lightTokens.data.trackLight}
            strokeWidth={strokeWidth}
            fill="none"
          />
        </Svg>
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <View style={styles.ringCenter}>
            <Ionicons name="moon-outline" size={40} color={brand.forest} />
          </View>
        </View>
      </View>

      <Text style={styles.title}>Connect a tracker to see your recovery story.</Text>
      <Text style={styles.subtitle}>
        Sleep stages, heart-rate variability and overnight breathing — all in one calm view.
      </Text>

      {/* Skeleton card placeholders below the ring. */}
      <View style={styles.skeletonCard} />
      <View style={styles.skeletonCard} />

      <TouchableOpacity
        style={styles.cta}
        onPress={onConnect}
        accessibilityRole="button"
        accessibilityLabel="Connect a tracker"
        testID="sleep-recovery-empty-cta"
      >
        <Text style={styles.ctaText}>Connect a tracker</Text>
      </TouchableOpacity>
    </View>
  );
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    wrap: { alignItems: 'center', paddingTop: spacing.xl, gap: spacing.md },
    ringCenter: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    title: {
      ...typography.h3,
      color: colors.textPrimary,
      textAlign: 'center',
      marginTop: 8,
    },
    subtitle: { ...typography.bodySmall, color: brand.graphite, textAlign: 'center' },
    skeletonCard: {
      width: '100%',
      height: 72,
      borderRadius: corner.card,
      backgroundColor: lightTokens.bgSurface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    cta: {
      marginTop: 8,
      backgroundColor: brand.forest,
      minHeight: layout.buttonHeight,
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.xl,
      borderRadius: corner.button,
      alignSelf: 'stretch',
      alignItems: 'center',
      justifyContent: 'center',
    },
    ctaText: { ...typography.bodyMd, color: lightTokens.textOnAccent, textAlign: 'center' },
  });
}

export default SleepRecoveryEmptyState;
