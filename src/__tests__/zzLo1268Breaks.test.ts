// @ts-nocheck
// Sent through the lane only, never committed: undoes each part of the change once and runs the tests that hold it.
import { execFileSync, spawn } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
const at = (f: string) => path.resolve(__dirname, '../..', f);
const [KEPT, COACH, NAV, PAGE, API, SUB] = ['src/screens/client/__tests__/checkInKept.test.tsx', 'src/screens/coach/client-detail/__tests__/checkInKept.test.tsx', 'src/navigation/__tests__/backToOrigin.test.tsx', 'src/screens/client/habits/__tests__/CheckInPage.test.tsx', 'src/services/__tests__/apiClients.test.ts', 'src/screens/coach/client-detail/__tests__/checkInSubtitle.test.ts'];
const [SCREEN, HOOK, PAY, OWN, PICK, FORM, CLIENT, COMMUNITY, SENT, DATA, SHEET, SERVICE] = ['src/screens/client/HabitsScreen.tsx', 'src/hooks/useApi.ts', 'src/screens/client/habits/checkInPayload.ts', 'src/screens/client/habits/CoachQuestions.tsx', 'src/screens/client/habits/MoodEnergyPicker.tsx', 'src/screens/client/habits/CheckInPage.tsx', 'src/navigation/ClientNavigator.tsx', 'src/navigation/CommunityNavigator.tsx', 'src/screens/coach/client-detail/CheckInSent.tsx', 'src/screens/coach/client-detail/useClientDetailData.ts', 'src/screens/coach/client-detail/CheckInDraftSheet.tsx', 'src/services/api.ts'];
type Break = [name: string, tests: string[], edits: [file: string, from: string, to: string][]];
const SENDS = 'const answered = asked && (read || changedOwn.length) ? {';
const LO = 'src/screens/client/__tests__/lo1268.test.tsx';
const BREAKS: Break[] = [
  ['M1 from Home the check-in left out of a save without an own answer', [KEPT], [[SCREEN, SENDS, 'const answered = asked && (ask || changedOwn.length) ? {']]],
  ['M2 the date of today in place of the one that was read', [KEPT], [[SCREEN, 'const day = read?.date ?? today;', 'const day = today;']]],
  ['M3 Left empty where 0 or No was answered', [COACH], [[SENT, "value === null ? 'Left empty'", "!value ? 'Left empty'"]]],
  ['M4 a 404 taken for did not load', [KEPT], [[HOOK, '(err) => { if (errorStatus(err) === 404) return null; throw err; }', '(err) => { throw err; }']]],
  ['M5 a second quick tap on Save', [KEPT], [[SCREEN, '    if (checkInOnItsWay.current) return;\n', '']]],
  ['M6 any row of the day calls the open check-in saved', [KEPT], [[SCREEN, 'const checkInSaved = todayRow != null && !(asked && !asked.date && (ask || asked.own.length));', 'const checkInSaved = todayRow != null;']]],
  ['M7 what is changed while the save is on its way is dropped', [KEPT], [[SCREEN, 'return mine && rest.length ? { ask: mine.ask, typed: Object.fromEntries(rest) } : null;', 'return null;']]],
  ['M8 a failed day hides an unsaved own answer', [KEPT], [[SCREEN, '!Object.keys(changes).length && !own;', '!Object.keys(changes).length;']]],
  ['M9 spaces are an answer', [KEPT], [[PAY, 'const text = typed.trim();', 'const text = typed;']]],
  ['M10 no limit to a number', [KEPT], [[PAY, 'return Math.abs(number) <= 100_000 ? number : undefined;', 'return Number.isNaN(number) ? undefined : number;']]],
  ['M11 a kind this app cannot draw is shown', [KEPT], [[PAY, "own: questions(own).filter((q) => DRAWN.includes(q.kind)), date", 'own: questions(own), date']]],
  ['M12 asked for a client without a coach', [KEPT], [[SCREEN, 'useCheckInAsk(ask ?? own?.ask, today, !romanLocked)', 'useCheckInAsk(ask ?? own?.ask, today, true)']]],
  ['M13 every check-in stands as questions', [COACH], [[DATA, '...(own.length ? { own } : null)', 'own']]],
  ['FIX-B1 the page from Home stays with the check-in it has just sent', [LO, KEPT], [
    [SCREEN, '  const [insisted, setInsisted] =', '  const [sentHere, setSentHere] = useState<{ id: string; day: string } | null>(null);\n  const [insisted, setInsisted] ='],
    [SCREEN, 'useCheckInAsk(ask ?? own?.ask, today, !romanLocked)', 'useCheckInAsk(ask ?? own?.ask ?? (sentHere?.day === today ? sentHere.id : undefined), today, !romanLocked)'],
    [SCREEN, '          setLastCheckInDate(day);\n', '          setLastCheckInDate(day);\n          if (answered) setSentHere({ id: answered.id, day });\n'],
    [SCREEN, 'if (!romanLocked && !askQ.data) void askQ.refetch();', 'if (!romanLocked) void askQ.refetch();']]],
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
  const base = JSON.parse(fs.readFileSync(path.join(__dirname, 'zzKeptBase.json'), 'utf8')) as Record<string, string>;
  const now = Object.keys(base).map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')]);
  for (const [f, was] of Object.entries(base)) fs.writeFileSync(path.join(dir, f), was);
  const got = await run(dir, [KEPT, COACH, NAV, PAGE, API, SUB]);
  for (const [f, is] of now) fs.writeFileSync(path.join(dir, f), is);
  if (typeof got === 'string') return print(['ONBASE NO RESULT', got]);
  print(got.files.flatMap(({ name, message, cases }) => {
    const f = name.split('/src/')[1]; const red = cases.filter((c) => c.status === 'failed');
    return [`ONBASE FILE ${f}: ${red.length} red, ${cases.filter((c) => c.status === 'passed').length} green${cases.length ? '' : ` DID NOT RUN ${message}`}`,
      ...cases.flatMap((c) => (c.status === 'failed' ? [`ONBASE RED ${c.name} || ${plain(c.why)}`] : /checkInKept/.test(f) || /check-in page gets the message|box of a question|10 and 11/.test(c.name) ? [`ONBASE PIN ${c.name}`] : []))];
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
  print([`BREAK ${name}: ${red.length} red, ${got.green} green`, ...red.slice(0, 9).map((c) => `    ${c.name}`), ...(red.length ? [] : [`    NOTHING RED ${got.files.map((f) => f.message).join(' ')}`])]);
}
it('each part undone once, and all of it', async () => {
  const jobs: Array<(dir: string) => Promise<void>> = [...BREAKS.map((b) => (dir: string) => undo(dir, b))];
  await Promise.all([1, 2].map(async (n) => { const dir = copy(n); for (let job = jobs.shift(); job; job = jobs.shift()) await job(dir); }));
  print(['BREAKS DONE']);
});
