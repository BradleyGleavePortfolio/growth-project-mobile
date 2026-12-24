/**
 * COACH-HOURS-CHART-M: the coach's week on the green top of Your hours (K5 Style C, C_availability): the hours of the day
 * at the left, seven tracks from Monday, a leaf block for each stretch of hours, and an outline where time off takes some
 * of them this week. Plain Views over the sums of hoursWeek.ts. It holds no reads and asks for no navigator.
 */
import React, { useLayoutEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { useTheme } from '../../../theme/ThemeProvider';
import { spacing, typography, voiceFaces } from '../../../theme/tokens';
import { drawDay, hourLabel, offLine, scaleOf, spokenDay, TRACK, type Week } from './hoursWeek';

const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const CAP = 1.3; // the chart keeps its shape: its times and letters grow to here
const hidden = { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as const;

interface HoursChartProps {
  week: Week;
  /** The hours that time off takes this week. */
  cut: Week;
  /** The first read still runs and nothing is kept. */
  loading: boolean;
  /** The hours were read since the page opened: only then may a day say that it has none. */
  read: boolean;
  /** What the page opens with is in: from here a change is one that the coach made. */
  settled: boolean;
}

export function HoursChart({ week, cut, loading, read, settled }: HoursChartProps) {
  const { semanticColors: sc } = useTheme();
  const reduced = useReducedMotion();
  const scale = scaleOf(week);
  const days = week.map((hours, i) => (scale ? drawDay(hours, cut[i], scale) : []));
  const line = offLine(week, cut);

  // A change fades in; what the page opens with, and what its first reads bring, just stands there.
  const drawn = JSON.stringify(days);
  const before = useRef({ drawn, settled });
  const fade = useRef(new Animated.Value(1)).current;
  useLayoutEffect(() => {
    if (before.current.settled && before.current.drawn !== drawn && !reduced) {
      fade.setValue(0);
      Animated.timing(fade, { toValue: 1, duration: 150, useNativeDriver: true }).start();
    }
    before.current = { drawn, settled };
  }, [drawn, settled, reduced, fade]);

  const small = [s.small, { color: sc.textOnMastheadMuted }];
  return (
    <View style={s.chart} accessible={loading} accessibilityLabel={loading ? 'Loading your hours' : undefined}>
      <View style={s.row}>
        {scale ? (
          <View style={s.times} {...hidden}>
            {[scale.from, (scale.from + scale.to) / 2, scale.to].map((hour, i) => (
              <Text key={i} maxFontSizeMultiplier={CAP} style={small}>{hourLabel(hour * 60)}</Text>
            ))}
          </View>
        ) : null}
        <View style={s.days}>
          {days.map((blocks, i) => {
            const says = !loading && (read || week[i].length > 0);
            return (
              <View key={i} style={s.day} accessible={says} accessibilityLabel={says ? spokenDay(i, week[i], cut[i]) : undefined} {...(says ? null : hidden)}>
                <View style={[s.track, { backgroundColor: sc.surface.forestBand }]} testID="hours-track">
                  {/* This part fades, never a block itself: the last block can go in the same moment, and the fade would lose its view. */}
                  <Animated.View style={{ opacity: fade }}>
                    {blocks.map((block, n) => (
                      <View key={n} style={[s.block, { top: block.top, height: block.height, borderRadius: Math.min(s.track.borderRadius, block.height / 2) },
                        block.off ? { borderWidth: 1, borderColor: sc.data.plannedOnDark } : { backgroundColor: sc.data.leaf }]} />
                    ))}
                  </Animated.View>
                </View>
                <Text maxFontSizeMultiplier={CAP} style={[small, s.letter]} {...hidden}>{LETTERS[i]}</Text>
              </View>
            );
          })}
        </View>
      </View>
      {line ? <Text style={[typography.bodySmall, { color: sc.textOnAccent }]}>{line}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  chart: { marginTop: spacing.md, gap: spacing.md },
  row: { flexDirection: 'row', columnGap: spacing.lg },
  small: { ...typography.caption, letterSpacing: 0 },
  // In the flow, so the column is as wide as its widest time.
  times: { height: TRACK, justifyContent: 'space-between' },
  days: { flexGrow: 1, flexBasis: 0, flexDirection: 'row', justifyContent: 'space-between', columnGap: spacing.sm },
  day: { flexGrow: 1, flexBasis: 0, minWidth: 20, maxWidth: 30, rowGap: spacing.xs },
  track: { height: TRACK, borderRadius: 7 },
  block: { position: 'absolute', left: 0, right: 0 },
  letter: { fontFamily: voiceFaces.semibold, fontWeight: '600', textAlign: 'center' },
});
