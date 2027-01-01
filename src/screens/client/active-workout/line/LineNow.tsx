/** LINE-NOW-M: one set: its clip, "Set 2 of 3", the exercise, its numbers, last time, the coach's words, and one button. */
import React from 'react';
import { LinePage, type LineDraw } from './LinePage';
import { barParts, setLabel, type Cursor, type LineEngine } from './lineModel';
import { notDone } from './LineRows';
import { useLitNumbers, type NumberField, type Zeros } from './LitNumbers';
import type { Hold } from './useHold';

export interface LineSetProps {
  engine: LineEngine;
  /** The set in front. */
  at: Cursor;
  /**
   * The big button: marks the set and goes on; one that is done stays done. A blank takes last time's number first, as the
   * page shows it; `typed` names the fields that hold the client's own 0, or the seconds of a hold.
   */
  onDone: (typed?: ReadonlyArray<NumberField>) => void;
  /** The dots. */
  onMore: () => void;
  zeros: Zeros;
  /** The clip of this exercise. None: the numbers take its place. */
  clip?: Pick<LineDraw, 'shape' | 'sidesMayGo' | 'draw'> | null;
  /** Counts the seconds of a timed set. */
  hold?: Hold;
}

export function LineNow({ engine, at, onDone, onMore, zeros, clip, hold }: LineSetProps): React.ReactElement {
  const { exercises } = engine;
  const exercise = exercises[at.exercise];
  const { pieces, typing, button } = useLitNumbers({ engine, at, large: !clip, onDone, zeros, hold });
  const undo = notDone(engine, at);
  // The clip's group stands there without a clip too: one that comes or goes leaves a field in use where it is.
  const groups: LineDraw[][] = [
    clip ? [{ ...clip, kind: 'clip' }] : [],
    [{ kind: 'label', text: setLabel(exercises, at, !!engine.free) }, { kind: 'name', text: exercise.exerciseName }, ...pieces, ...(undo ? [undo] : [])],
  ];
  if (exercise.coachNote) groups.push([{ kind: 'coach', text: exercise.coachNote }]);
  return <LinePage page="now" top="dots" onTop={onMore} onFinish={engine.free && engine.finish} bar={barParts(exercises)} groups={groups} typing={typing} button={button} testID="line-now" />;
}
