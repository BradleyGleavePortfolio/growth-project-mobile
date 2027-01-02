/**
 * SleepStagesCard — a stacked horizontal bar of the night's sleep stages.
 *
 * Bradley LAW: labels are PLAIN LANGUAGE ONLY — "REM", "Deep sleep",
 * "Light sleep", "Awake". No medical sleep-stage codes anywhere.
 *
 * The headline reports time asleep only (e.g. "6h 48m asleep").
 * Duration alone does not establish sleep quality.
 */

import React, { useMemo } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import type { ThemeColors } from '../../../../theme/ThemeProvider';
import { SrCard, useSrStyleC } from './SrCard';
import { RECOVERY_PALETTE } from '../recoveryTheme';
import { AWAKE_EDGE, STAGE_COLORS } from '../wearablesTheme';
import { formatMinutes, type SleepStagesView } from '../recoveryData';

export interface SleepStagesCardProps {
  stages: SleepStagesView | null;
  colors: ThemeColors;
  revealDelay?: number;
  /** What stands here without a night, for a coach who looks at a client. */
  emptyText?: string;
}

export function SleepStagesCard({ stages, colors, revealDelay = 0, emptyText }: SleepStagesCardProps) {
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const c = useSrStyleC();

  // Asleep = everything except "Awake"; no quality judgment from duration.
  const asleepMin =
    stages?.slices.filter((s) => s.key !== 'awake').reduce((sum, s) => sum + s.minutes, 0) ?? 0;
  const headline =
    stages && asleepMin > 0
      ? `${formatMinutes(asleepMin)} asleep`
      : emptyText ?? "Sleep stages appear once your tracker syncs a night";

  return (
    <SrCard title="Sleep stages" icon="bed-outline" colors={colors} revealDelay={revealDelay} testID="sleep-stages-card">
      <Text style={[styles.headline, c?.headline]} testID="sleep-stages-headline">
        {headline}
      </Text>

      {stages && stages.slices.length > 0 ? (
        <>
          <View style={styles.bar} accessibilityRole="image" accessibilityLabel={accessibilityFor(stages)}>
            {stages.slices.map((slice) => (
              <View
                key={slice.key}
                testID={`sleep-stage-${slice.key}`}
                style={[
                  { flex: Math.max(slice.fraction, 0.001), backgroundColor: STAGE_COLORS[slice.key] },
                  slice.key === 'awake' && [styles.hollow, styles.barEnd, stages.slices.length === 1 && styles.barStart],
                ]}
              />
            ))}
          </View>
          <View style={styles.legend}>
            {stages.slices.map((slice) => (
              <View key={slice.key} style={styles.legendItem}>
                <View testID={`sleep-stage-dot-${slice.key}`} style={[styles.dot, { backgroundColor: STAGE_COLORS[slice.key] }, slice.key === 'awake' && styles.hollow]} />
                <Text style={[styles.legendLabel, c?.legend]}>{slice.label}</Text>
                <Text style={[styles.legendValue, c?.note]}>{formatMinutes(slice.minutes)}</Text>
              </View>
            ))}
          </View>
        </>
      ) : (
        <View style={[styles.bar, { backgroundColor: RECOVERY_PALETTE.track }, c?.empty]} testID="sleep-stages-empty-bar" />
      )}
    </SrCard>
  );
}

function accessibilityFor(stages: SleepStagesView): string {
  const parts = stages.slices.map((s) => `${s.label} ${formatMinutes(s.minutes)}`);
  return `Sleep stages: ${parts.join(', ')}`;
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    headline: { fontSize: 15, fontWeight: '600', color: colors.textPrimary, marginBottom: 12 },
    bar: {
      flexDirection: 'row',
      gap: 2,
      height: 14,
      borderRadius: 7,
      overflow: 'hidden',
    },
    hollow: { borderWidth: 1.5, borderColor: AWAKE_EDGE },
    // Awake is the last in the bar: its edge follows the round end, and the other end too when it stands alone.
    barEnd: { borderTopRightRadius: 7, borderBottomRightRadius: 7 },
    barStart: { borderTopLeftRadius: 7, borderBottomLeftRadius: 7 },
    legend: { marginTop: 14, gap: 8 },
    legendItem: { flexDirection: 'row', alignItems: 'center' },
    dot: { width: 8, height: 8, borderRadius: 4, marginRight: 8 },
    legendLabel: { fontSize: 13, color: colors.textPrimary, flex: 1 },
    legendValue: { fontSize: 13, color: colors.textSecondary, fontVariant: ['tabular-nums'] },
  });
}

export default SleepStagesCard;
