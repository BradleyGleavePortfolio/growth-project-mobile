/**
 * CoachBookingOptionsScreen — S-AVAIL-122 coach booking options.
 *
 * Backend #735: GET/PATCH /scheduling/coach/booking-options (coach only, own
 * data). One set of rules for every appointment type: minimum notice, how far
 * ahead clients can book, breaks after and before each session, and an
 * optional limit on sessions in a day. Validation mirrors the backend ranges so a refusal
 * is rare; a 400 INVALID_BOOKING_OPTIONS names the field and is shown under it.
 *
 * COACH-HOURS-C-M: drawn as K5 Style C's C_availability. In every state the forest top goes on under the bar's own
 * forest (navigation/forestBar.tsx); under it one white card has a row for each rule: its name, its value at the right.
 * COACH-HOURS-CHART-M: the rules have the names and the order of Your hours, whose rows open this page at their own rule.
 * Save sends the rules that were changed on this page, and one save waits for the other (useUpdateBookingOptions).
 */
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, useWindowDimensions, View } from 'react-native';
import type {
  BookingOptionKey,
  BookingOptionLimits,
  BookingOptions,
} from '../../api/schedulingApi';
import { schedulingErrorCode, schedulingErrorStatus } from '../../api/schedulingApi';
import {
  OPEN_SLOTS_RANGE_DAYS,
  bookingOptionsUnavailable,
  useBookingOptions,
  useUpdateBookingOptions,
} from '../../hooks/useCalendar';
import { formatDuration, hoursWords } from '../../calendar/bookingRules';
import { calendarErrorMessage } from '../../calendar/schedulingErrors';
import { colors as palette, layout, radius, spacing, typography, voiceFaces } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeProvider';
import { PrimaryButton } from '../../ui/buttons/PrimaryButton';
import { AndroidKeyboardSpace } from '../../ui/layout/KeyboardAvoidingView';
import { placeOnPage } from '../../ui/layout/keepInView';
import { Loading, Masthead } from './meals/mealUi';

export { formatDuration };

/** Mirrors backend BOOKING_OPTION_LIMITS; the server's own limits win when sent. */
export const BOOKING_OPTION_LIMITS: BookingOptionLimits = {
  min_notice_minutes: { min: 5, max: 43_200 },
  booking_window_days: { min: 1, max: 365 },
  buffer_before_minutes: { min: 0, max: 240 },
  buffer_after_minutes: { min: 0, max: 240 },
  daily_max_sessions: { min: 1, max: 50 },
  cancel_notice_hours: { min: 0, max: 168 },
};

export const DEFAULT_BOOKING_OPTIONS: BookingOptions = {
  min_notice_minutes: 5,
  booking_window_days: 120,
  buffer_before_minutes: 0,
  buffer_after_minutes: 0,
  daily_max_sessions: null,
};

export type NoticeUnit = 'minutes' | 'hours' | 'days';
const UNIT_MINUTES: Record<NoticeUnit, number> = { minutes: 1, hours: 60, days: 1440 };
const UNITS: NoticeUnit[] = ['minutes', 'hours', 'days'];
const UNIT_LABELS: Record<NoticeUnit, string> = { minutes: 'Minutes', hours: 'Hours', days: 'Days' };

/**
 * Clients pick times from the next OPEN_SLOTS_RANGE_DAYS days only (useOpenSlots), so a notice of
 * that length or more leaves every client with no open times. The editor keeps the notice under it.
 */
export const NOTICE_UNDER_MINUTES = OPEN_SLOTS_RANGE_DAYS * UNIT_MINUTES.days;
export const NOTICE_TOO_LONG_MESSAGE = `Minimum notice must be under ${OPEN_SLOTS_RANGE_DAYS} days so clients can see open times.`;

/** Largest whole notice under the client range in a unit: 13 days, 335 hours, 20159 minutes. */
export function largestNoticeValue(unit: NoticeUnit): number {
  return Math.floor((NOTICE_UNDER_MINUTES - 1) / UNIT_MINUTES[unit]);
}

