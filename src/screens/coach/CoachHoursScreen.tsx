/**
 * COACH-HOURS-CHART-M: Your hours, under the Calendar tab's gear (K5 Style C, C_availability). The week as a chart on the
 * green, with an outline and a line of words where time off takes hours away this week; Edit hours and Add time off under
 * it; the note with what clients read; then every rule with its value in a row that opens its editor, then the two editors
 * that have no rule. The stack's forest bar above carries Back; the page's column has the 24 pt gutter and the top steps
 * out of it.
 *
 * Five reads, each of which can fail alone. What was read stays when a later read fails; "none" and "clients can’t book
 * you yet" are only said after a read that finished since the page opened, never from what the phone had kept.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useQueryClient } from '@tanstack/react-query';
import { resolveClientTimezone, type BookingOptionKey, type BookingOptions } from '../../api/schedulingApi';
import { bookAheadLine, formatDuration, hoursWords, moveOrCancelLine } from '../../calendar/bookingRules';
import { calendarDateInZone, zonesDiffer, zoneWord } from '../../calendar/calendarTime';
import { calendarErrorMessage } from '../../calendar/schedulingErrors';
import { bookingOptionsUnavailable, useBookingOptions, useCoachAppointmentTypes, useMyAvailabilityOverrides, useSchedulingTimezone } from '../../hooks/useCalendar';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { useRefreshOnOpen } from '../../hooks/useRefreshOnOpen';
import { useCoachAvailability } from '../../hooks/useScheduling';
import type { CalendarStackParamList } from '../../navigation/CoachNavigator';
import { useTheme } from '../../theme/ThemeProvider';
import { colors as palette, layout, radius, schemeCard, spacing, typography, voiceFaces } from '../../theme/tokens';
import { TextLink } from '../../ui/buttons/PrimaryButton';
import { mediumTap } from '../../utils/haptics';
import { NOT_BOOKABLE } from './calendar/calendarWeek';
import { HoursChart } from './calendar/HoursChart';
import { cutThisWeek, dateAfter, minuteInZone, timeOffValue, weekOf } from './calendar/hoursWeek';
import { Masthead, mealStyles } from './meals/mealUi';

const breakValue = (minutes: number) => (minutes === 0 ? 'None' : `${minutes} min`);
/** The rules in the order of the page; null when the server's answer has no such number. */
const RULES: [key: BookingOptionKey, name: string, value: (o: BookingOptions) => string | null][] = [
  ['min_notice_minutes', 'Minimum notice', (o) => formatDuration(o.min_notice_minutes)],
  ['booking_window_days', 'Book up to', (o) => `${o.booking_window_days} ${o.booking_window_days === 1 ? 'day' : 'days'} ahead`],
  ['buffer_after_minutes', 'Break after each session', (o) => breakValue(o.buffer_after_minutes)],
  ['buffer_before_minutes', 'Break before', (o) => breakValue(o.buffer_before_minutes)],
  ['daily_max_sessions', 'Most sessions in a day', (o) => (o.daily_max_sessions === null ? 'No limit' : String(o.daily_max_sessions))],
  ['cancel_notice_hours', 'Clients can move or cancel', (o) => (o.cancel_notice_hours === undefined ? null : o.cancel_notice_hours === 0 ? 'Until the start' : `${hoursWords(o.cancel_notice_hours)} before`)],
];

/** "In your time, Eastern (New York)"; on a phone in another zone that would be false, so there Time off's own words. */
function zoneLine(now: Date, tz: string): string {
  if (zonesDiffer(now, tz, resolveClientTimezone())) return `Coach calendar time zone: ${tz.replace(/_/g, ' ')}.`;
  const place = tz.startsWith('Etc/') ? '' : tz.split('/').slice(1).pop()?.replace(/_/g, ' ');
  return `In your time, ${zoneWord(now, tz)}${place ? ` (${place})` : ''}`;
}

