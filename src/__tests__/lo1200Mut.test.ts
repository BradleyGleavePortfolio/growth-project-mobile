import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
jest.setTimeout(1_300_000);
const R = 'src/calendar/__tests__/bookingRules.test.ts', W = 'src/__tests__/whatClientsRead.test.tsx', P = 'src/screens/coach/__tests__/coachHoursPage.test.tsx', H = 'src/screens/coach/calendar/__tests__/hoursWeek.test.ts', E = 'src/screens/coach/__tests__/coachTabsV2Entries.test.tsx';
const RULES = 'src/calendar/bookingRules.ts', BOOK = 'src/screens/client/calendar/CalendarBookScreen.tsx', SESS = 'src/screens/client/calendar/CalendarSessionScreen.tsx', HOURS = 'src/screens/coach/CoachHoursScreen.tsx', OPTS = 'src/screens/coach/CoachBookingOptionsScreen.tsx', CAL = 'src/hooks/useCalendar.ts', WEEK = 'src/screens/coach/calendar/hoursWeek.ts', CHART = 'src/screens/coach/calendar/HoursChart.tsx';
const NOLAY = '^(?!.*laid out by the phone)', SHEET = 'the confirm sheet, (320 by 568|375 by 667)';
const MUT: [string, string, string, string, string[], string?][] = [
  ['01 lock edge < for <=', RULES, '- now <= hours', '- now < hours', [R]],
  ['02 lock rounds up', RULES, 'Math.floor((new Date(startIso)', 'Math.ceil((new Date(startIso)', [R]],
  ['03 no number says 24 before Book', RULES, "if (typeof hours !== 'number') return null;", "if (typeof hours !== 'number') return moveOrCancelLine(24);", [R]],
  ['04 a move reads how early to book', BOOK, 'params.rescheduleSessionId ? null : bookAheadLine', 'bookAheadLine', [W], NOLAY],
  ['05 the line stays over the answer', BOOK, '!error && !verifyBooking && fontScale', 'fontScale', [W], SHEET],
  ['06 the line never goes under Book', BOOK, 'fontScale <= height / 490', 'fontScale <= height / 200', [W], SHEET],
  ['07 0 hours says a number', SESS, '|| locksAt === null', '', [W], NOLAY],
  ['08 the session page always 24', SESS, 'lockHours(s.start_at, s.change_locked_at)', 'lockHours(s.start_at, undefined)', [W], NOLAY],
  ['09 the note stands with a kept answer after a 404', HOURS, 'hasHours && !noOptions.current && ', 'hasHours && ', [W, P], NOLAY],
  ['10 the note without an active type', HOURS, ': active > 0)', ': active >= 0)', [W, P], NOLAY],
  ['11 the note while the types are read', HOURS, '(active === undefined ? typesFailed.current :', '(active === undefined ? true :', [W, P], NOLAY],
  ['12 the sixth row of an old server', HOURS, 'options.data && !value ? null : row(', 'row(', [W, P, E], NOLAY],
  ['13 the server range left out', OPTS, 'L.cancel_notice_hours ?? { min: 0, max: 168 }', '{ min: 0, max: 168 }', [W], NOLAY],
  ['14 the server standard left out', OPTS, 'defaults.cancel_notice_hours ?? 24', '24', [W], NOLAY],
  ['15 the refusal under its field', OPTS, "[/^notice to move or cancel/i, 'cancel_notice_hours'],", '', [W], NOLAY],
  ['16 an old read over the saved rule', CAL, "void qc.cancelQueries({ queryKey: ['scheduling', 'bookingOptions'] });", '', [P]],
  ['17 added hours taken as time off', WEEK, "    .filter((o) => o.kind !== 'extra' && o.date.slice(0, 10) === date)", '    .filter((o) => o.date.slice(0, 10) === date)', [H, P]],
  ['18 today left out of this week', WEEK, '(i < now ? []', '(i <= now ? []', [H]],
  ['19 the days before today too', WEEK, '(i < now ? []', '(false ? []', [H]],
  ['20 the outline drawn full', CHART, "block.off ? { borderWidth: 1, borderColor: sc.data.plannedOnDark } :", '', [P]],
  ['21 the line left out', CHART, '{line ? <Text', '{false ? <Text', [P]],
  ['22 the outline fades in at the opening', HOURS, 'hoursRead && (readSinceOpened(off) || off.isError || zone.isError)', 'hoursRead', [P]],
  ['23 a full day in minutes', WEEK, "minutes(off) === minutes(week[i]) ? '' :", "false ? '' :", [H, P]],
];
const run = (files: string[], filter?: string) => {
  const r = spawnSync('npx', ['jest', '--ci', '--silent', ...files, ...(filter ? ['-t', filter] : [])], { encoding: 'utf8', env: { ...process.env, CI: '1' }, maxBuffer: 1e9 });
  const out = `${r.stdout}${r.stderr}`;
  return { ok: r.status === 0, red: [...new Set(out.split('\n').filter((l) => /^\s+● .* › /.test(l)).map((l) => l.trim()))], sum: out.match(/Tests: .*/)?.[0] ?? out.slice(-300) };
};
it('mutations', () => {
  const lines: string[] = [];
  const control = run([R, W, P, H, E, 'src/__tests__/lo1200Attack.test.tsx']);
  lines.push(`CONTROL ok=${control.ok} ${control.sum} ${control.red.join(' ; ')}`);
  for (const [name, file, from, to, tests, filter] of MUT) {
    const before = readFileSync(file, 'utf8');
    if (before.split(from).length !== 2) { lines.push(`${name}: NOT APPLIED (${before.split(from).length - 1})`); continue; }
    try {
      writeFileSync(file, before.replace(from, () => to));
      const r = run(tests, filter);
      lines.push(`${name}: ${r.ok ? 'STAYED GREEN' : 'red'} ${r.sum} ${r.red.slice(0, 3).join(' ; ').slice(0, 330)}`);
    } finally { writeFileSync(file, before); }
  }
  process.stderr.write(`\nMUTTABLE\n${lines.join('\n')}\nMUTEND\n`);
  expect(control.ok).toBe(true);
});
