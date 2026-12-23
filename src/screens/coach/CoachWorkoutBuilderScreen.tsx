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
 * Exercise rows are populated by searching the ExerciseDB-backed
 * catalog via useExerciseSearch. Reorder is intentionally simple —
 * up/down arrow buttons on each row instead of pulling in a
 * drag-and-drop dependency. Sets, reps_or_duration_seconds and rest are
 * inline numeric inputs; the note for the client is a text box under them.
 *
 * Palette note: every color comes from useTheme() semantic tokens, including
 * the primary action's accent fill and its on-accent label.
 *
 * MWB-4 (autosave, flag `EXPO_PUBLIC_FF_MWB_AUTOSAVE`, default OFF): when the
 * flag is ON the screen ALSO mounts a Google-Docs-style autosave — a debounced
 * op-diff (workoutBuilderAutosaveDiff) is streamed to the MWB-3 backend through
 * useAutosave, an offline mirror lets an in-flight edit survive an app kill, a
 * 409 rebases by refetching the plan, and a calm save-state pill rides in the
 * header. When the flag is OFF the autosave hook is mounted with `enabled:
 * false` (fully inert — no timers, no network, no mirror) and the screen behaves
 * byte-identically to its legacy explicit-Save (PUT replace-all) form. The
 * explicit Save button stays in BOTH modes as the big-save fallback.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import { RouteProp, useNavigation, useRoute, type ParamListBase } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import type { Exercise } from '../../api/exerciseLibraryApi';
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
import { useExerciseSearch } from '../../hooks/useExerciseLibrary';
import { layout, radius, schemeCard, schemeCardOutline, spacing, typography } from '../../theme/tokens';
import HapticPressable from '../../components/HapticPressable';
import { Overline, PrimaryButton, ScreenTopBar, useScreenInsets } from '../../ui';
import type { SemanticTokens } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeProvider';
import { featureFlags } from '../../config/featureFlags';
import { autosaveAnswered, savesOnTheirWay, useAutosave, type AutosaveNewest } from '../../hooks/useAutosave';
import { generateClientId } from '../../utils/clientId';
import AutosaveStatusPill from '../../components/workout/AutosaveStatusPill';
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
import { describeAutosaveRefusal } from './workoutBuilderAccess';
import CoachExerciseName from '../../components/coach/workout-builder/CoachExerciseName';
import RowNoteInput, { createFoundNames } from '../../components/coach/workout-builder/RowNoteInput';
import LoadFailedNotice from '../../components/coach/LoadFailedNotice';
import AiBuilderSheet from '../../components/coach/ai-builder/AiBuilderSheet';
import { ClientCopyBar } from '../../components/coach/ai-entry/ClientCopyBar';
import { AiMomentumLine, AiWinToast } from '../../components/coach/ai-builder/AiFunLayer';
import { fireAiHaptic, useAiBuilder } from '../../components/coach/ai-builder/useAiBuilder';
import type { AiBuilderRef } from '../../api/aiBuilderApi';
import { appliedToast, NEW_WORKOUT_NAME, NEW_WORKOUT_PROMPT, NEW_WORKOUT_SAVE_FAILED, NEW_WORKOUT_SAVING } from '../../components/coach/ai-builder/aiBuilderCopy';
import { unitField, unitOf, type ExerciseUnit } from '../../utils/workout/exerciseUnit';
import { noteRoom, noteToSave, readRowNote } from '../../utils/coach/exerciseNote';
import { useScreenAreaKeyboardOffset } from '../../ui/layout/ScreenArea';
import { KeyboardAvoidingView } from '../../ui/layout/KeyboardAvoidingView';

/** BUILDER-SAVE-M: how long a save waits for a box that never says that it has closed. */
const BOX_CLOSES_MS = 400;

/** Taps on Try again closer together than this are one tap. */
const RETRY_TAPS_MS = 500;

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

/** openAi (AIB-FINISH-127): open Ask AI on arrival; a new workout is saved first (Ask AI works on a saved plan). */
type RouteParam = { planId?: string; openAi?: boolean; clientId?: string; clientName?: string };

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

const WORKOUT_TYPES: WorkoutType[] = ['strength', 'cardio', 'mobility'];
/** Item 9 (WE_A): the pill shows "Strength"; the type sent to the server stays lower case. */
const typeWord = (t: WorkoutType) => t.charAt(0).toUpperCase() + t.slice(1);

