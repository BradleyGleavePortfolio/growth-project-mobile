/**
 * COACH-CALENDAR-FIRST-M (owner #DYN-E35, K5 Style C C_first): the first Calendar of a coach nobody can book yet: one
 * sentence, three steps, one button. The block reads nothing and knows no page; useFirstSteps says when it stands.
 */
import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import type { BookingOptions } from '../../api/schedulingApi';
import { bookingOptionsUnavailable, useBookingOptions, useCoachAppointmentTypes } from '../../hooks/useCalendar';
import { useCoachAvailability } from '../../hooks/useScheduling';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { readUserCacheSync } from '../../lib/userCache';
import { useTheme } from '../../theme/ThemeProvider';
import { colors, layout, radius, spacing, typography, voiceFaces } from '../../theme/tokens';
import { PrimaryButton } from '../../ui/buttons/PrimaryButton';
import { HapticService } from '../../ui/haptics/haptics.service';
import { formatDuration } from './CoachBookingOptionsScreen';
import { FirstCard, mealStyles } from './meals/mealUi';

const PAGES = { hours: 'CoachAvailabilityEditor', types: 'CoachAppointmentTypes', rules: 'CoachBookingOptions' } as const;
type Step = keyof typeof PAGES;

/** What this file asks of the stack around the page. */
export interface FirstStepsNavigation {
  navigate: (page: string, params?: { coachId: string }) => void;
  addListener: (event: 'focus', heard: () => void) => () => void;
}

export interface CalendarFirstStepsProps {
  /** Weekly hours that count, and an appointment type clients can book. undefined: not read, so nothing is said of it. */
  hours?: boolean;
  type?: boolean;
  /** undefined: not read, the row stands without its grey line. null: not offered to this account, no row. */
  rules?: Pick<BookingOptions, 'min_notice_minutes' | 'booking_window_days'> | null;
  onOpen: (step: Step) => void;
}

/**
 * The server's own rule: a client can book only an active type, in the weekly hours without a type or of that very type.
 * `steps` is null when the coach can be booked and when the app does not know. `waiting`: the first answers are still on
 * their way and may bring the steps.
 */
export function useFirstSteps(navigation?: FirstStepsNavigation): { steps: CalendarFirstStepsProps | null; waiting: boolean } {
  const user = useCurrentUser();
  const me = readUserCacheSync() ?? user; // the saved user at once, so that no empty card is drawn before it
  const coachId = me?.role === 'coach' ? me.id : undefined;
  const hoursQ = useCoachAvailability(coachId);
  const typesQ = useCoachAppointmentTypes(coachId);
  const windows = hoursQ.data;
  const active = typesQ.data?.filter((t) => !t.archived_at).map((t) => t.id);
  const type = active && active.length > 0;
  const hours = !windows ? undefined
    : windows.some((w) => !w.session_type_id || active?.includes(w.session_type_id)) ? true
      : !windows.length || active ? false : undefined; // hours of one type only, and no list of types: unknown
  const rulesQ = useBookingOptions(!!coachId && !(hours && type));

  // The tab stays mounted: a read that failed is asked again when the coach comes back.
  const qc = useQueryClient();
  useEffect(() => navigation?.addListener('focus', () => {
    void qc.refetchQueries({ queryKey: ['scheduling'], type: 'active',
      predicate: ({ queryKey, state }) => state.status === 'error' && ['availability', 'sessionTypes', 'bookingOptions'].includes(String(queryKey[1])) });
  }), [navigation, qc]);

  if (hours !== false && type !== false) return { steps: null, waiting: hoursQ.isLoading || typesQ.isLoading };
  return {
    waiting: false,
    steps: {
      hours, type,
      rules: rulesQ.isError && bookingOptionsUnavailable(rulesQ.error) ? null : rulesQ.data,
      onOpen: (step) => navigation?.navigate(PAGES[step], step !== 'rules' && coachId ? { coachId } : undefined),
    },
  };
}

export function CalendarFirstSteps({ hours, type, rules, onOpen }: CalendarFirstStepsProps) {
  const { semanticColors: sc } = useTheme();
  const next: Step | null = hours === false ? 'hours' : hours && !type ? 'types' : null;
  const row = (step: Step, number: number, title: string, line?: string | false, done = false) => {
    const fill = step === next;
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={[title, line, done && 'done'].filter(Boolean).join(', ')} testID={`calendar-step-${step}`}
        onPress={() => { void HapticService.softImpact(); onOpen(step); }}
        style={({ pressed }) => [styles.row, number > 1 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: sc.border }, pressed && mealStyles.pressed]}>
        <View style={[styles.round, fill && { backgroundColor: sc.accent, borderColor: sc.accent }]} testID="calendar-step-round">
          {done ? <Ionicons name="checkmark" size={18} color={sc.accentText} />
            : <Text maxFontSizeMultiplier={1.3} style={[styles.number, fill && { color: sc.textOnAccent }]}>{number}</Text>}
        </View>
        <View style={mealStyles.fill}>
          <Text style={[typography.body, styles.title, { color: sc.textPrimary }]}>{title}</Text>
          {line ? <Text style={[typography.bodySmall, styles.grey]}>{line}</Text> : null}
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.graphite} testID="calendar-step-open" />
      </Pressable>
    );
  };
  return (
    <View style={styles.block}>
      <FirstCard title={'Clients can\u2019t book you yet.'}
        body={hours === false ? 'Set the hours you take sessions. Your clients see open times inside them, in their own time.' : undefined} />
      <View style={[mealStyles.card, styles.card, { backgroundColor: sc.bgSurface, borderColor: sc.border }]} testID="calendar-first-steps">
        {row('hours', 1, 'Set your weekly hours', undefined, hours)}
        {row('types', 2, 'Add what clients can book', 'For example a 30 minute check-in call', type)}
        {rules === null ? null : row('rules', 3, 'Check your booking rules',
          rules && `Now ${formatDuration(rules.min_notice_minutes)} notice, up to ${formatDuration(rules.booking_window_days * 1440)} ahead`)}
      </View>
      {hours === false ? <PrimaryButton label="Set your hours" onPress={() => onOpen('hours')} testID="calendar-set-hours" /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: spacing.md },
  card: { paddingVertical: 0, paddingHorizontal: spacing.lg, gap: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: layout.rowMinHeight, paddingVertical: 10 },
  round: { width: 28, height: 28, borderRadius: radius.chip, borderWidth: 1, borderColor: colors.graphite, alignItems: 'center', justifyContent: 'center' },
  number: { ...typography.bodySmall, fontFamily: voiceFaces.semibold, lineHeight: 18, color: colors.graphite },
  title: { lineHeight: 22 },
  grey: { color: colors.graphite },
});
