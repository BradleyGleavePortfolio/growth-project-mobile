/**
 * COACH-MONTH-M: the tab Month of the coach's calendar (sheet 42, drawing 2): a grid that says how full each day is,
 * where a request waits and which days are off, and the chosen day whole under it. Above 130 percent text a list takes
 * the place of the grid. It only draws and asks for no navigator; WeekPage.tsx hands in what a press does and `note`,
 * all there is to say about the read. Everything it says about it stands under the grid, which stays where it is.
 */
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useCoachMonth } from '../../../hooks/useCoachMonth';
import { brand, colors, gold, layout, radius, spacing, typography, voiceFaces } from '../../../theme/tokens';
import { useTheme } from '../../../theme/ThemeProvider';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { useCoachItalic } from '../../client/workouts/workoutStyleC';
import { mealStyles } from '../meals/mealUi';
import { CalendarTimeline, LETTER, PressRow, drawn } from './CalendarTimeline';
import { Facts, cardStyles } from './RequestCard';
import { FURTHEST, dayRow, dayWords, firstDay, longDay, monthAt, monthDays, monthsFrom, offWords, rowWords, type MonthDay } from './calendarMonth';
import { clock, dayAt, dayName, namesOf, sameDay, type Placed } from './calendarWeek';

const LARGE = 1.3; // above it the numbers of a day have no room beside each other: a list stands in place of the grid

/** The month that stands: which one, its read, its days and the chosen one. `on`: its tab stands and is in view. */
export function useShownMonth(now: Date, on: boolean) {
  // null: the month that holds today, and today, also after midnight. A month that was turned to has no day until it is read.
  const [at, setAt] = useState<{ first: Date; day: Date | null } | null>(null);
  const first = at?.first ?? monthAt(now);
  const read = useCoachMonth(first, on);
  const { data } = read;
  const [home, setHome] = useState(0);
  const days = useMemo(() => monthDays(data, first, now), [data, +first, now]); // eslint-disable-line react-hooks/exhaustive-deps
  const day = at ? at.day : dayAt(now);
  if (at && !day && data) setAt({ first, day: firstDay(days) }); // from here on it is as good as chosen: a session that goes takes no day away
  const away = monthsFrom(now, first);
  return {
    ...read, first, days, day,
    /** How often the coach has come back by "Today". */
    home,
    isThis: !away && !!day && sameDay(day, now),
    /** The arrow that leads no further. */
    end: (away >= FURTHEST ? 1 : away <= -FURTHEST ? -1 : 0) as -1 | 0 | 1,
    /** Months forward or back; 0: today again. */
    turn: useCallback((months: number) => {
      if (!months) setHome((n) => n + 1);
      setAt((was) => {
        const today = new Date();
        const to = monthAt(months ? was?.first ?? today : today, months);
        const far = monthsFrom(today, to);
        return Math.abs(far) > FURTHEST ? was : far ? { first: to, day: null } : null;
      });
    }, []),
    choose: useCallback((to: Date) => setAt(sameDay(to, new Date()) ? null : { first: monthAt(to), day: to }), []),
  };
}

export interface MonthPageProps {
  month: ReturnType<typeof useShownMonth>;
  now: Date;
  /** What there is to say about the read; `failed`: it is the card of a month that could not be read. */
  note: React.ReactNode;
  failed: boolean;
  /** The requests in hand, whole: the month does not say of one that it asks to move a session. */
  waiting: Placed[];
  onSession: (p: Placed) => void;
  onRequest: () => void;
  /** Brings a block into sight, when it is not. */
  show: (block: View) => void;
}

