/**
 * LINE-NOW-M: the rest between two sets, on a dark page: the time, "+30 sec" and "Change set 2", and what comes next. The
 * time is the engine's, from the phone's own clock. The next set opens at 0:00 by itself, or with the button.
 */
import React from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import HapticPressable from '../../../../components/HapticPressable';
import { radius } from '../../../../theme/tokens';
import { roundOf } from '../supersetRounds';
import { LinePage, type LineDraw } from './LinePage';
import { barParts, type Cursor, type LineEngine } from './lineModel';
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
  /** The clip of what comes next. None: its line stands alone. LINE-CLIPS-M hands it over; until then there is none. */
  clip?: Pick<LineDraw, 'shape' | 'sidesMayGo' | 'draw'> | null;
}

const CHIP = 48;
const BETWEEN = 12;
const INSIDE = 20;
const colors = lineColors.dark;

export function LineRest({ engine, at, last, onPick, onMore, zeros, clip }: LineRestProps): React.ReactElement {
  const { exercises, rest } = engine;
  const { width: W, height: H, fontScale } = useWindowDimensions();
  const { label, col } = sizes(W, H, (globalThis as { fs?: number }).fs || fontScale || 1);
  const numberOf = ({ exercise, set }: Cursor) => roundOf(exercises[exercise], set) + 1;
  const chips = [{ words: lineNowWords.addRest, spoken: lineNowWords.addRestSpoken, name: 'add', onPress: rest.add }];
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
          <HapticPressable key={name} intent="light" onPress={onPress} accessibilityRole="button" accessibilityLabel={spoken} testID={`line-${name}`} style={styles.chip}>
            <Text allowFontScaling={false} numberOfLines={1} style={[styles.words, { fontSize: label, lineHeight: interLine(label) }]}>{words}</Text>
          </HapticPressable>
        ))}
      </View>
    ),
  };
  const next = exercises[at.exercise];
  const line: LineDraw = { kind: 'line', text: `${next.exerciseName}, ${numbersLine(numbersAt(engine, at, zeros.of(at)).numbers)}` };
  const time = `${Math.floor(rest.seconds / 60)}:${String(rest.seconds % 60).padStart(2, '0')}`;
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
  chip: { height: CHIP, paddingHorizontal: INSIDE - 1, justifyContent: 'center', borderWidth: 1, borderColor: colors.edge, borderRadius: radius.chip },
  words: { fontFamily: 'Inter_500Medium', color: colors.ink },
});
