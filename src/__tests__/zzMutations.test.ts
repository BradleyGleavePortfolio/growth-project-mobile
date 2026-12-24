/** Review only, never merged: each line undone must turn a named case red. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
jest.setTimeout(1_500_000);
const WORDS = 'src/__tests__/whatClientsRead.test.tsx'; const RULES = 'src/calendar/__tests__/bookingRules.test.ts'; const WEEK = 'src/screens/coach/calendar/__tests__/hoursWeek.test.ts';
const PAGE = 'src/screens/coach/__tests__/coachHoursPage.test.tsx'; const OLD = ['src/screens/client/calendar/__tests__/calendarScreens.test.tsx'];
const B = 'src/calendar/bookingRules.ts'; const H = 'src/screens/coach/CoachHoursScreen.tsx'; const O = 'src/screens/coach/CoachBookingOptionsScreen.tsx';
const C = 'src/screens/client/calendar/CalendarBookScreen.tsx'; const S = 'src/screens/client/calendar/CalendarSessionScreen.tsx'; const K = 'src/screens/coach/calendar/hoursWeek.ts';
const NOT_LAID = '^(?!.*laid out by the phone)'; const SHEET = 'the confirm sheet';
const M: [name: string, file: string, from: string, to: string, specs: string[], only: string][] = [
  ['control', B, 'const plural', 'const plural', [RULES, WORDS, WEEK, PAGE, ...OLD], NOT_LAID],
  ['the last moment is not locked', B, '- now <= hours', '- now < hours', [RULES, WORDS], NOT_LAID],
  ['one hour says until it starts', B, 'return hours === 0 ?', 'return hours <= 1 ?', [RULES, WORDS], NOT_LAID],
  ['part of an hour counts as one', B, 'Math.floor(', 'Math.ceil(', [RULES, WORDS], NOT_LAID],
  ['days ahead missing is not seen', B, " || typeof rules.booking_window_days !== 'number'", '', [RULES], NOT_LAID],
  ['the note with no active type', H, 'active > 0)', 'active >= 0)', [WORDS, PAGE], NOT_LAID],
  ['types that failed take the note away', H, 'typesFailed.current = true', 'typesFailed.current = false', [WORDS], NOT_LAID],
  ['a sixth row of the phone\u2019s own', H, 'o.cancel_notice_hours === undefined ? null :', 'o.cancel_notice_hours === undefined ? \'24 hours before\' :', [WORDS, PAGE], NOT_LAID],
  ['how early also on a move', C, 'params.rescheduleSessionId ? null : bookAheadLine', 'bookAheadLine', [WORDS, ...OLD], NOT_LAID],
  ['24 made up for a server without it', C, 'slotsQ.data?.cancel_notice_hours,', 'slotsQ.data?.cancel_notice_hours ?? 24,', [WORDS], NOT_LAID],
  ['the line over the button at any size', C, 'fontScale <= height / 490', 'fontScale <= height / 200', [WORDS], SHEET],
  ['the line stays over the button with an answer', C, 'const lineOver = !error && !verifyBooking &&', 'const lineOver =', [WORDS], SHEET],
  ['within 0 hours', S, ' || locksAt === null', '', [WORDS], NOT_LAID],
  ['always 24 on the session page', S, 'changesLockedLine(locksAt)', 'changesLockedLine(24)', [WORDS], NOT_LAID],
  ['the number sent to a server without it', O, "...(typeof cancelNotice === 'number' ? { cancel_notice_hours: cancelNotice } : null)", 'cancel_notice_hours: cancelNotice ?? 24', [WORDS], NOT_LAID],
  ['the refusal has no field', O, "  [/^notice to move or cancel/i, 'cancel_notice_hours'],\n", '', [WORDS], NOT_LAID],
  ['169 passes', O, ' || cancelNotice > cancelRange.max', '', [WORDS], NOT_LAID],
  ['the read is not stopped', 'src/hooks/useCalendar.ts', "      void qc.cancelQueries({ queryKey: ['scheduling', 'bookingOptions'] });\n", '', [PAGE], NOT_LAID],
  ['today is not in this week', K, 'i < now ? []', 'i <= now ? []', [WEEK], NOT_LAID],
  ['added hours take away', K, "o.kind !== 'extra' && o.date.slice(0, 10) === date", 'o.date.slice(0, 10) === date', [WEEK], NOT_LAID],
  ['a day off in part says all day', K, "minutes(cut) === minutes(hours) ? 'all day'", "cut.length === hours.length ? 'all day'", [WEEK], NOT_LAID],
  ['the outline is full', 'src/screens/coach/calendar/HoursChart.tsx', 'block.off ?', 'false ?', [PAGE], NOT_LAID],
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
  expect(status === 0).toBe(name === 'control');
  if (name !== 'control') expect(red.length).toBeGreaterThan(0);
});
