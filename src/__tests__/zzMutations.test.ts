/** Review only, never merged: each line undone must turn a named case red. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
jest.setTimeout(1_500_000);
const WORDS = 'src/__tests__/whatClientsRead.test.tsx'; const RULES = 'src/calendar/__tests__/bookingRules.test.ts'; const WEEK = 'src/screens/coach/calendar/__tests__/hoursWeek.test.ts';
const PAGE = 'src/screens/coach/__tests__/coachHoursPage.test.tsx'; const OLD = ['src/screens/client/calendar/__tests__/calendarScreens.test.tsx'];
const B = 'src/calendar/bookingRules.ts'; const H = 'src/screens/coach/CoachHoursScreen.tsx'; const O = 'src/screens/coach/CoachBookingOptionsScreen.tsx';
const C = 'src/screens/client/calendar/CalendarBookScreen.tsx'; const S = 'src/screens/client/calendar/CalendarSessionScreen.tsx'; const K = 'src/screens/coach/calendar/hoursWeek.ts';
const EXTRA = 'src/screens/coach/calendar/__tests__/zzExtra.test.ts'; const NOT_LAID = '^(?!.*laid out by the phone)'; const SHEET = 'the confirm sheet';
const M: [name: string, file: string, from: string, to: string, specs: string[], only: string][] = [
  ['control', B, 'const plural', 'const plural', [RULES, WORDS, WEEK, PAGE, ...OLD, EXTRA], NOT_LAID],
  ['spoken: a part of every window says all day', K, "minutes(cut) === minutes(hours) ? 'all day'", "cut.length === hours.length ? 'all day'", [WEEK, PAGE, WORDS], NOT_LAID],
  ['line: a part of every window names the day alone', K, "minutes(off) === minutes(week[i]) ? ''", "off.length === week[i].length ? ''", [WEEK, PAGE, WORDS], NOT_LAID],
  ['spoken, with the extra case', K, "minutes(cut) === minutes(hours) ? 'all day'", "cut.length === hours.length ? 'all day'", [EXTRA], NOT_LAID],
  ['line, with the extra case', K, "minutes(off) === minutes(week[i]) ? ''", "off.length === week[i].length ? ''", [EXTRA], NOT_LAID],
  ['the late answer of openSlots is not asked again', 'src/hooks/useCalendar.ts', "qc.setQueryData(['scheduling', 'bookingOptions']", "qc.setQueryData(['scheduling', 'bookingOptionsX']", [PAGE, WORDS], NOT_LAID],
];
it.each(M)('%s', (name, file, from, to, specs, only) => {
  const was = readFileSync(file, 'utf8');
  expect(was.split(from).length).toBe(2);
  let out = ''; let status: number | null = null;
  try {
    writeFileSync(file, was.replace(from, () => to));
    const run = spawnSync('npx', ['jest', '--ci', ...specs, '-t', only], { encoding: 'utf8', env: { ...process.env, JEST_WORKER_ID: undefined } as unknown as NodeJS.ProcessEnv, maxBuffer: 1 << 28 });
    status = run.status; out = run.stderr + run.stdout;
  } finally { writeFileSync(file, was); }
  const red = [...new Set((out.match(/^\s+\u25cf .*$/gm) ?? []).map((l) => l.trim().slice(2)).filter((l) => l !== 'Console'))];
  console.log(`MUTATION ${name} | exit ${status} | ${(out.match(/^Tests: .*$/m) ?? ['no tests line'])[0]} | ${red.slice(0, 4).join(' ;; ')}`);
  if (name === 'control') expect(status).toBe(0);
});
