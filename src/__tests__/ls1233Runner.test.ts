/** LS runner, throwaway: child jest runs one after another (attacks, the red proof on main's code, the breaks, the tried fix). */
import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
const ROOT = path.join(__dirname, '../..');
const at = (f: string) => path.join(ROOT, f);
const NAV = 'src/navigation/__tests__/';
const run = (tag: string, specs: string[]) => {
  const env = { ...process.env }; delete env.JEST_WORKER_ID; delete env.NODE_ENV;
  const t = Date.now();
  const r = spawnSync('npx', ['jest', '--ci', '--silent', ...specs], { cwd: ROOT, env, encoding: 'utf8', maxBuffer: 1 << 28 });
  const out = `${r.stdout}\n${r.stderr}`.replace(/\x1b\[[0-9;]*m/g, '');
  const lines = [...new Set(out.split('\n').filter((l) => /^(PASS|FAIL|Tests:|LSROWS)|^\s+● .* › |^\s+● (?!Console)/.test(l)))];
  process.stderr.write(`\nLSRUN ${tag} exit=${r.status} ${Math.round((Date.now() - t) / 1000)}s\n${lines.map((l) => `LS| ${l}`).join('\n')}\n`);
  if (/^(ATTACK|FIX)/.test(tag)) process.stderr.write(out.split('\n').filter((l) => /^\s+([-+] |Expected|Received|Error|TypeError|Unable)/.test(l)).slice(0, 160).map((l) => `LS> ${l}`).join('\n') + '\n');
  return r.status;
};
const ATTACKS = [`${NAV}ls1233Logger.test.tsx`, `${NAV}ls1233Home.test.tsx`, `${NAV}ls1233Pages.test.tsx`, 'src/screens/client/__tests__/ls1233Habits.test.tsx', 'src/__tests__/ls1233Chats.test.tsx', 'src/screens/roman/__tests__/ls1233Roman.test.tsx'];
const PR = ['src/__tests__/twoOpenChats.test.tsx', 'src/__tests__/workoutDetailM.screen.test.tsx', 'src/__tests__/workoutRefusalM.finish.screen.test.tsx', 'src/entitlements/dunning/__tests__/dunningOwnLogging135.test.tsx',
  `${NAV}backToOrigin.test.tsx`, `${NAV}homeWorkoutEntry130.test.tsx`, `${NAV}loggerSaveForLater.nav.test.tsx`, `${NAV}reachabilityGates.test.ts`, 'src/screens/client/__tests__/HomeScreen.honestCopy127.test.tsx',
  'src/screens/client/__tests__/MoreScreen.reach.test.tsx', 'src/screens/client/__tests__/RingsHomeScreen.test.tsx', 'src/screens/client/__tests__/StyleWorkouts.goal.test.tsx', 'src/screens/client/__tests__/YouScreen.c9s1.test.tsx', 'src/screens/roman/__tests__/RomanKeptText841.test.tsx'];
const C = 'src/navigation/ClientNavigator.tsx', A = 'src/screens/client/ActiveWorkoutScreen.tsx', T = 'src/navigation/openTrain.ts', M = 'src/screens/client/MessagesScreen.tsx', R = 'src/screens/roman/RomanChatScreen.tsx', D = 'src/screens/client/WorkoutAssignmentDetailScreen.tsx';
const back = PR[4], home = PR[5], log = PR[6], chats = PR[0], rings = PR[10], roman = PR[13], refusal = PR[2];
type Break = [tag: string, file: string, from: string, to: string, specs: string[]];
const BREAKS: Break[] = [
  ['M01 the request is not cleared in You', C, "<MoreStackNav.Screen name=\"Progress\" options={backOnlyHeader('', featureFlags.clientProgressV2)} listeners={logWeightOnce}>", "<MoreStackNav.Screen name=\"Progress\" options={backOnlyHeader('', featureFlags.clientProgressV2)}>", [back]],
  ['M02 the request is cleared when the page comes to the front', C, '({ blur: () =>', '({ focus: () =>', [back]],
  ['M03 the check-in note is told after the page was left', C, "if (navigation.isFocused()) onDay1Saved?.('first_checkin');", "onDay1Saved?.('first_checkin');", [back]],
  ['M04 the library in You has another bar', C, '<MoreStackNav.Screen name="ExerciseLibrary" component={ExerciseLibraryScreen} options={LIBRARY_BAR} />', '<MoreStackNav.Screen name="ExerciseLibrary" component={ExerciseLibraryScreen} options={{ headerShown: true }} />', [back]],
  ['M05 only the page on top counts as work in hand', T, 'if (open.some((r) => IN_HAND.includes(r.name)))', 'if (open.slice(-1).some((r) => IN_HAND.includes(r.name)))', [rings, home]],
  ['M06 a page opened over Train is left there', T, "{ screen: 'WorkoutMain', pop: true }", "{ screen: 'WorkoutMain' }", [home]],
  ['M07 the logger forgets who took it over', A, '    askedForRef.current = workout.assignmentId;\n', '', [log]],
  ['M08 Leave after a refusal goes back', A, 'void releaseEmptySession().then(close)', 'void releaseEmptySession().then(leave)', [log, refusal]],
  ['M09 the tab does not open after close', A, '      if (fromTab) go();\n', '', [log, refusal]],
  ['M10 any workout page under the logger is another one', A, ' && (below.params as { assignmentId?: string }).assignmentId !== askedForRef.current', '', [log]],
  ['M11 an untouched logger is let go by a tab press', A, 'if (fromTab || !untouched)', 'if (!untouched)', [log, home]],
  ['M12 Save for later from a tab only opens the tab', A, 'answered(fromTab ? close : leave);', 'answered(leave);', [log]],
  ['M13 the mark of an answered question stays', A, '    way();\n    answeredRef.current = false;', '    way();', [log]],
  ['M14 the strip goes in the chat on screen too', M, 'if (hadText.current && !inputText && !me.onScreen)', 'if (hadText.current && !inputText)', [chats]],
  ['M15 a space after the words keeps them', R, "(d.trim() === text.trim() ? '' : d)", "(d === text ? '' : d)", [roman]],
  ['M16 Start closes its page in Train too', D, "&& !here.routeNames.includes('ActiveWorkout')) navigation", ') navigation', [home]],
  ['M17 a second tap closes the page below', D, '&& here.routes[here.index].key === route.key ', '', [home]],
];
const write = (f: string, s: string) => fs.writeFileSync(at(f), s);
const which = process.env.LSWHICH ?? '';
it('runs', () => {
  jest.setTimeout(1_400_000);
  if (which !== 'breaks') run('ATTACK at the head', ATTACKS);
  const base = fs.readdirSync(at('ls-base')).filter((f) => /\.tsx\.txt$/.test(f)).map((f) => f.replace(/\.txt$/, '').replace(/\+/g, '/'));
  const now = Object.fromEntries(base.map((f) => [f, fs.readFileSync(at(f), 'utf8')]));
  for (const f of base) write(f, fs.readFileSync(at(`ls-base/${f.replace(/\//g, '+')}.txt`), 'utf8'));
  run("BASE main's own code, the PR's tests", PR);
  run("BASE main's own code, the attacks", ATTACKS);
  for (const f of base) write(f, now[f]);
  for (const [tag, file, from, to, specs] of BREAKS) {
    const s = fs.readFileSync(at(file), 'utf8');
    if (s.split(from).length !== 2) { process.stderr.write(`\nLSRUN ${tag} NOT APPLIED ${s.split(from).length - 1}\n`); continue; }
    write(file, s.replace(from, () => to));
    run(tag, specs);
    write(file, s);
  }
  const s = fs.readFileSync(at(A), 'utf8');
  const from = '    const leave = () => (!fromTab && overAnother() ? close() : go());';
  expect(s.split(from)).toHaveLength(2);
  write(A, s.replace(from, () => `    const leave = () => {
      const pages = navigation.getState?.()?.routes;
      if (!fromTab && pages && !pages.some((r) => r.key === route.key)) return; // a second tap in the same instant: closed already
      if (!fromTab && overAnother()) close();
      else go();
    };`));
  run('FIX two taps on Leave', [ATTACKS[0], log, refusal, home]);
  write(A, s);
}, 1_400_000);
