import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import HapticPressable from '../../../components/HapticPressable';
import type { ThemeColors } from '../../../theme/ThemeProvider';
import { lightTokens as sc, radius, schemeCard, schemeCardOutline, spacing, typography } from '../../../theme/tokens';
import { Headline } from '../../../ui';
import { PeakStar } from '../../../ui/charts/StyleCMarks';
import type { SessionExercise, SessionSet } from '../active-workout/types';
import type { ActiveWorkoutStyles } from './styles';
import { SetLogger } from './SetLogger';
import { blockLetter } from '../active-workout/blockLetter';
import { readsBW } from '../../../utils/workout/bodyWeight';

export function ExerciseCard({
  exercise,
  exIdx,
  onUpdateSet,
  onToggleSetComplete,
  onAddSet,
  onRemoveSet,
  onRemoveExercise,
  onOpenExerciseDetail,
  colors,
  styles,
  previous,
  onMove,
  onSwap,
  onChangeNotes,
  onChangeRest,
  isLast,
  disabled = false,
  active = false,
  foldable = false,
  notStarted = false,
  bodyWeight = false,
  needsWeight = false,
  best,
}: {
  exercise: SessionExercise;
  exIdx: number;
  onUpdateSet: <K extends keyof SessionSet>(exIdx: number, setIdx: number, field: K, value: SessionSet[K]) => void;
  onToggleSetComplete: (exIdx: number, setIdx: number) => void;
  onAddSet: (exIdx: number) => void;
  /** SET-EDIT-M: removes one set; `removed` is called once it has gone (after the ask for a logged set). */
  onRemoveSet?: (exIdx: number, setIdx: number, removed: () => void) => void;
  onRemoveExercise: (exIdx: number) => void;
  onOpenExerciseDetail: (exercise: SessionExercise) => void;
  colors: ThemeColors;
  styles: ActiveWorkoutStyles;
  previous?: SessionSet[];
  onMove?: (index: number, direction: -1 | 1) => void;
  onSwap?: (index: number) => void;
  onChangeNotes?: (index: number, notes: string) => void;
  onChangeRest?: (index: number, seconds: number) => void;
  isLast?: boolean;
  disabled?: boolean;
  /** C1 v2: the exercise in progress sits on the scheme's cream card. */
  active?: boolean;
  /** C1 v2: every set is done and the client has moved on, so the block folds. */
  foldable?: boolean;
  /** C1 v2: a later block with no set done yet is one line with its plan until tapped. */
  notStarted?: boolean;
  /** FIX-928-BW (#197-E10): a body-weight exercise; its unloaded sets read BW. */
  bodyWeight?: boolean;
  /** LOGGER-WEEK-ONE-M: the exercise is known to take a weight (SetLogger asks for a missing one). */
  needsWeight?: boolean;
  /** PR-ALERTS-M: this block holds the exercise's recent best (blockBest.ts); `event` fades the star in once. */
  best?: { text: string; spoken: string; event?: string } | null;
}) {
  const [open, setOpen] = useState(false);
  // PR-ALERTS-M: the star sits centred on the sub line's first row at any text size; the row grows, the star does not.
  const { fontScale } = useWindowDimensions();
  const firstRow = (StyleSheet.flatten(styles.exerciseSummary).lineHeight ?? 18) * (fontScale || 1);
  // SET-EDIT-M: rows are keyed by index and hold their own state (open fields,
  // a typed draft); after a removal they remount, so none of it moves onto the
  // set that takes the removed one's place. Nothing here is saved.
  const [cuts, setCuts] = useState(0);
  const folded = foldable && !open;
  const waiting = notStarted && !open && !active;
  const done = exercise.sets.length > 0 && exercise.sets.every((set) => set.completed);
  // The first set still to do gets the filled "As planned" in the active block.
  const nextSet = active ? exercise.sets.findIndex((set) => !set.completed) : -1;
  const summary = (
    <Text style={styles.exerciseSummary}>
      {exercise.sets.filter((set) => set.completed).length} of {exercise.sets.length} {exercise.sets.length === 1 ? 'set' : 'sets'} complete
    </Text>
  );
  // PR-ALERTS-M (C1 v2 C2_logger): the gold star and its line under the name while this block holds the recent best.
  // Open, it is one element read as the spoken sentence; folded, the header's one label says it. The star is silent.
  const bestLine = (open: boolean) => best ? (
    <View style={local.best} testID={`exercise-best-${exIdx}`} accessible={open} accessibilityLabel={open ? best.spoken : undefined}>
      <View style={[local.bestStar, { height: firstRow }]}><PeakStar size={14} event={best.event} testID={`exercise-best-star-${exIdx}`} /></View>
      <Text style={[styles.exerciseSummary, local.bestText]}>{best.text}</Text>
    </View>
  ) : null;
  // C1 v2 (MOCKUP3/C1/style-c-v2/C2_logger): lettered blocks A, B, C...
  const letter = (
    <View style={[local.letter, done ? local.letterDone : active ? local.letterActive : local.letterOpen]}
      testID={`exercise-letter-${exIdx}`} accessible={false} importantForAccessibility="no-hide-descendants">
      {done
        ? <Ionicons name="checkmark" size={16} color={sc.textOnAccent} />
        : <Text style={[local.letterText, { color: active ? sc.textOnAccent : sc.accentText }]}>{blockLetter(exIdx)}</Text>}
    </View>
  );
  // C1 v2: "C  Romanian deadlift  3 × 8 · 135 lb", one tap opens the block.
  if (waiting) {
    const plan = planLine(exercise.sets, exercise.unit === 'seconds', bodyWeight);
    return (
      <HapticPressable intent="light" style={styles.exerciseCard} onPress={() => setOpen(true)}
        accessibilityRole="button" accessibilityState={{ expanded: false }}
        accessibilityLabel={`Show sets for ${exercise.exerciseName}${plan ? `, ${plan.replace(/ · BW$/, ' · body weight')}` : ''}`}
        testID={`exercise-waiting-${exIdx}`}>
        <View style={[styles.exerciseHeader, local.foldedHeader]}>
          {letter}
          <View style={styles.exerciseHeaderText}>
            <Text style={styles.exerciseName}>{exercise.exerciseName}</Text>
            {plan ? <Text style={styles.exerciseSummary}>{plan}</Text> : null}
          </View>
        </View>
      </HapticPressable>
    );
  }
  if (folded) {
    const sets = exercise.sets.length;
    return (
      <HapticPressable intent="light" style={styles.exerciseCard} onPress={() => setOpen(true)}
        accessibilityRole="button" accessibilityState={{ expanded: false }}
        accessibilityLabel={`Show sets for ${exercise.exerciseName}, ${sets} of ${sets} ${sets === 1 ? 'set' : 'sets'} complete${best ? `. ${best.spoken}` : ''}`}
        testID={`exercise-folded-${exIdx}`}>
        <View style={[styles.exerciseHeader, local.foldedHeader, best ? local.foldedBest : null]}>
          {letter}
          <View style={styles.exerciseHeaderText}>
            <Text style={styles.exerciseName}>{`${blockLetter(exIdx)} · ${exercise.exerciseName}`}</Text>
            {best ? bestLine(false) : summary}
          </View>
          <Ionicons name="chevron-down" size={20} color={sc.textPrimary} />
        </View>
      </HapticPressable>
    );
  }
  return (
    <View style={[styles.exerciseCard, active && local.activeCard]} testID={active ? `exercise-active-${exIdx}` : undefined}>
      <View pointerEvents={disabled ? 'none' : 'auto'}>
      {/* C1 v2: a lettered block; the open one is the cream card. */}
      <View style={styles.exerciseHeader}>
        {letter}
        <View style={styles.exerciseHeaderText}>
          <Headline level="h3">{exercise.exerciseName}</Headline>
          {summary}
          {bestLine(true)}
        </View>
        {foldable ? (
          <HapticPressable intent="light" style={styles.toolButton} onPress={() => setOpen(false)}
            accessibilityRole="button" accessibilityState={{ expanded: true }} accessibilityLabel={`Hide sets for ${exercise.exerciseName}`}>
            <Ionicons name="chevron-up" size={20} color={sc.textPrimary} />
          </HapticPressable>
        ) : null}
      </View>
      {/* FU-WORKLOG-126: the coach's note used to show only on the screen
          before Start, never while the client was doing the sets. */}
      {exercise.coachNote ? (
        <Text style={styles.coachNote} testID={`coach-note-${exIdx}`}>
          Coach note: {exercise.coachNote}
        </Text>
      ) : null}
      <View style={styles.exerciseTools}>
          {/* Opens the exercise's own page (modal): the history, the muscles,
              the equipment and the steps. v1 has no exercise videos, so the
              sign promises none; an exercise that has one keeps its play
              control on that page. */}
          <HapticPressable
            intent="light"
            style={styles.toolButton}
            onPress={() => onOpenExerciseDetail(exercise)}
            accessibilityRole="button"
            accessibilityLabel={`How to do ${exercise.exerciseName}`}
          >
            <Ionicons name="information-circle-outline" size={24} color={sc.textMuted} />
          </HapticPressable>
          <HapticPressable
            intent="warning"
            style={styles.toolButton}
            onPress={() => onRemoveExercise(exIdx)}
            accessibilityRole="button"
            accessibilityLabel={`Remove ${exercise.exerciseName}`}
            testID={`remove-exercise-${exIdx}`}
          >
            <Ionicons name="trash-outline" size={24} color={sc.textMuted} />
          </HapticPressable>
      {onMove && <>
        <HapticPressable intent="light" style={[styles.toolButton, exIdx === 0 && styles.toolButtonDisabled]} disabled={exIdx === 0} onPress={() => onMove(exIdx, -1)} accessibilityLabel={`Move ${exercise.exerciseName} up`}>
          <Ionicons name="arrow-up-outline" size={24} color={sc.textMuted} />
        </HapticPressable>
        <HapticPressable intent="light" style={[styles.toolButton, isLast && styles.toolButtonDisabled]} disabled={isLast} onPress={() => onMove(exIdx, 1)} accessibilityLabel={`Move ${exercise.exerciseName} down`}>
          <Ionicons name="arrow-down-outline" size={24} color={sc.textMuted} />
        </HapticPressable>
        <HapticPressable intent="light" style={styles.toolButton} onPress={() => onSwap?.(exIdx)} accessibilityLabel={`Swap ${exercise.exerciseName}`}>
          <Ionicons name="swap-horizontal-outline" size={24} color={sc.textMuted} />
        </HapticPressable>
      </>}
      </View>
      {onMove && <View style={styles.exerciseRestTools}>
        <Text style={styles.setHeaderText}>Rest</Text>
        {[60, 90, 120].map((seconds) => <HapticPressable key={seconds} intent="light" style={styles.toolButton} onPress={() => onChangeRest?.(exIdx, seconds)} accessibilityLabel={`Set rest for ${exercise.exerciseName} to ${seconds} seconds`} accessibilityState={{ selected: exercise.restSec === seconds }}>
          <Text style={[styles.addSetText, exercise.restSec !== seconds && { color: sc.textMuted }]}>{seconds}s</Text>
        </HapticPressable>)}
      </View>}
      {onChangeRest && ![60, 90, 120].includes(exercise.restSec ?? 0) && <Text style={styles.previousSetText}>Rest: {exercise.restSec ?? 0}s · From the plan</Text>}

      {/* C1 v2: each set is its own text row ("Set 2  155 lb × 6"), so no column headers. */}

      {exercise.sets.map((set, setIdx) => (
        <SetLogger
          key={`${cuts}-${setIdx}`}
          set={set}
          setIdx={setIdx}
          exIdx={exIdx}
          onUpdate={onUpdateSet}
          onToggleComplete={onToggleSetComplete}
          colors={colors}
          styles={styles}
          previous={previous?.[setIdx]}
          editable={!disabled}
          nextUp={setIdx === nextSet}
          timed={exercise.unit === 'seconds'}
          bodyWeight={bodyWeight}
          needsWeight={needsWeight}
          onRemove={onRemoveSet ? (ex, at) => onRemoveSet(ex, at, () => setCuts((n) => n + 1)) : undefined}
          exerciseName={exercise.exerciseName}
        />
      ))}

      <HapticPressable intent="medium" style={styles.addSetBtn} onPress={() => onAddSet(exIdx)} accessibilityRole="button">
        <Ionicons name="add-outline" size={20} color={colors.primary} />
        <Text style={styles.addSetText}>Add set</Text>
      </HapticPressable>
      {onChangeNotes && <TextInput
        style={styles.notesInput}
        value={exercise.notes ?? ''}
        onChangeText={(notes) => onChangeNotes(exIdx, notes)}
        placeholder="Exercise notes"
        placeholderTextColor={colors.textMuted}
        accessibilityLabel={`Notes for ${exercise.exerciseName}`}
        maxLength={1000}
        multiline
        editable={!disabled}
      />}
      </View>
    </View>
  );
}

