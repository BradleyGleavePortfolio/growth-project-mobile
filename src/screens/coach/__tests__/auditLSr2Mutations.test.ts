/**
 * @jest-environment node
 * AUDIT LS round 2 on #1165: one part undone at a time, the covering suites run on it; and the red proof again. Never merged.
 */
import { execFileSync, spawn } from 'child_process';
import { existsSync, readFileSync, writeFileSync, symlinkSync } from 'fs';
import { join, resolve } from 'path';

const ROOT = resolve(__dirname, '../../../..');
const C = 'src/screens/coach/__tests__/';
const [L, P, S, H, A, F] = [`${C}workoutBuilderAnyLine.test.tsx`, `${C}workoutBuilderOnPhone.test.tsx`, 'src/hooks/__tests__/useAutosaveSentCopies.test.tsx', 'src/components/coach/workout-builder/__tests__/stepperFieldHeld.test.tsx', 'src/components/coach/ai-entry/__tests__/adjustForClient.test.tsx', 'src/api/__tests__/workoutBuilderApi.saves.test.ts'];
const [HOOK, SAVES, PAGE, BAR, LINE] = ['src/hooks/useAutosave.ts', 'src/hooks/useWorkoutBuilder.ts', 'src/screens/coach/CoachWorkoutBuilderScreen.tsx', 'src/components/coach/ai-entry/ClientCopyBar.tsx', 'src/components/coach/workout-builder/StepperField.tsx'];
type Undo = { name: string; file: string; from: string; to: string; run: string[] };
const UNDO: Undo[] = [
  { name: '1 the starting point moves before the check', file: HOOK, from: `        if (isTakenOver()) return;\n        // The user's ops landed`, to: `        // The user's ops landed`, run: [S, L] },
  { name: '2a the save does not wait for the autosave', file: PAGE, from: 'if (planId && autosaveEnabled) await autosaveAnswered(planId);', to: '', run: [L, S] },
  { name: '2b an autosave does not wait for the save', file: HOOK, from: 'if (save || currentInFlightRef.current !== null', to: 'if (currentInFlightRef.current !== null', run: [L, S] },
  { name: '2c what waited for the save does not go out after it', file: HOOK, from: '        if (save) void save.then(() => pumpRef.current());\n', to: '', run: [L, S] },
  { name: '2d the wait has no end', file: HOOK, from: 'const late = setTimeout(done, ANSWER_MS);', to: 'const late = setTimeout(() => undefined, ANSWER_MS);', run: [L, S] },
  { name: '2e the autosave of the page before is not waited for', file: HOOK, from: 'Promise.all([onTheWay.get(planId), inTime(', to: 'Promise.all([undefined, inTime(', run: [L, S] },
  { name: '2f after the save the page does not take the saved plan as its own', file: PAGE, from: 'if (kept && autosaveAdopt(serverCopyOf(kept))) laidPlanRef.current = kept;', to: 'void kept;', run: [L, S] },
  { name: '3a the page opened again takes the first read', file: PAGE, from: 'const read = await readNewest({ cancelRefetch: false });', to: 'const read = await refetchPlan({ cancelRefetch: false });', run: [L] },
  { name: '3b the read after a refused autosave', file: PAGE, from: 'const result = await readNewest();', to: 'const result = await refetchPlan();', run: [L] },
  { name: '3c the first read of the save', file: PAGE, from: 'const read = await readNewest();\n        if (read?.isError) throw new Error(\'the workout plan was not read before the save\');', to: 'const read = await refetchPlan();\n        if (read?.isError) throw new Error(\'the workout plan was not read before the save\');', run: [L] },
  { name: '4a a new key at each tap', file: SAVES, from: 'if (asked.current?.what !== what) asked', to: 'asked', run: [L, A] },
  { name: '4b the key does not look at the workout', file: BAR, from: 'await assign.mutateAsync({ planId, content, input', to: 'await assign.mutateAsync({ planId, input', run: [L, A] },
  { name: '4c the key stays after a success', file: SAVES, from: '      asked.current = null;\n', to: '', run: [L, A] },
  { name: '5 no Saving at the top', file: PAGE, from: `saving === 'before' ? 'saving' : autosave.status`, to: 'autosave.status', run: [L, P] },
  { name: '6 the word beside the number shrinks', file: LINE, from: 'label: { flexGrow: 1, flexShrink: 0, maxWidth', to: 'label: { flexGrow: 1, flexShrink: 1, maxWidth', run: [P] },
  { name: '7 the workout is shut only after the page is', file: PAGE, from: `    if (planId) savesOnTheirWay.set(planId, save);\n    try {\n      await shutPage();`, to: `    try {\n      await shutPage();\n      if (planId) savesOnTheirWay.set(planId, save);`, run: [L, S] },
  { name: 'merge a: minus and plus take a tap while held', file: LINE, from: 'disabled={!enabled || held}', to: 'disabled={!enabled}', run: [H, L] },
  { name: 'merge b: minus and plus turn grey while held', file: LINE, from: 'const canUp = (editable || held) && value < max;', to: 'const canUp = editable && value < max;', run: [H, L] },
  { name: 'merge c: the page does not hold the reps', file: PAGE, from: `                  held={saving !== 'no'}\n                  value={row.reps_or_duration_seconds}`, to: '                  value={row.reps_or_duration_seconds}', run: [L] },
  { name: 'sign-out keeps the saves on their way', file: HOOK, from: '  savesOnTheirWay.clear();\n', to: '', run: [L, S] },
];
const say = (line: string) => process.stdout.write(`\u25CF ${line}\n`);
const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const jestOn = (cwd: string, files: string[]) => new Promise<{ failed: number; passed: number; names: string[]; out: string }>((done) => {
  const { JEST_WORKER_ID: _, NODE_ENV: __, ...env } = process.env;
  const report = join(cwd, 'ls-report.json');
  const child = spawn('npx', ['jest', '--ci', '--runInBand', '--json', `--outputFile=${report}`, ...files], { cwd, env: env as NodeJS.ProcessEnv });
  let out = ''; child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { out += d; });
  child.on('close', () => {
    if (!existsSync(report)) return done({ failed: -1, passed: -1, names: [], out });
    const r = JSON.parse(readFileSync(report, 'utf8'));
    execFileSync('rm', [report]);
    done({ failed: r.numFailedTests, passed: r.numPassedTests, names: r.testResults.flatMap((f: any) => (f.assertionResults.length ? f.assertionResults : [{ status: 'failed', fullName: `NO TEST RAN: ${String(f.message).slice(0, 300)}` }])).filter((t: any) => t.status === 'failed').map((t: any) => t.fullName), out });
  });
});
const place = (at: string, sha: string) => { git(ROOT, 'worktree', 'add', '--detach', '-f', at, sha); symlinkSync(join(ROOT, 'node_modules'), join(at, 'node_modules')); };

