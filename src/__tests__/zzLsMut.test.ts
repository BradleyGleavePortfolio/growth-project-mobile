import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';

jest.setTimeout(20 * 60_000);
const P = 'src/screens/coach/calendar/WeekPage.tsx', S = 'src/screens/coach/CoachBookingInboxScreen.tsx', R = 'src/screens/coach/calendar/RequestCard.tsx';
const T = 'src/screens/coach/__tests__/', U = 'src/screens/coach/calendar/__tests__/';
const both = [`${T}coachWeek.test.tsx`, `${T}coachWeekGone.test.tsx`];
const M: [string, string, string, string, string[]][] = [
  ['L0 nothing changed, own probes', P, 'const TICK = 30_000;', 'const TICK = 30_000; ', [`${T}lsProbe.test.tsx`]],
  ['L1 an answer given in a row stands under Past sessions too', P, "by === 'card' && !open.some", '(by as string) !== "none" && !open.some', both],
  ['L2 an answer to one session closes the open row of another', P, 'setOpen((row) => (row?.p.s.id === s.id ? null : row));', 'setOpen(null);', both],
  ['L3 the page is not drawn anew when an answer is sent', S, '      ids.current.add(id);\n      draw();', '      ids.current.add(id);', both],
  ['L4 another week keeps the scroll to an old answer', P, 'setOpen(null); news.current = false; toTop(); go(weeks);', 'setOpen(null); toTop(); go(weeks);', both],
  ['L5 the link box goes when its session ends', P, "const link = row ? row.p.is !== 'mark' : !over;", 'const link = !over;', both],
  ['L6 a refusal under a row that has gone', P, 'why && id !== out && p.is', 'why && p.is', both],
  ['L7 a refusal under Missed', P, " && p.is !== 'missed' && !(box", ' && !(box', both],
  ['L8 a second session stays blocked by the first', S, 'onTheWay: (id: string) => ids.current.has(id),', 'onTheWay: (_id: string) => ids.current.size > 0,', both],
  ['L9 an answered session is never free again', S, 'ids.current.delete(id); if (here', 'if (here', both],
  ['L10 a gone row bears the mark of the next', P, "(p.is === 'now' && p.s.id !== out) || (!busyNow", "(p.is === 'now' || p.s.id === out) || (!busyNow", both],
  ['L11 a failed read says so over a line with no closing time as well', R, " : 'Not refreshed';", ' : line;', [`${T}coachWeek.test.tsx`]],
];
it('every change is noticed', () => {
  const bad: string[] = [];
  for (const [name, file, a, b, specs] of M) {
    const src = readFileSync(file, 'utf8');
    if (src.split(a).length !== 2) { bad.push(name); process.stdout.write(`MUT SKIP | ${name} | found ${src.split(a).length - 1}\n`); continue; }
    writeFileSync(file, src.replace(a, () => b));
    const r = spawnSync('npx', ['jest', '--ci', '--maxWorkers=2', ...specs], { encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, JEST_WORKER_ID: undefined, FORCE_COLOR: '0' } as unknown as NodeJS.ProcessEnv });
    writeFileSync(file, src);
    const said = `${r.stdout}${r.stderr}`;
    const red = [...new Set(said.split('\n').filter((l) => /^ {2}\u25cf (?!Console)/.test(l)).map((l) => l.slice(4)))];
    if (name.startsWith('L0')) process.stdout.write(`${said.split('\n').filter((l) => /^PROBE/.test(l)).join('\n')}\n${red.length ? said.slice(0, 12000) : ''}\n`);
    process.stdout.write(`MUT ${red.length ? 'RED' : 'GREEN'} | ${name} | ${said.match(/^Tests: .*$/m)?.[0] ?? said.slice(-400)} | ${red.slice(0, 3).join(' ## ')}\n`);
    if (name.startsWith('L0') ? red.length : !red.length || /failed to run/.test(red.join())) bad.push(name);
  }
  expect(bad).toEqual([]);
});
