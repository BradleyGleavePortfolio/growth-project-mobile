/** Throwaway, lane only: breaks the code one way at a time and names the cases that turn red. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
const SPECS = ['src/screens/client/__tests__/clientSeesChange.test.tsx', 'src/utils/workout/__tests__/coachChanges.test.ts', 'src/utils/workout/__tests__/startedWorkout.test.ts'];
const CC = 'src/utils/workout/coachChanges.ts', AP = 'src/utils/workout/assignmentPrescription.ts', SW = 'src/utils/workout/startedWorkout.ts';
const TT = 'src/screens/client/train/TrainToday.tsx', NC = 'src/screens/client/train/CoachNoteCard.tsx', WS = 'src/screens/client/train/useWorkoutStart.ts', PG = 'src/screens/client/WorkoutAssignmentDetailScreen.tsx';
const M: Array<[string, Array<[string, string, string]>]> = [
  ['1 Roman read beside coach_changes', [[CC, '  } else {\n', '  }\n  {\n']]],
  ['2 Roman laid over the rows although the record is there', [[AP, 'toldChanges(a) ? rows : overlay', 'overlay']]],
  ['3 the note signed by who set the workout', [[CC, 'noteBy: text(told?.note_by) ?? ', 'noteBy: ']]],
  ['4 was shown in the middle of a workout', [[SW, 'marks: new Map(), removed: [], changedExercises: false', 'changedExercises: false']]],
  ['5 the minutes kept after a swap', [[AP, 'changes.changedExercises ? null : ', '']]],
  ['6 Start waits for an old name', [[WS, 'const known = useExerciseNames(told).names;', 'const old = useExerciseNames(told); const known = old.names;'], [WS, 'if (!workout || loading) return false;', 'if (!workout || loading || old.loading) return false;'], [WS, 'known[id], loading, waiting', 'known[id], loading: loading || old.loading, waiting']]],
  ['7 was Exercise', [[WS, 'known[id], loading', "known[id] ?? 'Exercise', loading"]]],
  ['8 a broken entry hides the whole list', [[CC, 'for (const r of list(told.rows).map(thing))', 'for (const r of list(told.rows).every((x) => thing(x)?.added === true || wasOf(thing(x)?.was)) ? list(told.rows).map(thing) : [])']]],
  ['9 Train: the text beside the letter does not shrink', [[NC, 'flex: { flex: 1, minWidth: 0 }', 'flex: { flexShrink: 0 }']]],
  ['10 the page: the text beside the letter does not shrink', [[PG, 'exerciseText: { flex: 1, gap: 2 }', 'exerciseText: { gap: 2 }']]],
  ['11 the rounds from the first row', [[TT, 'Math.max(...rows.map((r) => r.sets))', 'rows[0].sets']]],
  ['12 adjusted today for a note alone', [[TT, 'changes.marks.size > 0 || ', 'changes.marks.size > 0 || !!dayNote || ']]],
  ['13 the changed rest not written', [[TT, "!== undefined ? ` · ${restWords(r.rest_seconds)}` : ''", "!== undefined ? '' : ''"], [PG, 'ex.rest_seconds || restChanged', 'ex.rest_seconds']]],
];
jest.setTimeout(20 * 60_000);
it('mutants', () => {
  const out: string[] = [];
  for (const [name, edits] of [['0 as it is', []] as [string, Array<[string, string, string]>], ...M]) {
    const kept = new Map<string, string>();
    let ok = true;
    for (const [file, from, to] of edits) {
      const now = readFileSync(file, 'utf8');
      if (!kept.has(file)) kept.set(file, now);
      if (now.split(from).length !== 2) ok = false;
      writeFileSync(file, now.replace(from, () => to));
    }
    const r = spawnSync('npx', ['jest', '--ci', '--silent', '--json', ...SPECS], { encoding: 'utf8', maxBuffer: 1 << 28 });
    kept.forEach((text, file) => writeFileSync(file, text));
    let red: string[] = ['NO RESULT ' + r.stderr.slice(-300)]; let n = 0;
    try { const j = JSON.parse(r.stdout.slice(r.stdout.indexOf('{'))); n = j.numTotalTests; red = j.testResults.flatMap((f: { message: string; assertionResults: Array<{ status: string; fullName: string }> }) => (f.assertionResults.length ? f.assertionResults.filter((a) => a.status === 'failed').map((a) => a.fullName) : ['SUITE ' + f.message.slice(0, 200)])); } catch { /* said above */ }
    out.push(`MUTANT ${name}${ok ? '' : ' (NOT APPLIED)'}: ${red.length} of ${n} red`, ...red.map((x) => `MRED   - ${x}`));
  }
  process.stdout.write(`\n${out.join('\n')}\n`);
});
