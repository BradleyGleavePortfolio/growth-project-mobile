/** LO lens, round 2: my own cases first, then conditions of the fix undone once. Only on a throwaway branch. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
jest.setTimeout(1200000);
const HOST = 'src/components/tour/TourHost.tsx', STORY = 'src/components/tour/TourStory.tsx';
const T = 'src/components/tour/__tests__/tourStory.test.tsx', TAP = 'src/components/tour/__tests__/tourStory.secondTap.test.tsx';
const LIST: [string, string, string, string, string, string][] = [
  ['the layer is gone', HOST, '<Rest story={story} />', '', TAP, ''],
  ['a touch does not start it anew', HOST, ' onTouchStart={() => setTouches((n) => n + 1)}', '', TAP, ''],
  ['a screen reader finds it', HOST, 'onTouchStart={() => setTouches((n) => n + 1)} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"', 'onTouchStart={() => setTouches((n) => n + 1)}', TAP, ''],
  ['the pages go when the account confirms', HOST, '(was || again ||', '(again ||', T, 'when they come'],
  ['pages before the old tour is looked up', HOST, ' && !s.fresh && ', ' && ', T, 'when they come'],
  ['the fade starts in sight', STORY, 'new Animated.Value(reduced ? 1 : 0)', 'new Animated.Value(1)', T, 'each page fades'],
  ['the face is small', STORY, 'RomanAvatar size={72}', 'RomanAvatar size={40}', T, '375 by 667'],
];
function jestRun(suites: string[], more: string[] = []): string {
  const env = { ...process.env }; delete env.JEST_WORKER_ID;
  const run = spawnSync(process.execPath, ['node_modules/jest/bin/jest.js', ...suites, '--ci', '--silent', '--verbose', ...more], { encoding: 'utf8', env, timeout: 300000, maxBuffer: 1 << 28 });
  return `${run.stdout}${run.stderr}`;
}
const cases = (text: string, mark: string) => [...text.matchAll(/^\s+([✓✕]) (.+)$/gm)].filter((m) => m[1] === mark).map((m) => m[2]);
it('LO', () => {
  const lines: string[] = [];
  const mine = jestRun(['src/components/tour/__tests__/zzLoRest.test.tsx']);
  process.stderr.write(`MINE-BEGIN\n${mine}\nMINE-END\n`);
  lines.push(...cases(mine, '✓').map((n) => `MINE green ${n}`), ...cases(mine, '✕').map((n) => `MINE RED ${n}`), `MINE count ${/^Tests: .*$/m.exec(mine)?.[0] ?? 'NO RESULT'}`);
  for (const [name, file, from, to, suite, only] of LIST) {
    const was = readFileSync(file, 'utf8');
    if (was.split(from).length !== 2) { lines.push(`FREE ${name}: found ${was.split(from).length - 1} times`); continue; }
    writeFileSync(file, was.replace(from, () => to));
    const text = jestRun([suite], only ? [`-t=${only}`] : []);
    writeFileSync(file, was);
    const red = cases(text, '✕');
    lines.push(`${red.length ? 'CAUGHT' : 'FREE'} ${name} -> ${red.length} red of ${red.length + cases(text, '✓').length}: ${red.join(' | ') || 'NOTHING'}`);
  }
  throw new Error(`LO RESULT\n${lines.map((l) => `  ● ${l}`).join('\n')}`);
});
