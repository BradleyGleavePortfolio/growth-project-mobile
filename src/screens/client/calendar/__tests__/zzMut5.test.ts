/** @jest-environment node */
// Throwaway: undoes each part of point 5 once and says which case turns red. Never committed.
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
const SPEC = 'src/screens/client/calendar/__tests__/coachMovedSession.test.tsx';
const P = 'src/screens/client/calendar/CalendarSessionScreen.tsx', C = 'src/screens/client/calendar/calendarStyleC.tsx';
const LIST: [string, string, string, string][] = [
  ['A1 whoever moved it', P, " && s.moved_by_role === 'coach'", ''],
  ['A2 also when it is over or cancelled', P, 'const movedFrom = live && ', 'const movedFrom = '],
  ['A3 also after the start', P, 'live && start.getTime() > now && s.moved_by_role', 'live && s.moved_by_role'],
  ['A4 an old time that cannot be read', P, "Date.parse(s.moved_from_start_at ?? '') ? s.moved_from_start_at : null", 's.moved_from_start_at'],
  ['A5 always "reschedule or message"', P, "changeable && movable ? 'reschedule or message' : 'message'", "'reschedule or message'"],
  ['A6 the new time in place of the old one', P, 'formatWhen(movedFrom)', 'formatWhen(s.start_at)'],
  ['A7 "your coach" at the head of a line', P, '`${atStart(coachName)} moved this session`', '`${coachName} moved this session`'],
  ['A8 the box under the head When', P, '<PartHead text="When" first />', ''],
  ['A9 the head of the box is not bold', C, 'strong && [s.strong, { color: sc.textPrimary }]', 'null'],
];
const run = () => {
  const out = `/tmp/mut-${Date.now()}.json`;
  spawnSync('npx', ['jest', SPEC, '--runInBand', '--silent', '--json', `--outputFile=${out}`], { encoding: 'utf8', maxBuffer: 1 << 28 });
  const all = JSON.parse(readFileSync(out, 'utf8')).testResults[0];
  return { red: all.assertionResults.filter((a: { status: string }) => a.status === 'failed').map((a: { title: string }) => a.title.slice(0, 90)), ran: all.assertionResults.length, words: all.assertionResults.length ? '' : String(all.message).slice(0, 300) };
};
it('undoes each part once', () => {
  const base = run();
  const said = [`BASE ran ${base.ran} red ${JSON.stringify(base.red)} ${base.words}`];
  for (const [name, file, from, to] of LIST) {
    const old = readFileSync(file, 'utf8');
    if (old.split(from).length !== 2) { said.push(`${name}: NOT FOUND (${old.split(from).length - 1})`); continue; }
    writeFileSync(file, old.replace(from, () => to));
    try { const r = run(); said.push(`${name}: ${r.red.length ? 'RED' : 'GREEN'} ${r.red.length} of ${r.ran} ${JSON.stringify(r.red.slice(0, 3))} ${r.words}`); } catch (e) { said.push(`${name}: ${String(e).slice(0, 200)}`); } finally { writeFileSync(file, old); }
  }
  throw new Error(`\nMUTATIONS\n${said.join('\n')}\nEND`);
}, 1_700_000);
