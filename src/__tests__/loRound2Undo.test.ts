/** Seat LO, round 2: each point of the DECISION undone once, the named tests run again. Alone in its process (-i). Never merged. */
import * as fs from 'fs';
import * as path from 'path';
import { spawnSync } from 'child_process';

jest.setTimeout(1_300_000);
const ROOT = path.join(__dirname, '../..');
const say = (line: string) => fs.writeSync(1, `LO2U| ${line}\n`);
const DATE = 'src/utils/date.ts';
const P = 'src/screens/coach/programs/__tests__/';
const BOX = ['src/utils/__tests__/typedDate.test.ts', `${P}ProgramAssign.typedDate.test.tsx`, `${P}ProgramAssign.editInPlace.test.tsx`, `${P}ProgramAssign.middleOfDate.test.tsx`];
const PAGES = ['src/__tests__/usDates.test.tsx', 'src/__tests__/reportScreen133.test.tsx', 'src/screens/coach/client-detail/__tests__/ProgressTab.test.tsx', `${P}programHistoryRemove.test.tsx`];
const REPORT = 'src/screens/client/ReportScreen.tsx';
const TAB = 'src/screens/coach/client-detail/ProgressTab.tsx';
const HISTORY = 'src/screens/coach/programs/ProgramHistoryScreen.tsx';
const THEME = 'src/screens/client/wearables/wearablesTheme.ts';
const UNITS = ['src/__tests__/usUnits.test.tsx'];

const OLD = (fix: string) => `export function typeDate(next: string, prev = ''): string {
  if (prev === \`\${next}/\`) return next.slice(0, -1);
  if (next.length < prev.length) {
    let same = 0;
    while (same < next.length && next[same] === prev[same]) same += 1;
    if (prev.endsWith(next.slice(same))) return next;
  }
  ${fix}
  const parts = next.split(/[/.-]+/).map((part) => part.replace(/\\D/g, ''));
  let box = '';
  for (let i = 0; i < 2; i += 1) {
    let part = parts[i] ?? '';
    if (part.length > 2) {
      parts[i + 1] = part.slice(2) + (parts[i + 1] ?? '');
      part = part.slice(0, 2);
    }
    if (part.length === 1 && parts.length > i + 1) part = \`0\${part}\`;
    if (part.length < 2) return box + part;
    box += \`\${part}/\`;
  }
  return box + (parts[2] ?? '').slice(0, 4);
}
`;
const LO = `{ const was = prev.split('/'); const now = next.split('/'); if (was.length === 3 && /^\\d{0,2}\\/\\d{0,2}\\/\\d{0,4}$/.test(next) && was.filter((p, i) => p !== now[i]).length === 1) return next; }`;
const LS = `if (next.length === prev.length + 1) { let s = 0; while (s < prev.length && next[s] === prev[s]) s += 1; if (next.slice(s + 1) === prev.slice(s) && prev[s] === '/') return next; }`;
const whole = (fix: string) => (text: string) => text.replace(/export function typeDate\([\s\S]*?\n}\n/, () => OLD(fix));
const swap = (a: string, b: string) => (text: string) => text.split(a).join(b);

