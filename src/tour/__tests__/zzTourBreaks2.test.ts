/** Each condition of the change undone once; a case must turn red. Never on the job's branch. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
jest.setTimeout(2400000);
const HOST = 'src/components/tour/TourHost.tsx', STORY = 'src/components/tour/TourStory.tsx', STORE = 'src/tour/tourStore.ts';
const T = 'src/components/tour/__tests__/tourStory.test.tsx', H = 'src/components/tour/__tests__/tourHost.test.tsx', TIP = 'src/components/tour/__tests__/tourTip.test.tsx';
const PUSH = 'src/components/home/__tests__/PushPermissionCard.test.tsx', GATE = 'src/lib/__tests__/packagePromptGate.test.ts';
const TAP = 'src/components/tour/__tests__/tourStory.secondTap.test.tsx';
const LIST: [string, string, string, string, string][] = [
  ['no layer after the pages', HOST, '      <Rest story={story} />\n', '', TAP],
  ['the layer is gone at once', HOST, 'setTimeout(() => setOn(false), REST_MS)', 'setTimeout(() => setOn(false), 0)', TAP],
  ['the layer never goes', HOST, 'setTimeout(() => setOn(false), REST_MS)', 'setTimeout(() => undefined, REST_MS)', TAP],
  ['a touch on the layer does not start its time anew', HOST, 'setTouches((n) => n + 1)', 'undefined', TAP],
  ['a screen reader finds the layer', HOST, ' accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />', ' />', TAP],
  ['the pages go when the account has confirmed', HOST, 'due && (was || again', 'due && (again', T],
  ['the pages come before it is known how 0.5 ended', HOST, ' && !s.fresh && ', ' && ', T],
  ['another person in the store', HOST, '!!userId && s.userId === userId && storyDue(s)', '!!userId && storyDue(s)', T],
  ['no fade from nothing', STORY, 'new Animated.Value(reduced ? 1 : 0)', 'new Animated.Value(1)', T],
  ["Roman's face at 40", STORY, '<RomanAvatar size={72} />', '<RomanAvatar size={40} />', T],
  ['the sheet waits with the tour switched off', 'src/lib/packagePromptGate.ts', 'if (featureFlags.clientTutorial && (await', 'if ((await', GATE],
];
const counts: string[] = [];
/** The names of the red cases; 'NO RESULT' when the run itself did not come to an end with a count. */
function reds(suites: string[], more: string[] = []): string[] {
  const env = { ...process.env }; delete env.JEST_WORKER_ID;
  const run = spawnSync(process.execPath, ['node_modules/jest/bin/jest.js', ...suites, '--ci', '--silent', ...more], { encoding: 'utf8', env, timeout: 420000, maxBuffer: 1 << 28 });
  const text = `${run.stdout}${run.stderr}`;
  counts.push((text.match(/^Tests: .*$/m) ?? ['no count'])[0]);
  if (!/^Tests: .*(passed|failed)/m.test(text)) return [`NO RESULT ${text.slice(-600)}`];
  return [...new Set([...text.matchAll(/^\s+● (.+)$/gm)].map((m) => m[1]).filter((n) => / › /.test(n)))];
}
it('every break is caught', () => {
  const out: string[] = []; const free: string[] = [];
  const began = Date.now();
  const clean = reds([TAP, T, H, TIP, PUSH, GATE, 'src/navigation/__tests__/tourTips.nav.test.tsx', 'src/tour/__tests__/tourLeaving.test.tsx']);
  out.push(`(unbroken: ${clean.length} red ${clean.join(' | ')}; ${counts[0]})`);
  for (const [name, file, from, to, suite] of LIST) {
    if (Date.now() - began > 17 * 60000) { free.push(`${name}: NOT RUN, no time left`); continue; }
    const was = readFileSync(file, 'utf8');
    if (was.split(from).length !== 2) { free.push(`${name}: found ${was.split(from).length - 1} times`); continue; }
    writeFileSync(file, was.replace(from, () => to));
    const red = reds([suite], suite === T ? [/330|give way|face at/.test(name) ? '-t=^on a phone' : '-t=^(?!on a phone)'] : []);
    writeFileSync(file, was);
    (red.length && !red[0].startsWith('NO RESULT') ? out : free).push(`${name} -> ${red.length} red: ${(name.startsWith('no layer') ? red.join(' || ') : red[0]) ?? 'NOTHING'}`);
  }
  throw new Error(`BREAKS ${out.length - 1} of ${LIST.length} caught\n${out.map((l) => `  ● ${l}`).join('\n')}\nFREE\n${free.map((l) => `  ● FREE ${l}`).join('\n')}`);
});
