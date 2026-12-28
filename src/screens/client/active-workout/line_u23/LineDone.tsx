/** LINE-FRAME-M: the last page. A stand-in with the title and the button; LINE-DONE-M draws the page. */
import React from 'react';
import { LinePage } from './LinePage';
import { barParts, type LineEngine } from './lineModel';
import { lineWords } from './lineWords';

export interface LineDoneProps {
  engine: LineEngine;
  /** The coach's first name, or "your coach". */
  coach: string;
}

export function LineDone({ engine, coach }: LineDoneProps): React.ReactElement {
  const { exercises, assignmentId, finished, send, again, leave } = engine;
  const notSent = finished.status === 'notSent';
  return (
    <LinePage
      page="done" top="cross" onTop={leave} bar={barParts(exercises)} testID="line-done"
      groups={[[{ kind: 'end', text: lineWords.allDone }]]}
      button={{
        label: notSent ? lineWords.again : assignmentId ? lineWords.sendTo(coach) : lineWords.finish,
        onPress: notSent ? again : send,
        busy: finished.status === 'sending',
      }}
    />
  );
}
