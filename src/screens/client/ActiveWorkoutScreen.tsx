import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  Alert,
  AppState,
  AppStateStatus,
  BackHandler,
  AccessibilityInfo,
  type AlertButton,
} from 'react-native';
import HapticPressable from '../../components/HapticPressable';
import { Overline, PrimaryButton, Screen } from '../../ui';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, RouteProp, NavigationProp, ParamListBase, StackActions } from '@react-navigation/native';
import { useQueryClient } from '@tanstack/react-query';

import { getAllExercises } from '../../db/workoutDb';
import { useCreateWorkout } from '../../hooks/useApi';
import { track } from '../../lib/analytics';
import { HapticService } from '../../ui/haptics/haptics.service';
import * as Notifications from 'expo-notifications';
import { AnalyticsEvents } from '../../analytics/events';
import { useTheme } from '../../theme/ThemeProvider';
import { workoutBuilderApi } from '../../api/workoutBuilderApi';
import {
  loadActiveWorkoutSession,
  saveActiveWorkoutSession,
  clearActiveWorkoutSession,
  type PersistedActiveWorkoutSession,
} from '../../storage/activeWorkoutSession';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { readUserCacheSync } from '../../lib/userCache';
import { authEpoch } from '../../services/accountBinding';
import { byIdQuery } from '../../hooks/exerciseByIdQuery';
import { useBodyWeightExercises } from '../../hooks/useBodyWeightExercises';
import { errorMessage } from '../../types/common';
import { refusalLines, refusalOf } from '../../offline/sync/refusal';
import { REFUSAL_COPY } from '../../components/workout/RefusedWorkoutCard';
import { randomUuid } from '../../utils/idempotency';
import { toServerMuscleGroup } from '../../utils/workout/muscleGroup';
import {
  assignmentIdempotencyKey,
  isSameWorkout,
  isUntouchedSession,
  openedWorkout,
  resumedPausedMs,
  resumedSessionRouteParams,
  routineSessionExercises,
  type OpenedWorkout,
} from '../../utils/workout/workoutLogging';
import { workoutSaveDay } from '../../utils/workout/workoutDay';
import { catalogKey } from '../../utils/workout/exerciseId';
import { exerciseById, exerciseByName, PICKER_ROWS, pickExercises } from '../../utils/workout/exerciseSearch';
import { isTimedRow } from '../../utils/workout/exerciseUnit';
// Offline-first write path (audit fix H-5: comments were left
// referencing the deleted WatermelonDB stack — current implementation
// is built on expo-sqlite, see src/offline/database.ts and
// docs/offline-architecture.md).
//
// The workout is saved to the local expo-sqlite store first with
// sync_status='pending'. The sync engine pushes it to the server when
// connectivity allows.
import {
  queueWorkout,
  settleQueuedWorkout,
  releaseQueuedWorkout,
  triggerSync,
  workoutSyncEvents,
} from '../../offline';
import { getDatabase } from '../../offline/database';

// NB: the local exercise_logs SQLite table (logExerciseWithVolume) is
// no longer written to. Volume aggregation now happens on the server
// from the workouts created by useCreateWorkout, so HomeScreen and the
// coach dashboard stay in sync. The exercise *catalog* (getAllExercises)
// is still local because it is static reference data, not per-user state.
//
// Sync sequence: createWorkout.mutate() is called after the local
// expo-sqlite write. If the API call fails (offline), the row stays as
// 'pending' and the sync engine retries on reconnect via NetInfo. Other
// surfaces (food logs, habits, body weight) are follow-ups.

import { makeStyles } from './active-workout/styles';
import type {
  Exercise,
  RouteParams,
  SessionExercise,
  SessionSet,
} from './active-workout/types';
import { ExerciseCard, type ExerciseCardProps } from './active-workout/ExerciseCard';
import { SupersetCard } from './active-workout/SupersetCard';
import { ExercisePicker } from './active-workout/ExercisePicker';
import { LineWorkout } from './active-workout/line/LineWorkout';
import { freeName, givenName, routineFrom } from './active-workout/line/freeWorkout';
import type { LineEngine } from './active-workout/line/lineModel';
import { LINE_PAGES } from './active-workout/line/lineSwitch';
import { lineWords } from './active-workout/line/lineWords';
import { RestBand } from './active-workout/RestBand';
import { closesRound, nextSet, roundOf, sessionBlocks, withoutLone } from './active-workout/supersetRounds';
import { blockLetter } from './active-workout/blockLetter';
import WorkoutFinishSummary from './active-workout/WorkoutFinishSummary';
import { workoutApi } from '../../services/api';
import { WorkoutBar } from './workouts/workoutStyleC';
import { assignedWork, countedSets } from './active-workout/assignedWork';
import { addExercise, byRow, completedExercisePayload, freeSessionExercise, moveExercise, previousSets, swapExercise, workoutSummary, type LoggedWorkout } from './active-workout/sessionQuality';
import { carryWeight, enterWeight, ownWeight, withoutSet } from './active-workout/carriedWeight';
import { coachRatingInput, whatMoved, type CoachRating } from './active-workout/summaryC5';
import { blockBests, type BlockBest } from './active-workout/blockBest';
import { useScreenStaysOn } from './active-workout/useScreenStaysOn';
import { getTodayString } from '../../utils/date';
import { featureFlags } from '../../config/featureFlags';
import { logger } from '../../utils/logger';
import { buildCompletionLogBase, normalizeError } from './_completionLogging';
import { setWorkoutLeaveGuard } from '../../navigation/workoutLeaveGuard';
// §2.9 Voice-log confirmation — Roman reads back the most recently completed
// set in his voice, beside his face (RomanVoiceLogReadback co-locates
// <RomanAvatar />). No dedicated voice-capture screen exists in the app yet;
// per the builder brief this wires to the closest real surface — the live
// set-logging flow on ActiveWorkoutScreen (documented in the report). Gated
// behind featureFlags.romanChat (default OFF).
import RomanVoiceLogReadback from '../../components/roman/RomanVoiceLogReadback';
import { useClientNeedsCoach } from '../../components/coachless/JoinCoachState';

// Debounce window for persistence writes. Mutations happen rapidly while
// the user is logging sets; coalescing them into a single AsyncStorage
// write keeps the storage layer cheap while never losing more than
// ~500ms of state if the process is killed mid-set.
const PERSIST_DEBOUNCE_MS = 500;
/** The last page's answers as they are saved with the workout under way: nothing is written for one that was not given. */
const lastPage = (effort: number | null, coachNote: string) => ({ ...(effort === null ? {} : { effort }), ...(coachNote ? { coachNote } : {}) });

// The app always mounts a QueryClientProvider; a few host-wiring tests
// render this screen without one. useContext runs on every render either
// way, so hook order is stable.
function useOptionalQueryClient() {
  try {
    return useQueryClient();
  } catch {
    return null;
  }
}

// R11 D-002: the completion-path logger requires a structured error
// (name/message/stack). `normalizeError` now lives in ./_completionLogging so
// the producer and the WorkoutScreen consumer share one normaliser and log an
// identically-shaped `error` field.

/** DES-R-127: rest-end alert copy. Names the next unlogged set from the exercise just rested on. */
function restOverMessage(exercises: SessionExercise[], fromExercise: number): string {
  const next = nextSet(exercises, fromExercise);
  if (!next) return 'Rest over.';
  const exercise = exercises[next.exercise];
  return `Rest over. Next: ${exercise.exerciseName}, set ${roundOf(exercise, next.set) + 1}.`;
}

function dropRestAlert(id: string): void {
  Notifications.cancelScheduledNotificationAsync(id).catch((error: unknown) => {
    logger.warn('workout.rest-alert.cancel', { error: normalizeError(error) });
  });
}

