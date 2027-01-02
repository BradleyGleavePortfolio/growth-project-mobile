/**
 * COACH-WEEK-M: the forest top of the coach's calendar (K5 Style C, C_week): the title with its lines, the ring at the
 * right, the seven days and the text tabs. It only draws; the page passes every word.
 * COACH-DAY-M: the days are buttons, and with the tabs they can stand apart from the title (the pinned part of CalendarPage).
 */
import React from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { DayLetter, DayMark, SegmentedRing, type SegmentState } from '../../../ui/charts/StyleCMarks';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { brand, layout, radius, spacing, typography, withAlpha } from '../../../theme/tokens';
import { useTheme } from '../../../theme/ThemeProvider';
import { Masthead, mealStyles } from '../meals/mealUi';
import { drawn } from './CalendarTimeline';
import { wide } from './calendarDay';
import { sameDay, type CalendarDay } from './calendarWeek';
import { Facts } from './RequestCard';

const RING = 94;
const GROWTH = 1.3; // how far words beside a drawn mark grow, as on the client file's head
const LETTER = 18; // pt: no letter of the title at 40 is wider on average, but those of "Wednesday," (DayTop: 20)
const TAB = 17; // pt: the words of the tabs
const [NEAR, FAR] = [10, spacing.xl]; // between two of them

export function CalendarTabs<K extends string>({ tabs, value, onChange }: { tabs: [K, string][]; value: K; onChange: (tab: K) => void }) {
  const { semanticColors: sc } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  // All words in one row: they grow with the text only as far as it holds them, then they stand closer.
  const words = tabs.reduce((sum, [, label]) => sum + wide(label, TAB), 0);
  const [room, gaps] = [width - 2 * layout.gutter - tabs.length, Math.max(1, tabs.length - 1)]; // a phone rounds each width up to its next pixel
  const cap = Math.max(1, Math.min(GROWTH, (room - gaps * NEAR) / words));
  const scale = Math.min(fontScale, cap);
  const columnGap = Math.max(NEAR, Math.min(FAR, (room - words * scale) / gaps));
  // As high as with words at their largest: the page under it stays where it is when a number comes to a tab or goes.
  const minHeight = Math.max(layout.touchMin, Math.ceil(typography.body.lineHeight * Math.min(fontScale, GROWTH)) + mealStyles.line.height + mealStyles.line.marginTop);
  return (
    <View accessibilityRole="tablist" style={[mealStyles.tabs, styles.tabs, { columnGap }]}>
      {tabs.map(([key, label]) => {
        const on = key === value;
        const short = Math.ceil(Math.max(0, layout.touchMin - wide(label, TAB) * scale)) + 1; // "Day" reaches into the side margin: 44 to the finger
        return (
          <Pressable key={key} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: on }} testID={`calendar-tab-${key}`}
            style={({ pressed }) => [mealStyles.tab, { minHeight }, short > 1 && { marginLeft: -short, paddingLeft: short }, pressed && mealStyles.pressed]}
            onPress={() => { if (!on) { void HapticService.selection(); onChange(key); } }}>
            <Text maxFontSizeMultiplier={cap} style={[on ? typography.bodyMd : typography.body, mealStyles.tabText, { color: on ? sc.textOnAccent : sc.textOnMastheadMuted }]}>{label}</Text>
            <View collapsable={false} style={[mealStyles.line, on && { backgroundColor: sc.data.leaf }]} />
          </Pressable>
        );
      })}
    </View>
  );
}

/** `big` over `small` in the middle; `small` alone takes up to three lines (the first week). `event`: see SegmentedRing. */
export interface TopRing { segments: SegmentState[]; label: string; big?: string; small: string; event?: string }

