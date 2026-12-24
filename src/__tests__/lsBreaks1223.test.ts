/**
 * LS seat, growth-project-mobile#1223: breaks of the seat's own, each run against the builder's three suites; and the red
 * proof again. Never merged.
 * @jest-environment node
 */
import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

const root = path.resolve(__dirname, '../..');
const at = (f: string) => path.join(root, f);
const PLAN = 'src/screens/coach/client-detail/ClientPlanNow.tsx', TAKE = 'src/screens/coach/programs/takeOffPlan.ts';
const FILE = 'src/screens/coach/ClientDetailScreen.tsx', WEEK = 'src/screens/coach/client-detail/useThisWeek.ts', HIST = 'src/screens/coach/programs/ProgramHistoryScreen.tsx';
const SUITES = ['src/__tests__/clientPlanNow.test.tsx', 'src/__tests__/clientPlanNowFile.test.tsx', 'src/screens/coach/programs/__tests__/programHistoryRemove.test.tsx'];
interface Out { numFailedTests: number; numPassedTests: number; numTotalTests: number; testResults: { message: string; assertionResults: { status: string; fullName: string }[] }[] }
function run(suites: string[]): Out {
  const out = at('lsbase/out.json');
  fs.rmSync(out, { force: true });
  try { execFileSync('npx', ['jest', '--ci', '--silent', '--json', `--outputFile=${out}`, ...suites], { cwd: root, stdio: 'ignore', env: { ...process.env, JEST_WORKER_ID: undefined as never } }); } catch { /* red */ }
  return JSON.parse(fs.readFileSync(out, 'utf8'));
}
const red = (o: Out) => o.testResults.flatMap((s) => s.assertionResults.filter((a) => a.status === 'failed').map((a) => a.fullName));
const tell = (what: string, o: Out) => process.stderr.write(`LSB ${what}: ${o.numFailedTests} red, ${o.numPassedTests} green of ${o.numTotalTests}${red(o).slice(0, 3).map((n) => `\nLSB    - ${n.slice(0, 170)}`).join('')}\n`);

const breaks: [string, string, string, string][] = [
  ['403 at a removal offers Try again', TAKE, '[400, 401, 403, 404, 422]', '[400, 401, 404, 422]'],
  ['two questions at once', TAKE, 'if (asking.current || running.current) return;', 'if (running.current) return;'],
  ['0 finished ones stay', TAKE, 'const stay = kept > 0 ?', 'const stay = kept >= 0 ?'],
  ['all: finished ones counted as off', TAKE, 'plural(asked - kept, "single workout is"', 'plural(asked, "single workout is"'],
  ['a second removal never runs', TAKE, '      running.current = false;', '      void 0;'],
  ['one finished meanwhile is said to be off', TAKE, 'kept > 0 ? `${start(who)} has already finished this one', 'kept > 1 ? `${start(who)} has already finished this one'],
  ['a late read is drawn', PLAN, "      if (mine !== newest.current) return;\n      setPlan(answer);", '      setPlan(answer);'],
  ['today is a day gone by', PLAN, 'const past = w.planned_on < today;', 'const past = w.planned_on <= today;'],
  ['Remove all of more than are shown', PLAN, 'total > workouts.length ? `Remove these ${workouts.length}` : ', ''],
  ['same days still said after one is gone', PLAN, 'programs.length < plan.programs.length ? 0 : ', ''],
  ['Remove beside Try again', PLAN, 'failed?.again ? null : (', 'false ? null : ('],
  ['the page moves although the line is in sight', PLAN, 'if (place && move !== 0)', 'if (place)'],
  ['the total not counted down', PLAN, 'plan.single_workouts_total - (plan.single_workouts.length - workouts.length)', 'plan.single_workouts_total'],
  ["the phone's day instead of the client's", PLAN, "clientDay || instantDay(new Date())", 'instantDay(new Date())'],
  ['a pull does not read the plan', FILE, "    setPlanReloadKey((k) => k + 1);\n    setPlanReads((n) => n + 1);", '    setPlanReloadKey((k) => k + 1);'],
  ['the list is asked although the week says no', WEEK, 'mayEditPlan: week.can_edit_days !== false', 'mayEditPlan: true'],
  ['History: a number while pages are missing', HIST, 'allLoaded ? notFinished : null', 'notFinished'],
  ['History: the full name in the text', HIST, 'firstNameOrNull(a.client_name) ?? "this client"', 'a.client_name'],
];
jest.setTimeout(20 * 60_000);

