/** Throwaway, never committed to the branch: each part of the step undone once, in a child run of the suites that hold it. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';

jest.setTimeout(25 * 60_000);
const W = 'src/screens/coach/calendar/WeekPage.tsx', P = 'src/screens/coach/CoachBookingInboxScreen.tsx';
const T = 'src/screens/coach/__tests__/', U = 'src/screens/coach/calendar/__tests__/';
const all = [`${T}coachWeek.test.tsx`, `${T}coachWeekGone.test.tsx`, `${T}coachCalendarStyleC.test.tsx`, `${U}dayPage.test.tsx`];
const M: [string, string, string, string][] = [
  ['0 nothing changed', W, 'const TICK = 30_000;', 'const TICK = 30_000; '],
  ['1 the old words', W, "'No longer at this time.'", "'No longer in your calendar.'"],
  ['2a the page does not hear the answer to Save', P, 'delete keyboard.drafts.current[session.id]; hear(n); }', 'delete keyboard.drafts.current[session.id]; setMessage(n.text); }'],
  ['2b a refusal in the open box is said by the box as well', P, "setMessage(onAnswer && (n.status || n.tone === 'error') ? null : n.text);", 'setMessage(onAnswer && n.status ? null : n.text);'],
  ['2c on the lists nobody says a refusal', P, "onAnswer && (n.status || n.tone === 'error')", "(n.status || n.tone === 'error')"],
  ['2d a link that was taken has no words', P, "(n.status || n.tone === 'error') ? null", 'true ? null'],
  ['2e a link that was taken leaves the old refusal', W, 'setSaid(({ [s.id]: _over, ...rest }) => rest); return;', 'return;'],
  ['2f a link that was taken is heard as a refusal', W, "if (!n.status && n.tone === 'ok')", 'if (false as boolean)'],
  ['2g the draft goes also from a closed box', P, "n.tone === 'ok' && all.current", "n.tone === 'ok'"],
  ['2h the draft never goes', P, "n.tone === 'ok' && all.current", 'false as boolean'],
  ['2i the draft goes with a refusal', P, "n.tone === 'ok' && all.current", 'all.current'],
  ['2j the buttons do not know that an answer is on its way', P, 'const busy = answers.onTheWay(session.id);\n  const inUse', 'const busy = false;\n  const inUse'],
  ['3.1 one on its way holds every session', P, 'onTheWay: (id: string) => ids.current.has(id),', 'onTheWay: (_id: string) => ids.current.size > 0,'],
  ['3.2 a gone row bears the mark of the next', W, "(p.is === 'now' && p.s.id !== out) || (!busyNow", "(p.is === 'now' || p.s.id === out) || (!busyNow"],
  ['3.3 a refusal under Missed', W, " && p.is !== 'missed' && !(box", ' && !(box'],
  ['3.4 a refusal under a row that has gone', W, 'why && id !== out && p.is', 'why && p.is'],
  ['3.5 another week keeps the scroll to an old answer', W, 'setOpen(null); news.current = false; toTop(); go(weeks);', 'setOpen(null); toTop(); go(weeks);'],
  ['3.6 the link box goes when its session ends', W, "const link = row ? row.p.is !== 'mark' : !over;", 'const link = !over;'],
];
it('every break is noticed', () => {
  const bad: string[] = [];
  for (const [name, file, a, b] of M) {
    const src = readFileSync(file, 'utf8');
    if (src.split(a).length !== 2) { bad.push(name); process.stdout.write(`FAIL SKIP | ${name} | found ${src.split(a).length - 1}\n`); continue; }
    writeFileSync(file, src.replace(a, () => b));
    const r = spawnSync('npx', ['jest', '--ci', ...all], { encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, JEST_WORKER_ID: undefined, FORCE_COLOR: '0' } as unknown as NodeJS.ProcessEnv });
    writeFileSync(file, src);
    const said = `${r.stdout}${r.stderr}`;
    const red = [...new Set(said.split('\n').filter((l) => /^ {2}\u25cf (?!Console)/.test(l)).map((l) => l.slice(4)))];
    process.stdout.write(`PASS ${red.length ? 'RED' : 'GREEN'} | ${name} | ${said.match(/^Tests: .*$/m)?.[0] ?? said.slice(-400)} | ${red.map((x) => x.slice(0, 170)).slice(0, 5).join(' ## ')}\n`);
    if (name.startsWith('0') ? red.length : !red.length || /failed to run/.test(red.join())) bad.push(name);
  }
  expect(bad).toEqual([]);
});
