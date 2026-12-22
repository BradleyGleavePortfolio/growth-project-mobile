import React from 'react';
import { StyleSheet } from 'react-native';
import { useTheme } from '../../theme/useTheme';
import { QuietText as Text } from '../../ui/progress/QuietBar';

/** D-OFF: the credit the Open Food Facts licence asks for, once under a list that shows one of its foods. */
export default function OpenFoodFactsCredit() {
  const { semanticColors: sc } = useTheme();
  return (
    <Text style={[styles.credit, { color: sc.textMuted }]}>Contains information from Open Food Facts, made available under the Open Database License (ODbL).</Text>
  );
}

const styles = StyleSheet.create({
  // Small print under the list, Inter 13 muted (the row line's type).
  credit: { fontSize: 13, lineHeight: 18.2, textAlign: 'center', marginTop: 12 },
});
