/**
 * CoachTimeOffScreen — S-SCHED time off (availability overrides).
 *
 * Add a full day off or a blocked stretch of hours on a date; remove it
 * again. Dates and times are in the coach profile's time zone. Calendar
 * refreshes open slots; the existing backend slot cache lasts up to 60 seconds.
 *
 * COACH-HOURS-C-M: drawn as K5 Style C. In every state the forest top goes on under the bar's own forest
 * (navigation/forestBar.tsx); under it one white card holds the form and each entry is a white card.
 *
 * COACH-HOURS-PICK-M: the date, From and To are buttons that open the phone's own calendar or wheels under them, one at a
 * time (ui/pickers/PhonePicker.tsx). The answer to Add stands over it and names the sessions that are still on that day:
 * time off cancels none.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Keyboard, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { toIsoDate } from '../../api/programsApi';
import { schedulingApi, type AvailabilityOverride, type CreateAvailabilityOverrideInput } from '../../api/schedulingApi';
import {
  useCreateAvailabilityOverride,
  useDeleteAvailabilityOverride,
  useMyAvailabilityOverrides,
  useSchedulingTimezone,
} from '../../hooks/useCalendar';
import { colors as palette, layout, radius, spacing, typography, voiceFaces } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeProvider';
import { PrimaryButton } from '../../ui/buttons/PrimaryButton';
import { AndroidKeyboardSpace } from '../../ui/layout/KeyboardAvoidingView';
import { PhonePicker } from '../../ui/pickers/PhonePicker';
import { calendarErrorMessage } from '../../calendar/schedulingErrors';
import { calendarDateInZone, zoneLine } from '../../calendar/calendarTime';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import type { Span } from './calendar/hoursWeek';
import {
  aroundDay, dayWord, describeOverride, END_FIRST, fromWheels, standingWords, stillStanding, timeCode, timeWord, toCalendar, toWheels, withStart, wrong,
} from './calendar/pickHours';
import { PressAnswer } from './calendar/PressAnswer';
import { Loading, Masthead } from './meals/mealUi';

/** Returns an error message, or null when the entry can be saved. */
export function validateTimeOff(date: string, fullDay: boolean, hours: Span, today: string): string | null {
  if (date < today) return 'Pick today or a later date.';
  return !fullDay && wrong(hours) ? END_FIRST : null;
}

type Field = 'date' | 'start' | 'end';
/** What stands over Add. `more`: the sessions that are still on that day, once they are read; `press`: whose answer it is. */
interface Answer { text: string; more?: string; bad?: boolean; press: number }

