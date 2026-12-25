/**
 * LS seat, growth-project-mobile#1236 round 1. Never merge. Each limit undone alone, and each file as on main, in a copy
 * of the repository of its own; the builder's four suites run there. The names of the red cases are printed.
 */
import { spawn, execSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

jest.setTimeout(1_300_000);
const ROOT = path.resolve(__dirname, '..', '..');
type Edit = [file: string, from: string, to: string];
type Break = { name: string; main?: string[]; edits?: Edit[]; run: string[] };
const Q = 'src/services/queryClient.ts';
const G = 'src/services/PersistedQueryCacheGate.tsx';
const R = 'src/navigation/RootNavigator.tsx';
const D = 'src/offline/database.ts';
const TWO = 'src/__tests__/LSAO2.two.app.test.tsx';
const LEAVE = 'src/__tests__/LSAO2.leave.app.test.tsx';
const A = 'src/services/authActions.ts';
const BREAKS: Break[] = [
  { name: 'C1 the clear is passed over', edits: [[G, 'if (memoryDirtyRef.current || (memoryOf !== null && memoryOf !== userId)) {', 'if (memoryOf === "nobody at all") {']], run: [TWO] },
  { name: 'C2 whose memory it is is forgotten with the gate', edits: [[G, ' || (memoryOf !== null && memoryOf !== userId)', '']], run: [TWO] },
  { name: 'C3 a clear that failed lets the next person in', edits: [[G, 'if (!cleared || !isCurrent()) return;', 'if (!isCurrent()) return;']], run: [TWO] },
  { name: 'C4 all seven files as on main', main: ['App.tsx', Q, D, G, R, 'src/components/StartupErrorScreen.tsx'], run: [TWO] },
  { name: 'F1 the cure of the sign-out', edits: [[A, 'countQueuedWorkouts(userId, { includeParked: true }),', 'countQueuedWorkouts(userId, { includeParked: true }).catch(() => 0),']], run: [LEAVE, 'src/services/__tests__/authActions.signOutUnsynced.test.ts', 'src/services/__tests__/authActions.signOutUnsynced.oww.test.ts'] },
  { name: 'F2 the sign-out on main', main: ['App.tsx', Q, D, G, R, 'src/components/StartupErrorScreen.tsx'], run: [LEAVE] },
];

function prepare(at: string, b: Break): void {
  for (const f of b.main ?? []) fs.copyFileSync(path.join(ROOT, 'lsao2', `${f.replace(/\//g, '_')}.main.txt`), path.join(at, f));
  for (const [file, from, to] of b.edits ?? []) {
    const p = path.join(at, file);
    const text = fs.readFileSync(p, 'utf8');
    if (text.split(from).length !== 2) throw new Error(`${b.name}: found ${text.split(from).length - 1} times in ${file}`);
    fs.writeFileSync(p, text.replace(from, () => to));
  }
}

async function run(b: Break): Promise<string> {
  const at = fs.mkdtempSync(path.join(os.tmpdir(), 'lsao2-'));
  execSync(`tar -C "${ROOT}" --exclude=./node_modules --exclude=./.git --exclude=./ios --exclude=./android -cf - . | tar -C "${at}" -xf -`);
  fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(at, 'node_modules'));
  prepare(at, b);
  const out = path.join(at, 'lsao2-out.json');
  const env = { ...process.env } as Record<string, string | undefined>;
  delete env.JEST_WORKER_ID;
  env.LSAO2_EVENINGS = '60';
  let said = '';
  await new Promise<void>((done) => {
    const p = spawn(process.execPath, [path.join(ROOT, 'node_modules/jest/bin/jest.js'), '--ci', '-w', '1', '--json', `--outputFile=${out}`, ...b.run], { cwd: at, env: env as NodeJS.ProcessEnv });
    p.stdout.on('data', () => undefined);
    p.stderr.on('data', (d: Buffer) => { said += String(d); });
    p.on('close', () => { process.stderr.write(said.replace(/\x1b\[[0-9;]*m/g, '').split('\n').filter((l) => /^(SEEN|EVENINGS)\|/.test(l)).map((l) => `BREAK| ${b.name.slice(0, 2)} ${l}`).join('\n') + '\n'); done(); });
  });
  let line: string;
  try {
    const result = JSON.parse(fs.readFileSync(out, 'utf8')) as { numPassedTests: number; numTotalTests: number; testResults: { message: string; assertionResults: { status: string; fullName: string }[] }[] };
    const red = result.testResults.flatMap((t) => t.assertionResults.filter((a) => a.status === 'failed').map((a) => a.fullName));
    const broke = result.testResults.filter((t) => t.assertionResults.length === 0).map((t) => `DID NOT RUN ${t.message.slice(0, 200)}`);
    line = `${b.name}: ${red.length} red of ${result.numTotalTests}\n${[...broke, ...red].map((r) => `      - ${r}`).join('\n')}`;
  } catch {
    line = `${b.name}: NO RESULT ${said.slice(-600)}`;
  }
  fs.rmSync(at, { recursive: true, force: true });
  return line;
}

it('each limit undone alone', async () => {
  const lines: string[] = [];
  const todo = [...BREAKS];
  await Promise.all([0, 1, 2, 3].map(async () => {
    for (let b = todo.shift(); b; b = todo.shift()) {
      const line = await run(b).catch((e: Error) => `${b!.name}: RIG ${e.message}`);
      lines.push(line);
      process.stderr.write(`BREAK| ${line.replace(/\n/g, '\nBREAK| ')}\n`);
    }
  }));
  expect(lines.filter((l) => /NO RESULT|RIG|DID NOT RUN/.test(l))).toEqual([]);
});
