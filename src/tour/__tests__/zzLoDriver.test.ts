/** LO lens: my own cases first, then each point undone once. Only on a throwaway branch. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
jest.setTimeout(2400000);
const HOST = 'src/components/tour/TourHost.tsx', STORY = 'src/components/tour/TourStory.tsx';
const T = 'src/components/tour/__tests__/tourStory.test.tsx', NAV = 'src/navigation/__tests__/tourTips.nav.test.tsx', LEAVE = 'src/tour/__tests__/tourLeaving.test.tsx', GATE = 'src/lib/__tests__/packagePromptGate.test.ts';
const CARD = '{rest.state === \'ready\' ? <MissedDayCard rows={rest.rows} today={rest.today} reading={reading} wait={wait} userId={userId} /> : null}';
const LIST: [string, string, string, string, string, string][] = [
  ['fix 1 Food: tip drawn before the account is known', 'src/screens/client/LogScreen.tsx', '{currentUser ? <TourTip id="food" page={pageArea} style={{ marginBottom: 20 }} /> : null}', '<TourTip id="food" page={pageArea} style={{ marginBottom: 20 }} />', NAV, 'a tip opens in view'],
  ['fix 2 Train: tip under the missed-day card', 'src/screens/client/train/TrainToday.tsx', `{tip}\n      ${CARD}`, `${CARD}\n      {tip}`, NAV, 'a tip opens in view'],
  ['fix 3 host fills itself during a sign-out', HOST, 'if (begun.current === userId && useTourStore.getState().userId !== userId) return;', '', LEAVE, 'the tips'],
  ['fix 3 old tour fills itself during a sign-out', 'src/components/tutorial/TutorialHost.tsx', '(held.current !== user.id || useTutorialStore.getState().userId === user.id)', 'true', LEAVE, 'the old tour'],
  ['a always the first page', STORY, 'page={pages[at]}', 'page={pages[0]}', T, 'first opening'],
  ['a the face is small', STORY, 'RomanAvatar size={72}', 'RomanAvatar size={40}', T, 'what stands|on a phone 375'],
  ['b waits 6 seconds', HOST, 'Date.now() - opened <= STORY_WAIT_MS', 'Date.now() - opened <= 6000', T, 'an answer 5 seconds'],
  ['b nothing waits for the account', HOST, '(s.answered || s.unsent.restart)', 'true', T, 'no answer'],
  ['c Skip tips only reads the pages', HOST, 'onSkip={skipTour}', 'onSkip={() => markSeen(STORY)}', T, 'Skip after 0'],
  ['c no rest', STORY, 'const REST_MS = 400;', 'const REST_MS = 0;', T, 'two quick taps'],
  ['d a Back', STORY, '<PrimaryButton label={last', '{at > 0 ? <TextLink label="Back" tone="onForest" onPress={() => setAt(at - 1)} /> : null}<PrimaryButton label={last', T, 'nothing else can be pressed'],
  ['e a tip behind the pages', 'src/components/tour/TourTip.tsx', 'if (storyDue(s)) return null;', '', NAV, 'the three pages at the first opening'],
  ['e the question does not wait', 'src/components/home/PushPermissionCard.tsx', 'storyDue(s) || ', '', T, 'the question for notifications'],
  ['e the start sheet saves its key', 'src/lib/packagePromptGate.ts', '(await storyDueAtStart(userId))) return false;', '(await storyDueAtStart(userId))) { await prefsStorage.set(key, new Date(now).toISOString()); return false; }', GATE, 'the three pages'],
  ['f Show again does not bring them', HOST, '(was || again ||', '(was ||', T, 'Show the tips again'],
  ['g not modal', STORY, ' accessibilityViewIsModal', '', T, 'a screen reader'],
  ['g the count is not spoken as a page', STORY, ' accessibilityLabel={`Page ${count}`}', '', T, 'first opening'],
  ['h slow fade', STORY, 'duration: STORY_FADE_MS', 'duration: 900', T, 'each page fades'],
  ['i words do not give way', STORY, 'words: { flex: 1 }', 'words: { flexShrink: 0 }', T, '320 by 568'],
  ['the strip', 'src/components/StatusBarBand.tsx', '(owners.find((o) => o.over) ?? owners[owners.length - 1])', 'owners[owners.length - 1]', T, 'the strip'],
];
function jestRun(suites: string[], more: string[] = []): string {
  const env = { ...process.env }; delete env.JEST_WORKER_ID;
  const run = spawnSync(process.execPath, ['node_modules/jest/bin/jest.js', ...suites, '--ci', '--silent', ...more], { encoding: 'utf8', env, timeout: 300000, maxBuffer: 1 << 28 });
  return `${run.stdout}${run.stderr}`;
}
const reds = (text: string) => (/^Tests: .*(passed|failed)/m.test(text)
  ? [...new Set([...text.matchAll(/^\s+● (.+)$/gm)].map((m) => m[1]).filter((n) => / › /.test(n)))] : [`NO RESULT ${text.slice(-500)}`]);
it('LO', () => {
  const lines: string[] = [];
  const began = Date.now();
  const mine = jestRun(['src/components/tour/__tests__/zzLoStory.test.tsx', 'src/navigation/__tests__/zzLoNav.test.tsx'], ['--verbose']);
  process.stderr.write(`MINE-BEGIN\n${mine}\nMINE-END\n`);
  lines.push(...[...mine.matchAll(/^\s+([✓✕○]) (.+)$/gm)].map((m) => `MINE ${m[1] === '✓' ? 'green' : m[1] === '✕' ? 'RED' : 'left out'} ${m[2]}`));
  lines.push(`MINE count ${/^Tests: .*$/m.exec(mine)?.[0] ?? 'NO RESULT'}`);
  for (const [name, file, from, to, suite, only] of LIST) {
    if (Date.now() - began > 17 * 60000) { lines.push(`FREE ${name}: NOT RUN, no time left`); continue; }
    const was = readFileSync(file, 'utf8');
    if (was.split(from).length !== 2) { lines.push(`FREE ${name}: found ${was.split(from).length - 1} times`); continue; }
    writeFileSync(file, was.replace(from, () => to));
    const red = reds(jestRun([suite], [`-t=${only}`]));
    writeFileSync(file, was);
    lines.push(`${red.length && !red[0].startsWith('NO RESULT') ? 'CAUGHT' : 'FREE'} ${name} -> ${red.length} red: ${red[0] ?? 'NOTHING'}`);
  }
  throw new Error(`LO RESULT\n${lines.map((l) => `  ● ${l}`).join('\n')}`);
});