it('as it is: green', () => {
  const o = run(SUITES);
  tell('as it is', o);
  expect(o.numFailedTests).toBe(0);
});
it.each(breaks)('break: %s', (what, file, from, to) => {
  const before = fs.readFileSync(at(file), 'utf8');
  expect(before.split(from)).toHaveLength(2);
  fs.writeFileSync(at(file), before.replace(from, () => to));
  try {
    const o = run(SUITES);
    tell(what, o);
    expect(o.numFailedTests).toBeGreaterThan(0);
  } finally { fs.writeFileSync(at(file), before); }
});
it('a small change that ends the line at the next reading: A1 and B1 green, the suites green', () => {
  const before = fs.readFileSync(at(PLAN), 'utf8');
  const [a, b] = ["  const { answer, ask } = useTakeOff(", "  const done = answer?.is === 'done' ? answer : null;"];
  expect([before.split(a).length, before.split(b).length]).toEqual([2, 2]);
  fs.writeFileSync(at(PLAN), before
    .replace('function PlanRows({ clientId, first,', () => 'function PlanRows({ clientId, reload, first,')
    .replace(b, () => "  const saidAt = useRef<{ answer: unknown; reload: number }>({ answer: null, reload });\n  if (saidAt.current.answer !== answer) saidAt.current = { answer, reload };\n  const done = answer?.is === 'done' && saidAt.current.reload === reload ? answer : null;"));
  fs.copyFileSync(at('lsbase/attackTab.txt'), at('src/__tests__/lsPlanNow1223.test.tsx'));
  fs.copyFileSync(at('lsbase/attackFile.txt'), at('src/__tests__/lsPlanNowFile1223.test.tsx'));
  try {
    const o = run([...SUITES, 'src/__tests__/lsPlanNow1223.test.tsx', 'src/__tests__/lsPlanNowFile1223.test.tsx']);
    tell('with the line ended at the next reading', o);
    process.stderr.write(`LSB    red names: ${JSON.stringify(red(o).map((n) => n.slice(0, 60)))}\n`);
    expect(red(o).filter((n) => /A1 |B1 /.test(n) || !/A2|B2|B3/.test(n))).toEqual([]);
  } finally {
    fs.writeFileSync(at(PLAN), before);
    fs.rmSync(at('src/__tests__/lsPlanNow1223.test.tsx')); fs.rmSync(at('src/__tests__/lsPlanNowFile1223.test.tsx'));
  }
});
it('red proof: the three suites over the code of phone main 4cec787d', () => {
  for (const f of fs.readdirSync(at('lsbase')).filter((n) => n.startsWith('src_'))) {
    const target = ['src/api/programsApi.ts', FILE, 'src/screens/coach/client-detail/WorkoutsTab.tsx', 'src/screens/coach/client-detail/thisWeek.ts', WEEK, HIST].find((t) => `${t.replace(/\//g, '_')}.txt` === f)!;
    fs.copyFileSync(at(`lsbase/${f}`), at(target));
  }
  fs.rmSync(at(PLAN)); fs.rmSync(at(TAKE));
  const o = run(SUITES);
  tell('on main', o);
  process.stderr.write(`LSB    green there: ${JSON.stringify(o.testResults.flatMap((s) => s.assertionResults.filter((a) => a.status === 'passed').map((a) => a.fullName.slice(0, 120))))}\n`);
  expect(o.numFailedTests).toBeGreaterThan(80);
});
