import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
jest.setTimeout(1_300_000);
const R = 'src/calendar/__tests__/bookingRules.test.ts', W = 'src/__tests__/whatClientsRead.test.tsx', P = 'src/screens/coach/__tests__/coachHoursPage.test.tsx', H = 'src/screens/coach/calendar/__tests__/hoursWeek.test.ts', E = 'src/screens/coach/__tests__/coachTabsV2Entries.test.tsx';
const RULES = 'src/calendar/bookingRules.ts', BOOK = 'src/screens/client/calendar/CalendarBookScreen.tsx', SESS = 'src/screens/client/calendar/CalendarSessionScreen.tsx', HOURS = 'src/screens/coach/CoachHoursScreen.tsx', OPTS = 'src/screens/coach/CoachBookingOptionsScreen.tsx', CAL = 'src/hooks/useCalendar.ts', WEEK = 'src/screens/coach/calendar/hoursWeek.ts', CHART = 'src/screens/coach/calendar/HoursChart.tsx';
const NOLAY = '^(?!.*laid out by the phone)', SHEET = 'the confirm sheet, (320 by 568|375 by 667)';
const MUT: [string, string, string, string, string[], string?][] = [
  ['09 against my own case', HOURS, 'hasHours && !noOptions.current && ', 'hasHours && ', ['src/__tests__/lo1200Attack.test.tsx', 'src/__tests__/lo1200State.test.tsx']],
  ['13 against my own case', OPTS, 'L.cancel_notice_hours ?? { min: 0, max: 168 }', '{ min: 0, max: 168 }', ['src/__tests__/lo1200Attack.test.tsx']],
  ['14 against my own case', OPTS, 'defaults.cancel_notice_hours ?? 24', '24', ['src/__tests__/lo1200Attack.test.tsx']],
];
const run = (files: string[], filter?: string) => {
  const r = spawnSync('npx', ['jest', '--ci', '--silent=false', ...files, ...(filter ? ['-t', filter] : [])], { encoding: 'utf8', env: { ...process.env, CI: '1' }, maxBuffer: 1e9 });
  const out = `${r.stdout}${r.stderr}`;
  return { ok: r.status === 0, red: [...new Set(out.split('\n').filter((l) => /^\s+● .* › /.test(l)).map((l) => l.trim()))], sum: out.match(/Tests: .*/)?.[0] ?? out.slice(-300) };
};
it('mutations', () => {
  const lines: string[] = [];
  const control = run(['src/__tests__/lo1200Attack.test.tsx', 'src/__tests__/lo1200State.test.tsx']);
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