export interface DraftExerciseRow {
  /**
   * Stable per-row CLIENT identifier: for a row the server sent, the id it had
   * there when this page first saw it; for a brand-new row, one minted in
   * `addExercise`. It persists with the row for its whole life, through every new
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

const planMeta = (plan: WorkoutPlan) => ({ name: plan.name ?? '', type: plan.type ?? 'strength' });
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
  const { fontScale } = useWindowDimensions();
  // ROW-NOTE-M: the note box is one line high at rest, as every box here, and grows with its text.
  const noteAtRest = Math.max(styles.input.minHeight, typography.body.lineHeight * fontScale + 2 * spacing.sm + 2);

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

  const [name, setName] = useState<string>(existingPlan?.name ?? '');
  const [type, setType] = useState<WorkoutType>(
    existingPlan?.type ?? 'strength',
  );
  const [duration, setDuration] = useState<string>(
    existingPlan?.duration_estimate_minutes != null
      ? String(existingPlan.duration_estimate_minutes)
      : '',
  );
  // AUDIT-07-125: a plan opened from the Programs library (a program day or a
  // saved workout) is usually not in the query cache yet, so the initialisers
  // above ran with no plan and the editor showed a blank name, the wrong type
  // and a disabled Save. Fill the plan details in once, the first time the
  // plan arrives, unless the coach already typed into one of them. With autosave
  // on, the name and the type come with the newest plan (showLaid), and the
  // duration follows it here until the coach types one.
  const metaHydratedRef = useRef(Boolean(existingPlan));
  const metaTouchedRef = useRef(false);
  const durationTouchedRef = useRef(false);
  useEffect(() => {
    if (autosaveEnabled && existingPlan && !durationTouchedRef.current) {
      setDuration(existingPlan.duration_estimate_minutes != null ? String(existingPlan.duration_estimate_minutes) : '');
    }
    if (metaHydratedRef.current || !existingPlan || autosaveEnabled) return;
    metaHydratedRef.current = true;
    if (metaTouchedRef.current) return;
    setName(existingPlan.name ?? '');
    setType(existingPlan.type ?? 'strength');
    setDuration(
      existingPlan.duration_estimate_minutes != null
        ? String(existingPlan.duration_estimate_minutes)
        : '',
    );
  }, [existingPlan, autosaveEnabled]);
  const planLoading = isEditing && !existingPlan;
  const [rows, setRows] = useState<DraftExerciseRow[]>(() => (existingPlan?.exercises ?? []).map(draftRow));
  // ROW-NOTE-M: the catalog names the row headers have read, for the note box's spoken name.
  const [names] = useState(createFoundNames);
  // The outline edit action focuses an already-visible field, never hides it.
  const setsInputRefs = useRef(new Map<string, TextInput>());

  // MWB-4 #237 (D-045): clientIds of the rows the coach took out. Only these are
  // ever removed on the server (diffWorkingCopy): a row that is missing for any
  // other reason, as on a page whose plan has not loaded, is left alone.
  const removedRef = useRef<Set<string>>(new Set());

  // Search box state — local-only.
  const [search, setSearch] = useState<string>('');
  const searchEnabled = search.trim().length >= 2;
  // The hook sends the search once typing has paused.
  const {
    data: searchResult,
    isFetching: searchFetching,
    isSuccess: searchDone,
    isError: searchFailed,
    refetch: searchAgain,
  } = useExerciseSearch({ q: search.trim(), limit: 8 }, { enabled: searchEnabled });
  // Set by Try again: until its answer is drawn the notice keeps its room, so no other button moves under the thumb.
  const [retrying, setRetrying] = useState(false);
  const holdNotice = retrying && searchFetching && !searchResult;
  // Quick taps that follow Try again are that one tap: its answer may put a row or the save button where they land.
  const lastRetryTap = useRef(0);
  const inRetryTaps = () => {
    const now = Date.now();
    if (now - lastRetryTap.current >= RETRY_TAPS_MS) return false;
    lastRetryTap.current = now;
    return true;
  };
  const searchNotice = (
    <LoadFailedNotice
      message="Exercises did not load."
      testID="exercise-search-error"
      onRetry={() => {
        if (savingRef.current || inRetryTaps()) return;
        lastRetryTap.current = Date.now();
        setRetrying(true);
        void searchAgain();
      }}
    />
  );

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

  // BUILDER-SAVE-M: from the tap on the save button to the answer nothing on the page changes, so "Plan saved" is true of all of
  // it. The buttons are off from the tap on (`savingRef`: one tap saves once). The boxes are off once the one in use has closed
  // (`shutRef`): the phone may still put its last word right. Nothing turns grey, as it does for undo: the save button turns.
  // `before`: shut from the start, for a save of the page before this one. The pill at the top says so: that button is out of sight.
  const [saving, setSaving] = useState<'no' | 'closing' | 'shut' | 'before'>(() => (savesOnTheirWay.has(planId ?? '') ? 'before' : 'no'));
  const savingRef = useRef(saving !== 'no');
  const shutRef = useRef(saving !== 'no');
  const buttonsOff = editorLocked || saving !== 'no';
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

  const addExercise = useCallback((ex: Exercise) => {
    if (historyGateRef.current || savingRef.current) return;
    setRows((cur) => [
      ...cur,
      {
        // Stable client identity for this on-device row, minted once at
        // creation. Tracks the row across the id-less insert / adoption window
        // (D-045) and is never serialized to the server.
        clientId: generateClientId(),
        // No row_id: a brand-new on-device row. The autosave diff emits an
        // upsert_exercise WITHOUT a row_id (the server assigns one on insert,
        // which the next refetch folds back in).
        exercise_external_id: ex.id,
        display_name: ex.name,
        sets: 3,
        reps_or_duration_seconds: 10,
        rest_seconds: 60,
        weight_lbs: null,
        superset_group_id: null,
        notes: null,
      },
    ]);
    setSearch('');
  }, []);

  const moveRow = useCallback((clientId: string, dir: -1 | 1) => {
    if (historyGateRef.current || savingRef.current) return;
    setRows((cur) => {
      const next = cur.slice();
      const idx = cur.findIndex((r) => r.clientId === clientId);
      const target = idx + dir;
      if (idx < 0 || target < 0 || target >= next.length) return cur;
      const tmp = next[idx] as DraftExerciseRow;
      next[idx] = next[target] as DraftExerciseRow;
      next[target] = tmp;
      return next;
    });
  }, []);

  const removeRow = useCallback((clientId: string) => {
    if (historyGateRef.current || savingRef.current) return;
    removedRef.current.add(clientId);
    setRows((cur) => cur.filter((r) => r.clientId !== clientId));
  }, []);

  // By the row's own name, never its place: a newer plan may move it between a draw and a tap.
  const updateRow = useCallback((clientId: string, patch: Partial<DraftExerciseRow>) => {
    if (historyGateRef.current || shutRef.current) return;
    setRows((cur) => cur.map((r) => (r.clientId === clientId ? { ...r, ...patch } : r)));
  }, []);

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
  // debounce). plan-meta duration is NOT in the autosave meta (the backend
  // plan_meta op set covers name/type/duration_weeks/week/day, not the legacy
  // duration_estimate_minutes), so duration edits stay on the explicit-Save
  // path; name + type + the row set are what autosave streams.
  // A row an earlier visit took out may never have been on this page: then only this number says that there is one more.
  const removedCount = removedRef.current.size;
  const workingCopy = useMemo<WorkoutBuilderWorkingCopy>(
    () => ({
      meta: { name, type },
      rows: rows.map(copyRow),
      removed: [...removedRef.current],
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [name, type, rows, removedCount],
  );

  // MWB-4 #237 R9/R10 (P1): the refetch that a replay of an older version's kept
  // steps drives. While it runs, explicit Save waits for it. When it HARD-FAILS,
  // Save stays blocked and the status pill shows the calm "Edited elsewhere — tap
  // to refresh" affordance; tapping it re-runs the refetch, and a success releases
  // Save, so it is never locked forever (fifty-failures #28/#36).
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
  // settles; `replayRefetch` holds explicit Save through this read as well.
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
    // A space at the end is not saved, and stays in the box: the coach may be thinking of the next word.
    setName((cur) => (cur === seen.meta.name && cur.trim() !== laid.meta.name.trim() ? laid.meta.name : cur));
    setType((cur) => (cur === seen.meta.type ? laid.meta.type : cur));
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
  const newest = useMemo<AutosaveNewest<WorkoutBuilderWorkingCopy>>(() => ({
    isRead: planIsRead !== false,
    read: async () => {
      // The read the page opened with, when it is still on its way.
      const read = await readNewest({ cancelRefetch: false });
      if (read?.isError || !read?.data?.exercises) throw new Error('the workout plan was not read');
      return copyToLay(read.data);
    },
    lay: layChanges,
    stored: storedCopy,
    show: showLaid,
  }), [copyToLay, planIsRead, readNewest, showLaid]);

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
    });
    return unsubscribe;
  }, [autosaveEnabled, navigation, autosaveFlush]);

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
    setRows(plan.exercises.map(draftRow));
  }, []);

  // Block explicit Save while a kept batch is being replayed on mount (MWB-4 #237
  // R6 P1), and through the refetch that drives (R9/R10 P1): Save is a full
  // replace, so it must not race the rescued edit.
  // AUDIT-07-125: never send a full-replace Save for a plan that has not
  // loaded yet; its exercise list would be empty and erase the saved one.
  const saveReady =
    saving === 'no' &&
    !planLoading &&
    !editorLocked &&
    !autosave.replayInFlight &&
    replayRefetch === 'idle' &&
    !createMut.isPending &&
    !updateMut.isPending &&
    !setExercisesMut.isPending;
  const canSave = name.trim().length > 0 && saveReady;
  // U3 (AIB-FINISH-127): Ask AI on a new workout runs this same save (a blank name becomes NEW_WORKOUT_NAME), then reopens the
  // screen on the saved plan with the sheet open: the save, close and reopen the coach used to do by hand.
  const [aiSaveError, setAiSaveError] = useState<string | null>(null);

  const autosaveLayOver = autosave.layOver;
  /** The page as last drawn: a save takes what stands on it once it is shut. */
  const pageRef = useRef({ name, type, duration, rows });
  pageRef.current = { name, type, duration, rows };
  /** "Create plan" makes one workout, however often it is tapped: the one it made, and whether it has asked for one. */
  const madeRef = useRef<string | undefined>(undefined);
  const askedRef = useRef(false);
  const onSave = useCallback(async (forAi = false) => {
    if (savingRef.current || historyGateRef.current || !(name.trim() || forAi)) return;
    let answered: () => void = () => undefined;
    const save = new Promise<void>((done) => { answered = done; });
    if (planId) savesOnTheirWay.set(planId, save);
    try {
      await shutPage();
      if (planId && autosaveEnabled) await autosaveAnswered(planId);
      const page = pageRef.current;
      let input = { name: page.name.trim() || name.trim() || NEW_WORKOUT_NAME, type: page.type };
      let saveRows = page.rows;
      const durationParsed = parseInt(page.duration.trim(), 10);
      let cleanDuration = durationParsed > 0 ? durationParsed : undefined;
      if (autosaveEnabled) {
        // ROW-NOTE-M: this save replaces the whole plan, so it too goes on top of the newest one.
        const read = await readNewest();
        if (read?.isError) throw new Error('the workout plan was not read before the save');
        if (read?.data?.exercises) {
          const laid = autosaveLayOver(serverCopyOf(read.data));
          input = { ...laid.meta, name: laid.meta.name.trim() };
          saveRows = draftRows(laid.rows, page.rows);
          // As the page shows it: the newest one, unless the coach typed another.
          if (!durationTouchedRef.current) cleanDuration = read.data.duration_estimate_minutes ?? undefined;
        }
      }
      const makes = !planId && !madeRef.current;
      const askedBefore = askedRef.current;
      if (makes) {
        askedRef.current = true;
        madeRef.current = (await createMut.mutateAsync({ ...input, duration_estimate_minutes: cleanDuration })).id;
      }
      const resolvedPlanId = planId ?? madeRef.current;
      if (resolvedPlanId) savesOnTheirWay.set(resolvedPlanId, save);
      // One that was asked for before, its answer lost, is given back as it was asked for then.
      const plan = resolvedPlanId && (!makes || askedBefore)
        ? await updateMut.mutateAsync({ planId: resolvedPlanId, input: { ...input, duration_estimate_minutes: cleanDuration ?? null } })
        : undefined;

      if (resolvedPlanId) {
        // MWB-4 #237 R14 (D-001): the fuller payload (incl. weight_lbs +
        // superset_group_id) is gated on `featureFlags.mwbAutosave`. With the
        // flag ON it round-trips those fields so an explicit Save does not erase
        // server-preserved values the coach never re-entered (R11 P1). With the
        // flag OFF the body is byte-identical to the legacy base-branch shape.
        // We pass the raw flag (not the composite `autosaveEnabled`, which also
        // requires isEditing + planId) so a freshly created plan saved under the
        // flag still gets the fuller, parity-correct payload.
        const payload: UpsertExerciseRowInput[] = buildSetExercisesPayload(
          saveRows,
          featureFlags.mwbAutosave,
        );
        await setExercisesMut.mutateAsync({
          planId: resolvedPlanId,
          rows: payload,
          plan,
        });
        // All of the page is on the server now: an autosave that waited has nothing left to send.
        const kept = autosaveEnabled ? qc.getQueryData<WorkoutPlan>(['workout-plans', planId]) : undefined;
        if (kept && autosaveAdopt(serverCopyOf(kept))) laidPlanRef.current = kept;
      }
      if (forAi && resolvedPlanId) return navigation.replace(route.name, { planId: resolvedPlanId, openAi: true });
      Alert.alert('Plan saved', 'Workout plan saved successfully.');
      // Left meanwhile with the back arrow: the page on top now is another one.
      if (!pageGoneRef.current) navigation.goBack();
    } catch {
      if (forAi) return setAiSaveError(NEW_WORKOUT_SAVE_FAILED);
      Alert.alert(
        'Could not save workout',
        'The workout could not be saved. Try again in a moment.',
      );
    } finally {
      savesOnTheirWay.delete(planId ?? madeRef.current ?? '');
      answered();
      openPage();
    }
  }, [
    autosaveAdopt,
    autosaveEnabled,
    autosaveLayOver,
    readNewest,
    createMut,
    name,
    navigation,
    planId,
    qc,
    openPage,
    route.name,
    setExercisesMut,
    shutPage,
    updateMut,
  ]);

