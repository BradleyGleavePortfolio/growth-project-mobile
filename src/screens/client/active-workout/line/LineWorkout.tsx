/**
 * LINE-FRAME-M: which of the "Line by line" pages stands in front of a workout. The last page when it was opened (its last
 * set was done, or "Finish workout" was tapped); the rest while one runs; two exercises back to back when the set stands in
 * a superset; else the one set to do. What stands behind the dots lies over all of them. Everything else is the engine's.
 * FREE-WORKOUT: with nothing planned it begins with "Add an exercise", after each Done the client says what comes next, and only
 * "Finish" opens the last page.
 */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useMyCoaches } from '../../../../hooks/useCalendar';
import { useMyWorkoutAssignments } from '../../../../hooks/useWorkoutBuilder';
import { YOUR_COACH, firstNameOrNull } from '../../../../utils/userName';
import { previousSets } from '../sessionQuality';
import { nextSet } from '../supersetRounds';
import { useClipSlot } from './clipSlot';
import { LineAdd } from './LineAdd';
import { LineDone } from './LineDone';
import { LineFreeDone } from './LineFreeDone';
import { LineList } from './LineList';
import { LineMenu } from './LineMenu';
import { LineNotes } from './LineNotes';
import { LineNow, type LineSetProps } from './LineNow';
import { LinePair } from './LinePair';
import { LineRest } from './LineRest';
import { useBack } from './LineRows';
import { doneOf, lastDone, nextAt, pairAt, type Cursor, type LineEngine } from './lineModel';
import { lineColors } from './lineRules';
import type { Zeros } from './LitNumbers';
import { useHold } from './useHold';

/** The first name of the coach who set this workout, as today's last page reads it; "your coach" without one. */
function useCoachName(assignmentId?: string): string {
  const coaches = useMyCoaches(!!assignmentId).data;
  const mine = useMyWorkoutAssignments().data?.find((row) => row.id === assignmentId);
  return firstNameOrNull((coaches?.find((coach) => coach.coach_id === mine?.assigned_by_coach_id) ?? coaches?.[0])?.name) ?? YOUR_COACH;
}

/** A set the client picked, by its exercise too: it is let go when that exercise moved, was swapped or removed. */
interface Picked extends Cursor {
  id: string;
  /** Of a set that is done: the one to do that was picked before it was opened. "Done" and Back lead there again. */
  under?: Picked | null;
}

