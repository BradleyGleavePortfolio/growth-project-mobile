/** Review seat, throwaway, lane only: breaks the changed lines one way at a time and names the cases that turn red. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
const D = 'src/screens/client/__tests__/';
const SPECS = [`${D}clientSeesChange.test.tsx`, `${D}WorkoutScreen.trainV2159.test.tsx`, `${D}clientFreshRead.test.tsx`, `${D}workoutTour.test.tsx`, `${D}FIX975R1.supersetClass.test.tsx`, `${D}LO975R1.supersetBlock.btest.test.tsx`,
  'src/screens/client/train/__tests__/TrainToday.trainTab2160.test.tsx', 'src/screens/client/train/__tests__/TrainToday.nameFallback.test.tsx', 'src/__tests__/workoutAssignmentRomanSets125.test.tsx',
  'src/utils/workout/__tests__/coachChanges.test.ts', 'src/utils/workout/__tests__/startedWorkout.test.ts', 'src/utils/workout/__tests__/changeLine.test.ts'];
const CC = 'src/utils/workout/coachChanges.ts', SW = 'src/utils/workout/startedWorkout.ts', CL = 'src/utils/workout/changeLine.ts';
const TT = 'src/screens/client/train/TrainToday.tsx', WS = 'src/screens/client/train/useWorkoutStart.ts', PG = 'src/screens/client/WorkoutAssignmentDetailScreen.tsx';
const M: Array<[string, Array<[string, string, string]>]> = [
  ['1 a note on an added exercise signed by who set the workout', [[TT, 'edited?.added || edited?.was', 'edited?.was']]],
  ['2 a note as first given signed by whoever changed its row', [[TT, 'edited?.added || edited?.was?.notes !== undefined ? changes.by', 'edited ? changes.by']]],
  ['3 the reason of the first exercise of a superset alone', [[TT, 'b.rows.map((r) => changes.marks.get(r.order)?.reason).find(Boolean)', 'changes.marks.get(b.rows[0].order)?.reason']]],
  ['4 a swap beside another change still says only the swap', [[TT, ' && !Object.keys(more).length', '']]],
  ['5 a superset with a count saved without the one before', [[TT, 'if (bare >= 0) return', 'if (bare > 99) return']]],
  ['6 the rounds before from the changed exercises alone', [[TT, "?.was?.sets ?? r.sets })))", "?.was?.sets ?? 0 })))"]]],
  ['7 the minutes stay in the middle of a workout', [[SW, 'changedSince: true, durationMinutes: null,', 'changedSince: true,']]],
  ['8 the change named by who set the workout', [[CC, 'by: text(told?.by) ?? a', 'by: a']]],
  ['9 the page: the note signed by who changed the exercises', [[PG, 'coach(changes.noteBy)', 'by']]],
  ['10 the page: the note stands while the tour points', [[PG, 'coachless || changedSince || pointsHere ?', 'coachless || changedSince ?']]],
  ['11 the names of the rows not read with the old ones', [[WS, '[...old, ...plan.exercises.map((e) => e.exercise_external_id)]', 'old']]],
  ['12 a weight alone takes the minutes away', [[CC, "f !== 'notes' && f !== 'weight_lbs'", "f !== 'notes'"]]],
  ['13 adjusted today on another day', [[TT, 'dayOf(workout) === today && (changes', '(changes']]],
  ['14 the marks read aloud as they are shown', [[TT, ' accessibilityLabel={changed.spoken}', ''], [PG, 'accessibilityLabel={changed.spoken}', '']]],
  ['15 read aloud without the name', [[CL, 'heard = who', "heard = 'Changed'"]]],
  ['16 the page: a client without a coach sees the note', [[PG, 'const note = coachless || changedSince', 'const note = changedSince']]],
  ['17 Train: the note stays in the middle of a workout', [[TT, 'const note = coachless || changedSince ?', 'const note = coachless ?']]],
  ['18 a former coach\'s change under the first coach of the list', [[TT, 'firstName(coaches?.find((x) => x.coach_id === id)?.name);', 'firstName((coaches?.find((x) => x.coach_id === id) ?? coaches?.[0])?.name);']]],
];
jest.setTimeout(24 * 60_000);
it('breaks', () => {
  for (const [name, edits] of [['0 as it is', []] as [string, Array<[string, string, string]>], ...M]) {
    const kept = new Map<string, string>();
    let ok = true;
    for (const [file, from, to] of edits) {
      const now = readFileSync(file, 'utf8');
      if (!kept.has(file)) kept.set(file, now);
      if (now.split(from).length !== 2) ok = false;
      writeFileSync(file, now.replace(from, () => to));
    }
    const r = spawnSync('npx', ['jest', '--ci', '--silent', '--json', '-t', '^(?!.*(no new line is cut off|200 exercises)).*$', ...SPECS], { encoding: 'utf8', maxBuffer: 1 << 28 });
    kept.forEach((text, file) => writeFileSync(file, text));
    let line = `NO RESULT ${r.stderr.slice(-300)}`;
    try {
      const j = JSON.parse(r.stdout.slice(r.stdout.indexOf('{"numFailed'))) as { numPassedTests: number; numFailedTests: number; testResults: Array<{ assertionResults: Array<{ status: string; fullName: string }> }> };
      line = `${j.numFailedTests} red, ${j.numPassedTests} green ${JSON.stringify(j.testResults.flatMap((f) => f.assertionResults.filter((a) => a.status === 'failed').map((a) => a.fullName)).slice(0, 4))}`;
    } catch { /* the line says it */ }
    process.stdout.write(`\nLSOUT BREAK ${name}${ok ? '' : ' (NOT APPLIED)'}: ${line}\n`);
  }
});
