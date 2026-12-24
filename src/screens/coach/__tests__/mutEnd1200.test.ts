/** END-1200: undo one part at a time and see that a named case of the change turns red. Never merged. */
import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
jest.setTimeout(1_300_000);
const root = path.resolve(__dirname, '../../../..');
const P = 'src/screens/coach/CoachHoursScreen.tsx'; const C = 'src/screens/coach/calendar/HoursChart.tsx'; const W = 'src/screens/coach/calendar/hoursWeek.ts';
const B = 'src/screens/coach/CoachBookingOptionsScreen.tsx'; const H = 'src/hooks/useCalendar.ts';
const TESTS = ['src/screens/coach/__tests__/coachHoursPage.test.tsx', 'src/screens/coach/calendar/__tests__/hoursWeek.test.ts'];
const M: [name: string, file: string, from: string, to: string][] = [
  ['control: nothing undone', P, 'Your hours, under', 'Your hours, under'],
  ['the page gives the chart no time off', P, 'cutThisWeek(week, off.data, today)', 'week.map(() => [])'],
  ['the note goes when a day is off', P, 'const clientsRead = hasHours', 'const clientsRead = !cut.some((c) => c.length) && hasHours'],
  ['an outline is drawn full', C, 'block.off ?', '(false as boolean) ?'],
  ['no line under the chart', C, '{line ? <Text', '{(false as boolean) && line ? <Text'],
  ['the first time off fades in', C, 'before.current.settled && before', 'before'],
  ['the chart is settled before the time off is in', P, 'settled={hoursRead && (readSinceOpened(off) || off.isError || zone.isError)}', 'settled={hoursRead}'],
  ['time off of a day that is over', W, '(i < now ? [] : takenOn', '(false as boolean) ? [] : (takenOn'],
  ['added hours take hours away', W, "o.kind !== 'extra' && o.date", 'o.date'],
  ['a day without hours is named', W, 'off.length === 0 ? [] : [`${DAYS[i]', 'off.length === 0 && week[i].length ? [] : [`${DAYS[i]'],
  ['a part of a day is said as the whole', W, "minutes(cut) === minutes(hours) ? 'all day'", "minutes(cut) ? 'all day'"],
  ['a read from before the save is not stopped', H, "      void qc.cancelQueries({ queryKey: ['scheduling', 'bookingOptions'] });\n", ''],
  ['stopped only after the answer, and put back', H, "      void qc.cancelQueries({ queryKey: ['scheduling', 'bookingOptions'] });\n      qc.setQueryData(['scheduling', 'bookingOptions'], saved);\n", "      qc.setQueryData(['scheduling', 'bookingOptions'], saved);\n      void qc.invalidateQueries({ queryKey: ['scheduling', 'bookingOptions'] });\n"],
  ['the way in to a rule always slides', B, 'animated: !reduced', 'animated: true'],
  ['the way in to a rule never slides', B, 'animated: !reduced', 'animated: false'],
  ['the types alone may say that clients cannot book', P, 'const noTypes = hasHours && active', 'const noTypes = active'],
];
it.each(M)('MUTATION %s', (name, file, from, to) => {
  const at = path.join(root, file); const whole = fs.readFileSync(at, 'utf8');
  if (whole.split(from).length !== 2) throw new Error(`not once in ${file}: ${from}`);
  fs.writeFileSync(at, whole.replace(from, () => to));
  try {
    const run = spawnSync('npx', ['jest', '--ci', ...TESTS], { cwd: root, encoding: 'utf8', env: { ...process.env, JEST_WORKER_ID: undefined, CI: 'true' } as unknown as NodeJS.ProcessEnv, maxBuffer: 1 << 28 });
    const text = `${run.stdout}${run.stderr}`.replace(/\[[0-9;]*m/g, '');
    const red = [...new Set(text.split('\n').filter((l) => /^\s+● .* › |^\s+● [^›]+$/.test(l) && !/Console/.test(l)).map((l) => l.trim()))];
    console.log(`MUT ${name} | exit ${run.status} | ${(text.match(/^Tests:.*$/m) ?? ['?'])[0]} | ${red.slice(0, 4).join(' ;; ')}`);
    if (name.startsWith('control')) { expect(run.status).toBe(0); return; }
    expect(run.status).not.toBe(0);
    expect(red.length).toBeGreaterThan(0);
  } finally { fs.writeFileSync(at, whole); }
});
