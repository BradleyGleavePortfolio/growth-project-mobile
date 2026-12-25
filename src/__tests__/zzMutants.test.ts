/** Throwaway, lane only: breaks the code one way at a time and names the cases that turn red. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
const A = 'src/screens/client/active-workout/';
const [SR, SC, EC, SL, SQ, CW] = ['supersetRounds.ts', 'SupersetCard.tsx', 'ExerciseCard.tsx', 'SetLogger.tsx', 'sessionQuality.ts', 'carriedWeight.ts'].map((f) => A + f);
const AW = 'src/screens/client/ActiveWorkoutScreen.tsx', PG = 'src/screens/client/WorkoutAssignmentDetailScreen.tsx', SW = 'src/utils/workout/startedWorkout.ts', CL = 'src/utils/workout/changeLine.ts';
const LS = 'src/screens/client/__tests__/loggerSuperset.test.tsx', CS = 'src/screens/client/__tests__/clientSeesChange.test.tsx', ST = 'src/utils/workout/__tests__/startedWorkout.test.ts', LW = 'src/__tests__/loggerWeekOneM.screen.test.tsx';
const FAST = ['-t', '^(?!.*(no new line|on the phone))'];
const M: Array<[string, Array<[string, string, string]>, string[]?]> = [
  ['1 a rest after every set', [[AW, 'closesRound(sessionExercisesRef.current, exIdx, setIdx)', 'true']]],
  ['2 one passed over holds the round open', [[SR, 'openRound(exercises[i]) !== roundOf(', 'openRound(exercises[i]) > roundOf(']]],
  ['3 a rest that runs is not ended by the next tick', [[AW, '      else endRest();\n    } else {', '    } else {']]],
  ['4 the second of two taps does not know of the first', [[AW, 'closesRound(sessionExercisesRef.current, exIdx', 'closesRound(sessionExercises, exIdx']]],
  ['5 all sets of the first before the second', [[SR, '(openRound(exercises[i]) < openRound(exercises[best]) ? i : best)', '(firstOpen(exercises[best]) < 0 ? i : best)']]],
  ['6 the first rest, not the longest', [[SR, 'Math.max(most ?? 0, s)', '(most ?? s)']], [LS, CS]],
  ['7 an empty rest counts as 60', [[SR, '(r.restEmpty ? null : r.restSec)', 'r.restSec']]],
  ['8 two supersets with one id are one', [[SR, 'superset: from,', 'superset: 1,']]],
  ['9 a swap starts at round 1 again', [[SQ, 'completed: false, ...(superset ? { round: s.round } : {}) }', 'completed: false }']]],
  ['10 a swap after its last set has no rounds of the superset', [[SQ, 'open.length || !superset ? open : sets', 'open']]],
  ['11 one that is left alone stays a superset', [[SR, 'if (exercise.superset === undefined || !lone.has(i)) return exercise;', 'if (exercise.superset === undefined || !lone.has(-1)) return exercise;']]],
  ['12 the head names the one swapped away', [[SR, 'block.filter((i) => !exercises[i].swappedAway)', '[...block]']]],
  ['13 an arrow inside moves the whole superset', [[SQ, 'const beside = parts[parts.indexOf(index) + direction];', 'const beside = undefined as number | undefined;']]],
  ['14 an arrow at the edge tears one out', [[SQ, 'const blocks = sessionBlocks(exercises);', 'const blocks = exercises.map((_, i) => [i]);']]],
  ['15 the alert goes exercise by exercise', [[AW, 'nextSet(exercises, fromExercise)', 'nextSet(exercises.map(({ superset: _s, ...e }) => e), fromExercise)']]],
  ['16 a set added after a swap has no round', [[AW, '...(lastSet?.round !== undefined ? { round: lastSet.round + 1 } : {}),', '']]],
  ['17 the sets after a removed one keep their round', [[CW, 'i > at && s.round ?', 'i > 99 && s.round ?']]],
  ['18 the question names the place in the list', [[AW, 'roundOf(sessionExercises[exIdx], setIdx) + 1}?', 'setIdx + 1}?']]],
  ['19 the labels without the exercise', [[SL, '(round === undefined ? label :', '(exerciseName ? label :']]],
  ['20 the labels with the place in the list', [[SL, 'round ?? setIdx + 1', 'setIdx + 1']]],
  ['21 the new rest for the first exercise alone', [[AW, '(block.includes(i) ?', '(i === block[0] ?']]],
  ['22 the superset is sent', [[SQ, 'exercise_name: exercise.exerciseName,', 'exercise_name: exercise.exerciseName, superset: exercise.superset,']]],
  ['23 a superset joined since Start does not count', [[SW, ' && joined(was, i) === joined(now, i)', '']], [ST]],
  ['24 new numbers are other exercises', [[SW, 'buildActiveWorkoutExercises(plan), false)', 'buildActiveWorkoutExercises(plan), true)']], [ST, CS]],
  ['25 with nothing entered new numbers do not count', [[SW, '(newest)), true)', '(newest)), false)']], [ST, CS]],
  ['26 the rounds read aloud with a count', [[CL, "spoken: `was ${many(before, 'set')}` });", "spoken: `was ${many(before, 'set')} of 8` });"]], [CS]],
  ['27 the box is not told to come into use', [[SL, 'if (editing) weightInput.current?.focus(); }, [editing]);', '}, [editing]);']], [LW]],
  ['28 the box is told at every key', [[SL, 'weightInput.current?.focus(); }, [editing]);', 'weightInput.current?.focus(); });']], [LW]],
  ['29 Add weight on an open box', [[SL, 'if (editing) weightInput.current?.focus(); // its field is open already\n            else setEditing(true);', 'setEditing(true);']], [LW]],
  ['30 the page: each row names its rest', [[PG, '(ex.rest_seconds && !superset) || restChanged', 'ex.rest_seconds || restChanged']], [CS]],
  ['31 the page: a rest the coach changed is not named', [[PG, '(ex.rest_seconds && !superset) || restChanged', 'ex.rest_seconds && !superset']], [CS]],
  ['32 an open number moves onto another exercise', [[SC, "key={`${cuts}-${card.exercise.exerciseId}-${card.exercise.planOrder ?? ''}-${card.exIdx}-${setIdx}`}", 'key={`${card.exIdx}-${setIdx}`}']]],
  ['33 the one swapped away can be moved', [[EC, 'onMove && !exercise.swappedAway && <>', 'onMove && <>']]],
  ['34 it folds at its last tick', [[AW, '!block.includes(lastTicked) && ', '']]],
  ['35 an exercise without sets stays', [[SR, 'all.filter((e) => !e.swappedAway || e.sets.length > 0)', 'all']]],
  ['36 a letter for each exercise', [[AW, 'letter: blockLetter(at)', 'letter: blockLetter(block[0])']]],
  ['37 no rest is written as rest', [[SC, 'restSec > 0 ?', 'restSec >= 0 ?']]],
  ['38 the note of the one swapped away', [[SC, 'exercise.coachNote && !exercise.swappedAway ?', 'exercise.coachNote ?']]],
  ['39 an added exercise joins the superset', [[AW, '[...prev, newSessionExercise(exercise)]', '[...prev, { ...newSessionExercise(exercise), superset: prev[prev.length - 1].superset }]']]],
  ['40 the head does not shrink', [[SC, '<View style={styles.exerciseHeaderText}>', '<View style={{ flexShrink: 0 }}>']], ['LAYOUT']],
  ['41 the name on one line with its row', [[SC, "<View key={`${cuts}", "<View style={{ flexDirection: 'row' }} key={`${cuts}"]], ['LAYOUT']],
];
jest.setTimeout(35 * 60_000);
it('mutants', () => {
  const out: string[] = [];
  for (const [name, edits, specs = [LS]] of [['0 as it is', [], [LS, CS, ST, LW]] as [string, Array<[string, string, string]>, string[]], ...M]) {
    const kept = new Map<string, string>();
    let ok = true;
    for (const [file, from, to] of edits) {
      const now = readFileSync(file, 'utf8');
      if (!kept.has(file)) kept.set(file, now);
      if (now.split(from).length !== 2) ok = false;
      writeFileSync(file, now.replace(from, () => to));
    }
    const args = specs[0] === 'LAYOUT' ? [LS, '-t', 'no new line'] : [...specs, ...FAST];
    const r = spawnSync('npx', ['jest', '--ci', '--silent', '--json', ...args], { encoding: 'utf8', maxBuffer: 1 << 28 });
    kept.forEach((text, file) => writeFileSync(file, text));
    let red: string[] = ['NO RESULT ' + r.stderr.slice(-300)]; let n = 0;
    try { const j = JSON.parse(r.stdout.slice(r.stdout.indexOf('{'))); n = j.numTotalTests - j.numPendingTests; red = j.testResults.flatMap((f: { message: string; assertionResults: Array<{ status: string; fullName: string }> }) => (f.assertionResults.length ? f.assertionResults.filter((a) => a.status === 'failed').map((a) => a.fullName) : ['SUITE ' + f.message.slice(0, 200)])); } catch { /* said above */ }
    out.push(`MUTANT ${name}${ok ? '' : ' (NOT APPLIED)'}: ${red.length} of ${n} red`, ...red.map((x) => `MRED   - ${x}`));
  }
  process.stdout.write(`\n${out.join('\n')}\n`);
});
