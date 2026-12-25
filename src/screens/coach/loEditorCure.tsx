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
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import type { RouteProp } from '@react-navigation/native';
import {
  useCoachAvailability,
  useSetAvailability,
} from '../../hooks/useScheduling';
import { useSchedulingTimezone } from '../../hooks/useCalendar';
import { calendarErrorMessage } from '../../calendar/schedulingErrors';
import type {
  AvailabilityWindow,
  UpsertAvailabilityWindowInput,
} from '../../api/schedulingApi';
import { colors as palette, layout, radius, spacing, typography, voiceFaces } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeProvider';
import { PrimaryButton } from '../../ui/buttons/PrimaryButton';
import { Loading, Masthead } from './meals/mealUi';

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

function minutesToLabel(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  const hh = String(h).padStart(2, '0');
  const mm = String(m).padStart(2, '0');
  return `${hh}:${mm}`;
}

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

export default function CoachAvailabilityEditorScreen({ route }: Props) {
  const { coachId } = route.params;
  const { colors, semanticColors: sc } = useTheme();
  const { data, isLoading, isError, error, refetch } = useCoachAvailability(coachId);
  const calendarZone = useSchedulingTimezone(coachId);
  const setAvailability = useSetAvailability(coachId);
  const [draft, setDraft] = useState<DraftWindow[]>([]);
  const sentDraft = useRef<DraftWindow[] | null>(null); // what the last Save sent
  const typed = useRef(false); // from the coach's first change on, no late answer takes these hours away

  useEffect(() => {
    if (data && !typed.current) setDraft(data.map(toDraft));
  }, [data]);

  const groupedByDay = useMemo(() => {
    const out: Record<number, DraftWindow[]> = {};
    for (let i = 0; i < 7; i += 1) out[i] = [];
    for (const w of draft) out[w.day_of_week].push(w);
    for (let i = 0; i < 7; i += 1) {
      out[i].sort((a, b) => a.start_minute - b.start_minute);
    }
    return out;
  }, [draft]);

  const addWindow = useCallback((dayOfWeek: number) => {
    typed.current = true;
    const _key = `new-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setDraft((cur) => [
      ...cur,
      {
        _key,
        day_of_week: dayOfWeek,
        start_minute: 9 * 60,
        end_minute: 10 * 60,
      },
    ]);
  }, []);

  const removeWindow = useCallback((key: string) => {
    typed.current = true;
    setDraft((cur) => cur.filter((w) => w._key !== key));
  }, []);

  const updateTime = useCallback(
    (key: string, field: 'start_minute' | 'end_minute', minute: number) => {
      typed.current = true;
      setDraft((cur) =>
        cur.map((w) => (w._key === key ? { ...w, [field]: minute } : w)),
      );
    },
    [],
  );

  const onSave = useCallback(() => {
    if (!calendarZone.data || setAvailability.isPending) return;
    const windows: UpsertAvailabilityWindowInput[] = draft.map(
      ({ _key: _unused, ...rest }) => rest,
    );
    typed.current = true;
    sentDraft.current = draft;
    setAvailability.mutate({ windows });
  }, [draft, setAvailability, calendarZone.data]);

  const card = [styles.card, { backgroundColor: sc.bgSurface, borderColor: colors.border }];
  // V-5 fix: the previous copy claimed "Times shown in <deviceTZ>" but the editor stores minute-of-day that the
  // backend interprets relative to the coach's profile timezone, not the device TZ. That's correct behaviour
  // (DST-stable, no client-clock drift) but the label was misleading and the audit caught it. Make the contract explicit.
  const zoneLine = `Times use your coach calendar time zone: ${calendarZone.data ?? 'loading the coach calendar time zone'}.`;
  const page = (body: React.ReactNode) => (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.container}
    >
      {/* A pull down shows the top's forest above it, never a light line under the bar. */}
      <View style={[styles.pull, { backgroundColor: sc.surface.masthead }]} />
      <Masthead underBar title="Weekly availability" sub={zoneLine} />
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

  return page(
    <>
      {calendarZone.isError ? (
        <View style={card}>
          <Text style={[typography.bodySmall, { color: colors.error }]}>{calendarErrorMessage(calendarZone.error, 'load the calendar time zone', 'coach')}</Text>
          <TouchableOpacity onPress={() => void calendarZone.refetch()} accessibilityRole="button" accessibilityLabel="Refresh calendar time zone" style={[styles.outlined, { borderColor: colors.border }]}>
            <Text style={[typography.bodyMd, styles.buttonText, { color: colors.textPrimary }]} maxFontSizeMultiplier={1.6}>Refresh calendar time zone</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {DAY_LABELS.map((label, dayIdx) => (
        <View
          key={label}
          style={card}
        >
          <Text style={[typography.h3, { color: colors.textPrimary }]}>
            {label}
          </Text>
          {groupedByDay[dayIdx].length === 0 ? (
            <Text
              style={[
                typography.bodySmall,
                { color: palette.graphite, marginTop: spacing.xs },
              ]}
            >
              No windows.
            </Text>
          ) : null}
          {groupedByDay[dayIdx].map((w, n) => (
            <View key={w._key} style={[styles.windowRow, n > 0 && [styles.nextWindow, { borderColor: colors.border }]]}>
              <View style={styles.stepperGroup}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Start time minus 30 minutes"
                  onPress={() =>
                    updateTime(
                      w._key,
                      'start_minute',
                      Math.max(0, w.start_minute - 30),
                    )
                  }
                  hitSlop={4}
                  style={[styles.stepBtn, { borderColor: colors.border }]}
                >
                  <Text style={[typography.body, { color: colors.textPrimary }]} maxFontSizeMultiplier={1.3}>−</Text>
                </TouchableOpacity>
                <View style={[styles.timeChip, { borderColor: colors.border }]}>
                  <Text style={[typography.body, styles.time, { color: sc.accentText }]} maxFontSizeMultiplier={2}>
                    {minutesToLabel(w.start_minute)}
                  </Text>
                </View>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Start time plus 30 minutes"
                  onPress={() =>
                    updateTime(
                      w._key,
                      'start_minute',
                      Math.min(w.end_minute - 30, w.start_minute + 30),
                    )
                  }
                  hitSlop={4}
                  style={[styles.stepBtn, { borderColor: colors.border }]}
                >
                  <Text style={[typography.body, { color: colors.textPrimary }]} maxFontSizeMultiplier={1.3}>+</Text>
                </TouchableOpacity>
              </View>
              <Text
                style={[typography.body, { color: palette.graphite, marginHorizontal: spacing.sm }]}
                maxFontSizeMultiplier={2}
              >
                to
              </Text>
              {/* The end time and Remove go to the next line together, so no step button is cut or stands alone. */}
              <View style={styles.endAndRemove}>
                <View style={styles.stepperGroup}>
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel="End time minus 30 minutes"
                    onPress={() =>
                      updateTime(
                        w._key,
                        'end_minute',
                        Math.max(w.start_minute + 30, w.end_minute - 30),
                      )
                    }
                    hitSlop={4}
                    style={[styles.stepBtn, { borderColor: colors.border }]}
                  >
                    <Text style={[typography.body, { color: colors.textPrimary }]} maxFontSizeMultiplier={1.3}>−</Text>
                  </TouchableOpacity>
                  <View style={[styles.timeChip, { borderColor: colors.border }]}>
                    <Text style={[typography.body, styles.time, { color: sc.accentText }]} maxFontSizeMultiplier={2}>
                      {minutesToLabel(w.end_minute)}
                    </Text>
                  </View>
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel="End time plus 30 minutes"
                    onPress={() =>
                      updateTime(
                        w._key,
                        'end_minute',
                        Math.min(1440, w.end_minute + 30),
                      )
                    }
                    hitSlop={4}
                    style={[styles.stepBtn, { borderColor: colors.border }]}
                  >
                    <Text style={[typography.body, { color: colors.textPrimary }]} maxFontSizeMultiplier={1.3}>+</Text>
                  </TouchableOpacity>
                </View>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Remove window"
                  onPress={() => removeWindow(w._key)}
                  style={styles.removeBtn}
                >
                  <Text style={[typography.body, { color: colors.error }]}>
                    Remove
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => addWindow(dayIdx)}
            style={[styles.outlined, { borderColor: colors.border }]}
          >
            <Text style={[typography.bodyMd, styles.buttonText, { color: sc.accentText }]} maxFontSizeMultiplier={1.6}>
              Add window
            </Text>
          </TouchableOpacity>
        </View>
      ))}

      <PrimaryButton
        wrap
        label={isSaving ? 'Saving...' : 'Save availability'}
        onPress={onSave}
        disabled={isSaving || !calendarZone.data}
        style={styles.save}
      />

      {setAvailability.isError ? (
        <Text style={[typography.bodySmall, { color: colors.error }]}>
          {calendarErrorMessage(setAvailability.error, 'save weekly availability', 'coach')}
        </Text>
      ) : null}
      {setAvailability.isSuccess && sentDraft.current === draft ? (
        <Text style={[typography.bodySmall, { color: palette.graphite }]}>
          Saved.
        </Text>
      ) : null}
    </>,
  );
}

const styles = StyleSheet.create({
  // Masthead steps out of the 24 at the sides. The room at the end is for the answer under Save: it shows without a scroll.
  container: { paddingHorizontal: layout.gutter, paddingBottom: spacing['3xl'] * 2 },
  pull: { position: 'absolute', left: 0, right: 0, top: -1000, height: 1000 },
  body: { marginTop: layout.gutter, gap: spacing.md },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.card, padding: spacing.lg },
  gap: { marginTop: spacing.lg },
  windowRow: {
    flexDirection: 'row',
    // Two steppers and Remove are wider than a phone's card: the second one wraps, with Remove.
    flexWrap: 'wrap',
    alignItems: 'center',
    rowGap: spacing.sm,
    marginTop: spacing.md,
  },
  nextWindow: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.md },
  // No flexShrink: with both, the phone's layout engine counts this part as 0 wide and never puts it on the next line.
  endAndRemove: { flexGrow: 1, maxWidth: '100%', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  stepperGroup: { flexDirection: 'row', alignItems: 'center' },
  stepBtn: {
    borderWidth: 1,
    borderRadius: radius.button,
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timeChip: {
    borderWidth: 1,
    borderRadius: radius.input,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    minWidth: 64,
    alignItems: 'center',
    marginHorizontal: 4,
  },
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
