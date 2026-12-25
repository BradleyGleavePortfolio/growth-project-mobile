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
const AUTH = 'src/services/authActions.ts';
const AUTH_T = 'src/services/__tests__/authActions.onboardingDoneMark.profileCache.test.ts';
type Break = [name: string, file: string, from: string, to: string, run: string];
const BREAKS: Break[] = [
  ['a start goes by the copy alone', TS, 'tour.userId === userId && !tour.answered;', 'tour.userId === userId && !tour.known;', H],
  ['a tap on the row waits for the account', TS, "|| (!restart && waitsForTour(s.userId))", "|| waitsForTour(s.userId)", H],
  ['a tap before the saved tour is read waits for the account', TS, '(!pendingStart.restart && waitsForTour(userId))', 'waitsForTour(userId)', H],
  ['a waiting start goes before the answer', TS, 'if (!pendingStart || (!pendingStart.restart && waitsForTour(userId))) return;', 'if (!pendingStart) return;', H],
  ['a Skip of 0.5 is not told', TS, "    if (tutorial.status === 'paused') skipTour();\n", '', H],
  ['the end in 0.5 is not told', TS, "    if (tutorial.status === 'completed') markSeen('story');\n", '', H],
  ['every paused tour is told as a Skip', TS, 'tour.answered && tour.fresh', 'tour.answered', H],
  ['told before the account has answered', TS, 'tour.answered && tour.fresh', 'tour.fresh', H],
  ['told again after every answer', TS, '    useTourStore.setState({ fresh: false });\n', '', H],
  ['the tour of somebody else is told', TS, 'tour.userId === userId && tour.answered', 'tour.answered', H],
  ['the phone does not remember that it had no copy', S, ' else useTourStore.setState({ fresh: true });', '', H],
  ['an answer is not remembered', S, 'known: true, answered: true, unsent: left', 'known: true, unsent: left', H],
  ['the front asks nothing about an open tour', S, 'if (ask || !state().answered', 'if (!state().answered', H],
  ['the front asks nothing once there is a copy', S, 'if (ask || !state().answered', 'if (ask || !state().known', H],
  ['the host does not say that a tour is open', HOST, "void hydrateTour(userId, useTutorialStore.getState().tutorial.status === 'active');", 'void hydrateTour(userId);', H],
  ['the host asks at every return', HOST, "void hydrateTour(userId, useTutorialStore.getState().tutorial.status === 'active');", 'void hydrateTour(userId, true);', H],
  ['the host does not hear that the account answered', HOST, '[tourKnown, tourAnswered, tourSkipped]', '[tourKnown, tourSkipped]', H],
  ['the host does not hear of a Skip (LS N1 b)', HOST, '[tourKnown, tourAnswered, tourSkipped]', '[tourKnown, tourAnswered]', H],
  ['whose copy it was is not compared (LS N1 a)', S, 'if (state().userId !== userId || copyRead) return;', 'if (copyRead) return;', T],
  ['a deleted account: the store is emptied after its keys', AUTH, '  if (accountLeaving) useTourStore.setState(useTourStore.getInitialState(), true);\n', '', AUTH_T],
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
