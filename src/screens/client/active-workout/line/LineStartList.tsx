/**
 * LINE-START-M: all exercises of a workout before it starts, behind the dots of LineStart. It says word for word what today's
 * page says of each: its letter, sets, weight, rest and note, what the coach changed on the day and what was taken out. A
 * superset is one entry.
 */
import React from 'react';
import { StyleSheet, Text, useWindowDimensions, View, type TextStyle } from 'react-native';
import type { AssignmentExercise } from '../../../../api/workoutBuilderApi';
import { useScreenInsets } from '../../../../ui/layout/Screen';
import { noteForClient } from '../../../../utils/coach/exerciseNote';
import type { AssignmentPrescription } from '../../../../utils/workout/assignmentPrescription';
import { restWords, type NameOf } from '../../../../utils/workout/changeLine';
import { isTimedRow } from '../../../../utils/workout/exerciseUnit';
import { blocksOf, roundsOf, rowChange, TRAIN_COPY, type Block } from '../../train/TrainToday';
import { useCoachItalic } from '../../workouts/workoutStyleC';
import { longestRest } from '../supersetRounds';
import { LinePage } from './LinePage';
import { FADE, foot, interLine, lineColors, serifLine, sizes } from './lineRules';
import { lineWords } from './lineWords';

export interface LineStartListProps {
  plan: Pick<AssignmentPrescription, 'exercises' | 'changes'>;
  nameOf: (exerciseId: string) => string;
  /** The names a change speaks of; one that is not known stays unknown. */
  knownName: NameOf;
  /** The first name of the coach whose changes these are. */
  by: string | null;
  /** clientStartedLine, when the coach changed a workout that is under way. */
  since: string | null;
  /** clientTakenOutLine. */
  takenOut: string | null;
  onClose: () => void;
}

const c = lineColors.light;
/** Today's words, "3 sets × 10 reps · 35 lb · rest 1:00". Where there is no room a line turns after a dot, never inside a number. */
const joined = (words: Array<string | null>) => words.filter((one): one is string => !!one).map((one) => one.replace(/ /g, '\u00a0')).join('\u00a0· ');
const serif = (size: number, ratio?: number): TextStyle =>
  ({ fontFamily: 'CormorantGaramond_500Medium', fontVariant: ['lining-nums'], fontSize: size, lineHeight: serifLine(size, ratio), color: c.ink });
const inter = (size: number, color: string, fontFamily = 'Inter_500Medium'): TextStyle => ({ fontFamily, fontSize: size, lineHeight: interLine(size, 1.4), color });

export function LineStartList({ plan, nameOf, knownName, by, since, takenOut, onClose }: LineStartListProps): React.ReactElement {
  const { width, height, fontScale } = useWindowDimensions();
  const s = sizes(width, height, fontScale || 1);
  const italic = useCoachItalic('CormorantGaramond_500Medium_Italic');
  const under = foot(useScreenInsets().bottom);
  const { changes } = plan;
  const strong = 'Inter_600SemiBold';

  const exercise = (ex: AssignmentExercise, at: number, superset: boolean) => {
    const changed = rowChange(ex, changes, by, knownName);
    const restChanged = changes.marks.get(ex.order)?.was?.rest_seconds !== undefined;
    const note = noteForClient(ex.notes);
    const facts = joined([
      lineWords.sets(ex.sets, ex.reps_or_duration_seconds, isTimedRow(ex)),
      ex.weight_lbs ? lineWords.weight(ex.weight_lbs) : null,
      (ex.rest_seconds && !superset) || restChanged ? restWords(ex.rest_seconds) : null,
    ]);
    return (
      <View key={`${ex.order}-${at}`} style={superset ? styles.inner : null} testID={`line-start-row-${ex.order}`}>
        <Text allowFontScaling={false} style={superset ? inter(s.label, c.ink, strong) : serif(s.line)}>{nameOf(ex.exercise_external_id)}</Text>
        <Text allowFontScaling={false} style={inter(s.label, c.soft)}>{facts}</Text>
        {changed ? <Text allowFontScaling={false} style={inter(s.label, c.fill, strong)} accessibilityLabel={changed.spoken}>{changed.shown.replace(/ ·/g, '\u00a0·').replace(/ × /g, '\u00a0×\u00a0')}</Text> : null}
        {note ? <Text allowFontScaling={false} style={[serif(s.long), italic, styles.note]}>{note}</Text> : null}
      </View>
    );
  };
  const entry = ({ letter, rows }: Block) => {
    const superset = rows.length > 1;
    const rest = superset ? longestRest(rows.map((ex) => ex.rest_seconds)) : null;
    return (
      <View key={letter} style={styles.entry} testID={`line-start-${letter}`}>
        {/* The letter of the block; for the eye alone, as today. */}
        <Text allowFontScaling={false} accessible={false} importantForAccessibility="no" accessibilityElementsHidden
          style={[inter(s.label, c.soft), styles.letter, { width: s.label * 1.75, lineHeight: serifLine(s.line) }]}>
          {letter}
        </Text>
        <View style={styles.words}>
          {superset ? (
            <View>
              <Text allowFontScaling={false} style={serif(s.line)}>{rows.map((ex) => nameOf(ex.exercise_external_id)).join(' + ')}</Text>
              <Text allowFontScaling={false} style={inter(s.label, c.soft)}>
                {joined([TRAIN_COPY.superset, TRAIN_COPY.rounds(roundsOf(rows)), rest ? restWords(rest) : null])}
              </Text>
            </View>
          ) : null}
          {rows.map((ex, at) => exercise(ex, at, superset))}
        </View>
      </View>
    );
  };

  return (
    <LinePage page="now" top="cross" onTop={onClose} testID="line-start-list">
      <View style={[styles.list, { paddingBottom: under + FADE }]}>
        <Text allowFontScaling={false} accessibilityRole="header" style={[serif(s.name), { marginLeft: -0.02 * s.name }]}>{lineWords.all}</Text>
        {since ? <Text allowFontScaling={false} style={[inter(s.label, c.ink), styles.since]}>{since}</Text> : null}
        {blocksOf(plan.exercises).map(entry)}
        {takenOut ? <Text allowFontScaling={false} style={[inter(s.label, c.ink), styles.entry]}>{takenOut}</Text> : null}
      </View>
    </LinePage>
  );
}

const styles = StyleSheet.create({
  list: { paddingTop: 8 },
  since: { marginTop: 8 },
  entry: { flexDirection: 'row', marginTop: 24 },
  letter: { textAlign: 'left' },
  words: { flex: 1, minWidth: 0 },
  inner: { marginTop: 12 },
  note: { marginTop: 4 },
});
