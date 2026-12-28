/** LINE-FRAME-M: one set. A stand-in with the name and the button; LINE-NOW-M draws the page. */
import React, { useState } from 'react';
import { previousSets } from '../sessionQuality';
import { LinePage } from './LinePage';
import { asksWeight, barParts, setLabel, type Cursor, type LineEngine } from './lineModel';
import { lineWords } from './lineWords';

export interface LineSetProps {
  engine: LineEngine;
  /** The set in front. */
  at: Cursor;
  /**
   * The big button: marks the set and goes on; one that is done stays done. A blank takes last time's number first, as the
   * page shows it; `typed` names the fields that hold the client's own 0.
   */
  onDone: (typed?: ReadonlyArray<'weight' | 'reps'>) => void;
  /** The dots. */
  onMore: () => void;
}

export function LineNow({ engine, at, onDone, onMore }: LineSetProps): React.ReactElement {
  const { exercises, history, needsWeight } = engine;
  const { exerciseName, unit, sets } = exercises[at.exercise];
  // A weight nobody knows is asked for once; the next tap is Done.
  const here = `${at.exercise}-${at.set}`;
  const [asked, setAsked] = useState('');
  const asks = asked !== here
    && asksWeight(sets[at.set], previousSets(history, exerciseName, unit)[at.set], needsWeight(at.exercise), unit === 'seconds');
  return (
    <LinePage
      page="now" top="dots" onTop={onMore} bar={barParts(exercises)} testID="line-now"
      groups={[[{ kind: 'label', text: setLabel(exercises, at) }, { kind: 'name', text: exerciseName }]]}
      button={{ label: asks ? lineWords.addWeight : lineWords.done, onPress: asks ? () => setAsked(here) : () => onDone() }}
    />
  );
}
