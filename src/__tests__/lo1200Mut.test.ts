import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
jest.setTimeout(1_300_000);
const R = 'src/calendar/__tests__/bookingRules.test.ts', W = 'src/__tests__/whatClientsRead.test.tsx', P = 'src/screens/coach/__tests__/coachHoursPage.test.tsx', H = 'src/screens/coach/calendar/__tests__/hoursWeek.test.ts', E = 'src/screens/coach/__tests__/coachTabsV2Entries.test.tsx';
const RULES = 'src/calendar/bookingRules.ts', BOOK = 'src/screens/client/calendar/CalendarBookScreen.tsx', SESS = 'src/screens/client/calendar/CalendarSessionScreen.tsx', HOURS = 'src/screens/coach/CoachHoursScreen.tsx', OPTS = 'src/screens/coach/CoachBookingOptionsScreen.tsx', CAL = 'src/hooks/useCalendar.ts', WEEK = 'src/screens/coach/calendar/hoursWeek.ts', CHART = 'src/screens/coach/calendar/HoursChart.tsx';
const NOLAY = '^(?!.*laid out by the phone)', SHEET = 'the confirm sheet, (320 by 568|375 by 667)';
const MUT: [string, string, string, string, string[], string?][] = [
  ['17 added hours taken as time off', WEEK, "o.kind !== 'extra' && o.date.slice(0, 10) === date", 'o.date.slice(0, 10) === date', [H]],
  ['24 a server without the number is sent 24', OPTS, "...(typeof cancelNotice === 'number' ? { cancel_notice_hours: cancelNotice } : null),", 'cancel_notice_hours: cancelNotice ?? 24,', [W], NOLAY],
  ['25 the standard options bring the rule to an old server', OPTS, 'const notice = draft.cancelNotice === undefined ? undefined :', 'const notice =', [W], NOLAY],
  ['26 the lock of the sheet left out', BOOK, 'changeRuleFor(picked.start_at, slotsQ.data?.cancel_notice_hours, Date.now())', 'changeRuleFor("2099-01-01T00:00:00Z", slotsQ.data?.cancel_notice_hours, Date.now())', [W], NOLAY],
  ['27 the note has one sentence', HOURS, '[bookAheadLine(options.data), moveOrCancelLine(options.data?.cancel_notice_hours)]', '[bookAheadLine(options.data)]', [W], NOLAY],
  ['28 no field in the keyboard list', OPTS, "'booking-options-cancel-notice'),", "'x'),", ['src/__tests__/keyboardCoachPages.test.tsx']],
];
const run = (files: string[], filter?: string) => {
  const r = spawnSync('npx', ['jest', '--ci', '--silent=false', ...files, ...(filter ? ['-t', filter] : [])], { encoding: 'utf8', env: { ...process.env, CI: '1' }, maxBuffer: 1e9 });
  const out = `${r.stdout}${r.stderr}`;
  return { ok: r.status === 0, red: [...new Set(out.split('\n').filter((l) => /^\s+● .* › /.test(l)).map((l) => l.trim()))], sum: out.match(/Tests: .*/)?.[0] ?? out.slice(-300) };
};
it('mutations', () => {
  const lines: string[] = [];
  const control = run(['src/__tests__/lo1200State.test.tsx']);
  process.stderr.write(control.sum); lines.push(`CONTROL ok=${control.ok} ${control.sum} ${control.red.join(' ; ')}`);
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
