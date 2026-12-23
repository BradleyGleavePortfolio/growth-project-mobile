/** LO round 4: the red proof of cae2c92b, and one change at a time in the app, each against the five suites of this step. */
import { spawnSync } from 'child_process';
import { readFileSync, rmSync, writeFileSync } from 'fs';

jest.setTimeout(1500000);
const D = 'src/screens/client/wearables/';
const [M, C, Q, P] = [`${D}MetricDetailScreen.tsx`, `${D}ConnectProviderSheet.tsx`, `${D}DisconnectConfirmDialog.tsx`, 'src/testSupport/phoneScreen.ts'];
const SUITES = ['connectSheetOnPhone', 'connectSheetLongAnswer', 'disconnectOnPhone', 'healthStyleC', 'weightChartEndsToday'].map((s) => `${D}__tests__/${s}.test.tsx`);
type Change = [string, Array<[string, string, string]>];
const CHANGES: Change[] = [
  ['Month: the start from the last reading only, not from today', [[M, 'Math.max(through, points[points.length - 1]?.x ?? 0)', '(points[points.length - 1]?.x ?? 0)']]],
  ['Month: the first day itself left out', [[M, 'p.x >= start', 'p.x > start']]],
  ['Week and Month changed over', [[M, '(week ? 6 : 29)', '(week ? 29 : 6)']]],
  ['Month: the chart is given the clock in place of the day', [[M, 'through={through}', 'through={Date.now()}']]],
  ['the room is 8 pt', [[C, 'height * 0.35 - spacing.md', 'height * 0.35 - spacing.sm'], [C, "  answer: {\n    flexGrow: 0,\n    marginBottom: spacing.md,", "  answer: {\n    flexGrow: 0,\n    marginBottom: spacing.sm,"]]],
  ['the room twice, in the text too', [[C, '    color: colors.error,\n  },', '    color: colors.error,\n    marginBottom: spacing.md,\n  },']]],
  ['the answer may be half the window high', [[C, 'height * 0.35 - spacing.md', 'height * 0.5 - spacing.md']]],
  ['the foot shrinks again', [[C, '  foot: {\n', '  foot: {\n    flexShrink: 1,\n']]],
  ['the words keep 20 pt', [[C, 'minHeight: 40', 'minHeight: 20']]],
  ['the answer of the question 40 percent high', [[Q, 'height * 0.35', 'height * 0.4']]],
  ['the sheet hidden from a screen reader', [[C, 'style={styles.sheet} accessible={false}', 'style={styles.sheet} accessible={false} accessibilityElementsHidden']]],
  ['a tap beside the sheet does nothing', [[C, 'accessibilityLabel="Dismiss"\n        onPress={onClose}', 'accessibilityLabel="Dismiss"']]],
  ['a tap beside the card does nothing', [[Q, 'onPress={pending ? undefined : onCancel}', 'onPress={undefined}']]],
  ['the card lets a tap through', [[Q, 'accessibilityViewIsModal onPress={() => undefined}', 'accessibilityViewIsModal']]],
];
const read = (f: string) => readFileSync(f, 'utf8');
function run(): string {
  const out = `/tmp/lo1142-${process.pid}.json`; rmSync(out, { force: true });
  const env = { ...process.env }; delete env.JEST_WORKER_ID; delete env.NODE_ENV;
  spawnSync('npx', ['jest', '--ci', '--json', `--outputFile=${out}`, ...SUITES], { env, stdio: 'ignore', maxBuffer: 1e9 });
  const r = JSON.parse(read(out)) as { numFailedTests: number; numPassedTests: number; testResults: Array<{ name: string; message: string; assertionResults: Array<{ status: string; title: string }> }> };
  const red = r.testResults.flatMap((t) => [...t.assertionResults.filter((a) => a.status === 'failed').map((a) => `${t.name.split('/').pop()!.replace('.test.tsx', '')}: ${a.title.slice(0, 90)}`), ...(t.assertionResults.length ? [] : [`${t.name.split('/').pop()}: DID NOT RUN ${t.message.slice(0, 200)}`])]);
  return `${r.numFailedTests} failed, ${r.numPassedTests} passed\n      ${red.join('\n      ')}`;
}
it('red proof and changes', () => {
  const kept = Object.fromEntries([M, C, Q, P].map((f) => [f, read(f)]));
  const back = () => Object.entries(kept).forEach(([f, t]) => writeFileSync(f, t));
  const said: string[] = [];
  try {
    said.push(`HEAD: ${run()}`);
    for (const f of [M, C, Q]) writeFileSync(f, read(f.replace('.tsx', 'Old.tsx')));
    writeFileSync(P, read('src/testSupport/phoneScreenOld.txt'));
    said.push(`RED PROOF: ${run()}`); back();
    for (const [name, edits] of CHANGES) {
      for (const [f, a, b] of edits) { const t = read(f); if (t.split(a).length !== 2) throw new Error(`${name}: ${t.split(a).length - 1} places`); writeFileSync(f, t.replace(a, () => b)); }
      said.push(`${name}: ${run()}`); back();
    }
  } finally { back(); console.log(`LO1142 MUTATIONS\n${said.join('\n')}`); }
});
