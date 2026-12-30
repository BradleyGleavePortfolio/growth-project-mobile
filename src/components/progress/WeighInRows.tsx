/**
 * WeighInRows — recent weigh-ins as hairline rows: the day on the left (with
 * the note under it when there is one), the weight in serif tabular figures
 * on the right. Read-only, like "Recent check-ins" in progress-details, but for a row with `onPress` (WEIGH-IN-FIX-M): one
 * button with an arrow. With `spoken` either row is one stop for a screen reader, which says that.
 */
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme/ThemeProvider';
import { typography } from '../../theme/tokens';
import { formatWeight } from './progressFormat';

export interface WeighInRow {
  id: string;
  day: string; // already formatted, e.g. "Wed 7 Oct"
  /** A number goes without its ".0"; a text stands as it is, so that every row of a list can have its tenth. */
  weight: number | string;
  notes?: string;
  onPress?: () => void;
  spoken?: string;
}

export default function WeighInRows({ rows, unit = 'lb' }: { rows: WeighInRow[]; unit?: 'lb' | 'kg' }): React.ReactElement {
  const { semanticColors: sc } = useTheme();
  return (
    <View testID="progress-weigh-ins">
      {rows.map((row, i) => {
        const style = [styles.row, i < rows.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: sc.border }];
        const inside = (<>
          <View style={styles.left}>
            <Text style={[styles.day, { color: sc.textPrimary }]}>{row.day}</Text>
            {row.notes ? (
              <Text style={[styles.note, { color: sc.textMuted }]} numberOfLines={1}>{row.notes}</Text>
            ) : null}
          </View>
          <Text style={[styles.weight, { color: sc.textPrimary }]}>
            {typeof row.weight === 'string' ? row.weight : formatWeight(row.weight)}
            <Text style={[styles.unit, { color: sc.textMuted }]}> {unit}</Text>
          </Text>
        </>);
        return row.onPress ? (
          <Pressable key={row.id} style={style} onPress={row.onPress} accessibilityRole="button" accessibilityLabel={row.spoken} testID={`weigh-in-${row.id}`}>
            {inside}
            <Ionicons name="chevron-forward" size={18} color={sc.textMuted} />
          </Pressable>
        ) : <View key={row.id} style={style} accessible={!!row.spoken} accessibilityLabel={row.spoken}>{inside}</View>;
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 56, paddingVertical: 12, gap: 16 },
  left: { flex: 1, gap: 2 },
  day: { ...typography.body, fontVariant: ['tabular-nums'] },
  note: { ...typography.bodySmall },
  weight: {
    fontFamily: 'CormorantGaramond_400Regular',
    fontWeight: '400',
    fontSize: 22,
    lineHeight: 28,
    fontVariant: ['lining-nums', 'tabular-nums'],
  },
  unit: { ...typography.bodySmall },
});
