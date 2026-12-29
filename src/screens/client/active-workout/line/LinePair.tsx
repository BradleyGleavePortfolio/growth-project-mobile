/**
 * LINE-PAIR-M: a set of a superset: the page of one set, and under it what comes right after with no rest between. "Done"
 * lights that one; after the last of the round comes the rest. Three and more run the same way, always with the next one alone.
 */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { closesRound, nextSet } from '../supersetRounds';
import type { SessionExercise } from '../types';
import { LinePage, type LineDraw, type LinePageProps } from './LinePage';
import type { LineSetProps } from './LineNow';
import { notDone } from './LineRows';
import { barParts, setLabel, type Cursor } from './lineModel';
import { lineNowWords } from './lineNowWords';
import { numbersAt, useLitNumbers } from './LitNumbers';

/** The set after this one in its round, as supersetRounds counts; null when the round is over with it. */
function nextOfRound(exercises: readonly SessionExercise[], { exercise, set }: Cursor): Cursor | null {
  if (closesRound(exercises, exercise, set)) return null;
  const done = exercises.map((one, i) => (i === exercise ? { ...one, sets: one.sets.map((s, k) => (k === set ? { ...s, completed: true } : s)) } : one));
  return nextSet(done, exercise);
}

/** What the box of a line has under the foot of its letters, in parts of their size (lineRules `trim`). */
const TAIL = 0.274;
/** How far from its counted place the phone put a text, and how high it is there. */
interface Spot { off: number; height: number }
/**
 * The second hangs on the first by a gold line, from the top of the first name to the foot of its own letters. It is drawn where
 * the phone put the two: a name that turns a line later than lineRules counts moves them both. When the page is laid out anew
 * (the coach's words open) it goes with them at once, not when the phone has told of it.
 */
function useTie(): { spot: (end: 'name' | 'then') => LineDraw['draw']; over: LinePageProps['over'] } {
  const [spots, setSpots] = useState<{ name?: Spot; then?: Spot }>({});
  const spot = (end: 'name' | 'then'): LineDraw['draw'] => (row, _colors, drawn) => (
    <View testID={`line-tie-${end}`} onLayout={({ nativeEvent: { layout: { y, height } } }) => setSpots((was) => ({ ...was, [end]: { off: y - row.y, height } }))}>{drawn}</View>
  );
  return {
    spot,
    over: (rows, colors) => {
      const [name, then] = (['name', 'then'] as const).map((end) => rows.find((row) => row.piece?.kind === end));
      if (!name || !then) return null;
      const y = name.y + (spots.name?.off ?? 0);
      const last = spots.then ?? { off: 0, height: then.height };
      return <View testID="line-tie" style={[styles.tie, { top: y, height: Math.max(0, then.y + last.off + last.height - TAIL * (then.size ?? 0) - y), backgroundColor: colors.tie }]} />;
    },
  };
}

export function LinePair({ engine, at, onDone, onMore, zeros, clip, hold }: LineSetProps): React.ReactElement {
  const { exercises } = engine;
  const { exerciseName, coachNote } = exercises[at.exercise];
  const { pieces, typing, button } = useLitNumbers({ engine, at, large: !clip, onDone, zeros, hold });
  const undo = notDone(engine, at);
  const { spot, over } = useTie();
  const next = nextOfRound(exercises, at);
  // Each group stands there also when it is empty: one that comes or goes leaves a field in use where it is.
  const groups: LineDraw[][] = [
    clip ? [{ ...clip, kind: 'clip' }] : [],
    [{ kind: 'label', text: setLabel(exercises, at) }, { kind: 'name', text: exerciseName, draw: spot('name') }, ...pieces, ...(undo ? [undo] : [])],
    coachNote ? [{ kind: 'coach', text: coachNote }] : [],
    next ? [{ kind: 'then', ...lineNowWords.then(exercises[next.exercise].exerciseName, numbersAt(engine, next, zeros.of(next)).numbers), draw: spot('then') }] : [],
  ];
  return <LinePage page="pair" top="dots" onTop={onMore} bar={barParts(exercises)} groups={groups} typing={typing} button={button} over={over} testID="line-pair" />;
}

const styles = StyleSheet.create({ tie: { position: 'absolute', left: 11, width: 2, borderRadius: 1 } });
