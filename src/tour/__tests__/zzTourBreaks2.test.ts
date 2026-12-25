/** TOUR-KEEP-M, throwaway, never merged: each part of the change undone alone; the named case that turns red is printed. */
import { execSync, spawn } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

jest.setTimeout(1_300_000);
const ROOT = path.resolve(__dirname, '..', '..', '..');
const HOST = 'src/components/tutorial/TutorialHost.tsx';
const AUTH = 'src/services/authActions.ts';
const AUTH_T = 'src/services/__tests__/authActions.onboardingDoneMark.profileCache.test.ts';
type Break = [name: string, file: string, from: string, to: string, run: string];
const L = 'src/tour/__tests__/tourLeaving.test.tsx';
const BREAKS: Break[] = [
  ['the saved tour of a leaving account is not emptied', AUTH, '    useTutorialStore.setState(useTutorialStore.getInitialState(), true);\n    useTourStore', '    useTourStore', L],
  ['what the account remembers is not emptied', AUTH, '    useTourStore.setState(useTourStore.getInitialState(), true);\n  }\n', '  }\n', AUTH_T],
  ['the front asks for a person who is gone', HOST, " && now.userId === userId", '', L],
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
