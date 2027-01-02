import React, { useMemo, useRef, useState } from 'react';
import { Alert, ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, type NavigationProp, type RouteProp } from '@react-navigation/native';
import { useQueryClient } from '@tanstack/react-query';
import type { WorkoutStackParamList } from '../../navigation/ClientNavigator';
import { useTheme } from '../../theme/ThemeProvider';
import HapticPressable from '../../components/HapticPressable';
import { makeStyles as makeActiveStyles } from './active-workout/styles';
import { layout, radius, schemeCard, schemeCardOutline, spacing, typography } from '../../theme/tokens';
import { useScreenInsets } from '../../ui';
import { SetLogger } from './active-workout/SetLogger';
import type { SessionSet } from './active-workout/types';
import { isTimedRow } from '../../utils/workout/exerciseUnit';
import { drawnPlanName } from '../../utils/workout/planDisplayName';
import { loggedWorkoutEditPayload, loggedWorkoutExercises, type LoggedWorkout } from './active-workout/sessionQuality';
import { useScreenAreaKeyboardOffset } from '../../ui/layout/ScreenArea';
import { KeyboardAvoidingView } from '../../ui/layout/KeyboardAvoidingView';
import { canSendAgain, refusalLines, refusalOf } from '../../offline/sync/refusal';
import { updateWorkoutOnce } from '../../offline/sync/workoutSaveKey';
import { REFUSAL_COPY } from '../../components/workout/refusalCopy';
import { mast, MastheadBand } from './workouts/workoutStyleC';
import { readRunExercise } from '../../utils/run/runLog';

/** The server takes no more sets of one exercise (backend workout.dto.ts). */
const MOST_SETS = 100;

