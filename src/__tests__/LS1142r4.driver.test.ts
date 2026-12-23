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
  ['Month 28 days back, one day short', DETAIL, '(week ? 6 : 29)', '(week ? 6 : 28)', only(4)],
  ['the first day itself left out', DETAIL, 'p.x >= start', 'p.x > start', only(4)],
  ['Month ends on the last reading only', DETAIL, "Math.max(through, points[points.length - 1]?.x ?? 0)", "(week ? Math.max(through, points[points.length - 1]?.x ?? 0) : (points[points.length - 1]?.x ?? 0))", only(4)],
  ['Month ends by the clock of the server', DETAIL, 'Math.max(through, points[points.length - 1]?.x ?? 0)', 'Math.max(week ? through : Date.now(), points[points.length - 1]?.x ?? 0)', only(4)],
  ['the line keeps the period it opened with', DETAIL, '[isWeight, period, points, through]', '[isWeight, points, through]', only(4)],
  ['the room is 8 pt', SHEET, '    marginBottom: spacing.md,\n  },\n  importing', '    marginBottom: 8,\n  },\n  importing', only(0, 1, 3)],
  ['the room stands over the answer', SHEET, '    marginBottom: spacing.md,\n  },\n  importing', '    marginTop: spacing.md,\n  },\n  importing', only(0, 1, 3)],
  ['the answer in the sheet 45 percent high', SHEET, 'height * 0.35 - spacing.md', 'height * 0.45 - spacing.md', only(0, 1, 3)],
  ['the least height of the words 20', SHEET, 'minHeight: 40', 'minHeight: 20', only(0, 1, 3)],
  ['the sheet hidden from readers', SHEET, 'accessible={false} onPress={() => {}}', 'accessible={false} accessibilityElementsHidden onPress={() => {}}', only(0, 1, 3)],
  ['the dark area of the sheet closes nothing', SHEET, '        onPress={onClose}\n      >\n        {/* Inner', '      >\n        {/* Inner', only(0, 1, 3)],
  ['the answer of the question 30 percent high', ASK, 'height * 0.35', 'height * 0.3', only(2)],
  ['the dark area of the question closes nothing', ASK, 'onPress={pending ? undefined : onCancel}', '', only(2)],
  ['the dark area of the question closes it while it works', ASK, 'onPress={pending ? undefined : onCancel}', 'onPress={onCancel}', only(2)],
];
it('red proof and changes', () => {
  expect(run('the head as it is')).toBe(0);
  with_({ [SHEET]: readFileSync(`${D}LS1142OldConnectProviderSheet.tsx`, 'utf8'), [ASK]: readFileSync(`${D}LS1142OldDisconnectConfirmDialog.tsx`, 'utf8'), [DETAIL]: readFileSync(`${D}LS1142OldMetricDetailScreen.tsx`, 'utf8') }, () => { run('red proof: the app files of 73b05f3a'); });
  for (const [name, file, a, b, suites] of CHANGES) {
    const t = readFileSync(file, 'utf8');
    if (t.split(a).length !== 2) { log(`driver ${name} | NOT APPLIED, found ${t.split(a).length - 1} times`); continue; }
    with_({ [file]: t.replace(a, () => b) }, () => { run(name, suites); });
  }
});
