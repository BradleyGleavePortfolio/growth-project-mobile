/**
 * The week as seven dates that end with the client's today, a dot where food is logged. A tap opens the day; a swipe goes a week
 * back or forward, to the same weekday. Only the week in sight is drawn with its neighbours, and only it is read aloud.
 */
import React, { useEffect, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, radius, typography } from '../../../theme/tokens';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { formatDate } from '../../../utils/date';
import { dayOfMonth, plusDays, weekdayLetter } from '../../client/habits/ring/ringModel';
import { dateEdge, weeksBack, WEEKS } from './clientFood';

const CAP = 1.3;
const CIRCLE = 34;

export function WeekStrip({ day, today, logged, onDay }: { day: string; today: string; logged: ReadonlySet<string>; onDay: (day: string) => void }) {
  const sc = useTheme().semanticColors;
  const { width, fontScale } = useWindowDimensions();
  const still = useReducedMotion();
  const strip = useRef<ScrollView>(null);
  const circle = CIRCLE * Math.min(Math.max(fontScale, 1), CAP);
  const open = weeksBack(day, today);
  const at = (WEEKS - 1 - open) * width;
  const first = useRef({ x: at, y: 0 }).current;
  const drawn = useRef(false);
  const dragged = useRef(false);
  const show = (animated: boolean) => strip.current?.scrollTo({ x: at, y: 0, animated });
  useEffect(() => { if (drawn.current) show(!still); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <ScrollView
      ref={strip} horizontal pagingEnabled showsHorizontalScrollIndicator={false} testID="food-weeks" style={s.strip}
      contentOffset={first}
      onContentSizeChange={() => { drawn.current = true; show(false); }}
      onScrollBeginDrag={() => { dragged.current = true; }}
      onMomentumScrollEnd={({ nativeEvent }) => {
        if (!dragged.current) return; // the strip moved by itself, to a day that was tapped
        dragged.current = false;
        const week = WEEKS - 1 - Math.round(nativeEvent.contentOffset.x / width);
        if (week !== open) onDay(plusDays(day, 7 * (open - week)));
      }}
    >
      {Array.from({ length: WEEKS }, (_, i) => WEEKS - 1 - i).map((week) => (
        <View
          key={week} testID={`food-week-${week}`} style={[s.week, { width, paddingHorizontal: dateEdge(width) }]}
          importantForAccessibility={week === open ? 'auto' : 'no-hide-descendants'} accessibilityElementsHidden={week !== open} aria-hidden={week !== open}
        >
          {Math.abs(week - open) > 1 ? null : Array.from({ length: 7 }, (_, d) => plusDays(today, d - 6 - 7 * week)).map((date) => {
            const on = date === day;
            return (
              <Pressable
                key={date} onPress={() => { void HapticService.selection(); onDay(date); }} style={s.date}
                accessibilityRole="button" accessibilityState={{ selected: on }}
                accessibilityLabel={`${formatDate(date)}${logged.has(date) ? ', food logged' : ''}`}
              >
                <Text maxFontSizeMultiplier={CAP} style={[s.letter, { color: sc.textMuted }]}>{weekdayLetter(date)}</Text>
                {/* collapsable off: Android makes an empty box only when its colour comes, and then without its round corners. */}
                <View collapsable={false} style={[s.circle, { width: circle, height: circle }, on && { backgroundColor: sc.accent }]}>
                  <Text maxFontSizeMultiplier={CAP} style={[s.number, on ? [s.numberOn, { color: sc.textOnAccent }] : { color: sc.textPrimary }]}>{dayOfMonth(date)}</Text>
                </View>
                <View collapsable={false} style={[s.dot, logged.has(date) && { backgroundColor: sc.accent }]} />
              </Pressable>
            );
          })}
        </View>
      ))}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  strip: { flexGrow: 0 },
  week: { flexDirection: 'row', paddingTop: 8, paddingBottom: 2 },
  date: { flex: 1, minHeight: layout.touchMin, alignItems: 'center', gap: 4 },
  letter: { ...typography.caption, letterSpacing: 0 },
  circle: { borderRadius: radius.chip, alignItems: 'center', justifyContent: 'center' },
  number: { ...typography.bodyMd, fontSize: 15, lineHeight: 20, letterSpacing: 0, fontVariant: ['tabular-nums'] },
  numberOn: { fontFamily: 'Inter_600SemiBold', fontWeight: '600' },
  dot: { width: 4, height: 4, borderRadius: 2 },
});
