/**
 * PLAN-DAY-LATER-M: a card with one choice of days, in place of the line over the day. It knows no plan: its rows and its
 * words come from outside, so that moving a day (PLAN-DAY-MOVE-M) asks with the same card.
 */
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, radius, schemeCard, spacing, typography } from '../../../theme/tokens';

export interface DayRow { key: string; title: string; under?: string }
interface WhichDaysCardProps {
  rows: DayRow[];
  set: string; // the key of the row that is chosen
  words: string[]; // under the rows, each on a line of its own
  off: boolean;
  onPick: (key: string) => void;
}

export function WhichDaysCard({ rows, set, words, off, onPick }: WhichDaysCardProps) {
  const sc = useTheme().semanticColors;
  const line = { borderColor: sc.border };
  return (
    <View style={[s.card, line, { backgroundColor: schemeCard.backgroundColor }]} testID="plan-which-days">
      <View accessibilityRole="radiogroup">
        {rows.map(({ key, title, under }) => {
          const on = key === set;
          return (
            <Pressable
              key={key} onPress={() => onPick(key)} disabled={off} testID={`plan-days-${key}`}
              accessibilityRole="radio" accessibilityLabel={under ? `${title}. ${under}` : title} accessibilityState={{ selected: on, checked: on, disabled: off }}
              style={[s.row, line, off && s.off]}
            >
              <View style={[s.round, { borderColor: sc.textMuted, backgroundColor: sc.bgSurface }, on && [s.on, { borderColor: sc.accent, backgroundColor: sc.textOnAccent }]]} />
              <View style={s.words}>
                <Text style={[typography.h4, { color: sc.textPrimary }]}>{title}</Text>
                {under ? <Text style={[typography.bodySmall, { color: sc.textMuted }]}>{under}</Text> : null}
              </View>
            </Pressable>
          );
        })}
      </View>
      <View style={s.foot}>
        {words.map((w) => <Text key={w} style={[typography.bodySmall, { color: sc.textPrimary }]}>{w}</Text>)}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.card, paddingHorizontal: spacing.lg, marginTop: spacing.xs, marginBottom: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: layout.touchMin, paddingVertical: 3, borderBottomWidth: StyleSheet.hairlineWidth },
  off: { opacity: 0.38 },
  round: { width: 22, height: 22, borderRadius: radius.chip, borderWidth: 1 },
  on: { borderWidth: 7 },
  words: { flexShrink: 0 },
  foot: { paddingVertical: spacing.sm },
});
