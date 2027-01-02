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
 *
 * CLIENT-SEES-CHANGE-M: what the coach changed on the day reads here as on Train; each exercise of a superset has its own mark.
 *
 * LINE-START-M: with the "Line by line" pages on (LINE_PAGES), a workout that is open and loaded is LineStart, from the same
 * read and the same prescription. Every other state stays as it is here.
 *
 * CLIENT-MENDS-M: a finished workout shows what was done (utils/workout/finishedWork): the sets, and the client's own words.
 */

import React, { useCallback, useMemo, useRef, useState } from 'react';
import { RefreshControl, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SkeletonScreen } from '../../ui/skeletons/Skeleton';
import { Headline, Lede, Overline, PrimaryButton, QuietTextButton, Screen, type ScreenEdge } from '../../ui';
import { StyleCMastText } from '../../ui/layout/StyleCPage';
import TutorialTarget from '../../components/tutorial/TutorialTarget';
import { featureFlags } from '../../config/featureFlags';
import { currentGate } from '../../tutorial/tutorialMachine';
import { useTutorialStore } from '../../tutorial/tutorialStore';
import {
  RouteProp,
  useNavigation,
  useRoute,
  NavigationProp,
  ParamListBase,
} from '@react-navigation/native';
import { useWorkouts } from '../../hooks/useApi';
import { useMyWorkoutAssignment } from '../../hooks/useWorkoutBuilder';
import { usePhysicianOk } from '../../hooks/usePhysicianOk';
import { useRefreshOnOpen } from '../../hooks/useRefreshOnOpen';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { useMyCoaches } from '../../hooks/useCalendar';
import { useCoachlessClient } from '../../hooks/useCoachlessClient';
import { getTodayString } from '../../utils/date';
import { formatPlanType } from '../../utils/workout/formatPlanType';
import { layout, radius, schemeCard, spacing, typography } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeProvider';
import { prettifyExerciseName } from '../../utils/workout/buildActiveWorkout';
import { noteForClient } from '../../utils/coach/exerciseNote';
import { clientStartedLine, clientTakenOutLine, restWords } from '../../utils/workout/changeLine';
import { setsLine } from '../../utils/workout/exerciseUnit';
import { finishedWork, type FinishedRow } from '../../utils/workout/finishedWork';
import { drawnPlanName } from '../../utils/workout/planDisplayName';
import { assignmentDay, dayInWords } from '../../utils/workout/workoutDay';
import { CoachNoteCard } from './train/CoachNoteCard';
import { blocksOf, coachFirstName, dayTitle, roundsOf, rowChange, TRAIN_COPY, type StartParams } from './train/TrainToday';
import { LineStartWithClip } from './active-workout/line/LineStart';
import { LINE_PAGES } from './active-workout/line/lineSwitch';
import { lineWords } from './active-workout/line/lineWords';
import { longestRest } from './active-workout/supersetRounds';
import { firstTry, useWorkoutStart } from './train/useWorkoutStart';
import { WorkoutBar, WorkoutMasthead, mast, sectionHead, useCoachItalic, workoutContent, wsc } from './workouts/workoutStyleC';

type RouteParams = {
  WorkoutAssignmentDetail: { assignmentId: string };
};

const statusOf = (err: unknown) => (err as { response?: { status?: number } } | null | undefined)?.response?.status;

/** The saved workouts, read on the page of a finished one only; as many as Train reads. */
function History({ children }: { children: (saved: unknown) => React.ReactElement }) {
  return children(useWorkouts(50).data);
}