  // MWB-4 #237 R10 (P1): the status pill renders the hook's own `autosave.status`
  // EXCEPT when the replay's forced refetch has hard-failed — then we render the
  // recoverable 'conflict' state ("Edited elsewhere — tap to refresh") so the
  // coach has a visible, calm path out while Save stays blocked. The hook's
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
      if (!autosaveEnabled || !planId || historyGateRef.current || savingRef.current) return;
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
    [autosaveEnabled, planId, autosave, sendHistoryRequest, setHistoryGate],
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
  const [aiOpen, setAiOpen] = useState(false);
  const [aiToast, setAiToast] = useState<{ text: string; undo: boolean } | null>(null);
  const [aiApplied, setAiApplied] = useState(0); // changes applied with Ask AI since the screen opened (header momentum line)
  const aiPrepare = useCallback(async () => {
    if (!autosaveEnabled || historyGateRef.current || savingRef.current) return { ok: false };
    await autosave.flush();
    if (autosaveHasPendingRef.current) return { ok: false };
    const token = autosave.readHead().lockToken;
    const page = pageRef.current;
    const content = JSON.stringify([page.name, page.type, buildSetExercisesPayload(page.rows, true)]);
    return { ok: true, lockToken: token && token !== AUTOSAVE_BOOTSTRAP_LOCK_TOKEN ? token : undefined, content };
  }, [autosaveEnabled, autosave]);
  const aiOnApplied = useCallback(
    async (ref: AiBuilderRef, count: number) => {
      const before = autosave.readHead().index;
      const [token, head] = [ref?.lock_token, ref?.revision_index];
      const fresh = await refetchPlan().catch(() => null);
      const plan = fresh && !fresh.isError ? fresh.data : undefined;
      const serverCopy = plan ? serverCopyOf(plan) : null;
      const adopted = !!serverCopy && !!token && head !== undefined && autosave.adoptServerHead({ headRevisionIndex: head, lockToken: token, serverCopy });
      setAiApplied((c) => c + count);
      setAiToast({ text: appliedToast(count), undo: adopted });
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
  const clientId = route.params?.clientId;
  const clientFirst = route.params?.clientName?.trim().split(/\s+/)[0] || 'this client';
  const ai = useAiBuilder({ planId, isBlank, prepare: aiPrepare, onApplied: aiOnApplied, clientId });
  useEffect(() => {
    const t = aiToast ? setTimeout(() => setAiToast(null), 10_000) : undefined;
    return () => clearTimeout(t);
  }, [aiToast]);
  // A new workout: with Ask AI on, the tap saves it first (onSave(true) reopens the screen with the sheet open). Paused or out of
  // credits, the sheet opens straight away with that state and nothing is saved.
  const aiOnNew = !isEditing && featureFlags.mwbAutosave;
  const savingNew = !isEditing && (createMut.isPending || setExercisesMut.isPending);
  const aiBarLabel = savingNew ? NEW_WORKOUT_SAVING : isBlank ? NEW_WORKOUT_PROMPT : 'Ask AI to change this workout';
  const openAi = useCallback(() => {
    if ((!autosaveEnabled && !aiOnNew) || savingRef.current) return;
    fireAiHaptic('light');
    if (!aiOnNew || ai.status?.state !== 'on') return setAiOpen(true);
    if (!saveReady) return;
    setAiSaveError(null);
    void onSave(true);
  }, [autosaveEnabled, aiOnNew, ai.status?.state, saveReady, onSave]);
  // Arrival with openAi (Ask AI on a new workout, or New workout with AI in the library): once the plan has loaded, open the
  // sheet; on a new workout take the same path as a tap on the Ask AI bar.
  const openAiOnArrival = useRef(route.params?.openAi === true);
  useEffect(() => {
    if (!openAiOnArrival.current || !ai.visible || (isEditing ? !autosaveEnabled || planLoading : !aiOnNew)) return;
    openAiOnArrival.current = false;
    openAi();
  }, [ai.visible, isEditing, autosaveEnabled, planLoading, aiOnNew, openAi]);

  const historyBlocked =
    editorLocked ||
    autosave.replayInFlight ||
    replayRefetch !== 'idle';
  /** Undo and redo are off while a save runs too, and look as they did. */
  const historyOff = historyBlocked || saving !== 'no';
  // AIB-6: revision history sheet. Shown with Ask AI: the status and revisions routes ship together (b#808).
  const [revisionsOpen, setRevisionsOpen] = useState(false);

  const pillStatus = replayRefetch === 'failed' ? 'conflict' : saving === 'before' ? 'saving' : autosave.status;
  const onPillPress = useCallback(() => {
    if (historyGateRef.current) return;
    if (replayRefetch === 'failed') {
      runReplayRefetch();
      return;
    }
    void autosave.flush();
  }, [replayRefetch, runReplayRefetch, autosave]);

  return (
    <KeyboardAvoidingView
      keyboardVerticalOffset={keyboardOffset}
      onBlur={() => boxClosedRef.current?.()}
      style={[styles.screen, { paddingTop: insets.top + layout.statusBarGap }]}
    >
      {/* REDO-COACH-133: a deep flow with no stack header gets the reference's
          back chevron and breathing room under the status bar. */}
      <ScreenTopBar onBack={() => navigation.goBack()} testID="builder-top-bar" />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.headerRow}>
          <Text style={[typography.h1, styles.title, { color: sc.textPrimary }]}>
            {isEditing ? 'Edit workout plan' : 'New workout plan'}
          </Text>
          {/* Save-state pill: only when autosave is active. Flag-off (or a
              brand-new plan) renders NOTHING here — zero UI residue. Tapping a
              recoverable (offline/conflict) pill retries the flush now. */}
          {autosaveEnabled ? (
            <AutosaveStatusPill
              testID="mwb-autosave-pill"
              status={pillStatus}
              lastSavedAt={autosave.lastSavedAt}
              mirrorDegraded={autosave.mirrorDegraded}
              refused={!!autosave.refusal}
              onPress={onPillPress}
            />
          ) : null}
          {ai.visible && (autosaveEnabled || aiOnNew) ? (
            <Pressable testID="ai-header-button" accessibilityRole="button" accessibilityLabel="Ask AI to change this workout" disabled={saving !== 'no'} accessibilityState={{ disabled: saving !== 'no' }} onPress={openAi} style={({ pressed }) => [styles.historyButton, pressed && styles.pressed]}>
              <Text style={[typography.caption, { color: sc.textPrimary }]}>Ask AI</Text>
            </Pressable>
          ) : null}
        </View>
        {ai.visible && autosaveEnabled ? (
          // It says "No exercises yet." too. Its room is kept, so nothing moves.
          <View style={emptyUnread && styles.unsaid} accessibilityElementsHidden={emptyUnread} importantForAccessibility={emptyUnread ? 'no-hide-descendants' : 'auto'}>
            <AiMomentumLine rows={rows} applied={aiApplied} sc={sc} />
          </View>
        ) : null}
        {clientId && planId && autosaveEnabled ? <ClientCopyBar planId={planId} clientId={clientId} firstName={clientFirst} prepare={aiPrepare} /> : null}
        {autosaveEnabled ? (
          <View style={styles.historyRow}>
            <HapticPressable
              intent="medium"
              accessibilityRole="button"
              accessibilityLabel="Undo last change"
              accessibilityState={{ disabled: historyOff || undoStack.length === 0 }}
              disabled={historyOff || undoStack.length === 0}
              onPress={() => { void runHistoryStep('undo'); }}
              style={[
                styles.historyButton,
                (historyBlocked || undoStack.length === 0) && styles.historyButtonDisabled,
              ]}
            >
              <Text style={[typography.caption, { color: sc.textPrimary }]}>
                {historyBusy ? 'Working' : 'Undo'}
              </Text>
            </HapticPressable>
            <HapticPressable
              accessibilityRole="button"
              accessibilityLabel="Redo change"
              accessibilityState={{ disabled: historyOff || redoStack.length === 0 }}
              disabled={historyOff || redoStack.length === 0}
              onPress={() => void runHistoryStep('redo')}
              style={[
                styles.historyButton,
                (historyBlocked || redoStack.length === 0) && styles.historyButtonDisabled,
              ]}
            >
              <Text style={[typography.caption, { color: sc.textPrimary }]}>Redo</Text>
            </HapticPressable>
            {ai.visible && planId ? (
              <HapticPressable
                testID="revision-history-button"
                accessibilityRole="button"
                accessibilityLabel="Show the history of this workout"
                onPress={() => setRevisionsOpen(true)}
                style={styles.historyButton}
              >
                <Text style={[typography.caption, { color: sc.textPrimary }]}>History</Text>
              </HapticPressable>
            ) : null}
            {revisionsOpen && planId ? (
              <RevisionHistorySheet planId={planId} onClose={() => setRevisionsOpen(false)} sc={sc} />
            ) : null}
          </View>
        ) : null}
        {autosaveEnabled && autosave.refusal ? (
          <Text
            testID="mwb-autosave-refusal"
            accessibilityLiveRegion="polite"
            style={[typography.caption, { color: sc.textMuted, marginBottom: spacing.xs }]}
          >
            {describeAutosaveRefusal(autosave.refusal)}
          </Text>
        ) : null}
        {autosaveEnabled && historyNotice ? (
          <Text
            accessibilityLiveRegion="polite"
            style={[typography.caption, { color: sc.textMuted, marginBottom: spacing.xs }]}
          >
            {historyNotice}
          </Text>
        ) : null}
        {autosaveEnabled &&
        (historyGate?.phase === 'unconfirmed' || historyGate?.phase === 'reload') ? (
          <HapticPressable
            accessibilityRole="button"
            accessibilityLabel="Check again"
            onPress={() => void checkHistoryAgain()}
            style={[styles.historyButton, { alignSelf: 'flex-start', marginBottom: spacing.xs }]}
          >
            <Text style={[typography.caption, { color: sc.textPrimary }]}>Check again</Text>
          </HapticPressable>
        ) : null}

        {planLoading ? (
          <View testID="mwb-plan-loading" accessibilityLiveRegion="polite">
            <Text style={[typography.body, { color: sc.textMuted }]}>
              {planLoadFailed
                ? 'This workout plan could not be loaded. Check your connection and try again.'
                : 'Loading workout plan'}
            </Text>
            {planLoadFailed ? (
              <HapticPressable
                accessibilityRole="button"
                accessibilityLabel="Try loading the workout plan again"
                onPress={() => void refetchPlan()}
                style={styles.historyButton}
              >
                <Text style={[typography.caption, { color: sc.textPrimary }]}>
                  Try again
                </Text>
              </HapticPressable>
            ) : null}
          </View>
        ) : null}

        <Overline style={styles.label}>Plan name</Overline>
        <TextInput
          accessibilityLabel="Plan name"
          value={name}
          onChangeText={(next) => {
            if (shutRef.current) return;
            metaTouchedRef.current = true;
            setName(next);
          }}
          editable={!boxesOff}
          placeholder="e.g. Push day A"
          placeholderTextColor={sc.textMuted}
          style={styles.input}
          maxLength={120}
        />

        <Overline style={styles.label}>Type</Overline>
        <View style={styles.typeRow}>
          {WORKOUT_TYPES.map((t) => (
            <HapticPressable
              key={t}
              containerStyle={styles.typeCell}
              accessibilityRole="button"
              accessibilityState={{ disabled: buttonsOff, selected: type === t }}
              disabled={buttonsOff}
              onPress={() => {
                if (savingRef.current) return;
                metaTouchedRef.current = true;
                setType(t);
              }}
              style={[
                styles.typeChip,
                { borderColor: type === t ? sc.accentText : sc.border },
                type === t && styles.typeSelected,
              ]}
            >
              <Text
                style={[
                  typography.body,
                  { color: type === t ? sc.accentText : sc.textPrimary },
                ]}
              >
                {typeWord(t)}
              </Text>
            </HapticPressable>
          ))}
        </View>

        <Overline style={styles.label}>Estimated duration (minutes, optional)</Overline>
        <TextInput
          accessibilityLabel="Estimated duration in minutes"
          value={duration}
          onChangeText={(next) => {
            if (shutRef.current) return;
            metaTouchedRef.current = true;
            durationTouchedRef.current = true;
            setDuration(next);
          }}
          editable={!boxesOff}
          keyboardType="number-pad"
          placeholder="45"
          placeholderTextColor={sc.textMuted}
          style={styles.input}
          maxLength={4}
        />

        <Overline style={[styles.label, styles.sectionHeading]} accessibilityRole="header">Exercises</Overline>

        {rows.length === 0 ? (
          planLoading ? null : (
            <Text style={[typography.body, { color: sc.textMuted }]}>
              {emptyUnread ? 'Loading workout plan' : 'No exercises yet. Search below to add some.'}
            </Text>
          )
        ) : (
          rows.map((row, idx) => (
            <View
              key={row.clientId}
              style={[styles.rowCard, { borderColor: sc.surface.sageLine, backgroundColor: sc.bgSurface }]}
            >
              {/* LS-928 B5: the K3 Style C row (C_row) treatment: the exercise on a
                  deep-forest band in the serif, its controls in near-white on it. */}
              <View testID={`row-${idx}-header`} style={[styles.rowHeader, { backgroundColor: sc.surface.masthead }]}>
                <View style={styles.rowIdentity}>
                  <CoachExerciseName
                    id={row.exercise_external_id}
                    fallback={row.display_name}
                    onName={names.set}
                    prefix={`${idx + 1}. `}
                    style={[typography.h2, styles.rowName, { color: sc.textOnAccent }]}
                  />
                </View>
                <View style={styles.rowControls}>
                  <HapticPressable
                    accessibilityRole="button"
                    accessibilityLabel="Move exercise up"
                    accessibilityState={{ disabled: buttonsOff || idx === 0 }}
                    onPress={() => moveRow(row.clientId, -1)}
                    disabled={buttonsOff || idx === 0}
                    style={[styles.controlBtn, (editorLocked || idx === 0) && styles.historyButtonDisabled]}
                  >
                    <Ionicons name="chevron-up-outline" size={20} color={sc.textOnAccent} />
                  </HapticPressable>
                  <HapticPressable
                    accessibilityRole="button"
                    accessibilityLabel="Move exercise down"
                    accessibilityState={{ disabled: buttonsOff || idx === rows.length - 1 }}
                    onPress={() => moveRow(row.clientId, 1)}
                    disabled={buttonsOff || idx === rows.length - 1}
                    style={[styles.controlBtn, (editorLocked || idx === rows.length - 1) && styles.historyButtonDisabled]}
                  >
                    <Ionicons name="chevron-down-outline" size={20} color={sc.textOnAccent} />
                  </HapticPressable>
                  <HapticPressable
                    accessibilityRole="button"
                    accessibilityLabel="Edit exercise"
                    accessibilityHint="Focuses sets. Reps and rest remain below."
                    accessibilityState={{ disabled: buttonsOff }}
                    disabled={buttonsOff}
                    onPress={() => setsInputRefs.current.get(row.clientId)?.focus()}
                    style={[styles.controlBtn, editorLocked && styles.historyButtonDisabled]}
                  >
                    <Ionicons name="create-outline" size={20} color={sc.textOnAccent} />
                  </HapticPressable>
                  <HapticPressable
                    accessibilityRole="button"
                    accessibilityLabel="Remove exercise"
                    accessibilityState={{ disabled: buttonsOff }}
                    disabled={buttonsOff}
                    onPress={() => removeRow(row.clientId)}
                    style={[styles.controlBtn, editorLocked && styles.historyButtonDisabled]}
                  >
                    <Ionicons name="trash-outline" size={20} color={sc.textOnAccent} />
                  </HapticPressable>
                </View>
              </View>
              <View style={styles.rowBody}>
              {/* TIMED-SETS-M: K3 Style C row sheet, "Count by" Reps | Seconds (K3-C-19, K3-S-40, K3-S-41). */}
              <View style={styles.countByRow}>
                <Text style={[typography.bodyMd, styles.countByLabel, { color: sc.textPrimary }]}>Count by</Text>
                <View
                  testID={`row-${idx}-count-by`}
                  style={[styles.countSegments, { borderColor: sc.accent }, editorLocked && styles.historyButtonDisabled]}
                >
                {(['reps', 'seconds'] as const).map((u, i) => {
                  const on = unitOf(row) === u;
                  return (
                    <HapticPressable
                      key={u}
                      testID={`row-${idx}-count-${u}`}
                      accessibilityRole="button"
                      accessibilityState={{ disabled: buttonsOff, selected: on }}
                      disabled={buttonsOff}
                      onPress={() => updateRow(row.clientId, { unit: u })}
                      style={[styles.countSegment, i === 0 ? styles.countSegmentFirst : styles.countSegmentLast, on && { backgroundColor: sc.accent }]}
                    >
                      <Text style={[typography.bodyMd, styles.countSegmentText, { color: on ? sc.textOnAccent : sc.textPrimary }]}>
                        {u === 'reps' ? 'Reps' : 'Seconds'}
                      </Text>
                    </HapticPressable>
                  );
                })}
                </View>
              </View>
              {/* LS-928 B5: the stepper card (C_row; the scheme's cream card, owner ruling 203-E91): one line per number, its
                  label at the start and minus, the number, plus at the end. */}
              <View testID={`row-${idx}-steppers`} style={[styles.stepperCard, schemeCardOutline, schemeCard]}>
                <StepperField
                  label="Sets"
                  spoken="sets"
                  inputRef={(input) => {
                    if (input) setsInputRefs.current.set(row.clientId, input);
                    else setsInputRefs.current.delete(row.clientId);
                  }}
                  editable={!boxesOff}
                  held={saving !== 'no'}
                  value={row.sets}
                  step={1}
                  min={1}
                  onChange={(v) => updateRow(row.clientId, { sets: v })}
                  sc={sc}
                />
                <StepperField
                  label={unitOf(row) === 'seconds' ? 'Seconds' : 'Reps'}
                  spoken={unitOf(row) === 'seconds' ? 'seconds' : 'reps'}
                  editable={!boxesOff}
                  held={saving !== 'no'}
                  value={row.reps_or_duration_seconds}
                  step={unitOf(row) === 'seconds' ? 5 : 1}
                  min={1}
                  onChange={(v) => updateRow(row.clientId, { reps_or_duration_seconds: v })}
                  sc={sc}
                  divider
                />
                <StepperField
                  label="Rest (s)"
                  spoken="rest"
                  editable={!boxesOff}
                  held={saving !== 'no'}
                  value={row.rest_seconds ?? 0}
                  step={15}
                  onChange={(v) => updateRow(row.clientId, { rest_seconds: v })}
                  sc={sc}
                  divider
                />
              </View>
              <Text style={[typography.bodyMd, styles.noteLabel, { color: sc.textPrimary }]}>Note for your client</Text>
              <RowNoteInput
                testID={`row-${idx}-note`}
                names={names}
                id={row.exercise_external_id}
                name={row.display_name === row.exercise_external_id ? undefined : row.display_name}
                twiceAt={rows.some((r) => r !== row && r.exercise_external_id === row.exercise_external_id) ? idx + 1 : undefined}
                value={row.notes ?? ''}
                // The unit is named with the note, so no word in it can change how the server counts the row.
                onChangeText={(notes) => updateRow(row.clientId, { notes, unit: unitOf(row) })}
                editable={!boxesOff}
                multiline
                scrollEnabled={false}
                maxLength={noteRoom(row)}
                placeholder="1 mile, easy pace"
                placeholderTextColor={sc.textMuted}
                style={[styles.input, styles.noteInput, { minHeight: noteAtRest }]}
              />
              </View>
            </View>
          ))
        )}

        <Overline style={styles.label}>Add exercise (search)</Overline>
        <TextInput
          accessibilityLabel="Search exercise catalog"
          value={search}
          onChangeText={(text) => {
            if (shutRef.current) return;
            setSearch(text);
            setRetrying(false);
          }}
          editable={!boxesOff}
          placeholder="bench press, squat, ..."
          placeholderTextColor={sc.textMuted}
          style={styles.input}
        />
        {searchEnabled && searchResult?.items?.length ? (
          <View style={styles.searchResults}>
            {searchResult.items.map((ex) => (
              <HapticPressable
                key={ex.id}
                accessibilityRole="button"
                disabled={buttonsOff}
                onPress={() => { if (!inRetryTaps()) addExercise(ex); }}
                style={[styles.searchHit, { borderColor: sc.border }]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[typography.body, { color: sc.textPrimary }]}>
                    {ex.name}
                  </Text>
                  {ex.bodyPart ? (
                    <Text style={[typography.caption, { color: sc.textMuted, fontSize: 13 }]}>
                      {ex.bodyPart}
                    </Text>
                  ) : null}
                </View>
                <Ionicons name="add-outline" size={22} color={sc.textPrimary} accessible={false} />
              </HapticPressable>
            ))}
          </View>
        ) : null}
        {/* Item 10 (WE_A): a line while it searches, one after an empty answer, and the house notice after a failed one. */}
        {searchEnabled && searchFetching ? (
          <View>
            {holdNotice ? (
              <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">{searchNotice}</View>
            ) : null}
            <View style={holdNotice && styles.searchCover} pointerEvents="none">
              <View style={styles.searchLine} accessibilityLiveRegion="polite">
                <ActivityIndicator size="small" color={sc.textMuted} />
                <Text style={[typography.body, { color: sc.textMuted }]}>Searching exercises…</Text>
              </View>
            </View>
          </View>
        ) : searchEnabled && searchDone && !searchResult?.items?.length ? (
          <Text style={[typography.body, styles.searchNote, { color: sc.textMuted }]} accessibilityLiveRegion="polite">
            {`No exercise matches “${search.trim()}”. Try a shorter word.`}
          </Text>
        ) : searchEnabled && searchFailed && !searchResult?.items?.length ? (
          <View accessibilityLiveRegion="polite">{searchNotice}</View>
        ) : null}

        {/* The one filled forest action (DS-PRIMITIVES-133 PrimaryButton). */}
        <PrimaryButton
          label={isEditing ? 'Save changes' : 'Create plan'}
          disabled={!canSave}
          loading={saving !== 'no' || createMut.isPending || updateMut.isPending || setExercisesMut.isPending}
          onPress={() => {
            if (inRetryTaps()) return;
            void onSave();
          }}
          style={styles.saveBtn}
          testID="builder-save"
        />
      </ScrollView>
      {aiToast ? (
        <AiWinToast key={aiApplied} text={aiToast.text} undo={aiToast.undo} undoDisabled={historyOff} sc={sc}
          onUndo={() => { setAiToast(null); void runHistoryStep('undo'); }} />
      ) : ai.visible && (autosaveEnabled || aiOnNew) ? (
        <View>
          {aiSaveError ? (
            <Text testID="ai-save-error" accessibilityRole="alert" style={[typography.caption, { color: sc.textPrimary, paddingHorizontal: spacing.md }]}>{aiSaveError}</Text>
          ) : null}
          <Pressable testID="ai-prompt-bar" accessibilityRole="button" accessibilityLabel={aiBarLabel} accessibilityHint={aiOnNew ? 'Saves this workout, then opens Ask AI' : undefined}
            accessibilityState={{ disabled: savingNew || saving !== 'no', busy: savingNew }} disabled={savingNew || saving !== 'no'} onPress={openAi} style={({ pressed }) => [styles.aiBar, pressed && styles.pressed]}>
            <Ionicons name="sparkles-outline" size={20} color={sc.accentText} accessible={false} />
            <Text style={[typography.body, { color: sc.accentText }]}>{aiBarLabel}</Text>
          </Pressable>
        </View>
      ) : null}
      <AiBuilderSheet open={aiOpen} onClose={() => setAiOpen(false)} ai={ai} isBlank={isBlank} sc={sc} clientFirst={clientId ? clientFirst : undefined} />
    </KeyboardAvoidingView>
  );
}

/**
 * LS-928 B5: one line of the K3 Style C row's stepper card. The number
 * stays typeable (the same field as before); minus and plus move it by `step`
 * and never below `min` or past 9999 (the field's four digits). A box that is
 * emptied, or has a number under `min`, keeps what is typed until it is left,
 * and is `min` then: the server refuses a whole save for one number under 1.
 */
function StepperField(props: {
  label: string;
  spoken: string;
  value: number;
  onChange: (n: number) => void;
  sc: SemanticTokens;
  step: number;
  min?: number;
  editable?: boolean;
  /** BUILDER-SAVE-M: a save runs. Minus and plus are off, and look as they did. */
  held?: boolean;
  divider?: boolean;
  inputRef?: (input: TextInput | null) => void;
}) {
  const { label, spoken, value, onChange, sc, step, min = 0, editable = true, held = false, divider, inputRef } = props;
  // Only for the number it was typed over: an undo or a newer plan shows its own.
  const [typed, setTyped] = useState<{ text: string; over: number } | null>(null);
  const draft = typed?.over === value ? typed.text : undefined;
  const clamp = (n: number) => Math.min(9999, Math.max(min, n));
  const canDown = (editable || held) && value > min;
  const canUp = (editable || held) && value < 9999;
  const button = (dir: -1 | 1, enabled: boolean) => (
    <HapticPressable
      intent="light"
      accessibilityRole="button"
      accessibilityLabel={`${dir < 0 ? 'Decrease' : 'Increase'} ${spoken}`}
      accessibilityState={{ disabled: !enabled || held }}
      disabled={!enabled || held}
      onPress={() => {
        setTyped(null);
        onChange(clamp(value + dir * step));
      }}
      style={[stepperStyles.button, { borderColor: sc.textPrimary, backgroundColor: sc.bgSurface }, !enabled && { opacity: 0.4 }]}
    >
      <Ionicons name={dir < 0 ? 'remove-outline' : 'add-outline'} size={22} color={sc.textPrimary} />
    </HapticPressable>
  );
  return (
    <View style={[stepperStyles.line, divider && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: sc.surface.sageLine }]}>
      <Text style={[typography.body, stepperStyles.label, { color: sc.textPrimary }]}>{label}</Text>
      <View style={stepperStyles.group}>
        {button(-1, canDown)}
        <TextInput
          ref={inputRef}
          accessibilityLabel={label}
          value={draft ?? String(value)}
          editable={editable}
          onChangeText={(t) => {
            const parsed = parseInt(t.replace(/[^0-9]/g, ''), 10);
            const next = Number.isFinite(parsed) ? parsed : 0;
            setTyped(next < min ? { text: t, over: value } : null);
            if (next >= min) onChange(next);
          }}
          onBlur={() => {
            if (draft === undefined) return;
            setTyped(null);
            onChange(min);
          }}
          keyboardType="number-pad"
          style={[typography.h4, stepperStyles.value, { color: sc.textPrimary }]}
          maxLength={4}
        />
        {button(1, canUp)}
      </View>
    </View>
  );
}

