/**
 * @jest-environment node
 *
 * LS lens, round 1 of growth-project-mobile#1220: runs, one after the other, (1) the seat's own cases, (2) the tests of the pull
 * request on main's code, (3) one break at a time with the suites that should notice it. Throwaway, never merged.
 */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
jest.setTimeout(900000);
const T = {
  copy: 'src/components/coach/setup/__tests__/connectCopyStates.test.ts', sell: 'src/components/purchase/__tests__/coachCannotSell.test.tsx',
  codes: 'src/lib/__tests__/packagePayment.replyCodes.test.ts', table: 'src/__tests__/inviteStripeStop.table.test.tsx', phone: 'src/__tests__/inviteStripeStop.phone.test.tsx',
  back: 'src/navigation/__tests__/getPaidWayBack.test.tsx', once: 'src/navigation/__tests__/lsGetPaidOnce1199.test.tsx', panel: 'src/components/coach/setup/__tests__/GetPaidPanelEphemeral.test.tsx',
  ls: 'src/screens/coach/__tests__/lsProfileOneTruth1199.test.tsx', lo: 'src/screens/coach/__tests__/loProfileOneTruth1199.test.tsx', pages: 'src/screens/coach/__tests__/coachPagesFixM.test.tsx',
  talk: 'src/screens/coach/consultation/__tests__/stoppedTalk.test.tsx', words: 'src/screens/coach/consultation/steps/__tests__/practiceCopy.test.ts', steps: 'src/screens/coach/consultation/steps/__tests__/practiceSteps.test.tsx',
  money: 'src/screens/coach/money/__tests__/money.test.tsx',
};
const MINE = ['src/lib/coachSetup/__tests__/lsWordsAgainstTheServer1220.test.ts', 'src/screens/coach/money/__tests__/lsMoney1220.test.tsx', 'src/screens/coach/consultation/__tests__/lsTalk1220.test.tsx', 'src/components/__tests__/lsPlanSheetRefused1220.test.tsx'];
const run = (suites: string[]) => {
  const env = { ...process.env, FORCE_COLOR: '0' }; delete env.JEST_WORKER_ID;
  const out = spawnSync('npx', ['jest', '--ci', ...suites], { encoding: 'utf8', env, maxBuffer: 1 << 28 });
  const text = `${out.stdout}\n${out.stderr}`;
  const m = /^Tests:\s+(.*)$/m.exec(text)?.[1] ?? 'no count';
  const s = /^Test Suites:\s+(.*)$/m.exec(text)?.[1] ?? 'no suites';
  return { red: out.status !== 0, count: `${m} | ${s}`, names: [...new Set([...text.matchAll(/^\s+\u25cf (.+)$/gm)].map((x) => x[1]))], text };
};
const lines: string[] = [];
const note = (line: string) => { lines.push(line); process.stdout.write(`LSNOTE ${line}\n`); };
afterAll(() => { console.log(`LSNOTES\n${lines.join('\n')}`); });

it('the head as it is: the tests of the pull request', () => {
  const r = run(Object.values(T));
  note(`HEAD ${r.count}`); r.names.forEach((n) => note(`  red: ${n}`));
  expect(r.red).toBe(false);
});
it('the seat\'s own cases', () => {
  const r = run(MINE);
  note(`MINE ${r.count}`); r.names.forEach((n) => note(`  red: ${n}`));
  [...r.text.matchAll(/LS PLACES .+/g)].forEach((m) => note(`  ${m[0]}`));
  const at = r.text.indexOf('Summary of all failing tests');
  note(r.text.slice(at > 0 ? at : 0).slice(0, 9000));
  expect(r.count).not.toBe('no count | no suites');
});
it('red proof: the tests of the pull request on the code of main', () => {
  spawnSync('git', ['apply', 'src/__tests__/ls1220.red.patch']);
  const r = run(Object.values(T));
  spawnSync('git', ['apply', '-R', 'src/__tests__/ls1220.red.patch']);
  note(`RED PROOF ${r.count}`);
  expect(r.red).toBe(true);
  expect(spawnSync('git', ['diff', '--name-only'], { encoding: 'utf8' }).stdout.trim()).toBe('');
});

