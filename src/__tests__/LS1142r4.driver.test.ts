// @ts-nocheck
/** Runs the suites of growth-project-mobile#1142 again with the old app files (red proof) and with one change at a time. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';

jest.setTimeout(1400000);
const D = 'src/screens/client/wearables/';
const SUITES = ['connectSheetOnPhone', 'connectSheetLongAnswer', 'disconnectOnPhone', 'healthStyleC', 'weightChartEndsToday'].map((s) => `${D}__tests__/${s}.test.tsx`);
const log = (s: string) => process.stdout.write(`LSR4 ${s}\n`);
const run = (name: string, suites = SUITES) => {
  const out = `/tmp/ls1142-${Math.random().toString(36).slice(2)}.json`;
  spawnSync('npx', ['jest', '--ci', '--json', `--outputFile=${out}`, ...suites], { encoding: 'utf8', maxBuffer: 1e9 });
  const r = JSON.parse(readFileSync(out, 'utf8'));
  const red = r.testResults.flatMap((f: { name: string; message: string; assertionResults: Array<{ status: string; fullName: string }> }) => (f.assertionResults.length ? f.assertionResults.filter((a) => a.status === 'failed').map((a) => `${f.name.split('/').pop()}: ${a.fullName.slice(0, 110)}`) : [`${f.name.split('/').pop()} DID NOT RUN ${f.message.slice(0, 200)}`]));
  log(`driver ${name} | ${r.numFailedTests} red, ${r.numPassedTests} green of ${r.numTotalTests}`);
  red.forEach((x: string) => log(`   red ${x}`));
  return r.numFailedTests as number;
};
const SHEET = `${D}ConnectProviderSheet.tsx`; const ASK = `${D}DisconnectConfirmDialog.tsx`; const DETAIL = `${D}MetricDetailScreen.tsx`;
const with_ = (files: Record<string, string>, f: () => void) => {
  const was = Object.fromEntries(Object.keys(files).map((p) => [p, readFileSync(p, 'utf8')]));
  try { Object.entries(files).forEach(([p, t]) => writeFileSync(p, t)); f(); } finally { Object.entries(was).forEach(([p, t]) => writeFileSync(p, t)); }
};
const only = (...n: number[]) => n.map((i) => SUITES[i]);
const CHANGES: Array<[string, string, string, string, string[]]> = [
  ['the foot shrinks again (the fault of round 2, with the newest helper)', SHEET, '  foot: {\n', '  foot: {\n    flexShrink: 1,\n', only(0)],
  ['the answer has no greatest height', SHEET, 'style={[styles.answer, { maxHeight: height * 0.35 - spacing.md }]}', 'style={styles.answer}', only(0, 1, 3)],
  ['the words of the question do not shrink', ASK, '    flexGrow: 0,\n    flexShrink: 1,', '    flexGrow: 0,\n    flexShrink: 0,', only(2)],
];
it('red proof and changes', () => {
  expect(run('the head as it is')).toBe(0);
  if (process.env.RED) with_({ [SHEET]: readFileSync(`${D}LS1142OldConnectProviderSheet.tsx`, 'utf8'), [ASK]: readFileSync(`${D}LS1142OldDisconnectConfirmDialog.tsx`, 'utf8'), [DETAIL]: readFileSync(`${D}LS1142OldMetricDetailScreen.tsx`, 'utf8') }, () => { run('red proof: the app files of 73b05f3a'); });
  for (const [name, file, a, b, suites] of CHANGES) {
    const t = readFileSync(file, 'utf8');
    if (t.split(a).length !== 2) { log(`driver ${name} | NOT APPLIED, found ${t.split(a).length - 1} times`); continue; }
    with_({ [file]: t.replace(a, () => b) }, () => { run(name, suites); });
  }
});
