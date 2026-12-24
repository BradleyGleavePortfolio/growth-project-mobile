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
  { name: '4a a new key at each tap', file: SAVES, from: 'if (asked.current?.what !== what) asked', to: 'asked', run: [L, A], only: 'Assign to' },
  { name: '4b the key does not look at the workout', file: BAR, from: 'await assign.mutateAsync({ planId, content, input', to: 'await assign.mutateAsync({ planId, input', run: [L, A], only: 'Assign to' },
  { name: '4c the key stays after a success', file: SAVES, from: '      asked.current = null;\n', to: '', run: [L, A], only: 'Assign to' },
  { name: '5 no Saving at the top', file: PAGE, from: `saving === 'before' ? 'saving' : autosave.status`, to: 'autosave.status', run: [L, P], only: 'a workout opened again while its save runs' },
  { name: '6 the word beside the number shrinks', file: LINE, from: 'label: { flexGrow: 1, flexShrink: 0, maxWidth', to: 'label: { flexGrow: 1, flexShrink: 1, maxWidth', run: [P] },
  { name: '7 the workout is shut only after the page is', file: PAGE, from: `    if (planId) savesOnTheirWay.set(planId, save);\n    try {\n      await shutPage();`, to: `    try {\n      await shutPage();\n      if (planId) savesOnTheirWay.set(planId, save);`, run: [L, S], only: 'a workout left while it is saved' },
  { name: 'merge a: minus and plus take a tap while held', file: LINE, from: 'disabled={!enabled || held}', to: 'disabled={!enabled}', run: [H, L], only: 'nothing on the page changes' },
  { name: 'merge b: minus and plus turn grey while held', file: LINE, from: 'const canUp = (editable || held) && value < max;', to: 'const canUp = editable && value < max;', run: [H, L], only: 'nothing on the page changes' },
  { name: 'merge c: the page does not hold the reps', file: PAGE, from: `                  held={saving !== 'no'}\n                  value={row.reps_or_duration_seconds}`, to: '                  value={row.reps_or_duration_seconds}', run: [L], only: 'nothing on the page changes' },
  { name: 'sign-out keeps the saves on their way', file: HOOK, from: '  savesOnTheirWay.clear();\n', to: '', run: [L, S], only: 'signed out before' },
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
    if (k === 3) {
      const x = `${C}auditLSr2SignedOut.test.tsx`; const page = join(at, PAGE); const was = readFileSync(page, 'utf8');
      const a = await jestOn(at, [x], 'signs out while the save waits'); say(`THE CASE at the head: ${a.failed} failed, ${a.passed} passed ${a.out.split('\n').filter((l) => /^    [-+] /.test(l)).join(' ').slice(0, 300)}`);
      const wait = 'if (planId && autosaveEnabled) await autosaveAnswered(planId);'; if (was.split(wait).length !== 2) throw new Error('no wait');
      writeFileSync(page, was.replace(wait, `${wait}\n      if (planId && savesOnTheirWay.get(planId) !== save) return; // The coach has signed out.`));
      const b = await jestOn(at, [x], 'signs out while the save waits'); say(`THE CASE with the line: ${b.failed} failed, ${b.passed} passed`); writeFileSync(page, was);
      const old = '50ea5c7505340df7603eb61f9253cce63616160d'; git(ROOT, 'fetch', '-q', '--depth', '1', 'origin', old); place('/tmp/ls-before', old);
      for (const name of ['SignedOut', 'Set', 'RandomA', 'RandomC']) writeFileSync(join('/tmp/ls-before', `${C}auditLSr2${name}.test.tsx`), readFileSync(join(ROOT, `${C}auditLSr2${name}.test.tsx`)));
      const c = await jestOn('/tmp/ls-before', [x], 'signs out while the save waits'); say(`THE CASE before (50ea5c75): ${c.failed} failed, ${c.passed} passed`);
      for (const name of ['Set', 'RandomA', 'RandomC']) {
        const r = await jestOn('/tmp/ls-before', [`${C}auditLSr2${name}.test.tsx`]);
        say(`BEFORE (50ea5c75) ${name}: ${r.failed} failed, ${r.passed} passed; ${r.names.slice(0, 40).map((n) => n.slice(0, 200)).join(' | ')} [${Math.round((Date.now() - start) / 1000)} s]`);
        r.out.split('\n').filter((l) => /^\u25CF (visits|signed|hung|the save after|two pages|assign)/.test(l) || /^    visit \d+:/.test(l)).forEach((l) => say(`  BEFORE ${l.trim().slice(0, 420)}`));
      }
      return;
    }
    for (let m = Date.now() - start < 1_140_000 ? todo.shift() : undefined; m; m = Date.now() - start < 1_140_000 ? todo.shift() : undefined) await undo(m, false);
    for (let m = again.shift(); m && Date.now() - start < 700_000; m = again.shift()) await undo(m, true);
  };
  await Promise.all([0, 1, 2, 3].map(work));
  say(`NOT RUN: ${[...todo, ...again].map((m) => m.name).join(' / ') || 'none'}`);
}, 1_400_000);
