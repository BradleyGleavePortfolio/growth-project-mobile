/** @jest-environment node */
// Throwaway: each new condition is undone once. Never committed.
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
const D = 'src/screens/coach/calendar/', M = 'moveInRow.test.tsx', W = 'calendarWeek.test.ts', Y = 'calendarDay.test.ts';
const run = (spec: string, only: string) => {
  const out = `/tmp/mut-${Date.now()}.json`;
  spawnSync('npx', ['jest', `${D}__tests__/${spec}`, '--runInBand', '--silent', '--json', `--outputFile=${out}`, '-t', only], { encoding: 'utf8', maxBuffer: 1 << 28 });
  const all = JSON.parse(readFileSync(out, 'utf8')).testResults[0];
  const ran = all.assertionResults.filter((a: { status: string }) => a.status !== 'pending');
  const red = ran.filter((a: { status: string }) => a.status === 'failed').map((a: { title: string }) => a.title.slice(0, 130));
  return `ran ${ran.length} red ${red.length} ${JSON.stringify(red.slice(0, 3))}${ran.length ? '' : ` ${String(all.message).slice(0, 300)}`}`;
};
const RULE = "row.moved < +monday || row.moved >= +dayAt(monday, 7)", ONE = 'text at 1(.3)?, from Jan 1[36] to Jan 1[46], 5 others';
const CASES: [string, string, string, string, string, string][] = [
  ['D4 Day: at the right, of the next one too', 'calendarDay.ts', 'w.moved && stood && fits', 'w.moved && fits', Y, 'the words of a block'],
  ['D8 Day: the start does not go then', 'calendarDay.ts', '...(stood ? [parts.slice(-2, -1)] : [])', '', Y, 'the words of a block'],
  ['D9 Day: the minutes go too', 'calendarDay.ts', '...(stood ? [parts.slice(-2, -1)] : [])', 'parts.slice(-2, -1)', Y, 'the words of a block'],
];
it('undoes each once', () => {
  const lines = [`BASE ${W} ${run(W, '')}`, `BASE ${Y} ${run(Y, '')}`];
  for (const [name, file, from, to, spec, only] of CASES) {
    const old = readFileSync(D + file, 'utf8');
    if (old.split(from).length !== 2) { lines.push(`${name}: NOT FOUND ONCE`); continue; }
    writeFileSync(D + file, old.replace(from, () => to));
    try { lines.push(`${name}: ${run(spec, only)}`); } catch (e) { lines.push(`${name}: DID NOT RUN ${String(e).slice(0, 200)}`); } finally { writeFileSync(D + file, old); }
  }
  throw new Error(`\nMUT ${lines.join('\nMUT ')}\nEND`);
}, 1_300_000);
