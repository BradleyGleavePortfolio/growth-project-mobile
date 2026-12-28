/**
 * The "How credits work" rows in the S3 look: an italic serif label over
 * one plain line, hairlines between the rows and none over the first (it has
 * the sheet's title over it). Each row reads as one sentence to
 * a screen reader ("What uses them. Roman and AI features, ...").
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../../theme/ThemeProvider';
import { typography } from '../../../theme/tokens';
import { useRomanVoiceFont } from '../../../screens/consultation/components';
import type { CreditGuideRow } from './creditCopy';

export default function CreditGuideRows({ rows, testID = 'credit-rows' }: { rows: readonly CreditGuideRow[]; testID?: string }) {
  const { semanticColors: sc } = useTheme();
  const italic = useRomanVoiceFont();
  return (
    <View testID={testID}>
      {rows.map((r, i) => (
        <View
          key={r.key}
          style={[styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: sc.border }]}
          accessible
          accessibilityLabel={`${r.label}. ${r.text}`}
          testID={`${testID}-${r.key}`}
        >
          <Text style={[styles.label, { color: sc.textPrimary, fontFamily: italic }]}>{r.label}</Text>
          <Text style={[styles.text, { color: sc.textPrimary }]}>{r.text}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { paddingVertical: 11 },
  label: { ...typography.h3, fontFamily: typography.h2.fontFamily, fontWeight: '400', lineHeight: 26 },
  text: { ...typography.body, lineHeight: 23, marginTop: 2 },
});
