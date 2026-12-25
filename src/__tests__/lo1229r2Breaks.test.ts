/** Throwaway, never committed: each changed line is undone once, and the named suite must turn red. */
import { spawnSync } from 'child_process';
import { readFileSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';

const ROOT = join(__dirname, '..', '..');
const TAP = 'src/__tests__/crisisLineTapOnPhone.test.tsx';
const JOIN = 'src/components/coachless/JoinCoachState.tsx';
const SHEET = 'src/components/messaging/ReportMessageSheet.tsx';
const FORMER = 'src/components/community/FormerCoach.tsx';
const CALL = 'src/__tests__/crisisLineCall.test.tsx';
type Break = [name: string, file: string, from: string, to: string, suite: string];
const BREAKS: Break[] = [
  ['Roman: the page no longer measures the line', JOIN, '<View {...mark} style=', '<View style=', 'src/components/coachless/__tests__/crisisLineRoom.test.tsx'],
  ['Messages: the line grows past three times', 'src/screens/client/MessagesInboxScreen.tsx', '<Text maxFontSizeMultiplier={3} style={[s.small, { color: sc.textMuted }]}', '<Text style={[s.small, { color: sc.textMuted }]}', 'src/screens/client/__tests__/MessagesInboxScreen.goal935.test.tsx'],
];
const run = (suites: string[]): string[] => {
  const out = join(ROOT, 'zz-out.json');
  rmSync(out, { force: true });
  const env = { ...process.env, JEST_WORKER_ID: undefined } as unknown as NodeJS.ProcessEnv;
  spawnSync('npx', ['jest', '--ci', '--json', `--outputFile=${out}`, ...suites], { cwd: ROOT, env, encoding: 'utf8', maxBuffer: 1 << 28 });
  const got = JSON.parse(readFileSync(out, 'utf8')) as { numTotalTests: number; testResults: { message: string; assertionResults: { status: string; fullName: string }[] }[] };
  if (!got.numTotalTests) return [`NO TEST RAN ${got.testResults[0]?.message.slice(0, 300)}`];
  return got.testResults.flatMap((r) => r.assertionResults.filter((a) => a.status === 'failed').map((a) => a.fullName));
};
const report: string[] = [];
afterAll(() => { process.stderr.write(`\nBREAKS\n${report.join('\n')}\nEND BREAKS\n`); });
jest.setTimeout(400_000);
it('unbroken: every suite is green', () => { expect(run([...new Set(BREAKS.map((b) => b[4]))])).toEqual([]); });
it.each(BREAKS)('%s', (name, file, from, to, suite) => {
  const at = join(ROOT, file);
  const whole = readFileSync(at, 'utf8');
  expect(whole.split(from)).toHaveLength(2);
  writeFileSync(at, whole.replace(from, () => to));
  let red: string[] = [];
  try { red = run([suite]); } finally { writeFileSync(at, whole); }
  report.push(`LOBREAK ${name} | ${red.length} red | ${red.slice(0, 3).join(' // ') || 'NOTHING'}`);
  expect(red.length).toBeGreaterThan(0);
  expect(red[0]).not.toMatch(/^NO TEST RAN/);
});