export function LineWorkout({ engine: given }: { engine: LineEngine }): React.ReactElement {
  const { exercises, ready, rest, finished, free } = given;
  const engine: LineEngine = free ? { ...given, add: () => setBehind('add') } : given;
  const coach = useCoachName(engine.assignmentId);
  const [picked, setPicked] = useState<Picked | null>(null);
  const still = (one: Picked | null = null) => (one && exercises[one.exercise]?.exerciseId === one.id ? one : null);
  const cursor = still(picked);
  const under = still(cursor?.under);
  // What stands behind the dots, one page at a time: a cross or Back leads to the workout. `notes`: of an exercise, or of all (null).
  const [behind, setBehind] = useState<'menu' | 'list' | 'sets' | 'add' | { notes: number | null } | null>(null);
  const pick = (at: Cursor | null) => {
    // A set that was just added or taken out does not stand there: it is neither done nor to do.
    const done = ({ exercise, set }: Cursor) => exercises[exercise].sets[set]?.completed;
    const before = cursor && done(cursor) === false ? { ...cursor, under: null } : under;
    setPicked(at && { ...at, id: exercises[at.exercise].exerciseId, under: done(at) ? before : null });
    setBehind(null);
  };
  // Free: after a set that is done the client chooses, so that set stands there until then.
  const justDone = free && !(cursor && exercises[cursor.exercise].sets[cursor.set]) ? lastDone(exercises) : null;
  const at = justDone ?? nextAt(exercises, cursor);
  // The same exercise can stand in a workout twice: a hold is of one of them.
  const placeOf = ({ exercise, set }: Cursor) => {
    const { exerciseId } = exercises[exercise];
    return `${exerciseId}-${exercises.slice(0, exercise).filter((one) => one.exerciseId === exerciseId).length}-${set}`;
  };
  const zeros: Zeros = {
    of: ({ exercise, set }) => exercises[exercise].sets[set]?.typed0 ?? [],
    keep: (one, fields) => { if (fields.length || zeros.of(one).length) engine.enter(one.exercise, one.set, 'typed0', fields.length ? fields : undefined); },
  };
  // A hold belongs to the set in front, so the dots do not stop it.
  const hold = useHold(at && !finished.open ? placeOf(at) : null);
  // A set is out of the workout: the ones after it move up, and a hold that counted is over. The one it was opened over moves up
  // too; in this place it is the one in front. The last set of an exercise leaves none in its place: it closes as after "Done".
  const removed = ({ exercise, set }: Cursor) => {
    hold.end();
    if (set === exercises[exercise].sets.length - 1) setPicked(under);
    else if (cursor && under?.exercise === exercise && under.set > set) setPicked({ ...cursor, under: under.set - 1 > set ? { ...under, set: under.set - 1 } : null });
  };
  // One clip for the page in front, asked for once here: on Rest `at` is what comes next, so a set and its rest keep the same one,
  // and behind the dots none plays unseen.
  const clip: LineSetProps['clip'] = useClipSlot(ready && at && !finished.open && !behind && !justDone ? exercises[at.exercise] : null);

  // Nothing is left to do, and something was done: the last page opens. So it does when the last open exercise is skipped or
  // removed, and for a workout that comes back whole but was never sent. Once: Back from there is Back.
  const toDo = useRef(true);
  useLayoutEffect(() => {
    if (!ready || !exercises.length || free) return;
    const had = toDo.current;
    toDo.current = !!nextSet(exercises);
    if (had && !toDo.current && lastDone(exercises) && !finished.open) engine.finish();
  }, [ready, exercises, finished.open, engine, free]);
  // The last page is over what was picked: Back from it is the set done last.
  useEffect(() => { if (finished.open) { setPicked(null); setBehind(null); } }, [finished.open]);

  // Android's Back closes what stands behind the dots, or goes back from a picked set, before it asks about the workout.
  useBack(!finished.open && (behind !== null || cursor !== null), engine, () => { if (behind) setBehind(null); else setPicked(under); });

  if (!ready) return <View style={{ flex: 1, backgroundColor: lineColors.light.page }} testID="line-waiting" />;
  if (finished.open) return free && finished.status !== 'notSent' ? <LineFreeDone engine={engine} free={free} /> : <LineDone engine={engine} coach={coach} />;
  const close = () => setBehind(null);
  if (free && (behind === 'add' || !at)) {
    // What comes in is done now: it stands behind the exercise in front, and opens.
    const to = at ? at.exercise + 1 : exercises.length;
    return <LineAdd engine={engine} onClose={at ? close : engine.leave} onAdd={(those) => { rest.end(); free.add(those, to); setPicked({ exercise: to, set: 0, id: those[0].id }); close(); }} />;
  }
  const oneMore = (exercise: number) => {
    const { exerciseId, sets } = exercises[exercise];
    const open = sets.findIndex((s) => !s.completed);
    rest.end();
    if (open < 0) engine.addSet(exercise);
    setPicked({ exercise, set: open < 0 ? sets.length : open, id: exerciseId });
    close();
  };
  if (behind === 'list' || !at) return <LineList engine={engine} zeros={zeros} onPick={pick} onClose={behind ? close : engine.leave} onOneMore={free && oneMore} />;
  const block = engine.blocks.find((one) => one.includes(at.exercise)) ?? [at.exercise];
  if (behind === 'sets') return <LineList engine={engine} zeros={zeros} only={block} onPick={pick} onClose={close} onOneMore={free && oneMore} />;
  if (behind === 'menu') {
    return (
      <LineMenu
        engine={engine} at={at} block={block} onList={() => setBehind('list')} onSets={() => setBehind('sets')} onNotes={(notes) => setBehind({ notes })} onPick={pick} onRemoved={removed} onClose={close}
        // Picked by the client, the one in its place stays in front; else the next set is of it by itself.
        onSwapped={(exercise, id) => { if (cursor) setPicked({ exercise, set: 0, id }); }}
      />
    );
  }
  if (behind) return <LineNotes engine={engine} of={behind.notes} onClose={close} />;
  const onMore = () => setBehind('menu');
  if (justDone) {
    // The next one that waits, from here on and then from the top; with none left, another one is added.
    const waits = exercises.map((_, i) => (justDone.exercise + 1 + i) % exercises.length).find((i) => !doneOf(exercises[i]) && exercises[i].sets.length);
    const next = () => { if (waits === undefined) engine.add(); else { rest.end(); pick({ exercise: waits, set: 0 }); } };
    return <LineRest engine={engine} at={justDone} last={justDone} onPick={pick} onMore={onMore} zeros={zeros} ways={{ more: () => oneMore(justDone.exercise), next }} />;
  }
  if (rest.on && !cursor) return <LineRest engine={engine} at={at} last={lastDone(exercises)} onPick={pick} onMore={onMore} zeros={zeros} clip={clip} />;
  // Done: the set is marked, unless it was only opened again to look or to change it, and the workout goes on. What is saved
  // is what the set holds, so a blank takes last time's number, which the page shows in its place (as SetLogger does).
  const onDone = (typed: ReadonlyArray<'weight' | 'reps'> = []) => {
    const { exerciseName, unit, sets } = exercises[at.exercise];
    const { completed, prescribedZero, weight, reps } = sets[at.set];
    const last = previousSets(engine.history, exerciseName, unit)[at.set];
    if (completed) {
      setPicked(under);
      if (!under && !free && !nextSet(exercises)) engine.finish();
      return;
    }
    pick(null);
    if (free) { engine.toggle(at.exercise, at.set); return; }
    if (last && weight <= 0 && !prescribedZero && !typed.includes('weight')) engine.enter(at.exercise, at.set, 'weight', last.weight);
    if (last && reps <= 0 && !typed.includes('reps')) engine.enter(at.exercise, at.set, 'reps', last.reps);
    engine.toggle(at.exercise, at.set);
  };
  const Page = pairAt(exercises, at).length > 1 ? LinePair : LineNow;
  return <Page engine={engine} at={at} onDone={onDone} onMore={onMore} zeros={zeros} clip={clip} hold={engine.past ? undefined : hold} />;
}
