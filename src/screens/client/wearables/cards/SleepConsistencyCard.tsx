/**
 * SleepConsistencyCard — bedtime / wake-time consistency over the last 7 days.
 *
 * Copy reports the measured bedtime span, without judging sleep quality.
 */

import React, { useMemo } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import type { ThemeColors } from '../../../../theme/ThemeProvider';
import { SrCard, useSrStyleC } from './SrCard';
import { RECOVERY_PALETTE } from '../recoveryTheme';
import { formatMinutes, type ConsistencyView } from '../recoveryData';

export interface SleepConsistencyCardProps {
  consistency: ConsistencyView;
  colors: ThemeColors;
  revealDelay?: number;
  /** What stands here without a night, for a coach who looks at a client. */
  emptyText?: string;
}

export function SleepConsistencyCard({ consistency, colors, revealDelay = 0, emptyText }: SleepConsistencyCardProps) {
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const c = useSrStyleC();
  // One night has no span: two dashes and the line with the number of nights say it all.
  const copy = consistency.nights === 0
    ? emptyText ?? 'Sleep times appear once your tracker syncs a night'
    : consistency.bedtimeSpreadMin === null ? null : `Bedtimes span ${formatMinutes(consistency.bedtimeSpreadMin)}`;

  return (
    <SrCard
      title="Sleep consistency"
      icon="time-outline"
      colors={colors}
      revealDelay={revealDelay}
      testID="sleep-consistency-card"
    >
      {copy ? <Text style={[styles.copy, c?.copy]} testID="consistency-copy">
        {copy}
      </Text> : null}
      <View style={[styles.statsRow, c?.stats]}>
        <View style={[styles.stat, c?.stat]}>
          <Text style={[styles.statLabel, c?.label]}>Bedtime window</Text>
          <Text style={[styles.statValue, c?.figure]} testID="consistency-bedtime">
            {consistency.bedtimeSpreadMin !== null ? `±${formatMinutes(Math.round(consistency.bedtimeSpreadMin / 2))}` : '—'}
          </Text>
        </View>
        <View style={[styles.stat, c?.stat]}>
          <Text style={[styles.statLabel, c?.label]}>Wake window</Text>
          <Text style={[styles.statValue, c?.figure]} testID="consistency-wake">
            {consistency.wakeSpreadMin !== null ? `±${formatMinutes(Math.round(consistency.wakeSpreadMin / 2))}` : '—'}
          </Text>
        </View>
      </View>
      {consistency.nights > 0 ? <Text style={[styles.footnote, c?.note]}>Across the last {consistency.nights} night{consistency.nights === 1 ? '' : 's'}</Text> : null}
    </SrCard>
  );
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    copy: { fontSize: 14, color: colors.textPrimary, marginBottom: 14, lineHeight: 20 },
    statsRow: { flexDirection: 'row', gap: 24 },
    stat: { flex: 1 },
    statLabel: { fontSize: 12, color: colors.textSecondary, marginBottom: 4 },
    statValue: { fontSize: 20, fontWeight: '600', color: RECOVERY_PALETTE.accent, fontVariant: ['tabular-nums'] },
    footnote: { fontSize: 11, color: colors.textSecondary, marginTop: 10 },
  });
}

export default SleepConsistencyCard;
