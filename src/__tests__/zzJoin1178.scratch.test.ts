import * as fs from 'fs';
import * as path from 'path';
import { spawnSync } from 'child_process';
jest.setTimeout(900_000);
const ROOT = path.join(__dirname, '..', '..');
const NAV = 'src/navigation/ProgramsStackNavigator.tsx';
const PAGE = 'src/screens/coach/programs/ProgramEditorScreen.tsx';
const WALK = 'src/navigation/__tests__/walkMendsM.programBars.test.tsx';
const MINE = 'src/screens/coach/programs/__tests__/programPageStyleC.test.tsx';
const OLD = 'src/screens/coach/programs/__tests__/programsScreens.test.tsx';
const SETTINGS = 'src/navigation/__tests__/newWorkoutFromSettings.test.tsx';
const GOAL = 'src/screens/coach/programs/__tests__/StyleLogging.assign.goal.test.tsx';
const FOODS = 'src/screens/coach/meals/__tests__/mealFoods.pages.test.tsx';
const nav = fs.readFileSync(path.join(ROOT, NAV), 'utf8');
const assign = nav.slice(nav.indexOf('name="ProgramAssign"'), nav.indexOf('name="ProgramPackages"'));
const BUTTON = '          {data.can_edit ? (\n            <SmallButton\n              wrap\n              icon={archived ? "refresh" : "archive"}';
const all: [string, string, string, string, string[]][] = [
  ['aeda0a09 getId', NAV, '        getId={({ params }) => params?.planId ?? "new"}\n', '', [SETTINGS]],
  ['963cb456 Back', NAV, '        headerBackTitle: "Back",\n', '', [WALK, MINE]],
  ['963cb456 cream', NAV, '        headerStyle: { backgroundColor: colors.bone },\n', '', [WALK]],
  ['963cb456 no rule', NAV, '        headerShadowVisible: false,\n        headerStyle: { backgroundColor: colors.bone },\n', '        headerStyle: { backgroundColor: colors.bone },\n', [WALK]],
  ['963cb456 ink', NAV, '        headerTintColor: colors.ink,\n', '', [WALK]],
  ['578cb8f6 assign bar', NAV, assign, assign.replace('          headerShadowVisible: false,\n', ''), [GOAL]],
  ['03705712 MealFoods', NAV, '          <Stack.Screen name="MealFoods" component={MealFoodsScreen} />\n', '', [FOODS]],
  ['347aca9d Promote', PAGE, BUTTON, '          {editable && !data.is_regime ? <SmallButton wrap icon="ribbon" label="Promote to regime" onPress={() => {}} /> : null}\n' + BUTTON, [OLD, MINE]],
  ['1178 bar of Program', NAV, 'options={{ title: "Program", ...forestBar }}', 'options={{ title: "Program" }}', [WALK, MINE]],
  ['1178 bar of New program', NAV, 'options={{ title: "New program", ...forestBar }}', 'options={{ title: "New program" }}', [WALK, MINE]],
  ['1178 band of Program', NAV, 'options={{ title: "Program", ...forestBar }}\n        layout={forestBarLayout}', 'options={{ title: "Program", ...forestBar }}', [MINE]],
  ['1178 band of New program', NAV, 'options={{ title: "New program", ...forestBar }}\n        layout={forestBarLayout}', 'options={{ title: "New program", ...forestBar }}', [MINE]],
];
it.each(all)('undone: %s', (name, file, from, to, suites) => {
  const full = path.join(ROOT, file);
  const was = fs.readFileSync(full, 'utf8');
  expect(was.split(from)).toHaveLength(2);
  const env = { ...process.env }; delete env.JEST_WORKER_ID;
  const out: string[] = [];
  try {
    fs.writeFileSync(full, was.replace(from, to));
    for (const suite of suites) {
      const run = spawnSync('npx', ['jest', '--ci', '--runInBand', suite], { cwd: ROOT, env, encoding: 'utf8', maxBuffer: 1 << 28 });
      const red = [...new Set((run.stdout + run.stderr).split('\n').filter((l) => /^\s+● /.test(l)).map((l) => l.trim()))];
      const tests = (run.stdout + run.stderr).split('\n').find((l) => /^Tests:/.test(l));
      out.push(`${path.basename(suite)} | ${tests} | ${red.slice(0, 6).join(' || ')}`);
      if (red.length === 0) out.push('NOT RED');
    }
  } finally { fs.writeFileSync(full, was); }
  fs.appendFileSync(path.join(ROOT, 'zz.txt'), `● MUT ${name}\n${out.map((l) => `● MUT   ${l}`).join('\n')}\n`);
  expect(out.filter((l) => l === 'NOT RED')).toEqual([]);
});
afterAll(() => { process.stderr.write(`\n${fs.readFileSync(path.join(ROOT, 'zz.txt'), 'utf8')}\n`); });
