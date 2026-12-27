/** LO round 1: each new condition undone by LO alone, and the cure of LO's finding tried. Lane only. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
jest.setTimeout(1500000);
const DRAFT = 'src/screens/coach/AIWorkoutDraftScreen.tsx';
const K = 'src/navigation/__tests__/aiDraftEditsKept.test.tsx', W = 'src/navigation/__tests__/lo1302walk.test.tsx', KEEP = 'src/__tests__/aiWorkoutDraftKeep131.test.tsx';
const BREAKS: [string, string, string, string, string[]][] = [
  ['L14 the save sends what the boxes held when the question came', DRAFT, 'const sent = typedRef.current;', 'const sent = payload;', [K, W]],
  ['L15 the days under later words are the old ones', DRAFT, '    daysRef.current = model.days;', '    if (!keepTyped) daysRef.current = model.days;', [K, W]],
  ['CURE of the finding: Approve waits for the save', DRAFT, 'disabled={approving}', 'disabled={approving || saving}', [W, K, KEEP]],
  ['BEFORE: the finding on the code of #1297', DRAFT, 'const typedSince = typedRef.current !== sent;', 'const typedSince = false;', [W]],
];
const reds = (suites: string[]): string[] => {
  const env: Record<string, string | undefined> = { ...process.env, LO_COACHES: '4' }; delete env.JEST_WORKER_ID;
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
    out.push(`${name} -> ${red.length - 1} red ${red.slice(0, 14).join(' || ')}`);
  }
  throw new Error(`BREAKS\n${out.map((l) => `  ● ${l}`).join('\n')}`);
});
