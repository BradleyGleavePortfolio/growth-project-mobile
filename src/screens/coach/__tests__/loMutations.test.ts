/** LO: undo one part at a time and see that a test of the change turns red. */
import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
jest.setTimeout(1_200_000);
const root = path.resolve(__dirname, '../../../..');
const P = 'src/screens/coach/CoachHoursScreen.tsx'; const C = 'src/screens/coach/calendar/HoursChart.tsx'; const W = 'src/screens/coach/calendar/hoursWeek.ts';
const B = 'src/screens/coach/CoachBookingOptionsScreen.tsx'; const H = 'src/hooks/useScheduling.ts'; const Z = 'src/calendar/calendarTime.ts';
const TESTS = ['src/screens/coach/__tests__/coachHoursPage.test.tsx', 'src/screens/coach/calendar/__tests__/hoursWeek.test.ts', 'src/screens/coach/__tests__/coachTabsV2Entries.test.tsx', 'src/screens/coach/__tests__/hoursPagesStyleC.test.tsx'];
const M: [name: string, file: string, from: string, to: string][] = [
  ['touching windows stay two', W, 'start <= last.end', 'start < last.end'],
  ['the week begins on Sunday', W, '(i + 1) % 7', 'i'],
  ['a break has no height of its own', W, 'const BREAK = 2', 'const BREAK = 0'],
  ['the scale may be odd', W, ' || (to - from) % 2; atEnd', '; atEnd'],
  ['time off that ends now is still on', W, 'o.end > minute', 'o.end >= minute'],
  ['hours added for a day count as time off', W, "o.kind !== 'extra'", 'true'],
  ['a kept answer may say there are no hours', P, 'q.dataUpdatedAt >= openedAt', 'true'],
  ['a running read lands in the open editor', P, 'if (hours.data) void queryClient.cancelQueries', 'if (!hours.data) void queryClient.cancelQueries'],
  ['two cards at once', P, 'const noTypes = hasHours && active', 'const noTypes = active'],
  ['archived types count', P, '.filter((type) => !type.archived_at)', ''],
  ['no read on the first focus', P, '{ readFirstFocus: true }', '{}'],
  ['your time, also in another zone', P, 'if (zonesDiffer(now, tz, resolveClientTimezone()))', 'if (false as boolean)'],
  ['asked with an empty date', P, 'if (today) void off', 'void off'],
  ['asked with an empty id', P, '    if (coachId) {\n      void hours', '    {\n      void hours'],
  ['another half year than the page Time off', P, 'addDays(today, 180)', 'addDays(today, 90)'],
  ['None before the read of the time off', P, "(readSinceOpened(off) ? 'None' : null)", "'None'"],
  ['no rules flash back while asked again', P, '{noOptions.current ? null : options.isError', '{options.isError && bookingOptionsUnavailable(options.error) ? null : options.isError'],
  ['the two breaks change places', P, "['buffer_after_minutes', 'Break after each session', (o) => breakValue(o.buffer_after_minutes)]", "['buffer_after_minutes', 'Break after each session', (o) => breakValue(o.buffer_before_minutes)]"],
  ['a day says "no hours" before a read', C, '!loading && (read || week[i].length > 0)', '!loading'],
  ['the opening fades', C, 'before.current.read && before', 'before'],
  ['the rule is brought before the card is there', B, 'if (!at || at.top + at.height > page) return;', 'if (!at) return;'],
  ['past the end of the page', B, 'Math.max(0, Math.min(at.top, page - view))', 'at.top'],
  ['every rule is the wanted one', B, 'ref={key === wanted ? wantedRule : undefined}', 'ref={wantedRule}'],
  ['the save does not reach the chart by itself', H, "      qc.setQueryData(['scheduling', 'availability', coachId], saved);\n", ''],
  ['summer has another name', Z, '(Standard|Daylight|Summer)', '(Standard|Summer)'],
];
it.each(M)('MUTATION %s', (name, file, from, to) => {
  const at = path.join(root, file); const whole = fs.readFileSync(at, 'utf8');
  if (whole.split(from).length !== 2) throw new Error(`not once in ${file}: ${from}`);
  fs.writeFileSync(at, whole.replace(from, () => to));
  try {
    const run = spawnSync('npx', ['jest', '--ci', ...TESTS], { cwd: root, encoding: 'utf8', env: { ...process.env, JEST_WORKER_ID: undefined, CI: 'true' } as unknown as NodeJS.ProcessEnv, maxBuffer: 1 << 28 });
    const text = `${run.stdout}${run.stderr}`.replace(/\u001b\[[0-9;]*m/g, '');
    const red = [...new Set(text.split('\n').filter((l) => /^\s+● .* › |^\s+● [^›]+$/.test(l) && !/Console/.test(l)).map((l) => l.trim()))];
    console.log(`LOMUT ${name} | exit ${run.status} | ${(text.match(/^Tests:.*$/m) ?? ['?'])[0]} | ${red.slice(0, 3).join(' ;; ')}`);
    expect(run.status).not.toBe(0);
    expect(red.length).toBeGreaterThan(0);
  } finally { fs.writeFileSync(at, whole); }
});
