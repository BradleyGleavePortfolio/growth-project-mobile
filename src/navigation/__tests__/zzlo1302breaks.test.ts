/** LO round 1: each new condition undone by LO alone, and the cure of LO's finding tried. Lane only. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
jest.setTimeout(1500000);
const JUMP = 'src/navigation/coachInbox.ts', HOME = 'src/screens/coach/command-center/CommandCenterScreen.tsx', PAIR = 'src/components/coach/ExtensionPairingPanel.tsx', DRAFT = 'src/screens/coach/AIWorkoutDraftScreen.tsx';
const K = 'src/navigation/__tests__/aiDraftEditsKept.test.tsx', W = 'src/navigation/__tests__/lo1302walk.test.tsx', T = 'src/navigation/__tests__/newWorkoutFromSettings.test.tsx', P = 'src/components/coach/__tests__/ExtensionPairingPanel.test.tsx', KEEP = 'src/__tests__/aiWorkoutDraftKeep131.test.tsx';
const BREAKS: [string, string, string, string, string[]][] = [
  ['L1 the jump goes in as a parameter of the tab', JUMP, "  if (!target) return navigation.navigate('ClientsStack'", "  if (target || !target) return navigation.navigate('ClientsStack'", [K]],
  ['L2 the tab does not come to the front', JUMP, "  navigation.navigate('ClientsStack');\n", '', [K]],
  ['L3 a second list goes over the pages', JUMP, "payload: { name: 'ClientsList', params, pop: true }", "payload: { name: 'ClientsList', params }", [K]],
  ['L4 the jump names no stack', JUMP, "params, pop: true }, target });", "params, pop: true } });", [K]],
  ['L5 a tab that is not open yet is not opened', JUMP, "  if (!target) return navigation.navigate('ClientsStack', { screen: 'ClientsList', params, pop: true });\n", "  if (!target) return;\n", [K, P, T]],
  ['L6 the list does not hear "Needs you"', JUMP, "payload: { name: 'ClientsList', params, pop: true }", "payload: { name: 'ClientsList', pop: true }", [K]],
  ['L7 only the own stack is looked at', JUMP, 'n = n.getParent?.()', 'n = undefined', [K]],
  ['L8 Home, "Clients" the old way', HOME, 'const openClients = () => openClientsList(navigation);', "const openClients = () => navigation.navigate('ClientsStack', { screen: 'ClientsList', pop: true });", [K]],
  ['L9 Home, "Needs you" the old way', HOME, "const openNeedsYou = () => openClientsList(navigation, { view: 'needs' });", "const openNeedsYou = () => navigation.navigate('ClientsStack', { screen: 'ClientsList', params: { view: 'needs' }, pop: true });", [K]],
  ['L10 "Review clients" the old way', PAIR, '    openClientsList(navigation);', "    navigation.navigate('ClientsStack', { screen: 'ClientsList', pop: true });", [K]],
  ['L11 the answer goes over later words', DRAFT, 'if (!keepTyped) setPayload(model.view);', 'setPayload(model.view);', [K]],
  ['L12 later words are called saved', DRAFT, 'setDirty(typedSince);', 'setDirty(false);', [K]],
  ['L13 approved without them', DRAFT, 'return !typedSince;', 'return true;', [K]],
  ['L14 the save sends what the boxes held when the question came', DRAFT, 'const sent = typedRef.current;', 'const sent = payload;', [K]],
  ['L15 the days under later words are the old ones', DRAFT, '    daysRef.current = model.days;', '    if (!keepTyped) daysRef.current = model.days;', [K, W]],
  ['CURE of the finding: Approve waits for the save', DRAFT, 'disabled={approving}', 'disabled={approving || saving}', [W, K, KEEP]],
  ['BEFORE: the finding on the code of #1297', DRAFT, 'const typedSince = typedRef.current !== sent;', 'const typedSince = false;', [W]],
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
