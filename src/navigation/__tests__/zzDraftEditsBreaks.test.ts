/** Each condition of the change undone once; a case must turn red. Never on the job's branch. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
jest.setTimeout(1500000);
const NAV = 'src/navigation/CoachNavigator.tsx', DRAFT = 'src/screens/coach/AIWorkoutDraftScreen.tsx', LOOK = 'src/components/coach/useDraftLook.ts';
const ANS = 'src/screens/coach/useDraftAnswers.ts', LIST = 'src/screens/coach/PendingAiDraftsScreen.tsx';
const K = 'src/navigation/__tests__/aiDraftEditsKept.test.tsx', F = 'src/__tests__/draftFound.test.tsx', A = 'src/screens/coach/__tests__/draftsAnswersM.test.tsx';
const ID = '        getId={({ params }) => params?.draftId}\n';
const OK = "navigation.dispatch({ ...StackActions.pop(), target: navigation.getState().key }) },";
const BREAKS: [string, string, string, string, string][] = [
  ['1 Discard sends the kept Back as it is', DRAFT, "action.type === 'GO_BACK' ? { ...action, source: route.key, target: navigation.getState().key } : action", 'action', K],
  ['2 Discard names no page', DRAFT, '{ ...action, source: route.key, target: navigation.getState().key }', '{ ...action, target: navigation.getState().key }', K],
  ['3 Discard names no stack', DRAFT, '{ ...action, source: route.key, target: navigation.getState().key }', '{ ...action, source: route.key }', K],
  ['4 every action is taken for Back', DRAFT, "action.type === 'GO_BACK' ? { ...action, source: route.key, target: navigation.getState().key } : action", '{ ...action, source: route.key, target: navigation.getState().key }', K],
];
const reds = (suite: string): string[] => {
  const env = { ...process.env }; delete env.JEST_WORKER_ID;
  const run = spawnSync(process.execPath, ['node_modules/jest/bin/jest.js', suite, '--ci', '--silent'], { encoding: 'utf8', env, timeout: 300000, maxBuffer: 1 << 28 });
  const text = `${run.stdout}${run.stderr}`;
  if (/Test suite failed to run/.test(text) || !/^Tests: .*(passed|failed)/m.test(text)) return [`NO RESULT ${text.slice(-500)}`];
  return [...new Set([...text.matchAll(/^\s+● (.+)$/gm)].map((m) => m[1]).filter((n) => n !== 'Console'))];
};
it('every break is caught', () => {
  const out: string[] = []; const free: string[] = []; const began = Date.now();
    for (const [name, file, from, to, suite] of BREAKS) {
    if (Date.now() - began > 18 * 60000) { free.push(`${name}: NOT RUN, no time left`); continue; }
    const was = readFileSync(file, 'utf8');
    if (was.split(from).length !== 2) { free.push(`${name}: found ${was.split(from).length - 1} times`); continue; }
    writeFileSync(file, was.replace(from, () => to));
    const red = reds(suite);
    writeFileSync(file, was);
    (red.length && !red[0].startsWith('NO RESULT') ? out : free).push(`${name} -> ${red.length} red: ${red.slice(0, 3).join(' || ') || 'NOTHING'}`);
  }
  throw new Error(`BREAKS\n${out.map((l) => `  ● ${l}`).join('\n')}\nFREE ${free.length}\n${free.map((l) => `  ● FREE ${l}`).join('\n')}`);
});