export function MonthPage({ month, now, note, failed, waiting, onSession, onRequest, show }: MonthPageProps) {
  const { semanticColors: sc } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const { days, day, data, home, choose } = month;
  const large = fontScale > LARGE;
  const nameOf = useMemo(() => namesOf(days.flatMap((d) => d.list)), [days]);
  // A tap on a day brings its head and its first row into sight, and so does a failure: both answer a press.
  const [taps, setTaps] = useState(0);
  const sight = useRef<View>(null);
  const card = useRef<View>(null);
  useEffect(() => { if (taps && sight.current) show(sight.current); }, [taps]); // eslint-disable-line react-hooks/exhaustive-deps
  const bringCard = () => { if (failed && card.current) show(card.current); };
  const tap = (to: Date) => { void HapticService.selection(); choose(to); setTaps((n) => n + 1); };
  const [shut, setShut] = useState<number | null>(null); // the day of the list whose row was closed again
  // The list is longer than the phone: the row of the chosen day is brought into sight once as it opens, and with "Today", which also opens it again.
  const due = useRef(large);
  const seen = useRef(home);
  const bringRow = () => { if (due.current && sight.current) { due.current = false; show(sight.current); } };
  useLayoutEffect(() => { // before the phone tells where the row stands, which is a new one each time
    if (!large || seen.current === home) return;
    seen.current = home;
    due.current = true;
    setShut(null);
  }, [home]); // eslint-disable-line react-hooks/exhaustive-deps
  const under = note ? <View ref={card} onLayout={bringCard}>{note}</View> : null;
  const head = (tall: number) => <View ref={sight} collapsable={false} onLayout={bringRow} pointerEvents="none" style={[styles.sight, { maxHeight: tall * fontScale }]} testID="calendar-month-sight" />;

  const whole = (d: MonthDay) => (
    <View style={styles.day} testID="calendar-month-day">
      {large ? null : <>{head(d.off ? 130 : 100)}<DayHead date={d.date} /></>}
      {d.off ? <Text style={[typography.bodySmall, styles.strong, { color: sc.textPrimary }]}>{offWords(d.off)}</Text> : null}
      {d.list.length ? (
        <CalendarTimeline rows={d.list.map((p) => {
          const s = p.is === 'request' ? waiting.find((w) => w.s.id === p.s.id)?.s : null;
          const words = rowWords(s ? { ...p, s } : p, nameOf(p.s), now);
          return { ...words, id: p.s.id, time: clock(p.start), inked: p.is === 'request', testID: `calendar-month-row-${p.s.id}`, onPress: p.is === 'request' ? onRequest : () => onSession(p) };
        })} />
      ) : <Text style={[typography.body, cardStyles.grey]}>{`No sessions on ${dayName(d.date)}.`}</Text>}
    </View>
  );
  if (large) {
    const rows = data ? days.filter((d) => d.own && (d.list.length || d.off || (day && sameDay(d.date, day)))) : [];
    return (
      <>
        {under}
        {rows.length ? (
          <View testID="calendar-month-list">
            {rows.map((d, i) => {
              const open = !!day && sameDay(d.date, day) && shut !== +day;
              return (
                <View key={+d.date} style={i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: sc.border }}>
                  {open ? head(130) : null}
                  <PressRow label={dayWords(d, now, true)} expanded={open} testID={dayId(d.date)} below={open ? whole(d) : null} style={styles.row}
                    onPress={() => { setShut(open ? +d.date : null); if (!open) tap(d.date); }}>
                    <View {...drawn} style={mealStyles.fill}>
                      <Facts line={dayRow(d)} letter={LETTER} beside={CHEVRON + styles.row.gap} style={[typography.body, { color: sc.textPrimary }, open && [styles.strong, { color: sc.accentText }]]} />
                    </View>
                    <View {...drawn}><Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={CHEVRON} color={sc.textMuted} /></View>
                  </PressRow>
                </View>
              );
            })}
          </View>
        ) : null}
      </>
    );
  }
  // Seven times 44: on a phone 320 wide the grid reaches into the side margins.
  const edge = Math.max(0, (7 * layout.touchMin - (width - 2 * layout.gutter)) / 2);
  const chosen = day && days.find((d) => sameDay(d.date, day));
  return (
    <>
      <View style={{ marginHorizontal: -edge }} testID="calendar-month">
        <View {...drawn} style={styles.week}>
          {[...'MTWTFSS'].map((letter, i) => <Text key={i} style={[typography.eyebrow, styles.letter, { color: sc.textMuted }]}>{letter}</Text>)}
        </View>
        {days.map((_d, i) => (i % 7 ? null : (
          <View key={i} style={styles.week}>
            {days.slice(i, i + 7).map((d) => (
              <DayCell key={+d.date} d={d} label={dayWords(d, now, !!data)} today={sameDay(d.date, now)} chosen={d === chosen} onPress={() => tap(d.date)}
                beyond={Math.abs(monthsFrom(now, d.date)) > FURTHEST} />
            ))}
          </View>
        )))}
      </View>
      {/* What the marks mean; a screen reader hears it with each day. */}
      <View {...drawn} style={styles.marks} testID="calendar-marks">
        <View style={styles.meaning}><Pill many={5} /><Text style={[typography.bodySmall, styles.small, cardStyles.grey]}>Sessions that day</Text></View>
        <View style={styles.meaning}><View style={styles.dot} /><Text style={[typography.bodySmall, styles.small, cardStyles.grey]}>Request</Text></View>
      </View>
      {under}
      {data && chosen ? whole(chosen) : null}
    </>
  );
}

