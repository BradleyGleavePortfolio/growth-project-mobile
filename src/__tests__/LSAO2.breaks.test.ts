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
const APP = 'src/__tests__/appOpensSlowPhone.app.test.tsx';
const WORK = 'src/__tests__/workoutWithoutPhoneDatabase.screen.test.tsx';
const OPENS = 'src/services/__tests__/persistedQueryCache.opens.test.tsx';
const FIT = 'src/ui/text/__tests__/FitText.test.tsx';
type Edit = [file: string, from: string, to: string];
type Break = { name: string; main?: string[]; edits?: Edit[]; run: string[] };
const Q = 'src/services/queryClient.ts';
const G = 'src/services/PersistedQueryCacheGate.tsx';
const R = 'src/navigation/RootNavigator.tsx';
const D = 'src/offline/database.ts';
const BREAKS: Break[] = [
  { name: '00 nothing broken', run: [APP, WORK, OPENS, FIT] },
  { name: 'M1 App.tsx as on main', main: ['App.tsx'], run: [APP] },
  { name: 'M2 queryClient as on main', main: [Q], run: [APP, OPENS] },
  { name: 'M3 workout database as on main', main: [D], run: [WORK] },
  { name: 'M4 gate, navigator and page as on main', main: [G, R, 'src/components/StartupErrorScreen.tsx'], run: [APP, OPENS] },
  { name: 'B1 removal without its limit', edits: [[Q, "await withStartupTimeout(Promise.resolve(persister.removeClient()), 'saved cache removal', QUERY_CACHE_REMOVAL_TIMEOUT_MS);", 'await persister.removeClient();']], run: [APP] },
  { name: 'B2 fonts without their limit', edits: [['App.tsx', "const limit = setTimeout(() => giveUp(new StartupTimeoutError('fonts', FONTS_TIMEOUT_MS)), FONTS_TIMEOUT_MS);", 'const limit = setTimeout(() => undefined, FONTS_TIMEOUT_MS);']], run: [APP] },
  { name: 'B3 the error of the fonts dropped', edits: [['App.tsx', 'const [fontsLoaded, fontsError] = useFonts({', 'const fontsError = null as Error | null; const [fontsLoaded] = useFonts({']], run: [APP] },
  { name: 'B4 database without its limit', edits: [['App.tsx', "const database = startStep(initDatabase(), 'local database');", "const database = initDatabase().catch((err: unknown) => { captureError(err, { phase: 'initApp', step: 'local database' }); });"]], run: [APP] },
  { name: 'B5 channels without their limit', edits: [['App.tsx', "startStep(registerPushChannels(), 'notification channels')", 'registerPushChannels()']], run: [APP] },
  { name: 'B6 one after the other', edits: [['App.tsx', "const database = startStep(initDatabase(), 'local database');", "const database = await startStep(initDatabase(), 'local database');"]], run: [APP] },
  { name: 'B7 workout database without its limit', edits: [[D, "_initPromise = withStartupTimeout(opening, 'workout database');", '_initPromise = opening;']], run: [WORK] },
  { name: 'B8 whose memory it is is forgotten with the gate', edits: [[G, ' || (memoryOf !== null && memoryOf !== userId)', '']], run: [APP, OPENS] },
  { name: 'B9 Try again does not start the gate', edits: [[G, '}, [userId, round]);', '}, [userId]);']], run: [APP] },
  { name: 'B10 the page speaks of the server', edits: [[R, '            kind="device"\n', '']], run: [APP] },
  { name: 'B11 a broken file is told to nobody', edits: [[Q, "captureErrorWithoutPii(new Error('The saved cache could not be read and is removed'), {});", '']], run: [APP, OPENS] },
  { name: 'B12 the report names whose file it was', edits: [[Q, "captureErrorWithoutPii(new Error('The saved cache could not be read and is removed'), {});", "captureErrorWithoutPii(new Error('The saved cache could not be read and is removed'), { key });"]], run: [APP, OPENS] },
  { name: 'B13 a running read is handed to the file', edits: [[Q, 'return query.meta?.persist !== false && hasAnswer(query);', 'return query.meta?.persist !== false;']], run: [OPENS] },
  { name: 'B14 the numbers are measured for the letters of the app', edits: [['App.tsx', '      setPhoneLetters(true);\n', '']], run: [APP] },
  { name: 'B15 an overtaken start may clear', edits: [[G, 'return isCurrent() && clearPlainly();', 'return clearPlainly();']], run: [OPENS] },
  { name: 'B16 a step that fails is told to nobody', edits: [['App.tsx', "    captureError(err, { phase: 'initApp', step });\n", '']], run: [APP] },
  { name: 'B17 a font that fails is told to nobody', edits: [['App.tsx', "      captureError(err, { phase: 'fonts' });\n", '']], run: [APP] },
  { name: 'B18 the same person coming again is cleared', edits: [[G, 'memoryOf !== null && memoryOf !== userId', 'memoryOf !== null']], run: [APP, OPENS] },
  { name: 'B19 the fonts are given nine seconds', edits: [['App.tsx', 'const FONTS_TIMEOUT_MS = 4000;', 'const FONTS_TIMEOUT_MS = 9900;']], run: [APP] },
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
  let said = '';
  await new Promise<void>((done) => {
    const p = spawn(process.execPath, [path.join(ROOT, 'node_modules/jest/bin/jest.js'), '--ci', '-w', '1', '--json', `--outputFile=${out}`, ...b.run], { cwd: at, env: env as NodeJS.ProcessEnv });
    p.stdout.on('data', () => undefined);
    p.stderr.on('data', (d: Buffer) => { said += String(d); });
    p.on('close', () => done());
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
  expect(lines.filter((l) => / 0 red of |NO RESULT|RIG|DID NOT RUN/.test(l) && !l.startsWith('00'))).toEqual([]);
});
