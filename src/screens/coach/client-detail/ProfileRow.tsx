import React, { useMemo } from 'react';
import { Text, useWindowDimensions, View } from 'react-native';
import { useTheme } from '../../../theme/ThemeProvider';
import { LARGE_TEXT, makeStyles } from './styles';

export function ProfileRow({ label, value }: { label: string; value: string }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const large = useWindowDimensions().fontScale > LARGE_TEXT; // a value without room beside its label goes under it, at the right
  return (
    <View style={[styles.profileRow, large && styles.wraps]}>
      <Text style={styles.profileLabel}>{label}</Text>
      <Text style={[styles.profileValue, large && { marginLeft: 'auto' }]}>{value}</Text>
    </View>
  );
}
