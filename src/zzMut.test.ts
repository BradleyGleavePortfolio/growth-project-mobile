/** @jest-environment node */
// Throwaway: each part undone once. Never committed to the job's branch.
import { spawn, execSync } from 'child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
const C = 'src/screens/coach/calendar/', PAGE = `${C}MonthPage.tsx`, WEEK = `${C}WeekPage.tsx`, FN = `${C}calendarMonth.ts`, LINE = `${C}CalendarTimeline.tsx`, HOOK = 'src/hooks/useCoachMonth.ts', API = 'src/api/schedulingApi.ts';
const page = `${C}__tests__/monthPage.test.tsx`, phone = `${C}__tests__/monthOnPhone.test.tsx`, la = `${C}__tests__/calendarMonth.losAngeles.test.ts`, ko = `${C}__tests__/calendarMonth.kolkata.test.ts`, api = 'src/api/__tests__/schedulingApi.test.ts';
type M = [string, string, string, string, string[]];
const move = `${C}__tests__/moveInRow.test.tsx`;
const ls = `${C}__tests__/ls1271Month.test.tsx`, lo = `${C}__tests__/lo1271Sight.btest.test.tsx`;
const LIST: M[] = [
  ['R1a the pressed row is not brought into sight', WEEK, 'if (seek.current === id) { show(whole); if', 'if (seek.current === id) { if', [lo, phone]],
  ['R1b an opened row brings only what it opened', WEEK, '((here || sought) && whole)', '(here && whole)', [phone]],
  ['R1c it is brought again and again', WEEK, ' if (!box && !bare) seek.current = null;', '', [phone]],
  ['R1d another week or day does not end the search', WEEK, 'news.current = false; seek.current = null; toTop();', 'news.current = false; toTop();', [phone]],
  ['R1e a press on another row does not end the search', WEEK, '{ seek.current = null; setOpen((row) => (row && !row.moved', '{ setOpen((row) => (row && !row.moved', [phone]],
  ['R2a its link box is there before the week holds it', WEEK, 'const bare = lacks && open?.p.s.id === id;', 'const bare = false;', [page]],
  ['R2b the week is not read at once', WEEK, 'setVisits((n) => n + 1);', '', [page]],
  ['R2c it never becomes a row pressed on Week', WEEK, 'if (open && found && week.readAt >= open.at) setOpen', 'if (false as boolean && open && found) setOpen', [page]],
  ['R2d it does so before a read after the press', WEEK, 'if (open && found && week.readAt >= open.at) setOpen', 'if (open && found) setOpen', [page]],
  ['R2e also one that is done stays open', WEEK, 'setOpen(offers(found) ? { p: found, at: open.at } : null)', 'setOpen({ p: found, at: open.at })', [page]],
  ['R2f one that is done opens a link box', WEEK, "row.p.is === 'coming' || row.p.is === 'now' : !over", "row.p.is !== 'mark' : !over", [page]],
  ['R3a a 404 of an earlier time takes the tab away', HOOK, 'if (on && !gone', 'if (!gone', [ls]],
  ['R3b a failure of an earlier time is said', HOOK, 'if (on && isError', 'if (isError', [ls]],
  ['R4a read while another page is in front', WEEK, "tab === 'month' && inView)", "tab === 'month')", [ls]],
  ['R4b back in view it is asked twice', WEEK, 'month.refetch({ cancelRefetch: false })', 'month.refetch()', [page]],
  ['R5 a move reads as a new request', PAGE, 'rowWords(s ? { ...p, s } : p,', 'rowWords(p,', [page]],
  ['R6a the list opens at its top', PAGE, 'const due = useRef(large);', 'const due = useRef(false);', [phone]],
  ['R6b Today leaves the day closed', PAGE, '    setShut(null);\n', '', [phone]],
  ['R6c Today does not bring the row', PAGE, '    due.current = true;\n', '', [phone]],
  ['R6d the row is brought again and again', PAGE, '{ due.current = false; show(sight.current); }', '{ show(sight.current); }', [phone]],
  ['R6e the grid opens on its day too', PAGE, 'const due = useRef(large);', 'const due = useRef(true);', [phone]],
  ['R6f Today moves the grid', PAGE, 'if (!large || seen.current === home) return;', 'if (seen.current === home) return;', [phone]],
];
const BASE: M[] = [page, phone, ls, lo].map((s) => [`00 nothing undone ${s.split('/').pop()}`, FN, '', '', [s]]);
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
