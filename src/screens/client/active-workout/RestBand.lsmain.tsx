/**
 * The rest between two sets as C2_rest draws it (WORKOUT-C-2-M): a forest band with a ring that empties, the time left
 * and two pills; on a narrow phone or with large text the pills go under the time (C2_rest_android360_130). It stands in
 * the live workout's foot above Finish, where it never scrolls out of sight and never moves a set row under the thumb.
 * It only draws: the timer, the alert of a locked phone and what the pills do are ActiveWorkoutScreen's.
 */
import React from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import HapticPressable from '../../../components/HapticPressable';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, radius } from '../../../theme/tokens';

const RING = 40;
const STROKE = 4;
const ROUND = Math.PI * (RING - STROKE);
const circle = { cx: RING / 2, cy: RING / 2, r: (RING - STROKE) / 2, strokeWidth: STROKE, fill: 'none' } as const;
/** The time beside it says the same, and nothing here speaks by itself while it runs. */
const UNSPOKEN = { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as const;

export function RestBand({ time, left, onAdd, onSkip }: { time: string; /** The share of the rest still to come, 0 to 1. */ left: number; onAdd: () => void; onSkip: () => void }) {
  const sc = useTheme().semanticColors;
  const { width, fontScale } = useWindowDimensions();
  const under = width < 360 || fontScale > 1.15;
  const light = { color: sc.textOnAccent };
  const pill = (words: string, label: string, onPress: () => void) => (
    <HapticPressable intent="light" onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={[s.pill, { borderColor: sc.surface.forestBandLine }]}>
      <Text style={[s.words, light]}>{words}</Text>
    </HapticPressable>
  );
  return (
    <View testID="rest-timer" style={[s.band, under && s.under, { backgroundColor: sc.surface.forestBand }]}>
      <View style={s.row}>
        <View testID="rest-ring" style={s.ring} {...UNSPOKEN}>
          <Svg width={RING} height={RING}>
            <Circle {...circle} testID="rest-ring-whole" stroke={sc.data.frameOnDark} />
            <Circle {...circle} testID="rest-ring-left" stroke={sc.data.leaf} strokeLinecap="round" strokeDasharray={`${left * ROUND} ${ROUND}`}
              transform={`rotate(-90 ${RING / 2} ${RING / 2})`} />
          </Svg>
        </View>
        <View>
          <Text style={[s.time, light]}>{time}</Text>
          <Text style={[s.rest, { color: sc.textOnMastheadMuted }]}>Rest</Text>
        </View>
      </View>
      <View style={s.row}>
        {pill('+30s', 'Add 30 seconds to rest timer', onAdd)}
        {pill('Skip', 'Skip rest timer', onSkip)}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  // 4 more than the foot's own gap: 12 over Finish.
  band: { minHeight: 60, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingVertical: 8, paddingHorizontal: 10, marginBottom: 12 - layout.footerItemGap, borderRadius: radius.card },
  under: { flexDirection: 'column', alignItems: 'flex-start', gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  ring: { width: RING, height: RING },
  time: { fontFamily: 'Inter_500Medium', fontVariant: ['tabular-nums'], fontSize: 22, lineHeight: 28, fontWeight: '500' },
  rest: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 16 },
  pill: { minHeight: layout.touchMin, justifyContent: 'center', paddingHorizontal: 14, borderWidth: 1, borderRadius: radius.chip },
  words: { fontFamily: 'Inter_500Medium', fontSize: 14, lineHeight: 20, fontWeight: '500' },
});
