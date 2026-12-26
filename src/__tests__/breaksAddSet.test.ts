// @ts-nocheck
/** Throwaway: each part undone once; the case that turns red is named. */
import { execFileSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
const C = 'src/screens/client/', W = C + 'active-workout/', E = C + 'WorkoutHistoryEditScreen.tsx', R = W + 'supersetRounds.ts', U = W + 'useSandSheet.tsx', L = C + 'ActiveWorkoutScreen.tsx';
const EDIT = 'src/__tests__/historyAddSet.test.tsx', TOPS = 'src/navigation/__tests__/workoutTops.nav.test.tsx', SUP = C + '__tests__/loggerSuperset.test.tsx', START = 'src/utils/workout/__tests__/startedWorkout.test.ts', RING = C + '__tests__/restBand.test.tsx';
const BREAKS = [
  ['a failed save leaves the row dead', E, '      sending.current = false;\n', '', EDIT, 'after'],
  ['nothing', E, 'const MOST_SETS = 100;', 'const MOST_SETS = 100; ', EDIT],
];
const said = [];
it.each(BREAKS)('%s', (name, file, from, to, spec) => {
  const was = readFileSync(file, 'utf8');
  if (was.split(from).length !== 2) throw new Error(`NOT FOUND ONCE ${name}`);
  writeFileSync(file, was.replace(from, () => to));
  let out = '';
  try { out = execFileSync('npx', ['jest', '--json', '--silent', spec], { encoding: 'utf8', maxBuffer: 1e9, stdio: ['ignore', 'pipe', 'ignore'], timeout: 230000 }); } catch (e) { out = String(e.stdout ?? ''); } finally { writeFileSync(file, was); }
  const r = JSON.parse(out.slice(out.indexOf('{')));
  const red = r.testResults.flatMap((t) => t.assertionResults.filter((a) => a.status === 'failed').map((a) => a.fullName));
  said.push(`${name}: ${red.length} of ${r.numTotalTests} red: ${red.slice(0, 2).map((x) => x.slice(0, 120)).join(' | ')}`);
  if (name === 'nothing' ? red.length : !red.length) throw new Error(`STILL GREEN ${name}`);
}, 260000);
afterAll(() => { for (const s of said) process.stdout.write(`##[error]B ${s}\n`); });
