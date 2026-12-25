/**
 * COACH-CALENDAR-FIRST-M (owner #DYN-E35, K5 Style C C_first): the first Calendar of a coach nobody can book yet: one
 * sentence, three steps, one button. The block itself reads nothing; useFirstSteps reads, and says when it stands. The
 * week (calendar/WeekPage.tsx) and the lists of an older server draw the same block, directly under the green top.
 */
import React, { useCallback, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import type { AvailabilityWindow, BookingOptions, SessionType } from '../../api/schedulingApi';
import { formatDuration } from '../../calendar/bookingRules';
import { bookingOptionsUnavailable, useBookingOptions, useCoachAppointmentTypes } from '../../hooks/useCalendar';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { useCoachAvailability } from '../../hooks/useScheduling';
import { readUserCacheSync } from '../../lib/userCache';
import { useTheme } from '../../theme/ThemeProvider';
import { colors, layout, radius, spacing, typography, voiceFaces } from '../../theme/tokens';
import { PrimaryButton } from '../../ui/buttons/PrimaryButton';
import { HapticService } from '../../ui/haptics/haptics.service';
import type { CalendarNavigation } from './calendar/WeekPage';
import { NOT_BOOKABLE } from './calendar/calendarWeek';
import { FirstCard, mealStyles } from './meals/mealUi';

type Step = 'hours' | 'types' | 'rules';
type Read<T> = { data: T | undefined; isFetching: boolean; isStale: boolean; isError: boolean; dataUpdatedAt: number; errorUpdatedAt: number };

export interface CalendarFirstStepsProps {
  /** Weekly hours that count, and an appointment type clients can book. undefined: not read, so nothing is said of it. */
  hours?: boolean;
  type?: boolean;
  /** Known: there are hours for a type clients can book, and every one of them is shorter than every such type. */
  short?: boolean;
  /** undefined: not read, the row stands without its grey line. null: not offered to this account, no row. */
  rules?: Pick<BookingOptions, 'min_notice_minutes' | 'booking_window_days'> | null;
  onOpen: (step: Step) => void;
}

/** What the Calendar page is told of the first steps. */
export interface FirstSteps {
  /** The steps, only while the app knows that no client can book this coach. */
  block: React.ReactElement | null;
  /** Known: hours that count and a type to book, so that a first booking can land. */
  bookable: boolean;
  /** The first answers are still on their way: nothing is known yet. */
  waiting: boolean;
  /** They may bring the steps, so nothing is drawn that these would take away. Not where the phone had kept that clients can book. */
  mayCome: boolean;
  /** Reads the hours and the types again; once clients can book only when `always` is said. */
  read: (always?: boolean) => Promise<unknown>;
}

/**
 * The server's own rule: a client can book only an active type, in a weekly window without a type or of that very type
 * that is as long as the type; it cuts each window by itself. An answer that is no list, such as the sign-in page of a
 * network, was not read.
 */
function whatIsThere(windows: AvailabilityWindow[] | undefined, types: SessionType[] | undefined): Pick<CalendarFirstStepsProps, 'hours' | 'type' | 'short'> {
  const active = Array.isArray(types) ? types.filter((t) => !t.archived_at) : undefined;
  const type = active && active.length > 0;
  const open = (w: AvailabilityWindow, t: SessionType) => !w.session_type_id || w.session_type_id === t.id;
  const shorter = (w: AvailabilityWindow, t: SessionType) => w.end_minute - w.start_minute < t.duration_minutes;
  const hours = !Array.isArray(windows) ? undefined
    : type ? windows.some((w) => active.some((t) => open(w, t) && !shorter(w, t)))
      : windows.some((w) => !w.session_type_id) ? true
        : !windows.length || active ? false : undefined; // hours of one type only, and no list of types: unknown
  const counted = type && Array.isArray(windows) ? windows.filter((w) => active.some((t) => open(w, t))) : [];
  return { hours, type, short: counted.length > 0 && counted.every((w) => active?.every((t) => shorter(w, t))) };
}

/**
 * What a read says on this visit. What the phone had kept from before says nothing while it is read for the first time,
 * nor when that read failed. One that was fresh enough to be said at once stands while it is read again. `who`: whose
 * read it is, undefined while it is off.
 */
function useSaid<T>(q: Read<T>, who: string | undefined, openedAt: number) {
  const spoke = useRef<string | undefined>(undefined); // whose fresh answer was said
  if (!q.isStale) spoke.current = 'x'; if (spoke.current) who = 'x';
  const old = q.dataUpdatedAt < openedAt;
  const asking = q.isFetching && old && q.errorUpdatedAt < openedAt && spoke.current !== who;
  return { asking, says: asking || (q.isError && old) ? undefined : q.data };
}

export function useFirstSteps(navigation?: CalendarNavigation): FirstSteps {
  const user = useCurrentUser();
  const me = readUserCacheSync() ?? user; // the saved user at once, so that no empty page is drawn before it
  const coachId = me?.role === 'coach' ? me.id : undefined;
  const queryClient = useQueryClient();
  const [openedAt] = useState(() => Date.now());
  const hoursQ = useCoachAvailability(coachId);
  const typesQ = useCoachAppointmentTypes(coachId);
  const windows = useSaid(hoursQ, coachId, openedAt);
  const types = useSaid(typesQ, coachId, openedAt);

  const { hours, type, short } = whatIsThere(windows.says, types.says);
  const bookable = !!hours && !!type;
  const stands = hours === false || type === false;
  const waiting = !stands && (windows.asking || types.asking);
  const newest = whatIsThere(hoursQ.data, typesQ.data); // also what was kept: enough to ask and to wait for less, not to say anything
  const likely = !!newest.hours && !!newest.type;

  const rulesQ = useBookingOptions(!!coachId && !likely);
  const rules = useSaid(rulesQ, likely ? undefined : coachId, openedAt).says;
  const noRules = rulesQ.isError && bookingOptionsUnavailable(rulesQ.error);

  const { refetch: readHours } = hoursQ;
  const { refetch: readTypes } = typesQ;
  const { refetch: readRules } = rulesQ;
  const last = useRef({ bookable, rulesFailed: false });
  last.current = { bookable, rulesFailed: rulesQ.isError && !noRules };
  const read = useCallback((always = false) => Promise.all(!coachId || (last.current.bookable && !always) ? []
    : [readHours(), readTypes(), last.current.rulesFailed && readRules()]), [coachId, readHours, readTypes, readRules]);

  const open = (step: Step) => {
    if (!coachId) return;
    if (step === 'rules') { navigation?.navigate?.('CoachBookingOptions'); return; }
    // As on the page Hours: a read that still runs would land in the open editor and throw away what is typed there.
    if (step === 'hours' && hoursQ.data) void queryClient.cancelQueries({ queryKey: ['scheduling', 'availability', coachId] });
    navigation?.navigate?.(step === 'hours' ? 'CoachAvailabilityEditor' : 'CoachAppointmentTypes', { coachId });
  };
  return {
    bookable, waiting, read,
    mayCome: waiting && !likely,
    block: stands ? <CalendarFirstSteps hours={hours} type={type} short={short} rules={noRules ? null : rules} onOpen={open} /> : null,
  };
}

export function CalendarFirstSteps({ hours, type, short, rules, onOpen }: CalendarFirstStepsProps) {
  const { semanticColors: sc } = useTheme();
  const next: Step | null = hours === false ? 'hours' : hours && !type ? 'types' : null;
  const row = (step: Step, number: number, title: string, line?: string | false, done = false) => {
    const filled = step === next;
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={[title, line, done && 'done'].filter(Boolean).join(', ')} testID={`calendar-step-${step}`}
        onPress={() => { void HapticService.softImpact(); onOpen(step); }}
        style={({ pressed }) => [styles.row, number > 1 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: sc.border }, pressed && mealStyles.pressed]}>
        <View style={[styles.round, { borderColor: sc.textMuted }, filled && { backgroundColor: sc.accent, borderColor: sc.accent }]} testID="calendar-step-round">
          {done ? <Ionicons name="checkmark" size={18} color={sc.accentText} />
            : <Text maxFontSizeMultiplier={1.3} style={[styles.number, filled && { color: sc.textOnAccent }]}>{number}</Text>}
        </View>
        <View style={mealStyles.fill}>
          <Text style={[typography.body, styles.title, { color: sc.textPrimary }]}>{title}</Text>
          {line ? <Text style={[typography.bodySmall, styles.grey]}>{line}</Text> : null}
        </View>
        <Ionicons name="chevron-forward" size={18} color={sc.textMuted} testID="calendar-step-open" />
      </Pressable>
    );
  };
  return (
    <View style={styles.block}>
      <FirstCard title={NOT_BOOKABLE.title} body={hours === false ? NOT_BOOKABLE.hours : undefined} />
      <View style={[mealStyles.card, styles.card, { backgroundColor: sc.bgSurface, borderColor: sc.border }]} testID="calendar-first-steps">
        {row('hours', 1, 'Set your weekly hours', short && 'Your hours are shorter than your sessions.', hours)}
        {row('types', 2, NOT_BOOKABLE.addTypes, 'For example a 30 minute check-in call', type)}
        {rules === null ? null : row('rules', 3, 'Check your booking rules',
          rules && `Now ${formatDuration(rules.min_notice_minutes)} notice, up to ${formatDuration(rules.booking_window_days * 1440)} ahead`)}
      </View>
      {hours === false ? <PrimaryButton label={NOT_BOOKABLE.setHours} wrap onPress={() => onOpen('hours')} testID="calendar-set-hours" /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: spacing.md },
  card: { paddingVertical: 0, paddingHorizontal: spacing.lg, gap: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: layout.rowMinHeight, paddingVertical: 10 },
  round: { width: 28, height: 28, borderRadius: radius.chip, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  number: { ...typography.bodySmall, fontFamily: voiceFaces.semibold, lineHeight: 18, color: colors.graphite },
  title: { lineHeight: 22 },
  grey: { fontSize: 13, lineHeight: 18, color: colors.graphite }, // the drawing's: the example stands on one line at 390
});
