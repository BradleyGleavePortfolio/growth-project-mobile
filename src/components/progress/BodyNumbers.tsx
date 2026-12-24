/**
 * BodyNumbers — the "Body" row of Progress (progress-details/luxury.jpg):
 * up to four serif tabular numbers, an overline above and the unit below,
 * divided by vertical hairlines. No boxes, no colour per value.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '../../theme/ThemeProvider';
import { layout } from '../../theme/tokens';
import { FitText } from '../../ui/text/FitText';
import { QuietOverline } from '../../ui/sections/QuietSection';

export interface BodyNumberCell {
  key: string;
  label: string;
  value: string;
  unit?: string;
  testID?: string;
}

export default function BodyNumbers({ cells }: { cells: BodyNumberCell[] }): React.ReactElement | null {
  const { semanticColors: sc } = useTheme();
  if (cells.length === 0) return null;
  return (
    <View style={styles.row} testID="progress-body-numbers">
      {cells.map((cell, i) => (
        <View
          key={cell.key}
          accessible
          accessibilityLabel={`${cell.label} ${cell.value}${cell.unit ? ` ${cell.unit}` : ''}`}
          style={[styles.cell, i > 0 && { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: sc.border }]}
        >
          <QuietOverline style={styles.overline} numberOfLines={1}>{cell.label}</QuietOverline>
          <FitText
            testID={cell.testID}
            room={(w) => (w - 2 * layout.gutter) / cells.length - 8}
            maxFontSizeMultiplier={1.3}
            style={[styles.value, { color: sc.textPrimary }]}
          >
            {cell.value}
          </FitText>
          {cell.unit ? <QuietOverline style={styles.unit}>{cell.unit}</QuietOverline> : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'stretch', marginTop: 12 },
  cell: { flex: 1, alignItems: 'center', paddingHorizontal: 4 },
  overline: { marginBottom: 6, textAlign: 'center' },
  value: {
    fontFamily: 'CormorantGaramond_400Regular',
    fontWeight: '400',
    fontSize: 30,
    lineHeight: 38,
    fontVariant: ['lining-nums', 'tabular-nums'],
  },
  unit: { marginTop: 4, marginBottom: 0, textAlign: 'center' },
});
