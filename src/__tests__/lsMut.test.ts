/** Scratch of a review, on a branch that is never merged: each line of the change taken out once, and the tests before the change. */
import { spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';
const ROOT = path.resolve(__dirname, '..', '..');
const M: [string, string, string, string][] = [
 [
  "M1 a 403 keeps the page",
  "src/screens/coach/session/CoachSessionScreen.tsx",
  "[403, 404].includes",
  "[404].includes"
 ],
 [
  "M2 no read on the way back",
  "src/screens/coach/session/CoachSessionScreen.tsx",
  "if (left && id) void refetch();",
  ""
 ],
 [
  "M3 by you without an own cancel",
  "src/screens/coach/session/CoachSessionScreen.tsx",
  "cancelled && byMe ?",
  "cancelled ?"
 ],
 [
  "M4 the week card goes after the cancel",
  "src/screens/coach/session/CoachSessionScreen.tsx",
  "(asks || confirmed || !!told)",
  "(asks || confirmed)"
 ],
 [
  "M5 cancelled there always counts as mine",
  "src/screens/coach/session/CancelSessionSheet.tsx",
  " && unsure.current) {",
  ") {"
 ],
 [
  "M6 a moved session is not taken up",
  "src/screens/coach/session/CancelSessionSheet.tsx",
  "if (read && schedulingErrorCode(err) === 'SESSION_MOVED') setAsked(read);",
  ""
 ],
 [
  "M7 the start of the page is sent, not the one that was shown",
  "src/screens/coach/session/CancelSessionSheet.tsx",
  "expected_start_at: asked.start_at",
  "expected_start_at: session.start_at"
 ],
 [
  "M8 two presses in one moment",
  "src/screens/coach/session/CancelSessionSheet.tsx",
  "if (sending.current) return;\n    sending.current = true;",
  "sending.current = true;"
 ],
 [
  "M9 a private week is drawn",
  "src/screens/coach/session/CoachSessionScreen.tsx",
  "read.shares.workouts && ['Workouts'",
  "['Workouts'"
 ],
 [
  "M10 until, when it is over",
  "src/screens/coach/session/CoachSessionScreen.tsx",
  "until && until > now &&",
  "until &&"
 ],
 [
  "M11 the name cut at another length",
  "src/calendar/calendarTime.ts",
  "slice(0, 32) || 'Someone'",
  "slice(0, 40) || 'Someone'"
 ],
 [
  "M12 the sheet over another page",
  "src/screens/coach/session/CancelSessionSheet.tsx",
  "<Modal visible={visible}",
  "<Modal visible"
 ],
 [
  "M13 no read after a refusal",
  "src/screens/coach/session/CoachSessionScreen.tsx",
  "if (n.tone === 'error') void refetch();",
  ""
 ],
 [
  "M14 cancel button lives on when over",
  "src/screens/coach/session/CancelSessionSheet.tsx",
  "disabled: busy || over,",
  "disabled: busy,"
 ],
 [
  "M15 a request whose start is over can be confirmed",
  "src/screens/coach/session/CoachSessionScreen.tsx",
  "is.status === 'requested' && start > now &&",
  "is.status === 'requested' &&"
 ],
 [
  "M16 the address of a coach in the preview",
  "src/calendar/calendarTime.ts",
  " || (s.coach_name && !nameOrNull(s.coach_name))",
  ""
 ],
 [
  "M17 a session that began still says free again",
  "src/screens/coach/session/CancelSessionSheet.tsx",
  "Date.parse(asked.start_at) > +now ?",
  "true ?"
 ],
 [
  "M18 the note goes out empty",
  "src/screens/coach/session/CancelSessionSheet.tsx",
  "...(reason ? { reason } : null)",
  "reason"
 ],
 [
  "M19 one page for all sessions",
  "src/navigation/CoachNavigator.tsx",
  "component={CoachSessionScreen} getId={({ params }) => params?.sessionId}",
  "component={CoachSessionScreen}"
 ],
 [
  "M20 the mark of a move read as a note",
  "src/screens/client/calendar/CalendarSessionScreen.tsx",
  " && s.end_reason !== 'client_moved'",
  ""
 ],
 [
  "M21 the note is not shown to the client",
  "src/screens/client/calendar/CalendarSessionScreen.tsx",
  "s.status === 'canceled' && s.end_reason?.trim()",
  "false && s.end_reason?.trim()"
 ],
 [
  "M22 a push of a session stays the list",
  "src/services/pushTapRouter.ts",
  "screen === 'CoachBookingInbox' && UUID.test",
  "screen === 'CoachBooking' && UUID.test"
 ],
 [
  "M23 the time is that of the phone in the preview",
  "src/calendar/calendarTime.ts",
  "timeZone: clientTz, weekday: 'short'",
  "weekday: 'short'"
 ],
 [
  "M24 the answer of the press is not kept",
  "src/screens/coach/session/CoachSessionScreen.tsx",
  ".then(({ status }) => put({ status }))",
  ".then(() => undefined)"
 ]
];
const jest_ = (files: string[]) => {
  const r = spawnSync('npx', ['jest', '--ci', '--verbose', ...files], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 240_000, env: { ...process.env, JEST_WORKER_ID: undefined } });
  const o = `${r.stdout}${r.stderr}`;
  return { code: r.status, red: o.split('\n').filter((l) => l.trim().startsWith('\u2715')).map((l) => l.trim().slice(0, 140)), total: (/^Tests:.*$/m.exec(o) ?? ['no total'])[0], suites: (/^Test Suites:.*$/m.exec(o) ?? [''])[0], bad: o.split('\n').filter((l) => /^FAIL/.test(l)) };
};
const say = (s: string) => fs.writeSync(1, `LSMUT ${s}\n`);
const RUN = ['src/screens/coach/session/__tests__/coachSession.test.tsx', 'src/calendar/__tests__/coachSessionTime.test.ts', 'src/navigation/__tests__/coachLanding.test.tsx'];
it('red and mutations', () => {
  const base = path.join(ROOT, 'lsmain');
  const walk = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  const kept = walk(base).map((f) => { const to = path.join(ROOT, path.relative(base, f).replace(/\.txt$/, '')); const was = fs.readFileSync(to, 'utf8'); fs.writeFileSync(to, fs.readFileSync(f, 'utf8')); return [to, was] as const; });
  const r = jest_(['src/navigation/__tests__/incomingLinks.test.ts', 'src/navigation/__tests__/payoutAlertLinks.test.ts', 'src/navigation/__tests__/coachTabsV2.test.tsx', 'src/screens/coach/session/__tests__/timeChoice.test.ts', 'src/__tests__/keyboardCoachPages.test.tsx', ...RUN]);
  say(`RED of main: ${r.suites} ${r.total}`); r.red.slice(0, 60).forEach((l) => say(`  ${l}`));
  kept.forEach(([to, was]) => fs.writeFileSync(to, was));
  for (const [name, file, a, b] of M) {
    const at = path.join(ROOT, file); const was = fs.readFileSync(at, 'utf8');
    if (!was.includes(a)) { say(`${name}: NO MATCH`); continue; }
    fs.writeFileSync(at, was.split(a).join(b));
    const g = jest_(RUN);
    fs.writeFileSync(at, was);
    say(`${name}: ${g.code ? 'CAUGHT' : 'LIVES'} ${g.total} ${g.red.slice(0, 3).join(' ; ')}`);
  }
  const g = jest_(RUN); say(`GREEN again: ${g.total}`);
}, 23 * 60_000);
