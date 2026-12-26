/** LO round 1: each new condition undone by LO alone, and the cure of LO's finding tried. Lane only. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
jest.setTimeout(1500000);
const NAV = 'src/navigation/CoachNavigator.tsx', DRAFT = 'src/screens/coach/AIWorkoutDraftScreen.tsx', LOOK = 'src/components/coach/useDraftLook.ts';
const ANS = 'src/screens/coach/useDraftAnswers.ts', PAGE = 'src/screens/coach/PendingAiDraftsScreen.tsx';
const K = 'src/navigation/__tests__/aiDraftEditsKept.test.tsx', F = 'src/__tests__/draftFound.test.tsx', M = 'src/screens/coach/__tests__/draftsAnswersM.test.tsx', W = 'src/navigation/__tests__/lo1297walk.test.tsx';
const BREAKS: [string, string, string, string, string[]][] = [
  ['L1 a page for a program is found by its client, not by its draft', NAV, 'component={AIWorkoutDraftScreen}\n        getId={({ params }) => params?.draftId}', 'component={AIWorkoutDraftScreen}\n        getId={({ params }) => params?.clientId}', [K]],
  ['L2 no page of its own for a program', NAV, 'component={AIWorkoutDraftScreen}\n        getId={({ params }) => params?.draftId}', 'component={AIWorkoutDraftScreen}', [K]],
  ['L3 no page of its own for an insight', NAV, 'component={ClientInsightScreen}\n        getId={({ params }) => params?.draftId}', 'component={ClientInsightScreen}', [K]],
  ['L4 OK after Reject is goBack', DRAFT, 'navigation.dispatch({ ...StackActions.pop(), target: navigation.getState().key }) },', 'navigation.goBack() },', [K]],
  ['L5 the newest known draft counts', LOOK, ' && !known.has(ofKind[0]?.id)', '', [F]],
  ['L6 a ready draft is not known', LOOK, '  known.add(asked.id);\n', '', [F]],
  ['L7 an opened draft is not known', LOOK, 'id: string): void {\n  known.add(id);\n', 'id: string): void {\n', [F]],
  ['L8 a sign-out keeps the known', LOOK, '  known.clear();\n', '', [F]],
  ['L9 taken: the card waits', ANS, 'if (taken) {', 'if (taken && !id) {', [M]],
  ['L10 taking it out is a look', ANS, "          { updatedAt: qc.getQueryState(LIST)?.dataUpdatedAt });", '          { updatedAt: Date.now() });', [M]],
  ['L11 the line is spoken behind another page', PAGE, '!failed || !front || said.current', '!failed || said.current', [M]],
  ['L12 the app comes back and nothing happens', PAGE, ', { foreground: true }', '', [M]],
  ['CURE of the finding: "Discard" names its own page', DRAFT, 'onPress: () => navigation.dispatch(data.action) }', "onPress: () => navigation.dispatch(data.action.type === 'GO_BACK' ? { ...data.action, source: route.key, target: navigation.getState().key } : data.action) }", [W, K, 'src/__tests__/aiWorkoutDraftKeep131.test.tsx']],
];
const reds = (suites: string[]): string[] => {
  const env = { ...process.env }; delete env.JEST_WORKER_ID;
  const run = spawnSync(process.execPath, ['node_modules/jest/bin/jest.js', ...suites, '--ci', '--silent'], { encoding: 'utf8', env, timeout: 400000, maxBuffer: 1 << 28 });
  const text = `${run.stdout}${run.stderr}`;
  const tests = /^Tests: .*$/m.exec(text)?.[0] ?? '';
  if (/Test suite failed to run/.test(text) || !tests) return [`NO RESULT ${text.slice(-400)}`];
  return [`(${tests})`, ...new Set([...text.matchAll(/^\s+● (.+)$/gm)].map((m) => m[1]).filter((n) => n !== 'Console'))];
};
it('breaks', () => {
  const out: string[] = []; const began = Date.now();
  for (const [name, file, from, to, suites] of BREAKS) {
    if (Date.now() - began > 15 * 60000) { out.push(`${name}: NOT RUN`); continue; }
    const was = readFileSync(file, 'utf8');
    if (was.split(from).length !== 2) { out.push(`${name}: found ${was.split(from).length - 1} times`); continue; }
    writeFileSync(file, was.replace(from, () => to));
    let red: string[];
    try { red = reds(suites); } finally { writeFileSync(file, was); }
    out.push(`${name} -> ${red.length - 1} red ${red.slice(0, 8).join(' || ')}`);
  }
  throw new Error(`BREAKS\n${out.map((l) => `  ● ${l}`).join('\n')}`);
});