const C = 'src/lib/coachSetup/connectCopy.ts'; const S = 'src/lib/coachSetup/shareStop.ts'; const F = 'src/components/coach/setup/FinishGetPaid.tsx';
const P = 'src/lib/packagePayment.ts'; const K = 'src/screens/coach/consultation/CoachConsultationFlow.tsx'; const Q = 'src/screens/coach/consultation/steps/practiceCopy.ts';
const TP = 'src/screens/coach/CoachTeamProfileScreen.tsx';
export const BREAKS: Array<[string, string, string, string, string[]]> = [
  ['1 both off reads as payments alone', C, 'view.chargesEnabled === view.payoutsEnabled\n', 'view.chargesEnabled && view.payoutsEnabled\n', [T.copy]],
  ['2 only what is due now counts as a list', C, 'body: due.length > 0 ?', 'body: view.currentlyDue.length > 0 ?', [T.copy]],
  ['3 the button is away with an empty list', C, 'action: "Update details with Stripe",\n        tone: "attention",\n        due,', 'action: due.length > 0 ? "Update details with Stripe" : null,\n        tone: "attention",\n        due,', [T.copy, T.panel]],
  ['4 a refusal goes to the crash reports', P, 'case "COACH_NOT_PAYOUT_READY":\n', 'case "COACH_NOT_PAYOUT_READY":\n      reportPackagePaymentFailure(step, notice("coach_not_ready", ""), { status, code });\n', [T.sell, T.codes]],
  ['5 the reference is lost', P, '"coach_not_connected",\n        ref,', '"coach_not_connected",\n        null,', [T.sell, T.codes]],
  ['6 Get paid opens once and never again', F, 'gone.current = false;\n', '', [T.once, T.back]],
  ['7 any failed question makes a member', S, 'if (isSubCoachBillingBlocked(err)) {', 'if (err) {', [T.table, T.talk]],
  ['8 a coach who leaves a team stays a member', S, '() => { members.delete(coach); tell(); }', '() => undefined', [T.table]],
  ['9 the page about the link is not passed when the answer comes late', K, "if (phase === 'step' && step === 'K6' && linkStopped) onNext();", '', [T.talk]],
  ['10 the talk moves on while it is put aside', K, "if (phase === 'step' && step === 'K6' && linkStopped) onNext();", "if (step === 'K6' && linkStopped) onNext();", [T.talk, MINE[2]]],
  ['11 a member is told to finish Get paid on the last page', Q, 'input.member ? K8_COPY.linkMember : K8_COPY.linkStop', 'K8_COPY.linkStop', [T.talk, T.words]],
  ['12 Home and Clients changed over', Q, "coachLandingTab() === 'CommandCenter'", "coachLandingTab() !== 'CommandCenter'", [T.words, T.talk]],
  ['13 a name saved meanwhile is overwritten by an older read', TP, ' && n > saved.current', '', [T.ls, T.lo]],
  ['14 the line about payouts is not read again when the link opens', TP, 'if (!profile.payouts_enabled) void reread();', '', [T.ls, T.lo]],
  ['15 a closed QR window keeps the line', 'src/screens/coach/CoachCodesScreen.tsx', "if (openFor.current === code) setError(", 'setError(', [T.table]],
  ['16 Invite a client promises the link while it is stopped', 'src/screens/coach/setup/CoachSetupScreen.tsx', '=== "stop"', '=== undefined', [T.table, T.pages]],
  ['17 Codes on Codes for a member', F, '{member && onCodes ? null : (', '{(', [T.table]],
  ['18 the empty Clients page shows two doors to Codes', 'src/ui/empty-states/EmptyStateNoClients.tsx', '{stopped && member ? null : handleInviteCta', '{handleInviteCta', [T.table]],
];
it.each(BREAKS)('break %s is noticed', (name, file, was, now, suites) => {
  const text = readFileSync(file, 'utf8');
  expect(text.split(was)).toHaveLength(2);
  writeFileSync(file, text.replace(was, () => now));
  try {
    const r = run(suites);
    note(`BREAK ${name}: ${r.red ? 'red' : 'GREEN'} ${r.count}`);
    expect(r.red).toBe(true);
  } finally { writeFileSync(file, text); }
});
