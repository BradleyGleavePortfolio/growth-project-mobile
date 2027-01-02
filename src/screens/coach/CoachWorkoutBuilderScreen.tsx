/**
 * CoachWorkoutBuilderScreen — create or edit a coach-owned workout
 * plan and (optionally) seed its ordered exercise rows.
 *
 * Sprint B-2 final wave. The screen wraps three workout-builder hooks:
 *   - useCreateWorkoutPlan      (when params.planId is undefined)
 *   - useUpdateWorkoutPlan      (when editing an existing plan)
 *   - useSetWorkoutExercises    (replace-all semantics, matches the
 *                                PUT /workout-plans/:id/exercises
 *                                contract on the backend)
 *
 * BUILDER-ROWS-M: the list shows each exercise as a closed row (BuilderRows);
 * its numbers, its note and its removal stand on a page of its own
 * (BuilderExercisePage). BUILDER-ORDER-M: a row is drawn to its place on the list,
 * or moved there by arrows, and SupersetPage links two or more as a superset. BUILDER-PICKER-M: "Add exercise" opens the page that
 * adds several at once (ExercisePicker). BUILDER-TOP-M: the green top knows the
 * program, the week and the day (BuilderTop, DayStrip), and what a coach does now
 * and then stands behind the three dots (BuilderMenu). BUILDER-TOP-2-M: "Add exercise" stands in the foot (BuilderFoot), always in
 * sight; the first one makes a new workout.
 *
 * Palette note: every color comes from useTheme() semantic tokens, including
 * the primary action's accent fill and its on-accent label.
 *
 * MWB-4 (autosave, flag `EXPO_PUBLIC_FF_MWB_AUTOSAVE`, default OFF): when the
 * flag is ON the screen ALSO mounts a Google-Docs-style autosave — a debounced
 * op-diff (workoutBuilderAutosaveDiff) is streamed to the MWB-3 backend through
 * useAutosave, an offline mirror lets an in-flight edit survive an app kill, a
 * 409 rebases by refetching the plan, and the line under the workout's name says
 * where the save stands. When the flag is OFF the autosave hook is mounted with `enabled:
 * false` (fully inert — no timers, no network, no mirror) and the screen behaves
 * byte-identically to its legacy explicit-Save (PUT replace-all) form. Only
 * then is there a button that saves: a workout that saves by itself has none.
 */

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CommonActions, RouteProp, StackActions, useNavigation, usePreventRemove, useRoute, type ParamListBase } from '@react-navigation/native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  AccessibilityInfo,
  Alert,
  BackHandler,
  Keyboard,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import type {
  UpsertExerciseRowInput,
  WorkoutPlan,
  WorkoutPlanExercise,
  WorkoutType,
} from '../../api/workoutBuilderApi';
import {
  useCreateWorkoutPlan,
  useSetWorkoutExercises,
  useUpdateWorkoutPlan,
  useWorkoutPlan,
} from '../../hooks/useWorkoutBuilder';
import { isEffectivelyOnline, useNetworkStatus } from '../../hooks/useNetworkStatus';
import { layout, radius, spacing, typography } from '../../theme/tokens';
import HapticPressable from '../../components/HapticPressable';
import { Overline, PrimaryButton, useScreenInsets } from '../../ui';
import type { SemanticTokens } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeProvider';
import { featureFlags } from '../../config/featureFlags';
import { autosaveAnswered, savesOnTheirWay, signInNow, useAutosave, type AutosaveNewest } from '../../hooks/useAutosave';
import { generateClientId } from '../../utils/clientId';
import { useOfflineLine } from '../../components/OfflineBanner';
import RevisionHistorySheet from '../../components/coach/ai-entry/RevisionHistorySheet';
import {
  WorkoutAutosaveApiError,
  workoutAutosaveApi,
} from '../../api/workoutAutosaveApi';
import {
  describeHistoryFailure,
  describeUnconfirmedHistory,
  HISTORY_CONFIRMED_REDO,
  HISTORY_CONFIRMED_UNDO,
  HISTORY_EDITED_ELSEWHERE,
  HISTORY_REFRESH_FAILED,
  HISTORY_WAIT_FOR_SAVE,
  isUnknownHistoryOutcome,
  type HistoryDirection,
} from './workoutBuilderUndo';
import {
  diffWorkingCopy,
  layChanges,
  storedCopy,
  type AutosaveDraftRow,
  type WorkoutBuilderWorkingCopy,
} from './workoutBuilderAutosaveDiff';
import { describeAutosaveRefusal, isRemoved } from './workoutBuilderAccess';
import { dropIfEmpty } from './emptyWorkout';
import BuilderExercisePage from '../../components/coach/workout-builder/BuilderExercisePage';
import BuilderRows, { workoutLine } from '../../components/coach/workout-builder/BuilderRows';
import BuilderMenu, { minutesOf, typeWord, type MenuLine } from '../../components/coach/workout-builder/BuilderMenu';
import BuilderFoot from '../../components/coach/workout-builder/BuilderFoot';
import { BuilderBar, BuilderMast } from '../../components/coach/workout-builder/BuilderTop';
import { dayInProgram, nameInProgram } from '../../components/coach/workout-builder/DayStrip';
import ExercisePicker from '../../components/coach/workout-builder/ExercisePicker';
import { linkRows, placeBlock, takeApart } from '../../components/coach/workout-builder/blockOrder';
import { placeOf, placeWords, type Place } from '../../components/coach/workout-builder/programWeek';
import SupersetPage from '../../components/coach/workout-builder/SupersetPage';
import type { PageRoom } from '../../components/coach/workout-builder/useBlockDrag';
import { useNextWindow } from '../../hooks/useNextWindow';
import { createFoundNames } from '../../components/coach/workout-builder/foundNames';
import { openSupportFrom } from '../../components/ai/useOpenSupport';
import RomanDraftRows, { RomanWaitingRows } from '../../components/coach/ai-builder/RomanDraftRows';
import RomanStrip, { UnderRoman, useWish, WIDE } from '../../components/coach/ai-builder/RomanStrip';
import { countIn, placeChanges } from '../../components/coach/ai-builder/romanDraft';
import { ClientCopyBar } from '../../components/coach/ai-entry/ClientCopyBar';
import { fireAiHaptic, useAiBuilder } from '../../components/coach/ai-builder/useAiBuilder';
import type { AiBuilderProposal, AiBuilderRef, AiBuilderStatus } from '../../api/aiBuilderApi';
import { CHANGE_WORKOUT_PROMPT, doneWords, DRAFT_WORDS, NEW_WORKOUT_NAME, NEW_WORKOUT_PROMPT, NEW_WORKOUT_SAVE_FAILED, NEW_WORKOUT_SAVING } from '../../components/coach/ai-builder/aiBuilderCopy';
import { unitField, type ExerciseUnit } from '../../utils/workout/exerciseUnit';
import { STARTING_REST, startingCount, swappedCount } from '../../utils/workout/startingCount';
import { exerciseById, type PickerExercise } from '../../utils/workout/exerciseSearch';
import { noteToSave, readRowNote } from '../../utils/coach/exerciseNote';
import { firstNameOrNull } from '../../utils/userName';
import { MastheadBand, mast, sectionHead } from '../client/workouts/workoutStyleC';
import { moveIn, type Way } from './client-plan/planDraft';
import { useScreenAreaKeyboardOffset } from '../../ui/layout/ScreenArea';
import { KeyboardAvoidingView } from '../../ui/layout/KeyboardAvoidingView';
import { useFieldInView } from '../../ui/layout/keepInView';

/** BUILDER-SAVE-M: how long a save waits for a box that never says that it has closed. */
const BOX_CLOSES_MS = 400;
/** BUILDER-TOP-M: quick taps on several days open the last one, once: this long after it. */
const DAY_OPENS_MS = 200;
/** By then a page that lay over this one has slid away: an iPhone refuses a window while another leaves. */
const WINDOW_LEAVES_MS = 700;
/** ASK-ROMAN-BESIDE-M: how long the page waits for the workout as Roman's changes have left it: without a connection the read never ends. */
const READ_WAITS_MS = 10_000;
/** A page lower than this, for its size of text, folds the green head while Roman works or asks: the rows would have no room. */
const SHORT = 700;
/** The answers in the bar grow with the phone's text up to here. */
const BAR_GROWS = 1.3;
/** Scrolled further, the workout's name and what stands under it are behind the bar. */
const TOP_GONE = 60;
const UNSAVED_WORDS = 'This workout is not saved yet. Check your connection and try again.';
const KEPT_WORDS = "You're offline. Workout edits are saved on this phone and sent when you reconnect.";

/** S-MWB-3: the undo / redo barrier phases (see the screen body). */
type HistoryOutcome = 'applied' | 'elsewhere';
type HistoryGate =
  | { phase: 'running' }
  | {
      phase: 'unconfirmed';
      direction: HistoryDirection;
      target: number;
      expectedHead: number;
    }
  | {
      phase: 'reload';
      direction: HistoryDirection;
      head: number;
      lockToken: string;
      expectedHead: number;
      outcome: HistoryOutcome;
    };

/**
 * The live phase of the history barrier. Reading through a function keeps
 * TypeScript from reusing a narrowing taken before an await (the ref moves
 * while a flush or request is in flight).
 */
function historyGatePhase(ref: {
  readonly current: HistoryGate | null;
}): HistoryGate['phase'] | null {
  return ref.current?.phase ?? null;
}

/** openAi (AIB-FINISH-127): open Ask AI on arrival; a new workout is saved first (Ask AI works on a saved plan). `place` and `name`
 * (BUILDER-TOP-2-M): what the program calls the day that was tapped, until its workout is there. `y`: where the page of a new workout
 * stood, which opens again as the saved one. `roman`: how Roman stood on the page before this one, so the strip does not go and come. */
type RouteParam = { planId?: string; openAi?: boolean; clientId?: string; clientName?: string; place?: Place; name?: string; y?: number; roman?: AiBuilderStatus };

/**
 * Placeholder lock token + base index used for the FIRST autosave attempt.
 *
 * The backend lock_token is an HMAC of (planId, version, head_revision_id)
 * computed with a server-only secret, and `GET /workout-plans/:id` does NOT
 * expose version / head_revision_index / lock_token (the mobile WorkoutPlan
 * shape has none of those fields). The client therefore CANNOT derive the real
 * token up front. By design the first autosave 409s with `autosave_lock_stale`
 * carrying the correct fresh lock_token + head_revision_index; the hook
 * fast-forwards and the next batch lands. Starting from a 16-zero token + index
 * 0 makes that bootstrap deterministic. (Documented as a deviation in
 * MWB-4_BUILDER_REPORT.md.)
 */
const AUTOSAVE_BOOTSTRAP_LOCK_TOKEN = '0000000000000000';
const AUTOSAVE_BOOTSTRAP_BASE_INDEX = 0;

export interface DraftExerciseRow {
  /**
   * Stable per-row CLIENT identifier: for a row the server sent, the id it had
   * there when this page first saw it; for a brand-new row, one minted in
   * `addExercises`. It persists with the row for its whole life, through every new
   * id a save gives the row (layChanges pairs them), and is NEVER sent to the
   * server (R69). A row the coach takes out is remembered by it (D-045), so a
   * plan read later does not bring the row back.
   */
  clientId: string;
  /**
   * Server-assigned row uuid for a row the backend already persisted; undefined
   * for a row added on-device this session. Used by the autosave diff to emit
   * remove_exercise / reorder ops (which require a uuid) and to upsert with the
   * right id. The legacy explicit-Save (PUT replace-all) path ignores it.
   */
  row_id?: string;
  exercise_external_id: string;
  display_name: string;
  sets: number;
  reps_or_duration_seconds: number;
  /**
   * TIMED-SETS-M: "reps" or "seconds" when the server sent one or the coach
   * chose one; undefined reads Reps and is sent as no unit.
   */
  unit?: ExerciseUnit;
  rest_seconds: number | null;
  weight_lbs: number | null;
  superset_group_id: string | null;
  /** The coach's words as typed; noteToSave gives what is sent. */
  notes: string | null;
  /** ROW-NOTE-M: the old "REPS." or "SECONDS." a saved note began with. Never shown; noteToSave puts it back. */
  note_marker?: string;
}

