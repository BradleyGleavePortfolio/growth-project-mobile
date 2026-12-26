/** @jest-environment node */
// Throwaway: each part undone once. Never committed to the job's branch.
import { spawn, execSync } from 'child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
const P = 'src/screens/coach/session/', PAGE = `${P}CoachBookScreen.tsx`, ROWS = `${P}BookRows.tsx`, FN = `${P}bookSession.ts`, HOOK = 'src/hooks/useCoachBooking.ts', NAV = 'src/navigation/CoachNavigator.tsx', WEEK = 'src/screens/coach/calendar/WeekPage.tsx', API = 'src/api/schedulingApi.ts', ERR = 'src/calendar/schedulingErrors.ts', DET = 'src/screens/coach/ClientDetailScreen.tsx', SUM = 'src/screens/coach/client-detail/SummaryTab.tsx';
const T = { page: [`${P}__tests__/coachBook.test.tsx`], fn: [`${P}__tests__/bookSession.test.ts`], door: ['src/navigation/__tests__/bookDoor.test.tsx'], file: ['src/screens/coach/__tests__/ClientFileNudgeGateNGM.test.tsx'] };
type M = [string, string, string, string, string[]];
const LIST: M[] = [
  ['00 nothing undone', PAGE, 'const tells = ready || busy;', 'const tells = ready || busy;', T.page],
  ["73 it turns at every look", PAGE, "open !== 'time' && !look.dates && !look.failed;", "open !== 'time' && !look.fresh && !look.failed;", T.page],
  ["74 it turns after a look that failed", PAGE, "!look.dates && !look.failed;", "!look.dates;", T.page],
  ["76 it turns without a type", PAGE, "const looking = !!client && !!kind && !!stands", "const looking = !!client && !!stands", T.page],
  ["85 brought under an open row", PAGE, "said={!open && (look.fresh || look.failed)}", "said={look.fresh || look.failed}", T.page],
  ["86 brought while it is an old one", PAGE, "said={!open && (look.fresh || look.failed)}", "said={!open}", T.page],
];
const part = Number(process.env.ZZ_PART ?? 0);
const jobs = LIST.filter((_, i) => i % PARTS() === part);
function PARTS() { return Number(process.env.ZZ_PARTS ?? 1); }
const dirs = [0, 1, 2, 3].map((i) => `/tmp/zz${i}`);
const run = (dir: string, specs: string[]) => new Promise<string>((done) => {
  const out = `${dir}/zz-${Date.now()}-${Math.random()}.json`;
  const child = spawn('npx', ['jest', ...specs, '--runInBand', '--silent', '--json', `--outputFile=${out}`], { cwd: dir, stdio: 'ignore' });
  child.on('exit', () => {
    if (!existsSync(out)) return done('NO RESULT');
    const all = JSON.parse(readFileSync(out, 'utf8')).testResults as { message: string; assertionResults: { status: string; title: string }[] }[];
    const cases = all.flatMap((r) => r.assertionResults);
    const red = cases.filter((a) => a.status === 'failed').map((a) => a.title.slice(0, 110));
    return done(`${cases.length ? '' : `DID NOT RUN ${all.map((r) => r.message.slice(0, 300)).join(' ')} `}ran ${cases.length} red ${red.length} ${JSON.stringify(red.slice(0, 6))}`);
  });
});
it('undoes each part once', async () => {
  let types = '';
  try { types = execSync('node --max-old-space-size=8192 node_modules/typescript/bin/tsc --noEmit --extendedDiagnostics', { encoding: 'utf8', maxBuffer: 1e8 }); types = `TYPES OK ${(types.match(/(Memory used|Files|Check time|Instantiations):.*/g) ?? []).join(' ')}`; }
  catch (e) { types = `TYPES RED ${String((e as { stdout?: string }).stdout ?? e).slice(0, 3000)}`; }
  for (const dir of dirs) { mkdirSync(dir, { recursive: true }); execSync(`tar --exclude=./node_modules --exclude=./.git -cf - . | tar -xf - -C ${dir} && ln -s ${process.cwd()}/node_modules ${dir}/node_modules`, { shell: '/bin/bash' }); }
  const lines: string[] = [];
  const queue: M[] = [...jobs];
  await Promise.all(dirs.map(async (dir) => {
    for (let m = queue.shift(); m; m = queue.shift()) {
      const [name, file, from, to, specs] = m;
      const old = readFileSync(`${dir}/${file}`, 'utf8');
      if (old.split(from).length !== 2) { lines.push(`${name}: NOT FOUND ${old.split(from).length - 1}`); continue; }
      writeFileSync(`${dir}/${file}`, old.split(from).join(to));
      lines.push(`${name}: ${await run(dir, specs)}`);
      writeFileSync(`${dir}/${file}`, old);
    }
  }));
  throw new Error(`\nZZBEGIN\n${types}\n${lines.sort().join('\n')}\nZZEND`);
}, 1_400_000);
