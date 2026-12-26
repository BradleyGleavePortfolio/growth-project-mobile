/**
 * CoachAvailabilityEditorScreen — weekly recurring availability editor.
 *
 * Backend: GET /scheduling/coaches/:id/availability + POST same path
 * (atomic replace). The coach edits a local copy of the window set;
 * Save submits the full set in one call.
 *
 * Why local-edit-then-save: the backend exposes only atomic replace.
 * Per-window upsert/delete endpoints do not exist. Documented in
 * /home/user/workspace/concierge-phase1-mobile/AUDIT.md §3.
 *
 * COACH-HOURS-C-M: drawn as K5 Style C's C_availability, as Hours and rules is. In every state the forest top goes on
 * under the bar's own forest (navigation/forestBar.tsx); under it, a white card for each day.
 *
 * COACH-HOURS-PICK-M: each time is a button that opens the phone's wheels under its row (ui/pickers/PhonePicker.tsx), one
 * at a time. The rows keep their place until Save; what they show is what is kept and what Save sends.
 */

import React, { useContext, useEffect, useRef, useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { NavigationContext, useNavigation, usePreventRemove, type RouteProp } from '@react-navigation/native';
import {
  useCoachAvailability,
  useSetAvailability,
} from '../../hooks/useScheduling';
import { useSchedulingTimezone } from '../../hooks/useCalendar';
import { zoneLine } from '../../calendar/calendarTime';
import { calendarErrorMessage } from '../../calendar/schedulingErrors';
import type {
  AvailabilityWindow,
  UpsertAvailabilityWindowInput,
} from '../../api/schedulingApi';
import { colors as palette, layout, radius, spacing, typography, voiceFaces } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeProvider';
import { PrimaryButton } from '../../ui/buttons/PrimaryButton';
import { PhonePicker } from '../../ui/pickers/PhonePicker';
import type { Span } from './calendar/hoursWeek';
import { END_FIRST, fromWheels, nextWindow, timeWord, toWheels, withStart, wrong } from './calendar/pickHours';
import { PressAnswer } from './calendar/PressAnswer';
import { Loading, Masthead, mealStyles } from './meals/mealUi';

export type CoachAvailabilityEditorParams = { coachId: string };

interface Props {
  route: RouteProp<
    { CoachAvailabilityEditor: CoachAvailabilityEditorParams },
    'CoachAvailabilityEditor'
  >;
}

const DAY_LABELS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

type DraftWindow = UpsertAvailabilityWindowInput & { _key: string };

function toDraft(w: AvailabilityWindow): DraftWindow {
  return {
    _key: w.id,
    day_of_week: w.day_of_week,
    start_minute: w.start_minute,
    end_minute: w.end_minute,
    session_type_id: w.session_type_id ?? undefined,
  };
}

const spanOf = (w: DraftWindow): Span => ({ start: w.start_minute, end: w.end_minute });
/** The same windows, in whatever order they stand on the page. */
const sameHours = (a: DraftWindow[], b: DraftWindow[]) => {
  const told = (all: DraftWindow[]) => all.map((w) => [w.day_of_week, w.start_minute, w.end_minute, w.session_type_id ?? ''].join()).sort().join(';');
  return told(a) === told(b);
};

type Field = 'start' | 'end';
/** The rows, and the time whose wheels are open; `was`: its row as they opened. */
interface Page { rows: DraftWindow[]; open: { key: string; field: Field; was: Span } | null }

/**
 * Hours that are not saved are lost with the page: every way off it asks, once at a time (Back, the swipe, a tap on the tab).
 * It stands on the page only while there are some.
 */
function AskBeforeLeaving() {
  const navigation = useNavigation();
  const asking = useRef(false);
  usePreventRemove(true, ({ data }) => {
    if (asking.current) return;
    asking.current = true;
    const stay = () => { asking.current = false; };
    Alert.alert('Leave without saving?', undefined, [
      { text: 'Stay', style: 'cancel', onPress: stay },
      // This page and no other: `dispatch` adds the page, `target` is its stack.
      { text: 'Leave', style: 'destructive', onPress: () => { stay(); navigation.dispatch({ ...data.action, target: navigation.getState()?.key }); } },
    ], { onDismiss: stay });
  });
  return null;
}

export default function CoachAvailabilityEditorScreen({ route }: Props) {
  const { coachId } = route.params;
  const { colors, semanticColors: sc } = useTheme();
  const { data, isLoading, isError, error, refetch } = useCoachAvailability(coachId);
  const calendarZone = useSchedulingTimezone(coachId);
  const setAvailability = useSetAvailability(coachId);
  const [{ rows, open }, setPage] = useState<Page>({ rows: [], open: null });
  const [sent, setSent] = useState<DraftWindow[]>(); // the rows of the last Save, as long as nothing is changed after it
  const [refused, setRefused] = useState<{ rows: DraftWindow[]; press: number }>(); // the rows that Save did not send, and which press it was
  const inStack = !!useContext(NavigationContext); // a page drawn on its own has nowhere to leave to
  const saving = useRef(false);
  const typed = useRef(false); // from the coach's first change or Save on, no late answer takes these hours away

  // An equal answer changes nothing; another one closes the wheels, whose row may be gone.
  useEffect(() => {
    if (!data || typed.current) return;
    const next = data.map(toDraft);
    setPage((cur) => (sameHours(cur.rows, next) ? cur : { rows: next, open: null }));
  }, [data]);

  const change = (make: (rows: DraftWindow[]) => DraftWindow[]) => {
    typed.current = true;
    setPage((cur) => ({ rows: make(cur.rows), open: null }));
  };
  const addWindow = (day: number) => {
    const _key = `new-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    change((cur) => {
      const { start, end } = nextWindow(cur.filter((w) => w.day_of_week === day).map(spanOf));
      return [...cur, { _key, day_of_week: day, start_minute: start, end_minute: end }];
    });
  };
  const close = () => setPage((cur) => ({ ...cur, open: null }));
  const toggle = (w: DraftWindow, field: Field) => setPage((cur) => ({
    ...cur, open: cur.open?.key === w._key && cur.open.field === field ? null : { key: w._key, field, was: spanOf(w) },
  }));
  const pick = (date: Date) => {
    typed.current = true;
    setPage((cur) => {
      const row = cur.rows.find((w) => w._key === cur.open?.key);
      if (!cur.open || !row) return cur;
      const minute = fromWheels(date, cur.open.field);
      const { start, end } = cur.open.field === 'start' ? withStart(cur.open.was, minute) : { start: row.start_minute, end: minute };
      if (start === row.start_minute && end === row.end_minute) return cur;
      return { ...cur, rows: cur.rows.map((w) => (w === row ? { ...w, start_minute: start, end_minute: end } : w)) };
    });
  };

  const onSave = () => {
    if (!calendarZone.data || saving.current || setAvailability.isPending) return;
    close();
    if (rows.some((w) => wrong(spanOf(w)))) {
      setRefused((last) => ({ rows, press: (last?.press ?? 0) + 1 }));
      return;
    }
    saving.current = true;
    typed.current = true;
    setSent(rows);
    setAvailability.mutate({ windows: rows.map(({ _key: _unused, ...rest }) => rest) }, {
      onSuccess: (saved) => {
        const next = saved.map(toDraft);
        setSent(next);
        setPage({ rows: next, open: null });
      },
      onSettled: () => { saving.current = false; },
    });
  };

  const card = [styles.card, { backgroundColor: sc.bgSurface, borderColor: colors.border }];
  const page = (body: React.ReactNode) => (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.container}
    >
      {/* A pull down shows the top's forest above it, never a light line under the bar. */}
      <View style={[styles.pull, { backgroundColor: sc.surface.masthead }]} />
      {/* While the zone is not known its line keeps its height and says nothing. */}
      <Masthead underBar title={<Text accessibilityRole="header" maxFontSizeMultiplier={1.5} style={[mealStyles.title, { color: sc.textOnAccent }]}>Weekly availability</Text>}>
        <Text maxFontSizeMultiplier={1.6} accessible={!!calendarZone.data} style={[typography.body, { color: sc.textOnMastheadMuted }]}>{calendarZone.data ? zoneLine(new Date(), calendarZone.data) : ' '}</Text>
      </Masthead>
      <View style={styles.body}>{body}</View>
    </ScrollView>
  );

  if (isLoading) return page(<Loading label="Loading" />);

  if (isError && !typed.current) {
    return page(
      <View style={card}>
        <Text style={[typography.body, { color: palette.graphite }]}>
          {calendarErrorMessage(error, 'load weekly availability', 'coach')}
        </Text>
        <PrimaryButton label="Retry" onPress={() => void refetch()} style={styles.gap} />
      </View>,
    );
  }

  const isSaving = setAvailability.isPending;
  const kept = setAvailability.isSuccess && sent === rows;
  const answer = refused?.rows === rows ? { text: 'Fix the times marked above, then save again.', bad: true }
    : isSaving ? null
      : setAvailability.isError ? { text: calendarErrorMessage(setAvailability.error, 'save weekly availability', 'coach'), bad: true }
        : kept ? { text: 'Saved.', bad: false } : null;
  const unsaved = typed.current && !!data && !isSaving && !kept && !sameHours(rows, data.map(toDraft));
  /** While Save runs nothing can be changed: its answer takes the place of the rows. */
  const timeButton = (w: DraftWindow, day: string, field: Field) => {
    const isOpen = open?.key === w._key && open.field === field;
    return (
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${day}, ${field} time`} accessibilityValue={{ text: timeWord(spanOf(w)[field]) }}
        accessibilityState={{ expanded: isOpen, disabled: isSaving }} disabled={isSaving} onPress={() => toggle(w, field)}
        style={[styles.timeChip, { borderColor: isOpen ? sc.accent : colors.border }]}>
        <Text style={[typography.body, styles.time, { color: sc.accentText }]} maxFontSizeMultiplier={2}>{timeWord(spanOf(w)[field])}</Text>
      </TouchableOpacity>
    );
  };

  return page(
    <>
      {inStack && typed.current ? <AskBeforeLeaving /> : null}
      {calendarZone.isError ? (
        <View style={card}>
          <Text style={[typography.bodySmall, { color: colors.error }]}>{calendarErrorMessage(calendarZone.error, 'load the calendar time zone', 'coach')}</Text>
          <TouchableOpacity onPress={() => void calendarZone.refetch()} accessibilityRole="button" accessibilityLabel="Refresh calendar time zone" style={[styles.outlined, { borderColor: colors.border }]}>
            <Text style={[typography.bodyMd, styles.buttonText, { color: colors.textPrimary }]} maxFontSizeMultiplier={1.6}>Refresh calendar time zone</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {DAY_LABELS.map((label, dayIdx) => {
        const windows = rows.filter((w) => w.day_of_week === dayIdx);
        return (
          <View key={label} style={card}>
            <Text style={[typography.h3, { color: colors.textPrimary }]}>{label}</Text>
            {windows.length === 0 ? <Text style={[typography.bodySmall, { color: palette.graphite, marginTop: spacing.xs }]}>No windows.</Text> : null}
            {windows.map((w, n) => {
              const wheels = open?.key === w._key ? open.field : null;
              return (
                <React.Fragment key={w._key}>
                  <View style={[styles.windowRow, n > 0 && [styles.nextWindow, { borderColor: colors.border }]]}>
                    {timeButton(w, label, 'start')}
                    <Text style={[typography.body, styles.to, { color: palette.graphite }]} maxFontSizeMultiplier={2}>to</Text>
                    {/* The end time and Remove go to the next line together, so neither is cut or stands alone. */}
                    <View style={styles.endAndRemove}>
                      {timeButton(w, label, 'end')}
                      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Remove window" accessibilityState={{ disabled: isSaving }} disabled={isSaving}
                        onPress={() => change((cur) => cur.filter((x) => x._key !== w._key))} style={styles.removeBtn}>
                        <Text style={[typography.body, { color: colors.error }]} maxFontSizeMultiplier={2}>Remove</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                  {wheels ? <PhonePicker key={wheels} mode="time" value={toWheels(spanOf(w)[wheels])} onPicked={pick} onClose={close} testID="hours-wheels" /> : null}
                  {!wheels && wrong(spanOf(w)) ? <PressAnswer inPlace bad text={END_FIRST} /> : null}
                </React.Fragment>
              );
            })}
            <TouchableOpacity accessibilityRole="button" accessibilityState={{ disabled: isSaving }} disabled={isSaving} onPress={() => addWindow(dayIdx)}
              style={[styles.outlined, { borderColor: colors.border }]}>
              <Text style={[typography.bodyMd, styles.buttonText, { color: sc.accentText }]} maxFontSizeMultiplier={1.6}>Add window</Text>
            </TouchableOpacity>
          </View>
        );
      })}

      {answer ? <PressAnswer key={refused?.rows === rows ? refused.press : 'save'} still={!!open} {...answer} /> : null}
      <PrimaryButton
        wrap
        label={isSaving ? 'Saving...' : 'Save availability'}
        onPress={onSave}
        disabled={isSaving || !calendarZone.data}
        style={styles.save}
      />
    </>,
  );
}

const styles = StyleSheet.create({
  // Masthead steps out of the 24 at the sides.
  container: { paddingHorizontal: layout.gutter, paddingBottom: spacing['3xl'] },
  pull: { position: 'absolute', left: 0, right: 0, top: -1000, height: 1000 },
  body: { marginTop: layout.gutter, gap: spacing.md },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.card, padding: spacing.lg },
  gap: { marginTop: spacing.lg },
  windowRow: {
    flexDirection: 'row',
    // On a small phone or with large text the end time wraps, with Remove.
    flexWrap: 'wrap',
    alignItems: 'center',
    rowGap: spacing.sm,
    marginTop: spacing.md,
  },
  nextWindow: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.md },
  // No flexShrink: with both, the phone's layout engine counts this part as 0 wide and never puts it on the next line.
  endAndRemove: { flexGrow: 1, maxWidth: '100%', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  timeChip: {
    borderWidth: 1,
    borderRadius: radius.input,
    paddingHorizontal: spacing.sm,
    minHeight: layout.touchMin,
    alignItems: 'center',
    justifyContent: 'center',
  },
  to: { marginHorizontal: spacing.sm },
  time: { fontFamily: voiceFaces.semibold },
  removeBtn: {
    marginLeft: 'auto',
    paddingLeft: spacing.sm,
    minHeight: layout.touchMin,
    minWidth: layout.touchMin,
    justifyContent: 'center',
  },
  outlined: {
    marginTop: spacing.lg,
    borderWidth: 1,
    borderRadius: radius.button,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    alignItems: 'center',
    minHeight: 48,
    justifyContent: 'center',
  },
  buttonText: { textAlign: 'center' },
  save: { marginTop: spacing.md },
});