export default function WorkoutAssignmentDetailScreen() {
  const { semanticColors: sc } = useTheme();
  const route =
    useRoute<RouteProp<RouteParams, 'WorkoutAssignmentDetail'>>();
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const { assignmentId } = route.params;
  const read = useMyWorkoutAssignment(assignmentId);
  const { data, isLoading, isError, refetch, dataUpdatedAt } = read;
  const userId = useCurrentUser()?.id;
  const physician = usePhysicianOk();
  const coachless = useCoachlessClient();
  const coaches = useMyCoaches(!coachless && !!userId).data;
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
    // This screen stands in the Home, Train, Calendar and You stacks; `ActiveWorkout` lives in Train's. The parent of
    // each is the client tab navigator (ClientNavigator renders the tabs directly under the NavigationContainer, with no
    // root stack), so one getParent() reaches the tabs.
    const tabNav = navigation.getParent();
    if (tabNav) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (tabNav as any).navigate('WorkoutTab', {
        screen: 'ActiveWorkout',
        initial: false,
        pop: true, // back to the logger that is open, never a second one over an exercise page
        params,
      });
      // In Train this page stays under the logger. In any other tab it closes behind it, so that tab is where the client
      // was, never on a Start of a workout that is done by then (BACK-TO-ORIGIN-M).
      // Only this page: a second tap in the same instant finds it closed, and closes nothing under it.
      const here = navigation.getState?.();
      if (here && here.index > 0 && here.routes[here.index].key === route.key && !here.routeNames.includes('ActiveWorkout')) navigation.goBack();
      return;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (navigation as any).navigate('ActiveWorkout', params);
  };
  // K3FIX-SNAPSHOT: one prescription for the rows, names, header and Start (useWorkoutStart), as on Train. The names come
  // from the catalog (the plan stores only ids); Start waits for them, and a failed lookup keeps the prettified id.
  const shown = gone || !data ? null : data;
  const { workout, plan, names: exerciseNames, nameOf: known, loading: namesLoading, waiting, resume, start } = useWorkoutStart(shown, {
    rows: shown ? [shown] : [], reading: firstTry(read), userId, open: openWorkout,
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
  const nameOfRow = (ex: FinishedRow) => ex.name ?? nameFor(ex.exercise_external_id);

  // WORKOUT-C-M: the green top with Back in every state; a workout that does not load is no dead end.
  const back = () => navigation.goBack();
  const { pointsHere, backAlone } = useTourNeedsRoom();
  // LINE-START-M: with no tab bar under it the page keeps clear of the phone's own buttons itself.
  const edges: ScreenEdge[] = LINE_PAGES ? ['top', 'bottom'] : ['top'];

  if (isLoading && !none.current) {
    return (
      <Screen edges={edges} scroll={false} header={<WorkoutBar onBack={back} foot={backAlone} />} contentStyle={workoutContent(sc)}>
        {backAlone ? null : <WorkoutMasthead loading />}
        <View style={styles.loading}><SkeletonScreen count={5} /></View>
      </Screen>
    );
  }

  if (gone) {
    return (
      <Screen edges={edges} centerContent testID="assignment-gone" header={<WorkoutBar onBack={back} foot />}>
        <Headline level="h2">This workout is no longer on your plan.</Headline>
      </Screen>
    );
  }

  if (!workout || !plan) {
    // The old copy said "Pull to retry" on a screen that cannot be pulled.
    // It scrolls: at the largest text the words are taller than the page, and centred they ran over Back.
    return (
      <Screen edges={edges} centerContent header={<WorkoutBar onBack={back} foot />}>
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

  const { changes, changedSince } = plan;
  const coach = (id: string) => (coachless ? null : coachFirstName(coaches, id));
  const by = coach(changes.by);
  // The day's note alone: a note on an exercise stands in its row. None while the exercises are not the newest (as on Train),
  // nor while the tour points at the first exercise, which has to stay in view.
  const note = coachless || changedSince || pointsHere ? undefined : workout.client_note?.trim();
  const takenOut = clientTakenOutLine(changes.removed, by, known, plan.exercises.map((e) => e.exercise_external_id));
  const isCompleted = !!workout.completed_at;
  const today = getTodayString();
  const early = !resume && assignmentDay(workout) > today ? dayInWords(assignmentDay(workout), today, true) : null;
  const actionLabel = resume ? 'Resume workout' : early ? lineWords.startEarly : 'Start workout';
  const pull = <RefreshControl refreshing={pulled} onRefresh={onRefresh} tintColor={mast.ink} />;

  if (LINE_PAGES && !isCompleted) {
    return (
      <LineStartWithClip
        key={workout.id} plan={plan} nameOf={nameFor} knownName={known} note={note} author={coach(changes.noteBy)}
        by={by} since={changedSince ? clientStartedLine(by) : null} takenOut={takenOut}
        resume={resume} early={early} loading={namesLoading} waiting={waiting} onStart={() => { start(); }} physician={physician}
        onBack={back} refreshControl={pull} tour={{ pointsHere, backAlone }}
      />
    );
  }

  // REDO-LIVE-133, restyled to C1 Style C v2 (STYLE-WORKOUTS-M, C2_today and C2_adjusted): overline, serif title,
  // lettered hairline rows, a coach-changed row on the scheme's cream card, and the one forest action pinned at the bottom.
  const page = (saved?: unknown) => {
    const did = isCompleted ? finishedWork(workout, plan.exercises, saved) : null;
    const real = !!did?.rows.length;
    const size = real ? did.rows.length : plan.exercises.length;
    const time = real ? did.minutes && `${did.minutes} min` : plan.durationMinutes && `About ${plan.durationMinutes} min`;
    return (
      <Screen
        edges={edges}
        keyboardAware={false}
        testID="assignment-detail"
        header={<WorkoutBar onBack={back} foot={backAlone} />}
        contentStyle={workoutContent(sc)}
        refreshControl={pull}
        footer={
          isCompleted ? undefined : (
            <PrimaryButton
              label={namesLoading ? 'Loading exercise names' : actionLabel}
              onPress={() => start()}
              loading={namesLoading || waiting}
              accessibilityHint={`Opens ${drawnPlanName(plan.name, 'card')} as a live workout`}
              testID="assignment-start"
            />
          )
        }
      >
        {backAlone ? null : (
          <WorkoutMasthead
            eyebrow={[formatPlanType(plan.type), dayTitle(workout, today)].filter(Boolean).join(' · ')}
            title={drawnPlanName(plan.name, 'card')}
            line={`${time ? `${time} · ` : ''}${size} exercise${size === 1 ? '' : 's'}`}
          >
            {isCompleted ? (
              <View style={styles.completed}>
                <Ionicons name="checkmark-circle-outline" size={18} color={mast.chosen} />
                <StyleCMastText kind="muted" style={styles.completedText}>
                  {`Completed${workout.post_rpe ? ` · ${lineWords.felt(workout.post_rpe)}` : ''}`}
                </StyleCMastText>
              </View>
            ) : null}
            {did?.words.map((own) => <Text key={own} style={[typography.h3, italic, styles.own]}>{own}</Text>)}
          </WorkoutMasthead>
        )}

        {changedSince ? (
          <Text style={[typography.bodySmall, styles.above, { color: sc.textPrimary }]} testID="assignment-changed-since">{clientStartedLine(by)}</Text>
        ) : null}
        {note ? <View style={styles.above}><CoachNoteCard note={note} author={coach(changes.noteBy)} /></View> : null}
        <View>
          <Overline style={[sectionHead(sc), styles.listOverline]}>Exercises</Overline>
          {(real ? blocksOf(did.rows) : blocks).map((block, i) => {
            const superset = block.rows.length > 1;
            // LOGGER-SUPERSET-M: a superset has one rest, after its rounds; the logger takes the longest one the coach wrote.
            const supersetRest = superset ? longestRest(block.rows.map((ex) => ex.rest_seconds)) : null;
            return (
            // TOUR-133: the tour's first-exercise beat spotlights block A. It is measured once, when it is new, so it is new
            // when what stands over it goes or comes back: the title, the day's note.
            <TutorialTarget key={`${block.letter}${backAlone}${pointsHere}`} id={i === 0 ? 'first-exercise' : undefined}>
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
                      {block.rows.map(nameOfRow).join(' + ')}
                    </Text>
                    <Text style={[typography.bodySmall, styles.tabular, { color: sc.textMuted }]}>
                      {TRAIN_COPY.superset} · {TRAIN_COPY.rounds(roundsOf(block.rows))}{supersetRest ? ` · ${restWords(supersetRest)}` : ''}
                    </Text>
                  </View>
                ) : null}
                {block.rows.map((ex: FinishedRow, rowIndex) => {
                  const changed = rowChange(ex, changes, by, known);
                  const restChanged = changes.marks.get(ex.order)?.was?.rest_seconds !== undefined;
                  return (
                    <View key={`${ex.order}-${rowIndex}`} testID={`assignment-row-${ex.order}`}
                      style={[styles.prescription,
                        changed && [styles.changed, schemeCard]]}>
                      <Text style={[superset ? typography.bodySmall : typography.h4,
                        superset && styles.innerName, { color: sc.textPrimary }]}>
                        {nameOfRow(ex)}
                      </Text>
                      <Text style={[typography.bodySmall, styles.tabular, { color: sc.textMuted }]}>
                        {real ? ex.did ?? lineWords.notDone : setsLine(ex)}
                        {!real && ex.weight_lbs ? ` · ${ex.weight_lbs} lb` : ''}
                        {!real && ((ex.rest_seconds && !superset) || restChanged) ? ` · ${restWords(ex.rest_seconds)}` : ''}
                      </Text>
                      {ex.said ? <Text style={[typography.bodySmall, { color: sc.textPrimary }]}>{ex.said}</Text> : null}
                      {changed ? (
                        <Text
                          style={[typography.bodySmall, styles.mark, !changed.shown.includes('-') && styles.tabular, { color: sc.accentText }]}
                          accessibilityLabel={changed.spoken}
                          testID={`assignment-adjusted-${ex.order}`}
                        >
                          {changed.shown}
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
          {takenOut ? (
            <Text style={[typography.bodySmall, styles.out, { color: sc.textPrimary }]} testID="assignment-taken-out">{takenOut}</Text>
          ) : null}
        </View>
      </Screen>
    );
  };
  return isCompleted ? <History>{page}</History> : page();
}

/**
 * The tour points at the first exercise here. On a short phone or with large text the green top and Roman's card leave
 * no room for it, so the top is Back alone while that step is on. From the step before: the tour measures the exercise
 * once, when the page opens.
 */
function useTourNeedsRoom(): { pointsHere: boolean; backAlone: boolean } {
  const { height, fontScale } = useWindowDimensions();
  const pointsHere = useTutorialStore((s) => featureFlags.clientTutorial && s.tutorial.status === 'active'
    && ['plan-card', 'first-exercise'].includes(currentGate(s.tutorial)?.target ?? ''));
  return { pointsHere, backAlone: pointsHere && height < 700 * fontScale };
}

const styles = StyleSheet.create({
  // The placeholder rows bring their own margin.
  loading: { flex: 1, marginHorizontal: -layout.gutter },
  retry: { marginTop: spacing.md },
  tabular: { fontVariant: ['tabular-nums'] },
  completed: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.md },
  completedText: { flexShrink: 1, marginTop: 0, fontVariant: ['tabular-nums'] },
  // The client's own words, under how it felt.
  own: { color: mast.ink, marginTop: spacing.sm },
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
  // Under the green top, whose round foot stands 8 pt over it.
  above: { marginTop: spacing.lg },
  // The last row's rule stands over it.
  out: { paddingVertical: 14 },
});
