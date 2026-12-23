/** Scratch of review seat LS, round 2: each part undone alone in a copy of the tree, the round's four files run on it. Never merged. */
import { execSync, spawn } from 'child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'fs';
import { join } from 'path';

jest.setTimeout(1400000);
const root = process.cwd();
const E = 'src/screens/coach/payments/CoachPackageEditScreen.tsx';
const L = 'src/screens/coach/payments/CoachPackagesListScreen.tsx';
const C = 'src/screens/coach/payments/CoachPackageSubscribersScreen.tsx';
const K = 'src/ui/layout/keepInView.ts';
const HOOK: [string, string, string][] = [[K, 'export function useFieldInView(under = 0) {', 'export function useFieldInView(under = 0, above = 0) {'], [K, 'Math.min(box.height + under, room.current)', 'Math.min(box.height + under, room.current - above)'], [K, '[end, room, under]', '[end, room, under, above]'],
  [E, 'lineHeight * fontScale);', 'lineHeight * fontScale, useScreenInsets().top);'], [E, 'import GreenBack from', 'import { useScreenInsets } from "../../../ui/layout/Screen";\nimport GreenBack from']];
const M: [string, [string, string, string][]][] = [
  ['THE FIX TRIED', HOOK],
  ['12 the still block is there for a package that cannot be shared', [[E, ') : shareable && payGate === "loading" ? (', ') : payGate === "loading" ? (']]],
  ['25 hook: a focus with no keyboard goes', [[K, 'if (room.current > 0 && Keyboard.isVisible()) bring();', 'if (room.current > 0) bring();']]],
  ['28 hook: the end is kept when the keyboard goes', [[K, 'end.current = null; });', '});']]],
  ['34 editor: Make live with unsaved edits', [[E, 'disabled={publishing || unsaved}', 'disabled={publishing}']]],
  ['34b editor: Make live with unsaved edits, no second lock', [[E, 'if (mode === "publish" && unsaved) {', 'if (false) {']]],
  ['35 editor: a save may run twice', [[E, '    if (saveInFlight.current) return;\n', '']]],
  ['36 hook: a scroll is not remembered', [[K, "    onScroll: (e: Scrolled) => { y.current = e.nativeEvent.contentOffset.y; },\n    scrollEventThrottle: 16,\n  };\n}\n\n/**\n * For a list", "    onScroll: (_e: Scrolled) => undefined,\n    scrollEventThrottle: 16,\n  };\n}\n\n/**\n * For a list"]]],
  ['37 editor: every reader hears the empty block on Android', [[E, '                importantForAccessibility="no-hide-descendants"\n              >\n                <Text style={styles.secondaryBtnText}> </Text>', '              >\n                <Text style={styles.secondaryBtnText}> </Text>']]],
  ['38 editor: Try again keeps the failed sentence', [[E, 'setPayGate("loading");\n                    void readPayGate();', 'void readPayGate();']]],
];
const SPECS = ['src/__tests__/CoachPackageEditScreen.idempotency.test.tsx', 'src/__tests__/CoachPackageEditScreen.lockPreview.test.tsx', 'src/__tests__/CoachPackageEditScreen.shareLink.test.tsx', 'src/__tests__/CoachPackageEditScreen.trialDays.test.tsx', 'src/__tests__/CoachPackageEditScreen.w3FixRound4.test.tsx', 'src/__tests__/CoachPackageEditScreen.w3FixRound5.test.tsx', 'src/__tests__/LO1085R3.getPaidDrawing.btest.test.tsx', 'src/__tests__/moneyConnect124.test.tsx', 'src/__tests__/keyboardCoachPages.test.tsx', 'src/__tests__/keyboardPages.test.tsx'].concat(['coachPackagePriceRule', 'coachPackagesOnPhone', 'coachPackagesStyleC', 'LS1170r2.longDescription.btest'].map((x) => `src/screens/coach/__tests__/${x}.test.tsx`), 'src/ui/layout/__tests__/fieldInView.test.tsx');
const LANES = 4;
const run = (dir: string) => new Promise<{ failed: string[]; total: number }>((done) => {
  const p = spawn('npx', ['jest', '--ci', '--json', '--outputFile=out.json', '--maxWorkers=1', ...SPECS], { cwd: dir, stdio: 'ignore', env: { ...process.env, JEST_WORKER_ID: undefined } as never });
  p.on('close', () => {
    const o = JSON.parse(readFileSync(join(dir, 'out.json'), 'utf8')) as { numTotalTests: number; testResults: { name: string; message: string; assertionResults: { status: string; fullName: string }[] }[] };
    done({ total: o.numTotalTests, failed: o.testResults.flatMap((t) => t.assertionResults.filter((a) => a.status === 'failed').map((a) => a.fullName).concat(t.assertionResults.length ? [] : [`SUITE ${t.message.slice(0, 200)}`])) });
  });
});
it('mutations', async () => {
  const dirs = Array.from({ length: LANES }, (_, i) => `/tmp/ls1170-${i}`);
  for (const d of dirs) {
    if (!existsSync(d)) mkdirSync(d);
    for (const f of execSync('git ls-files', { cwd: root, encoding: 'utf8', maxBuffer: 1e8 }).trim().split('\n').map((x) => x.split('/')[0]).filter((x, i, a) => a.indexOf(x) === i && x !== '.github')) cpSync(join(root, f), join(d, f), { recursive: true, verbatimSymlinks: true });
    symlinkSync(join(root, 'node_modules'), join(d, 'node_modules'));
  }
  const base = await run(dirs[0]);
  process.stdout.write(`LS| base: ${base.failed.length} failed of ${base.total}: ${base.failed.join(' ; ')}\n`);
  const todo = [...M];
  await Promise.all(dirs.map(async (d) => {
    for (let m = todo.shift(); m; m = todo.shift()) {
      const [name, edits] = m;
      const was = new Map<string, string>(); let bad = 0;
      for (const [file, from, to] of edits) {
        const at = join(d, file); const now = readFileSync(at, 'utf8');
        if (!was.has(at)) was.set(at, now);
        if (now.split(from).length !== 2) bad += 1;
        writeFileSync(at, now.replace(from, () => to));
      }
      if (bad) { process.stdout.write(`LS| ${name}: NOT RUN, ${bad}\n`); was.forEach((v, k) => writeFileSync(k, v)); continue; }
      const r = await run(d);
      was.forEach((v, k) => writeFileSync(k, v));
      r.failed = name === 'THE FIX TRIED' ? r.failed : r.failed.filter((f) => !base.failed.includes(f));
      process.stdout.write(`LS| ${r.failed.length ? 'caught' : 'LIVES '} ${name}: ${r.failed.length} of ${r.total} | ${r.failed.slice(0, 2).map((f) => f.slice(0, 110)).join(' ; ')}\n`);
    }
  }));
  expect(base.failed).toHaveLength(4);
});
