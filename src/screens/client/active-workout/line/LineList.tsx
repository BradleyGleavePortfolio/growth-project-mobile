/**
 * LINE-MENU-M: all exercises of the workout, how far each is, and the way to any of them. A superset is one entry; with one of its
 * exercises skipped it is two until that one is back. A tap goes to the exercise's next set; a skipped one is brought back first;
 * of a done one the sets stand on a page of their own; from the dots that page opens at once, with the sets done so far. "Change
 * order" puts arrows in place of what was done. FREE-WORKOUT: with nothing planned an entry says what was done, and the page of a
 * done one offers one more set.
 */
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import HapticPressable from '../../../../components/HapticPressable';
import { moveExercise } from '../sessionQuality';
import { nextSet, partsOf, roundOf, sessionBlocks } from '../supersetRounds';
import type { SessionExercise } from '../types';
import { LinePage } from './LinePage';
import { Heading, ROW, Row, inter, serif, useBack, useRowSizes } from './LineRows';
import { barParts, doneOf, roundsDone, type Cursor, type LineEngine } from './lineModel';
import { lineColors } from './lineRules';
import { lineWords, numbersLine } from './lineWords';
import { numbersAt, type Zeros } from './LitNumbers';

export interface LineListProps {
  engine: LineEngine;
  zeros: Zeros;
  /** Goes to a set; null: to the next one. */
  onPick: (at: Cursor | null) => void;
  onClose: () => void;
  /** Opened for the sets that are done of these exercises, and nothing else: LineMenu. */
  only?: readonly number[];
  /** Opens one more set of an exercise: a free workout. */
  onOneMore?: (exercise: number) => void;
}

const c = lineColors.light;
/** The exercises of each entry: the ones of a superset that are still done together, and every other one alone. */
const entriesOf = (exercises: readonly SessionExercise[]): number[][] => sessionBlocks(exercises).flatMap((block) => {
  const together = partsOf(exercises, block).filter((i) => !exercises[i].skipped);
  return together.length < 2 ? block.map((i) => [i]) : block.flatMap((i) => (i === together[0] ? [together] : together.includes(i) ? [] : [[i]]));
});

