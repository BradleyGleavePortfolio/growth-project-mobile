/**
 * LINE-FRAME-M: which of the "Line by line" pages stands in front of a workout. The last page when it was opened (its last
 * set was done, or "Finish workout" was tapped); the rest while one runs; two exercises back to back when the set stands in
 * a superset; else the one set to do. What stands behind the dots lies over all of them. Everything else is the engine's.
 */
import React, { useEffect, useRef, useState } from 'react';
import { BackHandler, View } from 'react-native';
import { useMyCoaches } from '../../../../hooks/useCalendar';
import { useMyWorkoutAssignments } from '../../../../hooks/useWorkoutBuilder';
import { YOUR_COACH, firstNameOrNull } from '../../../../utils/userName';
import { previousSets } from '../sessionQuality';
import { nextSet } from '../supersetRounds';
import { LineDone } from './LineDone';
import { LineList } from './LineList';
import { LineMenu } from './LineMenu';
import { LineNow, type LineSetProps } from './LineNow';
import { LinePair } from './LinePair';
import { LineRest } from './LineRest';
import { lastDone, nextAt, pairAt, type Cursor, type LineEngine } from './lineModel';
import { lineColors } from './lineRules';
import type { NumberField, Zeros } from './LitNumbers';
import { useHold } from './useHold';

/** The first name of the coach who set this workout, as today's last page reads it; "your coach" without one. */
function useCoachName(assignmentId?: string): string {
  const coaches = useMyCoaches(!!assignmentId).data;
  const mine = useMyWorkoutAssignments().data?.find((row) => row.id === assignmentId);
  return firstNameOrNull((coaches?.find((coach) => coach.coach_id === mine?.assigned_by_coach_id) ?? coaches?.[0])?.name) ?? YOUR_COACH;
}

export function LineWorkout({ engine }: { engine: LineEngine }): React.ReactElement {
  const { exercises, ready, rest, finished } = engine;
  const coach = useCoachName(engine.assignmentId);
  // The set the client picked, by its exercise too: it is let go when that exercise moved, was swapped or removed.
  const [picked, setPicked] = useState<(Cursor & { id: string }) | null>(null);
  const [behind, setBehind] = useState<'menu' | 'list' | null>(null);
  const pick = (at: Cursor | null) => {
    setPicked(at && { ...at, id: exercises[at.exercise].exerciseId });
    setBehind(null);
  };
  const cursor = picked && exercises[picked.exercise]?.exerciseId === picked.id ? picked : null;
  const at = nextAt(exercises, cursor);
  const [typed0, setTyped0] = useState<Record<string, readonly NumberField[]>>({});
  // The same exercise can stand in a workout twice: each has 0s of its own.
  const placeOf = ({ exercise, set }: Cursor) => {
    const { exerciseId } = exercises[exercise];
    return `${exerciseId}-${exercises.slice(0, exercise).filter((one) => one.exerciseId === exerciseId).length}-${set}`;
  };
  const zeros: Zeros = {
    of: (one) => typed0[placeOf(one)] ?? [],
    keep: (one, fields) => setTyped0((was) => ({ ...was, [placeOf(one)]: fields })),
  };
  // A hold belongs to the set in front, so the dots do not stop it.
  const hold = useHold(at && !finished.open ? placeOf(at) : null);
  // One clip for the page in front, asked for once here: on Rest `at` is what comes next, so a set and its rest keep the same one,
  // and behind the dots none plays unseen. LINE-CLIPS-M: useClipSlot(ready && at && !finished.open && !behind ? exercises[at.exercise] : null).
  const clip: LineSetProps['clip'] = null;

  // A workout that comes back with every set done, but was never sent, opens on its last page. Once: Back from there is Back.
  const looked = useRef(false);
  useEffect(() => {
    if (!ready || looked.current || !exercises.length) return;
    looked.current = true;
    if (!nextSet(exercises) && lastDone(exercises) && !finished.open) engine.finish();
  }, [ready, exercises, finished.open, engine]);
  // The last page is over what was picked: Back from it is the set done last.
  useEffect(() => { if (finished.open) { setPicked(null); setBehind(null); } }, [finished.open]);

  // Android's Back closes what stands behind the dots, or goes back from a picked set, before it asks about the workout.
  // The engine is new with each second of the clock: hung on it, this Back would come before one that a page in the menu added.
  const inFront = useRef(engine.inFront);
  useEffect(() => { inFront.current = engine.inFront; });
  const over = !finished.open && (behind !== null || cursor !== null);
  useEffect(() => {
    if (!over) return undefined;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!inFront.current()) return false;
      if (behind) setBehind(null); else setPicked(null);
      return true;
    });
    return () => back.remove();
  }, [over, behind]);

  if (!ready) return <View style={{ flex: 1, backgroundColor: lineColors.light.page }} testID="line-waiting" />;
  if (finished.open) return <LineDone engine={engine} coach={coach} />;
  if (behind === 'list' || !at) return <LineList engine={engine} onPick={pick} onClose={behind ? () => setBehind(null) : engine.leave} />;
  if (behind === 'menu') return <LineMenu engine={engine} at={at} onList={() => setBehind('list')} onPick={pick} onClose={() => setBehind(null)} />;
  const onMore = () => setBehind('menu');
  if (rest.on && !cursor) return <LineRest engine={engine} at={at} last={lastDone(exercises)} onPick={pick} onMore={onMore} zeros={zeros} clip={clip} />;
  // Done: the set is marked, unless it was only opened again to look or to change it, and the workout goes on. What is saved
  // is what the set holds, so a blank takes last time's number, which the page shows in its place (as SetLogger does).
  const onDone = (typed: ReadonlyArray<'weight' | 'reps'> = []) => {
    const { exerciseName, unit, sets } = exercises[at.exercise];
    const { completed, prescribedZero, weight, reps } = sets[at.set];
    const last = previousSets(engine.history, exerciseName, unit)[at.set];
    pick(null);
    if (completed) {
      if (!nextSet(exercises)) engine.finish();
      return;
    }
    if (last && weight <= 0 && !prescribedZero && !typed.includes('weight')) engine.enter(at.exercise, at.set, 'weight', last.weight);
    if (last && reps <= 0 && !typed.includes('reps')) engine.enter(at.exercise, at.set, 'reps', last.reps);
    engine.toggle(at.exercise, at.set);
  };
  const Page = pairAt(exercises, at).length > 1 ? LinePair : LineNow;
  return <Page engine={engine} at={at} onDone={onDone} onMore={onMore} zeros={zeros} clip={clip} hold={hold} />;
}
