/**
 * LINE-FRAME-M: which of the "Line by line" pages stands in front of a workout. The last page when it was opened (its last
 * set was done, or "Finish workout" was tapped); the rest while one runs; two exercises back to back when the set stands in
 * a superset; else the one set to do. What stands behind the dots lies over all of them. Everything else is the engine's.
 */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AccessibilityInfo, View } from 'react-native';
import { useMyCoaches } from '../../../../hooks/useCalendar';
import { useMyWorkoutAssignments } from '../../../../hooks/useWorkoutBuilder';
import { YOUR_COACH, firstNameOrNull } from '../../../../utils/userName';
import { previousSets } from '../sessionQuality';
import { nextSet } from '../supersetRounds';
import { useClipSlot } from './clipSlot';
import { LineDone } from './LineDone';
import { LineList } from './LineList';
import { LineMenu } from './LineMenu';
import { LineNotes } from './LineNotes';
import { LineNow, type LineSetProps } from './LineNow';
import { LinePair } from './LinePair';
import { LineRest } from './LineRest';
import { LineRun } from './LineRun';
import { useBack } from './LineRows';
import { lastDone, nextAt, pairAt, setLabel, type Cursor, type LineEngine } from './lineModel';
import { lineColors } from './lineRules';
import { lineWords, numbersSpoken } from './lineWords';
import { numbersAt, type Zeros } from './LitNumbers';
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

export function LineWorkout({ engine }: { engine: LineEngine }): React.ReactElement {
  const { exercises, ready, rest, finished } = engine;
  const coach = useCoachName(engine.assignmentId);
  const [picked, setPicked] = useState<Picked | null>(null);
  const still = (one: Picked | null = null) => (one && exercises[one.exercise]?.exerciseId === one.id ? one : null);
  const cursor = still(picked);
  const under = still(cursor?.under);
  // What stands behind the dots, one page at a time: a cross or Back leads to the workout. `notes`: of an exercise, or of all (null).
  const [behind, setBehind] = useState<'menu' | 'list' | 'sets' | { notes: number | null } | null>(null);
  const pick = (at: Cursor | null) => {
    // A set that was just added or taken out does not stand there: it is neither done nor to do.
    const done = ({ exercise, set }: Cursor) => exercises[exercise].sets[set]?.completed;
    const before = cursor && done(cursor) === false ? { ...cursor, under: null } : under;
    setPicked(at && { ...at, id: exercises[at.exercise].exerciseId, under: done(at) ? before : null });
    setBehind(null);
  };
  const at = nextAt(exercises, cursor);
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
  const clip: LineSetProps['clip'] = useClipSlot(ready && at && !finished.open && !behind ? exercises[at.exercise] : null);

  // Nothing is left to do, and something was done: the last page opens. So it does when the last open exercise is skipped or
  // removed, and for a workout that comes back whole but was never sent. Once: Back from there is Back.
  const toDo = useRef(true);
  useLayoutEffect(() => {
    if (!ready || !exercises.length) return;
    const had = toDo.current;
    toDo.current = !!nextSet(exercises);
    if (had && !toDo.current && lastDone(exercises) && !finished.open) engine.finish();
  }, [ready, exercises, finished.open, engine]);
  // The last page is over what was picked: Back from it is the set done last.
  useEffect(() => { if (finished.open) { setPicked(null); setBehind(null); } }, [finished.open]);

  // SPEAK-13: the rest and the next set open by themselves, and a screen reader says nothing of it. Each is said once as it
  // opens; the page the workout opens on is read as any other, and what stands behind the dots changes nothing.
  const resting = rest.on && !cursor;
  const front = ready && at && !finished.open && !behind ? `${placeOf(at)}${resting ? ' rest' : ''}` : null;
  const heard = useRef<string | null>(null);
  useEffect(() => {
    if (!front || !at || front === heard.current) return;
    const first = heard.current === null;
    heard.current = front;
    if (first) return;
    const what = `${exercises[at.exercise].exerciseName}, ${numbersSpoken(numbersAt(engine, at, zeros.of(at)).numbers)}`;
    AccessibilityInfo.announceForAccessibility(`${resting ? lineWords.restSpoken(rest.seconds) : setLabel(exercises, at)}. ${what}`);
    // By the page alone: the clock and the numbers that are typed say nothing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [front]);

  // Android's Back closes what stands behind the dots, or goes back from a picked set, before it asks about the workout.
  useBack(!finished.open && (behind !== null || cursor !== null), engine, () => { if (behind) setBehind(null); else setPicked(under); });

  if (!ready) return <View style={{ flex: 1, backgroundColor: lineColors.light.page }} testID="line-waiting" />;
  if (finished.open) return <LineDone engine={engine} coach={coach} />;
  const close = () => setBehind(null);
  if (behind === 'list' || !at) return <LineList engine={engine} zeros={zeros} onPick={pick} onClose={behind ? close : engine.leave} />;
  const block = engine.blocks.find((one) => one.includes(at.exercise)) ?? [at.exercise];
  if (behind === 'sets') return <LineList engine={engine} zeros={zeros} only={block} onPick={pick} onClose={close} />;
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
  if (resting) return <LineRest engine={engine} at={at} last={lastDone(exercises)} onPick={pick} onMore={onMore} zeros={zeros} clip={clip} />;
  // Done: the set is marked, unless it was only opened again to look or to change it, and the workout goes on. What is saved
  // is what the set holds, so a blank takes last time's number, which the page shows in its place (as SetLogger does).
  const onDone = (typed: ReadonlyArray<'weight' | 'reps'> = []) => {
    const { exerciseName, unit, sets } = exercises[at.exercise];
    const { completed, prescribedZero, weight, reps } = sets[at.set];
    const last = previousSets(engine.history, exerciseName, unit)[at.set];
    if (completed) {
      setPicked(under);
      if (!under && !nextSet(exercises)) engine.finish();
      return;
    }
    pick(null);
    if (last && weight <= 0 && !prescribedZero && !typed.includes('weight')) engine.enter(at.exercise, at.set, 'weight', last.weight);
    if (last && reps <= 0 && !typed.includes('reps')) engine.enter(at.exercise, at.set, 'reps', last.reps);
    engine.toggle(at.exercise, at.set);
  };
  if (exercises[at.exercise].run) return <LineRun key={placeOf(at)} engine={engine} at={at} onDone={() => onDone(['weight', 'reps'])} onMore={onMore} />;
  const Page = pairAt(exercises, at).length > 1 ? LinePair : LineNow;
  return <Page engine={engine} at={at} onDone={onDone} onMore={onMore} zeros={zeros} clip={clip} hold={engine.past ? undefined : hold} />;
}
