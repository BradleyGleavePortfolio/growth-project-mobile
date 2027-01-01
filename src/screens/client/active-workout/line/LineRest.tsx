/**
 * LINE-NOW-M: the rest between two sets, on a dark page: the time, "+30 sec" and "Change set 2", and what comes next. The
 * time is the engine's, from the phone's own clock. The next set opens at 0:00 by itself, or with the button.
 * FREE-WORKOUT: where nothing is planned the client says what comes next, "One more set" or "Next exercise". Both stand there
 * while the rest runs and after it, on a light page then.
 */
import React from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import HapticPressable from '../../../../components/HapticPressable';
import { radius } from '../../../../theme/tokens';
import { roundOf } from '../supersetRounds';
import { LinePage, type LineDraw } from './LinePage';
import { barParts, doneOf, type Cursor, type LineEngine } from './lineModel';
import { lineNowWords } from './lineNowWords';
import { ems, interLine, lineColors, sizes } from './lineRules';
import { lineWords, numbersLine } from './lineWords';
import { numbersAt, type Zeros } from './LitNumbers';

export interface LineRestProps {
  engine: LineEngine;
  /** What comes after the rest. */
  at: Cursor;
  /** The set just done, for "Change set 2". */
  last: Cursor | null;
  /** Opens a set over the running rest. */
  onPick: (at: Cursor) => void;
  onMore: () => void;
  zeros: Zeros;
  /** The clip of what comes next. None: its line stands alone. */
  clip?: Pick<LineDraw, 'shape' | 'sidesMayGo' | 'draw'> | null;
  /** The two ways on of a free workout; `at` is the set that was just done. */
  ways?: { more: () => void; next: () => void };
}

const CHIP = 48;
const BETWEEN = 12;
const INSIDE = 20;

export function LineRest({ engine, at, last, onPick, onMore, zeros, clip, ways }: LineRestProps): React.ReactElement {
  const { exercises, rest } = engine;
  const colors = lineColors[rest.on ? 'dark' : 'light'];
  const { width: W, height: H, fontScale } = useWindowDimensions();
  const { label, col } = sizes(W, H, fontScale || 1);
  const numberOf = ({ exercise, set }: Cursor) => roundOf(exercises[exercise], set) + 1;
  const chips = rest.on ? [{ words: lineNowWords.addRest, spoken: lineNowWords.addRestSpoken, name: 'add', onPress: rest.add }] : [];
  if (last) {
    const words = lineNowWords.changeSet(numberOf(last));
    chips.push({ words, spoken: words, name: 'change', onPress: () => onPick(last) });
  }
  // Side by side while they fit, else one under the other.
  const beside = chips.reduce((sum, { words }) => sum + ems(words, 'inter') * label + 2 * INSIDE, BETWEEN) <= col;
  const box: LineDraw = {
    kind: 'box',
    height: beside || chips.length < 2 ? CHIP : 2 * CHIP + BETWEEN,
    draw: () => (
      <View style={[styles.chips, beside && styles.beside]} testID="line-chips">
        {chips.map(({ words, spoken, name, onPress }) => (
          <HapticPressable key={name} intent="light" onPress={onPress} accessibilityRole="button" accessibilityLabel={spoken} testID={`line-${name}`} style={[styles.chip, { borderColor: colors.edge }]}>
            <Text allowFontScaling={false} numberOfLines={1} style={[styles.words, { fontSize: label, lineHeight: interLine(label), color: colors.ink }]}>{words}</Text>
          </HapticPressable>
        ))}
      </View>
    ),
  };
  const next = exercises[at.exercise];
  const numbers = numbersLine(numbersAt(engine, at, zeros.of(at)).numbers);
  const line: LineDraw = { kind: 'line', text: `${next.exerciseName}, ${numbers}` };
  const time = `${Math.floor(rest.seconds / 60)}:${String(rest.seconds % 60).padStart(2, '0')}`;
  if (ways) {
    const soFar: LineDraw = { kind: 'label', text: lineWords.setsSoFar(doneOf(next)) };
    return (
      <LinePage
        page={rest.on ? 'rest' : 'now'} dark={rest.on} top="dots" onTop={onMore} onFinish={engine.finish} bar={barParts(exercises)} testID="line-rest"
        groups={rest.on ? [[{ kind: 'time', text: time }], [box], [line, soFar]] : [[soFar, { kind: 'name', text: next.exerciseName }, { kind: 'line', text: numbers }], [box]]}
        button={{ label: lineWords.oneMore, onPress: ways.more }} second={{ label: lineWords.nextExercise, onPress: ways.next }}
      />
    );
  }
  return (
    <LinePage
      page="rest" dark top="dots" onTop={onMore} bar={barParts(exercises)} testID="line-rest"
      groups={[[{ kind: 'time', text: time }], [box], clip ? [{ ...clip, kind: 'clip' }, line] : [line]]}
      button={{ label: lineWords.startSet(numberOf(at)), onPress: rest.end }}
    />
  );
}

const styles = StyleSheet.create({
  chips: { alignItems: 'flex-start', gap: BETWEEN },
  beside: { flexDirection: 'row' },
  chip: { height: CHIP, paddingHorizontal: INSIDE - 1, justifyContent: 'center', borderWidth: 1, borderRadius: radius.chip },
  words: { fontFamily: 'Inter_500Medium' },
});
