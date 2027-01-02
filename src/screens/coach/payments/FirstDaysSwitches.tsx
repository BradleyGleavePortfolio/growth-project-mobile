import React from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { colors, typography } from '../../../theme/tokens';
import { useTheme } from '../../../theme/ThemeProvider';

export interface FirstDaysChoice { firstDays: boolean; firstDaysScan: boolean }
const COPY = {
  firstDays: ['Show the first 30 days', 'Clients on this package see their workouts, food and weekly averages from day 1 to day 30, and so do you. The page counts. It promises nothing.'],
  firstDaysScan: ['With a body scan', 'On day 1 and from day 30 they type in the numbers of a scan. The scan itself stays with them.'],
} as const;

/** THIRTY-DAYS: two switches of a package, saved with the rest of the form. The second one stands only under the first. */
export default function FirstDaysSwitches({ value, onChange }: { value: FirstDaysChoice; onChange: (next: FirstDaysChoice) => void }) {
  const sc = useTheme().semanticColors;
  const line = (key: keyof FirstDaysChoice) => {
    const [label, detail] = COPY[key];
    const on = value[key];
    const turn = (next: boolean) => onChange({ ...value, [key]: next });
    return (
      // The whole line is the target; the switch stays the one element a screen reader meets.
      <Pressable key={key} style={[s.row, { borderColor: sc.border }]} onPress={() => turn(!on)} accessible={false} testID={`package-${key}`}>
        <View style={s.words}>
          <Text style={[typography.bodyMd, { color: sc.textPrimary }]}>{label}</Text>
          <Text style={[typography.bodySmall, { color: colors.graphite }]}>{detail}</Text>
        </View>
        <Switch value={on} onValueChange={turn} trackColor={{ false: sc.border, true: sc.accent }} thumbColor={sc.textOnAccent} ios_backgroundColor={sc.border}
          accessibilityRole="switch" accessibilityLabel={label} accessibilityHint={detail} accessibilityState={{ checked: on }} />
      </Pressable>
    );
  };
  return <View style={s.all}>{line('firstDays')}{value.firstDays ? line('firstDaysScan') : null}</View>;
}

const s = StyleSheet.create({
  all: { marginTop: 12 },
  row: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  words: { flex: 1, gap: 2 },
});
