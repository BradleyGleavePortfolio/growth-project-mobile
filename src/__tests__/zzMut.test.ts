import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';

jest.setTimeout(24 * 60_000);
const P = 'src/screens/coach/calendar/WeekPage.tsx', S = 'src/screens/coach/CoachBookingInboxScreen.tsx', C = 'src/screens/coach/calendar/calendarWeek.ts';
const R = 'src/screens/coach/calendar/RequestCard.tsx', L = 'src/screens/coach/calendar/RequestsSection.tsx';
const T = 'src/screens/coach/__tests__/', U = 'src/screens/coach/calendar/__tests__/';
const week = [`${T}coachWeek.test.tsx`], gone = [`${T}coachWeekGone.test.tsx`], phone = [`${U}weekOnPhone.test.tsx`], answers = [`${U}answersOnPhone.test.tsx`], words = [`${U}calendarWeek.test.ts`], lists = [`${U}requestsSection.test.tsx`];
const M: [string, string, string, string, string[]][] = [
  ['1a the new line is not said', P, '(id === out ? GONE : undefined)', 'undefined', gone],
  ['1b a gone session is still next', P, "p.is === 'coming' && p.s.id !== out)?.s.id", "p.is === 'coming')?.s.id", gone],
  ['1c a gone session is still counted', P, 'holds(today.filter((p) => p.s.id !== out))', 'holds(today)', gone],
  ['1d a week that is only kept is a proof', P, 'week.readAt >= open.at && ', '', gone],
  ['1e a read during Cancel session is a proof', P, ' && !onTheWay(open.p.s.id)', '', gone],
  ['1f a kept row stands still in time', P, 'place([open.p.s], now) : []', '[open.p] : []', gone],
  ['1g a gone row goes on with the clock', P, "(out ? { ...p, is: 'coming' } : p)", 'p', gone],
  ['1h the box of a gone row goes', P, '!mine || mine.answer ? null', '!mine || mine.answer || id === out ? null', gone],
  ['1i a moved session stands twice', P, 'open && !list.some((p) => p.s.id === open.p.s.id) ? place', 'open ? place', gone],
  ['2a changing the tab takes the refusal', P, 'const leave = () => { setOpen(null);', 'const leave = () => { setOpen(null); setSaid({});', week],
  ['2b changing the week takes the refusal', P, '(weeks: number) => { setOpen(null);', '(weeks: number) => { setOpen(null); setSaid({});', week],
  ['2c opening a row takes the refusal', P, 'const press = (p: Placed) => setOpen(', 'const press = (p: Placed) => { setSaid({}); return setOpen(', week],
  ['2d a second outcome while one is on its way', S, 'const busy = answers.onTheWay(session.id);', 'const busy = false;', week],
  ['2e a second send for one session', S, '      if (ids.current.has(id)) return;\n', '', [...week, `${T}coachSchedulingFixRound.test.tsx`]],
  ['2f a second Cancel while one is on its way', S, 'attach.isPending || answers.onTheWay(session.id)', 'attach.isPending', week],
  ['2g the refusal of Cancel only in its own box', P, "const under = why && !(box && link && why.by === 'link') ?", "const under = why && why.by !== 'link' ?", week],
  ['2h the refusal of Cancel twice in an open row', P, "const under = why && !(box && link && why.by === 'link') ?", 'const under = why ?', week],
  ['2i a kept refusal is read aloud a second time', S, "accessibilityLiveRegion={message ? 'polite' : 'none'}", 'accessibilityLiveRegion="polite"', week],
  ['2j a cancelled session closes another open row', P, 'setOpen((other) => other ?? { p, at: 0, answer: n.text })', 'setOpen({ p, at: 0, answer: n.text })', week],
  ['2k an answer after the page has closed is told', S, 'if (here.current) { draw(); tell(n); }', 'draw(); tell(n);', week],
  ['3a a refusal under Done', P, " && id !== out && p.is !== 'done' && p.is !== 'missed' ?", ' ?', week],
  ['3b one answer takes the refusal of another', P, '({ ...all, [s.id]: { s, n, by } })', '({ [s.id]: { s, n, by } })', week],
  ['3c the two buttons stay after the outcome', P, 'const mine = row && (row.answer || link || over) ? row : null;', 'const mine = row;', week],
  ['4a out of view the answers stay', P, 'setLined(false); setSaid({}); setOpen(', 'setLined(false); setOpen(', week],
  ['4b out of view the open row goes', P, 'setOpen((row) => (row?.answer ? null : row)); }', 'setOpen(null); }', week],
  ['4c out of view the cancelled row stays', P, ' setOpen((row) => (row?.answer ? null : row)); }', ' }', week],
  ['4d out of view the words beside the link stay', S, 'if (!inView) setMessage(null);', '', week],
  ['4e a read takes a refused card of the past', P, "by === 'card' && !open", "by === 'card' && !!said[s.id].n.status && !open", week],
  ['4f a kept refused card has its buttons', P, 'n?.status || kept.includes(s) ? null', 'n?.status ? null', week],
  ['4g an old refusal scrolls the page', P, 'if (!answer || news.current) show', 'show', week],
  ['5a the tab says nothing of the failed refresh', P, 'line && requestsQ.isRefetchError ? notRefreshed(line) : line', 'line', week],
  ['5b the lists say nothing of it', L, "requests.isRefetchError ? notRefreshed(line ?? '') : line ?? ' '", "line ?? ' '", lists],
  ['5c the line does not keep the lines of the old one', R, '${STACKED}Not refreshed\\n${closes}', '', answers],
  ['5d the line is shorter than the old one', R, '.padEnd(line.length)', '', answers],
  ['6 day and hour never stand one under the other', P, "over: { flexDirection: 'row', flexWrap: 'wrap',", "over: { flexDirection: 'row',", phone],
  ['7 a line begins with a dot', R, "side.split(DOT).join('\\n')", "side.replace(DOT, '\\n')", phone],
  ['8a the minute of the end', C, "end <= now ? 'mark'", "end < now ? 'mark'", words],
  ['8b the minute of the start', C, "start <= now ? 'now'", "start < now ? 'now'", words],
  ['8c a session cancelled here is counted', P, 'holds(today.filter((p) => p.s.id !== out))', 'holds(today.filter((p) => p.s.id !== out || !!open?.answer))', week],
  ['8d the tab counts from a list whose last read failed', P, 'const known = !!requestsQ.data && !requestsQ.isError;', 'const known = !!requestsQ.data;', week],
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
