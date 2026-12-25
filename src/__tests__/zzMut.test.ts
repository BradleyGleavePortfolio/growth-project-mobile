/** @jest-environment node */
// Throwaway: each part undone once. Never committed to the job's branch.
import { spawn, execSync } from 'child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
const P = 'src/screens/coach/session/', PAGE = `${P}CoachBookScreen.tsx`, ROWS = `${P}BookRows.tsx`, FN = `${P}bookSession.ts`, HOOK = 'src/hooks/useCoachBooking.ts', NAV = 'src/navigation/CoachNavigator.tsx', WEEK = 'src/screens/coach/calendar/WeekPage.tsx', API = 'src/api/schedulingApi.ts', ERR = 'src/calendar/schedulingErrors.ts', DET = 'src/screens/coach/ClientDetailScreen.tsx', SUM = 'src/screens/coach/client-detail/SummaryTab.tsx';
const T = { page: [`${P}__tests__/coachBook.test.tsx`], fn: [`${P}__tests__/bookSession.test.ts`], door: ['src/navigation/__tests__/bookDoor.test.tsx'], file: ['src/screens/coach/__tests__/ClientFileNudgeGateNGM.test.tsx'] };
type M = [string, string, string, string, string[]];
const LIST: M[] = [
  ['01 the plus without the week', NAV, '{week ? (', '{true ? (', T.door],
  ['02 no sign in the narrow bar', WEEK, 'width < 360 || fontScale > 1.3', 'false', T.door],
  ['03 the pill without the gate', DET, 'onBook={nudgeGate.open ? ', 'onBook={true ? ', T.file],
  ['04 the page draws a second bar', NAV, 'options={{ headerShown: false }} layout={({ children }) => <>{children}</>}', '', T.door],
  ['05 a day is read as a moment', FN, "const [, year, month, day] = DAY_ALONE.exec(startAt ?? '') ?? [];", 'const [year, month, day]: string[] = [];', T.fn],
  ['06 a moment that is gone is kept', FN, 'return tooNear(at, now.getTime()) ?', 'return false ?', T.fn],
  ['07 the welcome call is suggested', FN, 'offered(types).find((type) => !type.is_welcome)', 'offered(types)[0]', T.page],
  ['08 archived kinds are offered', FN, "(types ?? []).filter((type) => !type.archived_at)", '[...(types ?? [])]', T.page],
  ['09 the only other client is taken', PAGE, 'picked.client ? clients.find((c) => c.id === picked.client) : clients.length === 1 ? clients[0] : undefined', '(clients.find((c) => c.id === picked.client) ?? (clients.length === 1 ? clients[0] : undefined))', T.page],
  ['10 the suggestion follows the list', PAGE, '!picked.time && firsts[kind.id] === undefined', '!picked.time', T.page],
  ['11 a time that is too near is suggested', FN, '.filter((start) => !tooNear(start, now))', '', T.fn],
  ['12 the next row does not open', PAGE, "setAt({ row: 'next', n: at.n + 1 });", 'setAt({ row: null, n: at.n + 1 });', T.page],
  ['13 no cover after a tap', PAGE, '{at.n ? <SecondTapCover key={at.n} /> : null}', '', T.page],
  ['14 the search from 9', ROWS, 'SEARCH_FROM = 8', 'SEARCH_FROM = 9', T.page],
  ['15 not loaded reads as none (clients)', PAGE, 'roster.isError && !roster.isFetching', 'false', T.page],
  ['16 not loaded reads as none (kinds)', PAGE, 'under={!kind && noKinds ? (types.isError', 'under={!kind && noKinds ? (false', T.page],
  ['17 not read again on the way back', PAGE, 'if (away) reread.current();', '', T.page],
  ['18 asked at once', HOOK, 'AFTER_TAP_MS = 300', 'AFTER_TAP_MS = 0', T.page],
  ['19 an older answer counts', HOOK, 'fresh: !!wish && settled && answered', 'fresh: !!wish && read.isSuccess', T.page],
  ['20 the old line is not pale', PAGE, '!look.fresh && !look.failed && styles.pale', 'false', T.page],
  ['21 the clock of another client', HOOK, 'read.data && read.data.of === clientId ?', 'read.data ?', T.page],
  ['22 a failed read lets the button go', PAGE, 'look.fresh && answer.starts.length > 0', 'answer.starts.length > 0', T.page],
  ['23 taken can be pressed', FN, "!date.skipped && date.state !== 'taken'", 'date.state', T.page],
  ['24 a refused look offers Try again', PAGE, 'look.failed && !refusal ?', 'look.failed ?', T.page],
  ['25 no route reads as not checked', PAGE, "bookingUnavailable(look.error) ? 'Booking is not available yet.' : ", '', T.page],
  ['26 a failed read is forgotten while tried again', HOOK, 'read.errorUpdateCount > 0 && !answered', 'read.isError', T.page],
  ['27 two requests at once', PAGE, '|| sending.current) return;', ') return;', T.page],
  ['28 a new id for each press', PAGE, 'if (sent.current.of !== of) sent', 'sent', T.page],
  ['29 one id for all choices', PAGE, "const of = [client.id, kind.id, stands].join(' ');", "const of = 'x';", T.page],
  ['30 the id is kept after just taken', PAGE, "sent.current = { of: '', id: '' }; setTaken(stands);", 'setTaken(stands);', T.page],
  ['31 the phone sends its own start', PAGE, 'starts: answer.starts }', 'starts: [stands] }', T.page],
  ['32 the row Time does not open after just taken', PAGE, "setAt({ row: 'time', n: at.n + 1 }); }", '}', T.page],
  ['33 the taken time is not asked anew', PAGE, 'setTaken(undefined); setRound(round + 1);', 'setTaken(undefined);', T.page],
  ['34 the words of the calendar for a refusal', PAGE, "'coach', 'book')", "'coach')", T.page],
  ['35 no answer reads as a refusal', PAGE, 'bookingOutcomeUncertain(err) ? DROPPED : ', '', T.page],
  ['36 the button works while the wheels wait', PAGE, "&& open !== 'time' && look.fresh", '&& look.fresh', T.page],
  ['37 a page of a network counts as a booking', API, "if (!res.data?.session) throw new Error('The booking answer held no session.');", '', T.page],
  ['38 the lists are not read again after a lost answer', HOOK, 'err && !bookingOutcomeUncertain(err)', 'err', T.page],
  ['39 the open times are not read again', HOOK, "[['openSlots'], ...", '[...', T.page],
  ['40 the link line always', PAGE, "answer.session.meeting_link_status === 'pending' ?", 'true ?', T.page],
  ['41 Book another keeps the client too', PAGE, 'setForm({ n: form.n + 1, kindId: done.kindId })', 'setForm({ ...form, n: form.n + 1, kindId: done.kindId })', T.page],
  ['42 the button loses its height while it turns', PAGE, 'style={busy && { minHeight: high }}', 'style={busy && { minHeight: 0 }}', T.page],
  ['43 the search is not over the keyboard', PAGE, ' scrollArea={search.list}', '', T.page],
  ['44 the search does not go up', ROWS, '{...search.box} ', '', T.page],
  ['45 an opened row stays under the edge', ROWS, 'if (bring && !touched.current) bringInSight(box.current);', '', T.page],
  ['46 the foot shrinks a word: button in one line', PAGE, ' wrap haptic={false}', ' haptic={false}', T.page],
  ['47 the words of the inbox', ERR, "SESSION_IN_PAST: 'Pick a time at least 5 minutes from now.',\n    BEYOND_BOOKING_HORIZON: 'Pick a date within the next year.',\n    INVALID", "INVALID", T.fn],
  ['48 it is read out twice', PAGE, "useSaid(look.fresh || refusal ? line ?? null : null, stands);", 'useSaid(line ?? null, look.fresh);', T.page],
  ['49 the pill is absent', SUM, '{onBook ? (', '{false ? (', T.file],
  ['50 count two', PAGE, 'count: 1 }', 'count: 2 }', T.page],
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
