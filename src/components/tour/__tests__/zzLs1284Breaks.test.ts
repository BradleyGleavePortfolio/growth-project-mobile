/** LS seat: each condition undone once; a named case must turn red. Never on the job's branch. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
jest.setTimeout(1500000);
const HOST = 'src/components/tour/TourHost.tsx', STORY = 'src/components/tour/TourStory.tsx', STORE = 'src/tour/tourStore.ts';
const T = 'src/components/tour/__tests__/tourStory.test.tsx', H = 'src/components/tour/__tests__/tourHost.test.tsx', TIP = 'src/components/tour/__tests__/tourTip.test.tsx';
const N = 'src/navigation/__tests__/tourTips.nav.test.tsx', L = 'src/tour/__tests__/tourLeaving.test.tsx', KEEP = 'src/tour/__tests__/tourStore.test.ts';
const PUSH = 'src/components/home/__tests__/PushPermissionCard.test.tsx', GATE = 'src/lib/__tests__/packagePromptGate.test.ts';
const FAST = '-t=^(?!on a phone)';
const LIST: [string, string, string, string, string[]][] = [
  ['first fix 1, Food: the tip in the first frame', 'src/screens/client/LogScreen.tsx', '{currentUser ? <TourTip id="food" page={pageArea} style={{ marginBottom: 20 }} /> : null}', '<TourTip id="food" page={pageArea} style={{ marginBottom: 20 }} />', [N, '-t=a tip opens in view']],
  ['first fix 2, Train: the tip under the missed-day card', 'src/screens/client/train/TrainToday.tsx', "      {tip}\n      {rest.state === 'ready' ? <MissedDayCard rows={rest.rows} today={rest.today} reading={reading} wait={wait} userId={userId} /> : null}", "      {rest.state === 'ready' ? <MissedDayCard rows={rest.rows} today={rest.today} reading={reading} wait={wait} userId={userId} /> : null}\n      {tip}", [N, '-t=a tip opens in view']],
  ['first fix 3, sign-out: the tips are read in again', HOST, 'if (begun.current === userId && useTourStore.getState().userId !== userId) return;', '', [L]],
  ['first fix 3, sign-out: the old tour is read in again', 'src/components/tutorial/TutorialHost.tsx', 'user?.id && (held.current !== user.id || useTutorialStore.getState().userId === user.id)', 'user?.id', [L]],
  ['b: they come at any time', HOST, 'Date.now() - opened <= STORY_WAIT_MS', 'opened > 0', [T, FAST]],
  ['c: Start says Next', STORY, "last ? 'Start' : 'Next'", "'Next'", [T, FAST]],
  ['c: Skip tips does nothing', HOST, 'onSkip={skipTour}', 'onSkip={() => undefined}', [T, FAST]],
  ['c: Start does nothing', HOST, 'onDone={() => markSeen(STORY)}', 'onDone={() => undefined}', [T, FAST]],
  ['c: the second quick tap counts', STORY, 'if (resting.current) return;', '', [T, FAST]],
  ['e: a tip beside the pages', 'src/components/tour/TourTip.tsx', 'if (storyDue(s)) return null;', '', [N, '-t=the three pages']],
  ['e: the question does not look again after the pages', 'src/components/home/PushPermissionCard.tsx', '[userId, tourBusy]', '[userId]', [PUSH]],
  ['e: the start sheet with no copy yet', STORE, 'return !copy || storyDue({ known: true, ...copy });', 'return !!copy && storyDue({ known: true, ...copy });', [GATE]],
  ['f: gone once the account has confirmed the restart', HOST, 'was || again || Date', 'again || Date', [T, H, N, '-t=Show the tips again']],
  ['g: the page is no modal to a screen reader', STORY, ' accessibilityViewIsModal', '', [T, FAST]],
  ['g: the count is read as drawn', STORY, 'accessibilityLabel={`Page ${count}`}', 'accessibilityLabel={count}', [T, FAST]],
  ['h: no fade', STORY, 'reduced ? 1 : 0', '1', [T, FAST]],
  ['a tour of 0.5 that was skipped: pages before that is told', HOST, ' && !s.fresh', '', [H, T, FAST]],
  ['the pages of somebody else', HOST, '!!userId && s.userId === userId && ', '', [H, T, FAST]],
  ['the start sheet waits with the tour switched off', 'src/lib/packagePromptGate.ts', 'featureFlags.clientTutorial && ', '', [GATE, 'src/__tests__/rootNavigatorForegroundBanner.test.tsx']],
];
function run(args: string[]): string {
  const env = { ...process.env }; delete env.JEST_WORKER_ID;
  const out = spawnSync(process.execPath, ['node_modules/jest/bin/jest.js', ...args, '--ci'], { encoding: 'utf8', env, timeout: 300000, maxBuffer: 1 << 28 });
  return `${out.stdout}${out.stderr}`.replace(/\x1b\[[0-9;]*m/g, '');
}
function reds(args: string[]): string[] {
  const text = run([...args, '--silent']);
  if (!/^Tests: .*(passed|failed)/m.test(text)) return [`NO RESULT ${text.slice(-600)}`];
  return [...new Set([...text.matchAll(/^\s+● (.+)$/gm)].map((m) => m[1]).filter((n) => / › /.test(n)))];
}
it('LS: every break is caught', () => {
  const out: string[] = []; const free: string[] = [];
  const began = Date.now();
  for (const [name, file, from, to, suites] of LIST) {
    if (Date.now() - began > 15.5 * 60000) { free.push(`${name}: NOT RUN, no time left`); continue; }
    const was = readFileSync(file, 'utf8');
    if (was.split(from).length !== 2) { free.push(`${name}: found ${was.split(from).length - 1} times`); continue; }
    writeFileSync(file, was.replace(from, () => to));
    const red = reds(suites);
    writeFileSync(file, was);
    (red.length && !red[0].startsWith('NO RESULT') ? out : free).push(`${name} -> ${red.length} red: ${red[0] ?? 'NOTHING'}`);
  }
  throw new Error(`BREAKS ${out.length} of ${LIST.length} caught in ${Math.round((Date.now() - began) / 1000)} s\n${out.map((l) => `  ● ${l}`).join('\n')}\nFREE\n${free.map((l) => `  ● FREE ${l}`).join('\n')}`);
});
