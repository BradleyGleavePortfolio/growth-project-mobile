import React, { useMemo } from 'react';
import { Text, useWindowDimensions, View } from 'react-native';
import { useTheme } from '../../../theme/ThemeProvider';
import { LARGE_TEXT, makeStyles } from './styles';
import { kcalText } from './thisWeek';

export function MacroCard({ label, value, target, unit }: {
  label: string; value: number; target?: number; unit: string;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const large = useWindowDimensions().fontScale > LARGE_TEXT;
  const pct = target && target > 0 ? Math.min(100, Math.round((value / target) * 100)) : 0;
  return (
    <View style={[styles.macroCard, large && styles.wholeRow]}>
      <Text style={styles.macroCardValue}>{kcalText(Math.round(value))}{unit}</Text>
      <Text style={styles.macroCardLabel}>{label}</Text>
      {target ? (
        <>
          <View style={styles.macroBarBg}>
            <View style={[styles.macroBarFill, { width: `${pct}%` }]} />
          </View>
          <Text style={styles.macroCardTarget}>{kcalText(target)}{unit}</Text>
        </>
      ) : null}
    </View>
  );
}
