/** @jest-environment node */
// A throwaway check of review seat LS for a test lane; never part of a pull request.
import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

const ROOT = path.join(__dirname, '../../../..');
const NAV = 'src/navigation/__tests__/tourTips.nav.test.tsx';
function jestRun(tag: string, spec = NAV): void {
  const out = path.join(os.tmpdir(), `ls-${tag.replace(/ /g, '-')}.json`);
  const env = { ...process.env };
  delete env.JEST_WORKER_ID;
  const run = spawnSync('npx', ['jest', '--ci', '--silent', '--json', `--outputFile=${out}`, spec], { cwd: ROOT, env, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (!fs.existsSync(out)) { process.stdout.write(`\u25cf ${tag}: NO RESULT ${run.stderr.slice(-400).replace(/\n/g, ' ')}\n`); return; }
  const res = JSON.parse(fs.readFileSync(out, 'utf8'));
  process.stdout.write(`\u25cf ${tag}: ${res.numPassedTests} passed, ${res.numFailedTests} failed of ${res.numTotalTests}\n`);
  for (const file of res.testResults) {
    if (!file.assertionResults.length) process.stdout.write(`\u25cf ${tag} SUITE ${String(file.message).replace(/\s+/g, ' ').slice(0, 500)}\n`);
    for (const a of file.assertionResults) if (a.status === 'failed') process.stdout.write(`\u25cf ${tag} RED ${a.title} >>> ${String(a.failureMessages[0]).replace(/\x1b\[[0-9;]*m/g, '').replace(/\s+/g, ' ').slice(0, 260)}\n`);
  }
}
const FIX: [string, string, string][] = [
  ['src/components/tour/TourTip.tsx', '  style?: StyleProp<ViewStyle>;\n}\n\nexport default', '  style?: StyleProp<ViewStyle>;\n  onOpen?: () => void;\n}\n\nexport default'],
  ['src/components/tour/TourTip.tsx', 'function Tip({ id, style, who }', 'function Tip({ id, style, who, onOpen }'],
  ['src/components/tour/TourTip.tsx', '    showTip(id, line);\n', '    showTip(id, line);\n    if (line !== null) onOpen?.();\n'],
  ['src/screens/client/home/RingsHomeScreen.tsx', '      <ScrollView\n        testID="home-scroll"', '      <ScrollView\n        ref={lsArea}\n        testID="home-scroll"'],
  ['src/screens/client/home/RingsHomeScreen.tsx', '  const currentUser = useCurrentUser();\n', '  const currentUser = useCurrentUser();\n  const lsArea = React.useRef<ScrollView>(null);\n'],
  ['src/screens/client/home/RingsHomeScreen.tsx', '<TourTip id="home"', '<TourTip id="home" onOpen={() => lsArea.current?.scrollTo({ y: 0, animated: false })}'],
  ['src/screens/client/YouScreen.tsx', '<Screen edges={[]} testID="you-screen"', '<Screen edges={[]} testID="you-screen" scrollRef={lsArea}'],
  ['src/screens/client/YouScreen.tsx', '  const assignments = useMyWorkoutAssignments();\n', '  const assignments = useMyWorkoutAssignments();\n  const lsArea = React.useRef<any>(null);\n'],
  ['src/screens/client/YouScreen.tsx', '<TourTip id="you"', '<TourTip id="you" onOpen={() => lsArea.current?.scrollTo({ y: 0, animated: false })}'],
];

jest.setTimeout(20 * 60_000);
it('LS B1', () => {
  jestRun('attack', 'src/navigation/__tests__/lsAttack.nav.test.tsx');
  jestRun('head');
  for (const [file, from, to] of FIX) {
    const at = path.join(ROOT, file);
    const was = fs.readFileSync(at, 'utf8');
    if (was.split(from).length !== 2) process.stdout.write(`\u25cf NOT APPLIED ${from.slice(0, 60)}\n`);
    fs.writeFileSync(at, was.replace(from, () => to));
  }
  jestRun('with the page brought to its top');
});