const UNDO: [string, string, (text: string) => string, string[]][] = [
  ['1 the box of b5cd2baa', DATE, whole(''), BOX],
  ['1 b5cd2baa with the fix of LO', DATE, whole(LO), BOX],
  ['1 b5cd2baa with the fix of LS', DATE, whole(LS), BOX],
  ['1 a 0 by itself in place', DATE, swap('return y && pasted ?', 'return y ?'), BOX],
  ['1 a digit in place goes through the keys of the end', DATE, swap('if (before === prev || (/\\d$/.test(next) && typed === prev)) return keyAtEnd(/\\D/.test(before) ? prev : typed, next.slice(-1));', 'if (put0(next)) return [...next].reduce(keyAtEnd, "");\n  function put0(t: string) { return /\\d$/.test(t); }'), BOX],
  ['1 a slash away takes a digit in the middle of a year not yet typed', DATE, swap('withSlash(next) === prev)', 'prev === `${next}/`)'), BOX],
  ['1 no limit of ten letters', 'src/screens/coach/programs/ProgramAssignScreen.tsx', swap('maxLength={10}', 'maxLength={20}'), BOX],
  ['1 a pasted date keeps its time out no more', DATE, swap('(\\d{4})(?!\\d)/.exec(next.replace', '(\\d{4})$/.exec(next.replace'), BOX],
  ['1 a year of two digits with a time becomes a year', DATE, swap('[/.-](\\d{4})(?!\\d)/.exec(next.replace', '[/.-](\\d\\d ?\\d\\d)/.exec(next.replace'), BOX],
  ['2 a month needs two digits', DATE, swap('/^(\\d\\d?)\\/(\\d\\d?)\\/(\\d{4})$/', '/^(\\d\\d)\\/(\\d\\d?)\\/(\\d{4})$/'), BOX],
  ['2 a day needs two digits', DATE, swap('/^(\\d\\d?)\\/(\\d\\d?)\\/(\\d{4})$/', '/^(\\d\\d?)\\/(\\d\\d)\\/(\\d{4})$/'), BOX],
  ['2 February 30 passes', DATE, swap('return at.toISOString().slice(0, 10) === iso ? iso : null;', 'return at ? iso : null;'), BOX],
  ['3 My report, the bare day', REPORT, swap("formatDate(w.date, 'short')", 'w.date'), PAGES],
  ['3 the client file, the bare day', TAB, swap("formatDate(log.date, 'short')", 'log.date'), PAGES],
  ['3 the history, first day bare', HISTORY, swap('formatDate(r.start_date.slice(0, 10), "full")', 'r.start_date.slice(0, 10)'), PAGES],
  ['3 the history, last day bare', HISTORY, swap('formatDate(r.end_date.slice(0, 10), "full")', 'r.end_date.slice(0, 10)'), PAGES],
  ['3 the history without its years', HISTORY, swap('"full"', '"long"'), PAGES],
  ['3 the client file, the long form', TAB, swap("formatDate(log.date, 'short')", 'formatDate(log.date)'), PAGES],
  ['4 a mile of 1609.34 m', THEME, swap('= 1609.344;', '= 1609.34;'), UNITS],
  ['4 a mile of 1609.35 m', THEME, swap('= 1609.344;', '= 1609.35;'), UNITS],
  ['4 a mile of 1609 m', THEME, swap('= 1609.344;', '= 1609;'), UNITS],
];

it('each undone once', () => {
  const green: string[] = [];
  const bare = (name: string, specs: string[]) => {
    const out = path.join(ROOT, 'node_modules/.cache-lo2.json');
    fs.rmSync(out, { force: true });
    const r = spawnSync(process.execPath, ['node_modules/jest/bin/jest.js', '--ci', '--json', `--outputFile=${out}`, ...specs], { cwd: ROOT, encoding: 'utf8', timeout: 180_000, maxBuffer: 1 << 28 });
    if (!fs.existsSync(out)) { say(`${name}: NO RESULT ${r.status} ${String(r.stderr).slice(-400)}`); return -1; }
    const j = JSON.parse(fs.readFileSync(out, 'utf8'));
    type T = { assertionResults: { status: string; fullName: string }[]; name: string; message: string };
    const red = (j.testResults as T[]).flatMap((t) => t.assertionResults.filter((a) => a.status === 'failed').map((a) => `${path.basename(t.name)}: ${a.fullName}`));
    const broken = (j.testResults as T[]).filter((t) => t.assertionResults.length === 0).map((t) => `${path.basename(t.name)} DID NOT RUN ${t.message.slice(0, 200)}`);
    say(`${name}: ${red.length} red of ${j.numTotalTests}`);
    [...broken, ...red.slice(0, 4)].forEach((x) => say(`     ${x.slice(0, 190)}`));
    return red.length;
  };
  bare('nothing undone', [...BOX, ...PAGES, ...UNITS]);
  for (const [name, file, change, specs] of UNDO) {
    const at = path.join(ROOT, file);
    const text = fs.readFileSync(at, 'utf8');
    const next = change(text);
    if (next === text) { say(`${name}: NOT PUT IN`); green.push(name); continue; }
    try {
      fs.writeFileSync(at, next);
      if (bare(name, specs) < 1) green.push(name);
    } finally {
      fs.writeFileSync(at, text);
    }
  }
  say(`green: ${green.length ? green.join('; ') : 'none'}`);
  expect(green).toEqual([]);
});
