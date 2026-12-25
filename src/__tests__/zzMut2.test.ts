/** @jest-environment node */
// Throwaway: each part undone once. Never committed to the job's branch.
import { spawn, execSync } from 'child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
const P = 'src/screens/coach/session/', PAGE = `${P}CoachBookScreen.tsx`, ROWS = `${P}BookRows.tsx`, FN = `${P}bookSession.ts`, HOOK = 'src/hooks/useCoachBooking.ts', NAV = 'src/navigation/CoachNavigator.tsx', WEEK = 'src/screens/coach/calendar/WeekPage.tsx', API = 'src/api/schedulingApi.ts', ERR = 'src/calendar/schedulingErrors.ts', DET = 'src/screens/coach/ClientDetailScreen.tsx', SUM = 'src/screens/coach/client-detail/SummaryTab.tsx';
const T = { page: [`${P}__tests__/coachBook.test.tsx`], fn: [`${P}__tests__/bookSession.test.ts`], door: ['src/navigation/__tests__/bookDoor.test.tsx'], file: ['src/screens/coach/__tests__/ClientFileNudgeGateNGM.test.tsx'] };
type M = [string, string, string, string, string[]];
const LIST: M[] = [
  ['04 the page has a second bar', NAV, 'component={CoachBookScreen} options={{ headerShown: false }} layout', 'component={CoachBookScreen} layout', T.door],
  ['04b the strip behind the clock comes from the navigator too', NAV, ' layout={({ children }) => <>{children}</>} />', ' />', ['src/navigation/__tests__/coachForestBars.test.tsx']],
  ['14 the search from 9', ROWS, 'SEARCH_FROM = 8', 'SEARCH_FROM = 9', T.page],
  ['21 the clock of another client', HOOK, 'read.data && read.data.of === clientId ?', 'read.data ?', T.page],
  ['27 two requests at once', PAGE, '|| sending.current) return;', ') return;', T.page],
  ['30 the id is kept after just taken', PAGE, "sent.current = { of: '', id: '' }; setTaken(stands);", 'setTaken(stands);', T.page],
  ['32 the row Time does not open after just taken', PAGE, "setAt({ row: 'time', n: at.n + 1 }); }", '}', T.page],
  ['43 the page goes back when the coach has scrolled', PAGE, ' scrollArea={search.list}', '', T.page],
  ['44 the search does not go up', ROWS, '{...search.box} ', '', T.page],
  ['48 it is read out twice', PAGE, "useSaid(look.fresh || refusal ? line ?? null : null, stands);", 'useSaid(line ?? null, look.fresh);', T.page],
  ['51 a time taken once is never looked at again', PAGE, 'if (to.time && sameMoment(to.time, taken)) setTaken(undefined);', '', T.page],
  ['52 a row without a choice is a button', PAGE, "onPress={kinds.length ? () => toggle('kind') : undefined}", "onPress={() => toggle('kind')}", T.page],
  ['53 a date breaks in two', FN, "words.replace(/([a-z]) (?=\\d)| (?=[AP]M\\b)/g, '$1\\u00A0')", 'words', T.fn],
  ['54 the button turns no wheel', PAGE, ' loading={busy}', '', T.page],
  ['55 the rows can be changed while it is sent', PAGE, 'open: open === name, disabled: busy,', 'open: open === name, disabled: false,', T.page],
  ['56 it is not read out that it is booked', PAGE, 'useEffect(() => { AccessibilityInfo.announceForAccessibility(`Booked. ${when}. ${told}`); }, [when, told]);', '', T.page],
  ['57 no cover over Done', PAGE, '        <SecondTapCover />\n', '', T.page],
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
  throw new Error(`\nZZBEGIN\n${lines.sort().join('\n')}\nZZEND`);
}, 1_400_000);
