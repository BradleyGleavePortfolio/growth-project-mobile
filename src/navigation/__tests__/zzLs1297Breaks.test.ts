/** Review LS, round 1, of #1297: each condition undone once. Never on the branch of the change. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';

jest.setTimeout(1380000);
const NAV = 'src/navigation/CoachNavigator.tsx', DRAFT = 'src/screens/coach/AIWorkoutDraftScreen.tsx', LOOK = 'src/components/coach/useDraftLook.ts';
const ANS = 'src/screens/coach/useDraftAnswers.ts', LIST = 'src/screens/coach/PendingAiDraftsScreen.tsx';
const K = 'src/navigation/__tests__/aiDraftEditsKept.test.tsx', L = 'src/navigation/__tests__/ls1297r1.test.tsx';
const F = 'src/__tests__/draftFound.test.tsx', A = 'src/screens/coach/__tests__/draftsAnswersM.test.tsx';
const ID = '        getId={({ params }) => params?.draftId}\n';
const OK = "navigation.dispatch({ ...StackActions.pop(), target: navigation.getState().key }) },";
type Change = [string, string, string];
const P1: Change = [NAV, `component={AIWorkoutDraftScreen}\n${ID}`, 'component={AIWorkoutDraftScreen}\n'];
const P2: Change = [NAV, `component={ClientInsightScreen}\n${ID}`, 'component={ClientInsightScreen}\n'];
const P3: Change = [DRAFT, OK, 'navigation.goBack() },'];
const ASK: Change = [DRAFT, 'navigation.dispatch(data.action) }', "navigation.dispatch(data.action.type === 'GO_BACK' ? { ...data.action, source: route.key, target: navigation.getState().key } : data.action) }"];
const RUNS: [string, Change[], string[]][] = [
  ['HEAD', [], [L, K]],
  ['AS ON MAIN (pages and OK of Reject)', [P1, P2, P3], [L]],
  ['CURE of a5: the question names its own page', [ASK], [L, K, 'src/__tests__/aiWorkoutDraftKeep131.test.tsx']],
  ['1 one page for each client, not each draft', [[NAV, P1[1], P1[1].replace('draftId', 'clientId')]], [K]],
  ['2 no page of its own for a program', [P1], [K]],
  ['3 no page of its own for an insight', [P2], [K]],
  ['4 OK of Reject goes back', [P3], [K]],
  ['5 a known draft counts as the answer', [[LOOK, ' && !known.has(ofKind[0]?.id)', '']], [F]],
  ['6 a draft called ready is not known', [[LOOK, '  known.add(asked.id);\n', '']], [F]],
  ['7 an opened draft is not known', [[LOOK, 'id: string): void {\n  known.add(id);\n', 'id: string): void {\n']], [F]],
  ['8 a sign-out keeps the known ones', [[LOOK, '  known.clear();\n', '']], [F]],
  ['9 the card waits after a 200', [[ANS, '        taken = true;\n', '']], [A]],
  ['10 decided before, it goes at once too', [[ANS, 'if (taken) {', 'if (list) {']], [A]],
  ['11 it counts as a look', [[ANS, '{ updatedAt: qc.getQueryState(LIST)?.dataUpdatedAt }', '{}']], [A]],
  ['12 nothing is spoken', [[LIST, "Platform.OS === 'ios'", "Platform.OS === 'web'"]], [A]],
  ['13 Android is spoken to', [[LIST, "Platform.OS === 'ios'", "Platform.OS !== 'web'"]], [A]],
  ['14 spoken behind another page', [[LIST, '|| !front || said', '|| said']], [A]],
  ['15 spoken at each return', [[LIST, '!front || said.current) return', '!front) return']], [A]],
  ['16 the second failure is silent', [[LIST, '    if (!failed) said.current = false;\n', '']], [A]],
  ['17 the app comes back: nothing', [[LIST, '{ foreground: true }', '{ foreground: false }']], [A]],
  ['18 the look goes on as it was', [[LIST, '() => { setCame(ends); readBoth(); }', '() => { readBoth(); }']], [A]],
  ['19 no read', [[LIST, '() => { setCame(ends); readBoth(); }', '() => { setCame(ends); }']], [A]],
];
const run = (suites: string[]): { red: string[]; text: string; sum: string } => {
  const env = { ...process.env }; delete env.JEST_WORKER_ID;
  const r = spawnSync(process.execPath, ['node_modules/jest/bin/jest.js', ...suites, '--ci', '--silent'], { encoding: 'utf8', env, timeout: 300000, maxBuffer: 1 << 28 });
  const text = `${r.stdout}${r.stderr}`;
  const sum = /^Tests: .*$/m.exec(text)?.[0] ?? 'NO RESULT';
  if (/Test suite failed to run/.test(text) || sum === 'NO RESULT') return { red: [`NO RESULT ${text.slice(-1500)}`], text, sum };
  return { red: [...new Set([...text.matchAll(/^\s+● (.+)$/gm)].map((m) => m[1]).filter((n) => n !== 'Console'))], text, sum };
};
it('each condition is held by a case', () => {
  const out: string[] = []; const detail: string[] = []; const began = Date.now();
  for (const [name, changes, suites] of RUNS) {
    if (Date.now() - began > 17 * 60000) { out.push(`${name}: NOT RUN`); continue; }
    const was = changes.map(([f]) => [f, readFileSync(f, 'utf8')] as const);
    let missed = false;
    for (const [f, from, to] of changes) {
      const now = readFileSync(f, 'utf8');
      if (now.split(from).length !== 2) missed = true;
      writeFileSync(f, now.replace(from, () => to));
    }
    const r = missed ? { red: ['TEXT NOT FOUND'], text: '', sum: '' } : run(suites);
    [...was].reverse().forEach(([f, t]) => writeFileSync(f, t));
    const long = suites.includes(L);
    out.push(`${name} -> ${r.red.length} red (${r.sum}): ${r.red.slice(0, long ? 40 : 2).join(' || ') || 'none'}`);
    if (name === 'HEAD') detail.push(r.text.slice(0, 14000));
  }
  throw new Error(`BREAKS\n${out.map((l) => `  ● ${l}`).join('\n')}\nDETAIL\n${detail.join('\n')}`);
});
