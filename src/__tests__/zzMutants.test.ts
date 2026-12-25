/** Throwaway, lane only: breaks the code one way at a time and names the cases that turn red. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
const A = 'src/screens/client/active-workout/';
const [SR, SC, EC, SL, SQ, CW] = ['supersetRounds.ts', 'SupersetCard.tsx', 'ExerciseCard.tsx', 'SetLogger.tsx', 'sessionQuality.ts', 'carriedWeight.ts'].map((f) => A + f);
const AW = 'src/screens/client/ActiveWorkoutScreen.tsx', PG = 'src/screens/client/WorkoutAssignmentDetailScreen.tsx', SW = 'src/utils/workout/startedWorkout.ts', CL = 'src/utils/workout/changeLine.ts';
const LS = 'src/screens/client/__tests__/loggerSuperset.test.tsx', CS = 'src/screens/client/__tests__/clientSeesChange.test.tsx', ST = 'src/utils/workout/__tests__/startedWorkout.test.ts', LW = 'src/__tests__/loggerWeekOneM.screen.test.tsx';
const FAST = ['-t', '^(?!.*(no new line|on the phone))'];
const M: Array<[string, Array<[string, string, string]>, string[]?]> = [
  ['10 a swap after its last set has no rounds of the superset', [[SQ, 'open.length || !superset ? open : sets', 'open']]],
  ['33 the one swapped away can be moved', [[EC, 'onMove && !exercise.swappedAway && <>', 'onMove && <>']]],
  ['34 it folds at its last tick', [[AW, '!block.includes(lastTicked) && ', '']]],
  ['41 the name on one line with its row', [[SC, "<View key={`${cuts}", "<View style={{ flexDirection: 'row' }} key={`${cuts}"]], ['LAYOUT']],
];
jest.setTimeout(35 * 60_000);
it('mutants', () => {
  const out: string[] = [];
  for (const [name, edits, specs = [LS]] of [['0 as it is', [], [LS]] as [string, Array<[string, string, string]>, string[]], ...M]) {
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
    try { const j = JSON.parse(r.stdout.slice(r.stdout.indexOf('{'))); n = j.numTotalTests - j.numPendingTests; red = j.testResults.flatMap((f: { message: string; assertionResults: Array<{ status: string; fullName: string }> }) => (f.assertionResults.length ? f.assertionResults.filter((a) => a.status === 'failed').map((a) => a.fullName) : ['SUITE ' + f.message.slice(0, 1500)])); } catch { /* said above */ }
    out.push(`MUTANT ${name}${ok ? '' : ' (NOT APPLIED)'}: ${red.length} of ${n} red`, ...red.map((x) => `MRED   - ${x}`));
  }
  process.stdout.write(`\n${out.join('\n')}\n`);
});
