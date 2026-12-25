/** @jest-environment node */
// Throwaway: each part undone once. Never committed to the job's branch.
import { spawn, execSync } from 'child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
const C = 'src/screens/coach/calendar/', PAGE = `${C}MonthPage.tsx`, WEEK = `${C}WeekPage.tsx`, FN = `${C}calendarMonth.ts`, LINE = `${C}CalendarTimeline.tsx`, HOOK = 'src/hooks/useCoachMonth.ts', API = 'src/api/schedulingApi.ts';
const page = `${C}__tests__/monthPage.test.tsx`, phone = `${C}__tests__/monthOnPhone.test.tsx`, la = `${C}__tests__/calendarMonth.losAngeles.test.ts`, ko = `${C}__tests__/calendarMonth.kolkata.test.ts`, api = 'src/api/__tests__/schedulingApi.test.ts';
type M = [string, string, string, string, string[]];
const move = `${C}__tests__/moveInRow.test.tsx`;
const LIST: M[] = [
  ['8258 C1 the answer comes into sight at the old place', WEEK, ' && +p.start === open.moved', '', [move]],
  ['13a the month says from where a session was moved', FN, ', moved_from_start_at: null', '', [page]],
  ['13b a session moved here has no kind', FN, ' ?? (s as Partial<CoachingSession>).title', '', [page]],
];
const BASE: M[] = [page, move].map((s) => [`00 nothing undone ${s.split('/').pop()}`, FN, '', '', [s]]);
const ONLY = '.';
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
    return done(`${cases.length ? '' : `DID NOT RUN ${all.map((r) => r.message.slice(0, 300)).join(' ')} `}ran ${cases.length} red ${red.length} ${JSON.stringify(red.slice(0, 4))}`);
  });
});
it('undoes each part once', async () => {
  for (const dir of dirs) { mkdirSync(dir, { recursive: true }); execSync(`tar --exclude=./node_modules --exclude=./.git -cf - . | tar -xf - -C ${dir} && ln -s ${process.cwd()}/node_modules ${dir}/node_modules`, { shell: '/bin/bash' }); }
  const lines: string[] = [];
  const queue: M[] = [...BASE, ...LIST.filter(([name]) => new RegExp(ONLY).test(name))];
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
