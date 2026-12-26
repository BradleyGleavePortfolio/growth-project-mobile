/** Review LS, round 1, of #1302: each condition undone once. Never on the branch of the change. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';

jest.setTimeout(1380000);
const INBOX = 'src/navigation/coachInbox.ts', HOME = 'src/screens/coach/command-center/CommandCenterScreen.tsx';
const DRAFT = 'src/screens/coach/AIWorkoutDraftScreen.tsx', PANEL = 'src/components/coach/ExtensionPairingPanel.tsx';
const K = 'src/navigation/__tests__/aiDraftEditsKept.test.tsx', L = 'src/navigation/__tests__/ls1302r1.test.tsx';
type Change = [string, string, string];
const OFF = (f: string): Change => [f, 'coachTabsV2: true', 'coachTabsV2: false'];
const CURE: Change[] = [
  [DRAFT, 'typedRef.current = payload;', 'typedRef.current = payload;\n  const shownRef = useRef<WorkoutPayload | null>(null); // what a stored draft put into them'],
  [DRAFT, 'if (!keepTyped) setPayload(model.view);', 'if (!keepTyped) setPayload(shownRef.current = model.view);'],
  [DRAFT, 'const typedSince = typedRef.current !== sent;', 'const typedSince = typedRef.current !== sent && typedRef.current !== shownRef.current;'],
];
const RUNS: [string, Change[], string[]][] = [
  ['HEAD', [], [L]],
  ['the draft page as in #1297', [[DRAFT, '*', readFileSync('src/navigation/__tests__/ls1302.old.txt', 'utf8')]], [L]],
  ['CURE of t1', CURE, [L, K, 'src/__tests__/aiWorkoutDraftKeep131.test.tsx']],
  ['six tabs off', [OFF(K), OFF(L)], [K, L]],
  ['1 Clients does not come to the front', [[INBOX, "  navigation.navigate('ClientsStack');\n", '']], [K]],
  ['2 no stack named', [[INBOX, 'pop: true }, target });', 'pop: true } });']], [K]],
  ['3 a second list over the pages', [[INBOX, "payload: { name: 'ClientsList', params, pop: true }", "payload: { name: 'ClientsList', params }"]], [K]],
  ['4 what was tapped is dropped', [[INBOX, "payload: { name: 'ClientsList', params, pop: true }", "payload: { name: 'ClientsList', pop: true }"]], [K]],
  ['5 only the own stack is looked at', [[INBOX, 'n; n = n.getParent?.()) {\n    const found', 'n; n = undefined) {\n    const found']], [K]],
  ['6 always the old way', [[INBOX, 'if (!target) return', 'if (true as boolean) return']], [K]],
  ['7 Home, Clients the old way', [[HOME, 'const openClients = () => openClientsList(navigation);', "const openClients = () => navigation.navigate('ClientsStack', { screen: 'ClientsList', pop: true });"]], [K]],
  ['8 Home, Needs you the old way', [[HOME, "openClientsList(navigation, { view: 'needs' })", "navigation.navigate('ClientsStack', { screen: 'ClientsList', params: { view: 'needs' }, pop: true })"]], [K]],
  ['9 Review clients the old way', [[PANEL, '    openClientsList(navigation);', "    navigation.navigate('ClientsStack', { screen: 'ClientsList', pop: true });"]], [K]],
  ['10 the answer goes over the later words', [[DRAFT, 'if (!keepTyped) setPayload', 'setPayload']], [K]],
  ['11 later words are called saved', [[DRAFT, 'setDirty(typedSince);', 'setDirty(false);']], [K]],
  ['12 approved without them', [[DRAFT, 'return !typedSince;', 'return true;']], [K]],
  ['13 the boxes are not followed', [[DRAFT, '  typedRef.current = payload;\n', '']], [K]],
  ['14 the stored draft is not taken in under them', [[DRAFT, '    storedRef.current = stored;\n    daysRef.current = model.days;\n', '    if (!keepTyped) { storedRef.current = stored; daysRef.current = model.days; }\n']], [K, L]],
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
      if (from !== '*' && now.split(from).length !== 2) missed = true;
      writeFileSync(f, from === '*' ? to : now.replace(from, () => to));
    }
    const r = missed ? { red: ['TEXT NOT FOUND'], text: '', sum: '' } : run(suites);
    was.forEach(([f, t], i) => { if (was.findIndex(([g]) => g === f) === i) writeFileSync(f, t); });
    out.push(`${name} -> ${r.red.length} red (${r.sum}): ${r.red.map((n) => n.replace(/^.* › /, '').slice(0, 110)).slice(0, suites.includes(L) ? 40 : 3).join(' || ') || 'none'}`);
    if (/^(HEAD|CURE|six)/.test(name)) detail.push(`#### ${name}\n${r.text.slice(0, 12000)}`);
  }
  throw new Error(`BREAKS\n${out.map((l) => `  ● ${l}`).join('\n')}\nDETAIL\n${detail.join('\n')}`);
});
