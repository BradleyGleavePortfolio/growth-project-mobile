/** LINE-FRAME-M: all exercises of the workout. A stand-in with the button; LINE-MENU-M draws the page. */
import React from 'react';
import { LinePage } from './LinePage';
import { barParts, type Cursor, type LineEngine } from './lineModel';
import { lineWords } from './lineWords';

export interface LineListProps {
  engine: LineEngine;
  /** Goes to a set; null: to the next one. */
  onPick: (at: Cursor | null) => void;
  onClose: () => void;
}

export function LineList({ engine, onClose }: LineListProps): React.ReactElement {
  const { exercises, name, add } = engine;
  return (
    <LinePage
      page="now" top="cross" onTop={onClose} bar={barParts(exercises)} testID="line-list"
      groups={[[{ kind: 'name', text: name }, ...(exercises.length ? [] : [{ kind: 'label', soft: true, text: lineWords.empty } as const])]]}
      button={{ label: lineWords.add, look: 'outline', onPress: add }}
    />
  );
}