/**
 * Build the explicit-Save (PUT replace-all) exercise payload from the local
 * draft rows.
 *
 * MWB-4 #237 R14 (D-001): the new `weight_lbs` + `superset_group_id` fields are
 * gated on the autosave feature flag. When `autosaveEnabled` is FALSE the
 * builder MUST emit the BYTE-IDENTICAL legacy payload the base branch sent —
 * exactly `exercise_external_id`, `order`, `sets`, `reps_or_duration_seconds`,
 * `rest_seconds`, `notes`, in that key order, and NEITHER `weight_lbs` NOR
 * `superset_group_id`. This preserves the hard invariant that with the flag off
 * the CoachWorkoutBuilderScreen behaves identically to its legacy explicit-Save
 * (PUT replace-all) form, including the exact PUT body shape.
 *
 * MWB-4 #237 R11 (P1): when `autosaveEnabled` is TRUE the backend `setExercises`
 * endpoint is a FULL REPLACE - every persisted field omitted from a row is
 * reset to null. `weight_lbs` and `superset_group_id` are carried in local
 * state and are preserved by the autosave diff + replay/adoption path, so
 * omitting them in the flag-on path silently erased server-preserved weights
 * and supersets the coach never re-entered. The flag-on branch therefore maps
 * EVERY persisted field (a `null` local value is sent as `undefined` so the row
 * input stays schema-clean) so an explicit Save round-trips weight_lbs and
 * superset_group_id at parity with autosave.
 *
 * Exported as a pure function so both flag branches are unit-testable without a
 * full screen render.
 */
export function buildSetExercisesPayload(
  rows: DraftExerciseRow[],
  autosaveEnabled: boolean,
): UpsertExerciseRowInput[] {
  if (!autosaveEnabled) {
    // Legacy byte-identical payload: same keys, same order, no weight_lbs /
    // superset_group_id. Do not add fields here without re-checking the
    // flag-off byte-identity test.
    return rows.map((r, idx) => ({
      exercise_external_id: r.exercise_external_id,
      order: idx + 1,
      sets: r.sets,
      reps_or_duration_seconds: r.reps_or_duration_seconds,
      // TIMED-SETS-M: the PUT is a full replace, so a row the server counts in
      // seconds must say so or it would come back as reps. A row with no known
      // unit sends none (the byte-identical legacy row).
      ...unitField(r.unit),
      rest_seconds: r.rest_seconds ?? undefined,
      notes: noteToSave(r) ?? undefined,
    }));
  }
  return rows.map((r, idx) => ({
    exercise_external_id: r.exercise_external_id,
    order: idx + 1,
    sets: r.sets,
    reps_or_duration_seconds: r.reps_or_duration_seconds,
    ...unitField(r.unit),
    weight_lbs: r.weight_lbs ?? undefined,
    rest_seconds: r.rest_seconds ?? undefined,
    superset_group_id: r.superset_group_id ?? undefined,
    notes: noteToSave(r) ?? undefined,
  }));
}

/** A server exercise row as the page holds it. */
const draftRow = (e: WorkoutPlanExercise): DraftExerciseRow => ({
  clientId: e.id,
  row_id: e.id,
  exercise_external_id: e.exercise_external_id,
  display_name: e.exercise_external_id,
  sets: e.sets,
  reps_or_duration_seconds: e.reps_or_duration_seconds,
  ...unitField(e.unit),
  rest_seconds: e.rest_seconds,
  weight_lbs: e.weight_lbs,
  superset_group_id: e.superset_group_id,
  ...readRowNote(e),
});

/** A row of the page as the autosave compares it. */
const copyRow = (r: DraftExerciseRow): AutosaveDraftRow => ({
  key: r.clientId,
  rowId: r.row_id,
  exerciseExternalId: r.exercise_external_id,
  sets: r.sets,
  repsOrDurationSeconds: r.reps_or_duration_seconds,
  ...unitField(r.unit),
  restSeconds: r.rest_seconds,
  weightLbs: r.weight_lbs,
  supersetGroupId: r.superset_group_id,
  notes: noteToSave(r),
  ...(r.note_marker ? { noteMarker: r.note_marker } : {}),
});

/** And back. A row that is on the page keeps its name, and its note as typed when that is the same note. */
function draftRows(rows: AutosaveDraftRow[], page: DraftExerciseRow[]): DraftExerciseRow[] {
  const known = new Map(page.map((r) => [r.clientId, r]));
  return rows.map((r) => {
    const clientId = r.key ?? generateClientId();
    const cur = known.get(clientId);
    const typed = cur && noteToSave(cur) === r.notes ? { notes: cur.notes, note_marker: cur.note_marker } : { note_marker: r.noteMarker, ...readRowNote(r) };
    return {
      clientId,
      row_id: r.rowId,
      exercise_external_id: r.exerciseExternalId,
      display_name: cur?.display_name ?? r.exerciseExternalId,
      sets: r.sets,
      reps_or_duration_seconds: r.repsOrDurationSeconds,
      ...unitField(r.unit),
      rest_seconds: r.restSeconds,
      weight_lbs: r.weightLbs,
      superset_group_id: r.supersetGroupId,
      ...typed,
    };
  });
}

/** BUILDER-TOP-M: a server that names the day's note, null too, saves the minutes with the name and the type (plan_meta). */
const savesMinutes = (plan?: WorkoutPlan) => plan?.day_note !== undefined;
const boxOf = (minutes?: number | null) => (minutes == null ? '' : String(minutes));
const planMeta = (plan: WorkoutPlan) => ({
  name: plan.name ?? '', type: plan.type ?? 'strength', ...(savesMinutes(plan) ? { minutes: plan.duration_estimate_minutes ?? null } : {}),
});
/** The server's plan as the autosave compares it. */
const serverCopyOf = (plan: WorkoutPlan): WorkoutBuilderWorkingCopy => ({
  meta: planMeta(plan),
  rows: plan.exercises.map((e) => copyRow(draftRow(e))),
});

