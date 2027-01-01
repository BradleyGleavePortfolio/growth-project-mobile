/**
 * FREE-WORKOUT: the last page of a workout that nothing planned: what was done, a name for it if the client wants one, the
 * client's own words, and "Save as a routine" for the next time. It goes out the same way as every workout (the engine's `send`);
 * one that did not go out is told by LineDone.
 */
import React, { useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { HapticService } from '../../../../ui/haptics/haptics.service';
import { whatWasDone } from './freeWorkout';
import { OWN_NOTE_MAX, OwnWords, useKeyboardUp } from './LineDone';
import { LinePage } from './LinePage';
import { Heading, ROW, inter, serif, useRowSizes } from './LineRows';
import { barParts, type LineEngine } from './lineModel';
import { lineColors } from './lineRules';
import { lineWords } from './lineWords';

const c = lineColors.light;
/** A name is one line: the server takes 200 letters. */
const NAME_MAX = 100;

export function LineFreeDone({ engine, free }: { engine: LineEngine; free: NonNullable<LineEngine['free']> }): React.ReactElement {
  const { finished: { status }, totals, notes, setNotes, send, leave } = engine;
  const done = whatWasDone(engine.exercises);
  const shut = status !== 'open';
  const typing = useKeyboardUp();
  const { entry: size, small, label, line, under } = useRowSizes();
  const [named, setNamed] = useState(false);
  const [routine, setRoutine] = useState<'no' | 'saving' | 'saved' | 'failed'>('no');
  const saveRoutine = async () => {
    Keyboard.dismiss();
    setRoutine('saving');
    const saved = await free.saveRoutine();
    setRoutine(saved ? 'saved' : 'failed');
    if (saved) HapticService.success(); else HapticService.error();
  };
  return (
    <LinePage
      page="done" top="cross" onTop={() => { Keyboard.dismiss(); leave(); }} bar={barParts(done, true)} typing={typing} testID="line-free-done"
      button={{ label: lineWords.save, onPress: () => { Keyboard.dismiss(); send(); }, busy: status === 'sending' }}
    >
      <Heading text={lineWords.allDone} />
      <Text allowFontScaling={false} testID="line-sets-done" style={serif(line, c.soft)}>{lineWords.setsDone(totals.done, totals.sets)}</Text>
      <View style={styles.list}>
        {done.map(({ exerciseName, sets }, i) => (
          <View key={i} accessible style={styles.entry}>
            <Text allowFontScaling={false} style={[serif(size), styles.words]}>{exerciseName}</Text>
            <Text allowFontScaling={false} style={inter(small, c.soft)}>{lineWords.setsDone(sets.length, sets.length)}</Text>
          </View>
        ))}
      </View>
      <Text allowFontScaling={false} style={inter(small, c.soft)}>{lineWords.name}</Text>
      <TextInput
        value={free.given} onChangeText={free.rename} onFocus={() => setNamed(true)} onBlur={() => setNamed(false)} placeholder={free.name} placeholderTextColor={c.ink} editable={!shut} maxLength={NAME_MAX} selectTextOnFocus
        allowFontScaling={false} selectionColor={c.fill} accessibilityLabel={lineWords.name} returnKeyType="done" testID="line-name-field"
        style={[inter(label), styles.name, { borderColor: named && typing ? c.fill : c.edge }]}
      />
      <OwnWords value={notes} onChange={setNotes} most={OWN_NOTE_MAX} shut={shut} size={label} colors={c} onHeight={() => undefined} typing={typing && !named} onWrites={() => undefined} />
      <Pressable
        onPress={() => { void saveRoutine(); }} disabled={shut || routine === 'saving' || routine === 'saved'} accessibilityRole="button" testID="line-save-routine"
        style={({ pressed }) => [styles.routine, (pressed || routine === 'saving') && styles.pressed]}
      >
        <Text allowFontScaling={false} accessibilityLiveRegion="polite" style={[inter(label), routine !== 'saved' && styles.link]}>
          {routine === 'saved' ? lineWords.routineSaved : routine === 'failed' ? lineWords.routineFailed : lineWords.routine}
        </Text>
      </Pressable>
      <View style={{ height: under / 2 }} />
    </LinePage>
  );
}

const styles = StyleSheet.create({
  list: { paddingVertical: 20 },
  entry: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  words: { flex: 1, minWidth: 0 },
  name: { height: ROW, lineHeight: undefined, paddingHorizontal: 0, paddingVertical: 0, borderBottomWidth: 1 },
  routine: { minHeight: ROW, alignSelf: 'flex-start', justifyContent: 'center', marginTop: 8 },
  link: { textDecorationLine: 'underline' },
  pressed: { opacity: 0.6 },
});