/**
 * C1 v2 plan line from the block's first set: "3 × 8 · 135 lb"; a coach's zero
 * stays "0 lb". TIMED-SETS-M: a timed block reads "3 × 60 sec". FIX-928-BW: a
 * body-weight exercise's zero reads "BW" ("3 × 60 sec · BW").
 */
export function planLine(sets: SessionSet[], timed = false, bodyWeight = false): string {
  const first = sets[0];
  if (!first) return '';
  const weight = first.weight > 0 || first.prescribedZero ? ` · ${readsBW(bodyWeight, first.weight) ? 'BW' : `${first.weight} lb`}` : '';
  return first.reps > 0 ? `${sets.length} × ${first.reps}${timed ? ' sec' : ''}${weight}` : `${sets.length} ${sets.length === 1 ? 'set' : 'sets'}${weight}`;
}

export { blockLetter };

const local = StyleSheet.create({
  // The block letter beside the exercise name; decorative, so screen readers skip it.
  letter: { width: 32, height: 32, borderRadius: radius.input, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  letterOpen: { borderWidth: 1, borderColor: sc.accentText, backgroundColor: 'transparent' },
  letterActive: { backgroundColor: sc.accent },
  letterDone: { backgroundColor: sc.accent },
  letterText: { ...typography.h3, fontSize: 17, lineHeight: 22 },
  foldedHeader: { marginBottom: 0, alignItems: 'center' },
  // PR-ALERTS-M: with the star line the folded header is three rows; the tile and chevron stay by the name, as drawn.
  foldedBest: { alignItems: 'flex-start' },
  best: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs },
  // The 14 pt star (its drawn star 10.5 pt) is centred on the first row of the 13/18 line; it does not grow with the text.
  bestStar: { justifyContent: 'center' },
  bestText: { flex: 1 },
  // C1 v2: the exercise in progress on the scheme's cream card (owner ruling 203-E91) with a 1 pt line.
  activeCard: {
    borderWidth: 1,
    ...schemeCardOutline,
    ...schemeCard,
    borderRadius: radius.card,
    paddingHorizontal: 16,
    marginVertical: 12,
  },
});
