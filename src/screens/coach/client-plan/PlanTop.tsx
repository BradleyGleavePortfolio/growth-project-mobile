/**
 * PLAN-DAY-PAGE-M: the green top of the coach's page of one client's days: whose they are, the ring and the week, the way
 * to other weeks, the strip whose days open, and beside the name the arrow that takes the last change back.
 * PLAN-DAY-MOVE-M: while a workout gets a new day, the same strip and arrows choose it.
 */
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, radius, typography } from '../../../theme/tokens';
import { DayLetter, DayMark, SegmentedRing } from '../../../ui/charts/StyleCMarks';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { useScreenInsets } from '../../../ui/layout/Screen';
import { DAY_LABELS } from '../../client/habits/constants';
import { doneLine } from '../client-detail/thisWeek';
import { canGoTo, moveTop, weekAfter } from './planMove';
import type { PlanDay, PlanWeek } from './planTypes';
import { ownCopy, plusDays, spokenDay, stripOf, topOf, weekdayName, weekWords, type Place } from './planWeek';

const CAP = 1.3;

interface PlanTopProps {
  name: string; first: string | null;
  /** The Monday of the open week; null while only the server knows it. Then neither days nor arrows are drawn. */
  week: string | null;
  data?: PlanWeek; place: Place | null; failed: boolean;
  /** The Monday of the last week with a planned day; null: no end is known. */
  last: string | null;
  onBack: () => void; onDay: (day: string) => void; onWeek: (days: 7 | -7) => void;
  /** Null: there is nothing to take back. */
  onUndo: (() => void) | null;
  sending: boolean;
  /** The workout that gets a new day, and the day that is tapped. `week` and `data` are then those of the strip. */
  move: { own: PlanDay; to: string | null; today: string } | null;
}

