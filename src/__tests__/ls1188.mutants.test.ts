/** LS seat: undo one part of the change at a time, in a clean runner, and see which suite goes red. Never merged. */
import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

const root = path.join(__dirname, '..', '..');
const HOURS = 'src/screens/coach/CoachHoursScreen.tsx', SUMS = 'src/screens/coach/calendar/hoursWeek.ts', CHART = 'src/screens/coach/calendar/HoursChart.tsx', OPT = 'src/screens/coach/CoachBookingOptionsScreen.tsx', HOOK = 'src/hooks/useScheduling.ts', TIME = 'src/calendar/calendarTime.ts';
const SUITES = ['src/screens/coach/__tests__/coachHoursPage.test.tsx', 'src/screens/coach/calendar/__tests__/hoursWeek.test.ts', 'src/screens/coach/__tests__/coachTabsV2Entries.test.tsx', 'src/screens/coach/__tests__/hoursPagesStyleC.test.tsx', 'src/hooks/__tests__/useRefreshOnOpen.firstFocus.test.tsx'];
const MUTANTS: [name: string, file: string, from: string, to: string][] = [
  ['the save no longer puts its answer into the key', HOOK, "qc.setQueryData(['scheduling', 'availability', coachId], saved);", 'void saved;'],
  ['a running read is not stopped before the editor', HOURS, 'if (hours.data) void queryClient.cancelQueries(', 'if (!hours.data && hours.data) void queryClient.cancelQueries('],
  ['kept answers count as read', HOURS, 'q.data !== undefined && q.dataUpdatedAt >= openedAt', 'q.data !== undefined'],
  ['archived types count', HOURS, 'types.data?.filter((type) => !type.archived_at).length', 'types.data?.length'],
  ['no read on the first focus', HOURS, '{ readFirstFocus: true }', '{ readFirstFocus: false }'],
  ['the running read is thrown away and sent again', HOURS, '{ cancelRefetch: false }', '{ cancelRefetch: true }'],
  ['time off is asked without a date', HOURS, 'if (today) void off.refetch(join);', 'void off.refetch(join);'],
  ['a 404 of the options comes back as names while it is asked again', HOURS, 'else if (options.data) noOptions.current = false;', 'else noOptions.current = false;'],
  ['your time is said on a phone in another zone', HOURS, 'if (zonesDiffer(now, tz, resolveClientTimezone()))', 'if (zonesDiffer(now, tz, tz))'],
  ['a part of today that is over counts', SUMS, 'o.date === today && o.end > minute', 'o.date === today && o.end >= 0'],
  ['added hours count as time off', SUMS, "list.filter((o) => o.kind !== 'extra')", 'list.filter((o) => !!o)'],
  ['touching windows are two', SUMS, 'last && start <= last.end', 'last && start < last.end'],
  ['Sunday first', SUMS, 'w.day_of_week === (i + 1) % 7', 'w.day_of_week === i'],
  ['an odd scale', SUMS, 'to - from < LEAST_HOURS || (to - from) % 2', 'to - from < LEAST_HOURS'],
  ['a break is lost', SUMS, 'y(hours[i + 1].start) - BREAK', 'y(hours[i + 1].start)'],
  ['midnight at the end is 12 PM', SUMS, 'Math.floor(minute / 60) % 24', 'Math.floor(minute / 60)'],
  ['a day off is spoken before a read', CHART, '!loading && (read || week[i].length > 0)', '!loading'],
  ['the first read fades in', CHART, 'before.current.read && before.current.drawn', 'before.current.drawn'],
  ['a rule is brought again at each new length', OPT, 'room.current.brought = true;', 'room.current.brought = false;'],
  ['past the end of the page', OPT, 'Math.min(at.top, page - view)', 'at.top'],
  ['Reduce Motion is not asked', OPT, 'animated: !reduced }));', 'animated: !reduced || true }));'],
  ['the two breaks change places in the page', HOURS, "['buffer_after_minutes', 'Break after each session', (o) => breakValue(o.buffer_after_minutes)]", "['buffer_after_minutes', 'Break after each session', (o) => breakValue(o.buffer_before_minutes)]"],
  ['a summer word is not taken off', TIME, '(Standard|Daylight|Summer)', '(Standard)'],
  ['CONTROL: nothing changed', HOURS, 'const breakValue =', 'const breakValue ='],
];

jest.setTimeout(23 * 60_000);
it('each part undone turns a case red', () => {
  const lines: string[] = [];
  const failing: string[] = [];
  for (const [name, file, from, to] of MUTANTS) {
    const at = path.join(root, file);
    const was = fs.readFileSync(at, 'utf8');
    if (was.split(from).length !== 2) { lines.push(`MUTANT ? not found once: ${name}`); failing.push(name); continue; }
    fs.writeFileSync(at, was.replace(from, () => to));
    const run = spawnSync('npx', ['jest', '--ci', ...SUITES], { cwd: root, encoding: 'utf8', env: { ...process.env, JEST_WORKER_ID: undefined } as never, maxBuffer: 1 << 28 });
    fs.writeFileSync(at, was);
    const red = [...new Set(`${run.stdout}${run.stderr}`.split('\n').filter((l) => /^\s+● /.test(l) && !/Console/.test(l)).map((l) => l.trim().slice(2, 130)))];
    const ok = name.startsWith('CONTROL') ? run.status === 0 : run.status !== 0 && red.length > 0;
    if (!ok) failing.push(name);
    lines.push(`MUTANT ${ok ? 'ok' : 'ALIVE'} | ${name} | red ${red.length} | ${red[0] ?? ''}`);
  }
  // eslint-disable-next-line no-console
  console.warn(lines.join('\n'));
  expect(failing).toEqual([]);
});
