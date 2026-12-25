// Sent through the lane only, never committed: undoes each part of the change once and runs the tests that hold it.
import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
const at = (f: string) => path.resolve(__dirname, '../..', f);
const [RULES, PAGE] = ['src/__tests__/packageDays.words.test.ts', 'src/screens/coach/__tests__/packageDays.test.tsx'];
const DIR = 'src/screens/coach/payments/';
const [FORM, WORDS, PLAN, LIST, SEND, PICKER] = [`${DIR}contents/ContentAttachForm.tsx`, `${DIR}contents/messageWords.ts`, `${DIR}contents/planWords.ts`, `${DIR}CoachPackageContentsScreen.tsx`, `${DIR}contents/PushConfirmModal.tsx`, 'src/screens/coach/programs/ProgramAssetPicker.tsx'];
type Break = [name: string, edits: [file: string, from: string, to: string][]];
const BREAKS: Break[] = [
  ['14d the three times without the room beside them', [[FORM, 'style={[styles.pills, styles.timePills]}', 'style={styles.pills}']]],
];
jest.setTimeout(1_400_000);
const PART = Number(/PART=(\d)/.exec('PART=0')![1]);
it('each part undone once', () => {
  const said: string[] = [];
  const run = () => {
    const out = at(`.breaks-${process.pid}.json`);
    try { execFileSync('npx', ['jest', '--ci', '--json', `--outputFile=${out}`, RULES, PAGE], { cwd: at('.'), stdio: 'ignore', env: { ...process.env, JEST_WORKER_ID: undefined as never } }); } catch { /* red is what is asked for */ }
    const got = JSON.parse(fs.readFileSync(out, 'utf8')) as { numPassedTests: number; numFailedTests: number; testResults: { message: string; assertionResults: { status: string; title: string; fullName: string }[] }[] };
    fs.unlinkSync(out);
    return got;
  };
  if (PART === 7) {
    const all = run();
    said.push(`BASE ${all.numFailedTests} red, ${all.numPassedTests} green`, ...all.testResults.flatMap((r) => r.assertionResults.map((a) => `CASE ${a.status} ${a.fullName.replace(/\n/g, ' ')}`)), ...all.testResults.map((r) => (r.message ? `BASE RED ${r.message.slice(0, 6000)}` : '')));
  }
  for (const [name, edits] of BREAKS.filter((_, i) => i % 2 === PART)) {
    const kept = new Map(edits.map(([f]) => [f, fs.readFileSync(at(f), 'utf8')]));
    let missed = '';
    for (const [f, from, to] of edits) {
      const now = fs.readFileSync(at(f), 'utf8');
      if (now.split(from).length !== 2) { missed = `${f}: ${now.split(from).length - 1} places`; break; }
      fs.writeFileSync(at(f), now.replace(from, () => to));
    }
    let red: string[] = [];
    if (!missed) {
      const got = run();
      red = got.testResults.flatMap((r) => r.assertionResults.filter((a) => a.status === 'failed').map((a) => a.title));
      said.push(`BREAK ${name}: ${red.length} red, ${got.numPassedTests} green`, ...red.slice(0, 5).map((r) => `    ${r}`), ...(red.length ? [] : [`    NOTHING RED ${got.testResults.map((r) => r.message.slice(0, 300)).join(' ')}`]));
    } else said.push(`BREAK ${name}: NOT APPLIED ${missed}`);
    for (const [f, was] of kept) fs.writeFileSync(at(f), was);
  }
  process.stdout.write(`\n${said.join('\n')}\n`);
});
