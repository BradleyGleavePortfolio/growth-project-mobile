/**
 * WorkoutAssignmentDetailScreen — open a coach-assigned workout, review
 * the prescribed exercises, and start the live workout.
 *
 * CLIENT-FRESH-READ-M: it is read again on every opening, on coming back to it and when the app comes to the front.
 * What is on the page stays until the answer is there; only a workout that was never loaded, or is gone, has none.
 *
 * Reads /assignments/:id, takes the assignment's own prescription (the
 * frozen snapshot when the server has one, K3FIX-SNAPSHOT), maps it into
 * the ActiveWorkout session shape, then
 * navigates to ActiveWorkout. exercise_external_id is preserved so the
 * downstream write is not corrupted with empty ids.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshControl, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SkeletonScreen } from '../../ui/skeletons/Skeleton';
import { Headline, Lede, Overline, PrimaryButton, QuietTextButton, Screen } from '../../ui';
import TutorialTarget from '../../components/tutorial/TutorialTarget';
import {
  RouteProp,
  useNavigation,
  useRoute,
  NavigationProp,
  ParamListBase,
} from '@react-navigation/native';
import { useMyWorkoutAssignment } from '../../hooks/useWorkoutBuilder';
import { useRefreshOnOpen } from '../../hooks/useRefreshOnOpen';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { loadActiveWorkoutSession } from '../../storage/activeWorkoutSession';
import { formatPlanType } from '../../utils/workout/formatPlanType';
import { layout, radius, schemeCard, spacing, typography } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeProvider';
import { prettifyExerciseName } from '../../utils/workout/buildActiveWorkout';
import { noteForClient } from '../../utils/coach/exerciseNote';
import { countWord } from '../../utils/workout/exerciseUnit';
import { blocksOf, TRAIN_COPY, type StartParams } from './train/TrainToday';
import { firstTry, useWorkoutStart } from './train/useWorkoutStart';
import { sectionHead, useCoachItalic, wsc } from './workouts/workoutStyleC';

type RouteParams = {
  WorkoutAssignmentDetail: { assignmentId: string };
};

const statusOf = (err: unknown) => (err as { response?: { status?: number } } | null | undefined)?.response?.status;

export default function WorkoutAssignmentDetailScreen() {
  const { semanticColors: sc } = useTheme();
  const route =
    useRoute<RouteProp<RouteParams, 'WorkoutAssignmentDetail'>>();
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const { assignmentId } = route.params;
  const read = useMyWorkoutAssignment(assignmentId);
  const { data, isLoading, isError, refetch, dataUpdatedAt } = read;
  const userId = useCurrentUser()?.id;
  const [canResume, setCanResume] = useState(false);

  // Read the existing session on entry and when returning from the live workout.
  // This changes the label only; ActiveWorkout still owns resume and persistence.
  useEffect(() => {
    let cancelled = false;
    const checkResume = async () => {
      setCanResume(false);
      if (!userId) return;
      try {
        const saved = await loadActiveWorkoutSession(userId);
        if (!cancelled) {
          setCanResume(saved?.session.assignmentId === assignmentId);
        }
      } catch {
        if (!cancelled) setCanResume(false);
      }
    };
    void checkResume();
    const unsubscribe = navigation.addListener?.('focus', () => { void checkResume(); });
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [navigation, userId, assignmentId]);

  useRefreshOnOpen(() => { void refetch({ cancelRefetch: false }); });
  const [pulled, setPulled] = useState(false);
  const onRefresh = useCallback(async () => {
    setPulled(true);
    try { await refetch({ cancelRefetch: false }); } finally { setPulled(false); }
  }, [refetch]);

  // Why there is no workout to draw: the coach took it off (404), or it never loaded. A new read forgets the last
  // answer while it runs, so it is kept here until a workout comes: the page does not jump in between.
  const none = useRef<{ why: 'gone' | 'failed'; of: string } | null>(null);
  const of = `${assignmentId} ${dataUpdatedAt}`;
  if (none.current?.of !== of) none.current = null;
  if (statusOf(read.failureReason ?? read.error) === 404) none.current = { why: 'gone', of };
  else if (isError && !data) none.current ??= { why: 'failed', of };
  const gone = none.current?.why === 'gone';

  const openWorkout = (params: StartParams) => {
    // This screen lives in MoreStack; `ActiveWorkout` lives in WorkoutStack.
    // MoreStack's parent is the client tab navigator (ClientNavigator renders
    // the tabs directly under the NavigationContainer, with no root stack), so
    // one getParent() reaches the tabs. The old two-level lookup was always
    // undefined in the app, and the MoreStack fallback below is silently dropped
    // by React Navigation in production, so Start did nothing.
    const tabNav = navigation.getParent();
    if (tabNav) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (tabNav as any).navigate('WorkoutTab', {
        screen: 'ActiveWorkout',
        initial: false,
        params,
      });
      return;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (navigation as any).navigate('ActiveWorkout', params);
  };
  // K3FIX-SNAPSHOT: one prescription for the rows, names, header and Start (useWorkoutStart), as on Train. The names come
  // from the catalog (the plan stores only ids); Start waits for them, and a failed lookup keeps the prettified id.
  const shown = gone || !data ? null : data;
  const { workout, plan, names: exerciseNames, loading: namesLoading, waiting, start } = useWorkoutStart(shown, {
    rows: shown ? [shown] : [], reading: firstTry(read), resume: canResume, open: openWorkout,
  });
  // C2_today and TrainDay draw one lettered block per contiguous superset.
  // The inner exercise views retain their ids, prescriptions and coach notes.
  const blocks = useMemo(() => blocksOf(plan?.exercises ?? []), [plan]);
  const italic = useCoachItalic();
  const nameFor = useCallback(
    (externalId: string) =>
      exerciseNames[externalId] || prettifyExerciseName(externalId) || 'Exercise',
    [exerciseNames],
  );

  if (isLoading && !none.current) {
    return <SkeletonScreen count={5} />;
  }

  if (gone) {
    return (
      <Screen edges={['top']} scroll={false} centerContent testID="assignment-gone">
        <Headline level="h2">This workout is not on your plan any more.</Headline>
      </Screen>
    );
  }

  if (!workout || !plan) {
    // The old copy said "Pull to retry" on a screen that cannot be pulled.
    return (
      <Screen edges={['top']} scroll={false} centerContent>
        <Headline level="h2">This workout did not load.</Headline>
        <Lede>Check the connection, then try again.</Lede>
        <QuietTextButton
          label={pulled ? 'Loading' : 'Try again'}
          onPress={() => void onRefresh()}
          disabled={pulled}
          accessibilityHint="Loads the workout again"
          testID="assignment-retry"
          style={styles.retry}
        />
      </Screen>
    );
  }

  const isCompleted = !!workout.completed_at;
  const actionLabel = canResume ? 'Resume workout' : 'Start workout';

  // REDO-LIVE-133, restyled to C1 Style C v2 (STYLE-WORKOUTS-M, C2_today and C2_adjusted): overline, serif title,
  // lettered hairline rows, a coach-changed row on the scheme's cream card, and the one forest action pinned at the bottom.
  return (
    <Screen
      edges={['top']}
      keyboardAware={false}
      testID="assignment-detail"
      refreshControl={
        <RefreshControl
          refreshing={pulled}
          onRefresh={onRefresh}
          tintColor={sc.accent}
        />
      }
      footer={
        isCompleted ? undefined : (
          <PrimaryButton
            label={namesLoading ? 'Loading exercise names' : actionLabel}
            onPress={() => start()}
            loading={namesLoading || waiting}
            accessibilityHint={`Opens ${plan.name} as a live workout`}
            testID="assignment-start"
          />
        )
      }
    >
      <Overline>{formatPlanType(plan.type)}</Overline>
      <Headline level="h1">{plan.name}</Headline>
      <Lede size="small" style={styles.tabular}>
        {plan.durationMinutes ? `About ${plan.durationMinutes} min · ` : ''}
        {plan.exercises.length} exercise{plan.exercises.length === 1 ? '' : 's'}
      </Lede>
      {isCompleted ? (
        <View style={styles.completed}>
          <Ionicons name="checkmark-circle-outline" size={18} color={sc.textMuted} />
          <Text style={[typography.bodySmall, styles.tabular, { color: sc.textMuted }]}>
            Completed{workout.post_rpe ? ` · RPE ${workout.post_rpe}` : ''}
          </Text>
        </View>
      ) : null}

      <View>
        <Overline style={[sectionHead(sc), styles.listOverline]}>Exercises</Overline>
        {blocks.map((block, i) => {
          const superset = block.rows.length > 1;
          return (
          // TOUR-133: the tour's first-exercise beat spotlights block A.
          <TutorialTarget key={block.letter} id={i === 0 ? 'first-exercise' : undefined}>
          <View testID={`assignment-block-${block.letter}`} style={[styles.exerciseRow, { borderBottomColor: sc.border }]}>
            {/* The block letter in the moss chip; decorative for screen readers, as the numeral was. */}
            <View style={[styles.letter, { borderColor: sc.data.moss }]}>
              <Text maxFontSizeMultiplier={1.15} style={[typography.h3, { color: sc.textPrimary }]} accessible={false} importantForAccessibility="no">
                {block.letter}
              </Text>
            </View>
            <View style={[styles.exerciseText, superset && styles.supersetText]}>
              {superset ? (
                <View style={styles.prescription}>
                  <Text style={[typography.h4, { color: sc.textPrimary }]}>
                    {block.rows.map((ex) => nameFor(ex.exercise_external_id)).join(' + ')}
                  </Text>
                  <Text style={[typography.bodySmall, styles.tabular, { color: sc.textMuted }]}>
                    {TRAIN_COPY.superset} · {TRAIN_COPY.rounds(Math.max(...block.rows.map((ex) => ex.sets)))}
                  </Text>
                </View>
              ) : null}
              {block.rows.map((ex, rowIndex) => {
                const changed = plan.adjustedOrders.has(ex.order);
                return (
                  <View key={`${ex.order}-${rowIndex}`} testID={`assignment-row-${ex.order}`}
                    style={[styles.prescription,
                      changed && [styles.changed, schemeCard]]}>
                    <Text style={[superset ? typography.bodySmall : typography.h4,
                      superset && styles.innerName, { color: sc.textPrimary }]}>
                      {nameFor(ex.exercise_external_id)}
                    </Text>
                    <Text style={[typography.bodySmall, styles.tabular, { color: sc.textMuted }]}>
                      {ex.sets} sets × {ex.reps_or_duration_seconds} {countWord(ex)}
                      {ex.weight_lbs ? ` · ${ex.weight_lbs} lb` : ''}
                      {ex.rest_seconds ? ` · ${ex.rest_seconds}s rest` : ''}
                    </Text>
                    {changed ? (
                      <Text
                        style={[typography.bodySmall, styles.mark, { color: sc.accentText }]}
                        testID={`assignment-adjusted-${ex.order}`}
                      >
                        Updated by your coach
                      </Text>
                    ) : null}
                    {noteForClient(ex.notes) ? (
                      <Text style={[typography.h3, italic, styles.note, { color: sc.textPrimary }]}>
                        {noteForClient(ex.notes)}
                      </Text>
                    ) : null}
                  </View>
                );
              })}
            </View>
          </View>
          </TutorialTarget>
          );
        })}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  retry: { marginTop: spacing.md },
  tabular: { fontVariant: ['tabular-nums'] },
  completed: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.md },
  // "EXERCISES" is the eyebrow over the hairline above row A (C2_today rows 864-865); the rows follow the rule.
  listOverline: { marginBottom: 0 },
  // C2_today rows 866-1007: 12 pt above and below, chip and name top-aligned, 14 pt from chip to name.
  exerciseRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: wsc.letterGap,
    minHeight: layout.rowMinHeight,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  // C2_today cols 48-103: the 28 pt moss letter chip, 6 pt corners (TrainDay's chip, TrainToday.tsx:327).
  letter: {
    width: wsc.letterChip,
    height: wsc.letterChip,
    borderRadius: radius.control,
    borderWidth: wsc.letterLine,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exerciseText: { flex: 1, gap: 2 },
  prescription: { gap: 2 },
  innerName: { fontFamily: 'Inter_600SemiBold' },
  supersetText: { gap: spacing.md },
  // C2_adjusted cols 128-133, rows 1040-1203: a 3 pt forest edge (the fill is the scheme's cream card, owner ruling 203-E91), 16 pt right corners, 4 pt from the rules.
  changed: {
    borderLeftWidth: wsc.changedEdge,
    borderTopRightRadius: radius.card,
    borderBottomRightRadius: radius.card,
    marginVertical: -spacing.sm,
    paddingVertical: 10,
    paddingHorizontal: spacing.md,
  },
  // The coach's mark and words as TrainDay draws them (TrainToday.tsx:322, :281, :313).
  mark: { fontFamily: 'Inter_600SemiBold' },
  note: { marginTop: spacing.xs },
});
