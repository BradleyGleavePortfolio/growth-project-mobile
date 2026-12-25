/** LS: breaks of my own and the red proof. Each writes one change into the source, runs the suites in a child, puts it back. */
import { execSync, spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
jest.setTimeout(3000000);
const SUITES = ['src/__tests__/walkMendsM.phone.test.tsx', 'src/__tests__/walkMendsM.waitingLine.test.tsx', 'src/navigation/__tests__/walkMendsM.programBars.test.tsx', 'src/tutorial/__tests__/tutorialCopy.test.ts', 'src/tutorial/__tests__/tutorialTruth.test.tsx'];
const MORE = ['src/__tests__/LO960R1.previousBesideBin.btest.test.tsx', 'src/__tests__/setPillGap.test.tsx', 'src/__tests__/fr917r3LoggerDay.screen.test.tsx', 'src/__tests__/LS1235R1.previousTapArea.btest.test.tsx'];
const W = 'src/screens/client/active-workout/';
const B: [string, string, string, string][] = [
  ['field 2 pt narrower', W + 'SetLogger.tsx', '(fontScale || 1)) + 6)', '(fontScale || 1)) + 3)'],
  ['field ignores the text size', W + 'SetLogger.tsx', '* (fontScale || 1)) + 6)', '* 1) + 6)'],
  ['Previous beside the bin does not grow', W + 'styles.ts', 'previousBesideBin: { flexGrow: 1, flexShrink: 1 }', 'previousBesideBin: { flexShrink: 1 }'],
  ['Previous beside the bin does not shrink', W + 'styles.ts', 'previousBesideBin: { flexGrow: 1, flexShrink: 1 }', 'previousBesideBin: { flexGrow: 1 }'],
  ['Previous has no line of its own', W + 'styles.ts', "previousOwnLine: { flexBasis: '100%' }", 'previousOwnLine: {}'],
  ['the numbers do not part', W + 'styles.ts', "setLineValue: { flexDirection: 'row', flexWrap: 'wrap'", "setLineValue: { flexDirection: 'row'"],
  ['the label and numbers do not part', W + 'styles.ts', "setLineMain: { flexDirection: 'row', flexWrap: 'wrap'", "setLineMain: { flexDirection: 'row'"],
  ['the count hides what the background sends', 'src/offline/sync/sync-engine.ts', '[...heldKeys].filter((key) => !inFlight.has(key))', '[...heldKeys]'],
  ['no new count after a settle', 'src/offline/sync/sync-engine.ts', "    // An update that did not get through waits from here on: count it.\n    workoutSyncEvents.emit('queued', { count: 1 });\n", ''],
  ['the left page hears nothing', 'src/hooks/useApi.ts', 'onSettled: (data: unknown, error: unknown) => onAnswer?.(data, error),', ''],
  ['the left page lets go as failed though it arrived', 'src/screens/client/ActiveWorkoutScreen.tsx', '(error ? releaseQueuedWorkout(key, error)', '(true ? releaseQueuedWorkout(key, error)'],
  ['Train counts what is on its way', 'src/components/workout/WorkoutSyncCards.tsx', 'setQueuedCount(await countQueuedWorkouts(userId, { waitingOnly: true }));', 'setQueuedCount(await countQueuedWorkouts(userId));'],
  ['the back button has no word', 'src/navigation/ProgramsStackNavigator.tsx', 'headerBackTitle: "Back",', ''],
  ['the bar keeps the white ground', 'src/navigation/ProgramsStackNavigator.tsx', 'headerStyle: { backgroundColor: colors.bone },', ''],
  ['the foot of the sheet stays white', 'src/components/log/FoodSearchModal.tsx', ', portionOpen && { backgroundColor: sc.bgPrimary }', ''],
  ['the tour names a coach who has no name', 'src/utils/userName.ts', ' && coachName !== YOUR_COACH', ''],
];
function run(suites: string[]) {
  const r = spawnSync('npx', ['jest', '--ci', '--silent', '--runTestsByPath', ...suites], { encoding: 'utf8', env: { ...process.env, CI: 'true' }, maxBuffer: 1 << 28 });
  const out = `${r.stdout}\n${r.stderr}`.replace(/\u001b\[[0-9;]*m/g, '');
  const failed = [...new Set([...out.matchAll(/^\s+● (.+)$/gm)].map((m) => m[1]))];
  return `${/Tests:.*/.exec(out)?.[0] ?? 'no result'} | ${(out.match(/^FAIL .*/gm) ?? []).map((f) => f.split('/').pop()).join(', ')} | ${failed.slice(0, 3).join(' ;; ').slice(0, 330)}`;
}
it('breaks', () => {
  const lines: string[] = [];
  const say = (s: string) => { lines.push(`LSBRK ${s}`); };
  try {
    say(`none: ${run([...SUITES, ...MORE])}`);
    execSync('git apply src/__tests__/lsRed.patch');
    say(`all production files of main: ${run(SUITES)}`);
    say(`my B test on main's files: ${run([MORE[3]])}`);
    execSync('git apply -R src/__tests__/lsRed.patch');
    for (const [name, file, from, to] of B) {
      const src = readFileSync(file, 'utf8');
      if (src.split(from).length !== 2) { say(`${name}: NOT FOUND`); continue; }
      writeFileSync(file, src.replace(from, () => to));
      try { say(`${name}: ${run(SUITES)}`); } finally { writeFileSync(file, src); }
    }
    const src = readFileSync(W + 'styles.ts', 'utf8');
    writeFileSync(W + 'styles.ts', src.replace("previousOwnLine: { flexBasis: '100%' }", "previousOwnLine: { flexBasis: '100%', alignItems: 'flex-start' }"));
    try { say(`the mend for B1: ${run([...SUITES, ...MORE])}`); } finally { writeFileSync(W + 'styles.ts', src); }
  } catch (e) { say(`stopped: ${String(e).slice(0, 400)}`); }
  console.log(lines.join('\n'));
});
