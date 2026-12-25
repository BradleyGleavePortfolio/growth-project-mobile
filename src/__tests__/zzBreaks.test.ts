// Sent through the lane only, never committed: undoes each part of the change once and runs the tests that hold it.
import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
const at = (f: string) => path.resolve(__dirname, '../..', f);
const T = 'src/screens/coach/unpaid/__tests__/';
const [FLOW, PHONE, WORDS, HOME, PUSH, LINE, CONTENT] = [`${T}unpaidChoices.test.tsx`, `${T}unpaidChoices.phone.test.tsx`, `${T}unpaidWords.test.ts`, 'src/__tests__/coachHomeV11.test.tsx', 'src/services/__tests__/pushTapRouter.test.ts',
  'src/entitlements/dunning/__tests__/planClosedLine.test.tsx', 'src/__tests__/deliverablesClosedUnpaid.test.tsx'];
const U = 'src/screens/coach/unpaid/';
const [PAGE, SHEET, DATA, SAID, SECOND, CARD, TOP, BANNER, API, READER, SCREEN, ROUTER] = [`${U}UnpaidChoicesScreen.tsx`, `${U}RemoveSheet.tsx`, `${U}unpaidData.ts`, `${U}unpaidWords.ts`, `${U}useFirstSecond.ts`, 'src/screens/coach/home-v11/UnpaidCard.tsx',
  'src/screens/coach/home-v11/CoachHomeV11.tsx', 'src/entitlements/dunning/DunningBanner.tsx', 'src/entitlements/dunning/dunningApi.ts', 'src/api/clientPaymentsApi.ts', 'src/screens/client/DeliverablesScreen.tsx', 'src/services/pushTapRouter.ts'];
type Break = [name: string, tests: string[], edits: [file: string, from: string, to: string][]];
const BREAKS: Break[] = [
  ['11a Done always to the Home', [FLOW], [[PAGE, 'done ? others > 0 : !!item && view.list', 'done ? false : !!item && view.list']]],
  ['11b after Done the list forgets that it came from the bell', [FLOW], [[PAGE, 'homeNext.current = others === 0;', 'homeNext.current = true;']]],
  ['11c Done does not lead to the Home', [FLOW], [[PAGE, 'homeNext.current = others === 0;', 'homeNext.current = false;']]],
  ['b1 an answer shown on whatever page is open', [FLOW], [[PAGE, '    if (!here) return;\n', '    void here;\n']]],
];
jest.setTimeout(1_300_000);
it('each part undone once', () => {
  const said: string[] = [];
  for (const [name, tests, edits] of BREAKS) {
    const kept = new Map(edits.map(([f]) => [f, fs.readFileSync(at(f), 'utf8')]));
    let missed = '';
    for (const [f, from, to] of edits) {
      const now = fs.readFileSync(at(f), 'utf8');
      if (now.split(from).length !== 2) { missed = `${f}: ${now.split(from).length - 1} places`; break; }
      fs.writeFileSync(at(f), now.replace(from, () => to));
    }
    if (!missed) {
      const out = at(`.breaks-${process.pid}.json`);
      try { execFileSync('npx', ['jest', '--ci', '--json', `--outputFile=${out}`, ...tests], { cwd: at('.'), stdio: 'ignore', env: { ...process.env, JEST_WORKER_ID: undefined as never } }); } catch { /* red is what is asked for */ }
      const got = JSON.parse(fs.readFileSync(out, 'utf8')) as { numPassedTests: number; testResults: { message: string; assertionResults: { status: string; fullName: string }[] }[] };
      const red = got.testResults.flatMap((r) => r.assertionResults.filter((a) => a.status === 'failed').map((a) => a.fullName));
      said.push(`BREAK ${name}: ${red.length} red, ${got.numPassedTests} green`, ...red.slice(0, 5).map((r) => `    ${r}`), ...(red.length ? [] : [`    NOTHING RED ${got.testResults.map((r) => r.message.slice(0, 300)).join(' ')}`]));
      fs.unlinkSync(out);
    } else said.push(`BREAK ${name}: NOT APPLIED ${missed}`);
    for (const [f, was] of kept) fs.writeFileSync(at(f), was);
  }
  process.stdout.write(`\n${said.join('\n')}\n`);
});
