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
const BREAKS: Break[] = [
  ['1a the answers 0 and No not sent', [KEPT], [[SCREEN, 'value: value ?? null })) } : undefined', 'value: value || null })) } : undefined']]],
  ['1b the answers 0 and No not shown again', [KEPT], [[PAY, "?.value ?? null })) };\n}", "?.value || null })) };\n}"]]],
  ['2 the words of a question sent along', [KEPT], [[SCREEN, 'changedOwn.map(({ id, value }) => ({ id, value: value ?? null }))', 'changedOwn.map(({ id, value }) => ({ id, value: value ?? null, text: asked.own.find((q) => q.id === id)?.text }))']]],
  ['3 the date of today in place of the one that was read', [KEPT], [[SCREEN, 'const day = read?.date ?? today;', 'const day = today;']]],
  ['4 all four of the day where the coach picked fewer', [KEPT], [[SCREEN, '(asked.own.length || asked.ask.length) ? asked.ask : DAILY_ASKS', '(asked.own.length || asked.ask.length) ? DAILY_ASKS : DAILY_ASKS']]],
  ['5a from Home the check-in left out of a save with an own answer', [KEPT], [[SCREEN, SENDS, 'const answered = asked && ask ? {']]],
  ['5b from Home the check-in left out of a save without one', [KEPT], [[SCREEN, SENDS, 'const answered = asked && (ask || changedOwn.length) ? {']]],
  ['6 a 404 taken for "did not load"', [KEPT], [[HOOK, '(err) => { if (errorStatus(err) === 404) return null; throw err; }', '(err) => { throw err; }']]],
  ['7a the message left out of the key of the page', [KEPT, NAV], [[SCREEN, "key={opened ?? 'today'} ", '']]],
  ['7b the message left out of the key of the read', [KEPT], [[HOOK, "'ask', message ?? day]", "'ask', day]"]]],
  ['8 a second read wipes what was typed', [KEPT], [[SCREEN, '  const nothingToSave =', '  useEffect(() => { setOwn(null); }, [askQ.data]);\n  const nothingToSave =']]],
  ['9 "Left empty" where 0 or No was answered', [COACH], [[SENT, "value === null ? 'Left empty'", "!value ? 'Left empty'"]]],
  ['10a the message not handed on in Home and the others', [NAV], [[CLIENT, ' ask={route.params?.ask}', '']]],
  ['10b the message not handed on in Community', [NAV], [[COMMUNITY, ' ask={route.params?.ask}', '']]],
  ['10c a link that names no message empties the page', [KEPT, NAV], [[SCREEN, 'if (ask && ask !== opened) setOpened(ask);', 'if (ask !== opened) setOpened(ask);']]],
  ['10d the top says Daily whatever it asks', [KEPT], [[SCREEN, '          daily={dailyAlone}\n', '']]],
  ['11 an ask of another day stays on the page from Home', [KEPT], [[SCREEN, '(!ask && !own && askQ.data?.date && askQ.data.date !== today ? null : askQ.data) ?? null', 'askQ.data ?? null']]],
  ['12a a second tap does not take the answer away', [KEPT], [[OWN, 'onChange(next === value ? null : next)', 'onChange(next)']]],
  ['12b a wrong number is sent as nothing', [KEPT], [[SCREEN, 'const wrong = changedOwn.find((q) => q.value === undefined);', 'const wrong = null as null | { id: string };']]],
  ['12c the five answers as wide as their words', [KEPT], [[OWN, '<AnswerRow even value={value as number}', '<AnswerRow value={value as number}']]],
  ['12d the box of a question not brought over the keyboard', [PAGE], [[OWN, 'const inPage = usePageBox(box, part);', 'const inPage = { ref: box };']]],
  ['12e the line under a wrong number left out of sight', [PAGE], [[FORM, 'inUse.current = { ...now, tapped: Infinity };', 'inUse.current = { ...now, tapped: 0 };'], [FORM, 'now.box.current?.focus();\n      bring();', 'now.box.current?.focus();']]],
  ['13 an own answer alone counts as nothing', [KEPT], [[SCREEN, 'Object.keys(checkIn).length === 1 && !changedOwn.length && !asked?.own.some((q) => q.value !== null)', 'Object.keys(checkIn).length === 1']]],
  ['13b a second quick tap on Save', [KEPT], [[SCREEN, '    if (checkInOnItsWay.current) return;\n', '']]],
  ['14 after a save the answers are not on the page', [KEPT], [[SCREEN, "qc.setQueryData(['check-ins', 'day', day], reply);", ''], [PAY, 'const answered = answeredAsks(row);', 'const answered = answeredAsks(null);']]],
  ['15a a check-in that was not read is sent from the chat', [KEPT], [[SCREEN, 'value: value ?? null })) } : undefined;', 'value: value ?? null })) } : ask && askQ.data === undefined ? { id: ask, own: [] } : undefined;']]],
  ['15b the questions that did not load are not mentioned', [KEPT], [[SCREEN, '{!romanLocked && askQ.data === undefined ? (', '{false ? (']]],
  ['16 the page gives way to each new read', [KEPT], [[SCREEN, 'const waiting = (askQ.first || todayCheckInQ.isLoading) && today === openedOn;', 'const waiting = askQ.isFetching || todayCheckInQ.isLoading;']]],
  ['17a the daily four before the coach\'s own', [COACH], [[SENT, "    ...own.map((q): [string, string, boolean] => [q.text, said(q), q.value === null]),\n", ''], [SENT, "    ['A line for you', note],\n", "    ['A line for you', note],\n    ...own.map((q): [string, string, boolean] => [q.text, said(q), q.value === null]),\n"]]],
  ['17b only the last check-in of a day', [COACH], [[DATA, 'answeredAsks(row).flatMap(({ own }) => own)', 'answeredAsks(row).slice(-1).flatMap(({ own }) => own)']]],
  ['17c Roman\'s sheet calls it "No written note"', [COACH], [[SHEET, '{read.note || read.own ?', '{read.note ?']]],
  ['18a the line of a list without the count', [COACH], [[DATA, "answered ? `Answered ${answered} ${answered === 1 ? 'question' : 'questions'}` : 'Check-in submitted'", "'Check-in submitted'"]]],
  ['18b 0 and No not counted', [COACH], [[DATA, 'filter(({ value }) => value !== null).length', 'filter(({ value }) => value).length']]],
  ['20a the tabs of Habits do not write the route (Home, Train, Calendar, You)', [NAV], [[CLIENT, ' onTab={(initialTab) => navigation.setParams({ initialTab })}', '']]],
  ['20b the same in Community', [NAV], [[COMMUNITY, ' onTab={(initialTab) => navigation.setParams({ initialTab })}', '']]],
  ['20c the page begins anew when the side of the route turns', [NAV], [[CLIENT, '<ProtectedHabitsScreen initialTab', "<ProtectedHabitsScreen key={route.params?.initialTab ?? 'habits'} initialTab"]]],
  ['22a (mend of 1259) the page in Community locked for a client without a plan', [NAV], [[COMMUNITY, 'withProtectedScreen(HabitsScreen, { openToCoachless: true })', 'withProtectedScreen(HabitsScreen)']]],
  ['22b (mend of 1259) a check-in message loses its long press', ['src/components/messaging/__tests__/checkInButton.test.tsx', 'src/__tests__/checkInButtonPage.test.tsx'], [['src/components/messaging/StyleBThread.tsx', '      onLongPress={longPress}\n', '      onLongPress={checkIn ? undefined : longPress}\n']]],
  ['21 the address of the read without the message', [API], [[SERVICE, "${message ? `?message=${encodeURIComponent(message)}` : ''}", '']]],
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
  print([`BREAK ${name}: ${red.length} red, ${got.green} green`, ...red.slice(0, 5).map((c) => `    ${c.name}`), ...(red.length ? [] : [`    NOTHING RED ${got.files.map((f) => f.message).join(' ')}`])]);
}
it('each part undone once, and all of it', async () => {
  const jobs: Array<(dir: string) => Promise<void>> = [onBase, ...BREAKS.map((b) => (dir: string) => undo(dir, b))];
  await Promise.all([1, 2].map(async (n) => { const dir = copy(n); for (let job = jobs.shift(); job; job = jobs.shift()) await job(dir); }));
  print(['BREAKS DONE']);
});