/** Monday to Sunday, each a button of 44 with its letter over its mark; `chosen`: the day the page shows, on a soft box. */
export function CalendarDays({ days, chosen, onDay }: { days: CalendarDay[]; chosen?: Date; onDay: (day: Date) => void }) {
  const { semanticColors: sc } = useTheme();
  // Seven times 44: on a phone 320 wide they reach into the side margins.
  const edge = Math.max(4, (7 * layout.touchMin - (useWindowDimensions().width - 2 * layout.gutter)) / 2);
  const light = { color: sc.textOnAccent };
  return (
    <View style={[styles.days, chosen && styles.near, { marginHorizontal: -edge }]}>
      {days.map(({ date, state, label }) => {
        const on = !!chosen && sameDay(date, chosen);
        const letter = 'SMTWTFS'[date.getDay()];
        return (
          <Pressable key={date.getDate()} accessibilityRole="button" accessibilityLabel={label} accessibilityState={chosen ? { selected: on } : undefined} testID={`calendar-day-${date.getDay()}`}
            onPress={() => { void HapticService.selection(); onDay(date); }} style={({ pressed }) => [styles.day, on && { backgroundColor: brand[500] }, pressed && mealStyles.pressed]}>
            <View {...drawn} style={styles.mark}>
              {on ? <Text maxFontSizeMultiplier={GROWTH} style={[typography.caption, light, state === 'missed' && styles.struck]}>{letter}</Text> : <DayLetter onDark letter={letter} state={state} />}
              <View>
                <DayMark onDark state={state} day={date.getDate()} label={label} />
                {/* The quiet numbers are too dark on the box: the light one lies over them. */}
                {on && (state === 'rest' || state === 'missed') ? <View style={styles.over}><Text maxFontSizeMultiplier={GROWTH} style={[styles.number, light]}>{date.getDate()}</Text></View> : null}
              </View>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

export function CalendarTop({ title, letter = LETTER, sub, line, ring, days, onDay, children }: { title: string; letter?: number; sub?: string | null; line?: string | null;
  /** 'waiting' while the week is read: a pale line and a pale ring stand where the real ones come. */
  ring?: TopRing | 'waiting' | null; days?: CalendarDay[]; onDay?: (day: Date) => void; children: React.ReactNode }) {
  const { semanticColors: sc } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const room = width - 2 * layout.gutter;
  const longest = Math.max(...title.split(' ').map((word) => word.length)) * letter;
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
          <Text accessibilityRole="header" maxFontSizeMultiplier={Math.max(1, Math.min(1.6, room / longest))} style={[mealStyles.title, styles.title, ink]}>{title}</Text>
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
      {days && onDay ? <CalendarDays days={days} onDay={onDay} /> : null}
      {children}
    </Masthead>
  );
}

const styles = StyleSheet.create({
  tabs: { flexWrap: 'wrap', rowGap: 0 },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  headUnder: { flexDirection: 'column', alignItems: 'stretch' },
  words: { flex: 1, gap: 2 },
  title: { fontVariant: ['lining-nums'] },
  middle: { alignSelf: 'center' },
  paleLine: { width: 90, height: 12, borderRadius: radius.control, marginVertical: 5 }, // as high as the line of words it holds the place of
  paleRing: { width: RING, height: RING, borderRadius: radius.chip, borderWidth: RING / 10 },
  big: { fontSize: 36, lineHeight: 38, fontVariant: ['lining-nums'] },
  small: { maxWidth: 64, textAlign: 'center', lineHeight: 15, letterSpacing: 0 },
  // The room of the box around a day is taken from the gaps, so that letters and marks stand where they stood without it.
  days: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.md - 4, marginBottom: -5 },
  near: { marginBottom: -9 }, // the drawing 42b has the tabs nearer to the box of the chosen day
  day: { width: layout.touchMin, paddingTop: 4, paddingBottom: 5, borderRadius: radius.button },
  mark: { alignItems: 'center', gap: 2 },
  struck: { textDecorationLine: 'line-through' },
  over: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  number: { ...typography.bodyMd, fontSize: 15, lineHeight: 20, fontVariant: ['tabular-nums'] }, // as DayMark draws it
});
