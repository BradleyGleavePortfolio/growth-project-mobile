/** @jest-environment node */
// AUDIT LS round 2 on #1165: one part undone at a time, the covering suites run on it; and the red proof again. Never merged.
import { execFileSync, spawn } from 'child_process';
import { existsSync, readFileSync, writeFileSync, symlinkSync } from 'fs';
import { join, resolve } from 'path';

const ROOT = resolve(__dirname, '../../../..');
const C = 'src/screens/coach/__tests__/';
const [L, P, S, H, A, F] = [`${C}workoutBuilderAnyLine.test.tsx`, `${C}workoutBuilderOnPhone.test.tsx`, 'src/hooks/__tests__/useAutosaveSentCopies.test.tsx', 'src/components/coach/workout-builder/__tests__/stepperFieldHeld.test.tsx', 'src/components/coach/ai-entry/__tests__/adjustForClient.test.tsx', 'src/api/__tests__/workoutBuilderApi.saves.test.ts'];
const [HOOK, SAVES, PAGE, BAR, LINE] = ['src/hooks/useAutosave.ts', 'src/hooks/useWorkoutBuilder.ts', 'src/screens/coach/CoachWorkoutBuilderScreen.tsx', 'src/components/coach/ai-entry/ClientCopyBar.tsx', 'src/components/coach/workout-builder/StepperField.tsx'];
type Undo = { name: string; file: string; from: string; to: string; run: string[]; only?: string };
const UNDO: Undo[] = [
  { name: '1 the starting point moves before the check', file: HOOK, from: `        if (isTakenOver()) return;\n        // The user's ops landed`, to: `        // The user's ops landed`, run: [S, L], only: 'never on their way|first read of the save|opened again' },
  { name: '2a the save does not wait for the autosave', file: PAGE, from: 'if (planId && autosaveEnabled) await autosaveAnswered(planId);', to: '', run: [L, S], only: 'never on their way' },
  { name: '2b an autosave does not wait for the save', file: HOOK, from: 'if (save || currentInFlightRef.current !== null', to: 'if (currentInFlightRef.current !== null', run: [L, S], only: 'never on their way' },
  { name: '2c what waited for the save does not go out after it', file: HOOK, from: '        if (save) void save.then(() => pumpRef.current());\n', to: '', run: [L, S], only: 'never on their way|opened again' },
  { name: '2d the wait has no end', file: HOOK, from: 'const late = setTimeout(done, ANSWER_MS);', to: 'const late = setTimeout(() => undefined, ANSWER_MS);', run: [L, S], only: 'never on their way' },
  { name: '2e the autosave of the page before is not waited for', file: HOOK, from: 'Promise.all([onTheWay.get(planId), inTime(', to: 'Promise.all([undefined, inTime(', run: [L, S], only: 'never on their way|opened again' },
  { name: '2f after the save the page does not take the saved plan as its own', file: PAGE, from: 'if (kept && autosaveAdopt(serverCopyOf(kept))) laidPlanRef.current = kept;', to: 'void kept;', run: [L, S], only: 'never on their way|at once after Save changes|^Save changes|opened again while' },
  { name: '3a the page opened again takes the first read', file: PAGE, from: 'const read = await readNewest({ cancelRefetch: false });', to: 'const read = await refetchPlan({ cancelRefetch: false });', run: [L], only: 'newer one stops|opened again' },
  { name: '3b the read after a refused autosave', file: PAGE, from: 'const result = await readNewest();', to: 'const result = await refetchPlan();', run: [L], only: 'newer one stops|opened again|refused' },
  { name: '3c the first read of the save', file: PAGE, from: 'const read = await readNewest();\n        if (read?.isError) throw new Error(\'the workout plan was not read before the save\');', to: 'const read = await refetchPlan();\n        if (read?.isError) throw new Error(\'the workout plan was not read before the save\');', run: [L], only: 'newer one stops|opened again|never on their way' },
  { name: '4a a new key at each tap', file: SAVES, from: 'if (asked.current?.what !== what) asked', to: 'asked', run: [L, A], only: 'Assign to' },
  { name: '4b the key does not look at the workout', file: BAR, from: 'await assign.mutateAsync({ planId, content, input', to: 'await assign.mutateAsync({ planId, input', run: [L, A], only: 'Assign to' },
  { name: '4c the key stays after a success', file: SAVES, from: '      asked.current = null;\n', to: '', run: [L, A], only: 'Assign to' },
  { name: '5 no Saving at the top', file: PAGE, from: `saving === 'before' ? 'saving' : autosave.status`, to: 'autosave.status', run: [L, P], only: 'opened again' },
  { name: '6 the word beside the number shrinks', file: LINE, from: 'label: { flexGrow: 1, flexShrink: 0, maxWidth', to: 'label: { flexGrow: 1, flexShrink: 1, maxWidth', run: [P] },
  { name: '7 the workout is shut only after the page is', file: PAGE, from: `    if (planId) savesOnTheirWay.set(planId, save);\n    try {\n      await shutPage();`, to: `    try {\n      await shutPage();\n      if (planId) savesOnTheirWay.set(planId, save);`, run: [L, S], only: 'opened again' },
  { name: 'merge a: minus and plus take a tap while held', file: LINE, from: 'disabled={!enabled || held}', to: 'disabled={!enabled}', run: [H, L], only: 'nothing on the page changes' },
  { name: 'merge b: minus and plus turn grey while held', file: LINE, from: 'const canUp = (editable || held) && value < max;', to: 'const canUp = editable && value < max;', run: [H, L], only: 'nothing on the page changes' },
  { name: 'merge c: the page does not hold the reps', file: PAGE, from: `                  held={saving !== 'no'}\n                  value={row.reps_or_duration_seconds}`, to: '                  value={row.reps_or_duration_seconds}', run: [L], only: 'nothing on the page changes' },
  { name: 'sign-out keeps the saves on their way', file: HOOK, from: '  savesOnTheirWay.clear();\n', to: '', run: [L, S], only: 'signed out|opened again' },
];
const say = (line: string) => process.stdout.write(`\u25CF ${line}\n`);
const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const jestOn = (cwd: string, files: string[], only?: string) => new Promise<{ failed: number; passed: number; names: string[]; out: string }>((done) => {
  const { JEST_WORKER_ID: _, NODE_ENV: __, ...env } = process.env;
  const report = join(cwd, 'ls-report.json');
  const child = spawn('npx', ['jest', '--ci', '--runInBand', '--json', `--outputFile=${report}`, ...(only ? ['-t', only] : []), ...files], { cwd, env: env as NodeJS.ProcessEnv });
  let out = ''; child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { out += d; });
  child.on('close', () => {
    if (!existsSync(report)) return done({ failed: -1, passed: -1, names: [], out });
    const r = JSON.parse(readFileSync(report, 'utf8'));
    execFileSync('rm', [report]);
    done({ failed: r.numFailedTests, passed: r.numPassedTests, names: r.testResults.flatMap((f: any) => (f.assertionResults.length ? f.assertionResults : [{ status: 'failed', fullName: `NO TEST RAN: ${String(f.message).slice(0, 300)}` }])).filter((t: any) => t.status === 'failed').map((t: any) => t.fullName), out });
  });
});
const place = (at: string, sha: string) => { git(ROOT, 'worktree', 'add', '--detach', '-f', at, sha); symlinkSync(join(ROOT, 'node_modules'), join(at, 'node_modules')); };

