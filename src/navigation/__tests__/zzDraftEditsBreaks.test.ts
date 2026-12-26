/** Each condition of the change undone once; a case must turn red. Never on the job's branch. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
jest.setTimeout(1500000);
const NAV = 'src/navigation/CoachNavigator.tsx', DRAFT = 'src/screens/coach/AIWorkoutDraftScreen.tsx', LOOK = 'src/components/coach/useDraftLook.ts';
const ANS = 'src/screens/coach/useDraftAnswers.ts', LIST = 'src/screens/coach/PendingAiDraftsScreen.tsx';
const K = 'src/navigation/__tests__/aiDraftEditsKept.test.tsx', F = 'src/__tests__/draftFound.test.tsx', A = 'src/screens/coach/__tests__/draftsAnswersM.test.tsx';
const ID = '        getId={({ params }) => params?.draftId}\n';
const OK = "navigation.dispatch({ ...StackActions.pop(), target: navigation.getState().key }) },";
const ALL: [string, string, string, string, string][] = [
  ['1 no page of its own for a program', NAV, `component={AIWorkoutDraftScreen}\n${ID}`, 'component={AIWorkoutDraftScreen}\n', K],
  ['2 no page of its own for an insight', NAV, `component={ClientInsightScreen}\n${ID}`, 'component={ClientInsightScreen}\n', K],
  ['3 the OK of Reject is goBack', DRAFT, OK, 'navigation.goBack() },', K],
  ['4 the OK of Reject names no target', DRAFT, OK, 'navigation.dispatch(StackActions.pop()) },', K],
  ['5 a known draft counts as the answer', LOOK, ' && !known.has(ofKind[0]?.id)', '', F],
  ['6 a draft called ready is not known', LOOK, '  known.add(asked.id);\n', '', F],
  ['7 an opened draft is not known', LOOK, 'id: string): void {\n  known.add(id);\n', 'id: string): void {\n', F],
  ['8 a sign-out keeps the known ones', LOOK, '  known.clear();\n', '', F],
  ['9 the card waits for the list after a 200', ANS, 'if (taken) {', 'if (false as boolean) {', A],
  ['10 the card goes also when it was decided before', ANS, 'if (taken) {', 'if (!failed) {', A],
  ['11 taking the card out counts as a look', ANS, "{ updatedAt: qc.getQueryState(LIST)?.dataUpdatedAt }", '{}', A],
  ['12 the line is not spoken', LIST, "if (Platform.OS === 'ios') AccessibilityInfo", "if (false as boolean) AccessibilityInfo", A],
  ['13 spoken on Android too', LIST, "if (Platform.OS === 'ios') AccessibilityInfo", 'AccessibilityInfo', A],
  ['14 spoken behind another page', LIST, 'if (!failed || !front || said.current) return;', 'if (!failed || said.current) return;', A],
  ['15 spoken at each return', LIST, 'if (!failed || !front || said.current) return;', 'if (!failed || !front) return;', A],
  ['16 a second failure is not spoken', LIST, '    if (!failed) said.current = false;\n', '', A],
  ['17 not when the app comes back', LIST, '{ foreground: true }', '{}', A],
  ['18 the look does not begin anew', LIST, 'setCame(ends); readBoth(); }', 'readBoth(); }', A],
  ['19 nothing is read when the app comes back', LIST, 'setCame(ends); readBoth(); }', 'setCame(ends); }', A],
];
const BREAKS = ALL.filter(([, , , , suite]) => suite === A);
const reds = (suite: string): string[] => {
  const env = { ...process.env }; delete env.JEST_WORKER_ID;
  const run = spawnSync(process.execPath, ['node_modules/jest/bin/jest.js', suite, '--ci', '--silent'], { encoding: 'utf8', env, timeout: 300000, maxBuffer: 1 << 28 });
  const text = `${run.stdout}${run.stderr}`;
  if (/Test suite failed to run/.test(text) || !/^Tests: .*(passed|failed)/m.test(text)) return [`NO RESULT ${text.slice(-500)}`];
  const all = [...new Set([...text.matchAll(/^\s+● (.+)$/gm)].map((m) => m[1]).filter((n) => n !== 'Console'))];
  if (all.length) detail.push(text.slice(text.indexOf('  ● ' + all[0].slice(0, 30))).slice(0, 700));
  return all;
};
const detail: string[] = [];
it('every break is caught', () => {
  const out: string[] = []; const free: string[] = []; const began = Date.now();
  for (const suite of [A]) out.push(`unbroken ${suite}: ${reds(suite).join(' | ') || 'green'}`);
  for (const [name, file, from, to, suite] of BREAKS) {
    if (Date.now() - began > 18 * 60000) { free.push(`${name}: NOT RUN, no time left`); continue; }
    const was = readFileSync(file, 'utf8');
    if (was.split(from).length !== 2) { free.push(`${name}: found ${was.split(from).length - 1} times`); continue; }
    writeFileSync(file, was.replace(from, () => to));
    const red = reds(suite);
    writeFileSync(file, was);
    (red.length && !red[0].startsWith('NO RESULT') ? out : free).push(`${name} -> ${red.length} red: ${red.slice(0, 3).join(' || ') || 'NOTHING'}`);
  }
  console.log(detail.slice(0, 2).join('\n-----\n'));
  throw new Error(`BREAKS\n${out.map((l) => `  ● ${l}`).join('\n')}\nFREE ${free.length}\n${free.map((l) => `  ● FREE ${l}`).join('\n')}`);
});