export default function ActiveWorkoutScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const route = useRoute<RouteProp<RouteParams, 'ActiveWorkout'>>();
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  // LOGGER-WEEK-ONE-M: the workout on this page. Its name, assignment and day are set together with its exercises
  // (openWorkout, adoptPersistedSession) and never read from the route again: another workout started while this page is
  // still open behind a tab changes the route alone.
  // MISSED-DAY-LOG-M: `logDay`: "Log it for {day}" on the Train card opens the logger for a missed day; the workout is saved
  // on that day (workoutSaveDay), in the saved session too. A reopened saved workout keeps its own.
  const [own, setOwn] = useState<OpenedWorkout>(() => openedWorkout(route.params));
  const askedForRef = useRef(route.params.assignmentId); // the workout whose Start opened this; a saved one taken up instead renames the params
  const { routineName, exercisesJson, assignmentId, logDay } = own;
  // FREE-WORKOUT: nobody planned it. It begins with no exercise, grows set by set, and ends when the client says so.
  const free = LINE_PAGES && !assignmentId && exercisesJson === '[]';
  // Set by the Workouts tab "Resume workout" card: adopt the saved session
  // without asking again.
  const resumeRequested = (route.params as { resume?: boolean }).resume === true;
  // Per-R15 the persisted session key is scoped to the current user
  // (`active_workout_session:<userId>`). The user id resolves
  // asynchronously on cold start (useCurrentUser reads from MMKV/Async),
  // so the persistence effect and the restore-on-mount effect both
  // wait on it before touching storage.
  const currentUser = useCurrentUser();
  const userId = currentUser?.id ?? '';
  // Coachless clients have no Roman (139-15): no set readback in his voice.
  const romanLocked = useClientNeedsCoach();

  const [sessionExercises, setSessionExercises] = useState<SessionExercise[]>([]);
  // FIX-928-BW (#197-E10): body-weight exercises read "BW × 60 sec", from the
  // cached catalog read (GET /exercises/:id equipment) the name lookup makes.
  const exerciseIdsKey = sessionExercises.map((e) => e.exerciseId).join('\u0000');
  const exerciseIds = useMemo(() => (exerciseIdsKey ? exerciseIdsKey.split('\u0000') : []), [exerciseIdsKey]);
  // BW-LOCAL-M: with each row's name, an id the catalog can never answer (an
  // Add or Swap from the phone's list, a saved routine) reads the phone's list.
  const exerciseNames = Object.fromEntries(sessionExercises.map((e) => [e.exerciseId, e.exerciseName]));
  const bodyWeight = useBodyWeightExercises(exerciseIds, exerciseNames);
  const [workoutNotes, setWorkoutNotes] = useState('');
  const [history, setHistory] = useState<LoggedWorkout[]>([]);
  const [historyState, setHistoryState] = useState<'loading' | 'loaded' | 'unavailable'>('loading');
  const [swapIndex, setSwapIndex] = useState<number | null>(null);
  const swappedRef = useRef<((exercise: number, id: string) => void) | null>(null); // told where the replacement stands
  // Elapsed seconds is always recomputed from a wallclock anchor — the
  // setInterval tick only forces a re-render. This is what makes the
  // timer robust to JS-thread suspension when the app is backgrounded.
  const [timer, setTimer] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // Wallclock anchor for the running timer. A resumed session carries
  // forward the original start instant; a fresh session anchors to now.
  const sessionStartMsRef = useRef<number>(Date.now());
  // Tracks the most recently computed elapsed value (in milliseconds) so
  // we can re-anchor `sessionStartMsRef` if the device wallclock moves
  // backwards (NTP correction, manual user change) while the screen is
  // mounted. Without this, `Date.now() - sessionStartMsRef.current` would
  // clamp to 0 via Math.max and the timer would appear to freeze until
  // real time catches back up. See the AppState 'active' handler for the
  // re-anchor branch.
  const lastKnownElapsedMsRef = useRef<number>(0);
  // WORKOUT-RESUME-131: wall-clock time left out of the clock (the gap before
  // a stale reopen). Saved with the session so a later reopen keeps it out.
  const pausedMsRef = useRef<number>(0);
  // Counts the workouts opened on this page, so no set row keeps a draft of the one before.
  const openedRef = useRef(0);
  // Track session start time for assignment completion payload.
  const sessionStartTimeRef = useRef<Date>(new Date());
  // Stable idempotency key generated once at session start. Held in a
  // ref so it can be swapped on resume without re-rendering.
  const idempotencyKeyRef = useRef<string>(assignmentId ? randomUuid() : '');
  // Offline queue key for this workout session. Fixed at the first Finish so
  // tapping Finish again updates the one queued copy instead of adding one.
  const queueKeyRef = useRef<string>('');
  // ALM-D8 (OPERATOR RULING 7209272454, owner #ALM-E15 "op 1"): the last Finish was refused with a coded reason and the
  // workout is parked on this phone with it, so the leave question may offer Leave. Each new Finish clears it.
  const refusedParkedRef = useRef(false);
  // Gates the persistence effect until we've decided whether we are
  // creating a fresh session or restoring a stored one. Without this
  // gate the initial empty `sessionExercises` value would overwrite a
  // real stored session before we got a chance to load it.
  const [hydrated, setHydrated] = useState(false);
  // Suppresses the persistence write between the user tapping "Finish"
  // (where we clear the stored session) and the navigation completing.
  const finishingRef = useRef(false);
  // Debounce timer for the persistence write effect.
  const persistDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Latest payload the debounced persistence effect would have written.
  // Refreshed at the top of every persistence-effect run; consumed by
  // the background-flush path so backgrounding the app immediately writes
  // the most recent mutation to AsyncStorage instead of losing it if the
  // OS kills the process before the debounce fires.
  const pendingPersistPayloadRef = useRef<Parameters<typeof saveActiveWorkoutSession>[1] | null>(null);
  // StrictMode hygiene — under React 18 dev double-invoke the mount-time
  // restore effect would run twice and stack two "Resume?" prompts on
  // first foreground. The ref short-circuits the second invocation. No
  // effect in production (StrictMode does not ship), but the dev surface
  // is cleaner and the guard is essentially free.
  const promptShownRef = useRef(false);
  const [restSeconds, setRestSeconds] = useState(0);
  const [restActive, setRestActive] = useState(false);
  const restIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const restEndsAtRef = useRef(0);
  const restTotalRef = useRef(0); // its whole length in seconds, for the ring (RestBand)
  const [showAddModal, setShowAddModal] = useState(false);
  // True from the Finish confirmation until the server answers. Blocks a
  // second Finish (which logged the workout twice) and shows progress.
  const [saving, setSaving] = useState(false);
  const [allExercises, setAllExercises] = useState<Exercise[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [filteredExercises, setFilteredExercises] = useState<Exercise[]>([]);
  const [selectedMuscle, setSelectedMuscle] = useState('All');
  // The Finish save sends the session's queue key, as the queued retry does.
  // Left with Back while it is under way, the page never hears the answer: the queued copy is settled here, as Finish does
  // below. Without this it would count as on its way, and the sync would pass it over, until the app is started again.
  const leftRef = useRef(false);
  useEffect(() => {
    leftRef.current = false;
    return () => { leftRef.current = true; };
  }, []);
  const createWorkout = useCreateWorkout(() => queueKeyRef.current, (data, error) => {
    const key = queueKeyRef.current;
    if (!leftRef.current || !key) return;
    const d = (data ?? {}) as { id?: string; workout?: { id?: string } };
    (error ? releaseQueuedWorkout(key, error) : settleQueuedWorkout(key, String(d.id ?? d.workout?.id ?? '')))
      .catch((failed: unknown) => logger.warn('mwb.completion.settle-after-leaving', { error: normalizeError(failed) }));
  });
  const summary = useMemo(() => workoutSummary(sessionExercises, history), [sessionExercises, history]);
  // PR-ALERTS-M (C1 v2 C2_logger): the gold star line on the block where a recent best was lifted, only from the last
  // 50 as read (none while loading or after a failed read). It fades in and is spoken once only when a tap of hers
  // raises a best on this screen; one that is simply there (a restore, a late read, the way back from the summary) is
  // drawn and silent (docs/charting.md: the key comes from the tap, never from stored data).
  const bestsReady = hydrated && historyState === 'loaded';
  const bests = useMemo(
    () => (bestsReady ? blockBests(sessionExercises, summary.records, bodyWeight) : []),
    [bestsReady, sessionExercises, summary.records, bodyWeight],
  );
  const bestKeys = bests.map((b) => b?.key ?? '').join('\n');
  const bestSeen = useRef({ ready: false, seen: new Set<string>(), made: new Set<string>(), weights: new Map<string, number>() });
  const bestName = (b: BlockBest) => b.key.slice(0, b.key.lastIndexOf('@'));
  const madeByTap = (b: BlockBest) => bestSeen.current.made.has(b.key) || (bestSeen.current.ready
    && !bestSeen.current.seen.has(b.key) && b.weight > (bestSeen.current.weights.get(bestName(b)) ?? 0));
  const bestOf = (i: number) => {
    const b = bests[i];
    return b ? { text: b.text, spoken: b.spoken, event: madeByTap(b) ? `${sessionStartMsRef.current}:${b.key}` : undefined } : null;
  };
  useEffect(() => {
    if (!bestsReady) return;
    const seen = bestSeen.current;
    const weights = new Map<string, number>();
    bests.forEach((b, i) => {
      if (!b) return;
      if (!seen.made.has(b.key) && madeByTap(b)) {
        seen.made.add(b.key);
        // The "Line by line" pages show a best on their last page; until then nothing there speaks by itself.
        if (!LINE_PAGES) AccessibilityInfo.announceForAccessibility(`${sessionExercises[i].exerciseName}. ${b.spoken}`);
      }
      seen.seen.add(b.key);
      weights.set(bestName(b), b.weight);
    });
    seen.weights = weights;
    seen.ready = true;
    // One string of the keys: never the body-weight map or an array's identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bestKeys, bestsReady]);
  // WORKOUT-SUMMARY-M (C1 Style C v2, frame C5): with clientTrainV2 on, a coach-set workout of a client with a coach
  // opens the summary page at Finish workout; nothing is saved until Send to {coach}, which runs the Finish body below
  // with the client's How hard and note in its one completion. Self-started or coachless: main's finish.
  // LINE-FRAME-M: on the "Line by line" pages every workout ends on its last page, with or without a coach.
  const summaryFirst = LINE_PAGES || (featureFlags.clientTrainV2 && !!assignmentId && !romanLocked);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const summaryOpenRef = useRef(false);
  summaryOpenRef.current = summaryOpen;
  const [effort, setEffort] = useState<number | null>(null);
  const [coachNote, setCoachNote] = useState('');
  // Queued on the phone, the server did not answer (the drawn not-sent state, C2_error).
  const [notSent, setNotSent] = useState(false);
  // FIX-974R1 (LS-974R1 B2): the sync engine sent it while the not-sent page was open; the page leaves as Send does.
  const [sentByPhone, setSentByPhone] = useState(false);
  // FIX-974R1 (LO-974R1 C2, LS-974R1 C4): the workout's minutes at Finish workout. The summary shows them and Send
  // saves them, so they do not tick on while the client rates the workout.
  const [summaryMinutes, setSummaryMinutes] = useState<number | null>(null);
  // From the first Send tap the rating and note are fixed: Try again resends exactly these.
  const sentRatingRef = useRef<CoachRating>({});
  const sendTapRef = useRef(false);
  useEffect(() => { if (!saving) sendTapRef.current = false; }, [saving]);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    setHistory([]);
    setHistoryState('loading');
    workoutApi.getAll(50).then(({ data }) => {
      if (!active) return;
      setHistory(Array.isArray(data) ? data : []);
      setHistoryState('loaded');
    }).catch(() => { if (active) setHistoryState('unavailable'); });
    return () => { active = false; };
  }, [userId]);
  const queryClient = useOptionalQueryClient();
  // LOGGER-WEEK-ONE-M: the exercise is known to take a weight. The read behind the "BW" word answers it (bodyWeight: false
  // is a known exercise that is not body weight; its row has the equipment); unknown equipment and cardio never ask.
  const needsWeight = ({ exerciseId, exerciseName }: SessionExercise): boolean => {
    if (bodyWeight[exerciseId] !== false) return false;
    const row = queryClient?.getQueryData<{ equipment?: string; bodyPart?: string }>(byIdQuery(exerciseId).queryKey)
      ?? exerciseById(exerciseId) ?? exerciseByName(PICKER_ROWS, exerciseName);
    return !!row?.equipment && row.bodyPart?.toLowerCase() !== 'cardio';
  };

  // Default (fresh) session exercises derived from the routine param.
  // Pulled out so the restore effect can fall back to it cleanly when
  // no stored session is found.
  const defaultSessionExercises = useMemo<SessionExercise[]>(
    () => routineSessionExercises(exercisesJson),
    [exercisesJson],
  );

  // Recompute elapsed seconds from the wallclock anchor. Called by the
  // interval tick AND on every foreground transition — the anchor is
  // the source of truth, the `timer` state is just a render trigger.
  // Also caches the latest elapsed-ms value so the AppState 'active'
  // handler can re-anchor if the wallclock has moved backwards.
  const recomputeElapsed = useCallback(() => {
    const elapsedMs = Math.max(0, Date.now() - sessionStartMsRef.current - pausedMsRef.current);
    lastKnownElapsedMsRef.current = elapsedMs;
    setTimer(Math.floor(elapsedMs / 1000));
  }, []);

  // Adopt a persisted session into local state.
  const adoptPersistedSession = useCallback(
    (session: PersistedActiveWorkoutSession, isStale: boolean) => {
      const now = Date.now();
      sessionStartMsRef.current = session.startedAtMs;
      sessionStartTimeRef.current = new Date(session.startedAtMs);
      // WORKOUT-RESUME-131: reopened after the stale window, the clock counts
      // only up to the session's last change, then carries on from now.
      // A workout saved for later: only up to that moment.
      const { savedForLaterAtMs: savedAt } = session;
      pausedMsRef.current = resumedPausedMs(savedAt ? { ...session, updatedAtMs: savedAt } : session, isStale || !!savedAt, now);
      idempotencyKeyRef.current = session.idempotencyKey;
      const { exercisesJson: beganWith, assignmentId: savedFor, logDay: savedDay } = session;
      setOwn((asked) => {
        const saved = { routineName: session.routineName || asked.routineName, exercisesJson: beganWith, assignmentId: savedFor };
        // The same workout opened from the card for a day takes that day; else it keeps the day it was saved with.
        return { ...saved, logDay: (isSameWorkout(saved, asked) && asked.logDay) || savedDay || undefined };
      });
      setSessionExercises(session.sessionExercises);
      setWorkoutNotes(session.workoutNotes ?? '');
      setEffort(typeof session.effort === 'number' ? session.effort : null);
      setCoachNote(typeof session.coachNote === 'string' ? session.coachNote : '');
      const elapsedMs = Math.max(0, now - session.startedAtMs - pausedMsRef.current);
      lastKnownElapsedMsRef.current = elapsedMs;
      setTimer(Math.floor(elapsedMs / 1000));
    },
    [],
  );

  // Another workout on a page that is already open: its own exercises, name, assignment, day and clock.
  const openWorkout = (workout: OpenedWorkout) => {
    const now = Date.now();
    sessionStartMsRef.current = now;
    sessionStartTimeRef.current = new Date(now);
    pausedMsRef.current = 0;
    idempotencyKeyRef.current = workout.assignmentId ? randomUuid() : '';
    openedRef.current += 1;
    askedForRef.current = workout.assignmentId;
    setOwn(workout);
    setSessionExercises(routineSessionExercises(workout.exercisesJson));
    setEffort(null);
    setCoachNote('');
    recomputeElapsed();
  };

  // Restore-on-mount. Decides between three states:
  //   1. No stored session → start a fresh one.
  //   2. Stored session → reopen it, no prompt (TRAIN-GATE-128). One not
  //      changed for 12 hours counts its clock only up to that change.
  //   3. Stored session with nothing entered while a different workout is
  //      opened → clear it and start the opened one (WORKOUT-RESUME-131).
  useEffect(() => {
    // Wait for the userId to resolve before reading from storage —
    // the persisted key is scoped to the current user (R15). On cold
    // start useCurrentUser is async; we re-run when it resolves.
    if (!userId) return;
    // StrictMode double-invoke guard: the dev runtime re-runs mount-time
    // effects twice, which without this short-circuit would stack two
    // copies of the "Resume?" Alert. The first invocation gets to do the
    // load + prompt; subsequent invocations exit immediately. No effect
    // in production builds. Placed after the userId gate so the guard
    // isn't burned by an early empty-userId render.
    if (promptShownRef.current) return;
    promptShownRef.current = true;
    let cancelled = false;
    (async () => {
      let result: Awaited<ReturnType<typeof loadActiveWorkoutSession>> = null;
      try {
        result = await loadActiveWorkoutSession(userId);
      } catch {
        // Even on a load failure we still mount a usable screen.
        result = null;
      }
      if (cancelled) return;
      if (!result) {
        setSessionExercises(defaultSessionExercises);
        setHydrated(true);
        return;
      }
      const { session, isStale } = result;
      // TRAIN-GATE-128 (owner 15:03 10-07): an unfinished workout is never
      // deleted from the return path. Opening the workout screen goes straight
      // back into it, with its own name, coach assignment and sets; there is
      // no prompt and no "start fresh" choice.
      if (!resumeRequested) {
        // FU-WORKLOG2-126: opened from Quick Workout, a routine or another
        // coach workout, carry the saved workout's own name and assignment.
        const carried = resumedSessionRouteParams(session, {
          routineName,
          exercises: exercisesJson,
          assignmentId,
        });
        // WORKOUT-RESUME-131: a saved session with nothing entered (the phone
        // closed the app before the first set) holds no work. Opening a
        // different workout clears it and opens that workout instead.
        if ((carried || session.exercisesJson !== exercisesJson) && isUntouchedSession(session)) {
          await clearActiveWorkoutSession(userId);
          if (cancelled) return;
          setSessionExercises(defaultSessionExercises);
          setHydrated(true);
          return;
        }
        if (carried) navigation.setParams(carried);
      }
      adoptPersistedSession(session, isStale);
      setHydrated(true);
    })();
    return () => {
      cancelled = true;
    };
    // Re-runs when userId resolves on cold start. Other inputs
    // (route params, defaultSessionExercises) are stable for the
    // lifetime of the navigator entry; the promptShownRef guard
    // above makes the body idempotent regardless.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  // LOGGER-WEEK-ONE-M: Start (Calendar, You, a missed day, Resume) while this page is still open behind another tab. As on a
  // new page (above): the workout in progress stays as it is; with nothing entered, the one started opens instead.
  useEffect(() => {
    if (!hydrated) return;
    const asked = openedWorkout(route.params);
    const same = isSameWorkout(own, asked);
    if (!(same && asked.exercisesJson === exercisesJson) && isUntouchedSession({ exercisesJson, sessionExercises, workoutNotes })) {
      openWorkout(asked);
    } else if (same && asked.logDay && asked.logDay !== logDay) {
      setOwn({ ...own, logDay: asked.logDay });
    }
    // Only a new Start is an occasion to look: never a tick, a note or a render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, route.params]);

  // (Fix #2) Removed AsyncStorage user_data read — the backend resolves the
  // current user from the JWT, so we don't need a local user_id to write
  // workouts anymore.

  // Foreground tick. The interval is purely a render driver — the
  // actual elapsed value is always derived from the wallclock anchor,
  // so any drift from background suspension is corrected on the next
  // tick.
  const startTimerInterval = useCallback(() => {
    if (timerRef.current) return;
    timerRef.current = setInterval(recomputeElapsed, 1000);
  }, [recomputeElapsed]);

  const stopTimerInterval = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => {
    startTimerInterval();
    return () => stopTimerInterval();
  }, [startTimerInterval, stopTimerInterval]);

  // Force-flush the pending debounced persistence write. Called from the
  // AppState background branch so the last mutation reaches AsyncStorage
  // before the OS gets a chance to kill the process — without this, a
  // user logging a set and then immediately backgrounding the app loses
  // that set if the OS reclaims the process within the 500ms debounce
  // window. Idempotent: clears the debounce timer either way, no-ops if
  // there is no pending payload.
  const flushPendingPersist = useCallback(() => {
    if (persistDebounceRef.current) {
      clearTimeout(persistDebounceRef.current);
      persistDebounceRef.current = null;
    }
    const payload = pendingPersistPayloadRef.current;
    if (!payload || finishingRef.current || !userId) return;
    saveActiveWorkoutSession(userId, payload).catch((err) => {
      if (__DEV__) console.warn('[ActiveWorkout] background flush failed', err);
    });
  }, [userId]);

  // AppState handling.
  //   - background / inactive: flush any pending debounced write, then
  //     drop the interval. RN already throttles JS timers in the
  //     background, but freeing the interval is explicit and avoids
  //     burning a wakeup on iOS.
  //   - active: detect a wallclock rollback (NTP correction, manual user
  //     change moving the clock backwards) and re-anchor so the timer
  //     doesn't appear to freeze; recompute elapsed; restart the tick.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next: AppStateStatus) => {
      if (next === 'active') {
        // Clock-rollback detection: if Date.now() is earlier than our
        // anchor the elapsed math would clamp to 0 and the timer would
        // look frozen. Re-anchor to "now minus last known elapsed" so
        // the displayed value is continuous from the user's POV.
        if (Date.now() < sessionStartMsRef.current + pausedMsRef.current) {
          sessionStartMsRef.current = Date.now() - lastKnownElapsedMsRef.current - pausedMsRef.current;
        }
        recomputeElapsed();
        startTimerInterval();
      } else if (next === 'background' || next === 'inactive') {
        flushPendingPersist();
        stopTimerInterval();
      }
    });
    return () => sub.remove();
  }, [recomputeElapsed, startTimerInterval, stopTimerInterval, flushPendingPersist]);

  // Debounced persistence. Fires on every mutation of working state.
  // We re-arm the timer on every change so several mutations within
  // the PERSIST_DEBOUNCE_MS window collapse into a single write that
  // captures the latest value. The "pending payload" is captured into
  // a ref synchronously at the top of each effect run so the
  // background-flush path always has the latest mutation to write
  // even if it fires between debounce-arm and debounce-fire.
  useEffect(() => {
    if (!hydrated || finishingRef.current || !userId) return;
    const payload = {
      startedAtMs: sessionStartMsRef.current,
      pausedMs: pausedMsRef.current,
      routineName,
      exercisesJson,
      assignmentId,
      ...(logDay ? { logDay } : {}),
      idempotencyKey: idempotencyKeyRef.current,
      sessionExercises,
      workoutNotes,
      ...lastPage(effort, coachNote),
    };
    pendingPersistPayloadRef.current = payload;
    if (persistDebounceRef.current) clearTimeout(persistDebounceRef.current);
    persistDebounceRef.current = setTimeout(() => {
      saveActiveWorkoutSession(userId, payload).catch((err) => {
        if (__DEV__) console.warn('[ActiveWorkout] persistence write failed', err);
      });
    }, PERSIST_DEBOUNCE_MS);
    return () => {
      if (persistDebounceRef.current) {
        clearTimeout(persistDebounceRef.current);
        persistDebounceRef.current = null;
      }
    };
  }, [hydrated, sessionExercises, workoutNotes, effort, coachNote, routineName, exercisesJson, assignmentId, logDay, userId]);

  // DES-R-127: one local rest-end alert, set when the app goes to the background during a rest and only
  // if notification permission is already granted (never prompts). Cancelled on return to the app, Skip,
  // +30s, a new rest, Finish, Discard and leaving the screen.
  const restAlertIdRef = useRef<string | null>(null);
  const restAlertGenRef = useRef(0); // bumped on every cancel
  const restFromExerciseRef = useRef(0);
  const sessionExercisesRef = useRef(sessionExercises);
  useEffect(() => {
    sessionExercisesRef.current = sessionExercises;
  }, [sessionExercises]);

  const cancelRestAlert = useCallback(() => {
    restAlertGenRef.current += 1;
    if (restAlertIdRef.current) dropRestAlert(restAlertIdRef.current);
    restAlertIdRef.current = null;
  }, []);

  const scheduleRestAlert = useCallback(async () => {
    cancelRestAlert();
    if (finishingRef.current) return;
    const gen = restAlertGenRef.current;
    try {
      const { status } = await Notifications.getPermissionsAsync();
      const seconds = Math.floor((restEndsAtRef.current - Date.now()) / 1000);
      if (status !== 'granted' || seconds < 1 || gen !== restAlertGenRef.current) return;
      const id = await Notifications.scheduleNotificationAsync({
        content: {
          body: restOverMessage(sessionExercisesRef.current, restFromExerciseRef.current),
          sound: true,
          data: { type: 'rest_over' },
        },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds },
      });
      // Back in the app before the schedule finished: drop it.
      if (gen === restAlertGenRef.current) restAlertIdRef.current = id;
      else dropRestAlert(id);
    } catch (error) {
      logger.warn('workout.rest-alert.schedule', { error: normalizeError(error) });
    }
  }, [cancelRestAlert]);

  // Rest timer cleanup.
  useEffect(() => {
    return () => {
      if (restIntervalRef.current) clearInterval(restIntervalRef.current);
      cancelRestAlert();
    };
  }, [cancelRestAlert]);

  const refreshRest = useCallback(() => {
    const seconds = Math.max(0, Math.ceil((restEndsAtRef.current - Date.now()) / 1000));
    setRestSeconds(seconds);
    if (seconds === 0) {
      if (restIntervalRef.current) clearInterval(restIntervalRef.current);
      restIntervalRef.current = null;
      setRestActive(false);
      HapticService.heavyImpact();
    }
  }, []);

  useEffect(() => {
    if (!restActive) return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        cancelRestAlert();
        refreshRest();
      } else if (state === 'background') {
        void scheduleRestAlert();
      }
    });
    return () => subscription.remove();
  }, [restActive, refreshRest, cancelRestAlert, scheduleRestAlert]);

  const startRest = (seconds: number, fromExercise = 0) => {
    if (seconds <= 0) return;
    if (restIntervalRef.current) clearInterval(restIntervalRef.current);
    cancelRestAlert();
    restFromExerciseRef.current = fromExercise;
    setRestSeconds(seconds);
    setRestActive(true);
    restEndsAtRef.current = Date.now() + seconds * 1000;
    restTotalRef.current = seconds;
    restIntervalRef.current = setInterval(refreshRest, 1000);
  };
  const endRest = () => {
    if (restIntervalRef.current) clearInterval(restIntervalRef.current);
    restIntervalRef.current = null;
    setRestActive(false);
    cancelRestAlert();
  };

  useScreenStaysOn(navigation, { summaryOpen, resting: restActive, sets: sessionExercises, notes: workoutNotes });

  const formatTime = (sec: number): string => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  // LOGGER-SUPERSET-M: what a tap on a set changes is in the ref at once: of two rows tapped in one moment the second one
  // knows of the first, so the round is closed.
  const change = (to: (list: SessionExercise[]) => SessionExercise[]) => {
    sessionExercisesRef.current = to(sessionExercisesRef.current);
    setSessionExercises(to);
  };
  const updateSet = <K extends keyof SessionSet>(exIdx: number, setIdx: number, field: K, value: SessionSet[K]) => {
    change((prev) => {
      const updated = [...prev];
      if (field === 'weight') {
        updated[exIdx] = enterWeight(updated[exIdx], setIdx, value as number);
        return updated;
      }
      const sets = [...updated[exIdx].sets];
      sets[setIdx] = { ...sets[setIdx], [field]: value };
      updated[exIdx] = { ...updated[exIdx], sets };
      return updated;
    });
  };

  const toggleSetComplete = (exIdx: number, setIdx: number) => {
    const wasCompleted = sessionExercises[exIdx].sets[setIdx].completed;
    updateSet(exIdx, setIdx, 'completed', !wasCompleted);
    if (sessionExercises[exIdx].skipped) skipExercise(exIdx, false); // the client does it after all
    if (!wasCompleted) {
      const lastOrder = Math.max(0, ...sessionExercisesRef.current.flatMap((e) => e.sets.map((s) => s.doneOrder ?? 0)));
      updateSet(exIdx, setIdx, 'doneOrder', lastOrder + 1);
      change((prev) => prev.map((e, i) => (i === exIdx ? ownWeight(e, setIdx) : e)));
      // LOGGER-WEEK-ONE-M: one weight is typed once. Read inside the updater: this tap may also have filled a blank from
      // last time (SetLogger). A body-weight or timed row stays as it is.
      const { exerciseId, exerciseName, unit } = sessionExercises[exIdx];
      if (!bodyWeight[exerciseId] && !isTimedRow({ unit })) {
        const last = previousSets(history, exerciseName, unit);
        change((prev) => prev.map((e, i) => (i === exIdx ? carryWeight(e, setIdx, last) : e)));
      }
      // Set just marked complete — start rest timer. In a superset the rest comes after the round; on to the next exercise of
      // the round, a rest that still runs is over.
      const rest = sessionExercises[exIdx].restSec ?? 0;
      // LINE-FRAME-M: after the last set of the workout there is nothing to rest for: the last page opens.
      // A free one goes on for as long as the client wants: a rest, and the two ways on.
      if (LINE_PAGES && !free && !nextSet(sessionExercisesRef.current)) openSummary();
      else if (closesRound(sessionExercisesRef.current, exIdx, setIdx)) startRest(rest, exIdx);
      else endRest();
    } else {
      // Toggling back to incomplete — cancel rest timer.
      if (restActive) {
        if (restIntervalRef.current) clearInterval(restIntervalRef.current);
        restIntervalRef.current = null;
        setRestActive(false);
      }
    }
  };

  const addSet = (exIdx: number) => {
    setSessionExercises((prev) => {
      const updated = [...prev];
      const lastSet = updated[exIdx].sets[updated[exIdx].sets.length - 1];
      updated[exIdx] = {
        ...updated[exIdx],
        sets: [...updated[exIdx].sets, {
          // After a hold that was stopped early: the seconds it was started with, not the ones that were held.
          reps: (lastSet?.completed && lastSet.startedWith) || lastSet?.reps || (free ? 0 : 10),
          weight: lastSet?.weight || 0,
          completed: false,
          // Another set of a coach's bodyweight exercise stays at the coach's 0.
          ...(lastSet?.prescribedZero ? { prescribedZero: true } : {}),
          // So does another set after a 0 the client typed.
          ...(lastSet?.typed0?.includes('weight') ? { typed0: ['weight' as const] } : {}),
          // A copy of a carried weight follows the same set.
          ...(lastSet?.carriedFrom !== undefined ? { carriedFrom: lastSet.carriedFrom } : {}),
          ...(lastSet?.round !== undefined ? { round: lastSet.round + 1 } : {}),
        }],
      };
      return updated;
    });
  };

  const removeExercise = (exIdx: number, removed?: () => void) => {
    const target = sessionExercises[exIdx];
    if (!target) return;
    const drop = () => {
      setSessionExercises((prev) => withoutLone(prev.filter((_, i) => i !== exIdx)));
      removed?.();
    };
    // A mis-tap on the trash icon used to delete an exercise and every set
    // already logged for it, with no undo. Ask first when there is logged work.
    if (!target.sets.some((s) => s.completed)) {
      drop();
      return;
    }
    Alert.alert(
      `Remove ${target.exerciseName}?`,
      'The sets logged for this exercise will be removed from this workout.',
      [
        { text: 'Keep', style: 'cancel' },
        { text: 'Remove', style: 'destructive', onPress: drop },
      ],
    );
  };

  // SET-EDIT-M: one set out of the workout. A set not ticked goes at once; a
  // logged set asks first, as the exercise trash does. Finish then saves only
  // the sets left (the POST and the coach's completion read the list as is).
  const removeSet = (exIdx: number, setIdx: number, removed: () => void) => {
    const target = sessionExercises[exIdx]?.sets[setIdx];
    if (!target) return;
    const drop = () => {
      // The set ticked last: its rest stops, as an untick does.
      const latest = Math.max(0, ...sessionExercises.flatMap((e) => e.sets.map((s) => (s.completed ? s.doneOrder ?? 0 : 0))));
      if (target.completed && (target.doneOrder ?? 0) === latest && restActive) {
        if (restIntervalRef.current) clearInterval(restIntervalRef.current);
        restIntervalRef.current = null;
        setRestActive(false);
      }
      setSessionExercises((prev) => withoutLone(prev.map((e, i) => (i === exIdx ? withoutSet(e, setIdx) : e))));
      removed();
    };
    if (!target.completed) {
      drop();
      return;
    }
    Alert.alert(`Remove set ${roundOf(sessionExercises[exIdx], setIdx) + 1}?`, 'This logged set will be removed from this workout.', [
      { text: 'Keep', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: drop },
    ]);
  };

  const openExerciseDetail = (exercise: SessionExercise) => {
    // W-5 fix: prefer the catalog id when the upstream routine carries it
    // (coach-assigned workouts always do). A saved routine's exercises have
    // only the phone's fallback id (routine:...), which the catalog cannot
    // resolve, so they open by the name instead: our own list's id for it,
    // else its slug (catalogKey).
    const idOrSlug = catalogKey(exercise.exerciseId, exercise.exerciseName);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (navigation as any).navigate('ExerciseDetail', {
      idOrSlug,
    });
  };

  const openAddExercise = async (index: number | null = null, muscle = 'All', swapped: typeof swappedRef.current = null) => {
    swappedRef.current = swapped;
    setSwapIndex(index);
    setShowAddModal(true);
    setSearchQuery('');
    setSelectedMuscle(muscle);
    try {
      const all = await getAllExercises();
      setAllExercises(all);
      setFilteredExercises(muscle === 'All' ? all : pickExercises(all, '', muscle));
    } catch {
      setShowAddModal(false);
      // FU-WORKLOG2-126: a failed Swap used to say "try Add Exercise again".
      Alert.alert('Exercise list unavailable', `The exercise list did not load. Keep this workout open and try ${index === null ? 'Add exercise' : 'Swap'} again.`);
    }
  };

  const filterExercises = (query: string, muscle: string) => setFilteredExercises(pickExercises(allExercises, query, muscle));

  const handleSearchChange = (query: string) => {
    setSearchQuery(query);
    filterExercises(query, selectedMuscle);
  };

  const handleMuscleFilter = (muscle: string) => {
    setSelectedMuscle(muscle);
    filterExercises(searchQuery, muscle);
  };

  const addExerciseToSession = (exercise: Exercise) => {
    setSessionExercises((prev) => swapIndex === null
      ? addExercise(prev, exercise, defaultSessionExercises)
      : swapExercise(prev, swapIndex, exercise, defaultSessionExercises, free));
    setShowAddModal(false);
    setSwapIndex(null);
    // Behind the sets that were done with the old one, else in its place; by the id it has there, as one the coach planned keeps the plan's.
    if (swapIndex !== null) {
      const at = swapIndex + Number(sessionExercises[swapIndex].sets.some((s) => s.completed));
      swappedRef.current?.(at, swapExercise(sessionExercises, swapIndex, exercise, defaultSessionExercises, free)[at].exerciseId);
    }
  };

  const requestSwap = (index: number, muscle?: string, swapped?: (exercise: number, id: string) => void) => {
    const exercise = sessionExercises[index];
    if (!exercise.sets.some((s) => s.completed)) {
      void openAddExercise(index, muscle, swapped);
      return;
    }
    Alert.alert('Swap remaining sets?', `Logged sets stay under ${exercise.exerciseName}. The replacement starts with unlogged sets.`, [
      { text: 'Keep exercise', style: 'cancel' },
      { text: 'Choose replacement', onPress: () => { void openAddExercise(index, muscle, swapped); } },
    ]);
  };

  // Every end of a workout that is done leads to Train's first page: the page it was started from may lie under this one,
  // and it says Start workout (BACK-TO-ORIGIN-M). Leave and Save for later go back to that page; not after a refusal, and
  // not when Start was tapped elsewhere: a workout started from another tab opens over whatever page stands there.
  const toTrain = () => navigation.dispatch(StackActions.popTo('WorkoutMain'));
  const overAnother = () => {
    const pages = navigation.getState?.()?.routes ?? [];
    const below = pages[pages.findIndex((r) => r.key === route.key) - 1];
    return below?.name === 'WorkoutAssignmentDetail' && (below.params as { assignmentId?: string }).assignmentId !== askedForRef.current;
  };
  const openSummary = () => {
    setSummaryMinutes(Math.round(timer / 60));
    // FIX-974R1 (LS-974R1 C2): a rest still running ends here, so no rest-over buzz or alert comes under the summary.
    endRest();
    setSummaryOpen(true);
  };
  const finishWorkout = (confirmed = false, rating?: CoachRating) => {
    if (saving) return;
    const completedSets = sessionExercises.reduce((sum, ex) => sum + ex.sets.filter((s) => s.completed).length, 0);
    if (completedSets === 0) {
      Alert.alert('No sets completed', 'Complete at least one set before finishing.');
      return;
    }
    // C5: Finish workout and "Finish and log" open the summary; only its Send (with `rating`) saves.
    if (summaryFirst && !rating) {
      openSummary();
      return;
    }
    const recordLines = summary.records.map((r) => `Recent best: ${r.name} · ${r.weight} lb`).join('\n');
    const finishMessage = `${completedSets} sets completed · ${summary.exercises} exercises · ${summary.volume.toLocaleString()} lb volume${recordLines ? `\n${recordLines}\nCompared with the last 50 saved workouts.` : ''}${completedSets < sessionExercises.reduce((n, ex) => n + ex.sets.length, 0) ? '\nUnfinished sets will not be saved.' : ''}`;
    const finishButtons: AlertButton[] = [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Finish',
        // Offline-first write (audit fix H-5: comments were left
        // describing the deleted WatermelonDB stack — current
        // implementation is built on expo-sqlite via src/offline,
        // see docs/offline-architecture.md):
        //   1. Queue the whole workout (the exact POST body) as one
        //      row in the local expo-sqlite store, keyed by session.
        //   2. Attempt the server POST via createWorkout.mutate
        //      (network-optional).
        //   3. If the network call succeeds the row is marked 'synced'.
        //   4. With no answer the row stays 'pending', the client is
        //      told it is saved, and the sync engine sends it (and any
        //      coach assignment completion) on reconnect / foreground.
        onPress: async () => {
          // Suppress the debounced persistence write that would
          // otherwise race the post-durable-write clear() and re-create
          // the entry. Also null the pending payload ref so the
          // background-flush path can't write between this tap and the
          // clear completing.
          finishingRef.current = true;
          cancelRestAlert();
          setSaving(true);
          // SIGNOUT-LIMIT-M: a request goes out under the sign-in of its moment, and Finish may have waited on the phone's
          // database since the tap. A name that cannot be read for a moment is nobody else, as long as nobody signed out.
          const tappedIn = authEpoch();
          const stillSignedIn = () => {
            const now = readUserCacheSync()?.id;
            return !userId || (now ? now === userId : authEpoch() === tappedIn);
          };
          if (persistDebounceRef.current) {
            clearTimeout(persistDebounceRef.current);
            persistDebounceRef.current = null;
          }
          pendingPersistPayloadRef.current = null;
          if (timerRef.current) clearInterval(timerRef.current);
          const durationMinutes = rating && summaryMinutes != null ? summaryMinutes : Math.round(timer / 60);
          const completedExercises = byRow(sessionExercises, defaultSessionExercises).filter((e) =>
            e.sets.some((s) => s.completed),
          );

          // R18: do NOT clear the recovery session before a durable
          // replacement save has completed. We clear only after the
          // local SQLite write loop finishes successfully (first
          // durable checkpoint) — or, if local writes failed, after
          // the server mutation succeeds.
          let localWriteSucceeded = false;

          // R11 D-002 / R15 F1: shared diagnostic context for every
          // completion-path logger call. In a mixed coach/client app a
          // durability failure is useless without route + acting role + the
          // keys needed to segment it. The canonical base (route, userRole,
          // userKey, assignmentId, justCompletedId) is built via the shared
          // `buildCompletionLogBase` so the producer and the WorkoutScreen
          // consumer log an identically-shaped payload. `justCompletedId` is
          // the durable server id of the workout the producer is about to
          // hand off — it is the same value the §2.8 one-shot latches on, so
          // it is supplied per-call once the server mutation resolves. Before
          // that point (e.g. the pre-server local-write failure) it is not yet
          // knowable and is logged as the string 'unknown' rather than
          // undefined/null. `extraContext` carries the producer-only diagnostic
          // fields; `sessionId` is the local session_name correlation key
          // (= routineName). `checkpoint` is set by each call site to name
          // which durable checkpoint failed.
          const completionLogBaseCtx = {
            route: 'ActiveWorkout' as const,
            userRole: currentUser?.role ?? 'unknown',
            userKey: userId || undefined,
            assignmentId: assignmentId ?? undefined,
          };
          const completionLogExtra = {
            userId: userId || undefined,
            routineName: routineName ?? undefined,
            sessionId: routineName ?? undefined,
            completedSetCount: completedSets,
          };

          // The exact POST /workouts body. Queued on the phone first (one row
          // for the whole workout) and sent as-is, now or by the background
          // sync once there is signal.
          const saveDay = workoutSaveDay(sessionStartMsRef.current, logDay);
          const savedName = free ? freeName(routineName, sessionExercises, saveDay) : routineName;
          const workoutPayload = {
            // The server keeps a calendar date (@db.Date): the client's own
            // local day the workout began, so finishing after midnight keeps
            // the start day (the shared rule in utils/workout/workoutDay); or
            // the missed day she logs it for (MISSED-DAY-LOG-M).
            date: saveDay,
            workout_name: savedName || 'Workout',
            workout_type: 'strength',
            duration_minutes: durationMinutes,
            notes: workoutNotes,
            // TIMED-SETS-M: each exercise from the assignment names its plan row.
            exercises: completedExercises.map((e) => completedExercisePayload(e, assignmentId ?? undefined)),
          };
          // Coach assignment completion: every exercise and set, also what was assigned and not done (LINE-MENU-M).
          const completionPayload = {
            exercises: assignedWork(sessionExercises, defaultSessionExercises),
          };
          if (assignmentId) {
            idempotencyKeyRef.current = assignmentIdempotencyKey(idempotencyKeyRef.current);
          }
          if (!queueKeyRef.current) {
            queueKeyRef.current = `${userId || 'local'}:${sessionStartMsRef.current}`;
          }
          const queueKey = queueKeyRef.current;
          let queued = false;
          refusedParkedRef.current = false;

          try {
            const result = await queueWorkout({
              clientKey: queueKey,
              payload: workoutPayload,
              userId: userId || null,
              sessionName: savedName,
              durationMinutes,
              assignment: assignmentId
                ? {
                    assignmentId,
                    input: {
                      completion_payload: completionPayload,
                      idempotency_key: idempotencyKeyRef.current,
                      started_at: sessionStartTimeRef.current.toISOString(),
                      // C5: How hard and the note, only when given (the server writes them on this first completion only).
                      ...rating,
                    },
                  }
                : null,
            });
            if (result.alreadySynced) {
              // This session already reached the server (saved earlier, or
              // sent by the background sync after a failed Finish). Never
              // POST it a second time; changed sets or notes were queued as
              // an update to it, which the sync sends now.
              triggerSync().catch(() => undefined);
              if (userId) await clearActiveWorkoutSession(userId);
              setSaving(false);
              toTrain();
              return;
            }
            queued = true;
            localWriteSucceeded = true;
            // R18: local SQLite write is the first durable checkpoint.
            // Now that at least one durable replacement save has
            // completed, it's safe to clear the recovery session.
            if (userId) await clearActiveWorkoutSession(userId);
          } catch (localErr) {
            // Non-fatal: still attempt the server call below. Recovery
            // session is intentionally NOT cleared here — it will be
            // cleared on server onSuccess as a fallback durable
            // checkpoint, or preserved on onError for retry. Surfaced through
            // the shared structured logger (not a raw dev-only console call)
            // so a persistently failing local durable write is diagnosable
            // rather than swallowed, matching the surrounding completion-path
            // catches.
            logger.warn('mwb.completion.local-write', {
              ...buildCompletionLogBase({
                ...completionLogBaseCtx,
                // Pre-server-write failure: the durable server id does not
                // exist yet, so the latch id is genuinely unknowable here.
                justCompletedId: 'unknown',
              }),
              ...completionLogExtra,
              checkpoint: 'local-sqlite-write',
              error: normalizeError(localErr),
            });
          }

          // No wait between this look and the request below. A queued workout stays on the phone, for its own person.
          if (!stillSignedIn()) {
            if (queued) releaseQueuedWorkout(queueKey, new Error('its person is not signed in')).catch(() => undefined);
            setSaving(false);
            return;
          }

          // Analytics gets the event name only, never workout values.
          track('workout_logged');

          // Refresh the "From your coach" card and the assignment detail so a
          // finished workout stops being offered again.
          const refreshAssignments = () => {
            queryClient?.invalidateQueries({ queryKey: ['assignments'] }).catch(() => undefined);
          };

          // Attempt the server save now. Without signal the queued row is
          // sent by the sync engine on the next reconnect / foreground.
          createWorkout.mutate(
            workoutPayload,
            {
              onSuccess: (data: unknown) => {
                if (timerRef.current) clearInterval(timerRef.current);
                // Resolve the durable server id up-front: it is both the
                // §2.8 one-shot latch payload and the `justCompletedId` every
                // post-write completion warn site must carry, so it has to be
                // in scope before the first warn below. Correlate by
                // `session_name` (= routineName, which both write paths share).
                const d = (data ?? {}) as { id?: string; workout?: { id?: string } };
                const serverId = String(d?.id ?? d?.workout?.id ?? '');
                // When the server returned no usable id the workout is durable
                // but un-keyable; log 'unknown' rather than an empty string so
                // the latch id is never blank.
                const justCompletedId = serverId || 'unknown';
                // R18 fallback: if the local SQLite write failed above,
                // the recovery session was not cleared yet. The server
                // mutation just succeeded — it's now durable on the
                // server, so clear the recovery session here.
                if (!localWriteSucceeded && userId) {
                  clearActiveWorkoutSession(userId).catch((error: unknown) => {
                    // Best-effort: the server save already succeeded, so the
                    // workout is durable; failing to clear the local recovery
                    // session is non-fatal (it reconciles on next pull). Still
                    // surfaced for diagnosis rather than swallowed silently.
                    logger.warn('mwb.completion.clear-recovery-session', {
                      ...buildCompletionLogBase({ ...completionLogBaseCtx, justCompletedId }),
                      ...completionLogExtra,
                      checkpoint: 'clear-recovery-session',
                      serverId: serverId || undefined,
                      error: normalizeError(error),
                    });
                  });
                }
                // DES-R-127: the finish moment is one success haptic.
                HapticService.success();
                // Psych Report #4: Analytics — workout_logged
                track(AnalyticsEvents.WORKOUT_COMPLETED);
                // The queued copy of this workout is now on the server: mark it
                // sent so the background sync never posts it a second time.
                // The engine then sends the coach-assignment completion and
                // keeps it queued until the server answers it.
                if (queued) {
                  Promise.resolve()
                    .then(() => settleQueuedWorkout(queueKey, serverId))
                    .then((assignmentAnswered) => {
                      if (assignmentAnswered) refreshAssignments();
                    })
                    .catch((error: unknown) => {
                      logger.warn('mwb.completion.mark-session-synced', {
                        ...buildCompletionLogBase({ ...completionLogBaseCtx, justCompletedId }),
                        ...completionLogExtra,
                        checkpoint: 'mark-session-synced',
                        serverId: serverId || undefined,
                        error: normalizeError(error),
                      });
                    });
                }
                // Trigger sync so the newly created server record is
                // pulled back. Pending rows have been marked above so this
                // is now a one-way pull.
                triggerSync().catch((error: unknown) => {
                  // Non-fatal: the server record exists; the next sync cycle
                  // will pull it. Surfaced for diagnosis.
                  logger.warn('mwb.completion.trigger-sync', {
                    ...buildCompletionLogBase({ ...completionLogBaseCtx, justCompletedId }),
                    ...completionLogExtra,
                    checkpoint: 'trigger-sync',
                    serverId: serverId || undefined,
                    error: normalizeError(error),
                  });
                });

                // If this workout is linked to a coach assignment and the phone
                // could not queue it (settleQueuedWorkout sends a queued one),
                // call the assignment completion endpoint with the full
                // exercise/set payload. Non-fatal — the workout is already saved.
                if (assignmentId && !queued && stillSignedIn()) {
                  workoutBuilderApi.completeMyAssignment(assignmentId, {
                    completion_payload: completionPayload,
                    idempotency_key: idempotencyKeyRef.current,
                    started_at: sessionStartTimeRef.current.toISOString(),
                    ...rating,
                  }).then(refreshAssignments).catch((error: unknown) => {
                    // Non-fatal: generic workout already saved above.
                    logger.warn('mwb.completion.assignment-sync', {
                      ...buildCompletionLogBase({ ...completionLogBaseCtx, justCompletedId }),
                      ...completionLogExtra,
                      checkpoint: 'assignment-sync',
                      serverId: serverId || undefined,
                      error: normalizeError(error),
                    });
                  });
                }

                // §2.8 one-shot completion signal: returning to WorkoutMain with
                // `justCompletedId` set to the DURABLE server id of the workout
                // just saved tells WorkoutScreen this is a REAL just-finished
                // workout (not a historical session) so Roman's "Workout
                // complete." line renders exactly once. popTo returns to the
                // Train root already in the stack (navigate would push a second
                // WorkoutMain over this screen, TRAIN-ROOT-RETURN). Keying on the concrete
                // id (not a boolean) lets WorkoutScreen latch "already seen this
                // workout" durably, so a re-delivered param cannot re-fire the
                // celebration (P1-C-01). When the server did not return a usable
                // id we navigate WITHOUT the signal rather than fabricate one —
                // an un-keyable completion is not eligible for the one-shot.
                //
                // R11 D-001: this is the PRODUCER half of the P3 completion
                // signal and must be gated by the same master flag as the
                // consumer. With `romanChat` off there is no `justCompletedId`
                // param, so no Roman signal is ever emitted, mirrored, latched,
                // or cleared while the feature is disabled.
                if (featureFlags.romanChat && serverId) {
                  navigation.dispatch(StackActions.popTo('WorkoutMain', { justCompletedId: serverId }));
                } else {
                  toTrain();
                }
              },
              onError: (err) => {
                setSaving(false);
                const status = (err as { response?: { status?: number } } | null)?.response?.status;
                const noAnswer = typeof status !== 'number' || status >= 500;
                if (queued && noAnswer) {
                  // No signal (or the server did not answer): the whole
                  // workout is already stored on the phone and the sync
                  // engine sends it, with the coach assignment, once the
                  // phone is back online. Nothing for the client to redo.
                  Promise.resolve()
                    .then(() => releaseQueuedWorkout(queueKey, err))
                    .catch(() => undefined);
                  // C5: from the summary the page stays and draws the not-sent card (C2_error; its haptic is error).
                  if (rating) {
                    HapticService.error();
                    setNotSent(true);
                    return;
                  }
                  HapticService.success();
                  toTrain();
                  Alert.alert(
                    'Saved on this phone',
                    'No connection right now. The workout will be sent to your coach automatically once the phone is back online.',
                  );
                  return;
                }
                if (queued) {
                  // The engine parks a refused body and keeps one to try later
                  // queued. Tapping Finish again re-queues the same row.
                  Promise.resolve()
                    .then(() => releaseQueuedWorkout(queueKey, err))
                    .catch(() => undefined);
                }
                // Phase 11 / Track 3: error haptic on failed API action
                HapticService.error();
                // The Finish path cleared the persisted session and disabled
                // future writes by setting finishingRef. If the server save
                // fails the user is told to retry, but without resetting
                // these the next attempt has no recovery state — a force-
                // kill during the retry alert would lose the workout. Flip
                // persistence back on and re-save the current state so the
                // session is recoverable. See audit #4 / R7 / R18.
                finishingRef.current = false;
                if (userId) {
                  saveActiveWorkoutSession(userId, {
                    startedAtMs: sessionStartMsRef.current,
                    pausedMs: pausedMsRef.current,
                    routineName,
                    exercisesJson,
                    assignmentId,
                    ...(logDay ? { logDay } : {}),
                    idempotencyKey: idempotencyKeyRef.current,
                    sessionExercises,
                    workoutNotes,
                    ...lastPage(effort, coachNote),
                  }).catch((error: unknown) => {
                    // Best-effort re-save so the session stays recoverable after
                    // a failed server save. Surfaced for diagnosis.
                    logger.warn('mwb.completion.resave-on-error', {
                      ...buildCompletionLogBase({
                        ...completionLogBaseCtx,
                        // The server save failed, so no durable id was minted;
                        // the latch id is unknowable on this path.
                        justCompletedId: 'unknown',
                      }),
                      ...completionLogExtra,
                      checkpoint: 'resave-on-error',
                      error: normalizeError(error),
                    });
                  });
                }
                // API failed (offline). Records are already persisted locally as
                // 'pending' and will sync on reconnect. Stay on this screen and
                // surface a 'Save failed' alert so the user can retry the finish;
                // we do NOT navigate away here.
                const reason = (err as { response?: unknown } | null)?.response
                  ? errorMessage(err, 'The server did not accept the workout.')
                  : 'No connection.';
                // C5: a refusal (or no local copy) goes back to the logger, where "tap Finish again" is true.
                if (rating) setSummaryOpen(false);
                // WORKOUT-REFUSAL-M (Style 2): a coded refusal says what the server said and its next step.
                const refusal = refusalOf(err);
                if (refusal) {
                  // ALM-D8: parked with its reason (the engine keeps it with the queued row), so she may now leave.
                  refusedParkedRef.current = queued;
                  Alert.alert(REFUSAL_COPY.title, refusalLines(refusal, REFUSAL_COPY).join('\n\n'));
                  return;
                }
                // LINE-DONE-M: on the "Line by line" pages Done leads back to the last page once every set is done; with
                // sets left it marks the next one, and the way back is Finish workout behind the dots.
                const button = !LINE_PAGES || free ? 'Finish' : nextSet(sessionExercises) ? lineWords.finish : lineWords.done;
                Alert.alert(
                  'Workout not saved yet',
                  `${reason.replace(/\.?$/, '.')} The sets stay on this screen. Check the connection, then tap ${button} again.`,
                );
              },
            },
          );
        },
      },
    ];
    // TRAIN-GATE-128: "Finish and log" on the leave question already confirmed.
    if (confirmed) {
      void finishButtons[1].onPress?.();
      return;
    }
    Alert.alert('Finish workout?', finishMessage, finishButtons);
  };

  // TRAIN-GATE-128 (owner 15:03 10-07): leaving a live workout never deletes
  // it. With sets logged, the client is asked to log the workout or keep
  // training. With nothing entered (no ticked set, no notes, no edits) there
  // is nothing to save: leaving the screen releases the empty session; a
  // draft with notes or edits is kept for the next open; a tab switch keeps
  // it open.
  const releaseEmptySession = async () => {
      // Nothing was logged in this session, so there is nothing to keep:
      // drop the empty persisted copy so the next workout opens clean.
      //
      // We set finishingRef synchronously so any concurrent effect
      // tick (debounce fire, AppState background flush) bails out,
      // then await the clear so the next mount cannot race a still-
      // in-flight removeItem and read the just-deleted entry back.
      finishingRef.current = true;
      cancelRestAlert();
      if (persistDebounceRef.current) {
        clearTimeout(persistDebounceRef.current);
        persistDebounceRef.current = null;
      }
      pendingPersistPayloadRef.current = null;
      try {
        if (userId) await clearActiveWorkoutSession(userId);
      } catch (error) {
        // Best-effort — if clearing fails the next mount reopens the empty
        // session, which is harmless. Surfaced for diagnosis
        // rather than swallowed (R69) so a persistent clear failure is
        // visible instead of silent.
        logger.warn('mwb.activeWorkout.cancel-clear', {
          ...buildCompletionLogBase({
            route: 'ActiveWorkout',
            userRole: currentUser?.role,
            userKey: userId || undefined,
            // No completion id exists on an explicit-cancel clear path; use the documented sentinel.
            justCompletedId: 'unknown',
          }),
          checkpoint: 'cancel-clear',
          error: normalizeError(error),
        });
      }
      if (timerRef.current) clearInterval(timerRef.current);
  };

  // The question is answered: closing the logger fires beforeRemove, which would ask again. The mark holds for this one
  // call only, so a logger that did not close asks at the next Back.
  const answeredRef = useRef(false);
  const answered = (way: () => void) => {
    answeredRef.current = true;
    way();
    answeredRef.current = false;
  };
  // LOGGER-WEEK-ONE-M: a client who must stop now and go on later. The workout is written now with this moment, where its
  // clock stops (finishingRef stays off: it would stop the saving), and the logger closes and its rest with it. An open
  // logger would ask again on every tab. Resume or Start brings the workout back.
  const saveForLater = (way: () => void) => {
    const payload = pendingPersistPayloadRef.current;
    if (payload) pendingPersistPayloadRef.current = { ...payload, savedForLaterAtMs: Date.now() };
    flushPendingPersist();
    answered(way);
  };
  // `go`: the way the client took, back or to another tab. A tab press keeps the logger open; only Leave after a refusal
  // (ALM-D8) and Save for later close it first (`close`), with an exercise page that is open over it.
  const askBeforeLeaving = (go: () => void, fromTab = false) => {
    const close = () => {
      answered(toTrain);
      if (fromTab) go();
    };
    const leave = () => (!fromTab && overAnother() ? close() : go());
    if (finishingRef.current) {
      leave();
      return;
    }
    const logged = sessionExercises.reduce((sum, ex) => sum + ex.sets.filter((s) => s.completed).length, 0);
    if (logged === 0) {
      // m#521 Sol B: notes, edited sets or added exercises are the client's
      // work before the first ticked set; only a session exactly as it opened
      // is released. Anything else is written now and reopens next time.
      const untouched =
        !workoutNotes.trim() && JSON.stringify(sessionExercises) === JSON.stringify(defaultSessionExercises);
      if (fromTab || !untouched) {
        flushPendingPersist();
        leave();
        return;
      }
      void releaseEmptySession().then(leave);
      return;
    }
    const unfinished = sessionExercises.reduce((n, ex) => n + ex.sets.length, 0) > logged;
    const soFar = `${logged} ${logged === 1 ? 'set' : 'sets'} logged so far.`;
    // LINE-FRAME-M: asked over the last page, "Finish and log" sends as its button does, and "Keep training" goes back to the sets.
    const overLast = LINE_PAGES && summaryOpen;
    const finish = () => (overLast ? sendFromSummary(false) : finishWorkout(true));
    const keep: AlertButton = { text: 'Keep training', style: 'cancel', ...(overLast ? { onPress: () => setSummaryOpen(false) } : {}) };
    if (!refusedParkedRef.current) {
      Alert.alert(
        'Log this workout?',
        `${soFar} Save for later to pick up where you left off, or finish now.${unfinished ? ' Finishing leaves out the sets you have not done.' : ''}`,
        [
          keep,
          { text: 'Save for later', onPress: () => saveForLater(fromTab ? close : leave) }, // from a tab press that tab then opens
          { text: 'Finish and log', onPress: finish },
        ],
      );
      return;
    }
    Alert.alert(
      'Log this workout?',
      `${soFar} Finish to save ${logged === 1 ? 'it' : 'them'}, or keep training.${unfinished ? ' Unfinished sets will not be saved.' : ''}`,
      [
        keep,
        { text: 'Finish and log', onPress: finish },
        // ALM-D8 (OPERATOR RULING 7209272454): after a coded refusal parked on this phone, Leave closes the logger and
        // ends the live session (its saved copy, timers and writes, as for an empty one); nothing is sent and the parked
        // workout stays for the Train tab's card. An Android alert shows three answers at most, so Save for later is not here.
        { text: REFUSAL_COPY.leave, onPress: () => void releaseEmptySession().then(close) },
      ],
    );
  };
  const askBeforeLeavingRef = useRef(askBeforeLeaving);
  askBeforeLeavingRef.current = askBeforeLeaving;

  // Back button, back gesture and any in-app navigation that removes this
  // screen ask first; the Finish paths set finishingRef and pass through.
  useEffect(
    () =>
      navigation.addListener('beforeRemove', (e) => {
        if (finishingRef.current || answeredRef.current) return;
        e.preventDefault();
        // C5: back from the summary (Android back) is back to the logger, nothing saved.
        if (summaryOpenRef.current) {
          setSummaryOpen(false);
          return;
        }
        askBeforeLeavingRef.current(() => navigation.dispatch(e.data.action));
      }),
    [navigation],
  );
  // A press on another tab asks the same question (ClientNavigator).
  useEffect(() => setWorkoutLeaveGuard((go) => askBeforeLeavingRef.current(go, true)), []);

  // FIX-974R1 (LS-974R1 B1): the summary is the whole screen (C2_summary_*); ClientNavigator hides the tab bar while
  // this route says summary (navigation/workoutSummaryTabBar).
  const summaryParamRef = useRef((route.params as { summary?: boolean }).summary === true);
  useEffect(() => {
    if (summaryParamRef.current === summaryOpen) return;
    summaryParamRef.current = summaryOpen;
    navigation.setParams({ summary: summaryOpen });
  }, [summaryOpen, navigation]);

  // FIX-974R1 (LS-974R1 B2): on the not-sent page the sync engine may send the queued workout and its completion (the
  // signal is back). Once the row is sent with no completion left to send, the page leaves as a sent workout does.
  useEffect(() => {
    if (!notSent) return undefined;
    const key = queueKeyRef.current;
    let active = true;
    const onSynced = () => {
      void (async () => {
        try {
          const db = await getDatabase();
          const row = await db.getFirstAsync<{ sync_status: string; assignment_json: string | null }>(
            'SELECT sync_status, assignment_json FROM workout_logs WHERE client_key = ? LIMIT 1',
            [key],
          );
          if (!active || row?.sync_status !== 'synced' || row.assignment_json != null) return;
          active = false;
          finishingRef.current = true;
          setNotSent(false);
          setSentByPhone(true);
          HapticService.success();
          navigation.dispatch(StackActions.popTo('WorkoutMain')); // as toTrain
        } catch (error) {
          logger.warn('workout.summary.sent-by-phone', { error: normalizeError(error) });
        }
      })();
    };
    workoutSyncEvents.on('synced', onSynced);
    return () => {
      active = false;
      workoutSyncEvents.off('synced', onSynced);
    };
  }, [notSent, navigation]);

  // FIX-974R1 (LO-974R1 C3): Android back while Send is saving does nothing; the save's answer leaves or comes back.
  const summaryBusy = summaryOpen && (saving || sentByPhone);
  useEffect(() => {
    if (!summaryBusy) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => sub.remove();
  }, [summaryBusy]);

  const totalSets = sessionExercises.reduce((sum, ex) => sum + ex.sets.length, 0);
  const completedSets = sessionExercises.reduce((sum, ex) => sum + ex.sets.filter((s) => s.completed).length, 0);

  // §2.9 the set the client marked done last (highest doneOrder, wherever it
  // sits in the list, so going back to an earlier exercise reads that set; sets
  // saved without an order keep list order). Drives Roman's readback with the
  // real logged weight/reps. A set with a zero weight (e.g. bodyweight) is still
  // a valid readback, so the only gate is `completed`.
  // LS-928 B3: with the exercise it belongs to, so a timed or body-weight set
  // is read back in its own words.
  const lastCompleted: { set: SessionSet; exercise: SessionExercise } | null = (() => {
    let found: { set: SessionSet; exercise: SessionExercise } | null = null;
    for (const ex of sessionExercises) {
      for (const s of ex.sets) {
        if (s.completed && (!found || (s.doneOrder ?? 0) >= (found.set.doneOrder ?? 0))) found = { set: s, exercise: ex };
      }
    }
    return found;
  })();
  const lastCompletedSet = lastCompleted?.set ?? null;

  // REDO-LIVE-133: the rest timer sits in the pinned footer above Finish, so it
  // never covers a set row. Its handlers are unchanged (#474 rest alert).
  const addRest = () => { restEndsAtRef.current += 30_000; restTotalRef.current += 30; cancelRestAlert(); refreshRest(); };
  const restRow = restActive ? (
    <RestBand
      time={formatTime(restSeconds)}
      left={Math.min(1, restSeconds / restTotalRef.current)}
      onAdd={addRest}
      onSkip={endRest}
    />
  ) : null;

  // C1 v2: the block in progress is the first one with a set still to do.
  const blocks = sessionBlocks(sessionExercises);
  const upNext = nextSet(sessionExercises);
  // The exercise holding the set ticked last stays open (its numbers and Add set stay at hand) until a set
  // in another exercise is ticked; then a done exercise folds to its header.
  const lastTicked = sessionExercises.reduce<{ at: number; order: number }>((best, exercise, at) => {
    const order = Math.max(0, ...exercise.sets.map((set) => (set.completed ? set.doneOrder ?? 0 : 0)));
    return order > best.order ? { at, order } : best;
  }, { at: -1, order: 0 }).at;

  // The header's block line: the block in progress, else the last block.
  const blockCount = blocks.length;
  const heroBlock = upNext?.block ?? blockCount - 1;

  const moveInSession = (index: number, direction: -1 | 1) => setSessionExercises((prev) => moveExercise(prev, index, direction));
  const skipExercise = (index: number, on: boolean) => change((prev) => prev.map((e, i) => (i === index ? { ...e, skipped: on || undefined } : e)));
  const changeNotes = (index: number, notes: string) => setSessionExercises((prev) => prev.map((e, i) => i === index ? { ...e, notes } : e));
  const changeRest = (block: number[], restSec: number) =>
    setSessionExercises((prev) => prev.map((e, i) => (block.includes(i) ? { ...e, restSec, ownRestSec: undefined } : e)));

  // C5: Send runs main's Finish body once (a second tap before it starts does nothing); Try again resends the same.
  const sendFromSummary = (again: boolean) => {
    if (sendTapRef.current || saving) return;
    sendTapRef.current = true;
    // Without a coach the "Line by line" page shows no answer and no words for one, so none go out.
    if (!again) sentRatingRef.current = LINE_PAGES && romanLocked ? {} : coachRatingInput(effort, coachNote);
    setNotSent(false);
    finishWorkout(true, sentRatingRef.current);
  };
  const picker = (
    <ExercisePicker
      open={showAddModal} swapping={swapIndex !== null} onClose={() => setShowAddModal(false)} onPick={addExerciseToSession}
      searchQuery={searchQuery} selectedMuscle={selectedMuscle} filteredExercises={filteredExercises}
      onSearch={handleSearchChange} onMuscle={handleMuscleFilter} colors={colors} styles={styles}
    />
  );
  if (LINE_PAGES) {
    // The coach's sets that were taken out count here too, as in what Finish saves.
    const { done: completedSets, sets: totalSets } = countedSets(assignedWork(sessionExercises, defaultSessionExercises));
    const nameOfFree = freeName(routineName, sessionExercises, workoutSaveDay(sessionStartMsRef.current, logDay));
    const engine: LineEngine = {
      // As today's page (summaryFirst): without a coach nothing speaks of one. The day is still marked done.
      assignmentId: romanLocked ? undefined : assignmentId, past: !!logDay,
      free: free ? {
        add: (picked, at) => setSessionExercises((prev) => [...prev.slice(0, at), ...picked.map(freeSessionExercise), ...prev.slice(at)]),
        given: givenName(routineName), name: nameOfFree, rename: (name) => setOwn((was) => ({ ...was, routineName: name })),
        saveRoutine: () => workoutApi.createRoutine(routineFrom(nameOfFree, sessionExercises)).then(() => {
          queryClient?.invalidateQueries({ queryKey: ['routines'] }).catch(() => undefined);
          return true;
        }, (error: unknown) => {
          logger.warn('workout.free.save-routine', { error: normalizeError(error) });
          return false;
        }),
      } : undefined,
      ready: hydrated, name: routineName, exercises: sessionExercises, blocks, history, historyState, bodyWeight,
      totals: { done: completedSets, sets: free ? completedSets : totalSets }, clock: formatTime(timer), minutes: summaryMinutes ?? Math.round(timer / 60),
      rest: { on: restActive, seconds: restSeconds, total: restTotalRef.current, add: addRest, end: endRest },
      finished: {
        open: summaryOpen, status: notSent ? 'notSent' : saving || sentByPhone ? 'sending' : 'open', records: summary.records,
        effort, note: coachNote, setEffort, setNote: setCoachNote, close: () => { if (!summaryBusy && !notSent) setSummaryOpen(false); },
      },
      notes: workoutNotes, setNotes: setWorkoutNotes, needsWeight: (at) => needsWeight(sessionExercises[at]),
      enter: updateSet, toggle: toggleSetComplete, addSet, removeSet, remove: removeExercise, skip: skipExercise, move: moveInSession,
      swap: requestSwap, add: () => { void openAddExercise(); }, setNote: changeNotes,
      setRest: (at, restSec) => changeRest(blocks.find((block) => block.includes(at)) ?? [at], restSec),
      howTo: (at) => openExerciseDetail(sessionExercises[at]),
      finish: () => finishWorkout(), send: () => sendFromSummary(false), again: () => sendFromSummary(true),
      leave: () => {
        if (summaryBusy) return;
        if (notSent) toTrain();
        else askBeforeLeaving(() => navigation.goBack());
      },
      saveForLater: () => saveForLater(() => (overAnother() ? toTrain() : navigation.goBack())),
      inFront: () => navigation.isFocused(),
    };
    return <><LineWorkout key={openedRef.current} engine={engine} />{picker}</>;
  }
  if (summaryOpen && assignmentId) {
    return (
      <WorkoutFinishSummary
        summary={summary} styles={styles} historyState={historyState} elapsed={formatTime(timer)}
        c5={{
          assignmentId, today: getTodayString(), minutes: summaryMinutes ?? Math.round(timer / 60), sets: summary.sets, volume: summary.volume,
          unfinished: completedSets < totalSets,
          lines: whatMoved(sessionExercises, history, summary.records, bodyWeight),
          effort, note: coachNote, onEffort: setEffort, onNote: setCoachNote,
          status: notSent ? 'notSent' : saving || sentByPhone ? 'sending' : 'open',
          // LO-974R1 B1: today's segment and day draw in on a Send that is on its way or sent; not sent keeps the read.
          sentKey: saving || sentByPhone ? queueKeyRef.current || null : null,
          onSend: () => sendFromSummary(false), onTryAgain: () => sendFromSummary(true),
          // Not sent: leaving goes where main's "Saved on this phone" went; else back to the logger.
          onBack: () => {
            if (summaryBusy) return; // LO-974R1 C3: not while Send is saving.
            if (notSent) toTrain();
            else setSummaryOpen(false);
          },
        }}
      />
    );
  }

  return (
    <>
    <Screen
      edges={['top']}
      keyboardAware={false}
      scrollClearsKeyboard
      contentStyle={styles.screenContent}
      testID="active-workout"
      header={
        <WorkoutBar
          onBack={() => askBeforeLeaving(() => navigation.goBack())}
          backLabel="Leave workout"
          trailing={
            <Text style={styles.timerText} accessibilityLabel={`Workout time ${formatTime(timer)}`}>
              {formatTime(timer)}
            </Text>
          }
        />
      }
      footer={
        <>
          {restRow}
          <PrimaryButton
            label={saving ? 'Saving workout' : 'Finish workout'}
            onPress={() => finishWorkout()}
            loading={saving}
            testID="finish-workout"
          />
        </>
      }
    >
        {/* C1 v2 (MOCKUP3/C1/style-c-v2 C2_logger): the block in progress and the
            session's sets on one line above the progress line. */}
        <View style={styles.hero} testID="live-header">
          <View style={styles.heroLine}>
            {blockCount > 0 ? (
              <Text style={styles.heroBlock} testID="live-block-line" accessibilityLabel={`Block ${blockLetter(heroBlock)} of ${blockLetter(blockCount - 1)}`}>
                {`Block ${blockLetter(heroBlock)} of ${blockLetter(blockCount - 1)}`}
              </Text>
            ) : <View />}
            <Text style={styles.heroMeta} testID="live-set-count" accessibilityLabel={`${completedSets} of ${totalSets} sets done`}>
              {`${completedSets} / ${totalSets} sets`}
            </Text>
          </View>
          <View
            style={styles.progressBar}
            accessibilityRole="progressbar"
            accessibilityLabel="Sets completed"
            accessibilityValue={{ min: 0, max: totalSets, now: completedSets }}
          >
            <View testID="live-progress-fill" style={[styles.progressFill, { width: totalSets > 0 ? `${(completedSets / totalSets) * 100}%` : '0%' }]} />
          </View>
        </View>
        {/* §2.9 Roman voice-log readback — voiced beside his face, reading back
            the most recently completed set. Only when the Roman flag is on AND
            at least one set has been completed. Default mode: a per-set PR
            signal is not tracked in the live session, so no celebration is
            fabricated (documented in the report). */}
        {featureFlags.romanChat && lastCompletedSet && !romanLocked ? (
          <View style={styles.readback}>
            <RomanVoiceLogReadback
              weight={lastCompletedSet.weight}
              reps={lastCompletedSet.reps}
              timed={isTimedRow(lastCompleted?.exercise)}
              bodyWeight={!!(lastCompleted && bodyWeight[lastCompleted.exercise.exerciseId])}
              mode="default"
              testID="roman-voicelog-card"
            />
          </View>
        ) : null}

        {sessionExercises.length === 0 ? (
          <Text style={styles.emptyList} testID="active-workout-empty">No exercises yet. Add the first one below.</Text>
        ) : null}
        {blocks.map((block, at) => {
          const sets = block.flatMap((i) => sessionExercises[i].sets);
          const state = {
            letter: blockLetter(at),
            active: at === upNext?.block,
            notStarted: at !== upNext?.block && sets.length > 0 && !sets.some((set) => set.completed),
            foldable: !!upNext && !block.includes(lastTicked) && sets.length > 0 && sets.every((set) => set.completed),
          };
          const changeBlockRest = (restSec: number) => changeRest(block, restSec);
          const cards = block.map((exIdx): ExerciseCardProps => {
            const exercise = sessionExercises[exIdx];
            return {
              exercise,
              exIdx,
              onUpdateSet: updateSet,
              onToggleSetComplete: toggleSetComplete,
              onAddSet: addSet,
              onRemoveSet: removeSet,
              onRemoveExercise: removeExercise,
              onOpenExerciseDetail: openExerciseDetail,
              colors,
              styles,
              previous: previousSets(history, exercise.exerciseName, exercise.unit),
              bodyWeight: !!bodyWeight[exercise.exerciseId],
              needsWeight: needsWeight(exercise),
              best: bestOf(exIdx),
              isFirst: moveExercise(sessionExercises, exIdx, -1) === sessionExercises,
              isLast: moveExercise(sessionExercises, exIdx, 1) === sessionExercises,
              disabled: saving,
              onMove: moveInSession,
              onSwap: (index) => requestSwap(index),
              onChangeNotes: changeNotes,
              onChangeRest: (_index, restSec) => changeBlockRest(restSec),
            };
          });
          const { exerciseId, superset } = sessionExercises[block[0]];
          return cards.length > 1
            ? <SupersetCard key={`${openedRef.current}-superset-${superset}-${block[0]}`} {...state} cards={cards} next={upNext} onChangeRest={changeBlockRest} />
            : <ExerciseCard key={`${openedRef.current}-${exerciseId}-${block[0]}`} {...cards[0]} {...state} />;
        })}

        <HapticPressable intent="medium" style={styles.addExerciseBtn} disabled={saving} onPress={() => { void openAddExercise(); }} accessibilityRole="button">
          <Ionicons name="add-outline" size={22} color={colors.primary} />
          <Text style={styles.addExerciseText}>Add exercise</Text>
        </HapticPressable>
        <View style={styles.notesSection}>
          <Overline>Notes</Overline>
          <TextInput style={styles.notesInput} value={workoutNotes} onChangeText={setWorkoutNotes} placeholder="How the session went, for next time" accessibilityLabel="Workout notes" placeholderTextColor={colors.textMuted} multiline maxLength={2000} editable={!saving} />
        </View>
        {completedSets > 0 && <WorkoutFinishSummary summary={summary} styles={styles} historyState={historyState} elapsed={formatTime(timer)} />}
    </Screen>

      {picker}

    </>
  );
}
