import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
jest.setTimeout(1_300_000);
const W = 'src/__tests__/whatClientsRead.test.tsx', P = 'src/screens/coach/__tests__/coachHoursPage.test.tsx', H = 'src/screens/coach/calendar/__tests__/hoursWeek.test.ts', B = 'src/screens/coach/__tests__/coachBookingOptions.test.tsx';
const HOURS = 'src/screens/coach/CoachHoursScreen.tsx', OPTS = 'src/screens/coach/CoachBookingOptionsScreen.tsx', CAL = 'src/hooks/useCalendar.ts', WEEK = 'src/screens/coach/calendar/hoursWeek.ts';
const NOLAY = '^(?!.*laid out by the phone)';
const FILTER = '.filter(([key, value]) => value !== filled.current?.[key as BookingOptionKey])';
const MUT: [string, string, string, string, string[]][] = [
  ['1a every rule is sent', OPTS, FILTER, '', [P, B, W]],
  ['1b held against the newest read, not what the page was filled with', OPTS, 'value !== filled.current?.[key', 'value !== q.data?.[key', [P, B]],
  ['1c the answer of a save is not the new measure', OPTS, '        filled.current = saved;\n', '', [B]],
  ['1d the standard options go in part', OPTS, 'filled.current = {}; // the standard options are saved whole', '', [B]],
  ['1e a new answer fills the page again', OPTS, 'if (!q.data || filled.current) return;', 'if (!q.data) return;', [P]],
  ['1f nothing changed: nothing is asked', OPTS, '    save.mutate(Object.fromEntries', '    if (!changed.length) { saving.current = false; return; }\n    save.mutate(Object.fromEntries', [B]],
  ['2 no scope', CAL, "    scope: { id: 'bookingOptions' },\n", '', [P]],
  ['3a LO: the note stays after a 404', HOURS, 'hasHours && !noOptions.current && ', 'hasHours && ', [W]],
  ['3b LO: the range of the phone', OPTS, 'L.cancel_notice_hours ?? { min: 0, max: 168 }', '{ min: 0, max: 168 }', [W]],
  ['3c LO: the standard of the phone', OPTS, 'defaults.cancel_notice_hours ?? 24', '24', [W]],
  ['3d LS: no way in to the sixth rule', OPTS, 'ref={key === wanted ? wantedRule', "ref={key === wanted && key !== 'cancel_notice_hours' ? wantedRule", [P]],
  ['4 a plain space', WEEK, ".replace(/ (?=[AP]M)/g, '\\u00A0')", '', [H]],
];
const run = (files: string[]) => {
  const r = spawnSync('npx', ['jest', '--ci', '--silent=false', ...files, '-t', NOLAY], { encoding: 'utf8', env: { ...process.env, CI: '1' }, maxBuffer: 1e9 });
  const out = `${r.stdout}${r.stderr}`;
  return { ok: r.status === 0, red: [...new Set(out.split('\n').filter((l) => /^\s+● .* › /.test(l)).map((l) => l.trim()))], sum: out.match(/Tests: .*/)?.[0] ?? out.slice(-300) };
};
it('mutations', () => {
  const lines: string[] = [];
  const control = run([W, P, H, B]);
  lines.push(`CONTROL ok=${control.ok} ${control.sum} ${control.red.join(' ; ')}`);
  let green = 0;
  for (const [name, file, from, to, tests] of MUT) {
    const before = readFileSync(file, 'utf8');
    if (before.split(from).length !== 2) { lines.push(`${name}: NOT APPLIED (${before.split(from).length - 1})`); green += 1; continue; }
    try {
      writeFileSync(file, before.replace(from, () => to));
      const r = run(tests);
      if (r.ok || !r.red.length) green += 1;
      lines.push(`${name}: ${r.ok ? 'STAYED GREEN' : 'red'} ${r.sum} ${r.red.slice(0, 4).map((l) => l.slice(0, 210)).join(' ; ')}`);
    } finally { writeFileSync(file, before); }
  }
  process.stderr.write(`\n${lines.map((l) => `● MUT ${l}`).join('\n')}\n`);
  expect([control.ok, green]).toEqual([true, 0]);
});
