/** LS seat: the fix proposed for B1, and what the first run left open. Never on the job's branch. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
jest.setTimeout(1500000);
const HOST = 'src/components/tour/TourHost.tsx', STORY = 'src/components/tour/TourStory.tsx';
const D = 'src/components/tour/__tests__/';
const MORE = [`${D}zzLs1284Attack.test.tsx`, '-t=LS more'];
const FIX: [string, string][] = [
  ['/** A tour of version 0.5 on this phone', `/** For a moment after the pages went: the second of two quick taps on Start is not for Home. */
function useRest(up: boolean): boolean {
  const [rest, setRest] = useState(up);
  useLayoutEffect(() => {
    if (up) { setRest(true); return undefined; }
    const timer = setTimeout(() => setRest(false), 400);
    return () => clearTimeout(timer);
  }, [up]);
  return !up && rest;
}

/** A tour of version 0.5 on this phone`],
  ['  const story = useStory(userId);\n', '  const story = useStory(userId);\n  const rest = useRest(story);\n'],
  ['onSkip={skipTour} /> : null}\n', 'onSkip={skipTour} /> : null}\n      {rest ? <View testID="tour-story-rest" collapsable={false} style={StyleSheet.absoluteFill} /> : null}\n'],
];
function reds(args: string[]): string {
  const env = { ...process.env }; delete env.JEST_WORKER_ID;
  const out = spawnSync(process.execPath, ['node_modules/jest/bin/jest.js', ...args, '--ci', '--silent'], { encoding: 'utf8', env, timeout: 600000, maxBuffer: 1 << 28 });
  const text = `${out.stdout}${out.stderr}`.replace(/\x1b\[[0-9;]*m/g, '');
  const red = [...new Set([...text.matchAll(/^\s+● (.+)$/gm)].map((m) => m[1]))];
  return `${/^Tests: .*$/m.exec(text)?.[0] ?? `NO COUNT ${text.slice(-1500)}`} | ${red.slice(0, 3).join(' | ')}`;
}
it('LS: the fix, and three more breaks', () => {
  const out: string[] = [];
  const host = readFileSync(HOST, 'utf8');
  let fixed = host;
  for (const [from, to] of FIX) { if (fixed.split(from).length !== 2) out.push(`FIX: found ${fixed.split(from).length - 1} times: ${from.slice(0, 40)}`); fixed = fixed.replace(from, () => to); }
  writeFileSync(HOST, fixed);
  out.push(`with the fix, the second tap -> ${reds([`${D}tourStory.secondTap.test.tsx`])}`);
  out.push(`with the fix, the suites of the pages -> ${reds([`${D}tourStory.test.tsx`, `${D}tourHost.test.tsx`, 'src/navigation/__tests__/tourTips.nav.test.tsx', 'src/tour/__tests__/tourLeaving.test.tsx'])}`);
  writeFileSync(HOST, host);
  out.push(`as it is, LS more -> ${reds(MORE)}`);
  writeFileSync(HOST, host.replace('was || again || Date', () => 'again || Date'));
  out.push(`f undone, LS more -> ${reds(MORE)}`);
  writeFileSync(HOST, host);
  const story = readFileSync(STORY, 'utf8');
  writeFileSync(STORY, story.replace("last ? 'Start' : 'Next'", () => "last ? 'Next' : 'Next'"));
  out.push(`c, no Start -> ${reds([`${D}tourStory.test.tsx`, '-t=first opening'])}`);
  writeFileSync(STORY, story);
  throw new Error(`RESULT\n${out.map((l) => `  ● ${l}`).join('\n')}`);
});