export function PlanTop({ name, first, week, data, place, failed, last, onBack, onDay, onWeek, onUndo, sending, move }: PlanTopProps) {
  const sc = useTheme().semanticColors;
  const top = useScreenInsets().top;
  const light = { color: sc.textOnAccent };
  const muted = { color: sc.textOnMastheadMuted };
  const bar = { backgroundColor: sc.surface.forestBand };
  const strip = data ? stripOf(data) : null;
  const words = move && week ? moveTop(move.own, week, move.today) : data && place ? topOf(data, place, first) : null;
  const arrow = (way: 'back' | 'forward') => {
    const days = way === 'back' ? -7 : 7;
    const off = move && week ? weekAfter(week, days, move.today) === week : way === 'forward' && !!week && !!last && week >= last;
    return (
      <Pressable
        onPress={() => { void HapticService.selection(); onWeek(days); }} disabled={off}
        accessibilityRole="button" accessibilityLabel={way === 'back' ? 'Previous week' : 'Next week'}
        style={[s.icon, off && s.off]}
      >
        <Ionicons name={`chevron-${way}`} size={24} color={sc.textOnAccent} />
      </Pressable>
    );
  };
  return (
    <View style={[s.top, { backgroundColor: sc.surface.masthead, paddingTop: top + 4 }]} testID="plan-top">
      <View style={s.bar}>
        <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Back" style={s.icon} testID="plan-back">
          <Ionicons name="chevron-back" size={26} color={sc.textOnAccent} />
        </Pressable>
        <View style={s.grow}>
          <Text accessibilityRole="header" numberOfLines={4} maxFontSizeMultiplier={CAP} style={[typography.h4, s.name, light]}>{name}</Text>
          {words?.program ? <Text numberOfLines={4} maxFontSizeMultiplier={CAP} style={[typography.bodySmall, s.program, muted]}>{words.program}</Text> : null}
        </View>
        {onUndo ? (
          <Pressable
            onPress={() => { void HapticService.selection(); onUndo(); }} disabled={sending}
            accessibilityRole="button" accessibilityLabel="Undo last change" style={[s.icon, s.undo, sending && s.off]}
          >
            {/* The design's own arrow: the one of the icon font reads as "reply". */}
            <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={sc.textOnAccent} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
              <Path d="M9.5 7.5 5.5 11.5l4 4M5.5 11.5h9a4.6 4.6 0 0 1 0 9.2h-1.8" />
            </Svg>
          </Pressable>
        ) : null}
      </View>
      <View style={s.week}>
        {move ? null : strip?.total ? (
          <SegmentedRing onDark size={54} segments={strip.segments} label={doneLine(strip)} testID="plan-ring">
            <Text maxFontSizeMultiplier={1.15} style={[typography.bodySmall, s.count, light]}>{`${strip.done}/${strip.total}`}</Text>
          </SegmentedRing>
        ) : !data && !failed ? <View style={[s.ringBar, bar]} testID="plan-top-bars" /> : null}
        <View style={s.grow}>
          <Text maxFontSizeMultiplier={CAP} style={[typography.eyebrow, muted]}>{(words?.small ?? ownCopy(first)).replace(' \u00b7 This week', '\u00a0\u00b7 This\u00a0week')}</Text>
          <View style={s.line}>
            {words || (failed && week) ? (
              <Text maxFontSizeMultiplier={1.2} style={[typography.h2, s.large, s.grow, light]}>
                {words?.large ?? weekWords(week as string)}
                {words?.quiet ? <Text style={[typography.bodySmall, muted]}>{`  ${words.quiet.replace(' ', '\u00a0')}`}</Text> : null}
              </Text>
            ) : <View style={s.grow}>{failed ? null : <View style={[s.wordsBar, bar]} />}</View>}
            {week ? <View style={s.arrows}>{arrow('back')}{arrow('forward')}</View> : null}
          </View>
        </View>
      </View>
      <View style={s.strip}>
        {DAY_LABELS.map((letter, i) => {
          const day = week ? plusDays(week, i) : null;
          const open = !!data && !!day && (move ? move.to : place?.day) === day;
          const off = !!move && !!day && !canGoTo(move.own, move.today, day);
          const state = strip?.days[i] ?? 'rest';
          const label = !day ? '' : data ? spokenDay(data, day, !!move) : `${weekdayName(day)} ${Number(day.slice(8))}`;
          const hidden = !!data || !day; // the button says the day, and a bar says nothing
          const inner = (
            <View style={s.dayInner} importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={hidden} aria-hidden={hidden}>
              <DayLetter onDark letter={letter} state={state} />
              {day ? <DayMark onDark open={open} state={state} day={Number(day.slice(8))} label={label} /> : <View style={[s.dayBar, !failed && bar]} />}
            </View>
          );
          return data && day ? (
            <Pressable
              key={i} style={[s.day, off && s.off]} testID={`plan-day-${i}`} accessibilityRole="button" accessibilityLabel={label}
              disabled={off || (!!move && sending)} accessibilityState={move ? { selected: open, disabled: off || sending } : { selected: open }}
              onPress={() => { void HapticService.selection(); onDay(day); }}
            >
              {inner}
            </Pressable>
          ) : <View key={i} style={s.day}>{inner}</View>;
        })}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  top: {
    paddingHorizontal: layout.gutter, paddingBottom: 17,
    borderBottomLeftRadius: radius.sheet, borderBottomRightRadius: radius.sheet,
  },
  bar: { flexDirection: 'row', alignItems: 'center', marginLeft: -14, gap: 4, minHeight: 44 },
  icon: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  undo: { marginRight: -10 }, // the arrow itself ends at the page's edge
  off: { opacity: 0.38 },
  grow: { flex: 1 },
  name: { fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 20 },
  program: { fontSize: 13, lineHeight: 16 },
  week: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 7, minHeight: 58 },
  line: { flexDirection: 'row', alignItems: 'center' },
  arrows: { flexDirection: 'row', gap: 5, marginRight: -14, marginVertical: -4 },
  count: { fontFamily: 'Inter_600SemiBold', fontVariant: ['tabular-nums'] },
  large: { fontFamily: 'CormorantGaramond_500Medium', fontWeight: '500', fontSize: 26, lineHeight: 34, letterSpacing: -0.1 },
  strip: { flexDirection: 'row', marginHorizontal: -5, marginTop: 14 },
  day: { flex: 1, minHeight: layout.touchMin },
  dayInner: { alignItems: 'center', gap: 6 },
  ringBar: { width: 54, height: 54, borderRadius: radius.chip },
  wordsBar: { width: 112, height: 22, borderRadius: radius.control, marginVertical: 6 },
  dayBar: { width: 36, height: 36, borderRadius: radius.chip },
});
