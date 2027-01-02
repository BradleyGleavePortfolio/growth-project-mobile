import React from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View, type TextStyle } from 'react-native';
import Svg, { Polyline } from 'react-native-svg';
import { useTheme, type ThemeColors } from '../../../theme/ThemeProvider';
import { ClientPlanNow, type ClientPlan } from './ClientPlanNow';
import type { ClientDetailStyles } from './styles';
import type { SessionExercise, WorkoutSession } from './types';
import { formatCoachSessionSets } from '../../../utils/workout/workoutLogging';
import { dateText } from '../../../utils/date';
import { dayStart, instantDay } from '../../../utils/workout/workoutDay';
import { exerciseNameKey } from '../../../utils/workout/exerciseSearch';
import { setVolume } from '../../../utils/workout/exerciseUnit';
import { prettifyExerciseName } from '../../../utils/workout/buildActiveWorkout';
import { libraryExerciseId } from '../../../utils/workout/exerciseId';
import type { Replaced } from '../../../utils/workout/notDone';
import { useExerciseNames } from '../../../hooks/useExerciseNames';
import { fitShare } from '../../../ui/text/FitText';
import { AdjustForClientEntry } from '../../../components/coach/ai-entry/AdjustForClient';
import { radius, spacing, typography } from '../../../theme/tokens';
import { LINE_PAGES } from '../../client/active-workout/line/lineSwitch';
import { lineWords } from '../../client/active-workout/line/lineWords';
import { CoachRunCard } from './CoachRunCard';
import { CoachOwnCard } from './CoachOwnCard';

