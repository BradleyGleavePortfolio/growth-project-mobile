/** Each condition of the change undone once; a case must turn red. Never on the job's branch. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
jest.setTimeout(2400000);
const HOST = 'src/components/tour/TourHost.tsx', STORY = 'src/components/tour/TourStory.tsx', STORE = 'src/tour/tourStore.ts';
const T = 'src/components/tour/__tests__/tourStory.test.tsx', H = 'src/components/tour/__tests__/tourHost.test.tsx', TIP = 'src/components/tour/__tests__/tourTip.test.tsx';
const PUSH = 'src/components/home/__tests__/PushPermissionCard.test.tsx', GATE = 'src/lib/__tests__/packagePromptGate.test.ts';
const LIST: [string, string, string, string, string][] = [
  ['storyDue forgets Skip', STORE, 'known && !skipped && !seen.includes(STORY)', 'known && !seen.includes(STORY)', T],
  ['storyDue forgets known', STORE, 'known && !skipped && !seen.includes(STORY)', '!skipped && !seen.includes(STORY)', PUSH],
  ['no copy counts as over', STORE, '!copy || storyDue', '!!copy && storyDue', GATE],
  ['a copy alone brings the pages', HOST, '(s.answered || s.unsent.restart)', 's.known', T],
  ['no limit of 3 seconds', HOST, 'Date.now() - opened <= STORY_WAIT_MS', 'true', T],
  ['never after the opening', HOST, 'was || again || Date.now()', 'was || Date.now()', T],
  ['the host forgets the pages when it asks again', HOST, 'storyDue(s) || (s.known', '(s.known', H],
  ['the tabs stay in reach of a screen reader', HOST, 'accessibilityElementsHidden={story} importantForAccessibility={story ?', 'accessibilityElementsHidden={false} importantForAccessibility={false ?', T],
  ['Start says nothing to the account', HOST, 'onDone={() => markSeen(STORY)}', 'onDone={() => undefined}', T],
  ['a page takes a tap at once', STORY, 'if (resting.current) return;', '', T],
  ['only the first page rests', STORY, '  }, [at]);', '  }, []);', T],
  ['the keyboard stays up', STORY, 'Keyboard.dismiss();', '', T],
  ['the title gets no focus', STORY, "AccessibilityInfo.sendAccessibilityEvent(title.current, 'focus')", 'undefined', T],
  ['the page is not made anew', STORY, 'key={at} page', 'page', T],
  ['Reduce Motion is not asked', STORY, 'reduced={reduced}', 'reduced={false}', T],
  ['the dots speak', STORY, 'style={styles.dots} {...SILENT}', 'style={styles.dots}', T],
  ['the sentence is wider than 330', STORY, 'maxWidth: 330', 'maxWidth: 400', T],
  ['the words do not give way to the foot', STORY, 'words: { flex: 1 }', 'words: { flexGrow: 1, flexShrink: 0 }', T],
  ['the strip goes to the page behind', STORY, 'sc.surface.forestBand, true, true)', 'sc.surface.forestBand, true)', T],
  ['the band has no page over the others', 'src/components/StatusBarBand.tsx', 'owners.find((o) => o.over) ?? ', '', T],
  ['a tip beside the pages', 'src/components/tour/TourTip.tsx', 'if (storyDue(s)) return null;', '', TIP],
  ['the question for notifications does not wait for the pages', 'src/components/home/PushPermissionCard.tsx', 'storyDue(s) || ', '', PUSH],
  ['it does not wait for the account', 'src/components/home/PushPermissionCard.tsx', ' || (!!s.userId && !s.known)', '', PUSH],
  ['the package sheet does not wait', 'src/lib/packagePromptGate.ts', 'if (featureFlags.clientTutorial && (await storyDueAtStart(userId))) return false;', '', GATE],
  ['"Ask me" while the chat is off', 'src/tour/tourTips.ts', "featureFlags.romanChat ? chat : 'I show you around.'", 'chat', T],
];
/** The names of the red cases; 'NO RESULT' when the run itself did not come to an end with a count. */
function reds(suites: string[], more: string[] = []): string[] {
  const env = { ...process.env }; delete env.JEST_WORKER_ID;
  const run = spawnSync(process.execPath, ['node_modules/jest/bin/jest.js', ...suites, '--ci', '--silent', ...more], { encoding: 'utf8', env, timeout: 240000, maxBuffer: 1 << 28 });
  const text = `${run.stdout}${run.stderr}`;
  if (!/^Tests: .*(passed|failed)/m.test(text)) return [`NO RESULT ${text.slice(-600)}`];
  return [...new Set([...text.matchAll(/^\s+● (.+)$/gm)].map((m) => m[1]).filter((n) => / › /.test(n)))];
}
it('every break is caught', () => {
  const out: string[] = []; const free: string[] = [];
  const began = Date.now();
  const clean = reds([T, H, TIP, PUSH, GATE, 'src/screens/client/__tests__/RingsHomeTour.test.tsx']);
  out.push(`(unbroken: ${clean.length} red ${clean.join(' | ')})`);
  for (const [name, file, from, to, suite] of LIST) {
    if (Date.now() - began > 17 * 60000) { free.push(`${name}: NOT RUN, no time left`); continue; }
    const was = readFileSync(file, 'utf8');
    if (was.split(from).length !== 2) { free.push(`${name}: found ${was.split(from).length - 1} times`); continue; }
    writeFileSync(file, was.replace(from, () => to));
    const red = reds([suite], suite === T ? [/330|give way/.test(name) ? '-t=^on a phone' : '-t=^(?!on a phone)'] : []);
    writeFileSync(file, was);
    (red.length && !red[0].startsWith('NO RESULT') ? out : free).push(`${name} -> ${red.length} red: ${red[0] ?? 'NOTHING'}`);
  }
  throw new Error(`BREAKS ${out.length - 1} of ${LIST.length} caught\n${out.map((l) => `  ● ${l}`).join('\n')}\nFREE\n${free.map((l) => `  ● FREE ${l}`).join('\n')}`);
});
