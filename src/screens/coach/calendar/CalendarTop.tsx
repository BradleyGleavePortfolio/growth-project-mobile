/**
 * COACH-WEEK-M: the forest top of the coach's calendar (K5 Style C, C_week): the title with its lines, the ring at the
 * right, the seven days and the text tabs. It only draws; the page passes every word. COACH-DAY-M uses it with a third tab.
 */
import React from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { DayLetter, DayMark, SegmentedRing, type SegmentState } from '../../../ui/charts/StyleCMarks';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { layout, radius, spacing, typography, withAlpha } from '../../../theme/tokens';
import { useTheme } from '../../../theme/ThemeProvider';
import { Masthead, mealStyles } from '../meals/mealUi';
import type { CalendarDay } from './calendarWeek';
import { Facts } from './RequestCard';

const RING = 94;
const GROWTH = 1.3; // how far words beside a drawn mark grow, as on the client file's head
const LETTER = 18; // pt: no letter of the title at 40 is wider on average

export function CalendarTabs<K extends string>({ tabs, value, onChange }: { tabs: [K, string][]; value: K; onChange: (tab: K) => void }) {
  const { semanticColors: sc } = useTheme();
  return (
    <View accessibilityRole="tablist" style={[mealStyles.tabs, styles.tabs]}>
      {tabs.map(([key, label]) => {
        const on = key === value;
        return (
          <Pressable key={key} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: on }} testID={`calendar-tab-${key}`}
            style={({ pressed }) => [mealStyles.tab, pressed && mealStyles.pressed]}
            onPress={() => { if (!on) { void HapticService.selection(); onChange(key); } }}>
            <Text style={[on ? typography.bodyMd : typography.body, mealStyles.tabText, { color: on ? sc.textOnAccent : sc.textOnMastheadMuted }]}>{label}</Text>
            <View style={[mealStyles.line, on && { backgroundColor: sc.data.leaf }]} />
          </Pressable>
        );
      })}
    </View>
  );
}

/** `big` over `small` in the middle; `small` alone takes up to three lines (the first week). `event`: see SegmentedRing. */
export interface TopRing { segments: SegmentState[]; label: string; big?: string; small: string; event?: string }

export function CalendarTop({ title, sub, line, ring, days, children }: { title: string; sub?: string | null; line?: string | null;
  /** 'waiting' while the week is read: a pale line and a pale ring stand where the real ones come. */
  ring?: TopRing | 'waiting' | null; days?: CalendarDay[]; children: React.ReactNode }) {
  const { semanticColors: sc } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const room = width - 2 * layout.gutter;
  const longest = Math.max(...title.split(' ').map((word) => word.length)) * LETTER;
  // The ring never presses the words together: at 320, with large text and beside a long name it goes under them.
  const under = width < 340 || fontScale > GROWTH || longest * fontScale > room - RING - styles.head.gap;
  const facts = { letter: 6.6, beside: ring && !under ? RING + styles.head.gap : 0 };
  const ink = { color: sc.textOnAccent };
  const muted = { color: sc.textOnMastheadMuted };
  const pale = withAlpha(sc.textOnAccent, 0.12);
  return (
    <Masthead underBar title={(
      <View style={[styles.head, under && styles.headUnder]} testID="calendar-top">
        <View style={under ? null : styles.words}>
          <Text accessibilityRole="header" maxFontSizeMultiplier={Math.max(1, Math.min(1.6, room / longest))} style={[mealStyles.title, ink]}>{title}</Text>
          {sub ? <Facts line={sub} {...facts} style={[typography.bodySmall, muted]} /> : null}
          {line ? <Facts line={line} {...facts} style={[typography.bodySmall, ink]} /> : null}
          {ring === 'waiting' ? <View style={[styles.paleLine, { backgroundColor: pale }]} /> : null}
        </View>
        {ring === 'waiting' ? <View style={[styles.paleRing, under && styles.middle, { borderColor: pale }]} testID="calendar-ring-waiting" /> : null}
        {ring && ring !== 'waiting' ? (
          <View style={under && styles.middle}>
            <SegmentedRing onDark size={RING} segments={ring.segments} label={ring.label} drawIndex={ring.segments.lastIndexOf('done')} event={ring.event} testID="calendar-ring">
              {ring.big ? <Text maxFontSizeMultiplier={1.15} style={[mealStyles.title, styles.big, ink]}>{ring.big}</Text> : null}
              <Text maxFontSizeMultiplier={1.05} style={[typography.caption, styles.small, muted]}>{ring.small}</Text>
            </SegmentedRing>
          </View>
        ) : null}
      </View>
    )}>
      {days ? (
        <View style={styles.days}>
          {days.map(({ date, state, label }) => (
            <View key={date.getDate()} style={styles.day}>
              <DayLetter onDark letter={'SMTWTFS'[date.getDay()]} state={state} />
              <DayMark onDark state={state} day={date.getDate()} label={label} testID={`calendar-day-${date.getDay()}`} />
            </View>
          ))}
        </View>
      ) : null}
      {children}
    </Masthead>
  );
}

const styles = StyleSheet.create({
  tabs: { flexWrap: 'wrap', columnGap: spacing['2xl'], rowGap: 0 },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  headUnder: { flexDirection: 'column', alignItems: 'stretch' },
  words: { flex: 1, gap: 2 },
  middle: { alignSelf: 'center' },
  paleLine: { width: 90, height: 12, borderRadius: radius.control, marginVertical: 5 }, // as high as the line of words it holds the place of
  paleRing: { width: RING, height: RING, borderRadius: radius.chip, borderWidth: RING / 10 },
  big: { fontSize: 36, lineHeight: 38, fontVariant: ['lining-nums'] },
  small: { maxWidth: 64, textAlign: 'center', lineHeight: 15, letterSpacing: 0 },
  days: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.md },
  day: { alignItems: 'center', gap: 2 },
});