export default function CoachWorkoutBuilderScreen() {
  const keyboardOffset = useScreenAreaKeyboardOffset();
  const route = useRoute<RouteProp<Record<string, RouteParam>, string>>();
  const navigation = useNavigation<NativeStackNavigationProp<ParamListBase>>();
  const insets = useScreenInsets();
  const planId = route.params?.planId;
  const isEditing = Boolean(planId);

  const { semanticColors: sc } = useTheme();
  const styles = useMemo(() => makeStyles(sc), [sc]);
  const { width, height, fontScale } = useWindowDimensions();
  // On an iPhone the box in use stays over the keyboard, a note that grows too (as in every shared page with a foot).
  const fieldInView = useFieldInView();

  const qc = useQueryClient();
  const {
    data: existingPlan,
    refetch: refetchPlan,
    isError: planLoadFailed,
    isFetchedAfterMount: planIsRead,
  } = useWorkoutPlan(planId);
  // Autosave runs on a plan that exists (see the wiring below).
  const autosaveEnabled = featureFlags.mwbAutosave && isEditing && Boolean(planId);
  const createMut = useCreateWorkoutPlan();
  const updateMut = useUpdateWorkoutPlan();
  const setExercisesMut = useSetWorkoutExercises();

  const [name, setName] = useState<string>(existingPlan?.name ?? route.params?.name ?? '');
  const [type, setType] = useState<WorkoutType>(
    existingPlan?.type ?? 'strength',
  );
  const [duration, setDuration] = useState<string>(boxOf(existingPlan?.duration_estimate_minutes));
  const minutesSave = savesMinutes(existingPlan);
  // The workout's place in its program, or until it is read the one it was tapped at. A client's copy is no day of one.
  const { clientId, place: tappedAt } = route.params ?? {};
  const place = useMemo(() => (clientId ? null : existingPlan ? placeOf(existingPlan) : tappedAt ?? null), [clientId, existingPlan, tappedAt]);
  // BUILDER-TOP-2-M: a page that takes the place of another one comes without a slide, so the green stands still. Back slides as ever.
  const [stoodAt] = useState(route.params?.y);
  const inPlace = tappedAt !== undefined || stoodAt !== undefined;
  useLayoutEffect(() => {
    if (!inPlace) return undefined;
    navigation.setOptions({ animation: 'none' });
    const stands = setTimeout(() => navigation.setOptions({ animation: 'default' }), WINDOW_LEAVES_MS);
    return () => clearTimeout(stands);
  }, [inPlace, navigation]);
  /** Refused, edited elsewhere, or held by this page alone (no room on the phone, no line): no other day opens over it, and its
   * name is not the program's. */
  const stuckRef = useRef(false);
  const nameTypedRef = useRef(false);
  const [rows, setRows] = useState<DraftExerciseRow[]>(() => (existingPlan?.exercises ?? []).map(draftRow));
  // AUDIT-07-125: a plan opened from the Programs library (a program day or a
  // saved workout) is usually not in the query cache yet, so the initialisers
  // above ran with no plan and the editor showed a blank name, the wrong type
  // and a disabled Save. Fill the plan details in once, the first time the
  // plan arrives, unless the coach already typed into one of them, and its
  // exercises: a save without them would take them out. With autosave on, all of
  // it comes with the newest plan (showLaid); the minutes of an older server
  // follow it here until the coach types some.
  const metaHydratedRef = useRef(Boolean(existingPlan));
  const metaTouchedRef = useRef(false);
  const durationTouchedRef = useRef(false);
  useEffect(() => {
    if (autosaveEnabled && existingPlan && !savesMinutes(existingPlan) && !durationTouchedRef.current) setDuration(boxOf(existingPlan.duration_estimate_minutes));
    if (metaHydratedRef.current || !existingPlan || autosaveEnabled) return;
    metaHydratedRef.current = true;
    setRows((added) => [...(existingPlan.exercises ?? []).map(draftRow), ...added]);
    if (metaTouchedRef.current) return;
    setName(existingPlan.name ?? '');
    setType(existingPlan.type ?? 'strength');
    setDuration(boxOf(existingPlan.duration_estimate_minutes));
  }, [existingPlan, autosaveEnabled]);
  const planLoading = isEditing && !existingPlan;
  // ROW-NOTE-M: the catalog names the rows have read, for their spoken words and for the page of one exercise.
  const [names] = useState(createFoundNames);
  /** The exercise whose page is open: its clientId, which stays through every save. */
  const [openRow, setOpenRow] = useState<string | null>(null);

  // MWB-4 #237 (D-045): clientIds of the rows the coach took out. Only these are
  // ever removed on the server (diffWorkingCopy): a row that is missing for any
  // other reason, as on a page whose plan has not loaded, is left alone.
  const removedRef = useRef<Set<string>>(new Set());

  // BUILDER-TOP-M: what can lie over the page: the page of one exercise (openRow), the one that adds some, the one that links
  // some, the sheet behind the three dots, the history; and the day that opens next. One at a time: `overRef` is up from the tap on, before any of
  // it is drawn, so of two taps in one moment the first counts.
  const adding = useNextWindow<true>();
  const linking = useNextWindow<true>();
  const menu = useNextWindow<true>();
  const [revisionsOpen, setRevisionsOpen] = useState(false); // AIB-6: shown with Ask AI, the status and revisions routes ship together (b#808)
  const [going, setGoing] = useState<string | null>(null);
  // The sheet still slides away: an iPhone refuses a page that is asked for meanwhile, and the line that was tapped comes next. Its
  // word that it has gone may never come, so it does not hold the page for longer than it slides.
  const sheetLeaves = menu.there && !menu.visible;
  const [wordless, setWordless] = useState(0); // the opening that did not say it
  useEffect(() => {
    const waited = sheetLeaves ? setTimeout(() => setWordless(menu.opening), WINDOW_LEAVES_MS) : undefined;
    return () => clearTimeout(waited);
  }, [sheetLeaves, menu.opening]);
  const other = adding.visible || linking.visible || openRow !== null || revisionsOpen || going !== null;
  const otherRef = useRef(other);
  otherRef.current = other;
  const over = other || menu.visible || (sheetLeaves && wordless !== menu.opening);
  const overRef = useRef(over);
  overRef.current = over;
  const online = isEffectivelyOnline(useNetworkStatus());

  // S-MWB-3 (B-328-5 / B-328-6): the history barrier. Raised BEFORE the
  // pre-undo flush and held until the server copy has been adopted (or the
  // request was definitely refused). While it is up the editor is read-only:
  // inputs, row controls, Save, the status-pill flush and the leave flush all
  // stand still, so nothing the coach types can be overwritten by the copy the
  // undo brings back. An unknown outcome (no response, 5xx, unreadable reply)
  // keeps it up in the `unconfirmed` phase until a fenced retry settles what
  // the server holds; a landed undo whose refreshed copy did not load keeps it
  // up in the `reload` phase until the copy loads.
  const historyGateRef = useRef<HistoryGate | null>(null);
  const [historyGate, setHistoryGateState] = useState<HistoryGate | null>(null);
  const setHistoryGate = useCallback((next: HistoryGate | null) => {
    historyGateRef.current = next;
    setHistoryGateState(next);
  }, []);
  const historyBusy = historyGate?.phase === 'running';
  const editorLocked = historyGate !== null;

  // BUILDER-SAVE-M: from the tap that saves to the answer nothing on the page changes, so what is said then is true of all of it.
  // BUILDER-TOP-2-M: with autosave on that is the first save of a new workout alone. The buttons are off from the tap on
  // (`savingRef`: one tap saves once). The boxes are off once the one in use has closed (`shutRef`): the phone may still put its
  // last word right. Nothing turns grey, as it does for undo: the main button turns. `before`: shut from the start, for a save of
  // the page before this one. The line at the top says so.
  const [saving, setSaving] = useState<'no' | 'closing' | 'shut' | 'before'>(() => (savesOnTheirWay.has(planId ?? '') ? 'before' : 'no'));
  const savingRef = useRef(saving !== 'no');
  const shutRef = useRef(saving !== 'no');
  const buttonsOff = editorLocked || saving !== 'no';
  /** ASK-ROMAN-BESIDE-M: up from the wish until the draft is applied or gone. What the coach changed meanwhile would make it stale. */
  const romanRef = useRef(false);
  const rests = useCallback(() => !!historyGateRef.current || savingRef.current || romanRef.current, []);
  const boxesOff = editorLocked || saving === 'shut' || saving === 'before';
  const boxClosedRef = useRef<(() => void) | null>(null);
  const drawnShutRef = useRef<(() => void) | null>(null);
  const pageGoneRef = useRef(false);
  useEffect(() => {
    pageGoneRef.current = false;
    return () => {
      pageGoneRef.current = true;
      drawnShutRef.current?.(); // A page that is left while it shuts is saved as it stood.
    };
  }, []);
  useEffect(() => { if (saving === 'shut') drawnShutRef.current?.(); }, [saving]);
  const openPage = useCallback(() => {
    savingRef.current = false;
    shutRef.current = false;
    setSaving('no');
  }, []);
  // Open when the save of the page before this one has its answer.
  useEffect(() => { if (shutRef.current) void Promise.resolve(savesOnTheirWay.get(planId ?? '')).then(openPage); }, [planId, openPage]);
  /** Done when the page is drawn shut, with the last word of the box in use on it. */
  const shutPage = useCallback(async () => {
    savingRef.current = true;
    if (TextInput.State.currentlyFocusedInput?.()) {
      setSaving('closing');
      await new Promise<void>((closed) => {
        const late = setTimeout(closed, BOX_CLOSES_MS);
        boxClosedRef.current = () => { clearTimeout(late); closed(); };
        Keyboard.dismiss();
      });
    }
    shutRef.current = true;
    if (pageGoneRef.current) return;
    await new Promise<void>((drawn) => {
      drawnShutRef.current = drawn;
      setSaving('shut');
    });
  }, []);

  // BUILDER-PICKER-M: where the rows end, and the place that is brought into sight once the new ones are drawn.
  const rowsEnd = useRef(0);
  const toShow = useRef<number | null>(null);
  /** BUILDER-TOP-2-M: the exercises of a new workout are saved as soon as they are on the page, and the workout with them. */
  const saveNewRef = useRef<(() => void) | null>(null);
  /** At the end, in the order they come. False, and nothing changes, while a save or an undo runs. */
  const addExercises = useCallback((exercises: PickerExercise[]): boolean => {
    if (rests()) return false;
    exercises.forEach(({ id, name: known }) => names.set(id, known));
    // Each has a clientId of its own, minted once: it tracks the row across the id-less insert / adoption window (D-045) and is
    // never serialized. No row_id: the autosave diff emits an upsert_exercise without one, and the server assigns it on insert.
    const fresh = exercises.map(({ id, name: known }) => ({
      clientId: generateClientId(), exercise_external_id: id, display_name: known,
      ...startingCount(id), rest_seconds: STARTING_REST, weight_lbs: null, superset_group_id: null, notes: null,
    }));
    toShow.current = rowsEnd.current;
    setRows((cur) => [...cur, ...fresh]);
    AccessibilityInfo.announceForAccessibilityWithOptions(`${fresh.length} ${fresh.length === 1 ? 'exercise' : 'exercises'} added`, { queue: true });
    saveNewRef.current?.();
    return true;
  }, [names, rests]);
  const { ref: pageArea } = fieldInView;
  useEffect(() => {
    if (toShow.current === null) return;
    // The first new row, with the end of the one before it over it. The page that added it still covers this one: no slide.
    pageArea.current?.scrollTo({ y: Math.max(0, toShow.current - layout.buttonHeight), animated: false });
    toShow.current = null;
  }, [rows, pageArea]);
  const { open: openAdding } = adding;
  const openPicker = useCallback(() => {
    if (rests() || overRef.current) return;
    overRef.current = true;
    Keyboard.dismiss();
    openAdding(true);
  }, [openAdding, rests]);

  /** Inside its superset; a whole block goes by placeRow. */
  const moveRow = useCallback((clientId: string, way: Way) => {
    if (rests()) return;
    setRows((cur) => moveIn(cur, (r) => r.clientId === clientId, way));
  }, [rests]);
  // BUILDER-ORDER-M: each of these is one change of the rows, so one save and one step for Undo. False: a save or an undo runs.
  const placeRow = useCallback((clientId: string, to: number): boolean => {
    if (rests()) return false;
    setRows((cur) => placeBlock(cur, clientId, to));
    return true;
  }, [rests]);
  /** The superset that was linked last: its line draws itself. */
  const [linked, setLinked] = useState<string | null>(null);
  const linkTicked = useCallback((ids: string[], apart: boolean): boolean => {
    if (rests()) return false;
    const group = generateClientId();
    setRows((cur) => (apart ? takeApart(cur, ids) : linkRows(cur, ids, group)));
    setLinked(group);
    return true;
  }, [rests]);
  /** "Reorder": arrows on the list. Back ends it first, the phone's own Back too, and so does leaving. */
  const [wantsArrows, setWantsArrows] = useState(false);
  const arrows = wantsArrows && rows.length > 1;
  if (wantsArrows && !arrows) setWantsArrows(false);
  useEffect(() => {
    if (!arrows) return undefined;
    const back = BackHandler.addEventListener('hardwareBackPress', () => { setWantsArrows(false); return true; });
    const left = navigation.addListener('blur', () => setWantsArrows(false));
    return () => { back.remove(); left?.(); };
  }, [arrows, navigation]);
  // Where the page that scrolls stands: a held block takes it along at its edges. While one is held the page does not scroll by itself.
  const [room] = useState<PageRoom>(() => ({ scroll: pageArea, y: stoodAt ?? 0, height: 0, all: 0, list: 0 }));
  const [held, setHeld] = useState(false);

  const removeRow = useCallback((clientId: string) => {
    if (rests()) return;
    removedRef.current.add(clientId);
    setRows((cur) => cur.filter((r) => r.clientId !== clientId));
  }, [rests]);

  // By the row's own name, never its place: a newer plan may move it between a draw and a tap.
  const updateRow = useCallback((clientId: string, patch: Partial<DraftExerciseRow>) => {
    if (historyGateRef.current || shutRef.current || romanRef.current) return;
    setRows((cur) => cur.map((r) => (r.clientId === clientId ? { ...r, ...patch } : r)));
  }, []);

  /** Another exercise in the same place is another row: the old one goes with its load and its note. */
  const swapRow = useCallback((clientId: string, exerciseId: string) => {
    if (rests()) return;
    removedRef.current.add(clientId);
    const [fresh, known] = [generateClientId(), exerciseById(exerciseId)?.name];
    if (known) names.set(exerciseId, known);
    const other = { clientId: fresh, row_id: undefined, exercise_external_id: exerciseId, display_name: known ?? exerciseId, weight_lbs: null, notes: null, note_marker: undefined };
    setRows((cur) => cur.map((r) => (r.clientId === clientId ? { ...r, ...other, ...swappedCount(r, exerciseId) } : r)));
    setOpenRow(fresh);
  }, [names, rests]);
  const openExercise = useCallback((clientId: string) => {
    if (rests() || overRef.current) return;
    overRef.current = true;
    Keyboard.dismiss();
    setOpenRow(clientId);
  }, [rests]);
  const closeExercise = useCallback(() => setOpenRow(null), []);

  // ─── MWB-4 autosave wiring (flag-gated) ────────────────────────────────────
  // The hook is ALWAYS mounted (hooks cannot be conditional), but `enabled` is
  // driven by the flag AND the plan-exists precondition. With `enabled: false`
  // the hook is fully inert — no timers, no network, no mirror writes — so a
  // flag-off build does ZERO autosave work and the screen is byte-identical to
  // its legacy form. Autosave only runs when EDITING an existing plan: a brand
  // new (not-yet-created) plan has no planId to PATCH, so it stays on the
  // explicit-Create path until first save.

  // The working copy the diff runs over. Memoised on the editable fields so an
  // unrelated re-render does not churn a new reference (which would re-arm the
  // debounce). BUILDER-TOP-M: the minutes are in it once the server is known to
  // take them (minutesSave); an older one gets them on "Done" (sendMinutes).
  // A row an earlier visit took out may never have been on this page: then only this number says that there is one more.
  const removedCount = removedRef.current.size;
  const workingCopy = useMemo<WorkoutBuilderWorkingCopy>(
    () => ({
      meta: { name, type, ...(minutesSave ? { minutes: minutesOf(duration) } : {}) },
      rows: rows.map(copyRow),
      removed: [...removedRef.current],
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [name, type, minutesSave && duration, rows, removedCount],
  );

  // MWB-4 #237 R9/R10 (P1): the refetch that a replay of an older version's kept
  // steps drives. While it runs, Undo waits for it. When it HARD-FAILS, Undo
  // stays off and the status pill shows the calm "Edited elsewhere — tap to
  // refresh" affordance; tapping it re-runs the refetch, and a success releases
  // Undo, so it is never locked forever (fifty-failures #28/#36).
  const [replayRefetch, setReplayRefetch] = useState<'idle' | 'running' | 'failed'>('idle');

  // S-MWB-2 builder undo/redo: session stacks of plan revision indexes (see
  // workoutBuilderUndo.ts). A confirmed save makes "the state before it"
  // (head - 1) undoable and ends any redo branch.
  // Refs are the source of truth (read after an awaited flush); state mirrors
  // them for rendering.
  const undoStackRef = useRef<number[]>([]);
  const redoStackRef = useRef<number[]>([]);
  const [undoStack, setUndoStackState] = useState<number[]>([]);
  const [redoStack, setRedoStackState] = useState<number[]>([]);
  const setUndoStack = useCallback((next: number[]) => {
    undoStackRef.current = next;
    setUndoStackState(next);
  }, []);
  const setRedoStack = useCallback((next: number[]) => {
    redoStackRef.current = next;
    setRedoStackState(next);
  }, []);
  const [historyNotice, setHistoryNotice] = useState<string | null>(null);

  /**
   * BUILDER-SAVE-M: the server's newest plan. A read that a newer one has stopped is answered with the plan the phone had kept, and
   * with no error, so it is asked for until no read is on its way.
   */
  const readNewest = useCallback(async (how?: { cancelRefetch: boolean }) => {
    let read = await refetchPlan(how);
    while (!read?.isError && qc.getQueryState(['workout-plans', planId])?.fetchStatus === 'fetching') read = await refetchPlan({ cancelRefetch: false });
    return read;
  }, [planId, qc, refetchPlan]);

  /** The last plan of the server that the page is drawn on. */
  const laidPlanRef = useRef(existingPlan);
  const copyToLay = useCallback((plan: WorkoutPlan) => {
    laidPlanRef.current = plan;
    return serverCopyOf(plan);
  }, []);
  const onAutosaveSaved = useCallback(async (
    next: { headRevisionIndex: number },
  ): Promise<WorkoutBuilderWorkingCopy | undefined> => {
    if (!autosaveEnabled) return undefined;
    if (next.headRevisionIndex > 0) {
      const before = next.headRevisionIndex - 1;
      const cur = undoStackRef.current;
      if (cur[cur.length - 1] !== before) setUndoStack([...cur, before]);
      setRedoStack([]);
    }
    // ROW-NOTE-M: every save, even a new plan name, gives every row of the plan a new id on the server, and a save that
    // names an old one is refused. So the plan is read back after each save, before the next one is sent (the hook
    // waits for this). It also keeps the cached plan current, so the workout opens again with what was saved.
    // The hook lays what the coach typed meanwhile over that copy, and compares once more.
    const before = laidPlanRef.current;
    const read = await refetchPlan();
    if (read?.isError) throw new Error('the saved workout plan was not read back');
    // The very plan from before the save is older than it, and is not laid over what was saved.
    if (!read?.data?.exercises || read.data === before) return undefined;
    return copyToLay(read.data);
  }, [autosaveEnabled, copyToLay, refetchPlan, setUndoStack, setRedoStack]);

  // On a 409 the plan moved ahead (the first-autosave bootstrap, a replay of an
  // already-applied batch, or an edit from another device). The hook has already
  // fast-forwarded its lock token + index from the conflict body and AWAITS this
  // handler: we read the plan and lay what the coach changed over it, so the
  // resend expresses the coach's delta ON TOP OF server truth (MWB-4 #237 R11 P1,
  // R13 D-001/D-002) and what the server changed is on the page. The bootstrap
  // 409 of a first save takes the same path; only its UX differs. If the read
  // fails we throw, and nothing is sent on a baseline that may be old.
  const layNewestRef = useRef<(serverCopy: WorkoutBuilderWorkingCopy) => void>(() => undefined);
  const onAutosaveConflict = useCallback(async (): Promise<void> => {
    if (!autosaveEnabled) return;
    const result = await readNewest();
    if (result?.isError) {
      throw new Error('workout plan refetch failed on autosave conflict');
    }
    if (result?.data?.exercises) layNewestRef.current(copyToLay(result.data));
  }, [autosaveEnabled, copyToLay, readNewest]);

  // An older version of the app kept a batch as steps alone, and it was found on
  // mount (MWB-4 #237 R6 P1). The cached plan may be older than those steps, so we
  // force-INVALIDATE the single-plan key (and the list), then drive an
  // unconditional refetch. The hook holds `replayInFlight` until the replay
  // settles; `replayRefetch` holds Undo through this read as well.
  const runReplayRefetch = useCallback(() => {
    if (!autosaveEnabled) return;
    if (planId) {
      void qc.invalidateQueries({ queryKey: ['workout-plans', planId] });
    }
    void qc.invalidateQueries({ queryKey: ['workout-plans'] });
    setReplayRefetch('running');
    // React Query's refetch resolves with a QueryObserverResult even on a failed
    // fetch; an error result and a rejection are both a hard failure.
    void refetchPlan().then(
      (result) => setReplayRefetch(result?.isError ? 'failed' : 'idle'),
      () => setReplayRefetch('failed'),
    );
  }, [autosaveEnabled, planId, qc, refetchPlan]);

  // ROW-NOTE-M: the newest plan comes first. The hook reads it when the page opens, before anything is sent, lays what the
  // coach changed over it row by row, field by field, and the page shows the result.
  const showLaid = useCallback((laid: WorkoutBuilderWorkingCopy, seen: WorkoutBuilderWorkingCopy) => {
    // A space at the end is not saved, and stays in the box: the coach may be thinking of the next word. So does a name that was
    // emptied: the old one does not come back into the box as another change is saved.
    setName((cur) => (cur === seen.meta.name && cur.trim() !== laid.meta.name.trim() && (cur.trim() || !nameTypedRef.current) ? laid.meta.name : cur));
    setType((cur) => (cur === seen.meta.type ? laid.meta.type : cur));
    const { minutes } = laid.meta;
    if (minutes !== undefined) setDuration((cur) => ((seen.meta.minutes === undefined ? !durationTouchedRef.current : minutesOf(cur) === seen.meta.minutes) ? boxOf(minutes) : cur));
    laid.removed?.forEach((key) => removedRef.current.add(key));
    setRows((cur) => {
      // Letters typed since `seen` was drawn go on top as well.
      const page = { ...seen, rows: cur.map(copyRow), removed: [...removedRef.current] };
      const next = layChanges(laid, [{ base: seen, mine: page }]).mine.rows;
      // New ids alone change nothing on the page, and do not draw it.
      const words = (list: AutosaveDraftRow[]) => JSON.stringify(list.map((r) => ({ ...r, rowId: undefined })));
      return words(next) === words(page.rows) ? cur : draftRows(next, cur);
    });
  }, []);
  const [drawn] = useState(Boolean(existingPlan));
  const newest = useMemo<AutosaveNewest<WorkoutBuilderWorkingCopy>>(() => ({
    isRead: planIsRead !== false,
    drawn,
    read: async () => {
      // The read the page opened with, when it is still on its way.
      const read = await readNewest({ cancelRefetch: false });
      if (read?.isError || !read?.data?.exercises) throw new Error('the workout plan was not read');
      return copyToLay(read.data);
    },
    lay: layChanges,
    stored: storedCopy,
    show: showLaid,
  }), [copyToLay, drawn, planIsRead, readNewest, showLaid]);

  const autosave = useAutosave<WorkoutBuilderWorkingCopy>({
    planId: planId ?? '',
    value: workingCopy,
    diff: diffWorkingCopy,
    baseRevisionIndex: AUTOSAVE_BOOTSTRAP_BASE_INDEX,
    lockToken: AUTOSAVE_BOOTSTRAP_LOCK_TOKEN,
    enabled: autosaveEnabled,
    onSaved: onAutosaveSaved,
    onConflict: onAutosaveConflict,
    onReplay: runReplayRefetch,
    newest,
  });
  const autosaveHasPendingRef = useRef(false);
  autosaveHasPendingRef.current = autosave.hasPending;

  // Force a final mirror-first flush before the screen is removed from the
  // stack (back gesture / header back / programmatic goBack). This closes the
  // dirty-guard gap (#12): a coach who edits and immediately navigates away has
  // their last keystroke captured to the offline mirror (and sent if online)
  // before teardown. The hook's `flush` is stable and reads the latest working
  // copy from a ref, so this never fires a stale closure. We do not block the
  // transition (no preventDefault): the mirror write is the durability line, so
  // navigation stays instant while the batch survives.
  const autosaveFlush = autosave.flush;
  useEffect(() => {
    if (!autosaveEnabled) return undefined;
    const unsubscribe = navigation.addListener('beforeRemove', () => {
      // The history barrier owns the plan while it is up (S-MWB-3 B-328-5).
      if (historyGateRef.current) return;
      void autosaveFlush();
      // The strip of the next day, and the program's own page, call this day as it is called now.
      if (place && planId && nameTypedRef.current && !stuckRef.current) nameInProgram(qc, place.programId, planId, pageRef.current.name);
    });
    return unsubscribe;
  }, [autosaveEnabled, navigation, autosaveFlush, place, planId, qc]);

  // BUILDER-ASKS-M: a new workout is only on this page until its first save, so every way off it asks, once at a time. By
  // usePreventRemove, so an iPhone's swipe is held too. It asks while that first save runs as well: it can still fail.
  const onlyHere = !isEditing && (rows.length > 0 || type !== 'strength' || !!(name.trim() || duration.trim()));
  const askingRef = useRef<Promise<boolean> | null>(null); // the question that stands: whether the coach leaves
  const savedRef = useRef(false);
  usePreventRemove(onlyHere, ({ data }) => {
    if (savedRef.current) navigation.dispatch(data.action); // The page goes by itself, its first save done.
    if (savedRef.current || askingRef.current) return;
    let answer: (leaves: boolean) => void = () => undefined;
    askingRef.current = new Promise((done) => { answer = (leaves) => { askingRef.current = null; done(leaves); }; });
    const stay = () => answer(false);
    Alert.alert('Leave without saving?', 'This workout is not saved yet.', [
      { text: 'Keep working', style: 'cancel', onPress: stay },
      { text: 'Leave', style: 'destructive', onPress: () => {
        answer(true);
        // This page and no other: `dispatch` adds the page, `target` is its stack. None once a save has closed this one.
        if (!pageGoneRef.current) navigation.dispatch({ ...data.action, target: navigation.getState().key });
      } },
    ], { onDismiss: stay }); // Android takes the question down for a newer window
  });

  // BUILDER-SAVE-M: an empty workout says so only when that is what the server has: not while it is read, nor when it did not load.
  // The page stays mounted under its tab, so an empty one is read again when it comes back to the front.
  const [readsAgain, setReadsAgain] = useState(false);
  const emptyUnread = rows.length === 0 && isEditing && (planLoading || planIsRead === false || readsAgain);
  const isBlank = rows.length === 0 && !emptyUnread;
  const isBlankRef = useRef(isBlank);
  isBlankRef.current = isBlank;
  // A plan read for another reason (undo, Ask AI, a refresh elsewhere in the app)
  // is laid under the coach's changes too. Each copy once: one that is on the
  // page already, or came during a save, is never brought back later.
  const autosaveAdopt = autosave.adopt;
  const { rebaselineToConflict } = autosave;
  useEffect(() => {
    layNewestRef.current = rebaselineToConflict;
    if (!autosaveEnabled || !existingPlan || laidPlanRef.current === existingPlan) return;
    if (autosaveAdopt(serverCopyOf(existingPlan))) laidPlanRef.current = existingPlan;
  }, [autosaveEnabled, existingPlan, autosaveAdopt, rebaselineToConflict]);
  useEffect(() => {
    if (!autosaveEnabled) return undefined;
    return navigation.addListener('focus', () => {
      if (!isBlankRef.current) return;
      setReadsAgain(true);
      void refetchPlan({ cancelRefetch: false }).then((read) => {
        // Laid here, in the same drawing: the sentence is not seen between the read and its exercises.
        if (read?.data?.exercises && read.data !== laidPlanRef.current && autosaveAdopt(serverCopyOf(read.data))) laidPlanRef.current = read.data;
        setReadsAgain(false);
      });
    });
  }, [autosaveEnabled, autosaveAdopt, navigation, refetchPlan]);

  /** The whole of a plan the server has just made, as it is there. */
  const drawPlan = useCallback((plan: WorkoutPlan) => {
    const meta = planMeta(plan);
    setName(meta.name);
    setType(meta.type);
    if (meta.minutes !== undefined) setDuration(boxOf(meta.minutes));
    setRows(plan.exercises.map(draftRow));
  }, []);

  // U3 (AIB-FINISH-127): Ask AI on a new workout runs the same save (a blank name becomes NEW_WORKOUT_NAME), then reopens the
  // screen on the saved plan with the field open: the save, close and reopen the coach used to do by hand.
  const [aiSaveError, setAiSaveError] = useState<string | null>(null);
  /** What the save on its way, or the last one, was asked for: the button of the page ("save"), a first exercise, or Ask AI. */
  const [askedFor, setAskedFor] = useState<'save' | 'add' | 'ai'>('save');
  const [firstFailed, setFirstFailed] = useState(false);

  /** The page as last drawn: a save takes what stands on it once it is shut. */
  const pageRef = useRef({ name, type, duration, rows });
  pageRef.current = { name, type, duration, rows };
  /** A page makes one workout, however often it is asked to: the one it made, and whether it has asked for one. */
  const madeRef = useRef<WorkoutPlan | undefined>(undefined);
  const askedRef = useRef(false);
  const statusRef = useRef<AiBuilderStatus | undefined>(route.params?.roman);
  const { close: closeAdding } = adding;
  // REAL-MENDS-1: a workout that was made for Roman alone goes again when its page is left with nothing in it. It is known by how its
  // page opens: on a saved workout, with Roman's field, and no client's copy. `openedRef`: the saved one stands in the place of this page.
  const openedRef = useRef(false);
  /** Roman's change was sent and no answer came: it may still arrive, so the workout stays. */
  const mayComeRef = useRef(false);
  const madeForRoman = Boolean(route.params?.openAi) && !clientId ? planId : undefined;
  const dropEmpty = useCallback(() => {
    const id = madeForRoman ?? madeRef.current?.id;
    const page = pageRef.current;
    const blank = page.rows.length === 0 && ['', NEW_WORKOUT_NAME].includes(page.name.trim()) && !page.duration.trim() && page.type === 'strength';
    if (id && blank && !autosaveHasPendingRef.current && !openedRef.current && !mayComeRef.current) void dropIfEmpty(qc, id);
  }, [madeForRoman, qc]);
  useEffect(() => {
    const signedIn = signInNow();
    // A moment later, so that only a page that has really gone counts. A save that still runs does it when it ends (onSave).
    return () => { setTimeout(() => { if (pageGoneRef.current && !savingRef.current && signInNow() === signedIn) dropEmpty(); }, 0); };
  }, [dropEmpty]);
  /**
   * The save of a whole page: a new workout, or with autosave switched off any. One that exists and saves by itself has none.
   * BUILDER-TOP-2-M: the first exercise makes a new workout ("add"), which then opens as the saved one in the place of this page.
   */
  const onSave = useCallback(async (why: 'save' | 'add' | 'ai' = 'save') => {
    if (savingRef.current || historyGateRef.current || !(name.trim() || why !== 'save')) return;
    setAskedFor(why);
    setAiSaveError(null);
    setFirstFailed(false);
    // The coach has signed out: nothing more is sent, and nothing is said over the sign-in page.
    const signedIn = signInNow();
    const isOver = () => signInNow() !== signedIn;
    let answered: () => void = () => undefined;
    const save = new Promise<void>((done) => { answered = done; });
    if (planId) savesOnTheirWay.set(planId, save);
    const ended = () => {
      if (savesOnTheirWay.get(planId ?? madeRef.current?.id ?? '') === save) savesOnTheirWay.delete(planId ?? madeRef.current?.id ?? '');
      answered();
    };
    try {
      await shutPage();
      const page = pageRef.current;
      const input = { name: page.name.trim() || name.trim() || NEW_WORKOUT_NAME, type: page.type };
      const minutes = minutesOf(page.duration);
      const makes = !planId && !madeRef.current;
      const askedBefore = askedRef.current;
      if (makes) {
        askedRef.current = true;
        madeRef.current = await createMut.mutateAsync({ ...input, duration_estimate_minutes: minutes ?? undefined });
      }
      const id = planId ?? madeRef.current?.id;
      if (!id || isOver()) return;
      savesOnTheirWay.set(id, save);
      // One that was asked for before, its answer lost, is given back as it was asked for then.
      const plan = !makes || askedBefore
        ? await updateMut.mutateAsync({ planId: id, input: { ...input, duration_estimate_minutes: minutes } })
        : madeRef.current;
      if (isOver()) return;
      // MWB-4 #237 R14 (D-001): the fuller payload (incl. weight_lbs + superset_group_id) is gated on `featureFlags.mwbAutosave`:
      // with the flag OFF the body is byte-identical to the legacy base-branch shape.
      const saved = await setExercisesMut.mutateAsync({ planId: id, rows: buildSetExercisesPayload(page.rows, featureFlags.mwbAutosave), plan });
      if (isOver()) return;
      if (why === 'add' && plan) {
        // It opens with what was just saved: the page is not empty for a moment. Not while the page that added the exercises still
        // slides away over this one.
        if (Array.isArray(saved) && saved.length === page.rows.length) qc.setQueryData<WorkoutPlan>(['workout-plans', id], { ...plan, exercises: saved });
        await new Promise<void>((gone) => {
          const late = setTimeout(gone, WINDOW_LEAVES_MS);
          closeAdding(() => { clearTimeout(late); gone(); });
        });
      }
      ended();
      if (why === 'save' && !featureFlags.mwbAutosave) Alert.alert('Plan saved', 'Workout plan saved successfully.');
      // Left meanwhile with Back: the page on top now is another one, and is neither replaced nor closed. A question that still
      // stands is answered first.
      const stands = !(await askingRef.current) && !pageGoneRef.current && !isOver();
      savedRef.current = stands;
      openedRef.current = stands;
      if (stands) {
        // This page and no other, as "Leave" does: one that lies on top of it stays there, and Ask AI does not open over that.
        const saves = why === 'ai' && (navigation.isFocused?.() ?? true) ? { planId: id, openAi: true, roman: statusRef.current } : { planId: id, y: room.y, roman: statusRef.current };
        navigation.dispatch({ ...(why === 'save' ? CommonActions.goBack() : StackActions.replace(route.name, saves)), target: navigation.getState().key });
      }
      savedRef.current = false;
    } catch {
      if (isOver()) return;
      // Left meanwhile: nobody would read it on this page, so the phone's own window says it.
      if (pageGoneRef.current || !featureFlags.mwbAutosave) Alert.alert('Could not save workout', 'The workout could not be saved. Try again in a moment.');
      else if (why === 'ai') setAiSaveError(NEW_WORKOUT_SAVE_FAILED);
      else setFirstFailed(true);
    } finally {
      ended();
      openPage();
      if (pageGoneRef.current && !isOver()) dropEmpty();
    }
  }, [closeAdding, createMut, dropEmpty, name, navigation, openPage, planId, qc, room, route.name, setExercisesMut, shutPage, updateMut]);
  saveNewRef.current = featureFlags.mwbAutosave && !isEditing ? () => void onSave('add') : null;

  // MWB-4 #237 R10 (P1): the status pill renders the hook's own `autosave.status`
  // EXCEPT when the replay's forced refetch has hard-failed — then we render the
  // recoverable 'conflict' state ("Edited elsewhere — tap to refresh") so the
  // coach has a visible, calm path out while Undo stays off. The hook's
  // status does not model a refetch failure (it tracks the send lifecycle), so
  // the screen owns this overlay. When the failed state is active the pill's tap
  // re-runs the refetch (`runReplayRefetch`); otherwise it retries the flush as
  // before.
  // Adopt a server head the history request produced (or found), then fold
  // the matching server copy into the screen. The order is the B-328-5 fix:
  // the hook adopts first, and the screen state changes ONLY when the hook
  // accepted it, so a refused adoption can never overwrite live edits.
  const settleHistoryHead = useCallback(
    async (args: {
      direction: HistoryDirection;
      head: number;
      lockToken: string;
      expectedHead: number;
      outcome: HistoryOutcome;
    }): Promise<void> => {
      const fresh = await refetchPlan().catch(() => null);
      const plan = fresh && !fresh.isError ? fresh.data : undefined;
      if (!plan) {
        // The server moved but its copy did not load: stay read-only and offer
        // Check again (the same refetch).
        setHistoryGate({ phase: 'reload', ...args });
        setHistoryNotice(
          args.outcome === 'applied'
            ? HISTORY_REFRESH_FAILED
            : 'This workout was changed in another session, and the latest version did not load. Editing is paused so nothing is lost. Check your connection, then tap Check again.',
        );
        return;
      }
      const adopted = autosave.adoptServerHead({
        headRevisionIndex: args.head,
        lockToken: args.lockToken,
        serverCopy: serverCopyOf(plan),
      });
      if (!adopted) {
        // A save is still in flight or queued. Leave the screen as it is and
        // let the replay-adoption path fold server truth in once it settles.
        runReplayRefetch();
        setHistoryNotice(
          'The change went through on the server. The latest saved version loads as soon as your last edit finishes saving.',
        );
        setHistoryGate(null);
        return;
      }
      if (args.outcome === 'applied') {
        // The head this request left becomes the opposite step's target.
        if (args.direction === 'undo') {
          setUndoStack(undoStackRef.current.slice(0, -1));
          setRedoStack([...redoStackRef.current, args.expectedHead]);
        } else {
          setRedoStack(redoStackRef.current.slice(0, -1));
          setUndoStack([...undoStackRef.current, args.expectedHead]);
        }
      } else {
        // Another session moved the plan: the session history no longer
        // describes it.
        setUndoStack([]);
        setRedoStack([]);
      }
      drawPlan(plan);
      setHistoryNotice(
        args.outcome === 'elsewhere'
          ? HISTORY_EDITED_ELSEWHERE
          : args.direction === 'undo'
            ? HISTORY_CONFIRMED_UNDO
            : HISTORY_CONFIRMED_REDO,
      );
      setHistoryGate(null);
    },
    [
      refetchPlan,
      autosave,
      drawPlan,
      runReplayRefetch,
      setHistoryGate,
      setUndoStack,
      setRedoStack,
    ],
  );

  // Send one fenced history request and resolve its outcome. `isRetry` marks a
  // Check again after an unknown outcome: there a 409 `undo_head_moved` whose
  // head is exactly one step ahead means the earlier request landed.
  const sendHistoryRequest = useCallback(
    async (args: {
      direction: HistoryDirection;
      target: number;
      expectedHead: number;
      isRetry: boolean;
    }): Promise<void> => {
      if (!planId) return;
      const { direction, target, expectedHead, isRetry } = args;
      let res: { head_revision_index: number; lock_token: string };
      try {
        res = await workoutAutosaveApi.undo(planId, {
          to_revision_index: target,
          expected_head_index: expectedHead,
        });
      } catch (err) {
        if (err instanceof WorkoutAutosaveApiError && err.headMoved) {
          const moved = err.headMoved;
          await settleHistoryHead({
            direction,
            head: moved.head_revision_index,
            lockToken: moved.lock_token,
            expectedHead,
            outcome:
              isRetry && moved.head_revision_index === expectedHead + 1
                ? 'applied'
                : 'elsewhere',
          });
          return;
        }
        // B-356-2: on Check again the earlier request may have landed, so
        // only a 200 or a parsed head-moved answer settles it. Any refusal of
        // the retry keeps editing paused; it says nothing about the first.
        if (isRetry || isUnknownHistoryOutcome(err)) {
          setHistoryGate({ phase: 'unconfirmed', direction, target, expectedHead });
          setHistoryNotice(describeUnconfirmedHistory(err, direction).message);
          return;
        }
        const f = describeHistoryFailure(err, direction);
        setHistoryNotice(f.message);
        if (f.dropHistory) {
          if (direction === 'undo') setUndoStack([]);
          else setRedoStack([]);
        }
        setHistoryGate(null);
        return;
      }
      await settleHistoryHead({
        direction,
        head: res.head_revision_index,
        lockToken: res.lock_token,
        expectedHead,
        outcome: 'applied',
      });
    },
    [planId, settleHistoryHead, setHistoryGate, setUndoStack, setRedoStack],
  );

  const runHistoryStep = useCallback(
    async (direction: HistoryDirection) => {
      if (!autosaveEnabled || !planId || rests() || overRef.current) return;
      // Raise the barrier BEFORE the flush (B-328-5): from here on nothing the
      // coach does can change the working copy until the outcome is known.
      setHistoryGate({ phase: 'running' });
      setHistoryNotice(null);
      let sent: { target: number; expectedHead: number } | null = null;
      try {
        // Land any buffered edit first so the undo never discards it (that
        // save becomes the newest undo step, read below from the ref).
        await autosave.flush();
        if (autosaveHasPendingRef.current) {
          setHistoryNotice(HISTORY_WAIT_FOR_SAVE);
          return;
        }
        const stack = direction === 'undo' ? undoStackRef.current : redoStackRef.current;
        const target = stack[stack.length - 1];
        if (target === undefined) return;
        sent = { target, expectedHead: autosave.readHead().index };
        await sendHistoryRequest({ direction, ...sent, isRetry: false });
      } catch (err) {
        if (sent) {
          // The request may have landed: keep the barrier and offer Check again.
          setHistoryGate({ phase: 'unconfirmed', direction, ...sent });
          setHistoryNotice(describeUnconfirmedHistory(err, direction).message);
        } else {
          setHistoryNotice(describeHistoryFailure(err, direction).message);
        }
      } finally {
        // Read the ref through a helper: the entry guard narrowed
        // `historyGateRef.current` to null, but the awaits above moved it.
        if (historyGatePhase(historyGateRef) === 'running') setHistoryGate(null);
      }
    },
    [autosaveEnabled, planId, autosave, rests, sendHistoryRequest, setHistoryGate],
  );

  // Check again: resolve an unknown outcome with the SAME fence (never a fresh
  // restore), or retry loading the copy of a head that already moved.
  const checkHistoryAgain = useCallback(async () => {
    const gate = historyGateRef.current;
    if (!gate || gate.phase === 'running') return;
    setHistoryGate({ phase: 'running' });
    try {
      if (gate.phase === 'unconfirmed') {
        await sendHistoryRequest({
          direction: gate.direction,
          target: gate.target,
          expectedHead: gate.expectedHead,
          isRetry: true,
        });
      } else {
        await settleHistoryHead({
          direction: gate.direction,
          head: gate.head,
          lockToken: gate.lockToken,
          expectedHead: gate.expectedHead,
          outcome: gate.outcome,
        });
      }
    } catch (err) {
      setHistoryNotice(describeUnconfirmedHistory(err, gate.direction).message);
      setHistoryGate(gate);
    } finally {
      if (historyGateRef.current?.phase === 'running') setHistoryGate(gate);
    }
  }, [sendHistoryRequest, settleHistoryHead, setHistoryGate]);

  // AIB-5 Ask AI: flush edits before a proposal. After apply adopt the AWAITED fresh plan (never the cached copy): a head token lets the header
  // Undo revert it; without one (b#809: plan id only) the fresh copy is the baseline and history resets. A failed read uses the refresh path.
  const [romanDone, setRomanDone] = useState<{ words: string; undo: boolean } | null>(null); // Roman says it for ten seconds
  const aiPrepare = useCallback(async () => {
    if (!autosaveEnabled || historyGateRef.current || savingRef.current) return { ok: false };
    await autosave.flush();
    if (autosaveHasPendingRef.current) return { ok: false };
    const token = autosave.readHead().lockToken;
    const page = pageRef.current;
    const content = JSON.stringify([page.name, page.type, buildSetExercisesPayload(page.rows, true)]);
    return { ok: true, lockToken: token && token !== AUTOSAVE_BOOTSTRAP_LOCK_TOKEN ? token : undefined, content, rows: page.rows.length };
  }, [autosaveEnabled, autosave]);
  const aiOnApplied = useCallback(
    async (ref: AiBuilderRef, count: number) => {
      const before = autosave.readHead().index;
      const [token, head] = [ref?.lock_token, ref?.revision_index];
      const wasBlank = pageRef.current.rows.length === 0;
      let late: ReturnType<typeof setTimeout> | undefined;
      const waited = new Promise<null>((none) => { late = setTimeout(() => none(null), READ_WAITS_MS); });
      const fresh = await Promise.race([refetchPlan(), waited]).catch(() => null);
      clearTimeout(late);
      const plan = fresh && !fresh.isError ? fresh.data : undefined;
      const serverCopy = plan ? serverCopyOf(plan) : null;
      const adopted = !!serverCopy && !!token && head !== undefined && autosave.adoptServerHead({ headRevisionIndex: head, lockToken: token, serverCopy });
      setRomanDone({ words: doneWords(count, (wasBlank && plan?.exercises.length) || undefined), undo: adopted });
      if (!plan || !serverCopy) return runReplayRefetch();
      setUndoStack(adopted ? [...undoStackRef.current, before] : []);
      setRedoStack([]);
      // Without a head to stand on, what the coach has typed since goes over the new plan.
      if (adopted) drawPlan(plan);
      else autosave.adopt(serverCopy);
    },
    [autosave, refetchPlan, drawPlan, runReplayRefetch, setUndoStack, setRedoStack],
  );
  // Job 6 (AIB-FINISH-127): a client's copy. Ask AI sends client_id; the server checks the link and consent and uses that
  // client's consultation limits. The copy reaches the client only through the Assign button in ClientCopyBar.
  const clientFirst = route.params?.clientName?.trim().split(/\s+/)[0] || 'this client';
  const ai = useAiBuilder({ planId, isBlank, prepare: aiPrepare, onApplied: aiOnApplied, clientId, known: route.params?.roman, held: romanRef });
  statusRef.current = ai.status ?? undefined;
  mayComeRef.current = mayComeRef.current || ai.unanswered;
  const wish = useWish(ai);
  const { write: writeWish, setOpen: setAsks, open: asks } = wish;
  useEffect(() => {
    if (!romanDone) return undefined;
    writeWish('');
    const t = setTimeout(() => setRomanDone(null), 10_000);
    return () => clearTimeout(t);
  }, [romanDone, writeWish]);
  /** Roman works, a draft waits for the yes, or the yes is on its way: the coach's own rows, name, days and Undo rest. */
  const romanWorks = ai.phase !== 'idle';
  const { proposal, refs, hush } = ai;
  const draft = useMemo(() => (proposal ? placeChanges(rows, proposal.changes, refs) : null), [proposal, rows, refs]);
  // The names of what Roman brings in. The coach's own rows have theirs, and the server has only a stand-in for some of them.
  useEffect(() => proposal?.changes.forEach(({ exercise: one }) => {
    if (one?.id && !names.get(one.id) && !pageRef.current.rows.some((r) => r.exercise_external_id === one.id)) names.set(one.id, one.name);
  }), [proposal, names]);
  // The coach goes on with the page: what Roman said has been read. What Roman says of a draft that still waits stays true.
  useEffect(() => { if (over && !proposal) hush(); }, [over, proposal, hush]);
  // Back closes the field first, as it ends "Reorder".
  useEffect(() => {
    if (!asks) return undefined;
    const back = BackHandler.addEventListener('hardwareBackPress', () => { setAsks(false); return true; });
    return () => back.remove();
  }, [asks, setAsks]);
  // Every way off this page, and to another day, asks first, once at a time (as BUILDER-ASKS-M does), then turns the draft down.
  const romanAsksRef = useRef(false);
  const { phase: romanPhase, unanswered, discard: discardDraft } = ai;
  const leaveRoman = useCallback((leave: () => void) => {
    if (romanPhase === 'applying' || romanAsksRef.current) return; // the answer says what the workout is now
    romanAsksRef.current = true;
    const stay = () => { romanAsksRef.current = false; };
    Alert.alert(unanswered ? DRAFT_WORDS.leaveLost : DRAFT_WORDS.leave, unanswered ? DRAFT_WORDS.mayStand : undefined, [
      { text: DRAFT_WORDS.stay, style: 'cancel', onPress: stay },
      { text: DRAFT_WORDS.go, style: 'destructive', onPress: () => { stay(); void discardDraft(); leave(); } },
    ], { onDismiss: stay });
  }, [romanPhase, unanswered, discardDraft]);
  usePreventRemove(romanWorks, ({ data }) => leaveRoman(() => { if (!pageGoneRef.current) navigation.dispatch({ ...data.action, target: navigation.getState().key }); }));
  // A new workout: with Ask AI on, the tap saves it first (onSave('ai') reopens the screen with the field open). Paused or out of
  // credits, the strip says so and nothing is saved.
  const aiOnNew = !isEditing && featureFlags.mwbAutosave;
  const savingNew = saving !== 'no' && askedFor === 'ai';
  const openAi = useCallback(() => {
    if ((!autosaveEnabled && !aiOnNew) || rests() || overRef.current) return;
    fireAiHaptic('light');
    pageArea.current?.scrollTo({ y: 0, animated: false });
    if (ai.status?.state !== 'on') return; // the strip says why Roman rests
    setWantsArrows(false);
    setRomanDone(null);
    if (aiOnNew) void onSave('ai');
    else setAsks(true);
  }, [autosaveEnabled, aiOnNew, ai.status?.state, onSave, pageArea, rests, setAsks]);
  // Arrival with openAi (Ask AI on a new workout, or New workout with AI in the library): once the plan has loaded, open the
  // field; on a new workout take the same path as a tap on the field. BUILDER-TOP-M: not over another page. It comes once that
  // one has slid away.
  const openAiOnArrival = useRef(route.params?.openAi === true);
  const wasOver = useRef(false);
  useEffect(() => {
    if (over) wasOver.current = true;
    if (!openAiOnArrival.current || over || !ai.visible || (isEditing ? !autosaveEnabled || planLoading : !aiOnNew)) return undefined;
    const arrive = () => { openAiOnArrival.current = false; openAi(); };
    if (!wasOver.current) return arrive();
    const gone = setTimeout(arrive, WINDOW_LEAVES_MS);
    return () => clearTimeout(gone);
  }, [ai.visible, isEditing, autosaveEnabled, planLoading, aiOnNew, over, openAi]);

  const historyBlocked =
    editorLocked ||
    autosave.replayInFlight ||
    replayRefetch !== 'idle';
  /** Undo and redo are off while a save runs too, and look as they did. */
  const historyOff = historyBlocked || saving !== 'no';
  const pillStatus = replayRefetch === 'failed' ? 'conflict' : saving === 'before' ? 'saving' : autosave.status;
  const onPillPress = useCallback(() => {
    if (historyGateRef.current) return;
    if (replayRefetch === 'failed') {
      runReplayRefetch();
      return;
    }
    void autosave.flush();
  }, [replayRefetch, runReplayRefetch, autosave]);

  // A removed workout keeps nobody from the other days: what was typed on it has no place to go to.
  const removed = isRemoved(autosave.refusal);
  const onlyOnPage = autosave.mirrorDegraded && autosave.hasPending && (!online || autosave.status === 'offline');
  stuckRef.current = pillStatus === 'conflict' || (!removed && (!!autosave.refusal || onlyOnPage));
  const goingRef = useRef<string | null>(null);
  const dayTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(dayTimer.current), []);
  /** Null: this page stays. */
  const goTo = useCallback((next: string | null) => {
    goingRef.current = next;
    overRef.current = next !== null;
    setGoing(next);
  }, []);
  // BUILDER-TOP-M: the ring goes to the day at once; what was typed here is saved, or kept on the phone, before its page opens in
  // the place of this one, and once more as this one goes (beforeRemove).
  const openDay = useCallback((next: string) => {
    if (romanRef.current) return next === planId ? undefined : leaveRoman(() => openDay(next));
    if ((overRef.current && goingRef.current === null) || historyGateRef.current || savingRef.current || stuckRef.current) return;
    clearTimeout(dayTimer.current);
    if (next === planId) return goTo(null);
    goTo(next);
    Keyboard.dismiss();
    void autosaveFlush();
    dayTimer.current = setTimeout(() => {
      if (rests() || stuckRef.current) return goTo(null);
      navigation.replace(route.name, { planId: next, roman: statusRef.current, ...(place && dayInProgram(qc, place.programId, next)) });
    }, DAY_OPENS_MS);
  }, [autosaveFlush, goTo, leaveRoman, navigation, place, planId, qc, rests, route.name]);

  // The minutes of a server that does not save them by themselves: once, when their part of the sheet closes. It may refuse them
  // (an older one lets only the head coach change a workout): the box goes back, and all else saves on.
  const sendMinutes = useCallback(async () => {
    if (!planId || !autosaveEnabled || minutesSave || !existingPlan || !durationTouchedRef.current) return;
    const minutes = minutesOf(pageRef.current.duration);
    try {
      await autosaveAnswered(planId);
      if (minutes !== existingPlan.duration_estimate_minutes) await updateMut.mutateAsync({ planId, input: { duration_estimate_minutes: minutes } });
    } catch {
      setDuration(boxOf(existingPlan.duration_estimate_minutes));
      Alert.alert('Could not save workout', 'The workout could not be saved. Try again in a moment.');
    }
    durationTouchedRef.current = false;
  }, [planId, autosaveEnabled, minutesSave, existingPlan, updateMut]);

  const nameRef = useRef<TextInput>(null);
  const rename = () => {
    pageArea.current?.scrollTo({ y: 0, animated: false });
    // Android gives the keyboard to the page only once the sheet's own window has closed.
    setTimeout(() => nameRef.current?.focus(), Platform.OS === 'android' ? 250 : 0);
  };
  const openLink = () => {
    if (rests() || overRef.current) return;
    overRef.current = true;
    setWantsArrows(false);
    linking.open(true);
  };
  /** A line runs once the sheet has gone: nothing lies over the page then. */
  const line = (key: string, words: string, run: () => void, off = false): MenuLine => ({ key, words, off, onPress: () => { if (otherRef.current) return; overRef.current = false; run(); } });
  const lines: MenuLine[] = [
    ...(ai.visible && (autosaveEnabled || aiOnNew) ? [line('ai', CHANGE_WORKOUT_PROMPT, openAi, buttonsOff || romanWorks)] : []),
    line('rename', 'Rename', rename, boxesOff || romanWorks),
    { key: 'minutes', words: 'Type and minutes', end: planLoading ? undefined : [typeWord(type), minutesOf(duration) && `${minutesOf(duration)} min`].filter(Boolean).join(', '), off: planLoading || buttonsOff || romanWorks, onPress: 'minutes' },
    line('link', 'Link as superset', openLink, buttonsOff || romanWorks || rows.length < 2),
    ...(autosaveEnabled ? [line('redo', 'Redo', () => void runHistoryStep('redo'), historyOff || romanWorks || redoStack.length === 0)] : []),
    ...(ai.visible && autosaveEnabled ? [line('history', 'History', () => { overRef.current = true; setRevisionsOpen(true); })] : []),
  ];

  // Only what is true: the phone has kept what was typed, and it is sent by itself.
  const keeps = autosaveEnabled && !editorLocked && !autosave.refusal && !planLoading && !autosave.mirrorDegraded;
  const [inFront, setInFront] = useState(() => navigation.isFocused?.() ?? true);
  useEffect(() => {
    if (!autosaveEnabled) return undefined;
    const told = [navigation.addListener('focus', () => setInFront(true)), navigation.addListener('blur', () => setInFront(false))];
    return () => told.forEach((stop) => stop?.());
  }, [autosaveEnabled, navigation]);
  useOfflineLine(keeps && inFront ? KEPT_WORDS : null);

  const savesNow = saving !== 'no' || autosave.hasPending || autosave.replayInFlight || replayRefetch === 'running' || pillStatus === 'saving' || pillStatus === 'syncing';
  // An empty name is never sent, so nothing beside it says "Saved".
  const nameless = isEditing && !planLoading && !name.trim();
  const saveWord = !isEditing ? (saving === 'no' ? 'Not saved yet' : 'Saving')
    : !autosaveEnabled ? null
      : historyBusy ? 'Working'
        : editorLocked || planLoading || nameless ? null
          : savesNow ? 'Saving' : 'Saved';

  // The answers of Undo, of Ask AI and of a first save that failed stand under the line; on a page that is scrolled away from it, in
  // the bar, where the arrow is. Why a save was refused stands under the line alone. The bar does not scroll, so its answers leave
  // room for what stands under them at any size of the phone's text.
  const [away, setAway] = useState((stoodAt ?? 0) > TOP_GONE);
  const { onScroll: keepBox } = fieldInView;
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    keepBox(e);
    if (!held) room.y = e.nativeEvent.contentOffset.y;
    setAway(e.nativeEvent.contentOffset.y > TOP_GONE);
  };
  const fine = historyNotice === HISTORY_CONFIRMED_UNDO || historyNotice === HISTORY_CONFIRMED_REDO;
  useEffect(() => {
    // Good news does not take the room of the list for good.
    const t = away && fine ? setTimeout(() => setHistoryNotice(null), 10_000) : undefined;
    return () => clearTimeout(t);
  }, [away, fine]);
  // ASK-ROMAN-BESIDE-M: where Roman is offered at all, the strip stands under the head, or on an open folding phone beside the plan.
  // From the open field on it stays under the bar; the head folds while the coach types, and on a short page until Roman is done.
  const romanHere = ai.visible && (autosaveEnabled || aiOnNew) && !planLoading && !(isEditing && rows.length === 0 && planIsRead === false);
  const wide = romanHere && width >= WIDE;
  const romanTalks = romanHere && (asks || romanWorks || romanDone !== null || ai.error !== null);
  const folded = romanHere && (asks || (romanTalks && !wide && height / fontScale < SHORT));
  const gone = folded || (away && !wide);
  const waits = romanWorks && !!proposal?.changes.length;
  // A strip that is taller than the page (a long answer in very large text) would keep its own buttons out of reach: it scrolls away.
  // It stays so while its draft is there, or each change taken out would pin it anew.
  const [tooTall, setTooTall] = useState<AiBuilderProposal | null>(null);
  const pinned = romanTalks && !wide && !(proposal && proposal === tooTall);
  const grows = gone ? BAR_GROWS : undefined;
  // For as long as there is something to save: an exercise, or a name whose "Create plan" was tapped.
  const unsaved = (firstFailed || !!aiSaveError) && (rows.length > 0 || (askedFor === 'save' && !!name.trim()));
  const answers = [
    autosave.refusal && !gone ? <Text key="refused" testID="mwb-autosave-refusal" accessibilityLiveRegion="polite" style={styles.answer}>{describeAutosaveRefusal(autosave.refusal)}</Text> : null,
    aiSaveError ? <Text key="ai" testID="ai-save-error" accessibilityRole="alert" maxFontSizeMultiplier={grows} style={styles.answer}>{aiSaveError}</Text> : null,
    historyNotice ? <Text key="undo" accessibilityLiveRegion="polite" maxFontSizeMultiplier={grows} style={styles.answer}>{historyNotice}</Text> : null,
    unsaved ? <Text key="unsaved" accessibilityRole="alert" maxFontSizeMultiplier={grows} style={styles.answer}>{UNSAVED_WORDS}</Text> : null,
    unsaved ? (
      <HapticPressable key="try" accessibilityRole="button" accessibilityLabel="Try again" onPress={() => void onSave(askedFor === 'ai' ? 'add' : askedFor)} style={styles.checkAgain}>
        <Text maxFontSizeMultiplier={grows} style={styles.answerWords}>Try again</Text>
      </HapticPressable>
    ) : null,
    historyGate && historyGate.phase !== 'running' ? (
      <HapticPressable key="again" accessibilityRole="button" accessibilityLabel="Check again" onPress={() => void checkHistoryAgain()} style={styles.checkAgain}>
        <Text maxFontSizeMultiplier={grows} style={styles.answerWords}>Check again</Text>
      </HapticPressable>
    ) : null,
  ].filter(Boolean);

  const savesItself = featureFlags.mwbAutosave;
  const addLine = online ? null : `Adding exercises needs a connection.${keeps ? ' Changes to sets, reps and load still save.' : ''}`;

  const romanMinutes = String(proposal?.changes.find((c) => c.op.duration_estimate_minutes)?.op.duration_estimate_minutes ?? duration);
  const strip = romanHere ? (
    <RomanStrip ai={ai} wish={wish} blank={rows.length === 0} prompt={savingNew ? NEW_WORKOUT_SAVING : rows.length === 0 ? NEW_WORKOUT_PROMPT : CHANGE_WORKOUT_PROMPT} hint={aiOnNew ? 'Saves this workout, then opens Ask Roman' : undefined}
      busy={savingNew} off={buttonsOff || emptyUnread} onOpen={openAi} done={romanDone} undoOff={historyOff} onUndo={() => { setRomanDone(null); void runHistoryStep('undo'); }} wide={wide} />
  ) : null;
  const head = (
    <BuilderMast name={name} nameRef={nameRef} locked={boxesOff || romanWorks} place={place} folded={folded} square={romanHere && !wide}
      onName={(next) => {
        if (shutRef.current || romanRef.current) return;
        metaTouchedRef.current = true;
        nameTypedRef.current = true;
        setName(next);
      }}
      save={{ word: waits ? DRAFT_WORDS.waits : saveWord, pill: !waits && autosaveEnabled && !historyBusy && (!nameless || removed || stuckRef.current) ? { status: pillStatus, lastSavedAt: autosave.lastSavedAt, mirrorDegraded: autosave.mirrorDegraded, refused: removed ? 'removed' : !!autosave.refusal } : null, onPress: onPillPress }}
      // Without autosave a tap would lose what was typed.
      days={place && planId && autosaveEnabled ? { planId, name: autosave.refusal ? existingPlan?.name ?? '' : name, going, onDay: openDay } : null}>
      {gone ? null : answers}
    </BuilderMast>
  );

  return (
    <KeyboardAvoidingView
      testID="builder-screen"
      keyboardVerticalOffset={keyboardOffset}
      onBlur={() => boxClosedRef.current?.()}
      style={[styles.screen, { paddingTop: insets.top + spacing.xs }]}
    >
      {/* COACH-BUILDER-C-M, BUILDER-TOP-M (K3 Style C, C_day): one forest top. Behind the clock and in the row of Back it never
          scrolls; the block with the workout's name scrolls away under them. */}
      <MastheadBand color={mast.ground} />
      <View style={[styles.behindClock, { height: insets.top + spacing.xs + 1 }]} />
      <BuilderBar words={isEditing ? 'Edit workout plan' : 'New workout plan'} place={place} named={gone && romanTalks ? name.trim() : ''} onBack={() => (arrows ? setWantsArrows(false) : asks ? setAsks(false) : navigation.goBack())}
        onUndo={autosaveEnabled ? () => void runHistoryStep('undo') : null} undoOff={historyBlocked || romanWorks || undoStack.length === 0} undoHeld={saving !== 'no'}
        onMenu={() => {
          if (overRef.current) return;
          overRef.current = true;
          Keyboard.dismiss();
          menu.open(true);
        }}>
        {gone && answers.length ? answers : null}
      </BuilderBar>
      {/* Round what scrolls: on Android the six dots and the page's own scroll know of each other only so. */}
      {wide ? <View style={styles.wideHead}>{head}</View> : null}
      <View style={styles.columns}>
      {wide ? strip : null}
      <View style={styles.scrolls}>
      <GestureHandlerRootView style={styles.scrolls}>
      <ScrollView {...fieldInView} onScroll={onScroll} scrollEnabled={!held} testID="builder-page" stickyHeaderIndices={pinned ? [1] : undefined} contentOffset={stoodAt === undefined ? undefined : { x: 0, y: stoodAt }} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled"
        onLayout={(e) => { fieldInView.onLayout(e); room.height = e.nativeEvent.layout.height; }}
        onContentSizeChange={(_width, height) => { fieldInView.onContentSizeChange(); room.all = height; }}>
        {wide ? null : head}
        {/* The second child, so that it can stay under the bar: React Native counts the children that are there. */}
        {romanHere && !wide ? <View style={styles.strip} onLayout={(e) => { if (proposal && ai.full && e.nativeEvent.layout.height > room.height) setTooTall(proposal); }}>{strip}</View> : null}
        <UnderRoman ai={ai} wish={wish} />

        {clientId && planId && autosaveEnabled ? <ClientCopyBar planId={planId} clientId={clientId} firstName={clientFirst} prepare={aiPrepare} rests={romanWorks}
          onSaid={(end) => { if (end > room.y + room.height) pageArea.current?.scrollTo({ y: end - room.height, animated: false }); }} /> : null}
        {planLoading ? (
          <View testID="mwb-plan-loading" accessibilityLiveRegion="polite" style={[styles.card, styles.unread]}>
            <Text style={[typography.body, { color: sc.textPrimary }]}>
              {planLoadFailed
                ? 'This workout plan could not be loaded. Check your connection and try again.'
                : 'Loading workout plan'}
            </Text>
            {planLoadFailed ? (
              <HapticPressable
                accessibilityRole="button"
                accessibilityLabel="Try loading the workout plan again"
                onPress={() => void refetchPlan()}
                style={styles.tryAgain}
              >
                <Text style={[typography.bodyMd, { color: sc.accentText }]}>Try again</Text>
              </HapticPressable>
            ) : null}
          </View>
        ) : null}

        {rows.length || draft?.lines.length ? (
          <View style={[styles.overRows, waits && styles.overDraft, width / fontScale < 170 && styles.stacked]}>
            <Overline style={styles.count} accessibilityRole="header">{draft && waits ? workoutLine(countIn(draft, ai.isIn), ai.full && ai.acceptedIds.length === proposal?.changes.length ? romanMinutes : '') : workoutLine(rows.length, duration)}</Overline>
            {waits ? <Text style={[styles.reorderWord, styles.reorderRoom]}>{DRAFT_WORDS.draft}</Text> : rows.length > 1 && !romanWorks ? (
              <HapticPressable testID="builder-reorder" accessibilityRole="button" accessibilityState={{ disabled: buttonsOff }} disabled={buttonsOff} onPress={() => setWantsArrows(!arrows)}
                containerStyle={styles.reorderRoom} style={[styles.reorder, editorLocked && styles.dim]}>
                <Text style={styles.reorderWord}>{arrows ? 'Done' : 'Reorder'}</Text>
              </HapticPressable>
            ) : null}
          </View>
        ) : <Overline style={[styles.sectionHeading, romanHere && styles.noRule]} accessibilityRole="header">Exercises</Overline>}

        <View testID="builder-list" onLayout={({ nativeEvent: { layout: at } }) => { rowsEnd.current = rows.length ? at.y + at.height : at.y; room.list = at.y; }}>
          {draft ? (
            <RomanDraftRows ai={ai} draft={draft} names={names} plan={{ name: name.trim(), type, minutes: minutesOf(duration) }} clientFirst={clientId ? clientFirst : undefined} />
          ) : rows.length === 0 ? (
            planLoading || romanWorks ? null : (
              <Text style={[typography.body, styles.none]}>{emptyUnread ? 'Loading workout plan' : `No exercises yet.${asks ? '' : ' Add the first one below.'}`}</Text>
            )
          ) : (
            <BuilderRows rows={rows} names={names} off={buttonsOff || romanWorks} dim={editorLocked} arrows={arrows} fresh={linked} page={room} onHold={setHeld}
              onOpen={openExercise} onPlace={placeRow} onMove={moveRow} />
          )}
          {ai.phase === 'thinking' ? <RomanWaitingRows /> : null}
        </View>

        {/* A new workout is made by its first exercise. One that has only a name yet is made here. */}
        {savesItself && !isEditing && rows.length === 0 && name.trim() ? (
          <HapticPressable testID="builder-save" accessibilityRole="button" accessibilityState={{ disabled: buttonsOff }} disabled={buttonsOff} onPress={() => void onSave()}
            containerStyle={styles.addRoom} style={styles.add}>
            <Text style={[typography.bodyMd, { color: sc.accentText }]}>Create plan</Text>
          </HapticPressable>
        ) : null}
        {/* With autosave switched off nothing saves by itself: the button that saves is the filled one, at the end of the list, and
            "Add exercise" stands outlined over it. */}
        {savesItself ? null : (
          <>
            {addLine ? <Text testID="builder-add-line" accessibilityLiveRegion="polite" style={styles.addLine}>{addLine}</Text> : null}
            <HapticPressable testID="builder-add" accessibilityRole="button" accessibilityState={{ disabled: buttonsOff || !online }} disabled={buttonsOff || !online}
              onPress={openPicker} containerStyle={styles.addRoom} style={[styles.add, !online && styles.addOff]}>
              <Text style={[typography.bodyMd, { color: online ? sc.accentText : sc.textOnDisabled }]}>Add exercise</Text>
            </HapticPressable>
            <PrimaryButton testID="builder-save" label={isEditing ? 'Save changes' : 'Create plan'} disabled={!name.trim() || planLoading || saving !== 'no'}
              loading={saving !== 'no'} onPress={() => void onSave()} style={styles.saveBtn} />
          </>
        )}
      </ScrollView>
      </GestureHandlerRootView>
      {savesItself && !romanWorks && !asks ? <BuilderFoot line={addLine} off={editorLocked} busy={saving !== 'no'} onAdd={openPicker} /> : null}
      </View>
      </View>
      <BuilderMenu window={menu} lines={lines}
        details={{
          type, minutes: duration, off: boxesOff, onDone: () => void sendMinutes(),
          onType: (next) => {
            if (rests()) return;
            metaTouchedRef.current = true;
            setType(next);
          },
          onMinutes: (next) => {
            if (historyGateRef.current || shutRef.current || romanRef.current) return;
            metaTouchedRef.current = true;
            durationTouchedRef.current = true;
            setDuration(next);
          },
        }} />
      {revisionsOpen && planId ? <RevisionHistorySheet planId={planId} onClose={() => setRevisionsOpen(false)} sc={sc} /> : null}
      {/* Inside the view that hears a box close, as the cards were. */}
      <BuilderExercisePage open={openRow} rows={rows} names={names} title={name.trim() || existingPlan?.name || 'New workout'} clientName={(clientId && route.params?.clientName) || null}
        ofProgram={!!existingPlan?.program_id} keepsLoad={featureFlags.mwbAutosave} busy={saving !== 'no' ? 'Saving' : editorLocked ? 'Working' : null} buttonsOff={buttonsOff} boxesOff={boxesOff}
        paused={editorLocked && !historyBusy} pill={autosaveEnabled ? { status: pillStatus, mirrorDegraded: autosave.mirrorDegraded, refused: removed ? 'removed' : !!autosave.refusal } : null} onPill={onPillPress}
        onChange={(ids, patch) => ids.forEach((id) => updateRow(id, patch))} onSwap={swapRow} onRemove={removeRow} onClose={closeExercise} />
      {adding.there ? (
        <ExercisePicker key={`add-${adding.opening}`} visible={adding.visible} onGone={adding.onGone} title={name.trim()} under={place ? placeWords(place) : undefined} rows={rows} ofProgram={!!existingPlan?.program_id} busy={buttonsOff} onAdd={addExercises}
          onClose={() => adding.close()}
          onSupport={() => adding.close(() => openSupportFrom(navigation))} // the support inbox opens on the page under it, and its chat over that: so it goes first
        />
      ) : null}
      {linking.there ? (
        <SupersetPage key={`link-${linking.opening}`} visible={linking.visible} onGone={linking.onGone} rows={rows} names={names} clientFirst={clientId ? firstNameOrNull(route.params?.clientName) : null}
          off={buttonsOff} onLink={linkTicked} onClose={() => linking.close()} />
      ) : null}
    </KeyboardAvoidingView>
  );
}