export interface BookingDraft {
  noticeValue: string;
  noticeUnit: NoticeUnit;
  windowDays: string;
  bufferBefore: string;
  bufferAfter: string;
  dailyMaxOn: boolean;
  dailyMax: string;
  /** Only from a server that has the rule: without it nothing is drawn or sent. */
  cancelNotice?: string;
}

export type BookingFieldErrors = Partial<Record<BookingOptionKey, string>>;

export function draftFromOptions(o: BookingOptions): BookingDraft {
  const n = o.min_notice_minutes;
  const noticeUnit: NoticeUnit = n % 1440 === 0 ? 'days' : n % 60 === 0 ? 'hours' : 'minutes';
  return {
    noticeValue: String(n / UNIT_MINUTES[noticeUnit]),
    noticeUnit,
    windowDays: String(o.booking_window_days),
    bufferBefore: String(o.buffer_before_minutes),
    bufferAfter: String(o.buffer_after_minutes),
    dailyMaxOn: o.daily_max_sessions !== null,
    dailyMax: o.daily_max_sessions === null ? '' : String(o.daily_max_sessions),
    ...(o.cancel_notice_hours === undefined ? null : { cancelNotice: String(o.cancel_notice_hours) }),
  };
}

function wholeNumber(text: string): number | null {
  const t = text.trim();
  return /^\d{1,6}$/.test(t) ? Number(t) : null;
}

/** Checks a draft against the backend ranges; options is set only when there are no errors. */
export function validateBookingDraft(
  d: BookingDraft,
  limits: BookingOptionLimits = BOOKING_OPTION_LIMITS,
): { options: BookingOptions | null; errors: BookingFieldErrors } {
  const errors: BookingFieldErrors = {};
  const L = limits;
  const noticeCount = wholeNumber(d.noticeValue);
  const notice = noticeCount === null ? null : noticeCount * UNIT_MINUTES[d.noticeUnit];
  const capped = L.min_notice_minutes.max >= NOTICE_UNDER_MINUTES;
  if (notice === null || notice < L.min_notice_minutes.min || (!capped && notice > L.min_notice_minutes.max)) {
    errors.min_notice_minutes = capped
      ? `Enter a whole number for a minimum notice of at least ${formatDuration(L.min_notice_minutes.min)} and under ${OPEN_SLOTS_RANGE_DAYS} days.`
      : `Enter a whole number for a minimum notice from ${formatDuration(L.min_notice_minutes.min)} to ${formatDuration(L.min_notice_minutes.max)}.`;
  } else if (notice >= NOTICE_UNDER_MINUTES) {
    errors.min_notice_minutes = NOTICE_TOO_LONG_MESSAGE;
  }
  const windowDays = wholeNumber(d.windowDays);
  if (windowDays === null || windowDays < L.booking_window_days.min || windowDays > L.booking_window_days.max) {
    errors.booking_window_days = `Enter a whole number of days from ${L.booking_window_days.min} to ${L.booking_window_days.max}.`;
  }
  const before = wholeNumber(d.bufferBefore);
  if (before === null || before < L.buffer_before_minutes.min || before > L.buffer_before_minutes.max) {
    errors.buffer_before_minutes = `Enter a whole number of minutes from ${L.buffer_before_minutes.min} to ${L.buffer_before_minutes.max}.`;
  }
  const after = wholeNumber(d.bufferAfter);
  if (after === null || after < L.buffer_after_minutes.min || after > L.buffer_after_minutes.max) {
    errors.buffer_after_minutes = `Enter a whole number of minutes from ${L.buffer_after_minutes.min} to ${L.buffer_after_minutes.max}.`;
  }
  let dailyMax: number | null = null;
  if (d.dailyMaxOn) {
    dailyMax = wholeNumber(d.dailyMax);
    if (dailyMax === null || dailyMax < L.daily_max_sessions.min || dailyMax > L.daily_max_sessions.max) {
      errors.daily_max_sessions = `Enter a whole number of sessions from ${L.daily_max_sessions.min} to ${L.daily_max_sessions.max}, or turn off the limit.`;
    }
  }
  const cancelNotice = d.cancelNotice === undefined ? undefined : wholeNumber(d.cancelNotice);
  const cancelRange = L.cancel_notice_hours ?? { min: 0, max: 168 };
  if (cancelNotice === null || (cancelNotice !== undefined && (cancelNotice < cancelRange.min || cancelNotice > cancelRange.max))) {
    errors.cancel_notice_hours = `Enter a whole number of hours from ${cancelRange.min} to ${cancelRange.max}.`;
  }
  if (!errors.min_notice_minutes && !errors.booking_window_days && notice !== null && windowDays !== null && notice >= windowDays * 1440) {
    errors.min_notice_minutes = `Minimum notice must be shorter than how far ahead clients can book (${formatDuration(windowDays * 1440)}).`;
  }
  if (Object.keys(errors).length > 0) return { options: null, errors };
  return {
    options: {
      min_notice_minutes: notice as number,
      booking_window_days: windowDays as number,
      buffer_before_minutes: before as number,
      buffer_after_minutes: after as number,
      daily_max_sessions: dailyMax,
      ...(typeof cancelNotice === 'number' ? { cancel_notice_hours: cancelNotice } : null),
    },
    errors,
  };
}