export function WorkoutsTab({
  workoutSessions,
  clientId,
  onSent,
  clientName,
  onBuildWithAi,
  onOpenClientCopy,
  plan,
  styles,
}: {
  workoutSessions: WorkoutSession[];
  /** RUN-LOG-M: whose file it is, for the line under a run; `onSent` reads the file again after it. */
  clientId?: string;
  onSent?: () => void;
  /** AIB-6: "Build a program with AI" opens the existing per-client generator (AIWorkoutDraft review). */
  clientName?: string;
  onBuildWithAi?: () => void;
  /** AIB-FINISH-127 job 6: "Adjust a saved workout for <first name>" opens the client's copy in the builder with Ask AI. */
  onOpenClientCopy?: (planId: string) => void;
  /** COACH-REMOVES-ANY-M: what is on the client's plan now. Left out, the tab has no such part. */
  plan?: ClientPlan;
  colors: ThemeColors;
  styles: ClientDetailStyles;
}) {
  const { semanticColors: sc } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const parseExercises = (json: string): (SessionExercise & { rpe?: number | null; unit?: string })[] => {
    try { return JSON.parse(json); } catch { return []; }
  };

  // FU-WORKLOG2-126: a workout saved without a duration used to read
  // "0 min". The duration is shown only when the client's phone recorded it.
  const formatDuration = (session: WorkoutSession): string | null => {
    let min: number | null = null;
    if (typeof session.durationMinutes === 'number') {
      min = session.durationMinutes;
    } else if (session.durationMinutes === undefined && session.endTime) {
      min = Math.round((new Date(session.endTime).getTime() - new Date(session.startTime).getTime()) / 60000);
    }
    if (min === null || !Number.isFinite(min) || min <= 0) return null;
    return min < 60 ? `${min} min` : `${Math.floor(min / 60)}h ${min % 60}m`;
  };

  const first = clientName?.trim().split(/\s+/)[0] || 'this client';
  const body = { ...typography.bodySmall, color: sc.textMuted };
  const meta = { ...body, fontSize: 13, lineHeight: 20 };
  const heading = { ...typography.h2, color: sc.textPrimary, fontVariant: ['tabular-nums' as const] };
  const rule = { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: sc.border };
  const now = new Date();
  const weekStart = new Date(now);
  weekStart.setHours(0, 0, 0, 0);
  weekStart.setDate(now.getDate() - (now.getDay() + 6) % 7);
  // Each workout on the day it counts on (its recorded day), as the client's own screens count it.
  const dayOfSession = (s: WorkoutSession) => s.day || instantDay(s.startTime);
  /** "Jan 1", and "Dec 31, 2026" once that year is over. */
  const dayText = (day: string) => {
    const at = dayStart(day);
    if (!at) return '';
    return at.getFullYear() === now.getFullYear() ? dateText(at, 'short') : `${dateText(at, 'short')}, ${at.getFullYear()}`;
  };
  const [monday, today] = [instantDay(weekStart), instantDay(now)];
  // This input is workout history, not an assignment ledger. No target or missed days are inferred.
  const weeklyCount = workoutSessions.filter((s) => s.completed && dayOfSession(s) >= monday && dayOfSession(s) <= today).length;
  // One line per exercise, whatever names it was saved with (EXERCISE-LIST-M); it shows the newest of them.
  const trajectories = new Map<string, { date: string; weight: number; name: string }[]>();
  workoutSessions.filter((s) => s.completed).forEach((s) => parseExercises(s.exercises).forEach((e) => {
    const weight = Math.max(0, ...e.sets.filter((set) => set.completed).map((set) => set.weight));
    const key = exerciseNameKey(e.exerciseName);
    const point = { date: dayOfSession(s), weight };
    if (weight > 0) trajectories.set(key, [...(trajectories.get(key) ?? []), { ...point, name: e.exerciseName }]);
  }));
  const strength = [...trajectories.values()].find((points) => points.length >= 2);
  const points = strength?.sort((a, b) => a.date.localeCompare(b.date)) ?? [];
  const low = Math.min(...points.map((p) => p.weight));
  const high = Math.max(...points.map((p) => p.weight));
  return (
    <>
      <View style={[rule, { paddingBottom: spacing.xl, marginBottom: spacing.xl }]}>
        <Text style={[meta, { letterSpacing: 1, marginBottom: spacing.sm }]}>THIS WEEK</Text>
        <Text accessibilityRole="header" style={heading}>{`${weeklyCount} shared ${weeklyCount === 1 ? 'workout' : 'workouts'} this week`}</Text>
      </View>
      {plan ? <ClientPlanNow key={plan.clientId} {...plan} first={first} look={{ heading, body, meta, rule }} /> : null}
      {onBuildWithAi ? (
        <Pressable
          testID="workouts-build-with-ai"
          accessibilityRole="button"
          accessibilityLabel={`Build a program for ${first} with Roman`}
          accessibilityHint="Opens Roman's program generator. Nothing reaches the client until you approve it."
          onPress={onBuildWithAi}
          style={{ alignItems: 'center', justifyContent: 'center', minHeight: 48, borderRadius: radius.button, padding: spacing.lg, backgroundColor: sc.accent, marginBottom: spacing.md }}
        >
          <Text style={[typography.bodyMd, { color: sc.textOnAccent, textAlign: 'center' }]}>{`Build a program for ${first} with Roman`}</Text>
        </Pressable>
      ) : null}
      {onOpenClientCopy ? <AdjustForClientEntry firstName={first} onOpened={onOpenClientCopy} /> : null}
      <Text style={[heading, { marginTop: spacing.lg }]}>Recent workouts</Text>
      {workoutSessions.length === 0 ? (
        <View style={[rule, { paddingVertical: spacing.xl }]}>
          <Text style={body}>No shared workout sessions to show</Text>
        </View>
      ) : (
        workoutSessions.map((session) => {
          if (session.run) {
            return (
              <View key={session.id} testID={`coach-session-${session.id}`} style={[rule, { paddingVertical: spacing.xl }]}>
                <CoachRunCard run={session.run} comment={session.comment} clientId={clientId} first={clientName?.trim().split(/\s+/)[0]} look={{ heading, body, meta }} onSent={onSent} />
              </View>
            );
          }
          if (session.own) {
            return (
              <View key={session.id} testID={`coach-session-${session.id}`} style={[rule, { paddingVertical: spacing.xl }]}>
                <CoachOwnCard own={session.own} first={clientName?.trim().split(/\s+/)[0]} look={{ heading, body, meta }} />
              </View>
            );
          }
          const exList = parseExercises(session.exercises);
          const totalSets = exList.reduce((s, e) => s + e.sets.length, 0);
          const completedSets = exList.reduce((s, e) => s + e.sets.filter((st) => st.completed).length, 0);
          const duration = formatDuration(session);
          // SKIPPED-SEEN-M: what stands on this card, of that and what the coach assigned besides. Not known: only the first.
          const left = session.notDone;
          const skipped = (left ?? []).filter((r) => r.done === 0);
          const allSets = left ? completedSets + left.reduce((n, r) => n + r.asked - r.done, 0) : totalSets;
          const volume = Math.round(exList.reduce((s, e) => s + e.sets.reduce((ss, st) => ss + (st.completed ? setVolume(st.weight, st.reps, e.unit) : 0), 0), 0));
          const numbers = [
            ['Exercises', ofAll(exList.length, exList.length + skipped.length)], ['Sets', ofAll(completedSets, allSets)], ['Volume (lb)', volume.toLocaleString('en-US')],
          ];
          // Each number stands whole in its third of the row; the three keep one size.
          const room = (width - 2 * styles.scrollContent.paddingHorizontal - 2 * styles.sessionStats.gap) / numbers.length - 2 * styles.sessionStat.padding;
          const share = Math.min(...numbers.map(([, n]) => fitShare(room, fontScale, [[n, heading]])));
          const number = { ...heading, fontSize: heading.fontSize * share, letterSpacing: heading.letterSpacing * share };
          return (
            <View key={session.id} testID={`coach-session-${session.id}`} style={[rule, { backgroundColor: sc.bgPrimary, paddingVertical: spacing.xl }]}>
              <View style={styles.sessionTop}>
                {/* K1 Style C: a day tile, filled when done, dashed while in progress. */}
                <View testID={`coach-session-${session.id}-day`} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
                  style={[tile.box, session.completed ? { backgroundColor: sc.accent, borderColor: sc.accent } : { borderColor: sc.textMuted, borderStyle: 'dashed' }]}>
                  <Text style={[tile.text, { color: session.completed ? sc.textOnAccent : sc.textMuted }]}>{dayStart(dayOfSession(session))?.getDate() ?? ''}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={heading}>{session.routineName}</Text>
                  <Text style={meta}>
                    {dayText(dayOfSession(session))}{duration ? ` · ${duration}` : ''}
                  </Text>
                </View>
                {session.completed ? (
                  <Text style={meta}>Done</Text>
                ) : (
                  <Text style={meta}>In progress</Text>
                )}
              </View>
              {/* COACH-SEES-NOTE-M: what the client said about the whole workout when it ended. */}
              {session.howHard || session.coachNote ? (
                <View style={{ gap: spacing.xs, marginBottom: spacing.md }}>
                  {session.howHard ? <Text style={meta}>{`How hard: ${(LINE_PAGES && lineWords.feltAs(session.howHard)) || `${session.howHard} of 10`}`}</Text> : null}
                  {session.coachNote ? (
                    <Text style={[body, { color: sc.textPrimary }]}>{`Note for the coach: ${session.coachNote}`}</Text>
                  ) : null}
                </View>
              ) : null}
              {/* Exercise breakdown */}
              <View style={styles.sessionStats}>
                {numbers.map(([label, n]) => (
                  <View key={label} style={styles.sessionStat}>
                    <Text numberOfLines={1} style={number}>{n}</Text>
                    <Text style={meta}>{label}</Text>
                  </View>
                ))}
              </View>
              {/* FU-WORKLOG2-126: the coach used to see only counts and a
                  list of names. Each exercise now shows the weight and reps
                  of every set, and the notes the client wrote. */}
              {exList.map((e, i) => (
                <View key={`${e.exerciseId}-${i}`} style={{ marginTop: i === 0 ? 0 : 8 }} testID={`coach-session-${session.id}-exercise-${i}`}>
                  <NameOf {...e.inPlaceOf}>
                    {(old) => <DoneRow name={e.exerciseName} old={old} sets={e.run ? e.notes ?? '' : formatCoachSessionSets(e.sets, e.unit, e.askedSets)} look={body} color={sc.textPrimary} />}
                  </NameOf>
                  {typeof e.rpe === 'number' ? <Text style={meta}>{`RPE ${e.rpe}`}</Text> : null}
                  {e.notes && !e.run ? (
                    <Text style={body}>Client note: {e.notes}</Text>
                  ) : null}
                </View>
              ))}
              {skipped.map((r) => (
                <React.Fragment key={r.planOrder}>
                  <NameOf name={r.name} exerciseId={r.exerciseId}>
                    {(name, waits) => (waits ? null : <SkippedRow name={name ?? 'Exercise'} sets={r.asked} look={body} />)}
                  </NameOf>
                  {r.note ? <Text style={body}>Client note: {r.note}</Text> : null}
                </React.Fragment>
              ))}
              {session.notes && session.notes !== session.routineName ? (
                <Text style={[body, { marginTop: spacing.md }]} testID={`coach-session-${session.id}-note`}>
                  Workout note: {session.notes}
                </Text>
              ) : null}
            </View>
          );
        })
      )}
      {strength ? (
        <View testID="coach-strength-trajectory" style={{ paddingTop: spacing.xl }}>
          <Text style={heading}>Strength trajectory</Text>
          <Text style={meta}>{`${points[points.length - 1].name} · top recorded load (lb)`}</Text>
          <View accessible accessibilityRole="image" accessibilityLabel={points.map((p) => `${dayText(p.date)}: ${p.weight} lb`).join(', ')}>
            <Svg height={80} width="100%" viewBox="0 0 300 80">
              <Polyline fill="none" stroke={sc.accent} strokeWidth={2} points={points.map((p, i) => `${8 + i * 284 / (points.length - 1)},${68 - (p.weight - low) * 56 / (high - low || 1)}`).join(' ')} />
            </Svg>
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={meta}>{`${dayText(points[0].date)} · ${points[0].weight} lb`}</Text>
            <Text style={meta}>{`${dayText(points[points.length - 1].date)} · ${points[points.length - 1].weight} lb`}</Text>
          </View>
        </View>
      ) : null}
    </>
  );
}

