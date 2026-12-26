import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import HapticPressable from '../../../components/HapticPressable';
import type { ThemeColors } from '../../../theme/ThemeProvider';
import { lightTokens as sc, radius, schemeCard, schemeCardOutline, spacing, typography } from '../../../theme/tokens';
import { Headline } from '../../../ui';
import { PeakStar } from '../../../ui/charts/StyleCMarks';
import type { SessionExercise, SessionSet } from './types';
import type { ActiveWorkoutStyles } from './styles';
import { SetLogger } from './SetLogger';
import { blockLetter } from './blockLetter';
import { nextSet as nextIn } from './supersetRounds';
import { readsBW } from '../../../utils/workout/bodyWeight';

export type ExerciseCardProps = {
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
  /** LOGGER-SUPERSET-M: the block's letter; a superset has one for all its exercises. */
  letter?: string;
  isFirst?: boolean;
  isLast?: boolean;
  /** LOGGER-SUPERSET-M: only the name, the star line, the tools, Add set and the notes: SupersetCard draws the letter, the sets and the rest. */
  inSuperset?: boolean;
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
};

export function ExerciseCard(card: ExerciseCardProps) {
  const {
    exercise,
    exIdx,
    onAddSet,
    onRemoveExercise,
    onOpenExerciseDetail,
    colors,
    styles,
    onMove,
    onSwap,
    onChangeNotes,
    onChangeRest,
    letter = blockLetter(exIdx),
    isFirst = exIdx === 0,
    isLast,
    inSuperset = false,
    disabled = false,
    active = false,
    foldable = false,
    notStarted = false,
    bodyWeight = false,
    best,
  } = card;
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
  const nextSet = active ? nextIn([exercise])?.set ?? -1 : -1;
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
  const tile = <LetterTile letter={letter} done={done} active={active} testID={`exercise-letter-${exIdx}`} />;
  // C1 v2: "C  Romanian deadlift  3 × 8 · 135 lb", one tap opens the block.
  if (waiting) {
    const plan = planLine(exercise.sets, exercise.unit === 'seconds', bodyWeight);
    return (
      <ClosedBlock styles={styles} tile={tile} name={exercise.exerciseName} onOpen={() => setOpen(true)} testID={`exercise-waiting-${exIdx}`}
        label={`Show sets for ${exercise.exerciseName}${plan ? `, ${plan.replace(/ · BW$/, ' · body weight')}` : ''}`}>
        {plan ? <Text style={styles.exerciseSummary}>{plan}</Text> : null}
      </ClosedBlock>
    );
  }
  if (folded) {
    const sets = exercise.sets.length;
    return (
      <ClosedBlock styles={styles} tile={tile} name={`${letter} · ${exercise.exerciseName}`} onOpen={() => setOpen(true)} testID={`exercise-folded-${exIdx}`}
        label={`Show sets for ${exercise.exerciseName}, ${sets} of ${sets} ${sets === 1 ? 'set' : 'sets'} complete${best ? `. ${best.spoken}` : ''}`}
        done tall={!!best}>
        {best ? bestLine(false) : summary}
      </ClosedBlock>
    );
  }
  return (
    <View style={inSuperset ? local.part : [styles.exerciseCard, active && local.activeCard]} testID={active ? `exercise-active-${exIdx}` : undefined}>
      <View pointerEvents={disabled ? 'none' : 'auto'}>
      {/* C1 v2: a lettered block; the open one is the cream card. */}
      <View style={styles.exerciseHeader}>
        {inSuperset ? null : tile}
        <View style={styles.exerciseHeaderText}>
          <Headline level="h3">{exercise.exerciseName}</Headline>
          {inSuperset ? null : summary}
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
      {exercise.coachNote && !inSuperset ? (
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
      {onMove && !exercise.swappedAway && <>
        <HapticPressable intent="light" style={[styles.toolButton, isFirst && styles.toolButtonDisabled]} disabled={isFirst} onPress={() => onMove(exIdx, -1)} accessibilityLabel={`Move ${exercise.exerciseName} up`}>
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
      {inSuperset ? null : <RestTools styles={styles} restSec={exercise.restSec} of={exercise.exerciseName} buttons={!!onMove} onChange={onChangeRest && ((seconds) => onChangeRest(exIdx, seconds))} />}

      {/* C1 v2: each set is its own text row ("Set 2  155 lb × 6"), so no column headers. */}

      {inSuperset ? null : exercise.sets.map((_set, setIdx) => (
        <SetOf key={`${cuts}-${setIdx}`} card={card} setIdx={setIdx} nextUp={setIdx === nextSet} onRemoved={() => setCuts((n) => n + 1)} />
      ))}

      {exercise.swappedAway ? null : <HapticPressable intent="medium" style={styles.addSetBtn} onPress={() => onAddSet(exIdx)} accessibilityRole="button">
        <Ionicons name="add-outline" size={20} color={colors.primary} />
        <Text style={styles.addSetText}>Add set</Text>
      </HapticPressable>}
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

/** One set of an exercise as its row, on its own card or under a round of a superset (`round`, from 1). */
export function SetOf({ card, setIdx, nextUp, round, active = !!card.active, onRemoved }: {
  card: ExerciseCardProps; setIdx: number; nextUp: boolean; round?: number; active?: boolean; onRemoved: () => void;
}) {
  const { exercise, exIdx, onRemoveSet, styles } = card;
  return (
    <SetLogger
      set={exercise.sets[setIdx]}
      setIdx={setIdx}
      exIdx={exIdx}
      onUpdate={card.onUpdateSet}
      onToggleComplete={card.onToggleSetComplete}
      colors={card.colors}
      // Under a round no "Set 2" stands before the numbers, so "Previous" begins where they do.
      styles={round === undefined ? styles : { ...styles, previousLine: { ...styles.previousLine, marginLeft: 40 } }}
      // The cream card takes 16 and its line on each side: 3 on the left, 1 on the right.
      cardSides={active ? 36 : 0}
      previous={card.previous?.[setIdx]}
      editable={!card.disabled}
      nextUp={nextUp}
      timed={exercise.unit === 'seconds'}
      bodyWeight={card.bodyWeight}
      needsWeight={card.needsWeight}
      onRemove={onRemoveSet ? (ex, at) => onRemoveSet(ex, at, onRemoved) : undefined}
      exerciseName={exercise.exerciseName}
      round={round}
    />
  );
}

/** The block's letter beside its name, or the check once it is done. */
export function LetterTile({ letter, done, active, testID }: { letter: string; done: boolean; active: boolean; testID: string }) {
  return (
    <View style={[local.letter, done ? local.letterDone : active ? local.letterActive : local.letterOpen]}
      testID={testID} accessible={false} importantForAccessibility="no-hide-descendants">
      {done
        ? <Ionicons name="checkmark" size={16} color={sc.textOnAccent} />
        : <Text style={[local.letterText, { color: active ? sc.textOnAccent : sc.accentText }]}>{letter}</Text>}
    </View>
  );
}

/** A block closed to its name and one line (`children`): before its turn, or done and left. A tap opens it. */
export function ClosedBlock({ styles, tile, name, label, testID, onOpen, done = false, tall = false, children }: {
  styles: ActiveWorkoutStyles; tile: React.ReactNode; name: string; label: string; testID: string; onOpen: () => void; done?: boolean; tall?: boolean; children: React.ReactNode;
}) {
  return (
    <HapticPressable intent="light" style={styles.exerciseCard} onPress={onOpen} accessibilityRole="button" accessibilityState={{ expanded: false }}
      accessibilityLabel={label} testID={testID}>
      <View style={[styles.exerciseHeader, local.foldedHeader, tall ? local.foldedBest : null]}>
        {tile}
        <View style={styles.exerciseHeaderText}>
          <Text style={styles.exerciseName}>{name}</Text>
          {children}
        </View>
        {done ? <Ionicons name="chevron-down" size={20} color={sc.textPrimary} /> : null}
      </View>
    </HapticPressable>
  );
}

/** The rest of an exercise, or of a superset (`of`). A coach's own number stands under the three buttons. */
export function RestTools({ styles, restSec, of, buttons, onChange }: {
  styles: ActiveWorkoutStyles; restSec?: number; of: string; buttons: boolean; onChange?: (seconds: number) => void;
}) {
  return (
    <>
      {buttons && <View style={styles.exerciseRestTools}>
        <Text style={styles.setHeaderText}>Rest</Text>
        {[60, 90, 120].map((seconds) => <HapticPressable key={seconds} intent="light" style={styles.toolButton} onPress={() => onChange?.(seconds)} accessibilityLabel={`Set rest for ${of} to ${seconds} seconds`} accessibilityState={{ selected: restSec === seconds }}>
          <Text style={[styles.addSetText, restSec !== seconds && { color: sc.textMuted }]}>{seconds}s</Text>
        </HapticPressable>)}
      </View>}
      {onChange && ![60, 90, 120].includes(restSec ?? 0) && <Text style={styles.previousSetText}>Rest: {restSec ?? 0}s · From the plan</Text>}
    </>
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
  // LOGGER-SUPERSET-M: one exercise's tools on the superset's card, under a line.
  part: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: sc.border, paddingTop: 12, marginTop: 12 },
});

/** The cream card of the block in progress, for a superset too. */
export const activeCard = local.activeCard;