const stepperStyles = StyleSheet.create({
  // The minus-number-plus group moves under its label as one group when they
  // do not fit on one line (320 wide, large text). The number is 60 wide:
  // four 17 px digits at 130% text (about 55) still fit.
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: spacing.sm, rowGap: spacing.xs, paddingVertical: spacing.sm },
  label: { flexGrow: 1 },
  group: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginStart: 'auto' },
  button: { width: 44, height: 44, borderRadius: radius.chip, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  value: { width: 60, minHeight: 44, textAlign: 'center', fontFamily: 'Inter_600SemiBold', fontVariant: ['tabular-nums'], paddingVertical: 0 },
});

function makeStyles(sc: SemanticTokens) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: sc.bgPrimary },
    content: { paddingHorizontal: layout.gutter, paddingTop: spacing.sm, paddingBottom: spacing["2xl"] },
    headerRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: spacing.sm,
      marginBottom: spacing.lg,
    },
    title: { width: '100%', marginBottom: spacing.sm },
    label: { marginTop: spacing.xl, marginBottom: spacing.sm },
    pressed: { opacity: 0.6 },
    historyRow: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.xs },
    // Item 11 (WE_A): an outlined button, not a text box.
    aiBar: {
      flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, minHeight: 52, marginHorizontal: spacing.lg, marginBottom: spacing.md,
      paddingHorizontal: spacing.md, borderWidth: 1, borderColor: sc.accent, borderRadius: radius.button,
    },
    historyButton: {
      minHeight: 44,
      minWidth: 64,
      paddingHorizontal: spacing.sm,
      alignItems: 'center',
      justifyContent: 'center',
    },
    historyButtonDisabled: { opacity: 0.5 },
    unsaid: { opacity: 0 },
    // Rounded hairline field (owner 17:07: rounded, not rectangles); no fill.
    input: {
      ...typography.body,
      minHeight: 52,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: sc.border,
      borderRadius: radius.input,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      color: sc.textPrimary,
    },
    typeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    // Item 2 (WE_A): the flex sits on HapticPressable's outer view, so each pill
    // grows to its share and never narrower than its word plus 12 pt a side.
    typeCell: { flexGrow: 1, flexShrink: 0 },
    // Pill choices as in the builder reference; the selection is a forest
    // outline and label, never a second filled button.
    typeChip: {
      paddingHorizontal: spacing.md,
      minHeight: 44,
      borderWidth: StyleSheet.hairlineWidth,
      borderRadius: radius.chip,
      alignItems: 'center',
      justifyContent: 'center',
    },
    typeSelected: { borderWidth: 1.5 },
    sectionHeading: { marginTop: spacing['2xl'] },
    rowCard: {
      borderWidth: StyleSheet.hairlineWidth,
      borderRadius: radius.card,
      marginBottom: spacing.md,
      overflow: 'hidden',
    },
    // LS-928 B5 (K3 C_row): the deep-forest band carrying the exercise.
    rowHeader: {
      gap: spacing.sm,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.md,
      paddingBottom: spacing.md,
    },
    rowIdentity: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
    // Lining figures: the serif's old-style 1 reads as a capital I ("I. Plank").
    rowName: { flex: 1, fontVariant: ['lining-nums'] },
    rowControls: { flexDirection: 'row', gap: spacing.sm, justifyContent: 'flex-end' },
    controlBtn: {
      minHeight: 44, minWidth: 44, borderWidth: StyleSheet.hairlineWidth, borderColor: sc.surface.forestBandLine,
      borderRadius: radius.button, alignItems: 'center', justifyContent: 'center',
    },
    rowBody: { padding: spacing.lg },
    stepperCard: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.card, paddingHorizontal: spacing.lg, paddingVertical: spacing.xs },
    rowInputs: { flexDirection: 'row', gap: spacing.sm },
    // K3 Style C row: the note's label in the row's label type, as "Count by" above it.
    noteLabel: { marginTop: spacing.md, marginBottom: spacing.sm },
    noteInput: { textAlignVertical: 'top' },
    // K3 C row (BEAUTY-928, as drawn): "Count by" at the start in the row's
    // label type, and one joined Reps | Seconds control at the end: a forest
    // outline with radius 12 (radius.input, segmented controls), the chosen
    // half filled forest with near-white type. It is a selection, not a
    // second filled button. The control moves under the label as one group
    // when they do not fit (320 wide, large text).
    countByRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, marginBottom: spacing.md },
    countByLabel: { flexGrow: 1 },
    countSegments: { flexDirection: 'row', borderWidth: 1.5, borderRadius: radius.input },
    countSegment: { minHeight: 44, paddingHorizontal: spacing.lg, alignItems: 'center', justifyContent: 'center' },
    // Inner corners follow the outline (12 less the 1.5 border).
    countSegmentFirst: { borderTopLeftRadius: radius.input - 1.5, borderBottomLeftRadius: radius.input - 1.5 },
    countSegmentLast: { borderTopRightRadius: radius.input - 1.5, borderBottomRightRadius: radius.input - 1.5 },
    countSegmentText: { fontFamily: 'Inter_600SemiBold' },
    searchLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm },
    // Try again is running: the searching line covers the notice, which keeps its own height. Its button still takes a tap
    // (one on empty space would close the keyboard and move the page). Not opacity 0: an iPhone gives such a view no taps.
    searchCover: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: sc.bgPrimary },
    searchNote: { marginTop: spacing.sm },
    searchResults: { marginTop: spacing.sm },
    searchHit: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      minHeight: 52,
      borderBottomWidth: StyleSheet.hairlineWidth,
      paddingVertical: spacing.sm,
    },
    saveBtn: { marginTop: spacing['2xl'] },
  });
}
