/**
 * @jest-environment node
 *
 * LS lens, round 1 of growth-project-mobile#1220: runs, one after the other, (1) the seat's own cases, (2) the suites on the head joined with main, (3) one break. Throwaway, never merged.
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

const RELATED = ['src/components/coach/setup/FinishGetPaid.tsx', 'src/components/coach/setup/InviteShareCard.tsx', 'src/lib/coachConsultation/flow.ts', 'src/lib/coachSetup/connectCopy.ts', 'src/lib/coachSetup/shareStop.ts',
  'src/lib/packagePayment.ts', 'src/screens/coach/BulkInviteScreen.tsx', 'src/screens/coach/CoachCodesEntry.tsx', 'src/screens/coach/CoachCodesScreen.tsx', 'src/screens/coach/CoachTeamProfileScreen.tsx', 'src/screens/coach/InviteCodesScreen.tsx',
  'src/screens/coach/consultation/CoachConsultationFlow.tsx', 'src/screens/coach/consultation/steps/K8PracticeReady.tsx', 'src/screens/coach/consultation/steps/practiceCopy.ts', 'src/screens/coach/money/MoneyScreen.tsx', 'src/screens/coach/setup/CoachSetupScreen.tsx', 'src/ui/empty-states/EmptyStateNoClients.tsx'];
it('joined with main: every suite that touches the changed files', () => {
  const r = run(['--findRelatedTests', ...RELATED, '--testPathIgnorePatterns', '1220\\.test', '/node_modules/']);
  note(`JOINED ${r.count}`); r.names.forEach((n) => note(`  red: ${n}`));
  if (r.red) note(r.text.slice(Math.max(0, r.text.indexOf('\u25cf'))).slice(0, 6000));
  expect(r.red).toBe(false);
});
it('joined with main: the types', () => {
  const out = spawnSync('npx', ['tsc', '--noEmit'], { encoding: 'utf8', maxBuffer: 1 << 28 });
  const bad = out.stdout.split('\n').filter((l) => /error TS/.test(l) && !/1220\.test/.test(l));
  note(`TYPES ${out.status} other than the seat's files: ${bad.length}`); bad.slice(0, 10).forEach((l) => note(`  ${l}`));
  expect(bad).toEqual([]);
});
it('the seat\'s own cases', () => {
  const r = run(MINE);
  note(`MINE ${r.count}`); r.names.forEach((n) => note(`  red: ${n}`));
  const at = r.text.indexOf('F1: a day');
  note(r.text.slice(Math.max(0, r.text.indexOf('faults \u203a F1'))).slice(0, 1500)); void at;
});
it('the cure of F1, tried', () => {
  const file = 'src/lib/coachSetup/connectCopy.ts';
  const text = readFileSync(file, 'utf8');
  const was = 'if (Number.isNaN(d.getTime())) return null;';
  expect(text.split(was)).toHaveLength(2);
  writeFileSync(file, text.replace(was, () => 'if (Number.isNaN(d.getTime()) || d.getTime() < Date.now()) return null;'));
  try { const r = run([T.copy, MINE[0], 'src/components/coach/setup/__tests__/coachSetupRound2.test.tsx']); note(`CURE F1 ${r.count}`); r.names.forEach((n) => note(`  red: ${n}`)); } finally { writeFileSync(file, text); }
});

const C = 'src/lib/coachSetup/connectCopy.ts'; const S = 'src/lib/coachSetup/shareStop.ts'; const F = 'src/components/coach/setup/FinishGetPaid.tsx';
const P = 'src/lib/packagePayment.ts'; const K = 'src/screens/coach/consultation/CoachConsultationFlow.tsx'; const Q = 'src/screens/coach/consultation/steps/practiceCopy.ts';
const TP = 'src/screens/coach/CoachTeamProfileScreen.tsx';
export const BREAKS: Array<[string, string, string, string, string[]]> = [
  ['13 a name saved meanwhile is overwritten by an older read', TP, ' && n > saved.current', '', [T.ls, T.lo, 'src/screens/coach/__tests__/TeamProfileAfterGetPaid.test.tsx']],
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
