/** LS on growth-project-mobile#1161: the red proof again and mutations of my own. Alone in its run: it writes product files. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';

const root = join(__dirname, '..', '..');
const YOU = 'src/screens/client/YouScreen.tsx';
const CAL = 'src/screens/client/calendar/CalendarWeekScreen.tsx';
const TIME = 'src/screens/client/timeline/TimelinePage.tsx';
const FIELD = 'src/screens/coach/brief/BriefField.tsx';
const BRIEF = 'src/screens/coach/brief/CoachBriefLightScreen.tsx';
const HOME = 'src/screens/coach/home-v11/CoachHomeV11.tsx';
const COMM = 'src/screens/community/CommunityHomeScreen.tsx';
const ALL = [YOU, CAL, TIME, FIELD, BRIEF, HOME, COMM];
const GREEN = ['src/__tests__/greenTopsBand.test.tsx'];
type Result = { failed: number; passed: number; names: string[] };
function jestRun(files: string[], name?: string): Result {
  const out = join(root, `ls-out-${Date.now()}.json`);
  spawnSync('npx', ['jest', '--ci', '--runInBand', '--forceExit', '--json', `--outputFile=${out}`, ...(name ? ['-t', name] : []), ...files], { cwd: root, encoding: 'utf8', env: { ...process.env, JEST_WORKER_ID: undefined as unknown as string }, maxBuffer: 1e9 });
  const r = JSON.parse(readFileSync(out, 'utf8'));
  const names = r.testResults.flatMap((f: { message: string; assertionResults: { status: string; fullName: string }[] }) => (f.assertionResults.length ? f.assertionResults.filter((a) => a.status === 'failed').map((a) => a.fullName) : [`SUITE: ${f.message.slice(0, 300)}`]));
  return { failed: r.numFailedTests, passed: r.numPassedTests, names };
}
const keep = Object.fromEntries(ALL.map((f) => [f, readFileSync(join(root, f), 'utf8')]));
const back = () => ALL.forEach((f) => writeFileSync(join(root, f), keep[f]));
afterEach(back);
const say = (label: string, r: Result) => process.stderr.write(`LSRESULT ${label}: ${r.failed} red, ${r.passed} green\n${r.names.map((n) => `LSRED   ${n}`).join('\n')}\n`);

it.skip('red proof: the seven product files of main under the same tests', () => {
  ALL.forEach((f) => writeFileSync(join(root, f), readFileSync(join(root, 'ls-base', `${f.split('/').pop()}.txt`), 'utf8')));
  const r = jestRun(GREEN);
  say('red proof (main)', r);
  const mine = jestRun(['src/__tests__/ls1161r1.attack.test.tsx'], 'payment lock|paid package|opened and closed');
  say('my C and D cases on main', mine);
  expect(r.failed).toBeGreaterThan(30);
}, 600000);

const M: [string, string, string, string][] = [
  ['M1 You takes the band green, not the masthead green', YOU, 'useStatusBarBand(sc.surface.masthead);', 'useStatusBarBand(sc.surface.forestBand);'],
  ['M2 You: the piece above the top is cream', YOU, "height: 1000, backgroundColor: sc.surface.masthead }", "height: 1000, backgroundColor: sc.bgPrimary }"],
  ['M3 You: a gap between the piece and the top', YOU, 'top: -1000, height: 1000', 'top: -1000, height: 960'],
  ['M4 You: Android stays dark after the sheet', YOU, 'onClose={() => showCodeSheet(false)}', 'onClose={() => setSheetOpen(false)}'],
  ['M5 Calendar takes the band green', CAL, 'useStatusBarBand(useTheme().semanticColors.surface.masthead);', 'useStatusBarBand(useTheme().semanticColors.surface.forestBand);'],
  ['M6 Timeline asks only once it has loaded', TIME, '<MastheadBand color={sc.surface.masthead} />', "{feed.status === 'ready' ? <MastheadBand color={sc.surface.masthead} /> : null}"],
  ['M7 coach Home asks only once it has loaded', HOME, 'useStatusBarBandWhile(forestPop.deep, focused);', 'useStatusBarBandWhile(forestPop.deep, focused && !!data.overview);'],
  ['M8 the brief takes the very first colour of its field', FIELD, 'export const FIELD_TOP = ROOM[1][1];', 'export const FIELD_TOP = ROOM[0][1];'],
  ['M9 Community home asks also when it is behind', COMM, 'useStatusBarBandWhile(fp.deep, useIsFocused());', 'useStatusBarBandWhile(fp.deep, useIsFocused() || true);'],
  ['M10 Community home takes the lighter forest', COMM, 'useStatusBarBandWhile(fp.deep, useIsFocused());', 'useStatusBarBandWhile(fp.forest, useIsFocused());'],
];
it.each(M)('%s', (label, file, from, to) => {
  expect(keep[file].split(from)).toHaveLength(2);
  writeFileSync(join(root, file), keep[file].replace(from, to));
  const r = jestRun(GREEN);
  say(label, r);
  expect(r.failed).toBeGreaterThan(0);
}, 300000);
