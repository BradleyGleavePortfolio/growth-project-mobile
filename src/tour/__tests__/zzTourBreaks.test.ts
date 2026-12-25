/** TOUR-KEEP-M, throwaway, never merged: each part of the change undone alone; the named case that turns red is printed. */
import { execSync, spawn } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

jest.setTimeout(1_300_000);
const ROOT = path.resolve(__dirname, '..', '..', '..');
const T = 'src/tour/__tests__/tourStore.test.ts';
const H = 'src/tour/__tests__/tourSkipped.test.tsx';
const S = 'src/tour/tourStore.ts';
const TS = 'src/tutorial/tutorialStore.ts';
const HOST = 'src/components/tutorial/TutorialHost.tsx';
const GATE = 'src/lib/packagePromptGate.ts';
const GATE_T = 'src/lib/__tests__/packagePromptGate.test.ts';
const AUTH = 'src/services/authActions.ts';
const AUTH_T = 'src/services/__tests__/authActions.onboardingDoneMark.profileCache.test.ts';
const RINGS_T = 'src/screens/client/__tests__/RingsHomeTour.test.tsx';
type Break = [name: string, file: string, from: string, to: string, run: string];
const BREAKS: Break[] = [
  ['a copy that is no copy is taken for one', S, "if (typeof copy?.skipped !== 'boolean') return null;", 'if (!copy) return null;', T],
  ['a number among the ids is kept', S, "v.filter((id): id is string => typeof id === 'string')", '(v as string[])', T],
  ['a restart does not empty the view', S, 'withUnsent = (t: Tour, u: Unsent): Tour => (u.restart', 'withUnsent = (t: Tour, u: Unsent): Tour => (u.restart && !t.skipped', T],
  ['a copy is written before anybody knows', S, 'if (!userId || !known || !copyRead) return;', 'if (!userId || !copyRead) return;', T],
  ['an answer without sense counts as an older server', S, 'seen: texts(tour.seen) } : null;', "seen: texts(tour.seen) } : 'older';", T],
  ['a page of html counts as an older server', S, "  if (typeof data !== 'object') return null;\n", '', T],
  ['a 200 of an older server counts as sent', S, 'const left = !held ? unsent', "const left = tour === 'older' ? { restart: false, skipped: false, seen: [] } : !held ? unsent", T],
  ['a restart during a request is forgotten', S, "tour === 'older' || restarted ? null : tour", "tour === 'older' ? null : tour", T],
  ['a skip counts as sent whatever the answer holds', S, 'skipped: unsent.skipped && !held.skipped', 'skipped: false', T],
  ['ids count as sent whatever the answer holds', S, 'unsent.seen.filter((id) => !held.seen.includes(id))', '[]', T],
  ['an answer of an earlier sign-in is taken', S, 'if (flight !== mine || state().userId !== userId) return;', 'if (state().userId !== userId) return;', T],
  ['an answer that finds nobody is taken', S, 'if (flight !== mine || state().userId !== userId) return;', 'if (flight !== mine) return;', T],
  ['two requests at once', S, 'if (!userId || !copyRead || flight) return;', 'if (!userId || !copyRead) return;', T],
  ['a change during a request is not sent after it', S, '  if (again) void sync();\n', '', T],
  ['a failure is tried in a loop', S, '  if (again) void sync();\n', '  if (again) void sync(); else if (!tour) setTimeout(() => void sync(), 0);\n', T],
  ['no second attempt at the front', S, "if (!state().known || isOpen(state().unsent)) await sync();", 'if (!state().known) await sync();', T],
  ['asked and sent before the copy is read', S, 'if (!userId || !copyRead || flight) return;', 'if (!userId || flight) return;', T],
  ['what was tapped during the read of the copy is dropped', S, 'seen: union(copy.unsent.seen, tapped.seen) }', 'seen: copy.unsent.seen }', T],
  ['a skip does not make it known', S, 'skipped: true }, true);', 'skipped: true });', T],
  ['a restart does not make it known', S, 'change({ restart: true, skipped: false, seen: [] }, true);', 'change({ restart: true, skipped: false, seen: [] });', T],
  ['a restart is not in the request', S, '...(sent.restart && { restart: true }), ', '', T],
  ['no start waits for the account', TS, 'tour.userId === userId && !tour.known', 'tour.userId === userId && !tour.known && tour.skipped', H],
  ['a start starts a skipped tour', TS, '(tour.skipped || (s.tutorial', '(false || (s.tutorial', H],
  ['a tour seen elsewhere starts by itself', TS, "s.tutorial.status === 'not_started' && tour.seen.includes('story')", 'false', H],
  ['a skipped tour can be resumed', TS, "action.type === 'RESUME' || (action.type === 'START' && !restart)", "action.type === 'START' && !restart", H],
  ['the end of the tour is not told', TS, "  if (next.status === 'completed') markSeen('story');\n", '', H],
  ['a tour open here goes on after a skip elsewhere', TS, "tour.skipped && tutorial.status === 'active'", "tour.skipped && tutorial.status === 'completed'", H],
  ['the line of before stays on the card after a restart', TS, "action.type === 'PAUSE' || restart ? null : s.notice", "action.type === 'PAUSE' ? null : s.notice", 'src/tutorial/__tests__/tutorialTruth.test.tsx'],
  ['the host does not ask', HOST, '    void hydrateTour(userId); // before', '    // before', H],
  ['the host does not try again at the front', HOST, "if (state === 'active') void hydrateTour(userId);", '', H],
  ['the host lets no waiting start go', HOST, 'if (tourKnown) settleTour();', '', H],
  ['the host asks the setup questions for a tour that is over', HOST, "|| !tourUserId || over) return;", "|| !tourUserId) return;", H],
  ['Skip tips is only a pause', 'src/components/tutorial/TutorialOverlay.tsx', '                skipTour(); // first, so the phone writes it before the place in the tour\n', '', H],
  ['the row in Settings does not tell the account', 'src/screens/client/settings/ClientTutorialSetting.tsx', '    restartTour();\n', '', H],
  ['on the rings Home the coach step stays though the chat is closed', 'src/components/home/HomeHeaderActions.tsx', 'useTourLeavesClosedChat(rings && hasCoach && coachChat.closed);', 'useTourLeavesClosedChat(false);', RINGS_T],
  ['the push card comes while a start waits', 'src/components/home/PushPermissionCard.tsx', ' || !!s.pendingStart', '', 'src/components/home/__tests__/PushPermissionCard.test.tsx'],
  ['the start sheet waits for a tour skipped elsewhere', GATE, "  if (tour?.skipped) return 'completed';\n", '', GATE_T],
  ['the start sheet waits for a tour seen elsewhere', GATE, "  if (saved === 'not_started' && tour?.seen.includes('story')) return 'completed';\n", '', GATE_T],
  ['the start sheet comes over a tour that runs', GATE, "if (tour?.skipped) return 'completed';", "if (tour?.skipped || tour?.seen.includes('story')) return 'completed';", GATE_T],
  ['a deleted account leaves its copy', AUTH, ', tourCopyKey(userId),', ',', AUTH_T],
  ['a sign-out leaves the store', AUTH, "['tourStore', () => useTourStore.setState(useTourStore.getInitialState(), true)],", "['tourStore', () => undefined],", AUTH_T],
];
async function run([name, file, from, to, test]: Break): Promise<string> {
  const at = fs.mkdtempSync(path.join(os.tmpdir(), 'tourkeep-'));
  execSync(`tar -C "${ROOT}" --exclude=./node_modules --exclude=./.git -cf - . | tar -C "${at}" -xf -`);
  fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(at, 'node_modules'));
  const text = fs.readFileSync(path.join(at, file), 'utf8');
  if (text.split(from).length !== 2) return `${name}: RIG found ${text.split(from).length - 1} times`;
  fs.writeFileSync(path.join(at, file), text.replace(from, () => to));
  const out = path.join(at, 'out.json');
  const env = { ...process.env } as Record<string, string | undefined>;
  delete env.JEST_WORKER_ID;
  let said = '';
  await new Promise<void>((done) => {
    const p = spawn(process.execPath, [path.join(ROOT, 'node_modules/jest/bin/jest.js'), '--ci', '-w', '1', '--forceExit', '--json', `--outputFile=${out}`, test], { cwd: at, env: env as NodeJS.ProcessEnv });
    p.stdout.on('data', () => undefined);
    p.stderr.on('data', (d: Buffer) => { said += String(d); });
    p.on('close', () => done());
  });
  let line: string;
  try {
    const result = JSON.parse(fs.readFileSync(out, 'utf8')) as { numTotalTests: number; testResults: { message: string; assertionResults: { status: string; fullName: string }[] }[] };
    const red = result.testResults.flatMap((t) => t.assertionResults.filter((a) => a.status === 'failed').map((a) => a.fullName));
    const broke = result.testResults.filter((t) => t.assertionResults.length === 0).map((t) => `DID NOT RUN ${t.message.slice(0, 200)}`);
    line = `${name}: ${red.length} red of ${result.numTotalTests}\n${[...broke, ...red].map((r) => `      - ${r}`).join('\n')}`;
  } catch {
    line = `${name}: NO RESULT ${said.slice(-400)}`;
  }
  fs.rmSync(at, { recursive: true, force: true });
  return line;
}

it('each part undone alone turns a named case red', async () => {
  const lines: string[] = [];
  const todo = [...BREAKS];
  await Promise.all([0, 1, 2, 3].map(async () => {
    for (let b = todo.shift(); b; b = todo.shift()) {
      const line = await run(b).catch((e: Error) => `${b![0]}: RIG ${e.message}`);
      lines.push(line);
      process.stderr.write(`BREAK| ${line.replace(/\n/g, '\nBREAK| ')}\n`);
    }
  }));
  expect(lines).toHaveLength(BREAKS.length);
  expect(lines.filter((l) => /: 0 red of |NO RESULT|RIG|DID NOT RUN/.test(l))).toEqual([]);
});
