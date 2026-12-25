// Sent through the lane only, never committed: undoes each part of the change once and runs the tests that hold it.
import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
const at = (f: string) => path.resolve(__dirname, '../../../..', f);
const [PURE, ROW, PAGE, PHONE, COPY] = ['src/lib/__tests__/recipeLibrary.test.ts', 'src/components/recipes/__tests__/RecipeRow.test.tsx', 'src/screens/client/__tests__/RecipesLibrary.test.tsx', 'src/screens/client/__tests__/RecipesLibrary.phone.test.tsx', 'src/components/__tests__/AllergySafetyPrompt.copy.test.tsx'];
const [LO, LS] = ['src/screens/client/__tests__/RecipesAllergyLine.LO1267.btest.test.tsx', 'src/lib/__tests__/recipeSearch.free.LS1267.test.ts'];
const [LIB, R, S, K, A] = ['src/lib/recipeLibrary.ts', 'src/components/recipes/RecipeRow.tsx', 'src/screens/client/RecipesScreen.tsx', 'src/screens/client/kitchen/KitchenScreen.tsx', 'src/components/AllergySafetyPrompt.tsx'];
type Break = [name: string, tests: string[], edits: [file: string, from: string, to: string][]];
const BREAKS: Break[] = [
  ['0 nothing undone', [PURE, PAGE, COPY, LO, LS], []],
  ['2j "x-free" is not read', [PURE], [[LIB, ".replace(/-free\\b/g, ' free')", '']]],
];
jest.setTimeout(1_400_000);
it('each part undone once', () => {
  for (const [name, tests, edits] of BREAKS) {
    const kept = new Map(edits.map(([f]) => [f, fs.readFileSync(at(f), 'utf8')]));
    let missed = '';
    for (const [f, from, to] of edits) {
      const now = fs.readFileSync(at(f), 'utf8');
      if (now.split(from).length !== 2) { missed = `${f}: ${now.split(from).length - 1} places`; break; }
      fs.writeFileSync(at(f), now.replace(from, () => to));
    }
    const said: string[] = [];
    if (!missed) {
      const out = at(`.breaks-${process.pid}.json`);
      try { execFileSync('npx', ['jest', '--ci', '--json', `--outputFile=${out}`, ...tests], { cwd: at('.'), stdio: 'ignore', env: { ...process.env, JEST_WORKER_ID: undefined as never } }); } catch { /* red is what is asked for */ }
      const got = JSON.parse(fs.readFileSync(out, 'utf8')) as { numPassedTests: number; testResults: { message: string; assertionResults: { status: string; fullName: string }[] }[] };
      const red = got.testResults.flatMap((r) => r.assertionResults.filter((a) => a.status === 'failed').map((a) => a.fullName));
      said.push(`BREAK ${name}: ${red.length} red, ${got.numPassedTests} green`, ...red.slice(0, 5).map((r) => `    BREAK> ${r}`), ...(red.length ? [] : [`    BREAK> NOTHING RED ${got.testResults.map((r) => r.message.slice(0, 200).replace(/\n/g, ' ')).join(' ')}`]));
      fs.unlinkSync(out);
    } else said.push(`BREAK ${name}: NOT APPLIED ${missed}`);
    for (const [f, was] of kept) fs.writeFileSync(at(f), was);
    process.stdout.write(`\n${said.join('\n')}\n`);
  }
});