export default function CoachTimeOffScreen() {
  const { colors, semanticColors: sc } = useTheme();
  const me = useCurrentUser();
  const timezone = useSchedulingTimezone(me?.id);
  const { width, fontScale } = useWindowDimensions();
  const timeWidth = 100 * Math.min(Math.max(fontScale, 1), 2); // "12:30 PM" in its box
  const stacked = 2 * timeWidth + spacing.md > width - 2 * (layout.gutter + spacing.lg); // To stands under From
  const todayNow = () => (timezone.data ? calendarDateInZone(new Date(), timezone.data) : '');
  const today = todayNow();
  const until = useMemo(() => {
    if (!today) return '';
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 180);
    return d.toISOString().slice(0, 10);
  }, [today]);
  const create = useCreateAvailabilityOverride();
  const remove = useDeleteAvailabilityOverride();
  const [date, setDate] = useState('');
  useEffect(() => { if (today) setDate((current) => current || today); }, [today]);
  const [fullDay, setFullDay] = useState(true);
  const [hours, setHours] = useState<Span>({ start: 9 * 60, end: 12 * 60 });
  const [open, setOpen] = useState<{ field: Field; was: Span } | null>(null); // `was`: From and To as the wheels opened
  const [note, setNote] = useState('');
  const [answer, setAnswer] = useState<Answer | null>(null);
  const presses = useRef(0); // the same words after another press are a new answer
  const saving = useRef(false);
  const asked = useRef('');
  if (open?.field !== 'date') asked.current = date; // while the calendar is turned the list is not read for each day of it
  const q = useMyAvailabilityOverrides(today, asked.current > until ? asked.current : until);
  // The full day added last, until the list has been read again: a second tap must not make it twice.
  const added = useRef('');
  useEffect(() => { added.current = ''; }, [q.data]);
  const removed = useRef(new Set<string>()); // these may stand in the list until it has been read again

  const close = () => setOpen(null);
  const toggle = (field: Field) => {
    if (field === 'date' && date < todayNow()) { // the page stood open past midnight
      setDate(todayNow());
      setAnswer(null);
    }
    setOpen(open?.field === field ? null : { field, was: hours });
  };
  /** Every change by the coach takes the last answer away. */
  const pick = (picked: Date) => {
    if (!open) return;
    setAnswer(null);
    if (open.field === 'date') setDate(toIsoDate(picked));
    else {
      const minute = fromWheels(picked, open.field);
      setHours(open.field === 'start' ? withStart(open.was, minute) : { ...hours, end: minute });
    }
  };

  /** Time off cancels nothing, so the coach is told who still stands before a closed door. A failed read says nothing. */
  const lookForSessions = async (entry: Omit<AvailabilityOverride, 'id' | 'coach_id' | 'note'>, told: Answer, zone: string) => {
    try {
      const { sessions } = await schedulingApi.getCoachCalendar(...aroundDay(entry.date));
      const more = standingWords(stillStanding(sessions, entry, zone, new Date()), entry.start_minute === null);
      if (more) setAnswer((now) => (now === told ? { ...told, more } : now));
    } catch { /* the day off itself is saved, and that is what stands there */ }
  };

  const add = () => {
    const zone = timezone.data;
    if (saving.current || !zone) return;
    const press = ++presses.current;
    Keyboard.dismiss(); // the answer needs its room
    close();
    const problem = validateTimeOff(date, fullDay, hours, todayNow());
    if (problem) {
      setAnswer({ text: problem, bad: true, press });
      return;
    }
    if (fullDay && (added.current === date || rows.some((o) => !removed.current.has(o.id) && o.kind !== 'extra' && o.start_minute === null && o.date.slice(0, 10) === date))) {
      setAnswer({ text: `${dayWord(date, today)} is off already.`, press });
      return;
    }
    saving.current = true;
    setAnswer(null);
    const kind = fullDay ? 'holiday' as const : 'block' as const;
    const input: CreateAvailabilityOverrideInput = {
      date,
      kind,
      ...(fullDay ? {} : { start_time: timeCode(hours.start), end_time: timeCode(hours.end) }),
      ...(note.trim() ? { note: note.trim() } : {}),
    };
    create.mutate(input, {
      onSuccess: () => {
        const entry = { date, kind, start_minute: fullDay ? null : hours.start, end_minute: fullDay ? null : hours.end };
        const told = { text: `Time off added: ${describeOverride(entry, today)}.`, press };
        if (fullDay) added.current = date;
        setNote((now) => (now === note ? '' : now));
        setAnswer(told);
        void lookForSessions(entry, told, zone);
      },
      onError: (err) => setAnswer({ text: calendarErrorMessage(err, 'save time off', 'coach'), bad: true, press }),
      onSettled: () => {
        saving.current = false;
      },
    });
  };

  const confirmRemove = (o: AvailabilityOverride) => {
    Alert.alert('Remove this time off?', describeOverride(o, today), [
      { text: 'Keep', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => {
        if (saving.current || remove.isPending) return;
        saving.current = true;
        const press = ++presses.current;
        setAnswer(null);
        remove.mutate({ id: o.id }, {
          onSuccess: () => { removed.current.add(o.id); },
          onError: (err) => setAnswer({ text: calendarErrorMessage(err, 'remove time off', 'coach'), bad: true, press }),
          onSettled: () => { saving.current = false; },
        });
      } },
    ]);
  };

  const rows = q.data ?? [];

  const grey = { color: palette.graphite };
  const card = [styles.card, { backgroundColor: sc.bgSurface, borderColor: colors.border }];
  const outlined = [styles.outlined, { borderColor: colors.border }];
  const buttonWord = [typography.bodyMd, styles.buttonText, { color: colors.textPrimary }];
  const label = [styles.label, { color: colors.textPrimary }];
  const box = [styles.input, { borderColor: colors.border, backgroundColor: colors.background }];
  const input = [box, { color: colors.textPrimary }];
  /** A button with the look of the boxes; its picker stands under it while it is open. */
  const pickButton = (field: Field, name: string, value: string, disabled = false) => (
    <Pressable onPress={() => toggle(field)} disabled={disabled} accessibilityRole="button" accessibilityLabel={name} accessibilityValue={{ text: value }}
      accessibilityState={{ expanded: open?.field === field, disabled }} style={[box, open?.field === field && { borderColor: sc.accent }]} testID={`time-off-${field}`}>
      <Text style={[typography.body, styles.value, { color: sc.accentText }]} maxFontSizeMultiplier={2}>{value || ' '}</Text>
    </Pressable>
  );
  const picker = (field: Field, value: Date) => (
    <PhonePicker key={field} mode={field === 'date' ? 'day' : 'time'} value={value} onPicked={pick} onClose={close} testID="time-off-picker"
      {...(field === 'date' ? { minDay: toCalendar(today) } : null)} />
  );

  return (
    <AndroidKeyboardSpace style={{ backgroundColor: colors.background }}><ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets testID="coach-time-off">
      {/* A pull down shows the top's forest above it, never a light line under the bar. */}
      <View style={[styles.pull, { backgroundColor: sc.surface.masthead }]} />
      <Masthead underBar title="Time off">
        {/* While the zone is not known its line keeps its height and says nothing. */}
        <Text maxFontSizeMultiplier={1.6} accessible={!!timezone.data} style={[typography.body, { color: sc.textOnMastheadMuted }]}>{timezone.data ? zoneLine(new Date(), timezone.data) : ' '}</Text>
      </Masthead>
      <View style={styles.body}>
        <Text style={[typography.bodySmall, grey]}>
          Time off removes open times in Calendar. Existing bookings are not cancelled.
        </Text>
        {timezone.isError ? (
          <View style={card}>
            <Text style={[typography.bodySmall, { color: colors.error }]}>{calendarErrorMessage(timezone.error, 'load the calendar time zone', 'coach')}</Text>
            <Pressable onPress={() => void timezone.refetch()} accessibilityRole="button" accessibilityLabel="Refresh calendar time zone" style={outlined}>
              <Text style={buttonWord} maxFontSizeMultiplier={1.6}>Refresh calendar time zone</Text>
            </Pressable>
          </View>
        ) : null}

        <View style={card}>
          <Text style={[label, styles.first]}>Date</Text>
          {pickButton('date', 'Date', date ? dayWord(date, today) : '', !timezone.data)}
          {open?.field === 'date' ? picker('date', toCalendar(date)) : null}
          <View style={styles.switchRow}>
            <Text style={[typography.body, { color: colors.textPrimary, flex: 1 }]}>Full day</Text>
            <Switch value={fullDay} onValueChange={(on) => { setAnswer(null); close(); setFullDay(on); }} trackColor={{ false: colors.border, true: colors.primary }} thumbColor={sc.textOnAccent} ios_backgroundColor={colors.border} accessibilityLabel="Full day" testID="time-off-full-day" />
          </View>
          {!fullDay ? (
            <>
              <View style={styles.timeRow}>
                <View style={[styles.timeCol, { flexBasis: timeWidth }]}>
                  <Text style={label}>From</Text>
                  {pickButton('start', 'From', timeWord(hours.start))}
                  {stacked && open?.field === 'start' ? picker('start', toWheels(hours.start)) : null}
                </View>
                <View style={[styles.timeCol, { flexBasis: timeWidth }]}>
                  <Text style={label}>To</Text>
                  {pickButton('end', 'To', timeWord(hours.end))}
                </View>
              </View>
              {open?.field === 'end' || (!stacked && open?.field === 'start') ? picker(open.field, toWheels(hours[open.field])) : null}
              {wrong(hours) && !(open && open.field !== 'date') && answer?.text !== END_FIRST ? <PressAnswer inPlace bad text={END_FIRST} /> : null}
            </>
          ) : null}
          <Text style={label}>Note for yourself (optional)</Text>
          <TextInput value={note} onChangeText={(text) => { setAnswer(null); setNote(text); }} onFocus={close} maxLength={200} accessibilityLabel="Note" style={input} />
          {answer ? <View style={styles.answer}><PressAnswer key={answer.press} still={!!open} text={answer.text + (answer.more ?? '')} bad={answer.bad} testID={answer.bad ? 'time-off-error' : 'time-off-told'} /></View> : null}
          <PrimaryButton label="Add time off" onPress={add} disabled={!timezone.data} loading={create.isPending} style={styles.add} testID="time-off-add" />
        </View>

        <Text style={[typography.h3, styles.head, { color: colors.textPrimary }]} accessibilityRole="header">
          Coming up
        </Text>
        {q.isLoading ? <Loading label="Loading." /> : null}
        {q.isError ? (
          <View style={card}>
            <Text style={[typography.body, grey]}>{calendarErrorMessage(q.error, 'load time off', 'coach')}</Text>
            <Pressable onPress={() => void q.refetch()} accessibilityRole="button" accessibilityLabel="Refresh time off" style={outlined}>
              <Text style={buttonWord} maxFontSizeMultiplier={1.6}>Refresh time off</Text>
            </Pressable>
          </View>
        ) : null}
        {timezone.data && !q.isLoading && !q.isError && rows.length === 0 ? (
          <View style={card}>
            <Text style={[typography.body, grey]} testID="time-off-empty">
              No time off planned.
            </Text>
          </View>
        ) : null}
        {rows.map((o) => (
          <View key={o.id} style={card} testID={`time-off-${o.id}`}>
            <Text style={[typography.body, { color: colors.textPrimary }]}>{describeOverride(o, today)}</Text>
            {o.note ? <Text style={[typography.bodySmall, grey, styles.close]}>{o.note}</Text> : null}
            <Pressable onPress={() => confirmRemove(o)} disabled={remove.isPending || create.isPending} accessibilityRole="button" accessibilityLabel={`Remove ${describeOverride(o, today)}`} style={outlined} testID={`time-off-remove-${o.id}`}>
              <Text style={buttonWord} maxFontSizeMultiplier={1.6}>Remove</Text>
            </Pressable>
          </View>
        ))}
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
  label: { ...typography.bodySmall, fontFamily: voiceFaces.semibold, marginTop: spacing.lg, marginBottom: spacing.sm },
  first: { marginTop: 0 },
  input: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.input, padding: spacing.md, ...typography.body },
  switchRow: { flexDirection: 'row', alignItems: 'center', minHeight: layout.touchMin, marginTop: spacing.md, gap: spacing.md },
  value: { fontFamily: voiceFaces.semibold },
  // One under the other when the two do not fit. No flexShrink: with both, the phone's layout engine never wraps them.
  timeRow: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.md },
  timeCol: { flexGrow: 1, maxWidth: '100%' },
  answer: { marginTop: spacing.md },
  close: { marginTop: spacing.xs },
  add: { marginTop: spacing.xl },
  head: { marginTop: spacing.md },
  outlined: { minHeight: 48, borderWidth: 1, borderRadius: radius.button, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, alignItems: 'center', justifyContent: 'center', marginTop: spacing.lg },
  buttonText: { textAlign: 'center' },
});
