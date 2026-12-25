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
  ['A1 the answer is not drawn', 'WeekPage.tsx', '{here ? <Text style={[typography.bodySmall, cardStyles.grey]}>{here}</Text> : null}', '{null}', M, ONE],
  ['A2 it is drawn at the old place too', 'WeekPage.tsx', '!stood && open?.p.s.id === id', 'open?.p.s.id === id', M, 'brings it back from another week'],
  ['A3 not brought into sight', 'WeekPage.tsx', 'onGrow: (block, whole) => bring((here && whole) || block, !mine)', 'onGrow: (block) => { if (!here) bring(block, !mine); }', M, ONE],
  ['A4 the answer is brought, not the row with it', 'WeekPage.tsx', '(here && whole) || block', 'block', M, 'whole on the screen'],
  ['B1 another start is no matter', 'WeekPage.tsx', '+there.start === row.moved', 'true', M, '3: calendar-tab'],
  ['B2 gone from this week is no matter', 'WeekPage.tsx', RULE, 'true', M, '3: calendar-tab'],
  ['B3 a time before this week', 'WeekPage.tsx', RULE, 'row.moved >= +dayAt(monday, 7)', M, '3: in the week after'],
  ['B4 a time after this week', 'WeekPage.tsx', RULE, 'row.moved < +monday', M, 'brings it back from another week'],
  ['B5 judged at every drawing', 'WeekPage.tsx', '}, [data]); // eslint', '}); // eslint', M, '1, 3: calendar-tab'],
  ['C1 today: moved, on the answer too', 'WeekPage.tsx', 'moved: answer ? null : words.moved', 'moved: words.moved', M, 'once more, or cancels it'],
  ['C2 today: the line is not drawn', 'CalendarTimeline.tsx', '{moved ? <Facts', '{moved && !title ? <Facts', M, '2: moved within today'],
  ['C3 today: never moved', 'calendarWeek.ts', "is === 'coming' || is === 'now' ? movedWords(s, name, now) : null", 'null as string | null', W, 'moved '],
  ['C4 today: over and asked too', 'calendarWeek.ts', "is === 'coming' || is === 'now' ? movedWords(s, name, now) : null", 'movedWords(s, name, now)', W, 'moved '],
  ['C5 today: not while under way', 'calendarWeek.ts', "is === 'coming' || is === 'now' ? movedWords", "is === 'coming' ? movedWords", W, 'moved '],
  ['C6 not said of the next one', 'calendarWeek.ts', 'clock(start), moved, soon', 'clock(start), soon', W, 'moved '],
  ['C7 not said of the others', 'calendarWeek.ts', 'kindOf(s), moved, line', 'kindOf(s), line', W, 'moved '],
  ['D1 Day: one that has gone', 'calendarDay.ts', 'moved: out ? null : moved', 'moved', Y, 'the words of a block'],
  ['D2 Day: not in the line', 'calendarDay.ts', 'if (moved) more.unshift', 'if (moved && !line) more.unshift', Y, 'the words of a block'],
  ['D3 Day: the link is no more seen', 'calendarDay.ts', "more.includes('no call link yet')", "more[0] === 'no call link yet'", Y, 'the words of a block'],
  ['D4 Day: at the right, of the next one too', 'calendarDay.ts', 'w.moved && stood && fits', 'w.moved && fits', Y, 'the words of a block'],
  ['D5 Day: at the right without room', 'calendarDay.ts', 'w.moved && stood && fits(w.short, wide(w.moved, small))', 'w.moved && stood', Y, 'the words of a block'],
  ['D6 Day: never at the right', 'DayPage.tsx', '{shown.word}', '{words.right}', M, '2: a short one'],
  ['D7 Day: the link does not go first', 'calendarDay.ts', '[parts, parts.slice(0, -1), ', '[parts, ', Y, 'the words of a block'],
  ['D8 Day: the start does not go then', 'calendarDay.ts', '...(stood ? [parts.slice(-2, -1)] : [])', '', Y, 'the words of a block'],
  ['D9 Day: the minutes go too', 'calendarDay.ts', '...(stood ? [parts.slice(-2, -1)] : [])', 'parts.slice(-2, -1)', Y, 'the words of a block'],
  ['D10 Day: more lines than there is room for', 'calendarDay.ts', 'n <= most', 'n <= 9', Y, 'the words of a block'],
];
it('undoes each once', () => {
  const lines = [`BASE ${W} ${run(W, '')}`, `BASE ${Y} ${run(Y, '')}`, `BASE ${M} ${run(M, 'FIX ROUND 1')}`];
  for (const [name, file, from, to, spec, only] of CASES) {
    const old = readFileSync(D + file, 'utf8');
    if (old.split(from).length !== 2) { lines.push(`${name}: NOT FOUND ONCE`); continue; }
    writeFileSync(D + file, old.replace(from, () => to));
    try { lines.push(`${name}: ${run(spec, only)}`); } catch (e) { lines.push(`${name}: DID NOT RUN ${String(e).slice(0, 200)}`); } finally { writeFileSync(D + file, old); }
  }
  throw new Error(`\nMUT ${lines.join('\nMUT ')}\nEND`);
}, 1_300_000);
