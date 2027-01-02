/**
 * BUILDER-TOP-M: the seven days of a program's week in the green top of the workout builder (K3 C_day), one tap apart. The
 * numbers stand over the discs, "Days" beside them as on the program's own page (#203-E194, D103), and the disc holds the
 * letter of that day's workout, a dot on a rest day.
 */
import React from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import type { QueryClient } from '@tanstack/react-query';
import type { ProgramDetail } from '../../../api/programsApi';
import { programKeys, useProgram } from '../../../hooks/usePrograms';
import { mast } from '../../../screens/client/workouts/workoutStyleC';
import { layout, radius, typography, voiceFaces } from '../../../theme/tokens';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { weekOf, type Place } from './programWeek';

/** The letters grow with the phone's text up to here: seven places of 44 points are as wide as the smallest phone. */
const GROWS = 1.3;
/** "Days" at normal text, from the letters of the font. */
const WORD = 33.3;
const PLACES = 7 * layout.touchMin;
/** Each place is 5 points wider than its disc at both sides, so the row may go that far, and more, into the margin (24). */
const OUT = 16;
const GAP = 3;

/** What the phone keeps of the program calls this day by its new name, without asking the server: the save may still be on its way. */
export function nameInProgram(qc: QueryClient, programId: string, planId: string, name: string) {
  if (!name.trim()) return;
  qc.setQueryData<ProgramDetail>(programKeys.detail(programId), (was) => (
    was?.days?.some((d) => d.plan_id === planId && d.name !== name.trim())
      ? { ...was, days: was.days.map((d) => (d.plan_id === planId ? { ...d, name: name.trim() } : d)) } : undefined));
}

/** Where a day of the program stands and what it is called, as the phone has it: its page says so before the workout is read. */
export function dayInProgram(qc: QueryClient, programId: string, planId: string): { place: Place; name: string } | undefined {
  const day = qc.getQueryData<ProgramDetail>(programKeys.detail(programId))?.days?.find((d) => d.plan_id === planId);
  return day && { place: { programId, week: day.week_index, day: day.day_index }, name: day.name ?? '' };
}

export interface DayStripProps {
  place: Place;
  planId: string;
  name: string; // as it stands on the page
  going: string | null; // the day that opens next: it has the ring at once
  onDay: (planId: string) => void;
}

export function DayStrip({ place, planId, name, going, onDay }: DayStripProps) {
  const { width, fontScale } = useWindowDimensions();
  const { data: program, isError } = useProgram(place.programId);
  if (isError && !program) return null;

  const left = width - 2 * layout.gutter - Math.ceil(WORD * Math.min(fontScale, GROWS)) - PLACES + OUT;
  const over = left < 0;
  const gap = Math.min(GAP, left);
  // On a narrow phone the row takes from the margins: under its word from both, beside it from the right one.
  const out = Math.min(0, over ? (width - 2 * layout.gutter - PLACES) / 2 : left - gap - OUT);
  const unread = !program;
  return (
    <View testID="builder-days" style={[over ? null : s.beside, unread && s.unread]} accessibilityElementsHidden={unread} importantForAccessibility={unread ? 'no-hide-descendants' : 'auto'}>
      <Text numberOfLines={1} maxFontSizeMultiplier={GROWS} importantForAccessibility="no" accessibilityElementsHidden style={[s.word, over ? s.wordOver : { marginRight: gap }]}>Days</Text>
      <View style={[s.row, over ? { marginHorizontal: out } : { flex: 1, marginRight: out }]}>
        {weekOf(program?.days ?? [], place, { planId, name }).map((day, at) => {
          const open = day.planId !== null && day.planId === (going ?? planId);
          const drawn = (
            <>
              <Text maxFontSizeMultiplier={GROWS} style={s.number}>{at + 1}</Text>
              <View collapsable={false} style={[s.disc, day.planId !== null && s.ring, open && s.open]}>
                {day.planId === null ? <View style={s.rest} /> : <Text maxFontSizeMultiplier={GROWS} style={s.letter}>{day.letter}</Text>}
              </View>
            </>
          );
          return day.planId === null ? (
            <View key={at} testID={`builder-day-${at + 1}`} accessible accessibilityLabel={day.spoken} style={s.day}>{drawn}</View>
          ) : (
            <Pressable key={at} testID={`builder-day-${at + 1}`} accessibilityRole="button" accessibilityLabel={day.spoken} accessibilityState={{ selected: open }} style={s.day}
              onPress={() => { void HapticService.selection(); onDay(day.planId as string); }}>
              {drawn}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  beside: { flexDirection: 'row', alignItems: 'flex-start' },
  unread: { opacity: 0 },
  word: { ...typography.bodySmall, lineHeight: 17, marginTop: -3, color: mast.muted }, // on the line of the numbers
  wordOver: { marginTop: 0, marginBottom: 2 },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  day: { width: layout.touchMin, minHeight: layout.touchMin, alignItems: 'center', gap: 5 },
  number: { fontFamily: voiceFaces.semibold, fontWeight: '600', fontSize: 11, lineHeight: 13, color: mast.muted },
  disc: { width: 34, height: 34, borderRadius: radius.chip, alignItems: 'center', justifyContent: 'center' },
  ring: { borderWidth: 1, borderColor: mast.line },
  open: { borderWidth: 2, borderColor: mast.chosen, backgroundColor: mast.field },
  letter: { ...typography.bodySmall, fontFamily: voiceFaces.semibold, fontWeight: '600', lineHeight: 20, color: mast.ink },
  rest: { width: 4, height: 4, borderRadius: radius.chip, backgroundColor: mast.line },
});
