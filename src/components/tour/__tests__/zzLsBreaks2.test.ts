/** LS seat, round 2: each condition undone once; a named case must turn red. Never on the job's branch. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
jest.setTimeout(1500000);
const D = 'src/components/tour/', HOST = `${D}TourHost.tsx`, STORY = `${D}TourStory.tsx`;
const S = `${D}__tests__/tourStory.secondTap.test.tsx`, T = `${D}__tests__/tourStory.test.tsx`;
const LIST: [string, string, string, string, string[]][] = [
  ['1 the layer alone', HOST, '<Rest story={story} />', '', [S]],
  ['2 a touch does not start its time anew', HOST, '[story, touches]', '[story]', [S]],
  ['3 a screen reader finds the layer', HOST, ' accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />', ' />', [S]],
  ['4 useStory: gone once the account has confirmed the restart', HOST, 'was || again || Date', 'again || Date', [T]],
  ['5 useStory: before the old tour is told', HOST, ' && !s.fresh', '', [T]],
  ['6 useStory: the pages of somebody else', HOST, '!!userId && s.userId === userId && ', '', [T]],
  ['7 no fade', STORY, 'reduced ? 1 : 0', '1', [T]],
  ['8 the face at 64', STORY, 'RomanAvatar size={72}', 'RomanAvatar size={64}', [T]],
  ['9 the start sheet waits with the tour off', 'src/lib/packagePromptGate.ts', 'featureFlags.clientTutorial && ', '', ['src/lib/__tests__/packagePromptGate.test.ts']],
];
function reds(args: string[]): string[] {
  const env = { ...process.env }; delete env.JEST_WORKER_ID;
  const run = spawnSync(process.execPath, ['node_modules/jest/bin/jest.js', ...args, '--ci', '--silent'], { encoding: 'utf8', env, timeout: 300000, maxBuffer: 1 << 28 });
  const text = `${run.stdout}${run.stderr}`.replace(/\x1b\[[0-9;]*m/g, '');
  if (!/^Tests: .*(passed|failed)/m.test(text)) return [`NO RESULT ${text.slice(-600)}`];
  return [...new Set([...text.matchAll(/^\s+● (.+)$/gm)].map((m) => m[1]).filter((n) => !/^(Console|Test suite failed)/.test(n)))];
}
it('LS: every break is caught', () => {
  const out: string[] = []; const free: string[] = []; const began = Date.now();
  const none = reds([S, T]); 
  for (const [name, file, from, to, suites] of LIST) {
    const was = readFileSync(file, 'utf8');
    if (was.split(from).length !== 2) { free.push(`${name}: found ${was.split(from).length - 1} times`); continue; }
    writeFileSync(file, was.replace(from, () => to));
    const red = reds(suites);
    writeFileSync(file, was);
    (red.length && !red[0].startsWith('NO RESULT') ? out : free).push(`${name} -> ${red.length} red: ${red.slice(0, 5).join(' / ') || 'NOTHING'}`);
  }
  throw new Error(`BREAKS ${out.length} of ${LIST.length} caught in ${Math.round((Date.now() - began) / 1000)} s; nothing undone: ${none.length} red\n${out.map((l) => `  ● ${l}`).join('\n')}\nFREE\n${free.map((l) => `  ● FREE ${l}`).join('\n')}`);
});