it('one part undone at a time, and the red proof', async () => {
  const todo = [...UNDO];
  const lived: string[] = [];
  const work = async (k: number) => {
    const at = `/tmp/ls-m${k}`; place(at, 'HEAD');
    if (k === 0) { const r = await jestOn(at, [L, P, S, H, A, F]); say(`AT THE HEAD: ${r.failed} failed, ${r.passed} passed ${r.names.slice(0, 4).join(' | ')}`); }
    if (k === 1) {
      git(ROOT, 'fetch', '-q', '--depth', '1', 'origin', '8a6678b60f883ded7f3f24731cc264ac2d0e7995'); place('/tmp/ls-red', '8a6678b60f883ded7f3f24731cc264ac2d0e7995');
      const r = await jestOn('/tmp/ls-red', [L, P, S, 'src/__tests__/coachWorkoutBuilderAutosave.test.tsx', 'src/__tests__/coachWorkoutBuilderUndo.test.tsx']);
      say(`RED PROOF at 8a6678b6: ${r.failed} failed, ${r.passed} passed`);
    }
    if (k === 2) {
      git(ROOT, 'fetch', '-q', '--depth', '1', 'origin', '67bf7b070300e2846103a468a0136293f1633ed5');
      const mine = readFileSync(join(at, LINE), 'utf8'); writeFileSync(join(at, LINE), `${git(ROOT, 'show', `67bf7b070300e2846103a468a0136293f1633ed5:${LINE}`)}\n`);
      const r = await jestOn(at, [H, L]); say(`RED PROOF of the merge, the line as main has it: ${r.failed} failed, ${r.passed} passed: ${r.names.slice(0, 6).map((n) => n.slice(0, 90)).join(' | ')}`);
      writeFileSync(join(at, LINE), mine);
    }
    if (k === 3) {
      const page = join(at, PAGE); const was = readFileSync(page, 'utf8');
      const wait = 'if (planId && autosaveEnabled) await autosaveAnswered(planId);'; if (was.split(wait).length !== 2) throw new Error('no wait');
      writeFileSync(page, was.replace(wait, `${wait}\n      if (planId && savesOnTheirWay.get(planId) !== save) return; // The coach has signed out.`));
      const r = await jestOn(at, [`${C}auditLSr2Set.test.tsx`, L, S]); say(`CURE TRIED, a signed-out save stops: ${r.failed} failed, ${r.passed} passed; ${r.names.join(' | ')}`);
      writeFileSync(page, was);
      git(ROOT, 'fetch', '-q', '--depth', '1', 'origin', '50ea5c7505340df7603eb61f9253cce63616160d'); place('/tmp/ls-before', '50ea5c7505340df7603eb61f9253cce63616160d');
      for (const name of ['Set', 'RandomA', 'RandomB', 'RandomC']) writeFileSync(join('/tmp/ls-before', `${C}auditLSr2${name}.test.tsx`), readFileSync(join(ROOT, `${C}auditLSr2${name}.test.tsx`)));
      for (const name of ['Set', 'RandomA', 'RandomB', 'RandomC']) {
        const b = await jestOn('/tmp/ls-before', [`${C}auditLSr2${name}.test.tsx`]);
        say(`BEFORE (50ea5c75) ${name}: ${b.failed} failed, ${b.passed} passed; ${b.names.slice(0, 40).map((n) => n.slice(0, 200)).join(' | ')}`);
        b.out.split('\n').filter((l) => /^\u25CF (visits|signed|hung|the save after|two pages|assign)/.test(l) || /^    visit \d+:/.test(l)).forEach((l) => say(`  BEFORE ${l.trim().slice(0, 420)}`));
      }
    }
    for (let m = todo.shift(); m; m = todo.shift()) {
      const file = join(at, m.file); const was = readFileSync(file, 'utf8');
      if (was.split(m.from).length !== 2) { say(`UNDONE ${m.name}: THE PLACE IS NOT THERE ONCE (${was.split(m.from).length - 1})`); lived.push(m.name); continue; }
      writeFileSync(file, was.replace(m.from, () => m!.to));
      const r = await jestOn(at, m.run);
      say(`UNDONE ${m.name}: ${r.failed} failed, ${r.passed} passed; ${r.names.slice(0, 2).map((n) => n.slice(0, 160)).join(' | ')}${r.failed < 0 ? r.out.slice(-600) : ''}`);
      if (!r.failed) lived.push(m.name);
      writeFileSync(file, was);
    }
  };
  await Promise.all([0, 1, 2, 3].map(work));
  say(`LIVED: ${lived.join(' / ') || 'none'}`);
}, 1_440_000);