const SERVER_FIELD_PREFIXES: [RegExp, BookingOptionKey][] = [
  [/^minimum notice/i, 'min_notice_minutes'],
  [/^how far ahead/i, 'booking_window_days'],
  [/^buffer before/i, 'buffer_before_minutes'],
  [/^buffer after/i, 'buffer_after_minutes'],
  [/^daily maximum/i, 'daily_max_sessions'],
  [/^notice to move or cancel/i, 'cancel_notice_hours'],
];

/** A 400 refusal whose sentence names a field: { field, message } for that field. */
export function serverFieldError(err: unknown): { field: BookingOptionKey; message: string } | null {
  if (schedulingErrorStatus(err) !== 400) return null;
  const raw = (err as { response?: { data?: { message?: unknown } } }).response?.data?.message;
  const messages = (Array.isArray(raw) ? raw : [raw]).filter((m): m is string => typeof m === 'string');
  for (const message of messages) {
    const hit = SERVER_FIELD_PREFIXES.find(([re]) => re.test(message.trim()));
    if (hit) return { field: hit[1], message: message.trim().slice(0, 240) };
  }
  return null;
}

export default function CoachBookingOptionsScreen({ route }: { route?: { params?: { rule?: BookingOptionKey } } }) {
  const { colors, semanticColors: sc } = useTheme();
  const wanted = route?.params?.rule;
  const scroll = useRef<ScrollView>(null);
  const wantedRule = useRef<View>(null);
  const room = useRef({ page: 0, view: 0, brought: false });
  // The room a name needs beside its value grows with the phone's text; the values stop at twice their size, their fields too.
  const textScale = Math.max(useWindowDimensions().fontScale, 1);
  const scale = Math.min(textScale, 2);
  const q = useBookingOptions();
  const save = useUpdateBookingOptions();
  const [draft, setDraft] = useState<BookingDraft | null>(null);
  const [errors, setErrors] = useState<BookingFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [savedNote, setSavedNote] = useState<string | null>(null);
  const saving = useRef(false);
  /** What the page was filled with. A save sends only what differs from it: another rule may still be on its way from a page before. */
  const filled = useRef<Partial<BookingOptions> | null>(null);

  useEffect(() => {
    if (!q.data || filled.current) return;
    filled.current = q.data;
    setDraft(draftFromOptions(q.data));
  }, [q.data]);

  const limits = q.data?.limits ?? BOOKING_OPTION_LIMITS;
  const defaults = q.data?.defaults ?? DEFAULT_BOOKING_OPTIONS;

  const edit = (patch: Partial<BookingDraft>) => {
    setDraft((current) => (current ? { ...current, ...patch } : current));
    setSavedNote(null);
    setFormError(null);
  };

  /** The notice stops at the largest value under the client range; the sentence says why. */
  const editNotice = (noticeValue: string, noticeUnit: NoticeUnit) => {
    const n = wholeNumber(noticeValue);
    const top = largestNoticeValue(noticeUnit);
    if (n !== null && n > top) {
      edit({ noticeValue: String(top), noticeUnit });
      setErrors((current) => ({ ...current, min_notice_minutes: NOTICE_TOO_LONG_MESSAGE }));
      return;
    }
    edit({ noticeValue, noticeUnit });
  };

  const onSave = () => {
    if (!draft || saving.current) return;
    const result = validateBookingDraft(draft, limits);
    setErrors(result.errors);
    setSavedNote(null);
    if (!result.options) {
      setFormError('Fix the options marked below, then save again.');
      return;
    }
    setFormError(null);
    saving.current = true;
    const changed = Object.entries(result.options).filter(([key, value]) => value !== filled.current?.[key as BookingOptionKey]);
    save.mutate(Object.fromEntries(changed) as Partial<BookingOptions>, {
      onSuccess: (saved) => {
        filled.current = saved;
        setDraft(draftFromOptions(saved));
        setSavedNote('Booking options saved. New bookings and client moves follow them from now on.');
      },
      onError: (err) => {
        const field = serverFieldError(err);
        if (field) {
          const twice = field.field === 'min_notice_minutes' && changed.some(([key]) => key === field.field) && /how far ahead/i.test(field.message);
          filled.current = { ...filled.current, [twice ? 'booking_window_days' : field.field]: undefined }; // the number that stands there goes with the next save
          const next: BookingFieldErrors = {};
          next[field.field] = field.message;
          setErrors(next);
          setFormError('Booking options were not saved. Fix the option marked below, then save again.');
        } else if (schedulingErrorStatus(err) === 404 && schedulingErrorCode(err) === 'COACH_NOT_FOUND') {
          setFormError('Booking options were not saved. Finish coach profile setup first, then save again.');
        } else {
          setFormError(`Booking options were not saved. ${calendarErrorMessage(err, 'save booking options', 'coach')}`);
        }
      },
      onSettled: () => {
        saving.current = false;
      },
    });
  };

  /** Opened from a row of Your hours: its rule goes under the bar, once, as soon as the card is laid out. */
  const bringWanted = () => {
    const { page, view, brought } = room.current;
    const at = brought || !page || !view ? null : placeOnPage(scroll.current, wantedRule.current);
    if (!at || at.top + at.height > page) return; // the page's new length is still to come
    room.current.brought = true;
    // An iPhone does not stop at the end of a page by itself.
    const y = Math.max(0, Math.min(at.top, page - view));
    void AccessibilityInfo.isReduceMotionEnabled().then((reduced) => scroll.current?.scrollTo({ y, animated: !reduced }));
  };

  const grey = { color: palette.graphite };
  const card = [styles.card, { backgroundColor: sc.bgSurface, borderColor: colors.border }];
  const outlined = [styles.outlined, { borderColor: colors.border }];
  const buttonWord = [typography.bodyMd, styles.buttonText, { color: colors.textPrimary }];
  const field = (value: string, onChangeText: (t: string) => void, maxLength: number, accessibilityLabel: string, testID: string) => (
    <TextInput value={value} onChangeText={onChangeText} keyboardType="number-pad" maxLength={maxLength} maxFontSizeMultiplier={2} accessibilityLabel={accessibilityLabel} style={[styles.field, { width: 88 * scale, color: sc.accentText, borderColor: colors.border, backgroundColor: colors.background }]} testID={testID} />
  );
  /** A rule: its name with its value at the right, what it means, what belongs to it, and what is wrong with it. */
  const rule = (key: BookingOptionKey, name: string, value: React.ReactNode, meaning: string, more?: { under?: React.ReactNode; beside?: React.ReactNode }) => (
    <View ref={key === wanted ? wantedRule : undefined} style={[styles.rule, key !== 'min_notice_minutes' && [styles.nextRule, { borderColor: colors.border }]]}>
      <View style={styles.row}>
        <Text style={[typography.body, styles.name, { flexBasis: 80 * textScale, color: colors.textPrimary }]}>{name}</Text>
        {value}
      </View>
      <View style={styles.row}>
        <Text style={[typography.bodySmall, styles.name, grey, { flexBasis: 80 * textScale }]}>{meaning}</Text>
        {more?.beside}
      </View>
      {more?.under}
      {errors[key] ? (
        <Text style={[typography.bodySmall, { color: colors.error }]} testID={`booking-options-error-${key}`} accessibilityLiveRegion="polite">
          {errors[key]}
        </Text>
      ) : null}
    </View>
  );

  return (
    <AndroidKeyboardSpace style={{ backgroundColor: colors.background }}><ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets testID="coach-booking-options"
      ref={scroll} onLayout={(e) => { room.current.view = e.nativeEvent.layout.height; bringWanted(); }} onContentSizeChange={(_width, height) => { room.current.page = height; bringWanted(); }}>
      {/* A pull down shows the top's forest above it, never a light line under the bar. */}
      <View style={[styles.pull, { backgroundColor: sc.surface.masthead }]} />
      <Masthead underBar title="Booking options" sub="These rules apply to every appointment type, for new bookings and client moves. Sessions already booked keep their time." />
      <View style={styles.body}>
        {q.isLoading ? <Loading label="Loading booking options." /> : null}
        {q.isError ? (
          <View style={card}>
            <Text style={[typography.body, grey]} testID="booking-options-load-error">
              {bookingOptionsUnavailable(q.error)
                ? 'Booking options are not available for this account yet. Open hours and time off still control open times.'
                : calendarErrorMessage(q.error, 'load booking options', 'coach')}
            </Text>
            {!bookingOptionsUnavailable(q.error) ? (
              <Pressable onPress={() => void q.refetch()} accessibilityRole="button" accessibilityLabel="Refresh booking options" style={[outlined, styles.gap]}>
                <Text style={buttonWord} maxFontSizeMultiplier={1.6}>Refresh booking options</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {draft ? (
          <>
            <View style={[card, styles.rules]}>
              {rule('min_notice_minutes', 'Minimum notice', field(draft.noticeValue, (t) => editNotice(t, draft.noticeUnit), 6, 'Minimum notice', 'booking-options-notice'),
                `Clients cannot book a time sooner than this from now. Keep it under ${OPEN_SLOTS_RANGE_DAYS} days so clients can see open times.`, { under: (
                  <View style={styles.units}>
                    {UNITS.map((unit) => {
                      const selected = draft.noticeUnit === unit;
                      return (
                        <Pressable key={unit} onPress={() => editNotice(draft.noticeValue, unit)} accessibilityRole="button" accessibilityLabel={`Minimum notice in ${unit}`} accessibilityState={{ selected }} style={[styles.unit, { flexBasis: 56 * scale, borderColor: selected ? sc.accent : colors.border, backgroundColor: selected ? sc.accent : 'transparent' }]} testID={`booking-options-unit-${unit}`}>
                          <Text style={[typography.bodySmall, { color: selected ? sc.textOnAccent : colors.textPrimary }]} maxFontSizeMultiplier={2}>{UNIT_LABELS[unit]}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                ) })}
              {rule('booking_window_days', 'Book up to (days ahead)', field(draft.windowDays, (t) => edit({ windowDays: t }), 3, 'Book up to, in days ahead', 'booking-options-window'),
                'Open times are offered up to this many days from today.')}
              {rule('buffer_after_minutes', 'Break after each session (minutes)', field(draft.bufferAfter, (t) => edit({ bufferAfter: t }), 3, 'Break after each session, in minutes', 'booking-options-buffer-after'),
                'Free time kept after a booked session before the next one can start.')}
              {rule('buffer_before_minutes', 'Break before (minutes)', field(draft.bufferBefore, (t) => edit({ bufferBefore: t }), 3, 'Break before, in minutes', 'booking-options-buffer-before'),
                'Free time kept before a booked session, so clients cannot book right up to it.')}
              {rule('daily_max_sessions', 'Most sessions in a day',
                <Switch value={draft.dailyMaxOn} onValueChange={(on) => edit({ dailyMaxOn: on, dailyMax: on && !draft.dailyMax ? '4' : draft.dailyMax })} trackColor={{ false: colors.border, true: colors.primary }} thumbColor={sc.textOnAccent} ios_backgroundColor={colors.border} accessibilityLabel="Most sessions in a day" testID="booking-options-daily-max-on" />,
                draft.dailyMaxOn ? 'A day stops taking bookings once it has this many sessions, requests included.' : 'Off: no limit on sessions per day.',
                { beside: draft.dailyMaxOn ? field(draft.dailyMax, (t) => edit({ dailyMax: t }), 2, 'Most sessions in a day', 'booking-options-daily-max') : null })}
              {draft.cancelNotice === undefined ? null : rule('cancel_notice_hours', 'Clients can move or cancel (hours before)', field(draft.cancelNotice, (t) => edit({ cancelNotice: t }), 3, 'Clients can move or cancel, in hours before', 'booking-options-cancel-notice'),
                'Clients can move or cancel on their own until this many hours before the start, also a session that is already booked. After that they message you. 0 means until it starts.')}
            </View>

            {formError ? (
              <Text style={[typography.bodySmall, { color: colors.error }]} testID="booking-options-form-error" accessibilityLiveRegion="polite">
                {formError}
              </Text>
            ) : null}
            {savedNote ? (
              <Text style={[typography.bodySmall, { color: colors.textPrimary }]} testID="booking-options-saved" accessibilityLiveRegion="polite">
                {savedNote}
              </Text>
            ) : null}
            <PrimaryButton wrap label={save.isPending ? 'Saving' : 'Save booking options'} onPress={onSave} disabled={save.isPending} accessibilityLabel="Save booking options" style={styles.gap} testID="booking-options-save" />
            <Pressable
              onPress={() => {
                const notice = draft.cancelNotice === undefined ? undefined : defaults.cancel_notice_hours ?? 24;
                filled.current = {}; // the standard options are saved whole
                setDraft(draftFromOptions({ ...defaults, cancel_notice_hours: notice }));
                setErrors({});
                setFormError(null);
                setSavedNote(`Standard options filled in: ${formatDuration(defaults.min_notice_minutes)} notice, ${defaults.booking_window_days} days ahead, no breaks, no limit on sessions in a day${notice === undefined ? '' : `, moves and cancels up to ${hoursWords(notice)} before`}. Save to apply them.`);
              }}
              disabled={save.isPending}
              accessibilityRole="button"
              accessibilityLabel="Use the standard options"
              style={[outlined, styles.underSave]}
              testID="booking-options-defaults"
            >
              <Text style={buttonWord} maxFontSizeMultiplier={1.6}>Use the standard options</Text>
            </Pressable>
          </>
        ) : null}
      </View>
    </ScrollView></AndroidKeyboardSpace>
  );
}

const styles = StyleSheet.create({
  // Masthead steps out of the 24 at the sides.
  container: { paddingHorizontal: layout.gutter, paddingBottom: spacing['3xl'] },
  pull: { position: 'absolute', left: 0, right: 0, top: -1000, height: 1000 },
  body: { marginTop: layout.gutter, gap: spacing.md },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.card, padding: spacing.lg },
  rules: { paddingVertical: 0 },
  rule: { paddingVertical: spacing.lg, gap: spacing.sm },
  nextRule: { borderTopWidth: StyleSheet.hairlineWidth },
  // Large text in a narrow card: the value goes under its name, still at the right.
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: spacing.md, rowGap: spacing.sm },
  // No flexShrink: with both, the phone's layout engine leaves out the flexBasis and the value never goes under.
  name: { flexGrow: 1 },
  field: { fontFamily: voiceFaces.semibold, fontSize: typography.body.fontSize, minHeight: layout.touchMin, marginLeft: 'auto', paddingHorizontal: spacing.sm, paddingVertical: spacing.sm, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.input, textAlign: 'right' },
  units: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs },
  unit: { flexGrow: 1, minHeight: layout.touchMin, borderWidth: 1, borderRadius: radius.chip, alignItems: 'center', justifyContent: 'center' },
  gap: { marginTop: spacing.md },
  outlined: { minHeight: 48, borderWidth: 1, borderRadius: radius.button, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, alignItems: 'center', justifyContent: 'center' },
  underSave: { minHeight: layout.buttonHeight },
  buttonText: { textAlign: 'center' },
});