it('one part undone at a time', async () => {
  const start = Date.now(); const todo = [...UNDO]; const again: Undo[] = [];
  const work = async (k: number) => {
    const at = `/tmp/ls-m${k}`; place(at, 'HEAD');
    const undo = async (m: Undo, whole: boolean) => {
      const file = join(at, m.file); const was = readFileSync(file, 'utf8');
      if (was.split(m.from).length !== 2) { say(`UNDONE ${m.name}: THE PLACE IS NOT THERE ONCE`); return; }
      writeFileSync(file, was.replace(m.from, () => m.to));
      const small = m.run.filter((f) => f !== L); const parts = [];
      if (small.length && !whole) parts.push(await jestOn(at, small));
      if (m.run.includes(L)) parts.push(await jestOn(at, [L], whole ? undefined : m.only));
      writeFileSync(file, was);
      const failed = parts.reduce((n, r) => n + r.failed, 0); const names = parts.flatMap((r) => r.names);
      say(`UNDONE ${m.name}${whole ? ' (the whole suite)' : ''}: ${failed} failed, ${parts.reduce((n, r) => n + r.passed, 0)} passed; ${names.slice(0, 2).map((n) => n.slice(0, 170)).join(' | ')} [${Math.round((Date.now() - start) / 1000)} s]${parts.some((r) => r.failed < 0) ? parts.map((r) => r.out.slice(-500)).join() : ''}`);
      if (!failed && !whole && m.run.includes(L)) again.push(m);
    };
    for (let m = todo.shift(); m && Date.now() - start < 1_140_000; m = todo.shift()) await undo(m, false);
    for (let m = again.shift(); m && Date.now() - start < 700_000; m = again.shift()) await undo(m, true);
  };
  await Promise.all([0, 1, 2, 3].map(work));
  say(`NOT RUN: ${[...todo, ...again].map((m) => m.name).join(' / ') || 'none'}`);
}, 1_400_000);
