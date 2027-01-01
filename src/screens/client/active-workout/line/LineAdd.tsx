/**
 * FREE-WORKOUT: "Add an exercise". A free workout begins here, and comes back here for the next one. Search, then the exercises
 * the client used last and does most, then all of our list; several can be ticked before the button puts them in, in the order
 * they were ticked. Only what the phone holds is read, so it opens without a signal.
 */
import React, { useMemo, useState } from 'react';
import { FlatList, Keyboard, StyleSheet, Text, TextInput, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import HapticPressable from '../../../../components/HapticPressable';
import { PICKER_ROWS, pickExercises } from '../../../../utils/workout/exerciseSearch';
import { previousSets } from '../sessionQuality';
import type { Exercise } from '../types';
import { usedBefore } from './freeWorkout';
import { useKeyboardUp } from './LineDone';
import { LinePage } from './LinePage';
import { Heading, ROW, inter, serif, useRowSizes } from './LineRows';
import type { LineEngine } from './lineModel';
import { FADE, GUTTER, lineColors } from './lineRules';
import { lineWords, numbersLine } from './lineWords';

const c = lineColors.light;
type Entry = { key: string; heading: string } | { key: string; row: Exercise; fact: string };

const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

export function LineAdd({ engine, onAdd, onClose }: { engine: LineEngine; onAdd: (picked: readonly Exercise[]) => void; onClose: () => void }): React.ReactElement {
  const { history } = engine;
  const { entry: size, small, label, under } = useRowSizes();
  const typing = useKeyboardUp();
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState<readonly Exercise[]>([]);

  const entries = useMemo((): Entry[] => {
    /** What was done of it last time, else the muscle and the tool. */
    const entry = (row: Exercise): Entry => {
      const [last] = previousSets(history, row.name, undefined);
      const fact = last?.reps ? lineWords.lastTime(numbersLine({ weight: last.weight, reps: last.reps, bw: !last.weight, timed: false, quiet: false }))
        : [capital(row.muscle), row.equipment].filter(Boolean).join(', ');
      return { key: row.id, row, fact };
    };
    if (search.trim()) return pickExercises(PICKER_ROWS, search, 'All').map(entry);
    const { last, most } = usedBefore(history);
    const known = new Set([...last, ...most]);
    const part = (heading: string, rows: readonly Exercise[]): Entry[] => (rows.length ? [{ key: heading, heading }, ...rows.map(entry)] : []);
    return [...part(lineWords.lastUsed, last), ...part(lineWords.doneMost, most), ...part(known.size ? lineWords.all : '', PICKER_ROWS.filter((row) => !known.has(row)))];
  }, [history, search]);

  const toggle = (row: Exercise) => setPicked((was) => (was.includes(row) ? was.filter((one) => one !== row) : [...was, row]));
  const line = ({ item }: { item: Entry }) => {
    if ('heading' in item) return item.heading ? <Text allowFontScaling={false} accessibilityRole="header" style={[inter(small, c.soft), styles.part]}>{item.heading}</Text> : null;
    const { row, fact } = item;
    const checked = picked.includes(row);
    return (
      <HapticPressable
        intent="light" onPress={() => toggle(row)} accessibilityRole="checkbox" accessibilityState={{ checked }} accessibilityLabel={`${row.name}. ${fact}`} testID={`line-pick-${row.id}`}
        style={({ pressed }: { pressed: boolean }) => [styles.entry, pressed && styles.pressed]}
      >
        <View style={styles.words}>
          <Text allowFontScaling={false} style={serif(size)}>{row.name}</Text>
          {fact ? <Text allowFontScaling={false} style={inter(small, c.soft)}>{fact}</Text> : null}
        </View>
        <View style={[styles.tick, checked && styles.ticked]}>
          {checked ? <Svg width={18} height={18} viewBox="0 0 20 20"><Path d="M4 10.5l4 4 8-9" stroke={c.page} fill="none" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" /></Svg> : null}
        </View>
      </HapticPressable>
    );
  };

  return (
    <LinePage
      page="now" top="cross" onTop={() => { Keyboard.dismiss(); onClose(); }} typing={typing} testID="line-add-page"
      button={picked.length ? { label: lineWords.addPicked(picked.length), onPress: () => { Keyboard.dismiss(); onAdd(picked); } } : undefined}
      body={(
        <>
          <View style={styles.top}>
            <Heading text={lineWords.addAn} />
            <TextInput
              value={search} onChangeText={setSearch} placeholder={lineWords.search} placeholderTextColor={c.soft} accessibilityLabel={lineWords.search} autoCorrect={false} returnKeyType="search"
              selectTextOnFocus allowFontScaling={false} selectionColor={c.fill} testID="line-search" style={[inter(label), styles.search, { borderColor: typing ? c.fill : c.edge }]}
            />
          </View>
          <FlatList
            data={entries} keyExtractor={({ key }) => key} renderItem={line} extraData={picked} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
            contentContainerStyle={{ paddingHorizontal: GUTTER, paddingBottom: picked.length ? FADE : under }} showsVerticalScrollIndicator={false}
            ListEmptyComponent={<Text allowFontScaling={false} style={[inter(label, c.soft), styles.part]}>{lineWords.noMatch}</Text>}
          />
        </>
      )}
    />
  );
}

const styles = StyleSheet.create({
  top: { paddingHorizontal: GUTTER, paddingBottom: 8 },
  search: { height: ROW, lineHeight: undefined, paddingHorizontal: 0, paddingVertical: 0, borderBottomWidth: 1 },
  part: { paddingTop: 20, paddingBottom: 4 },
  entry: { minHeight: 68, paddingVertical: 9, flexDirection: 'row', alignItems: 'center', gap: 12 },
  pressed: { opacity: 0.6 },
  words: { flex: 1, minWidth: 0, gap: 2 },
  tick: { width: 28, height: 28, borderRadius: 14, borderWidth: 1.5, borderColor: c.edge, alignItems: 'center', justifyContent: 'center' },
  ticked: { backgroundColor: c.fill, borderColor: c.fill },
});