export default function WorkoutHistoryEditScreen() {
  const keyboardOffset = useScreenAreaKeyboardOffset();
  const route = useRoute<RouteProp<WorkoutStackParamList, 'WorkoutHistoryEdit'>>();
  const navigation = useNavigation<NavigationProp<WorkoutStackParamList>>();
  const qc = useQueryClient();
  const { colors, semanticColors: sc } = useTheme();
  // The top bar starts under the real status bar (Android edge-to-edge and the
  // iPhone notch alike), not at a fixed 56 (REDO-INSETS-133).
  const insetTop = useScreenInsets().top;
  // Cancel, the title and Save changes stand on one line while their words fit; else the title goes under the two.
  const { width, fontScale } = useWindowDimensions();
  const under = width < 104 + 240 * fontScale;
  const styles = useMemo(() => {
    const base = makeActiveStyles(colors);
    return StyleSheet.create({
      ...base,
      container: { ...base.container, backgroundColor: sc.bgPrimary },
      // WORKOUT-C-2-M: the green of Train with light words and no rule; the one filled button is cream (the live workout's bar is WorkoutBar).
      topBar: { ...base.topBar, paddingTop: insetTop + layout.statusBarGap, backgroundColor: mast.ground, borderBottomWidth: 0 },
      topTitle: { ...base.topTitle, color: mast.ink },
      finishBtn: { ...base.finishBtn, minHeight: 44, justifyContent: 'center', backgroundColor: mast.ink },
      finishBtnText: { ...base.finishBtnText, color: mast.ground },
      content: { ...base.content, paddingTop: spacing.xl },
      // STYLE-WORKOUTS-M, nearest picked drawing C2_logger (no frame draws this screen): each exercise is the open
      // block card, the scheme's cream card (owner ruling 203-E91) with a 1 pt line, 16 pt corners and padding (rows 462-1065, cols 48-82), 16 pt apart.
      // These overrides are this screen's own; active-workout/styles.ts and the live workout do not change.
      exerciseCard: { ...base.exerciseCard, borderWidth: 1, borderBottomWidth: 1, ...schemeCardOutline, ...schemeCard,
        borderRadius: radius.card, padding: spacing.lg,
        paddingVertical: spacing.lg, marginBottom: spacing.lg },
      exerciseName: { ...base.exerciseName, color: sc.textPrimary },
      previousSetText: { ...base.previousSetText, color: sc.textMuted },
      addSetText: { ...base.addSetText, color: sc.textPrimary },
      setHeaderText: { ...base.setHeaderText, color: sc.textMuted },
      setText: { ...base.setText, color: sc.textMuted },
      // Set rows sit on the card with no rule and, as a done set of the live workout, no ground of their own; the fields are lifted onto the surface (C2_logger rows 762-873).
      setRow: { ...base.setRow, borderBottomWidth: 0 },
      setRowCompleted: { ...base.setRowCompleted, backgroundColor: 'transparent', borderBottomWidth: 0 },
      setInput: { ...base.setInput, color: sc.textPrimary, backgroundColor: sc.bgSurface, borderColor: sc.surface.sageLine,
        borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: sc.surface.sageLine },
      notesInput: { ...base.notesInput, color: sc.textPrimary, backgroundColor: sc.bgSurface, borderColor: sc.surface.sageLine,
        borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: sc.surface.sageLine },
    });
  }, [colors, sc, insetTop]);
  // This screen's own shapes, outside the map SetLogger reads: the card's title in Cormorant, as C2_logger draws
  // "Bench press" (rows 509-556), and the workout notes field on the page.
  const own = useMemo(() => StyleSheet.create({
    cancel: { color: mast.ink },
    twoLines: { flexWrap: 'wrap' },
    titleUnder: { flexBasis: '100%', paddingTop: 8 },
    cardTitle: { ...typography.h2, color: sc.textPrimary },
    off: { opacity: 0.4 },
    notesBlock: { marginHorizontal: layout.gutter },
  }), [sc]);
  const workout = useMemo(() => JSON.parse(route.params.workout) as LoggedWorkout, [route.params.workout]);
  const [exercises, setExercises] = useState(() => loggedWorkoutExercises(workout));
  // RUN-LOG-M: a run has no sets to correct; its numbers stand in its note ("3.1 miles, 28 min").
  const isRun = (exIdx: number) => !!readRunExercise(workout.exercises[exIdx]);
  const [notes, setNotes] = useState(workout.notes ?? '');
  const [saving, setSaving] = useState(false);
  const changed = useRef(false);
  const sending = useRef(false); // what is sent is fixed at the tap, before the page is drawn again

  const updateSet = <K extends keyof SessionSet>(exIdx: number, setIdx: number, field: K, value: SessionSet[K]) => {
    changed.current = true;
    setExercises((prev) => prev.map((ex, i) => i === exIdx ? {
      ...ex, sets: ex.sets.map((set, j) => j === setIdx ? { ...set, [field]: value } : set),
    } : ex));
  };

  // SET-EDIT-M: remove one saved set, no ask (Cancel asks before anything is
  // dropped; nothing is sent until Save changes). An exercise whose last set
  // goes stays, sent with 0 sets so its notes and the coach's ask are kept
  // (operator ruling 11-10). The count keys the rows: after a removal they
  // remount, so a removed row's field state never moves onto the next set.
  const [cuts, setCuts] = useState<number[]>([]);
  const totalSets = exercises.reduce((n, e) => n + e.sets.length, 0);
  const removeSet = (exIdx: number, setIdx: number) => {
    changed.current = true;
    setExercises((prev) => prev.map((ex, i) => i === exIdx ? { ...ex, sets: ex.sets.filter((_, j) => j !== setIdx) } : ex));
    setCuts((prev) => { const next = [...prev]; next[exIdx] = (next[exIdx] ?? 0) + 1; return next; });
  };

  // LOGGER-ADD-SET-M: a set that was done and not ticked. It starts with the numbers of the last one; with none left the
  // logger's 10 repetitions, but no seconds are made up. Its place is new, so no row is built anew and typing goes on.
  const addSet = (exIdx: number) => {
    if (sending.current) return;
    changed.current = true;
    setExercises((prev) => prev.map((ex, i) => {
      if (i !== exIdx || ex.sets.length >= MOST_SETS) return ex;
      const { weight, reps } = ex.sets[ex.sets.length - 1] ?? { weight: 0, reps: isTimedRow(ex) ? 0 : 10 };
      return { ...ex, sets: [...ex.sets, { weight, reps, completed: true }] };
    }));
  };

  const close = () => {
    if (!changed.current) { navigation.goBack(); return; }
    Alert.alert('Discard workout changes?', 'The saved workout stays unchanged.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard changes', style: 'destructive', onPress: () => navigation.goBack() },
    ]);
  };

  const save = async () => {
    sending.current = true;
    setSaving(true);
    try {
      await updateWorkoutOnce(workout.id, loggedWorkoutEditPayload(workout, exercises, notes));
      void qc.invalidateQueries({ queryKey: ['workouts'] });
      changed.current = false;
      navigation.goBack();
    } catch (err) {
      // What the server said is told as Finish tells it; without its words it is the connection.
      const refusal = refusalOf(err);
      // Gone from the server: Train reads its list again, so the row goes by itself.
      if (refusal && !canSendAgain(refusal)) void qc.invalidateQueries({ queryKey: ['workouts'] });
      if (refusal) Alert.alert(REFUSAL_COPY.title, refusalLines(refusal, REFUSAL_COPY).join('\n\n'));
      else Alert.alert('Workout changes not saved', 'The entries stay on this screen. Check the connection, then tap Save changes again.');
      sending.current = false;
      setSaving(false);
    }
  };

  const title = <View style={[styles.topCenter, under && own.titleUnder]}><Text style={styles.topTitle}>Edit workout</Text></View>;
  return <KeyboardAvoidingView keyboardVerticalOffset={keyboardOffset} style={styles.container}>
    <MastheadBand color={mast.ground} />
    <View style={[styles.topBar, under && own.twoLines]} testID="workout-history-edit-top">
      <HapticPressable intent="light" style={styles.toolButton} onPress={close} disabled={saving} accessibilityLabel="Cancel workout editing">
        <Text style={[styles.addSetText, own.cancel]}>Cancel</Text>
      </HapticPressable>
      {under ? null : title}
      <HapticPressable intent="success" style={styles.finishBtn} onPress={() => { void save(); }} disabled={saving} accessibilityLabel="Save workout changes" accessibilityState={{ disabled: saving, busy: saving }}>
        {saving ? <ActivityIndicator color={mast.ground} /> : <Text style={styles.finishBtnText}>Save changes</Text>}
      </HapticPressable>
      {under ? title : null}
    </View>
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
      <Text style={[typography.h2, { color: sc.textPrimary, marginHorizontal: spacing.xl, marginBottom: spacing.sm }]}>{drawnPlanName(workout.workout_name, 'card') || 'Saved workout'}</Text>
      <Text style={[styles.previousSetText, { marginHorizontal: 20, marginBottom: 12 }]}>Correct saved sets, weights, reps and notes.</Text>
      {exercises.map((exercise, exIdx) => <View key={exIdx} style={styles.exerciseCard}>
        <Text style={own.cardTitle}>{exercise.exerciseName}</Text>
        {isRun(exIdx) ? null : exercise.sets.length === 0 ? <Text style={[styles.previousSetText, { marginTop: 12 }]}>No sets left</Text> : <View style={[styles.setHeaderRow, { marginTop: 12 }]}>
          <Text style={[styles.setHeaderText, { width: 36 }]}>Set</Text>
          <Text style={[styles.setHeaderText, { flex: 1 }]}>Weight (lb)</Text>
          {/* LS-928 B1: a saved timed exercise is edited in seconds (K3-S-41). */}
          <Text style={[styles.setHeaderText, { flex: 1 }]}>{isTimedRow(exercise) ? 'Time (s)' : 'Reps'}</Text>
        </View>}
        {(isRun(exIdx) ? [] : exercise.sets).map((set, setIdx) => <SetLogger key={`${cuts[exIdx] ?? 0}-${setIdx}`} set={set} exIdx={exIdx} setIdx={setIdx} onUpdate={updateSet} onToggleComplete={() => undefined} colors={colors} styles={styles} hideCompletion editable={!saving} timed={isTimedRow(exercise)}
          // The one set left in the workout has no remove: Train's "Delete this workout" removes a whole workout.
          onRemove={totalSets > 1 ? removeSet : undefined} exerciseName={exercise.exerciseName} />)}
        {exercise.sets.length < MOST_SETS && !isRun(exIdx) ? <HapticPressable intent="medium" style={[styles.addSetBtn, saving && own.off]} disabled={saving} onPress={() => addSet(exIdx)}
          accessibilityRole="button" accessibilityState={{ disabled: saving }} accessibilityLabel={`Add set to ${exercise.exerciseName}`}>
          <Ionicons name="add-outline" size={20} color={sc.textPrimary} />
          <Text style={styles.addSetText}>Add set</Text>
        </HapticPressable> : null}
        <TextInput style={styles.notesInput} value={exercise.notes ?? ''} multiline maxLength={1000} placeholder="Exercise notes" placeholderTextColor={sc.textMuted} accessibilityLabel={`Notes for ${exercise.exerciseName}`} editable={!saving} onChangeText={(value) => {
          changed.current = true;
          setExercises((prev) => prev.map((e, i) => i === exIdx ? { ...e, notes: value } : e));
        }} />
      </View>)}
      <View style={own.notesBlock}>
        <TextInput style={styles.notesInput} value={notes} multiline maxLength={2000} placeholder="Workout notes" placeholderTextColor={sc.textMuted} accessibilityLabel="Workout notes" editable={!saving} onChangeText={(value) => { changed.current = true; setNotes(value); }} />
      </View>
    </ScrollView>
  </KeyboardAvoidingView>;
}
