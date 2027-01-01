/**
 * LINE-MENU-M: what stands behind the dots. First what can be done with the exercise in front, then the workout as a whole. A
 * tap leads back to the workout, but for the seconds of Rest, which are chosen here.
 */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { PICKER_ROWS, exerciseById, exerciseByName } from '../../../../utils/workout/exerciseSearch';
import { MUSCLES } from '../ExerciseImage';
import { isAssigned } from '../sessionQuality';
import { roundOf } from '../supersetRounds';
import type { SessionExercise } from '../types';
import { LinePage } from './LinePage';
import { Heading, RestChips, Row, useRowSizes } from './LineRows';
import { barParts, doneSets, type Cursor, type LineEngine } from './lineModel';
import { lineNowWords } from './lineNowWords';
import { lineWords } from './lineWords';

export interface LineMenuProps {
  engine: LineEngine;
  /** The set it was opened from: its exercise is the one swapped, skipped or removed. */
  at: Cursor;
  /** The exercises that belong together with it, itself among them. */
  block: readonly number[];
  /** Opens the list of all exercises, or the page for a note: of this exercise, or of the workout (null). */
  onList: () => void;
  /** Opens the sets that are done of the exercise in front, or of the superset it stands in. */
  onSets: () => void;
  onNotes: (exercise: number | null) => void;
  /** Goes to a set; null: to the next one. */
  onPick: (at: Cursor | null) => void;
  /** This set is out of the workout. */
  onRemoved: (at: Cursor) => void;
  /** The exercise that was swapped in, and where it stands. */
  onSwapped: (exercise: number, id: string) => void;
  onClose: () => void;
}

/** The chip of the list of exercises that an exercise is under; none for one that has no chip there. */
const chipOf = ({ exerciseId, exerciseName }: SessionExercise): string | undefined =>
  MUSCLES.find((word) => word === (exerciseById(exerciseId) ?? exerciseByName(PICKER_ROWS, exerciseName))?.muscle);

export function LineMenu({ engine, at, block, onList, onSets, onNotes, onPick, onRemoved, onSwapped, onClose }: LineMenuProps): React.ReactElement {
  const { exercises, totals, clock } = engine;
  const { exercise: i, set } = at;
  const exercise = exercises[i];
  const { sets, restSec = 0, skipped, swappedAway } = exercise;
  const { under } = useRowSizes();
  const [own] = useState(restSec);
  const addSet = () => {
    if (skipped) engine.skip(i, false);
    engine.addSet(i);
    // From a set that is done to the new one, else back to the one in front.
    if (sets[set].completed) onPick({ exercise: i, set: sets.length }); else onClose();
  };
  // The sets that are done, but the one in front: one of this exercise opens at once, more of them on the page of its sets.
  const done = doneSets(exercises, block).filter((one) => one.exercise !== i || one.set !== set);
  const only = done.length === 1 && done[0].exercise === i ? done[0] : null;
  return (
    <LinePage page="now" top="cross" onTop={onClose} bar={barParts(exercises)} testID="line-menu">
      <Heading text={exercise.exerciseName} />
      <Row words={lineWords.howTo} testID="line-how" onPress={() => { onClose(); engine.howTo(i); }} />
      {swappedAway ? null : <Row words={lineWords.swap} testID="line-swap" onPress={() => { onClose(); engine.swap(i, chipOf(exercise), onSwapped); }} />}
      {done.length ? <Row words={only ? lineNowWords.changeSet(roundOf(exercise, only.set) + 1) : lineNowWords.changeSets} testID="line-change-set" onPress={() => (only ? onPick(only) : onSets())} /> : null}
      {/* Free: one more set is asked for after each Done, and another exercise can come in here. */}
      {swappedAway || engine.free ? null : <Row words={lineWords.addSet} testID="line-add-set" onPress={addSet} />}
      {sets.length > 1 ? (
        <Row words={lineWords.removeSet(roundOf(exercise, set) + 1)} testID="line-remove-set" onPress={() => engine.removeSet(i, set, () => { onRemoved(at); onClose(); })} />
      ) : null}
      <Row words={lineWords.exerciseNotes} testID="line-exercise-notes" onPress={() => onNotes(i)} />
      <RestChips own={own} chosen={restSec} onChoose={(seconds) => engine.setRest(i, seconds)} />
      {!isAssigned(exercise) ? <Row words={lineWords.remove} testID="line-remove" onPress={() => engine.remove(i, () => onPick(null))} />
        : skipped || sets.every((one) => one.completed) ? null
          : <Row words={lineWords.skip} testID="line-skip" onPress={() => { engine.skip(i, true); onPick(null); }} />}
      <View style={styles.gap} />
      {engine.free ? <Row words={lineWords.addAn} testID="line-add" onPress={engine.add} /> : null}
      <Row words={lineWords.all} right={lineWords.soFar(clock, totals.done, totals.sets)} testID="line-all" onPress={onList} />
      <Row words={lineWords.notes} testID="line-notes-row" onPress={() => onNotes(null)} />
      <Row words={lineWords.later} testID="line-later" onPress={engine.saveForLater} />
      <Row words={lineWords.finish} testID="line-finish" onPress={engine.finish} />
      <View style={{ height: under }} />
    </LinePage>
  );
}

const styles = StyleSheet.create({ gap: { minHeight: 20, maxHeight: 52, flexGrow: 1 } });