export function LineList({ engine, zeros, onPick, onClose, only, onOneMore }: LineListProps): React.ReactElement {
  const { exercises } = engine;
  const { entry: size, small, label, under } = useRowSizes();
  const [ordering, setOrdering] = useState(false);
  const [sets, setSets] = useState<readonly number[] | null>(only ?? null);
  const up = () => { if (only) onClose(); setOrdering(false); setSets(null); };
  useBack(ordering || sets !== null, engine, up);
  const bar = barParts(exercises);
  const numbers = (at: Cursor) => numbersAt(engine, at, zeros.of(at)).numbers;

  if (sets) {
    // From the dots only what is done. From the list all: a set "Not done" of an exercise that was swapped away has no other way to it.
    const rowsOf = (i: number) => exercises[i].sets.flatMap((s, set) => (only && !s.completed ? [] : [set]));
    const [i] = sets;
    return (
      <LinePage
        page="now" top="cross" onTop={up} bar={bar} testID="line-sets"
        button={onOneMore && { label: lineWords.oneMore, look: 'outline', onPress: () => onOneMore(i) }}
      >
        {sets.filter((i) => rowsOf(i).length).map((i, nth) => (
          <React.Fragment key={i}>
            {nth ? <View style={styles.apart} /> : null}
            <Heading text={exercises[i].exerciseName} />
            {rowsOf(i).map((set) => (
              <Row key={set} words={lineWords.setLine(roundOf(exercises[i], set) + 1, numbersLine(numbers({ exercise: i, set })))} testID={`line-set-${i}-${set}`} onPress={() => onPick({ exercise: i, set })} />
            ))}
          </React.Fragment>
        ))}
        <View style={{ height: under }} />
      </LinePage>
    );
  }

  const open = (entry: readonly number[], left: boolean) => {
    const [i] = entry;
    if (left) engine.skip(i, false);
    const back = { exercise: i, set: exercises[i].sets.findIndex((s) => !s.completed) };
    const next = left ? back : nextSet(exercises, i);
    if (!exercises[i].sets.length) { engine.addSet(i); onPick({ exercise: i, set: 0 }); return; }
    if (next && entry.includes(next.exercise)) onPick({ exercise: next.exercise, set: next.set }); else setSets(entry);
  };

  const row = (entry: readonly number[]) => {
    const [i] = entry;
    const pair = entry.length > 1;
    const { done, of } = pair ? roundsDone(exercises, entry) : { done: doneOf(exercises[i]), of: engine.free ? doneOf(exercises[i]) : exercises[i].sets.length };
    const left = !pair && !!exercises[i].skipped && done < of;
    const whole = of > 0 && done === of;
    const name = lineWords.pair(entry.map((one) => exercises[one].exerciseName));
    const facts = pair ? lineWords.rounds(of) : !of ? '' : left && done ? lineWords.setsDone(done, of) : lineWords.entry(of, numbers({ exercise: i, set: 0 }));
    const right = left ? lineWords.skipped : whole ? '' : done ? lineWords.some(done, of) : '';
    const words = (
      <View style={styles.words}>
        <Text allowFontScaling={false} style={serif(size, left || whole ? c.pale : c.ink)}>{name}</Text>
        {facts ? <Text allowFontScaling={false} style={[inter(small, c.soft), styles.facts]}>{facts}</Text> : null}
      </View>
    );
    if (ordering) {
      // The whole superset goes: its first exercise up, its last one down.
      const arrow = (direction: -1 | 1) => {
        const from = entry[direction < 0 ? 0 : entry.length - 1];
        return <Arrow up={direction < 0} of={name} off={!!exercises[i].swappedAway || moveExercise(exercises, from, direction) === exercises} onPress={() => engine.move(from, direction)} testID={`line-${direction < 0 ? 'up' : 'down'}-${i}`} />;
      };
      return <View key={i} style={styles.entry} testID={`line-entry-${i}`}>{words}<View style={styles.arrows}>{arrow(-1)}{arrow(1)}</View></View>;
    }
    return (
      <HapticPressable
        key={i} intent="light" onPress={() => open(entry, left)} testID={`line-entry-${i}`} accessibilityRole="button"
        accessibilityLabel={[name, facts, whole ? lineWords.done : right, left ? lineWords.bringBack : ''].filter(Boolean).join('. ')}
        style={({ pressed }: { pressed: boolean }) => [styles.entry, pressed && styles.pressed]}
      >
        {words}
        {whole ? <Tick /> : right ? <Text allowFontScaling={false} style={inter(small, c.soft)}>{right}</Text> : null}
      </HapticPressable>
    );
  };

  const entries = entriesOf(exercises);
  return (
    <LinePage
      page="now" top="cross" onTop={ordering ? up : onClose} bar={bar} testID="line-list"
      button={ordering ? { label: lineWords.done, onPress: up } : { label: lineWords.add, look: 'outline', onPress: engine.add }}
    >
      <Heading text={lineWords.all} />
      {entries.length ? entries.map(row) : <Text allowFontScaling={false} style={[inter(label), styles.empty]}>{lineWords.empty}</Text>}
      <View style={styles.rest} />
      {entries.length > 1 && !ordering ? <Row words={lineWords.order} testID="line-order" onPress={() => setOrdering(true)} /> : null}
    </LinePage>
  );
}

const drawn = { fill: 'none', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const Tick = () => <Svg width={20} height={20} viewBox="0 0 20 20" testID="line-tick"><Path d="M4 10.5l4 4 8-9" stroke={c.fill} {...drawn} /></Svg>;
function Arrow({ up, of, off, onPress, testID }: { up: boolean; of: string; off: boolean; onPress: () => void; testID: string }) {
  return (
    <HapticPressable intent="light" onPress={onPress} disabled={off} accessibilityRole="button" accessibilityLabel={lineWords.move(of, up)} accessibilityState={{ disabled: off }} testID={testID} style={styles.arrow}>
      <Svg width={20} height={20} viewBox="0 0 20 20"><Path d={up ? 'M10 16.5V4M4.5 9.5L10 4l5.5 5.5' : 'M10 3.5V16M4.5 10.5L10 16l5.5-5.5'} stroke={off ? c.track : c.ink} {...drawn} /></Svg>
    </HapticPressable>
  );
}

const styles = StyleSheet.create({
  entry: { minHeight: 68, paddingVertical: 9, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  pressed: { opacity: 0.6 },
  words: { flex: 1, minWidth: 0 },
  facts: { marginTop: 2 },
  arrows: { flexDirection: 'row', marginRight: -12 },
  arrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  empty: { minHeight: ROW },
  rest: { flexGrow: 1 },
  apart: { height: 12 },
});
