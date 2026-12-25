/** @jest-environment node */
// Throwaway: undoes each part once and says which case turns red. Never committed.
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
const SPEC = 'src/screens/coach/calendar/__tests__/moveInRow.test.tsx';
const M = 'src/screens/coach/session/MoveSession.tsx', P = 'src/screens/coach/CoachBookingInboxScreen.tsx', W = 'src/screens/coach/calendar/WeekPage.tsx', E = 'src/calendar/schedulingErrors.ts';
const PHONE = 'on the phone 4: calendar-tab-(week|day), 375 wide with room 543, text at 1:';
const LIST: [string, string, string, string, string][] = [
  ['M1 an older server counts as movable', M, 's.reschedulable === true', 's.reschedulable !== false', ' 1:'],
  ['M2 also after the start', M, ' && Date.parse(s.start_at) > Date.now()', '', ' 1:|it begins'],
  ['M3 also while it waits for its link', M, "s.status === 'scheduled' && ", '', ' 1:'],
  ['M4 an archived kind is asked for', M, '!type.archived && ', '', '2, 3:'],
  ['M5 a kind of another length is asked for', M, ' && type.duration_minutes === minutes', '', '2, 3:'],
  ['M6 its own start is offered', M, 'leaveOut={session.start_at} ', '', ' 2:|3: a coach without'],
  ['M7 the start looked at is not sent', M, ', expected_start_at: session.start_at };', ' };', '2, 3:|client moves it between'],
  ['M8 always an hour', M, 'Date.parse(start) + long)', 'Date.parse(start) + 3_600_000)', '2, 3:'],
  ['M9 a refused time is not kept', M, "if (code === 'SLOT_TAKEN') setTaken(start);", '', '4: a (time|moment) of'],
  ['M10 a refused time is not sent again', M, 'if (sameMoment(start, taken)) setTaken(undefined);', '', '4: a time of'],
  ['M11 one sentence for list and wheels', M, "listed ? `", "true ? `", '4: a (time|moment) of'],
  ['M12 no answer is not looked into', M, '!movedAway && !bookingOutcomeUncertain(err)', '!movedAway', 'after the server had|before the server|nor can'],
  ['M13 Try again sends', M, 'go(pick.start, pick.listed, unsure)', 'go(pick.start, pick.listed)', 'nor can'],
  ['M14 the new time that was read is not kept', M, 'if (now) setRead(', 'if (false as boolean && now) setRead(', '4: (the client moved|to another|the coach did)'],
  ['M15 no cover on the button after a tap', M, '{touches ? <SecondTapCover key={touches} /> : null}', '', 'a second tap'],
  ['M16 no cover when it opens', M, '      <SecondTapCover />\n', '', 'a second tap'],
  ['M17 the week in hand keeps the old place', W, 'if (n.moved) moveInWeeks(n.moved);', '', ' 3:'],
  ['M18 a moved row takes the first tap to close', W, '!row.moved && ', '', '3: ten|3: on Day'],
  ['M19 the old row says nothing of another week', W, 'if (n.status || n.moved) setOpen(', 'if (n.status) setOpen(', '3: to another week|3: on Day'],
  ['M20 a row moved within the page keeps its old place', W, 'open?.moved && !kept.length ? null : open', 'open', '3: ten|3: on Day'],
  ['M21 the short words are read aloud', W, 'n.aloud ?? n.text', 'n.text', '3: ten|3: to another'],
  ['M22 the page follows also after a touch', P, 'still.current = true;', '', PHONE],
  ['M23 the days stay pinned', P, ' && !keyboard.picking', '', PHONE],
  ['M24 a refusal is not over when the moving opens again', P, '    quiet();\n    pick(to);', '    pick(to);', 'a refusal is not lost'],
  ['M25 the words of the calendar for a time too near', E, "SESSION_IN_PAST: 'Pick a time at least 5 minutes from now.',\n    BEYOND_BOOKING_HORIZON: 'Pick a date within the next year.',\n    SESSION_STARTED", 'SESSION_STARTED', '4: (SESSION_IN_PAST|BEYOND)'],
  ['M26 two lines for the button', M, 'wrap={3}', 'wrap', '320 wide, text at 2'],
  ['M27 the words are not brought into sight', M, 'if (foot.current) show(foot.current);', '', PHONE],
  ['M28 ten presses are ten requests', M, 'loading={busy} onPress', 'onPress', '3: ten'],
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
