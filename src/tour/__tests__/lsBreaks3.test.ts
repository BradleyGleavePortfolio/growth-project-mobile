/** LS: my own breaks. Each part undone once in this checkout, the named files run in a child, the part put back. */
import { spawnSync } from 'child_process';
import { readFileSync, unlinkSync, writeFileSync } from 'fs';

const STORE = 'src/tour/tourStore.ts'; const TUT = 'src/tutorial/tutorialStore.ts'; const HOST = 'src/components/tutorial/TutorialHost.tsx';
const T1 = 'src/tour/__tests__/tourStore.test.ts'; const T2 = 'src/tour/__tests__/tourSkipped.test.tsx';
const REOPEN = 'src/tutorial/__tests__/tutorialReopen.test.ts'; const GATE = 'src/lib/__tests__/packagePromptGate.test.ts';
const OUT = 'src/services/__tests__/authActions.onboardingDoneMark.profileCache.test.ts'; const RINGS = 'src/screens/client/__tests__/RingsHomeTour.test.tsx';
const SHEET = 'src/components/tutorial/__tests__/TutorialOverlay.test.tsx'; const TRUTH = 'src/tutorial/__tests__/tutorialTruth.test.tsx';
const SET = 'src/screens/client/settings/__tests__/SettingsScreen.parity.test.tsx'; const CARDS = 'src/components/tutorial/__tests__/tutorialCards.test.tsx';
const FUZZ = 'src/tour/__tests__/lsFuzz.test.ts'; const MINE = 'src/tour/__tests__/lsHost.test.tsx'; const DEL = 'src/services/__tests__/lsDeleted.test.ts';
const B: Array<[string, string, string, string, string[]]> = [
  ['00a control, my own files', STORE, 'const SETTINGS', 'const SETTINGS', ['src/tour/__tests__/lsTwo.test.ts', 'src/tour/__tests__/lsGap.test.ts']],
  ['08 the copy of A lands on B', STORE, 'if (state().userId !== userId || copyRead) return;', 'if (copyRead) return;', ['src/tour/__tests__/lsGap.test.ts']],
  ['22 the host hears "known" only, not the later skip', HOST, '[tourKnown, tourSkipped]', '[tourKnown]', [MINE]],
];
const out: string[] = [];
it.each(B)('%s', (name, file, was, now, tests) => {
  const text = readFileSync(file, 'utf8');
  expect(text.split(was).length).toBe(2);
  writeFileSync(file, text.replace(was, () => now));
  const store = readFileSync(STORE, 'utf8');
  if (name.startsWith('00b')) {
    expect(store).toContain('hydrateTour(userId: string)'); expect(store).toContain('if (!state().known || isOpen');
    writeFileSync(STORE, store.replace('hydrateTour(userId: string)', 'hydrateTour(userId: string, ask = false)').replace('if (!state().known || isOpen', 'if (ask || !state().known || isOpen'));
  }
  try {
    const r = spawnSync('npx', ['jest', '--ci', '--json', '--outputFile=ls-out.json', ...tests], { encoding: 'utf8', env: { ...process.env, JEST_WORKER_ID: undefined } as unknown as NodeJS.ProcessEnv, maxBuffer: 1 << 28 });
    let red: string[] = []; let total = 0;
    try {
      const j = JSON.parse(readFileSync('ls-out.json', 'utf8')); unlinkSync('ls-out.json'); total = j.numTotalTests;
      red = j.testResults.flatMap((f: { name: string; message: string; assertionResults: Array<{ status: string; fullName: string }> }) => {
        const bad = f.assertionResults.filter((a) => a.status === 'failed').map((a) => a.fullName);
        return bad.length || !f.message || f.assertionResults.length ? bad : [`FILE DID NOT RUN ${f.name} ${f.message.slice(0, 200)}`];
      });
    } catch (e) { red = [`NO RESULT ${String(e)} ${r.stderr.slice(-400)}`]; }
    for (const l of `${r.stdout}\n${r.stderr}`.split('\n').filter((x) => /LSFUZZ|LSDEL|LSPROBE/.test(x))) process.stderr.write(`${name.slice(0, 3)} ${l.trim().slice(0, 1500)}\n`);
    if (name.startsWith('00')) process.stderr.write(`${name.slice(0, 3)} RED: ${red.join(' || ')}\n`);
    out.push(`LSBREAK ${name} | ${red.length} of ${total} red | ${red[0] ?? 'SURVIVED'}`);
    process.stderr.write(`${out[out.length - 1]}\n`);
  } finally { if (name.startsWith('00b')) writeFileSync(STORE, store); writeFileSync(file, text); }
}, 240000);
afterAll(() => { process.stderr.write(`\n${out.join('\n')}\n`); });
