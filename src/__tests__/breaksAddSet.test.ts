// @ts-nocheck
/** Throwaway: each part undone once; the case that turns red is named. */
import { execFileSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
const C = 'src/screens/client/', W = C + 'active-workout/', E = C + 'WorkoutHistoryEditScreen.tsx', R = W + 'supersetRounds.ts', U = W + 'useSandSheet.tsx', L = C + 'ActiveWorkoutScreen.tsx';
const EDIT = 'src/__tests__/historyAddSet.test.tsx', TOPS = 'src/navigation/__tests__/workoutTops.nav.test.tsx', SUP = C + '__tests__/loggerSuperset.test.tsx', START = 'src/utils/workout/__tests__/startedWorkout.test.ts', RING = C + '__tests__/restBand.test.tsx';
const BREAKS = [
  ['the new set is not a done one', E, 'weight, reps, completed: true }', 'weight, reps, completed: false }', EDIT],
  ['the numbers of the last set are not taken', E, 'ex.sets[ex.sets.length - 1] ?? {', 'undefined ?? {', EDIT],
  ['seconds are made up', E, 'isTimedRow(ex) ? 0 : 10', '10', EDIT],
  ['the new set stands first', E, '[...ex.sets, { weight, reps, completed: true }]', '[{ weight, reps, completed: true }, ...ex.sets]', EDIT],
  ['the rows are built anew at an add', E, '    if (sending.current) return;\n', '    if (sending.current) return;\n    setCuts((prev) => { const n = [...prev]; n[exIdx] = (n[exIdx] ?? 0) + 1; return n; });\n', EDIT],
  ['the page does not count as changed', E, '    if (sending.current) return;\n    changed.current = true;', '    if (sending.current) return;', EDIT],
  ['a tap with Save adds a set that is not sent', E, '    if (sending.current) return;\n', '', EDIT],
  ['a failed save leaves the row dead', E, '      sending.current = false;\n', '', EDIT, 'after'],
  ['the row does not look off', E, 'saving && own.off', 'false && own.off', EDIT],
  ['the row stays at 100', E, '{exercise.sets.length < MOST_SETS ? <Haptic', '{exercise.sets.length < 999 ? <Haptic', EDIT],
  ['fast taps go past 100', E, 'i !== exIdx || ex.sets.length >= MOST_SETS', 'i !== exIdx', EDIT],
  ['the spoken name has no exercise', E, 'accessibilityLabel={`Add set to ${exercise.exerciseName}`}', 'accessibilityLabel="Add set"', EDIT],
  ['the line at the top is the old one', E, 'Correct saved sets, weights', 'Correct saved weights', EDIT],
  ['the rows are pale green', E, "backgroundColor: 'transparent', borderBottomWidth: 0 }", 'backgroundColor: sc.surface.sage, borderBottomWidth: 0 }', EDIT],
  ['a workout that is gone stays in the list', E, 'if (refusal && !canSendAgain(refusal)) void', 'if (false) void', TOPS],
  ['the list is read after any refusal', E, 'if (refusal && !canSendAgain(refusal)) void', 'if (refusal) void', TOPS],
  ['no dark clock on Android', U, 'wanted ? <StatusBar style="dark" /> : null', 'null', TOPS],
  ['no sand under the clock', U, 'room: { paddingTop: top, paddingBottom: bottom }', 'room: undefined', TOPS],
  ['the ring in the pale colour', W + 'RestBand.tsx', 'sc.data.range', 'sc.data.frameOnDark', RING],
  ['the superset rest stays on the one left', R, '...(ownRestSec === undefined ? {} : { restSec: ownRestSec }), ', '', SUP],
  ['the rest the client chose is lost', L, 'restSec, ownRestSec: undefined }', 'restSec }', SUP],
  ['a swap forgets the own rest', W + 'sessionQuality.ts', ', ownRestSec: original.ownRestSec }', ' }', SUP],
  ['one swapped away is next again', R, 'exercise.swappedAway ? -1 : ', '', SUP],
  ['the label says the round', W + 'SetLogger.tsx', 'Use previous set ${setIdx + 1}', 'Use previous set ${number}', SUP],
  ['an empty rest is a 60', 'src/utils/workout/startedWorkout.ts', '      && (!inSuperset(now, i) || !a.restEmpty === !b.restEmpty)\n', '', START],
  ['an empty rest counts outside a superset too', 'src/utils/workout/startedWorkout.ts', '!inSuperset(now, i) || ', '', START],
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
  if (!red.length) throw new Error(`STILL GREEN ${name}`);
}, 260000);
afterAll(() => { for (const s of said) process.stdout.write(`##[error]B ${s}\n`); });
