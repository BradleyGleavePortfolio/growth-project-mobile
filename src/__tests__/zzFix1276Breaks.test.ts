/** @jest-environment node */
// Throwaway: each new condition of fix round 1 undone once. Never committed to the job's branch.
import { spawn, execSync } from 'child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
const DATE = 'src/utils/date.ts', ASSIGN = 'src/screens/coach/programs/ProgramAssignScreen.tsx', THEME = 'src/screens/client/wearables/wearablesTheme.ts';
const REPORT = 'src/screens/client/ReportScreen.tsx', FILE = 'src/screens/coach/client-detail/ProgressTab.tsx', RUNS = 'src/screens/coach/programs/ProgramHistoryScreen.tsx';
const typed = 'src/utils/__tests__/typedDate.test.ts', P = 'src/screens/coach/programs/__tests__/', assign = P + 'ProgramAssign.typedDate.test.tsx', lo = P + 'ProgramAssign.editInPlace.test.tsx', ls = P + 'ProgramAssign.middleOfDate.test.tsx';
const units = 'src/__tests__/usUnits.test.tsx', la = 'src/__tests__/usDates.test.tsx', ny = 'src/__tests__/usDates.newYork.test.tsx', report = 'src/__tests__/reportScreen133.test.tsx', file = 'src/screens/coach/client-detail/__tests__/ProgressTab.test.tsx', runs = P + 'programHistoryRemove.test.tsx';
type M = [string, string, string, string, string[]];
const LIST: M[] = [
  ['01 a changed part goes through the keys of the end', DATE, 'return y && pasted ? `${m.padStart(2, \'0\')}/${d.padStart(2, \'0\')}/${y}` : next;', "return y && pasted ? `${m.padStart(2, '0')}/${d.padStart(2, '0')}/${y}` : [...next].reduce(keyAtEnd, '');", [typed, assign, lo, ls]],
  ['02 a month of one digit is no date', DATE, '/^(\\d\\d?)\\/(\\d\\d?)\\/(\\d{4})$/', '/^(\\d\\d)\\/(\\d\\d?)\\/(\\d{4})$/', [typed, assign]],
  ['03 a day of one digit is no date', DATE, '/^(\\d\\d?)\\/(\\d\\d?)\\/(\\d{4})$/', '/^(\\d\\d?)\\/(\\d\\d)\\/(\\d{4})$/', [typed, assign]],
  ['04 the month sent without its 0', DATE, '`${y}-${m.padStart(2, \'0\')}-', '`${y}-${m}-', [typed, assign]],
  ['05 the day sent without its 0', DATE, "-${d.padStart(2, '0')}`;", '-${d}`;', [typed, assign]],
  ['06 no slash after the month', DATE, '/^(\\d\\d|\\d\\d?\\/\\d\\d)$/', '/^(\\d\\d?\\/\\d\\d)$/', [typed]],
  ['07 no slash after the day', DATE, '/^(\\d\\d|\\d\\d?\\/\\d\\d)$/', '/^(\\d\\d)$/', [typed]],
  ['08 no slash after a day beside a month of one digit', DATE, '/^(\\d\\d|\\d\\d?\\/\\d\\d)$/', '/^(\\d\\d|\\d\\d\\/\\d\\d)$/', [typed]],
  ['09 a year of five digits', DATE, 'return /^\\d\\d?\\/\\d\\d?\\/\\d{4}$/.test(box) ? box : withSlash(', 'return withSlash(', [typed]],
  ['10 no slash before a key', DATE, 'withSlash(withSlash(box) + key)', 'withSlash(box + key)', [typed]],
  ['11 no slash after a key', DATE, 'withSlash(withSlash(box) + key)', '(withSlash(box) + key)', [typed]],
  ['12 a letter is a slash', DATE, 'if (!/[/.-]/.test(key)) return box;', '', [typed]],
  ['13 no 0 before a slash', DATE, '`${month}0${digit}/`', '`${month}${digit}/`', [typed]],
  ['14 a slash typed after two digits is lost', DATE, 'return withSlash(box).replace(', 'return box.replace(', [typed]],
  ['15 a slash cannot be taken away from the end', DATE, 'if (next.length < prev.length && withSlash(next) === prev) return next.slice(0, -1);', '', [typed]],
  ['16 every slash takes a digit with it', DATE, 'if (next.length < prev.length && withSlash(next) === prev)', 'if (prev === `${next}/`)', [typed]],
  ['17 a slash typed over the box\'s own takes it away', DATE, 'if (next.length < prev.length && withSlash(next) === prev)', 'if (withSlash(next) === prev)', [typed]],
  ['18 a key at the end of a text the box did not write', DATE, 'if (before === prev || (/\\d$/.test(next) && typed === prev))', 'if (/\\d$/.test(next) && typed === prev)', [typed]],
  ['19 a phone that is a key ahead', DATE, 'if (before === prev || (/\\d$/.test(next) && typed === prev))', 'if (before === prev)', [typed]],
  ['20 a slash taken away comes back', DATE, '(/\\d$/.test(next) && typed === prev)', 'typed === prev', [typed]],
  ['21 digits without slashes stay so', DATE, 'keyAtEnd(/\\D/.test(before) ? prev : typed, next.slice(-1))', 'keyAtEnd(prev, next.slice(-1))', [typed]],
  ['22 a month of one digit gets a 0 from the year', DATE, 'keyAtEnd(/\\D/.test(before) ? prev : typed, next.slice(-1))', 'keyAtEnd(typed, next.slice(-1))', [typed]],
  ['23 what was put in begins at the start', DATE, 'while (start < next.length && next[start] === prev[start]) start += 1;', '', [typed]],
  ['24 what was put in goes to the end', DATE, 'for (let old = prev.length; end > start && old > start && next[end - 1] === prev[old - 1]; old -= 1) end -= 1;', '', [typed, assign, lo, ls]],
  ['25 a date with signs, pasted, stays without its 0', DATE, 'const pasted = /\\D/.test(put) || (', 'const pasted = (', [typed, assign]],
  ['26 one digit makes a whole date of eight', DATE, '(put.length > 1 && !next.includes(\'/\'))', "!next.includes('/')", [typed]],
  ['27 digits pasted over a day are a whole date', DATE, "(put.length > 1 && !next.includes('/'))", 'put.length > 1', [typed]],
  ['28 a year goes on into the digits behind it', DATE, '(\\d{4})(?!\\d)/', '(\\d{4})/', [typed]],
  ['29 a space before a pasted date', DATE, '/^\\s*(\\d\\d?)[/.-]', '/^(\\d\\d?)[/.-]', [typed]],
  ['30 a date pasted without signs', DATE, "next.replace(/^(\\d\\d)(\\d\\d)(?=\\d{4})/, '$1/$2/')", 'next', [typed]],
  ['31 a pasted month without its 0', DATE, '? `${m.padStart(2, \'0\')}/', '? `${m}/', [typed, assign]],
  ['32 a pasted day without its 0', DATE, "/${d.padStart(2, '0')}/${y}` : next", '/${d}/${y}` : next', [typed, assign]],
  ['33 no limit of ten letters', ASSIGN, 'maxLength={10}', '', [assign]],
  ['34 a plain day only in the long form', DATE, "dateText(new Date(dateStr + 'T00:00:00'), form)", "dateText(new Date(dateStr + 'T00:00:00'), 'longDay')", [la, report, file, runs]],
  ['35 a plain day with its year read as UTC', DATE, "dateText(new Date(dateStr + 'T00:00:00'), form)", 'dateText(new Date(dateStr), form)', [la, ny]],
  ['36 My report, the bare day', REPORT, "{formatDate(w.date, 'short')}", '{w.date}', [la, report]],
  ['37 the weigh-ins in the file, the bare day', FILE, "{formatDate(log.date, 'short')}", '{log.date}', [la, file]],
  ['38 the history of a program, the bare day', RUNS, '{formatDate(r.start_date.slice(0, 10), "full")}', '{r.start_date.slice(0, 10)}', [la, runs]],
  ['39 and its last day', RUNS, '{formatDate(r.end_date.slice(0, 10), "full")}', '{r.end_date.slice(0, 10)}', [runs]],
  ['40 the time behind a first day', RUNS, 'formatDate(r.start_date.slice(0, 10), "full")', 'formatDate(r.start_date, "full")', [runs]],
  ['41 the time behind a last day', RUNS, 'formatDate(r.end_date.slice(0, 10), "full")', 'formatDate(r.end_date, "full")', [runs]],
  ['42 a mile of 1,600 m', THEME, '= 1609.344', '= 1600', [units]],
  ['43 a mile of 1,609 m', THEME, '= 1609.344', '= 1609', [units]],
];
const BASE: M[] = [typed, assign, lo, ls, units, la, ny, report, file, runs].map((s) => [`00 nothing undone ${s.split('/').pop()}`, DATE, '', '', [s]]);
const dirs = [0, 1, 2, 3].map((i) => `/tmp/zz${i}`);
const LAST = Date.now() + 17 * 60_000;
const run = (dir: string, specs: string[]) => new Promise<string>((done) => {
  const out = `${dir}/zz-${Date.now()}-${Math.random()}.json`;
  const child = spawn('npx', ['jest', ...specs, '--runInBand', '--silent', '--json', `--outputFile=${out}`], { cwd: dir, stdio: 'ignore' });
  child.on('exit', () => {
    if (!existsSync(out)) return done('NO RESULT');
    const all = JSON.parse(readFileSync(out, 'utf8')).testResults as { message: string; assertionResults: { status: string; title: string }[] }[];
    const cases = all.flatMap((r) => r.assertionResults);
    const red = cases.filter((a) => a.status === 'failed').map((a) => a.title.slice(0, 90));
    return done(`${cases.length ? '' : `DID NOT RUN ${all.map((r) => r.message.slice(0, 300)).join(' ')} `}ran ${cases.length} red ${red.length} ${JSON.stringify([...new Set(red)].slice(0, 4))}`);
  });
});
it('undoes each part once', async () => {
  for (const dir of dirs) { mkdirSync(dir, { recursive: true }); execSync(`tar --exclude=./node_modules --exclude=./.git -cf - . | tar -xf - -C ${dir} && ln -s ${process.cwd()}/node_modules ${dir}/node_modules`, { shell: '/bin/bash' }); }
  const lines: string[] = [];
  const queue: M[] = [...BASE, ...LIST];
  await Promise.all(dirs.map(async (dir) => {
    for (let m = queue.shift(); m; m = queue.shift()) {
      const [name, file, from, to, specs] = m;
      if (Date.now() > LAST) { lines.push(`${name}: NO TIME`); continue; }
      const old = readFileSync(`${dir}/${file}`, 'utf8');
      if (from && old.split(from).length !== 2) { lines.push(`${name}: NOT FOUND ${old.split(from).length - 1}`); continue; }
      if (from) writeFileSync(`${dir}/${file}`, old.split(from).join(to));
      lines.push(`${name}: ${await run(dir, specs)}`);
      writeFileSync(`${dir}/${file}`, old);
    }
  }));
  throw new Error(`\nZZBEGIN\n${lines.sort().join('\n')}\nZZEND`);
}, 1_300_000);
