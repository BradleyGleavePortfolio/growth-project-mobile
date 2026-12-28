/** LINE-FRAME-M: the rest between two sets. A stand-in with the time and the button; LINE-NOW-M draws the page. */
import React from 'react';
import { roundOf } from '../supersetRounds';
import { LinePage } from './LinePage';
import { barParts, type Cursor, type LineEngine } from './lineModel';
import { lineWords } from './lineWords';

export interface LineRestProps {
  engine: LineEngine;
  /** What comes after the rest. */
  at: Cursor;
  /** The set just done, for "Change set 2". */
  last: Cursor | null;
  /** Opens a set over the running rest. */
  onPick: (at: Cursor) => void;
  onMore: () => void;
}

export function LineRest({ engine, at, onMore }: LineRestProps): React.ReactElement {
  const { exercises, rest } = engine;
  const time = `${Math.floor(rest.seconds / 60)}:${String(rest.seconds % 60).padStart(2, '0')}`;
  return (
    <LinePage
      page="rest" dark top="dots" onTop={onMore} bar={barParts(exercises)} testID="line-rest"
      groups={[[{ kind: 'time', text: time }], [{ kind: 'line', text: exercises[at.exercise].exerciseName }]]}
      button={{ label: lineWords.startSet(roundOf(exercises[at.exercise], at.set) + 1), onPress: rest.end }}
    />
  );
}
