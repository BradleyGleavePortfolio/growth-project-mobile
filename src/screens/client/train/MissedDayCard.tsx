/**
 * MISSED-DAY-CARD-M (row MISSED-DAY-M, 203-D63; frame C2_missed, C1 Style C v2): the missed-day card under Train's
 * masthead, behind clientTrainV2 (TrainHead draws it once the week is read). It offers the latest open missed day
 * this week, one at a time:
 * - Move to {day}: moves her own day (PATCH scheduled_for) to the first day from tomorrow to Sunday with no workout;
 *   with none, no Move.
 * - Log it for {day}: opens the logger for that day (m#1048 saves the workout on it; the done call marks the day done).
 * - Leave it: leaves the day (PATCH skip), so the card does not come back.
 * Move and Leave are online writes with no queue: a failed or offline save shows one calm line and the buttons stay.
 * After a save the week is read again; the card hides that row until the read lands.
 */
import React, { useContext, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { QueryClientContext } from '@tanstack/react-query';
import { workoutBuilderApi, type MyAssignmentDayChange } from '../../../api/workoutBuilderApi';
import type { WorkoutStackParamList } from '../../../navigation/ClientNavigator';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, radius, shadows, typography } from '../../../theme/tokens';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { isConnectionFailure } from '../../../ui/states/QuietStates';
import { missedDayThisWeek, moveDayFor } from '../../../utils/workout/missedDay';
import { assignmentDay, dayStart } from '../../../utils/workout/workoutDay';
import type { TrainWorkout } from './TrainToday';
import { useWorkoutStart } from './useWorkoutStart';

/** C1 wording IDs (index.md section 10), status "new": they wait for the owner (PR "Wording needed"). */
export const MISSED_COPY = {
  over: (weekday: string, plan: string) => `${weekday} · ${plan}`, // the row's "{WEEKDAY} · {PLAN NAME}" (C2_missed)
  title: 'Missed, and that is fine.', // C1-C-09
  body: 'One missed day does not undo the week. Choose what happens to it.', // C1-C-10
  move: (weekday: string) => `Move to ${weekday}`, // C1-C-11
  log: (weekday: string) => `Log it for ${weekday}`, // C1-A-22
  leave: 'Leave it', // C1-A-23
  // A save that did not land: the app's existing words (mealUi.saveFailed), no new ones.
  failed: (err: unknown) => `That did not save. ${isConnectionFailure(err) ? 'Check your connection, then try again.' : 'Try again in a moment.'}`,
};
const c = MISSED_COPY;
const weekday = (day: string) => dayStart(day)?.toLocaleDateString('en-US', { weekday: 'long' }) ?? '';
const status = (err: unknown) => (err as { response?: { status?: number } } | null)?.response?.status;

export function MissedDayCard({ rows, today }: { rows: ReadonlyArray<TrainWorkout>; today: string }) {
  const sc = useTheme().semanticColors;
  const navigation = useNavigation<NavigationProp<WorkoutStackParamList>>();
  // The app always mounts a QueryClientProvider; screen tests that draw Train without one still draw the card (as
  // useFeatureFlags and ActiveWorkoutScreen read it), so the re-read is skipped only where there is no cache.
  const queryClient = useContext(QueryClientContext);
  // The row a save changed, as it was then: hidden until the week read again shows it moved or left.
  const [saved, setSaved] = useState<{ id: string; day: string } | null>(null);
  const [problem, setProblem] = useState<{ id: string; line: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const missed = missedDayThisWeek(rows.filter((r) => !(r.id === saved?.id && assignmentDay(r) === saved.day)), today);
  const { plan, loading, params } = useWorkoutStart(missed);
  if (!missed || !plan) return null;
  const day = assignmentDay(missed);
  const moveTo = moveDayFor(rows, today);

  const write = async (change: MyAssignmentDayChange) => {
    if (busyRef.current) return;
    const row = { id: missed.id, day };
    busyRef.current = true;
    setBusy(true);
    setProblem(null);
    try {
      await workoutBuilderApi.updateMyAssignment(row.id, change);
      void HapticService.success();
    } catch (err) {
      // 409: done or left already (another phone, or the coach): read the week again, no line. Else one calm line.
      if (status(err) !== 409) {
        setProblem({ id: row.id, line: c.failed(err) });
        return;
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
    setSaved(row);
    void queryClient?.invalidateQueries({ queryKey: ['assignments'] });
  };
  const log = () => {
    const start = params();
    if (!start || busyRef.current) return;
    void HapticService.mediumImpact();
    navigation.navigate('ActiveWorkout', { ...start, logDay: day });
  };

  return (
    <View testID="missed-day-card" style={[s.card, shadows.md, { backgroundColor: sc.bgSurface }]}>
      <View style={s.over}>
        <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <Svg width={18} height={18}>
            <Circle cx={9} cy={9} r={8.25} fill="none" stroke={sc.data.missed} strokeWidth={1.5} strokeDasharray={[3, 3]} />
          </Svg>
        </View>
        <Text maxFontSizeMultiplier={1.3} style={[typography.eyebrow, s.flex, { color: sc.textMuted }]}>{c.over(weekday(day), plan.name)}</Text>
      </View>
      <Text accessibilityRole="header" style={[typography.h3, s.title, { color: sc.textPrimary }]}>{c.title}</Text>
      <Text style={[typography.body, { color: sc.textPrimary }]}>{c.body}</Text>
      <View style={s.actions}>
        {moveTo ? (
          <Action label={c.move(weekday(moveTo))} onPress={() => void write({ scheduled_for: moveTo })} disabled={busy} testID="missed-move" />
        ) : null}
        <Action label={c.log(weekday(day))} onPress={log} disabled={busy || loading} testID="missed-log" />
        <Action label={c.leave} quiet onPress={() => void write({ skip: true })} disabled={busy} testID="missed-leave" />
      </View>
      {problem?.id === missed.id ? (
        <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={[typography.bodySmall, s.problem, { color: sc.textPrimary }]} testID="missed-problem">
          {problem.line}
        </Text>
      ) : null}
    </View>
  );
}

/** An outlined button (C2_missed): forest for Move and Log it, the quieter stone edge for Leave it. */
function Action({ label, onPress, disabled, quiet, testID }: {
  label: string; onPress: () => void; disabled: boolean; quiet?: boolean; testID: string;
}) {
  const sc = useTheme().semanticColors;
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} testID={testID}
      style={({ pressed }) => [s.button, { borderColor: quiet ? sc.textMuted : sc.accentText }, (pressed || disabled) && s.dim]}
    >
      <Text style={[s.buttonText, { color: quiet ? sc.textPrimary : sc.accentText }]}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  // Measured from C2_missed at 390 pt: 16 pt inside the card, the serif title at 20 pt, labels at 15 pt, 16 pt to what follows.
  card: { marginHorizontal: layout.gutter, marginBottom: 16, padding: 16, borderRadius: radius.card },
  over: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  flex: { flex: 1, minWidth: 0 },
  title: { marginTop: 10, marginBottom: 4 },
  // Side by side while the labels fit; a label that does not fit takes the next line (C2_missed at 130%).
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 16 },
  button: {
    minHeight: layout.touchMin, borderWidth: 1.5, borderRadius: radius.button, paddingHorizontal: 14, paddingVertical: 8,
    alignItems: 'center', justifyContent: 'center',
  },
  buttonText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, lineHeight: 20, textAlign: 'center' },
  dim: { opacity: 0.6 },
  problem: { marginTop: 12 },
});
