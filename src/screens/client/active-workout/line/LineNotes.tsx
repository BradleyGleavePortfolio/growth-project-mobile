/** LINE-MENU-M: one note, of an exercise or of the workout, on a page of its own with the keyboard. Every letter is kept as it is typed. */
import React from 'react';
import { Keyboard, StyleSheet, Text, TextInput, useWindowDimensions } from 'react-native';
import { useKeyboardUp } from './LineDone';
import { LinePage } from './LinePage';
import { Heading, inter, useRowSizes } from './LineRows';
import { barParts, type LineEngine } from './lineModel';
import { interLine, lineColors } from './lineRules';
import { lineWords } from './lineWords';

/** As many letters as today's page takes. */
const EXERCISE_MAX = 1000;
const WORKOUT_MAX = 2000;

export interface LineNotesProps {
  engine: LineEngine;
  /** The exercise the note is of; null: of the whole workout. */
  of: number | null;
  onClose: () => void;
}

export function LineNotes({ engine, of, onClose }: LineNotesProps): React.ReactElement {
  const { exercises, notes, name } = engine;
  const { height } = useWindowDimensions();
  const { label } = useRowSizes();
  const typing = useKeyboardUp();
  const [heading, about, words, write, most] = of === null
    ? [lineWords.notes, name, notes, engine.setNotes, WORKOUT_MAX] as const
    : [lineWords.exerciseNotes, exercises[of].exerciseName, exercises[of].notes ?? '', (text: string) => engine.setNote(of, text), EXERCISE_MAX] as const;
  const line = interLine(label, 1.5);
  const close = () => { Keyboard.dismiss(); onClose(); };
  return (
    <LinePage page="now" top="cross" onTop={close} bar={barParts(exercises)} typing={typing} button={{ label: lineWords.done, onPress: close }} testID="line-notes">
      <Heading text={heading} />
      <Text allowFontScaling={false} style={inter(label, lineColors.light.soft)}>{about}</Text>
      <TextInput
        value={words} onChangeText={write} maxLength={most} multiline autoFocus allowFontScaling={false} textAlignVertical="top"
        accessibilityLabel={`${heading}, ${about}`} selectionColor={lineColors.light.fill} testID="line-note-field"
        // It grows with the words as far as there is room over the button and the keyboard, then they scroll inside.
        style={[styles.field, { fontSize: label, lineHeight: line, maxHeight: Math.floor(height / 4.5 / line) * line, borderColor: typing ? lineColors.light.fill : lineColors.light.edge }]}
      />
    </LinePage>
  );
}

const styles = StyleSheet.create({
  field: { marginTop: 24, padding: 0, paddingBottom: 16, borderBottomWidth: 1, fontFamily: 'Inter_400Regular', color: lineColors.light.ink },
});
