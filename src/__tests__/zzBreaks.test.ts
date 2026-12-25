/** Breaks of SMALL-TRUTHS-M: each one is put into the code by itself; its suite has to notice. Never committed. */
import { spawnSync } from 'child_process';
import * as fs from 'fs';
const EV = 'src/screens/community/CoachCommunityEventsScreen.tsx', EVT = 'src/screens/community/__tests__/communityEventsScreens.test.tsx', LO = 'src/screens/community/__tests__/lo1228Events.test.tsx';
const BP = 'src/screens/coach/CoachTeamProfileScreen.tsx', BPT = 'src/screens/coach/__tests__/TeamProfileAfterGetPaid.test.tsx', LS = 'src/screens/coach/__tests__/ls1228BusinessProfile.test.tsx';
const BREAKS: Array<[string, string, string, string, string]> = [
  ['B2 no step out of live with a link', EV, "state === 'live' && !external_url", "state === 'live'", LO],
  ['B2 the step stands without a link too', EV, "  if (state === 'live' && !external_url) return null;\n", '', EVT],
  ['B1 the link is promised again', EV, 'Schedule a live session or workshop.', 'Schedule a live session or workshop and keep its link in one place.', LO],
  ['3 the link typed before stays', EV, "    setReplayUrl('');\n    setManageError(null);\n  }", '    setManageError(null);\n  }', EVT],
  ['3 the error before stays', EV, "    setReplayUrl('');\n    setManageError(null);\n  }", "    setReplayUrl('');\n  }", EVT],
  ['3 the event takes its own link away when it opens again', EV, "  if (eventId && eventId !== typedFor) {\n    setTypedFor(eventId);", '  if (eventId !== typedFor) {\n    setTypedFor(eventId);', EVT],
  ['C2 a read that fails keeps the old question', BP, '(last && stripeHolds(last) ? last : null)', 'last', BPT],
  ['C2 a read that fails forgets what Stripe holds', BP, '(last && stripeHolds(last) ? last : null)', 'null', BPT],
  ['C2 active says nothing to the line', BP, " && stripe?.state !== 'active'", '', LS],
  ['C2 the line asks before it knows', BP, "stripe ? 'Payouts are not enabled. Connect Stripe to enable revenue.' : 'Payouts are not enabled.'", "'Payouts are not enabled. Connect Stripe to enable revenue.'", LS],
  ['C3 the label asks before it knows', BP, "stripe ? 'Payouts are not enabled. Connect Stripe' : 'Payouts are not enabled. Get paid'", "'Payouts are not enabled. Connect Stripe'", LS],
];
jest.setTimeout(1200000);
it.each(BREAKS)('%s', (_name, file, from, to, suite) => {
  const was = fs.readFileSync(file, 'utf8');
  expect(was.split(from).length).toBe(2);
  try {
    fs.writeFileSync(file, was.replace(from, () => to));
    const r = spawnSync('npx', ['jest', '--ci', suite], { encoding: 'utf8', env: { ...process.env, CI: '1' } });
    const said = (r.stderr + r.stdout).split('\n').filter((l) => /●.*›|^Tests:|● /.test(l)).slice(0, 3).join(' | ');
    console.log(`BREAK ${_name}: exit ${r.status} ${said}`);
    expect(r.status).not.toBe(0);
    expect(r.stderr + r.stdout).toMatch(/Tests: +\d+ failed/);
    expect(r.stderr + r.stdout).not.toMatch(/^ +(TypeError|SyntaxError|ReferenceError|Error: Too many)/m); // noticed by what is expected, not by a crash
  } finally { fs.writeFileSync(file, was); }
});
