/** LINE-FRAME-M: a set of a superset. A stand-in with the name and the button; LINE-PAIR-M draws the page. */
import React from 'react';
import { LinePage } from './LinePage';
import type { LineSetProps } from './LineNow';
import { barParts, setLabel } from './lineModel';
import { lineWords } from './lineWords';

export function LinePair({ engine, at, onDone, onMore }: LineSetProps): React.ReactElement {
  const { exercises } = engine;
  return (
    <LinePage
      page="pair" top="dots" onTop={onMore} bar={barParts(exercises)} testID="line-pair"
      groups={[[{ kind: 'label', text: setLabel(exercises, at) }, { kind: 'name', text: exercises[at.exercise].exerciseName }]]}
      button={{ label: lineWords.done, onPress: () => onDone() }}
    />
  );
}
