/** Throwaway, never committed to the branch: each part of the step undone once, in a child run of the suites that hold it. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';

jest.setTimeout(25 * 60_000);
const W = 'src/screens/coach/calendar/WeekPage.tsx', P = 'src/screens/coach/CoachBookingInboxScreen.tsx';
const T = 'src/screens/coach/__tests__/', U = 'src/screens/coach/calendar/__tests__/';
const all = [`${T}coachWeek.test.tsx`, `${T}coachWeekGone.test.tsx`, `${T}coachCalendarStyleC.test.tsx`, `${U}dayPage.test.tsx`];
const M: [string, string, string, string][] = [
  ['0 nothing changed', W, 'const TICK = 30_000;', 'const TICK = 30_000; '],
  ['2b a refusal in the open box is said by the box as well', P, "setMessage(onAnswer && (n.status || n.tone === 'error') ? null : n.text);", 'setMessage(onAnswer && n.status ? null : n.text);'],
  ['2e a link that was taken leaves the old refusal', W, 'setSaid(({ [s.id]: _over, ...rest }) => rest); return;', 'return;'],
  ['2h the draft never goes', P, "n.tone === 'ok' && all.current", 'false as boolean'],
  ['2i the draft goes with a refusal', P, "n.tone === 'ok' && all.current", 'all.current'],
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
