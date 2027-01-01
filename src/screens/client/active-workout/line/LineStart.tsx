/**
 * LINE-START-M: the page before a workout (drawing M_1_start, L_1_start): its name, how much it is, the coach's words for the
 * day, the first exercise and Start. The dots and the line "8 exercises, about 40 min" open the list of all exercises
 * (LineStartList); a workout without exercises has no such line. It shows the exercises the workout starts with;
 * WorkoutAssignmentDetailScreen reads them, and draws every other state (loading, gone, did not load, done).
 */
import React, { useCallback, useState } from 'react';
import { BackHandler, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import TutorialTarget from '../../../../components/tutorial/TutorialTarget';
import { PhysicianStart } from '../../../../components/workout/PhysicianStart';
import type { PhysicianOk } from '../../../../hooks/usePhysicianOk';
import type { AssignmentPrescription } from '../../../../utils/workout/assignmentPrescription';
import { isTimedRow } from '../../../../utils/workout/exerciseUnit';
import { shortPlanName } from '../../../../utils/workout/planDisplayName';
import { useClipSlot } from './clipSlot';
import { LinePage, type LineDraw, type LinePageProps } from './LinePage';
import { LineStartList, type LineStartListProps } from './LineStartList';
import { GUTTER } from './lineRules';
import { lineWords, numbersLine, numbersSpoken } from './lineWords';

export interface LineStartProps extends Omit<LineStartListProps, 'onClose'>, Pick<LinePageProps, 'onBack' | 'refreshControl'> {
  plan: AssignmentPrescription;
  /** The coach's words for the day, and the first name of who wrote them. */
  note?: string;
  author: string | null;
  /** A workout under way goes on where the client stopped. */
  resume: boolean;
  /** TRAIN-DONE: the later day it is planned for, in words. The page says it, so that nobody does that day's workout by mistake. */
  early?: string | null;
  /** The names are read, or a tap waits for the newest exercises. */
  loading: boolean;
  waiting: boolean;
  onStart: () => void;
  /** Whether the client waits for the physician's OK: the line stands at the button, unless the workout is under way. */
  physician?: PhysicianOk;
  /** The tour points at the first exercise; on a short phone its card leaves no room for the title. */
  tour: { pointsHere: boolean; backAlone: boolean };
  /** The clip of the first exercise. None: the words close up. */
  clip?: Pick<LineDraw, 'shape' | 'sidesMayGo' | 'draw'> | null;
}

export function LineStart({ plan, nameOf, note, author, resume, early, loading, waiting, onStart, physician, onBack, refreshControl, tour, clip, ...list }: LineStartProps): React.ReactElement {
  const [listOpen, setListOpen] = useState(false);
  const openList = () => setListOpen(true);
  // Android's Back closes the list before it leaves the page.
  useFocusEffect(useCallback(() => {
    if (!listOpen) return undefined;
    const back = BackHandler.addEventListener('hardwareBackPress', () => { setListOpen(false); return true; });
    return () => back.remove();
  }, [listOpen]));
  if (listOpen) return <LineStartList plan={plan} nameOf={nameOf} {...list} onClose={() => setListOpen(false)} />;

  const name = shortPlanName(plan.name);
  const title: LineDraw[] = [
    ...(name ? [{ kind: 'title', text: name } as const] : []),
    ...(early ? [{ kind: 'label', text: lineWords.planned(early) } as const] : []),
    ...(plan.exercises.length ? [{ kind: 'label', soft: true, text: lineWords.facts(plan.exercises.length, plan.durationMinutes), onPress: openList } as const] : []),
  ];
  const day: LineDraw[] = note ? [{ kind: 'coach', text: note }, ...(author ? [{ kind: 'label', soft: true, text: author } as const] : [])] : [];
  const [first] = plan.exercises;
  // What the coach set for it; without a weight only how often: "Wall Slide, 6 times".
  const numbers = first && { weight: first.weight_lbs ?? 0, reps: first.reps_or_duration_seconds, bw: !first.weight_lbs, timed: isTimedRow(first), quiet: false };
  const move: LineDraw[] = first && numbers ? [
    ...(clip ? [{ ...clip, kind: 'clip' } as const] : []),
    { kind: 'line', text: `${nameOf(first.exercise_external_id)}, ${numbersLine(numbers)}`, spoken: `${nameOf(first.exercise_external_id)}, ${numbersSpoken(numbers)}` },
  ] : [];

  return (
    <LinePage
      page="start" dark top="back" onBack={onBack} onTop={openList} refreshControl={refreshControl} testID="line-start"
      groups={[tour.backAlone ? [] : title, day, move]}
      button={{ label: loading ? lineWords.names : resume ? lineWords.resume : early ? lineWords.startEarly : lineWords.start, busy: loading || waiting, onPress: onStart }}
      wrapButton={(draw) => <PhysicianStart physician={physician} starts={!resume} dark on="line">{(quiet) => draw(quiet ? 'outline' : 'full')}</PhysicianStart>}
      // The light of the tour stands on the clip and its line. Only then: it lies over them, and a clip may be tapped.
      over={tour.pointsHere ? (rows) => {
        const lit = rows.filter((row) => row.piece?.kind === 'clip' || row.piece?.kind === 'line');
        if (!lit.length) return null;
        const [top, last] = [lit[0], lit[lit.length - 1]];
        return (
          <TutorialTarget id="first-exercise" style={{ position: 'absolute', left: GUTTER, right: GUTTER, top: top.y, height: last.y + last.height - top.y }}>
            <View />
          </TutorialTarget>
        );
      } : undefined}
    />
  );
}

/** The page with the clip of its first exercise. Drawn only with LINE_PAGES on: without them nothing asks for a clip. */
export function LineStartWithClip(props: Omit<LineStartProps, 'clip'>): React.ReactElement {
  const [first] = props.plan.exercises;
  const clip = useClipSlot(first && { exerciseId: first.exercise_external_id, exerciseName: props.nameOf(first.exercise_external_id) });
  return <LineStart {...props} clip={clip} />;
}
