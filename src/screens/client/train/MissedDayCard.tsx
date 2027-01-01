/**
 * MISSED-DAY-CARD-M (row MISSED-DAY-M, 203-D63; frame C2_missed, C1 Style C v2): the missed-day card under Train's
 * masthead, behind clientTrainV2 (TrainHead draws it once the week is read). It offers the latest open missed day
 * this week, one at a time:
 * - Move to {day}: moves her own day (PATCH scheduled_for) to the first day from tomorrow to Sunday with no workout;
 *   with none, no Move.
 * - Log it for {day}: opens the logger for that day (m#1048 saves the workout on it; the done call marks the day done).
 * - Leave it: leaves the day (PATCH skip), so the card does not come back.
 * Move and Leave are online writes with no queue: a failed or offline save shows one calm line and the buttons stay.
 * After a save the week is read again. Every save holds until the read shows it (FIX-MDC-1): a moved row on its new
 * day, a left row left, so the next missed day's Move never offers a day a save just filled.
 */
import React, { useContext, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { QueryClientContext } from '@tanstack/react-query';
import { workoutBuilderApi, type MyAssignmentDayChange } from '../../../api/workoutBuilderApi';
import { PhysicianStart } from '../../../components/workout/PhysicianStart';
import type { PhysicianOk } from '../../../hooks/usePhysicianOk';
import type { WorkoutStackParamList } from '../../../navigation/ClientNavigator';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, radius, shadows, typography } from '../../../theme/tokens';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { isConnectionFailure } from '../../../ui/states/QuietStates';
import { missedDayThisWeek, moveDayFor } from '../../../utils/workout/missedDay';
import { assignmentDay, dayStart } from '../../../utils/workout/workoutDay';
import { drawnPlanName } from '../../../utils/workout/planDisplayName';
import type { StartParams, TrainWorkout } from './TrainToday';
import { useWorkoutStart, type StartWait } from './useWorkoutStart';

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

/** A save the week read does not show yet: the row's id and day when saved, its new day (null: left), and when. */
type Kept = { id: string; day: string; to: string | null; at: string };
/** The read still shows the row as it was when saved (that day, still open), so the save is not in it yet. */
const unread = (r: TrainWorkout, k: Kept) => r.id === k.id && assignmentDay(r) === k.day && !r.completed_at && !r.skipped_at;
/** The week as her saves left it: a moved row on its new day, a left row left. */
const withSaves = (rows: ReadonlyArray<TrainWorkout>, kept: ReadonlyArray<Kept>) => rows.map((r) => {
  const k = kept.find((x) => unread(r, x));
  return !k ? r : k.to ? { ...r, scheduled_for: k.to } : { ...r, skipped_at: k.at };
});

export function MissedDayCard({ rows, today, reading, wait, userId, physician }: {
  rows: ReadonlyArray<TrainWorkout>; today: string; reading?: boolean; wait?: StartWait; userId?: string; physician?: PhysicianOk;
}) {
  const sc = useTheme().semanticColors;
  const navigation = useNavigation<NavigationProp<WorkoutStackParamList>>();
  // The app always mounts a QueryClientProvider; screen tests that draw Train without one still draw the card (as
  // useFeatureFlags and ActiveWorkoutScreen read it), so the re-read is skipped only where there is no cache.
  const queryClient = useContext(QueryClientContext);
  // Every save (LO C1 = LS C1), held until the week read shows it; then the read wins and the save is dropped (as it is
  // when the read shows a newer change made elsewhere).
  const [kept, setKept] = useState<ReadonlyArray<Kept>>([]);
  const [problem, setProblem] = useState<{ id: string; line: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  // Run on each new read and each new save: a save the read already shows (even one read before the save's answer
  // came back) is dropped at once, so it can never hide that row again.
  useEffect(() => {
    setKept((all) => {
      const still = all.filter((k) => rows.some((r) => unread(r, k)));
      return still.length === all.length ? all : still;
    });
  }, [rows, kept]);
  const week = withSaves(rows, kept);
  const { workout: missed, plan, loading, waiting, off, resume, start } = useWorkoutStart(missedDayThisWeek(week, today), {
    rows: week, reading, wait, userId, open: (params: StartParams) => navigation.navigate('ActiveWorkout', params),
  });
  if (!missed || !plan) return null;
  const day = assignmentDay(missed);
  const moveTo = moveDayFor(week, today);

  const write = async (change: MyAssignmentDayChange) => {
    if (busyRef.current) return;
    const row = { id: missed.id, day: assignmentDay(rows.find((r) => r.id === missed.id) ?? missed) }; // kept by the day the read shows
    let to = assignmentDay(change) || null; // the day Move saves; null for Leave it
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
      to = null; // done or left already: it holds as left until the read says which
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
    const at = new Date().toISOString();
    setKept((all) => [...all.filter((k) => k.id !== row.id), { ...row, to, at }]);
    void queryClient?.invalidateQueries({ queryKey: ['assignments'] });
  };
  const log = () => {
    if (!busyRef.current && start(day)) void HapticService.mediumImpact();
  };

  return (
    <View testID="missed-day-card" style={[s.card, shadows.md, { backgroundColor: sc.bgSurface }]}>
      <View style={s.over}>
        <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <Svg width={18} height={18}>
            <Circle cx={9} cy={9} r={8.25} fill="none" stroke={sc.data.missed} strokeWidth={1.5} strokeDasharray={[3, 3]} />
          </Svg>
        </View>
        <Text maxFontSizeMultiplier={1.3} style={[typography.eyebrow, s.flex, { color: sc.textMuted }]}>{c.over(weekday(day), drawnPlanName(plan.name, 'train'))}</Text>
      </View>
      <Text accessibilityRole="header" style={[typography.h3, s.title, { color: sc.textPrimary }]}>{c.title}</Text>
      <Text style={[typography.body, { color: sc.textPrimary }]}>{c.body}</Text>
      <View style={s.ways}>
        {/* "Log it" opens the workout; the buttons of this card are in outline always. */}
        <PhysicianStart physician={physician} starts={!resume} left on="missed">
          {() => (
            <View style={s.actions}>
              {moveTo ? (
                <Action label={c.move(weekday(moveTo))} onPress={() => void write({ scheduled_for: moveTo })} disabled={busy || waiting} testID="missed-move" />
              ) : null}
              <Action label={c.log(weekday(day))} onPress={log} disabled={busy || loading || waiting || off} waiting={waiting} testID="missed-log" />
              <Action label={c.leave} quiet onPress={() => void write({ skip: true })} disabled={busy || waiting} testID="missed-leave" />
            </View>
          )}
        </PhysicianStart>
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
function Action({ label, onPress, disabled, waiting = false, quiet, testID }: {
  label: string; onPress: () => void; disabled: boolean; waiting?: boolean; quiet?: boolean; testID: string;
}) {
  const sc = useTheme().semanticColors;
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled, busy: waiting }} disabled={disabled} onPress={onPress} testID={testID}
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
  ways: { marginTop: 16 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  button: {
    minHeight: layout.touchMin, borderWidth: 1.5, borderRadius: radius.button, paddingHorizontal: 14, paddingVertical: 8,
    alignItems: 'center', justifyContent: 'center',
  },
  buttonText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, lineHeight: 20, textAlign: 'center' },
  dim: { opacity: 0.6 },
  problem: { marginTop: 12 },
});
