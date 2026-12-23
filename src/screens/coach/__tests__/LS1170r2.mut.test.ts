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
const M: [string, string, string, string][] = [
  ['1 the room under the box is one line of the rule', E, '2 * typography.bodySmall.lineHeight * fontScale', '1 * typography.bodySmall.lineHeight * fontScale'],
  ['2 the room does not grow with the text', E, '2 * typography.bodySmall.lineHeight * fontScale', '2 * typography.bodySmall.lineHeight'],
  ['3 the line and the gap are not counted', E, 'useFieldInView(PRICE_LINE + UNDER_FIELD + 2', 'useFieldInView(2'],
  ['4 the settle time is nothing', E, 'const ROWS_SETTLE_MS = 500;', 'const ROWS_SETTLE_MS = 0;'],
  ['5 the settle time never ends', E, 'const ROWS_SETTLE_MS = 500;', 'const ROWS_SETTLE_MS = 5e13;'],
  ['6 a move of the rows is not heard', E, 'onLayout={() => { rowsMovedAt.current = Date.now(); }}', ''],
  ['7 publish: the ref is never given back', E, '      publishInFlight.current = false;\n', ''],
  ['8 publish: the ref is never taken', E, '    publishInFlight.current = true;\n', ''],
  ['9 clients: the ref is never given back', C, '      moreInFlight.current = false;\n', ''],
  ['10 clients: the ref is never taken', C, '    moreInFlight.current = true;\n', ''],
  ['11 the still block has no line of text', E, '<Text style={styles.secondaryBtnText}> </Text>', ''],
  ['12 the still block is there for a package that cannot be shared', E, ') : shareable && payGate === "loading" ? (', ') : payGate === "loading" ? ('],
  ['13 the still block is read aloud on an iPhone', E, '                accessibilityElementsHidden\n                importantForAccessibility="no-hide-descendants"\n', '                importantForAccessibility="no-hide-descendants"\n'],
  ['14 list: a name has no room of its own for its state', L, '- 42 - CARD_GAP - 20 <', '<'],
  ['15 list: the state always under', L, 'const under = width', 'const under = true || width'],
  ['16 clients: the title may grow to 1.5', C, 'maxFontSizeMultiplier={1.3}', 'maxFontSizeMultiplier={1.5}'],
  ['17 clients: Not available may grow to 1.9', C, 'maxFontSizeMultiplier={1.7}', 'maxFontSizeMultiplier={1.9}'],
  ['18 list: the sign stands at the glass', L, 'progressViewOffset={clock}', 'progressViewOffset={0}'],
  ['19 clients: the sign stands at the glass', C, 'progressViewOffset={clock}', 'progressViewOffset={0}'],
  ['20 hook: Android hears no shorter page', K, 'if (android && Keyboard.isVisible()) bring();', ''],
  ['21 hook: Android goes at every layout', K, 'if (android && Keyboard.isVisible()) bring();', 'if (android) bring();'],
  ['22 hook: Android is helped on every page', K, "Platform.OS === 'android' && under > 0", "Platform.OS === 'android'"],
  ['23 hook: a focus is heard on every page', K, '...(under > 0 ?', '...(true ?'],
  ['24 hook: a focus does nothing', K, 'if (room.current > 0 && Keyboard.isVisible()) bring();', ''],
  ['25 hook: a focus with no keyboard goes', K, 'if (room.current > 0 && Keyboard.isVisible()) bring();', 'if (room.current > 0) bring();'],
  ['26 hook: a tall box is pushed out for the room under it', K, 'Math.max(box.height, Math.min(box.height + under, room.current))', 'box.height + under'],
  ['27 hook: the box alone', K, 'if (box) box.height = Math.max(box.height, Math.min(box.height + under, room.current));', ''],
  ['28 hook: the end is kept when the keyboard goes', K, 'end.current = null; });', '});'],
  ['29 editor: Buyer preview does not shrink', E, 'flexShrink: 1, textAlign: "center", color: semanticColors.textOnAccent },\n    content', 'textAlign: "center", color: semanticColors.textOnAccent },\n    content'],
  ['30 editor: four at each side of a part', E, 'const PART_SIDE = 3;', 'const PART_SIDE = 4;'],
  ['31 editor: two at each side of a part', E, 'const PART_SIDE = 3;', 'const PART_SIDE = 1;'],
  ['32 editor: Unpublish goes past the half second', E, 'onPress={handleUnpublish}', 'onPress={() => void handlePublishToggle()}'],
  ['33 editor: Unpublish has no busy sign', E, 'busy={publishing}\n                    onPress={handleUnpublish}', 'onPress={handleUnpublish}'],
  ['34 editor: Make live with unsaved edits', E, 'disabled={publishing || unsaved}', 'disabled={publishing}'],
  ['35 editor: a save may run twice', E, '    if (saveInFlight.current) return;\n', ''],
];
const SPECS = ['coachPackagePriceRule', 'coachPackagesOnPhone', 'coachPackagesStyleC'].map((s) => `src/screens/coach/__tests__/${s}.test.tsx`).concat('src/ui/layout/__tests__/fieldInView.test.tsx');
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
  process.stdout.write(`LS| base: ${base.failed.length} failed of ${base.total}\n`);
  const todo = [...M];
  await Promise.all(dirs.map(async (d) => {
    for (let m = todo.shift(); m; m = todo.shift()) {
      const [name, file, from, to] = m;
      const at = join(d, file); const was = readFileSync(at, 'utf8');
      const times = was.split(from).length - 1;
      if (times !== 1) { process.stdout.write(`LS| ${name}: NOT RUN, found ${times} times\n`); continue; }
      writeFileSync(at, was.replace(from, () => to));
      const r = await run(d);
      writeFileSync(at, was);
      process.stdout.write(`LS| ${r.failed.length ? 'caught' : 'LIVES '} ${name}: ${r.failed.length} of ${r.total} | ${r.failed.slice(0, 2).map((f) => f.slice(0, 110)).join(' ; ')}\n`);
    }
  }));
  expect(base.failed).toEqual([]);
});
