/** @jest-environment node */
// Throwaway: undoes each part once and says which case turns red. Never committed.
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
const SPEC = 'src/screens/coach/calendar/__tests__/moveInRow.test.tsx';
const M = 'src/screens/coach/session/MoveSession.tsx', P = 'src/screens/coach/CoachBookingInboxScreen.tsx', W = 'src/screens/coach/calendar/WeekPage.tsx', E = 'src/calendar/schedulingErrors.ts';
const PHONE = 'on the phone 4: calendar-tab-(week|day), 375 wide with room 543, text at 1:';
const LIST: [string, string, string, string, string][] = [
  ['M12 no answer is not looked into', M, '!movedAway && !bookingOutcomeUncertain(err)', '!movedAway', 'after the server had|before the server|nor can'],
  ['M20 a row moved within the page keeps its old place', W, 'open?.moved && !kept.length ? null : open', 'open', '3: ten|3: on Day'],
  ['M22 the page follows also after a touch', P, 'still.current = true;', '', PHONE],
  ['M23 the days stay pinned', P, '(keyboard.picking ? [] : [2])', '[2]', PHONE],
  ['M29 a row that changes place closes the moving', P, 'useState(keyboard.picking === session.id)', 'useState(false)', '4: on Week its row'],
  ['M30 the clock breaks in the button', M, ".replace(/ (?=[AP]M$)/, '\\u00A0')", '', 'on the phone (320|375)'],
];
const run = (t?: string) => {
  const out = `/tmp/mut-${Date.now()}.json`;
  spawnSync('npx', ['jest', SPEC, '--runInBand', '--silent', '--json', `--outputFile=${out}`, ...(t ? ['-t', t] : [])], { encoding: 'utf8', maxBuffer: 1 << 28 });
  const all = JSON.parse(readFileSync(out, 'utf8')).testResults[0];
  return { red: all.assertionResults.filter((a: { status: string }) => a.status === 'failed').map((a: { title: string }) => a.title.slice(0, 110)), ran: all.assertionResults.filter((a: { status: string }) => a.status !== 'pending').length, words: all.assertionResults.length ? '' : String(all.message).slice(0, 300) };
};
it('undoes each part once', () => {
  const said: string[] = [];
  const base = run();
  said.push(`BASE ran ${base.ran} red ${JSON.stringify(base.red)} ${base.words}`);
  for (const [name, file, from, to, t] of LIST) {
    const old = readFileSync(file, 'utf8');
    if (old.split(from).length !== 2) { said.push(`${name}: NOT FOUND (${old.split(from).length - 1})`); continue; }
    writeFileSync(file, old.replace(from, () => to));
    try { const r = run(t); said.push(`${name}: ${r.red.length ? 'RED' : 'GREEN'} ${r.red.length} of ${r.ran} ${JSON.stringify(r.red.slice(0, 3))} ${r.words}`); } catch (e) { said.push(`${name}: ${String(e).slice(0, 200)}`); } finally { writeFileSync(file, old); }
  }
  throw new Error(`\nMUTATIONS\n${said.join('\n')}\nEND`);
}, 1_700_000);
