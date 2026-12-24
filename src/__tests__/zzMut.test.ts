import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';

jest.setTimeout(24 * 60_000);
const P = 'src/screens/coach/calendar/WeekPage.tsx', S = 'src/screens/coach/CoachBookingInboxScreen.tsx', C = 'src/screens/coach/calendar/calendarWeek.ts';
const R = 'src/screens/coach/calendar/RequestCard.tsx', L = 'src/screens/coach/calendar/RequestsSection.tsx';
const T = 'src/screens/coach/__tests__/', U = 'src/screens/coach/calendar/__tests__/';
const week = [`${T}coachWeek.test.tsx`], gone = [`${T}coachWeekGone.test.tsx`], phone = [`${U}weekOnPhone.test.tsx`], answers = [`${U}answersOnPhone.test.tsx`], words = [`${U}calendarWeek.test.ts`], lists = [`${U}requestsSection.test.tsx`];
const M: [string, string, string, string, string[]][] = [
  ['2g the refusal of Cancel only in its own box', P, "&& !(box && link && why.by === 'link') ?", "&& why.by !== 'link' ?", week],
  ['2h the refusal of Cancel twice in an open row', P, " && !(box && link && why.by === 'link') ?", ' ?', week],
  ['2l Cancel refused in a box says nothing once the session has gone or is done', P, "why?.by === 'link' ? why.n.text : undefined", "why?.by === 'link' && id !== out && p.is !== 'done' ? why.n.text : undefined", gone],
  ['3a a refusal under Done', P, "why && id !== out && p.is !== 'done' && p.is !== 'missed' &&", 'why &&', [...week, ...gone]],
];
it('every change is noticed', () => {
  const bad: string[] = [];
  for (const [name, file, a, b, specs] of M) {
    const src = readFileSync(file, 'utf8');
    if (src.split(a).length !== 2) { bad.push(name); process.stdout.write(`MUT SKIP | ${name} | found ${src.split(a).length - 1}\n`); continue; }
    let out = src.replace(a, () => b);
    if (name.startsWith('2c')) out = out.replace('{ p, at: Date.now() }));', '{ p, at: Date.now() })); };');
    writeFileSync(file, out);
    const r = spawnSync('npx', ['jest', '--ci', '--maxWorkers=2', ...specs], { encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, JEST_WORKER_ID: undefined, FORCE_COLOR: '0' } as unknown as NodeJS.ProcessEnv });
    writeFileSync(file, src);
    const said = `${r.stdout}${r.stderr}`;
    const red = [...new Set(said.split('\n').filter((l) => /^ {2}● (?!Console)/.test(l)).map((l) => l.slice(4)))];
    const tests = said.match(/^Tests: .*$/m)?.[0] ?? said.slice(-400);
    if (!red.length || /failed to run/.test(red.join())) bad.push(name);
    process.stdout.write(`MUT ${red.length ? 'RED' : 'GREEN'} | ${name} | ${tests} | ${red.slice(0, 3).join(' ## ')}\n`);
  }
  expect(bad).toEqual([]);
});