export default function CoachHoursScreen() {
  const { colors, semanticColors: sc } = useTheme();
  const textScale = Math.min(Math.max(useWindowDimensions().fontScale, 1), 2);
  const navigation = useNavigation<NativeStackNavigationProp<CalendarStackParamList>>();
  const coachId = useCurrentUser()?.id;
  const queryClient = useQueryClient();
  const [openedAt] = useState(() => Date.now());

  const hours = useCoachAvailability(coachId);
  const zone = useSchedulingTimezone(coachId);
  const now = new Date();
  const tz = zone.data;
  const today = tz ? calendarDateInZone(now, tz) : '';
  const off = useMyAvailabilityOverrides(today, today && dateAfter(today, 180)); // the same two dates as the page Time off
  const options = useBookingOptions();
  const types = useCoachAppointmentTypes(coachId);

  // At the opening these join the reads that run already. Nothing is asked with an empty id or date.
  useRefreshOnOpen(() => {
    const join = { cancelRefetch: false };
    void options.refetch(join);
    if (coachId) {
      void hours.refetch(join);
      void types.refetch(join);
      if (!tz || zone.isError) void zone.refetch(join);
    }
    if (today) void off.refetch(join);
  }, { readFirstFocus: true });
  // The phone learns who is signed in a moment after the opening: hours and types that it had kept are read then.
  useEffect(() => {
    if (!coachId) return;
    void hours.refetch({ cancelRefetch: false });
    void types.refetch({ cancelRefetch: false });
  }, [coachId]); // eslint-disable-line react-hooks/exhaustive-deps

  const readSinceOpened = (q: { data?: unknown; dataUpdatedAt: number }) => q.data !== undefined && q.dataUpdatedAt >= openedAt;
  const hoursRead = readSinceOpened(hours);
  const week = weekOf(hours.data ?? []);
  const hasHours = week.some((day) => day.length > 0);
  const cut = today && off.data ? cutThisWeek(week, off.data, today) : week.map(() => []);
  const active = types.data?.filter((type) => !type.archived_at).length;
  const noHours = hoursRead && !hasHours;
  const noTypes = hasHours && active === 0 && readSinceOpened(types);
  // An account that has no booking options keeps the page without them while it is asked again.
  const noOptions = useRef(false);
  if (options.isError) noOptions.current = bookingOptionsUnavailable(options.error);
  else if (options.data) noOptions.current = false;
  // The note stands only while clients can book. A read of the types that failed does not take it away, nor while it runs again.
  const typesFailed = useRef(false);
  if (types.isError) typesFailed.current = true;
  else if (types.data) typesFailed.current = false;
  const clientsRead = hasHours && !noOptions.current && (active === undefined ? typesFailed.current : active > 0)
    ? [bookAheadLine(options.data), moveOrCancelLine(options.data?.cancel_notice_hours)].filter(Boolean).join(' ') : '';

  const open = (go: () => void) => () => { mediumTap(); go(); };
  const editHours = open(() => {
    if (!coachId) {
      Alert.alert('Not signed in', 'Could not resolve your coach profile.');
      return;
    }
    // A read of this page that still runs would land in the open editor and throw away what is typed there.
    if (hours.data) void queryClient.cancelQueries({ queryKey: ['scheduling', 'availability', coachId] });
    navigation.navigate('CoachAvailabilityEditor', { coachId });
  });
  const openTimeOff = open(() => navigation.navigate('CoachTimeOff'));
  const openTypes = open(() => navigation.navigate('CoachAppointmentTypes', coachId ? { coachId } : undefined));

  const button = (label: string, onPress: () => void, look: object, color: string) => (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [s.button, look, pressed && s.pressed]}>
      <Text maxFontSizeMultiplier={2} style={[typography.bodyMd, s.buttonWord, { color }]}>{label}</Text>
    </Pressable>
  );
  const row = (first: boolean, name: string, value: string | null, spoken: { accessibilityLabel: string; accessibilityValue?: { text: string } }, onPress: () => void) => (
    <React.Fragment key={name}>
      {first ? null : <View style={[s.line, { backgroundColor: colors.border }]} />}
      <Pressable onPress={onPress} accessibilityRole="button" {...spoken} style={({ pressed }) => [s.row, pressed && s.pressed]}>
        <View style={s.words}>
          <Text maxFontSizeMultiplier={2} style={[typography.body, s.name, { flexBasis: 110 * textScale, color: sc.textPrimary }]}>{name}</Text>
          {value ? <Text maxFontSizeMultiplier={2} style={[typography.body, s.value, { color: sc.accentText }]}>{value}</Text> : null}
        </View>
        <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
      </Pressable>
    </React.Fragment>
  );
  const editor = (first: boolean, name: string, value: string | null, label: string, onPress: () => void) =>
    row(first, name, value, { accessibilityLabel: label, accessibilityValue: value ? { text: value } : undefined }, onPress);
  const card = [s.card, { backgroundColor: sc.bgSurface, borderColor: colors.border }];
  const onGreen = [typography.body, { color: sc.textOnMastheadMuted }];

  return (
    <ScrollView style={{ backgroundColor: sc.bgPrimary }} contentContainerStyle={s.column} testID="coach-hours">
      {/* A pull down shows the top's forest above it, never a light line under the header. */}
      <View style={[s.pull, { backgroundColor: sc.surface.masthead }]} testID="coach-hours-pull" />
      <Masthead underBar title={<Text maxFontSizeMultiplier={2} accessibilityRole="header" style={[mealStyles.title, { color: sc.textOnAccent }]}>Your hours</Text>}>
        {!tz && zone.isError ? (
          <>
            <Text maxFontSizeMultiplier={2} style={onGreen}>{calendarErrorMessage(zone.error, 'load the calendar time zone', 'coach')}</Text>
            <TextLink label="Refresh calendar time zone" tone="onForest" align="start" style={s.flush} onPress={() => void zone.refetch()} />
          </>
        ) : <Text maxFontSizeMultiplier={2} accessible={!!tz} style={onGreen}>{tz ? zoneLine(now, tz) : ' '}</Text>}
        {hours.isError && !hours.data ? (
          <View style={s.failed}>
            <Text maxFontSizeMultiplier={2} style={onGreen}>{calendarErrorMessage(hours.error, 'load weekly availability', 'coach')}</Text>
            <TextLink label="Try again" tone="onForest" align="start" style={s.flush} onPress={() => void hours.refetch()} />
          </View>
        ) : (
          <HoursChart week={week} cut={cut} loading={hours.isLoading} read={hoursRead} settled={hoursRead && (readSinceOpened(off) || off.isError || zone.isError)} />
        )}
        <View style={s.buttons}>
          {button(noHours ? NOT_BOOKABLE.setHours : 'Edit hours', editHours, { backgroundColor: sc.bgSurface }, sc.textPrimary)}
          {button('Add time off', openTimeOff, { borderWidth: 1, borderColor: sc.surface.forestBandLine }, sc.textOnAccent)}
        </View>
      </Masthead>

      {noHours || noTypes ? (
        <View style={[schemeCard, s.pale]}>
          <Text accessibilityRole="header" style={[typography.h2, { color: sc.textPrimary }]}>{NOT_BOOKABLE.title}</Text>
          {noHours
            ? <Text style={[typography.body, { color: sc.textPrimary }]}>{NOT_BOOKABLE.hours}</Text>
            : <TextLink label={NOT_BOOKABLE.addTypes} tone="accent" underline={false} align="start" style={s.flush} onPress={openTypes} />}
        </View>
      ) : null}

      {clientsRead ? (
        <View style={[schemeCard, s.pale]} testID="coach-hours-note">
          <Text style={[typography.eyebrow, s.noteHead, { color: sc.accentText }]}>What your clients read when they book</Text>
          <Text style={[typography.h3, { color: sc.textPrimary }]}>{`\u201C${clientsRead}\u201D`}</Text>
        </View>
      ) : null}

      {noOptions.current ? null : options.isError && !options.data ? (
        <View style={[card, s.told]}>
          <Text style={[typography.body, { color: palette.graphite }]}>{calendarErrorMessage(options.error, 'load booking options', 'coach')}</Text>
          <TextLink label="Refresh booking options" tone="accent" align="start" style={s.flush} onPress={() => void options.refetch()} />
        </View>
      ) : (
        <View style={card} testID="coach-hours-rules">
          {RULES.map(([rule, name, say], i) => {
            const value = options.data ? say(options.data) : null;
            return options.data && !value ? null : row(i === 0, name, value, { accessibilityLabel: `${name}${value ? `: ${value}` : ''}. Edit` }, open(() => navigation.navigate('CoachBookingOptions', { rule })));
          })}
        </View>
      )}

      <View style={card} testID="coach-hours-rows">
        {editor(true, 'Appointment types', active ? String(active) : active === 0 && readSinceOpened(types) ? 'None' : null, 'Open appointment types', openTypes)}
        {editor(false, 'Time off', tz && off.data ? timeOffValue(off.data, today, minuteInZone(now, tz)) ?? (readSinceOpened(off) ? 'None' : null) : null, 'Open time off', openTimeOff)}
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  column: { paddingHorizontal: layout.gutter, paddingBottom: spacing['3xl'] },
  pull: { position: 'absolute', left: 0, right: 0, top: -1000, height: 1000 },
  failed: { marginTop: spacing.md },
  flush: { paddingHorizontal: 0 }, // its word stands under the words over it
  // One under the other when the two do not fit.
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.md },
  button: { minHeight: layout.touchMin, maxWidth: '100%', borderRadius: radius.button, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, justifyContent: 'center' },
  buttonWord: { textAlign: 'center' },
  pressed: { opacity: 0.6 },
  pale: { marginTop: layout.gutter, borderRadius: radius.card, padding: spacing.lg, gap: spacing.sm },
  noteHead: { fontFamily: voiceFaces.semibold, fontWeight: '600', letterSpacing: 1, lineHeight: 16 },
  card: { marginHorizontal: 0, marginTop: layout.gutter, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.card },
  told: { padding: spacing.lg, gap: spacing.sm },
  line: { height: StyleSheet.hairlineWidth, marginLeft: spacing.lg, marginRight: spacing.lg },
  row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', columnGap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  words: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: spacing.md },
  // No flexShrink: with both, the phone's layout engine leaves out the flexBasis and the value never goes under its name.
  name: { flexGrow: 1, maxWidth: '100%' },
  value: { fontFamily: voiceFaces.semibold, fontWeight: '600', marginLeft: 'auto', maxWidth: '100%', textAlign: 'right' },
});
