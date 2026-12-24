/** LO 1220 r1: breaks of my own, each put into the app's file, tried with the pull request's suites, and taken out again. Runs alone (-i). */
import { execFileSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';

jest.setTimeout(900000);
const T = {
  copy: 'src/components/coach/setup/__tests__/connectCopyStates.test.ts', codes: 'src/lib/__tests__/packagePayment.replyCodes.test.ts', sell: 'src/components/purchase/__tests__/coachCannotSell.test.tsx',
  talk: 'src/screens/coach/consultation/__tests__/stoppedTalk.test.tsx', table: 'src/__tests__/inviteStripeStop.table.test.tsx', way: 'src/navigation/__tests__/getPaidWayBack.test.tsx',
  hand: 'src/screens/coach/consultation/steps/__tests__/practiceCopy.test.ts',
};
const run = (specs: string[]) => {
  const env = { ...process.env } as Record<string, string | undefined>;
  delete env.JEST_WORKER_ID;
  try { execFileSync('npx', ['jest', '--ci', '-i', ...specs], { env: env as never, encoding: 'utf8', stdio: 'pipe', maxBuffer: 1 << 28 }); return { green: true, failed: 0 }; }
  catch (e) { const out = String((e as { stderr?: string }).stderr); return { green: false, failed: Number(/Tests:\s+(\d+) failed/.exec(out.replace(/\x1b\[[0-9;]*m/g, ''))?.[1] ?? 0) }; }
};
const BREAKS: Array<[string, string, string, string, string[]]> = [
  ['1 pending says pay now', 'src/lib/coachSetup/connectCopy.ts', 'body: "This usually takes a few minutes, and can take up to 2 business days. Clients can pay you once Stripe has finished. You can keep setting up while you wait."', 'body: view.chargesEnabled ? "Clients can pay you now." : "Clients can pay you once Stripe has finished."', [T.copy]],
  ['2 a list is always claimed', 'src/lib/coachSetup/connectCopy.ts', 'due.length > 0 ? paused.listed', 'due.length >= 0 ? paused.listed', [T.copy]],
  ['3 payouts and payments changed places', 'src/lib/coachSetup/connectCopy.ts', '? PAUSED.payouts\n            : PAUSED.payments', '? PAUSED.payments\n            : PAUSED.payouts', [T.copy]],
  ['4 the refusal loses its reference', 'src/lib/packagePayment.ts', '"coach_not_ready",\n        ref,', '"coach_not_ready",\n        null,', [T.codes, T.sell]],
  ['5 any failure makes a member', 'src/lib/coachSetup/shareStop.ts', 'if (isSubCoachBillingBlocked(err)) {', 'if (err) {', [T.table]],
  ['6 one word for all people', 'src/lib/coachSetup/shareStop.ts', '() => !!coach && members.has(coach)', '() => members.size > 0', [T.table]],
  ['7 the empty page is back', 'src/lib/coachConsultation/flow.ts', "if (id === 'K6') return !ctx.linkStopped;", "if (id === 'K6') return true;", [T.talk]],
  ['8 the count stays five', 'src/lib/coachConsultation/flow.ts', '? 4 : 5;', '? 5 : 5;', [T.talk]],
  ['9 a second Codes page', 'src/components/coach/setup/FinishGetPaid.tsx', '        pop: true,', '        pop: false,', [T.way, T.table]],
  ['10 the button goes dead after Back', 'src/components/coach/setup/FinishGetPaid.tsx', '    gone.current = false;\n', '', [T.way, 'src/navigation/__tests__/lsGetPaidOnce1199.test.tsx', 'src/__tests__/lo1220/block.test.tsx']],
  ['11 the member waits on Codes for the own link', 'src/screens/coach/CoachCodesEntry.tsx', "=== 'stop' && !member", "=== 'stop'", [T.table]],
  ['12 Home is never named', 'src/screens/coach/consultation/steps/practiceCopy.ts', "coachLandingTab() === 'CommandCenter'", 'false && coachLandingTab()', [T.hand, T.talk]],
  ['13 the line on Business profile is not read again', 'src/screens/coach/CoachTeamProfileScreen.tsx', 'if (!profile.payouts_enabled) void reread();', '', ['src/screens/coach/__tests__/lsProfileOneTruth1199.test.tsx', 'src/screens/coach/__tests__/loProfileOneTruth1199.test.tsx']],
  ['14 the refusal is a crash report', 'src/lib/packagePayment.ts', 'case "COACH_NOT_PAYOUT_READY":\n      return supportNotice(', 'case "COACH_NOT_PAYOUT_READY":\n      reportPackagePaymentFailure(step, notice("x", "x"), { status, code });\n      return supportNotice(', [T.codes, T.sell]],
];
it.each(BREAKS)('break %s is seen', (_name, file, from, to, specs) => {
  const whole = readFileSync(file, 'utf8');
  expect(whole.split(from)).toHaveLength(2);
  try { writeFileSync(file, whole.replace(from, () => to)); const got = run(specs); expect(got.green).toBe(false); expect(got.failed).toBeGreaterThan(0); } finally { writeFileSync(file, whole); }
});
it('untouched, the same suites are green', () => { expect(run(Object.values(T))).toEqual({ green: true, failed: 0 }); });
