import { execFileSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
jest.setTimeout(1_800_000);
const C = 'src/screens/coach/calendar/', D = 'src/screens/coach/CoachBookingInboxScreen.tsx';
const day = `${C}calendarDay.ts`, page = `${C}DayPage.tsx`, top = `${C}CalendarTop.tsx`, week = `${C}WeekPage.tsx`;
const plain = 'calendarDay.test.ts', real = 'dayPage.test.tsx', phone = 'dayOnPhone.test.tsx';
const LIST: [string, string, string, string, string][] = [
  ['1 Day is not 44 wide', top, 'const short = Math.ceil(Math.max(0, layout.touchMin - wide(label, TAB) * scale)) + 1;', 'const short = 0;', phone],
  ['1 the tabs grow without end', top, 'const cap = Math.max(1, Math.min(GROWTH, (room - gaps * NEAR) / words));', 'const cap = GROWTH;', phone],
  ['2 "Wednesday," as wide as a name', page, ' letter={20}', '', phone],
  ['2 a zero is said', day, "open ? `${long(open)}\\u00A0open` : null", '`${long(open)}\\u00A0open`', plain],
  ['3 the chosen day is not said', top, 'accessibilityState={chosen ? { selected: on } : undefined}', '', real],
  ['3 a day only turns the week', week, "setChosen(sameDay(to, now) ? null : to); change('day'); };", "setChosen(sameDay(to, now) ? null : to); };", real],
  ['4 nothing is pinned', D, 'stickyHeaderIndices={pins && !typing ? [2] : undefined}', '', real],
  ['4 pinned with a keyboard up', D, 'pins && !typing ? [2]', 'pins ? [2]', real],
  ['4 the pinned part is not counted', D, 'top - spacing.xl - pinned.current', 'top - spacing.xl', phone],
  ['5 over the edge of 52 weeks', week, 'if (turns && !inReach(mondayOf(to), mondayOf(today))) return;', '', real],
  ['5 the day of another week stays', week, 'chosen && +mondayOf(chosen) === +monday ? chosen', 'chosen ? chosen', real],
  ['5 today is kept as a date', week, 'setChosen(sameDay(to, now) ? null : to)', 'setChosen(to)', real],
  ['6 long time off makes the grid longer', day, "(s.kind !== 'off' || s.whole < 8 * 60)", 'true', plain],
  ['6 the end by the clock', day, 'to: Math.min(DAY, from + Math.max(0, Math.min(+p.end, +next) - Math.max(+p.start, +day)) / MIN)', 'to: minute(p.end)', 'calendarDay.losAngeles.test.ts'],
  ['7 what is over still stands', day, "s.end > at && s.kind !== 'held'", "s.kind !== 'held'", plain],
  ['7 an open hour that runs begins in the past', day, "(s.kind === 'open' && s.start < at ? { ...s, start: at, from: minute(at) } : s)", '(s)', plain],
  ['7 a quarter says Break', day, 'free < 28 * k', 'free < 14 * k', plain],
  ['8 no columns', day, "one.col = free < 0 ? last.reduce((to, g, col) => (g!.from < last[to]!.from ? col : to), 0) : free;", 'one.col = 0;', phone],
  ['8 the fourth ends no press area', day, 'if (free < 0) last[one.col]!.press = b.from - last[one.col]!.from;', '', plain],
  ['8 two blocks in forest', page, 'const dark = id === forest && !gone;', "const dark = (id === forest || id === next || p.is === 'now') && !gone;", real],
  ['8 the words are not measured', day, "return { title: fits(whole, right ? beside : 0) ? whole : short,", 'return { title: whole,', phone],
  ['9 the hour under now stands', day, 'now !== null && Math.abs(at - now) < 15 * c ? null : hourWord(first + i * 60)', 'hourWord(first + i * 60)', plain],
  ['10 it opens at the top', page, "show(start.current, 'middle');", '', phone],
  ['10 it opens again at each layout', page, 'if (!opened.current && start.current)', 'if (start.current)', phone],
  ['11 the grid does not grow with the card', page, 'style={[styles.card, { marginTop: open.top }]}', "style={[styles.card, { position: 'absolute', left: 0, right: 0, top: open.top }]}", phone],
  ['11 the opened one does not go first', page, '(answer || below) && (!under || answer || press.expanded)', '(answer || below) && !under', real],
  ['12 the date of the phone', day, 'calendarDateInZone(noon, answer.timezone)', "calendarDateInZone(noon, 'UTC')", plain],
  ['12 a session ends the day off', day, 'busy.reduce((at, [a, b]) => (a <= at && b > at ? b : at), last.to) >= from', 'last.to >= from', plain],
  ['13 a fact while it loads', week, 'facts={null}', "facts={['No sessions']}", real],
];
it('each part undone once', () => {
  const said: string[] = [];
  for (const [name, file, from, to, suite] of LIST) {
    const code = readFileSync(file, 'utf8');
    if (code.split(from).length !== 2) { said.push(`NOT FOUND ${name}`); continue; }
    writeFileSync(file, code.replace(from, () => to));
    let out = '';
    try { out = execFileSync('npx', ['jest', `${C}__tests__/${suite}`, '--silent'], { encoding: 'utf8', stdio: 'pipe', env: { ...process.env, JEST_WORKER_ID: undefined } }); } catch (e) { out = String((e as { stdout?: string }).stdout) + String((e as { stderr?: string }).stderr); }
    writeFileSync(file, code);
    const red = [...new Set(out.split('\n').filter((l) => /^\s+● /.test(l)).map((l) => l.trim().slice(2, 130)))];
    said.push(`${red.length ? 'RED' : 'SURVIVED'} ${name}: ${red.length} | ${red[0] ?? out.split('\n').filter((l) => /^Tests:/.test(l))[0] ?? out.slice(-200)}`);
  }
  console.log(`MUTANTS\n${said.join('\n')}`);
});