const ofAll = (n: number, all: number) => (all > n ? `${n} of ${all}` : `${n}`);

type NameProps = Replaced & { children: (name: string | null, waits: boolean) => React.ReactElement | null };

/** SKIPPED-SEEN-M: the name of an exercise of the coach. Only one that is known by its id alone is looked up. */
function NameOf({ name, exerciseId, children }: NameProps) {
  return name || !exerciseId ? children(name ?? null, false) : <LookUpName exerciseId={exerciseId}>{children}</LookUpName>;
}

function LookUpName({ exerciseId, children }: NameProps & { exerciseId: string }) {
  const { names, loading } = useExerciseNames([exerciseId]);
  // An id that holds no words is never shown.
  const words = libraryExerciseId(exerciseId) || /^exr_/i.test(exerciseId) ? 'Exercise' : prettifyExerciseName(exerciseId);
  return children(names[exerciseId] ?? (loading || words === 'Exercise' ? null : words), !names[exerciseId] && loading);
}

/** An exercise the client did. One done in place of another of the coach's says so, and is read as one sentence then. */
function DoneRow({ name, old: planned, sets, look, color }: { name: string; old: string | null; sets: string; look: TextStyle; color: string }) {
  const old = planned && exerciseNameKey(planned) !== exerciseNameKey(name) ? planned : null; // Swapped away and back: the same one.
  return (
    <View {...(old ? { accessible: true, accessibilityLabel: `${name}, in place of ${old}, ${sets}` } : {})}>
      <Text style={[look, { color }]}>{name}</Text>
      {old ? <Text style={look}>{`In place of ${old}`}</Text> : null}
      <Text style={look}>{sets}</Text>
    </View>
  );
}

/** Assigned, and not one set done: read as one sentence. */
function SkippedRow({ name, sets, look }: { name: string; sets: number; look: TextStyle }) {
  const asked = `${sets} ${sets === 1 ? 'set' : 'sets'}`;
  return (
    <View accessible accessibilityLabel={`${name}, skipped, ${asked}`} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md, marginTop: 8 }}>
      <View style={{ flex: 1 }}>
        <Text style={look}>{name}</Text>
        <Text style={look}>{asked}</Text>
      </View>
      <Text style={look}>Skipped</Text>
    </View>
  );
}

// K1 Style C (MOCKUP3/K1/style-c/C_workouts): the this-week rows lead with a day tile.
const tile = StyleSheet.create({
  box: { minWidth: 36, minHeight: 36, borderRadius: radius.control, borderWidth: 1, alignItems: 'center', justifyContent: 'center',
    marginRight: spacing.md, paddingHorizontal: 4 },
  text: { ...typography.bodyMd, fontVariant: ['tabular-nums'] },
});
