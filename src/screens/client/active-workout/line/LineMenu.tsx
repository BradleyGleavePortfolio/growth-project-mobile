/** LINE-FRAME-M: what stands behind the dots. A stand-in with the name and the button; LINE-MENU-M draws the page. */
import React from 'react';
import { LinePage } from './LinePage';
import { barParts, type Cursor, type LineEngine } from './lineModel';
import { lineWords } from './lineWords';

export interface LineMenuProps {
  engine: LineEngine;
  /** The set it was opened from: its exercise is the one swapped, moved or removed. */
  at: Cursor;
  /** Opens the list of all exercises. */
  onList: () => void;
  /** Goes to a set; null: to the next one. */
  onPick: (at: Cursor | null) => void;
  onClose: () => void;
}

export function LineMenu({ engine, at, onClose }: LineMenuProps): React.ReactElement {
  return (
    <LinePage
      page="now" top="cross" onTop={onClose} bar={barParts(engine.exercises)} testID="line-menu"
      groups={[[{ kind: 'name', text: engine.exercises[at.exercise].exerciseName }]]}
      button={{ label: lineWords.finish, look: 'outline', onPress: engine.finish }}
    />
  );
}
