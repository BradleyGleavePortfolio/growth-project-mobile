import React from 'react';
import { StyleSheet, View } from 'react-native';
import { colors } from '../../theme/tokens';

export default function ProbeTanScreen(): React.ReactElement {
  return <View style={s.container}><View style={[s.fill, { backgroundColor: colors.cream }]} /><View style={s.screen} /></View>;
}
const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.cream },
  fill: { flex: 1 },
  screen: { flex: 1, backgroundColor: '#F5ECD7' },
});
