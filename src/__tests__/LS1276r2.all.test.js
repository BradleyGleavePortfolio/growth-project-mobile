/** @jest-environment node */
// LS round 2 on US-UNITS-M: everything one after the other in this one job, my breaks last. Never merge.
const { spawnSync } = require('child_process');
const fs = require('fs');
const say = (s) => fs.writeSync(2, `\nLSR ${s}\n`);
const BOX = 'src/utils/__tests__/LS1276r2.box.test.ts';
const PAGE = 'src/screens/coach/programs/__tests__/LS1276r2.page.test.tsx';
const P = 'src/screens/coach/programs/__tests__/';
const HELD = ['src/utils/__tests__/typedDate.test.ts', `${P}ProgramAssign.typedDate.test.tsx`, `${P}ProgramAssign.editInPlace.test.tsx`, `${P}ProgramAssign.middleOfDate.test.tsx`];
const PAGES = ['src/__tests__/usDates.test.tsx', 'src/__tests__/reportScreen133.test.tsx', 'src/screens/coach/client-detail/__tests__/ProgressTab.test.tsx', `${P}programHistoryRemove.test.tsx`];
const UNITS = ['src/__tests__/usUnits.test.tsx'];
let n = 0;
function run(name, specs, env = {}, more = []) {
  const out = `/tmp/ls1276r2-${(n += 1)}.json`;
  const e = { ...process.env, ...env };
  delete e.JEST_WORKER_ID;
  const r = spawnSync('npx', ['jest', '--ci', '--json', `--outputFile=${out}`, ...more, ...specs], { env: e, encoding: 'utf8', maxBuffer: 1 << 28 });
  (r.stderr || '').split('\n').filter((l) => l.startsWith('LSR ')).forEach((l) => fs.writeSync(2, `${l}\n`));
  if (!fs.existsSync(out)) { say(`${name}: DID NOT RUN ${String(r.stderr).slice(-600)}`); return null; }
  const j = JSON.parse(fs.readFileSync(out, 'utf8'));
  const red = j.testResults.flatMap((t) => (t.assertionResults.length ? t.assertionResults.filter((a) => a.status === 'failed').map((a) => ({ t: a.title, m: a.failureMessages.join(' ') })) : t.status === 'failed' ? [{ t: `SUITE ${t.name}`, m: t.message }] : []));
  say(`${name}: ${j.numPassedTests} green, ${red.length} red, ${j.testResults.length} files`);
  for (const x of red.slice(0, 5)) say(`   red: ${x.t.slice(0, 150)}`);
  return red;
}
const clean = (m) => m.replace(/\u001b\[[0-9;]*m/g, '').split('\n').slice(0, 24).join('\nLSR      ');
const DATE = 'src/utils/date.ts';
const ASSIGN = 'src/screens/coach/programs/ProgramAssignScreen.tsx';
const HIST = 'src/screens/coach/programs/ProgramHistoryScreen.tsx';
const MUT = [
  // DECISION 1
  ['1a a date changed in place gets its 0 again', DATE, 'return y && pasted ?', 'return y ?', HELD],
  ['1b one digit put in counts as a paste', DATE, "|| (put.length > 1 && !next.includes('/'))", "|| (put.length > 0 && !next.includes('/'))", HELD],
  ['1c any change goes through the keys of the end', DATE, '  // What was put in, between the letters that stood there before.\n', "  if (/^\\d/.test(next) && next.length <= 10) return [...next].reduce(keyAtEnd, '');\n", HELD],
  ['1d the slash that came by itself cannot be taken away', DATE, 'if (next.length < prev.length && withSlash(next) === prev) return next.slice(0, -1);', '', HELD],
  ['1e a digit behind a full date goes in', DATE, "/^\\d\\d?\\/\\d\\d?\\/\\d{4}$/.test(box) ? box : withSlash(", "false ? box : withSlash(", HELD],
  ['1f a year with five digits is cut to four', DATE, '(\\d{4})(?!\\d)/', '(\\d{4})/', HELD],
  ['1g a phone a key ahead is not known', DATE, '(/\\d$/.test(next) && typed === prev)', 'false', HELD],
  ['1h the box shows only what the phone wrote', ASSIGN, 'typeDate(text, prev)', '(prev, text)', HELD],
  // DECISION 2
  ['2a a month of one digit is no date', DATE, 'exec(text) ?? [];\n  if (!y) return null;', "exec(text.replace(/^\\d\\//, 'x')) ?? [];\n  if (!y) return null;", HELD],
  ['2b a day of one digit is no date', DATE, "/^(\\d\\d?)\\/(\\d\\d?)\\/(\\d{4})$/", "/^(\\d\\d?)\\/(\\d\\d)\\/(\\d{4})$/", HELD],
  ['2c sent without its 0', DATE, "${d.padStart(2, '0')}`;\n  const at", "${d}`;\n  const at", HELD],
  // DECISION 3
  ['3a My report, the bare day', 'src/screens/client/ReportScreen.tsx', "{formatDate(w.date, 'short')}", '{w.date}', PAGES],
  ['3b the client file, the bare day', 'src/screens/coach/client-detail/ProgressTab.tsx', "{formatDate(log.date, 'short')}", '{log.date}', PAGES],
  ['3c the client file, the day before', 'src/screens/coach/client-detail/ProgressTab.tsx', "formatDate(log.date, 'short')", "formatDate(new Date(Date.parse(log.date) - 864e5).toISOString().slice(0, 10), 'short')", PAGES],
  ['3d the history, the bare first day', HIST, '{formatDate(r.start_date.slice(0, 10), "full")} to{" "}', '{r.start_date.slice(0, 10)} to{" "}', PAGES],
  ['3e the history, the first day twice', HIST, 'formatDate(r.end_date.slice(0, 10), "full")', 'formatDate(r.start_date.slice(0, 10), "full")', PAGES],
  ['3f the history without its years', HIST, 'formatDate(r.end_date.slice(0, 10), "full")', 'formatDate(r.end_date.slice(0, 10), "long")', PAGES],
  // DECISION 4
  ['4a a mile of 1,609 m', 'src/screens/client/wearables/wearablesTheme.ts', '1609.344', '1609', UNITS],
  ['4b a mile of 1,600 m', 'src/screens/client/wearables/wearablesTheme.ts', '1609.344', '1600', UNITS],
  ['4c a mile of 1,609.4 m', 'src/screens/client/wearables/wearablesTheme.ts', '1609.344', '1609.4', UNITS],
];

it('runs all', () => {
  const first = run('my box, Los Angeles', [BOX], { TZ: 'America/Los_Angeles' });
  (first || []).forEach((x) => say(clean(x.m)));
  for (const TZ of ['America/Santiago', 'Asia/Beirut', 'Pacific/Auckland']) run(`my days, ${TZ}`, [BOX], { TZ }, ['-t', 'each day of three years']);
  for (const TZ of ['America/Los_Angeles', 'Pacific/Auckland']) (run(`my page, ${TZ}`, [PAGE], { TZ }) || []).forEach((x) => say(clean(x.m)));
  (run('the builder files as they stand', [...HELD, ...PAGES, ...UNITS]) || []).forEach((x) => say(clean(x.m)));
  let red = 0;
  for (const [name, file, a, b, specs] of MUT) {
    const was = fs.readFileSync(file, 'utf8');
    if (was.split(a).length !== 2) { say(`${name}: TEXT STANDS ${was.split(a).length - 1} TIMES`); continue; }
    fs.writeFileSync(file, was.replace(a, () => b));
    try { const r = run(`BREAK ${name}`, specs); if (r && r.length) red += 1; } finally { fs.writeFileSync(file, was); }
  }
  say(`breaks red: ${red} of ${MUT.length}`);
}, 23 * 60_000);
