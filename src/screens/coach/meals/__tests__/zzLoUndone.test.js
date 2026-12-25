const { spawnSync } = require('child_process'); const fs = require('fs'); const path = require('path');
jest.setTimeout(1300000);
const P = 'src/screens/coach/meals/__tests__/mealFromPlan.pages.test.tsx';
const L = 'src/screens/coach/meals/__tests__/loPlanMeals.attack.test.tsx';
const SLOTS = 'src/screens/coach/meals/planSlots.ts';
const PAGE = 'src/screens/coach/CoachMealTemplatesScreen.tsx';
const PICK = 'src/screens/coach/meals/MealPickerScreen.tsx';
const HOOKS = 'src/hooks/useMealTemplates.ts';
const main = fs.readFileSync(path.join(__dirname, 'zzLoMainPicker.txt'), 'utf8');
const CASES = [
  ['AS IT IS the attacks', SLOTS, 'export function useNewMeal() {', 'export function useNewMeal() {', L, 'LO '],
  ['UNDONE the times are not sent', SLOTS, '...(time_of_day ? { time_of_day } : null)', '', P, '7: '],
  ['UNDONE the new meal without the foods that did not change', PAGE, 'foods.length ? { ...input, items: foods } : input', 'input', P, '4: only here'],
  ['UNDONE the options page drops the plan', 'src/screens/coach/meals/MealOptionsPickerScreen.tsx', ', { merge: true }', '', P, '1: the plan is still known'],
  ['UNDONE the food page is not told the plan', PAGE, 'swap, planId: from?.planId }', 'swap }', P, '9: '],
  ['ON MAIN the picker of main', PICK, null, main, L, 'LO C3'],
  ['CURED C1 the older refusal is over with the question', PAGE, 'newMeal.reset(); // what', 'newMeal.reset(); updateMut.reset(); // what', L, 'LO C1'],
  ['CURED C3 goBack only while the page is there', PICK, 'navigation.goBack();\n    } catch', 'if (navigation.isFocused()) navigation.goBack();\n    } catch', L, 'LO C3'],
  ['CURED D2 the answer of the plan is taken', HOOKS, "onSuccess: (_d, vars) => {\n      qc.invalidateQueries({ queryKey: ['daily-meal-plans'] });", "onSuccess: (_d, vars) => {\n      qc.setQueryData(['daily-meal-plans', vars.id], _d);\n      qc.invalidateQueries({ queryKey: ['daily-meal-plans'] });", L, 'LO D2'],
];
it('parts undone and cured', () => {
  const root = path.resolve(__dirname, '../../../../..'); const out = [];
  for (const [name, file, from, to, spec, only] of CASES) {
    const at = path.join(root, file); const was = fs.readFileSync(at, 'utf8');
    if (from && was.split(from).length !== 2) { out.push(`${name} | NOT APPLIED ${was.split(from).length - 1}`); process.stdout.write(`\nspecs: ${out.at(-1)}\n`); continue; }
    fs.writeFileSync(at, from ? was.replace(from, () => to) : to);
    const json = path.join(root, 'lo.json'); fs.rmSync(json, { force: true });
    const run = spawnSync('npx', ['jest', '--ci', '--silent', '--json', `--outputFile=${json}`, '-t', only, spec], { cwd: root, encoding: 'utf8', env: { ...process.env, JEST_WORKER_ID: undefined } });
    fs.writeFileSync(at, was);
    let line;
    try { const rows = JSON.parse(fs.readFileSync(json, 'utf8')).testResults.flatMap((r) => (r.assertionResults.length ? r.assertionResults : [{ status: 'failed', title: `NO SUITE ${r.message.slice(0, 300)}` }]));
      line = `${rows.filter((r) => r.status === 'passed').length} green, ${rows.filter((r) => r.status === 'failed').length} red: ${rows.filter((r) => r.status === 'failed').map((r) => r.title).slice(0, 4).join(' || ')}`; } catch { line = `NO RESULT ${String(run.stderr).slice(-300)}`; }
    if (name.startsWith('AS IT IS')) {
      try { for (const r of JSON.parse(fs.readFileSync(json, 'utf8')).testResults) { if (r.message && !r.assertionResults.length) process.stdout.write(`\nspecs: NO SUITE ${r.message.slice(0, 1500).replace(/\n/g, ' / ')}\n`);
        for (const a of r.assertionResults) process.stdout.write(`\nspecs: ${a.status} ${a.title}${a.status === 'failed' ? ` :: ${a.failureMessages.join(' ').replace(/\u001b\[[0-9;]*m/g, '').slice(0, 1400).replace(/\n/g, ' / ')}` : ''}\n`); } } catch { /* said above */ }
      for (const t of String(run.stdout).match(/LO D1 taps[^\n]*/g) ?? []) process.stdout.write(`\nspecs: ${t}\n`);
    }
    out.push(`${name} | ${line}`); process.stdout.write(`\nspecs: ${out.at(-1)}\n`);
  }
});
