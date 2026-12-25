/** LS round 3, throwaway, never merged: the lines of the round undone one at a time; which of my own cases turn red. */
import { execSync, spawn } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

jest.setTimeout(1_200_000);
const ROOT = path.resolve(__dirname, '..', '..', '..');
const HOST = 'src/components/tutorial/TutorialHost.tsx';
const AUTH = 'src/services/authActions.ts';
const ONE = '    useTutorialStore.setState(useTutorialStore.getInitialState(), true);\n';
const TWO = '    useTourStore.setState(useTourStore.getInitialState(), true);\n';
const BREAKS: Array<[string, string, string, string]> = [
  ['saved tour not emptied', AUTH, ONE + TWO, TWO],
  ['account memory not emptied', AUTH, ONE + TWO, ONE],
  ['neither emptied', AUTH, ONE + TWO, ''],
  ['front asks for whoever is gone', HOST, ' && now.userId === userId', ''],
  ['the two lines the other way round', AUTH, ONE + TWO, TWO + ONE],
];
async function run([name, file, from, to]: [string, string, string, string]): Promise<string> {
  const at = fs.mkdtempSync(path.join(os.tmpdir(), 'ls3-'));
  execSync(`tar -C "${ROOT}" --exclude=./node_modules --exclude=./.git -cf - . | tar -C "${at}" -xf -`);
  fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(at, 'node_modules'));
  const text = fs.readFileSync(path.join(at, file), 'utf8');
  if (text.split(from).length !== 2) return `${name}: RIG found ${text.split(from).length - 1} times`;
  fs.writeFileSync(path.join(at, file), text.replace(from, () => to));
  const out = path.join(at, 'out.json');
  const env = { ...process.env, LS3_N: '40' } as Record<string, string | undefined>;
  delete env.JEST_WORKER_ID;
  let said = '';
  await new Promise<void>((done) => {
    const p = spawn(process.execPath, [path.join(ROOT, 'node_modules/jest/bin/jest.js'), '--ci', '-w', '1', '--forceExit', '--json', `--outputFile=${out}`, 'src/tour/__tests__/ls3Walk.test.tsx'], { cwd: at, env: env as NodeJS.ProcessEnv });
    p.stdout.on('data', () => undefined);
    p.stderr.on('data', (d: Buffer) => { said += String(d); });
    p.on('close', () => done());
  });
  let line: string;
  try {
    const result = JSON.parse(fs.readFileSync(out, 'utf8')) as { numTotalTests: number; testResults: { message: string; assertionResults: { status: string; fullName: string }[] }[] };
    const red = result.testResults.flatMap((t) => t.assertionResults.filter((a) => a.status === 'failed').map((a) => a.fullName));
    line = `${name}: ${red.length} red of ${result.numTotalTests}\n${red.map((x) => `      - ${x}`).join('\n')}`;
  } catch {
    line = `${name}: NO RESULT ${said.slice(-400)}`;
  }
  fs.rmSync(at, { recursive: true, force: true });
  return line;
}
it('each undone alone', async () => {
  const lines: string[] = [];
  const todo = [...BREAKS];
  await Promise.all([0, 1, 2].map(async () => {
    for (let b = todo.shift(); b; b = todo.shift()) {
      const line = await run(b).catch((e: Error) => `${b![0]}: RIG ${e.message}`);
      lines.push(line);
      process.stderr.write(`BREAK| ${line.replace(/\n/g, '\nBREAK| ')}\n`);
    }
  }));
  expect(lines).toHaveLength(BREAKS.length);
});
