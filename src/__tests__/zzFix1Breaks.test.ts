// @ts-nocheck
// Sent through the lane only, never committed: undoes each part of the change once and runs the tests that hold it.
import { execFileSync, spawn, spawnSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
const at = (f: string) => path.resolve(__dirname, '../..', f);
const [KEPT, LO, LS, NAV] = ['src/screens/client/__tests__/checkInKept.test.tsx', 'src/screens/client/__tests__/checkInKept.lo1268.btest.test.tsx', 'src/screens/client/__tests__/checkInKept.ls1268.btest.test.tsx', 'src/navigation/__tests__/backToOrigin.test.tsx'];
const API = 'src/hooks/useApi.ts';
const [SCREEN, PAY, CLIENT, COMMUNITY] = ['src/screens/client/HabitsScreen.tsx', 'src/screens/client/habits/checkInPayload.ts', 'src/navigation/ClientNavigator.tsx', 'src/navigation/CommunityNavigator.tsx'];
type Break = [name: string, tests: string[], edits: [file: string, from: string, to: string][]];
const PAGE = [NAV, '-t', 'check-in page gets the message'];
const AFTER = 'if (!ask && !unasked) setHeld({ id: asked?.id ?? null, day, on: today });';
const BEFORE = 'if (!ask && !holds && !waiting && !standsQ.first && !unasked && asked?.date === today) setHeld({ id: asked.id, day: today, on: today });';
const NEWER = 'const newer = compare && (standsQ.first ? got.id === stood.current : standsQ.data?.id === stands && Number(got.sentAt) > Number(standsQ.data.sentAt));';
const BREAKS: Break[] = [
  ['6a the check-in being answered gives way to a newer one as soon as it comes', [KEPT], [[SCREEN, 'useCheckInAsk(ask ?? own?.ask, today', 'useCheckInAsk(ask, today']]],
  ['6b the same, over the answers of today', [KEPT], [[SCREEN, 'holds ? holds.id : own ? own.ask : answeredLast(todayRow)', 'holds ? holds.id : answeredLast(todayRow)']]],
  ['6c only the row that holds an answer of another day is left open from Home', [KEPT], [[SCREEN, '(!ask && !own && askQ.data?.date', '(!ask && askQ.data?.date']]],
];
void [PAGE, AFTER, BEFORE, NEWER, PAY, CLIENT, COMMUNITY, API];
it('the type check of the whole app, with room for it', () => {
  const said = spawnSync('node', ['--max-old-space-size=8192', 'node_modules/typescript/bin/tsc', '--noEmit'], { cwd: at('.'), encoding: 'utf8', maxBuffer: 1e8 });
  process.stdout.write(`\nTYPECHECK exit ${said.status}\n${String(said.stdout).slice(0, 6000)}\n`);
  expect(said.status).toBe(0);
});
jest.setTimeout(1_300_000);
type Result = { green: number; files: { name: string; message: string; cases: { status: string; name: string; why: string }[] }[] };
const REPORTER = `const fs = require('fs'); module.exports = class { onRunComplete(_c, r) { fs.writeFileSync(process.env.ZZ_OUT, JSON.stringify({ green: r.numPassedTests, files: r.testResults.map((f) => ({ name: f.testFilePath, message: String(f.failureMessage || '').slice(0, 400), cases: f.testResults.map((c) => ({ status: c.status, name: c.fullName, why: String(c.failureMessages[0] || '').slice(0, 600) })) })) })); } };`;
/** A copy of the tree of its own, so that nothing beside it reads a broken file. */
function copy(n: number): string {
  const to = path.resolve(at('..'), `zzcopy${n}`);
  execFileSync('bash', ['-c', 'mkdir -p "$1" && tar --exclude=./node_modules --exclude=./.git -cf - . | tar -xf - -C "$1" && cp -al node_modules "$1/node_modules"', 'x', to], { cwd: at('.') });
  const { workerIdleMemoryLimit: _with, ...jestConfig } = JSON.parse(fs.readFileSync(at('package.json'), 'utf8')).jest; // with it -i is not kept
  fs.writeFileSync(path.join(to, 'zzjest.json'), JSON.stringify({ ...jestConfig, rootDir: '.', reporters: ['<rootDir>/zzreporter.js'] }));
  fs.writeFileSync(path.join(to, 'zzreporter.js'), REPORTER);
  return to;
}
const run = (dir: string, tests: string[]) => new Promise<Result | string>((done) => {
  const out = path.join(dir, 'zzout.json');
  fs.rmSync(out, { force: true });
  const env = { ...process.env, ZZ_OUT: out }; delete (env as Record<string, unknown>).JEST_WORKER_ID;
  const child = spawn('npx', ['jest', '--ci', '-i', '--config', 'zzjest.json', ...tests], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let tail = ''; for (const s of [child.stdout, child.stderr]) s.on('data', (d) => { tail = (tail + String(d)).slice(-1500); });
  child.on('close', () => done(fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) as Result : tail));
});
const print = (lines: string[]) => process.stdout.write(`\n${lines.join('\n')}\n`);
const plain = (t: string) => t.replace(/\u001b\[[0-9;]*m/g, '').split('\n').filter((l) => l.trim()).slice(0, 2).join(' / ').slice(0, 170);
async function onBase(dir: string) {
  const base = JSON.parse(fs.readFileSync(path.join(__dirname, 'zzFix1Base.json'), 'utf8')) as Record<string, string>;
  const now = Object.keys(base).map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')]);
  for (const [f, was] of Object.entries(base)) fs.writeFileSync(path.join(dir, f), was);
  const got = await run(dir, [KEPT, LO, LS, NAV]);
  for (const [f, is] of now) fs.writeFileSync(path.join(dir, f), is);
  if (typeof got === 'string') return print(['ONBASE NO RESULT', got]);
  print(got.files.flatMap(({ name, message, cases }) => {
    const f = name.split('/src/')[1]; const red = cases.filter((c) => c.status === 'failed');
    return [`ONBASE FILE ${f}: ${red.length} red, ${cases.filter((c) => c.status === 'passed').length} green${cases.length ? '' : ` DID NOT RUN ${message}`}`,
      ...cases.flatMap((c) => (c.status === 'failed' ? [`ONBASE RED ${c.name} || ${plain(c.why)}`] : /fix \d|B1|B2|16: from Home/.test(c.name) ? [`ONBASE PIN ${c.name}`] : []))];
  }));
}
async function undo(dir: string, [name, tests, edits]: Break) {
  const kept = new Map(edits.map(([f]) => [f, fs.readFileSync(path.join(dir, f), 'utf8')]));
  let missed = '';
  for (const [f, from, to] of edits) {
    const now = fs.readFileSync(path.join(dir, f), 'utf8');
    if (now.split(from).length !== 2) { missed = `${f}: ${now.split(from).length - 1} places`; break; }
    fs.writeFileSync(path.join(dir, f), now.replace(from, () => to));
  }
  const got = missed ? '' : await run(dir, tests);
  for (const [f, was] of kept) fs.writeFileSync(path.join(dir, f), was);
  if (typeof got === 'string') return print([`BREAK ${name}: NOT APPLIED OR NO RESULT ${missed}`, got]);
  const red = got.files.flatMap((f) => f.cases.filter((c) => c.status === 'failed'));
  print([`BREAK ${name}: ${red.length} red, ${got.green} green`, ...red.slice(0, 4).map((c) => `    ${c.name}`), ...(red.length ? [] : [`    NOTHING RED ${got.files.map((f) => f.message).join(' ')}`])]);
}
void onBase;
it('each part undone once, and all of it', async () => {
  const jobs: Array<(dir: string) => Promise<void>> = [...BREAKS.map((b) => (dir: string) => undo(dir, b))];
  await Promise.all([1, 2].map(async (n) => { const dir = copy(n); for (let job = jobs.shift(); job; job = jobs.shift()) await job(dir); }));
  print(['BREAKS DONE']);
});