function makeStyles(sc: SemanticTokens) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: sc.bgPrimary },
    content: { paddingHorizontal: layout.gutter, paddingBottom: spacing["2xl"] },
    // The strip of the forest top behind the clock.
    behindClock: { position: 'absolute', top: 0, left: 0, right: 0, backgroundColor: mast.ground },
    answerWords: { ...typography.bodySmall, fontSize: 14, color: mast.ink },
    answer: { ...typography.bodySmall, fontSize: 14, color: mast.ink, marginTop: spacing.sm },
    checkAgain: {
      alignSelf: 'flex-start', minHeight: layout.touchMin, marginTop: spacing.sm, paddingHorizontal: spacing.lg, alignItems: 'center', justifyContent: 'center',
      borderWidth: 1, borderColor: mast.line, borderRadius: radius.chip,
    },
    pressed: { opacity: 0.6 },
    dim: { opacity: 0.5 },
    strip: { marginHorizontal: -layout.gutter },
    none: { color: sc.textMuted },
    // Two columns: the head keeps to its own room, or the green over it would lie on the bar.
    wideHead: { paddingHorizontal: layout.gutter, overflow: 'hidden' },
    columns: { flex: 1, flexDirection: 'row' },
    card: { backgroundColor: sc.bgSurface, borderWidth: StyleSheet.hairlineWidth, borderColor: sc.border, borderRadius: radius.card, padding: spacing.lg },
    unread: { gap: spacing.md, marginBottom: spacing.md },
    tryAgain: { minHeight: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: sc.accent, borderRadius: radius.button },
    sectionHeading: sectionHead(sc),
    scrolls: { flex: 1 },
    // The first row brings its own hairline. The count turns beside "Reorder"; without room for its longest word it stands over it.
    overRows: { flexDirection: 'row', alignItems: 'center', columnGap: spacing.md, minHeight: layout.touchMin, marginTop: 10, marginBottom: spacing.sm },
    overDraft: { minHeight: 0, marginTop: 18, marginBottom: 14 },
    noRule: { borderBottomWidth: 0 },
    stacked: { flexDirection: 'column', alignItems: 'stretch' },
    count: { color: sc.textMuted, marginBottom: 0, flexGrow: 1, flexShrink: 1 },
    reorderRoom: { flexShrink: 0 },
    reorder: { minWidth: layout.touchMin, minHeight: layout.touchMin, alignItems: 'flex-end', justifyContent: 'center', paddingHorizontal: spacing.xs },
    reorderWord: { ...typography.bodySmall, fontSize: 13, fontFamily: 'Inter_600SemiBold', fontWeight: '600', color: sc.accentText },
    addLine: { ...typography.bodySmall, color: sc.textPrimary, textAlign: 'center', marginTop: spacing.lg },
    addRoom: { marginTop: spacing.lg },
    add: { minHeight: layout.buttonHeight, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: sc.accent, borderRadius: radius.button },
    addOff: { backgroundColor: sc.disabledBg, borderColor: sc.disabledBg },
    saveBtn: { marginTop: spacing['2xl'] },
  });
}