const CHEVRON = 20;
const dayId = (d: Date) => `calendar-date-${d.getMonth() + 1}-${d.getDate()}`;

/** How many sessions, on a green that deepens in three steps. */
function Pill({ many }: { many: number }) {
  const { semanticColors: sc } = useTheme();
  return (
    <View style={[styles.pill, { backgroundColor: many > 5 ? brand[300] : many > 2 ? brand[100] : sc.surface.sage }]} testID="calendar-pill">
      <Text style={[typography.caption, styles.strong, styles.many, { color: colors.ink }]}>{many}</Text>
    </View>
  );
}

function DayCell({ d, label, today, chosen, beyond, onPress }: { d: MonthDay; label: string; today: boolean; chosen: boolean; beyond: boolean; onPress: () => void }) {
  const { semanticColors: sc } = useTheme();
  const { fontScale } = useWindowDimensions();
  // Every day is as high as one with a pill, so the weeks stand still while the counts come in and in every month.
  const number = Math.ceil(Math.max(30, 25 * fontScale));
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: chosen }} disabled={beyond || undefined} onPress={onPress} testID={dayId(d.date)}
      style={({ pressed }) => [styles.cell, { minHeight: number + Math.ceil(18 * fontScale) + styles.held.paddingBottom }, pressed && mealStyles.pressed]}>
      <View {...drawn} style={styles.held}>
        <View style={[styles.number, { minHeight: number }, chosen && { backgroundColor: sc.accent }]} testID="calendar-number">
          <Text style={[typography.h3, styles.figure, { color: chosen ? sc.textOnAccent : d.own ? sc.textPrimary : sc.textMuted }, today && !chosen && styles.today]}>{d.date.getDate()}</Text>
          {d.own && d.requests ? <View style={[styles.dot, styles.waits]} testID="calendar-dot" /> : null}
        </View>
        {!d.own ? null : d.sessions ? <Pill many={d.sessions} /> : d.off ? <Text style={[typography.caption, styles.many, { color: sc.textMuted }]}>Off</Text> : null}
      </View>
    </Pressable>
  );
}

/** "Thursday, January 14" in the serif's own italic, and a thin line to the end of the page. */
function DayHead({ date }: { date: Date }) {
  const { semanticColors: sc } = useTheme();
  return (
    <View style={styles.head}>
      <Text accessibilityRole="header" style={[typography.h3, styles.named, useCoachItalic(), { color: sc.textPrimary }]}>{longDay(date)}</Text>
      <View style={[styles.rule, { backgroundColor: sc.border }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  week: { flexDirection: 'row' },
  letter: { flex: 1, textAlign: 'center', fontFamily: voiceFaces.semibold, letterSpacing: 0, paddingBottom: spacing.sm },
  cell: { flex: 1 },
  held: { alignItems: 'center', paddingBottom: 6 },
  number: { minWidth: 32, paddingHorizontal: 4, borderRadius: radius.chip, alignItems: 'center', justifyContent: 'center' },
  figure: { lineHeight: 25, fontVariant: ['lining-nums'] },
  today: { textDecorationLine: 'underline', textDecorationColor: colors.camel },
  dot: { width: 7, height: 7, borderRadius: radius.chip, backgroundColor: gold[400] },
  waits: { position: 'absolute', right: -1, top: 2 },
  pill: { minWidth: 26, paddingHorizontal: 6, borderRadius: radius.chip, alignItems: 'center' },
  strong: { fontFamily: voiceFaces.semibold, fontWeight: '600' },
  many: { letterSpacing: 0 },
  marks: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.lg, rowGap: spacing.xs },
  meaning: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  small: { flexShrink: 1 },
  day: { gap: spacing.md },
  sight: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  named: { flexShrink: 1, fontVariant: ['lining-nums'] },
  rule: { flex: 1, height: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 56, paddingVertical: spacing.sm },
});
