// LS round 1 on growth-project-mobile#1277. Sent through the lane only: the cases on the code as it is, on the code before
// the change, and with one condition broken at a time.
import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

const at = (f: string) => path.resolve(__dirname, '../..', f);
const [UNIT, SUITE, PHONE] = ['src/utils/coach/__tests__/needsAnswerM.test.ts', 'src/screens/coach/lookup/__tests__/needsAnswerM.test.tsx', 'src/screens/coach/lookup/__tests__/needsAnswerMPhone.test.tsx'];
const [MINE, WALK] = ['src/screens/coach/lookup/__tests__/lsNeedsAnswer1277.test.tsx', 'src/navigation/__tests__/lsNeedsAnswerWalk1277.test.tsx'];
const [LIST, SCREEN, STORE, LOOKUP, NEEDS, HOOK, API] = ['src/screens/coach/lookup/NeedsYouList.tsx', 'src/screens/coach/lookup/ClientLookupScreen.tsx', 'src/store/doneMarksStore.ts', 'src/utils/coach/clientLookup.ts', 'src/utils/coach/needsYou.ts', 'src/screens/coach/home-v11/useCoachHomeV11.ts', 'src/services/api.ts'];
const WAS = ['src/screens/coach/home-v11/blockList.ts', HOOK, SCREEN, LIST, API, LOOKUP, NEEDS];
type Break = [name: string, edits: [file: string, from: string, to: string][]];
const LANDS = 'setWaits({ map: readWaiting(u.value?.data), began });';
const LANDED = 'setWaits({ map: readWaiting(u.value?.data), began: nextInOrder() });';
const BREAKS: Break[] = [
  ['L1 the good answer to an older mark takes the newer one for sent', [[STORE, '() => settle((marks) => ({ ...marks, [clientId]: { ...mine, answered: nextInOrder() } })),', '() => write(coachId, { ...marksOf(coachId), [clientId]: { ...mine, answered: nextInOrder() } }),']]],
  ['L2 the list counts a read from when it lands', [[SCREEN, LANDS, LANDED]]],
  ['L3 the Home counts a read from when it lands', [[HOOK, LANDS, LANDED]]],
  ['L4 the page thrown away forgets what is on its way', [[STORE, 'write(coachId, Object.fromEntries(Object.entries(marksOf(coachId)).filter(([, m]) => m.sent)));', 'write(coachId, {});']]],
  ['L5 the leaving is heard for the first coach only', [[SCREEN, "() => sendDone(coachId)), [navigation, coachId]);", '() => sendDone(coachId)), [navigation]);']]],
  ['L6 a newer message in the same millisecond is swept', [[STORE, 'Date.parse(w.lastAt) < Date.parse(m.to.lastAt)', 'Date.parse(w.lastAt) <= Date.parse(m.to.lastAt)']]],
  ['L7 Undo stands after the sending', [[STORE, 'else if (!mark.sent) undo[id] = w;', 'else undo[id] = w;']]],
  ['L8 the Home groups without the map', [[HOOK, 'needsYouAreas(needs, unread, alerts, blockedSet, waiting)', 'needsYouAreas(needs, unread, alerts, blockedSet)']]],
  ['L9 an old read that failed takes the good page away', [[SCREEN, 'if (began < newest.current) return;', "if (u.status === 'fulfilled' && began < newest.current) return;"]]],
  ['L10 Undo takes every mark back', [[STORE, 'undoDone = (coachId: string, clientId: string) => write(coachId, without(marksOf(coachId), clientId));', 'undoDone = (coachId: string, _clientId: string) => write(coachId, {});']]],
  ['L11 the sending stops at one already sent', [[STORE, 'if (sent) continue;', 'if (sent) return;']]],
  ['L12 one refusal takes every mark away', [[STORE, '() => settle((marks) => without(marks, clientId)),', '() => settle(() => ({})),']]],
];

jest.setTimeout(1_350_000);
it('the code as it is, before the change, and broken twelve times', () => {
  const start = Date.now();
  const out = at('.ls-breaks.json');
  const say = (line: string) => process.stdout.write(`\nLSB ${line.replace(/\x1b\[[0-9;]*m/g, '').replace(/\n/g, '\nLSB . ')}\n`);
  const run = (name: string, tests: string[], seeds: number, words: number) => {
    const t0 = Date.now();
    try { execFileSync('npx', ['jest', '--ci', '--json', `--outputFile=${out}`, ...tests], { cwd: at('.'), stdio: 'ignore', env: { ...process.env, JEST_WORKER_ID: undefined as never, LS_SEEDS: String(seeds) } }); } catch { /* red is asked for */ }
    if (!fs.existsSync(out)) { say(`${name}: NO RESULT`); return; }
    const got = JSON.parse(fs.readFileSync(out, 'utf8')) as { testResults: { name: string; message: string; assertionResults: { status: string; fullName: string; failureMessages: string[] }[] }[] };
    fs.unlinkSync(out);
    say(`== ${name} (${Math.round((Date.now() - t0) / 1000)} s)`);
    for (const file of got.testResults) {
      const red = file.assertionResults.filter((a) => a.status === 'failed');
      say(`${path.basename(file.name)}: ${red.length} red, ${file.assertionResults.length - red.length} green${file.assertionResults.length ? '' : ` DID NOT RUN ${file.message.slice(0, 1500)}`}`);
      for (const a of red.slice(0, words > 1000 ? 99 : 5)) say(`   red: ${a.fullName}${words ? `\n${(a.failureMessages[0] ?? '').slice(0, words)}` : ''}`);
    }
  };
  run('AS IT IS', [UNIT, SUITE, PHONE, MINE, WALK], 150, 2500);
  const swap = (files: string[], work: () => void) => {
    const kept = files.map((f) => [f, fs.readFileSync(at(f), 'utf8')] as const);
    try { work(); } finally { for (const [f, was] of kept) fs.writeFileSync(at(f), was); }
  };
  swap(WAS, () => {
    WAS.forEach((f, i) => fs.copyFileSync(at(`src/__tests__/zzBase/${i + 1}.txt`), at(f)));
    run('BEFORE THE CHANGE', [UNIT, SUITE, PHONE, WALK], 1, 0);
  });
  for (const [name, edits] of BREAKS) {
    if (Date.now() - start > 1_080_000) { say(`${name}: no time left`); continue; }
    swap(edits.map(([f]) => f), () => {
      for (const [f, from, to] of edits) {
        const now = fs.readFileSync(at(f), 'utf8');
        if (now.split(from).length !== 2) { say(`${name}: NOT APPLIED, ${now.split(from).length - 1} places`); return; }
        fs.writeFileSync(at(f), now.replace(from, () => to));
      }
      run(name, [UNIT, SUITE, MINE, WALK], 30, 260);
    });
  }
});
