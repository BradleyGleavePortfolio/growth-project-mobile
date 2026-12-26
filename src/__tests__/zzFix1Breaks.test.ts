// @ts-nocheck
// Sent through the lane only, never committed: undoes each part of the change once and runs the tests that hold it.
import { execFileSync, spawn } from 'child_process';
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
  ['1a an older open one takes the place of the one answered today', [KEPT], [[SCREEN, NEWER, 'const newer = compare;']]],
  ['1b a newer one is never asked while today is answered', [KEPT], [[SCREEN, NEWER, 'const newer = compare && got === null;']]],
  ['1c the time of another check-in taken for that of the one answered', [KEPT], [[SCREEN, 'standsQ.data?.id === stands && Number(got.sentAt)', '!!standsQ.data && Number(got.sentAt)']]],
  ['1d the page shows one before the two are compared', [KEPT], [[SCREEN, 'askQ.first || (standsQ.first && stood.current === undefined) ||', 'askQ.first ||']]],
  ['1f what is compared later takes the form away', [KEPT], [[SCREEN, '(standsQ.first && stood.current === undefined)', 'standsQ.first']]],
  ['1g while the two are compared the form leaves its check-in', [KEPT], [[SCREEN, '(standsQ.first ? got.id === stood.current : ', '(standsQ.first ? false : ']]],
  ['1h kept before the two are compared', [KEPT], [[SCREEN, '!waiting && !standsQ.first && !unasked', '!waiting && !unasked']]],
  ['1i a new visit takes what the page before it read: no read of its own', [KEPT], [[API, "    refetchOnMount: 'always',\n", '']]],
  ['1j the same, before its own read is there', [KEPT], [[API, 'if (data !== undefined && !first) last.current = data;', 'if (data !== undefined) last.current = data;']]],
  ['1k the same, after a read that failed', [KEPT], [[API, '(data !== undefined || !errorUpdateCount)', '!errorUpdateCount']]],
  ['1e compared again after the save', [KEPT], [[SCREEN, 'const compare = !holds && !!stands && !!got;', 'const compare = !!stands && !!got;']]],
  ['2a after a save the page does not stay with its check-in', [KEPT, LO, LS], [[SCREEN, AFTER, '']]],
  ['2b a day saved with nothing asked is not kept', [KEPT], [[SCREEN, AFTER, 'if (!ask && !unasked && asked) setHeld({ id: asked.id, day, on: today });']]],
  ['2c kept also where the questions were never read', [KEPT], [[SCREEN, AFTER, 'if (!ask) setHeld({ id: asked?.id ?? null, day, on: today });']]],
  ['2d answers that stood there from before are not kept', [KEPT], [[SCREEN, BEFORE, '']]],
  ['2e the same where the questions were never read', [KEPT], [[SCREEN, '!standsQ.first && !unasked && asked?.date === today) setHeld', '!standsQ.first && asked?.date === today) setHeld']]],
  ['2f kept for longer than the day', [KEPT], [[SCREEN, 'const holds = held && (own || held.on === today) ? held : null;', 'const holds = held;']]],
  ['2g an answer that waits does not keep yesterday past midnight', [KEPT], [[SCREEN, 'const holds = held && (own || held.on === today) ? held : null;', 'const holds = held && held.on === today ? held : null;']]],
  ['2h the day of the answers forgotten', [KEPT], [[SCREEN, 'const day = holds?.day ?? got?.date ?? today;', 'const day = got?.date ?? today;']]],
  ['2i the day a check-in was read with forgotten', [KEPT], [[SCREEN, 'const day = holds?.day ?? got?.date ?? today;', 'const day = holds?.day ?? today;']]],
  ['2j the last one answered, also when it asked nothing of its own', [KEPT], [[PAY, '(all.filter(({ own }) => drawn(own).length).at(-1) ?? all.at(-1))?.id', 'all.at(-1)?.id']]],
  ['2k one that asked nothing of its own does not count as answered', [KEPT], [[PAY, '(all.filter(({ own }) => drawn(own).length).at(-1) ?? all.at(-1))?.id', 'all.filter(({ own }) => drawn(own).length).at(-1)?.id']]],
  ['2l from Home a check-in of another day is not over', [KEPT], [[SCREEN, '(!ask && !own && askQ.data?.date && askQ.data.date !== today ? null : askQ.data) ?? null', 'askQ.data ?? null']]],
  ['3a the link of today keeps the page whatever stands there', [KEPT, LS], [[SCREEN, '(ask ? ask === page.ask : unsaved.current)', '(ask ? ask === page.ask : true)']]],
  ['3b the link of today drops what is typed', [KEPT], [[SCREEN, '(ask ? ask === page.ask : unsaved.current)', '(ask ? ask === page.ask : false)']]],
  ['3c another message is no page of its own', [KEPT], [[SCREEN, '(ask ? ask === page.ask : unsaved.current)', '(!!ask || unsaved.current)']]],
  ['3d the same message again begins the page anew', [KEPT], [[SCREEN, '(ask ? ask === page.ask : unsaved.current)', '(!ask && unsaved.current)']]],
  ['3e an own answer does not count as typed', [KEPT], [[SCREEN, 'const dirty = changedOwn.length > 0 || ', 'const dirty = ']]],
  ['3f an answer to the daily four does not count as typed', [KEPT], [[SCREEN, 'const dirty = changedOwn.length > 0 || Object.entries(checkIn).some(([key, value]) => value !== standing[key]);', 'const dirty = changedOwn.length > 0;']]],
  ['3g typed and taken away again counts as typed', [KEPT], [[SCREEN, 'const dirty = changedOwn.length > 0 || Object.entries(checkIn).some(([key, value]) => value !== standing[key]);', 'const dirty = !!own || Object.keys(changes).length > 0; void standing;']]],
  ['3h a second way in is not seen (Home, Train, Calendar, You)', PAGE, [[CLIENT, ' opening={route.params}', '']]],
  ['3i a second way in is not seen (Community)', PAGE, [[COMMUNITY, ' opening={route.params}', '']]],
  ['3j the two tabs of the page count as a way in', PAGE, [[SCREEN, 'const stays = turning.current || ', 'const stays = ']]],
  ['3k after a tab the next way in is not seen', PAGE, [[SCREEN, '  useEffect(() => { turning.current = false; }, [opening]);\n', '']]],
  ['4a did not load over questions with their answers', [KEPT], [[SCREEN, 'askQ.data === undefined && !asked?.own.length;', 'askQ.data === undefined;']]],
  ['4b did not load is never said', [KEPT], [[SCREEN, '{unasked ? (', '{false ? (']]],
  ['5 a row that did not load hides an own answer that is not saved', [KEPT], [[SCREEN, '!Object.keys(changes).length && !own;', '!Object.keys(changes).length;']]],
];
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
it('each part undone once, and all of it', async () => {
  const jobs: Array<(dir: string) => Promise<void>> = [onBase, ...BREAKS.map((b) => (dir: string) => undo(dir, b))];
  await Promise.all([1, 2].map(async (n) => { const dir = copy(n); for (let job = jobs.shift(); job; job = jobs.shift()) await job(dir); }));
  print(['BREAKS DONE']);
});
