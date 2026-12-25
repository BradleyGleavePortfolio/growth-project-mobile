import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
jest.setTimeout(1400000);
const PAGE = 'src/screens/client/__tests__/mealFoods.test.tsx', RULE = 'src/utils/log/__tests__/mealFoods.eaten.test.ts', PHONE = 'src/screens/client/mealplan/__tests__/mealFoods.phone.test.tsx', LIST = 'src/screens/client/__tests__/groceryAmounts.test.tsx';
const F = 'src/components/mealplan/PlanFoods.tsx', P = 'src/components/mealplan/PartOfMealSheet.tsx', V = 'src/components/log/FoodDayView.tsx', L = 'src/screens/client/LogScreen.tsx', B = 'src/components/mealplan/LogPlannedMealButton.tsx', D = 'src/screens/client/ClientDailyMealPlanScreen.tsx', M = 'src/screens/client/mealplan/PlanMealScreen.tsx', R = 'src/utils/log/mealFoods.ts', Q = 'src/screens/client/mealplan/planMeal.ts', G = 'src/screens/client/GroceryListScreen.tsx';
const BREAKS: [string, string, string, string, string][] = [
  ['1a no foods in the card', V, '<PlanFoods meal={x.name} foods={x.foods} few={5} />', 'null', PAGE],
  ['1b no five first', F, 'foods.length <= few + 1', 'true', PAGE],
  ['1c the food of the same name twice', F, 'foods.length === 1 && same(foods[0].name, meal)', 'foods.length === 0', PAGE],
  ['1d no foods on the day page', D, '{isNext ? null : foodRows}', '', PAGE],
  ['1e no foods in the day page\'s next card', D, '{isNext ? foodRows : null}', '', PAGE],
  ['1f rows that do not wrap', F, "row: { flexDirection: 'row', flexWrap: 'wrap'", "row: { flexDirection: 'row'", PHONE],
  ['1g names that keep their width', F, "name: { flexGrow: 1, flexShrink: 1, flexBasis: '55%' }", 'name: {}', PHONE],
  ['2a no door for foods', Q, "? 'Foods and grocery list'", '? null', PAGE],
  ['3a no portion', M, 'const portion = recipeId ? ingredientRows(null, t.items) : [];', 'const portion: ReturnType<typeof ingredientRows> = [];', PAGE],
  ['5a a food without a number', R, ' && mealSum(foods) !== null', '', RULE],
  ['5b a meal eaten offers a part', D, 'foods={done ? undefined : foods}', 'foods={foods}', PAGE],
  ['5c links that do not wrap', V, "links: { flexDirection: 'row', flexWrap: 'wrap'", "links: { flexDirection: 'row'", PHONE],
  ['5d the foods of now, not of the tap', B, 'foods={part.foods}', 'foods={foods ?? []}', PAGE],
  ['6a all ticked is a sum of its own', R, '  if (ate.length === foods.length) return meal;\n', '', RULE],
  ['6b none ticked can be logged', P, 'disabled={saving || count === 0}', 'disabled={saving}', PAGE],
  ['6c the foods push the button off', P, 'foods: { flexGrow: 0, flexShrink: 1,', 'foods: { flexGrow: 0, flexShrink: 0,', PHONE],
  ['7a the whole meal\'s numbers', L, 'calories: v(eaten.kcal)', 'calories: v(slot.kcal)', PAGE],
  ['7b the meal\'s own name for a part', R, ' || same(names, meal.name)', '', RULE],
  ['7c a list with a food left out', R, ', Infinity)', ')', RULE],
  ['7d the button writes the meal\'s name', B, 'const args = { foodName, ...v', 'const args = { foodName: name, ...v', PAGE],
  ['8a the reason in a window over the sheet', L, 'if (partOf) setPartFailure(why);\n      else Alert', 'Alert', PAGE],
  ['8b the sheet closes while it is sent', P, 'const close = () => { if (!saving) onClose(); };', 'const close = () => onClose();', PAGE],
  ['8c a food changed while it is sent', P, 'disableAnimation disabled={saving}', 'disableAnimation', PAGE],
  ['8d the reason twice', B, 'note && !sheet && !part ?', 'note && !sheet ?', PAGE],
  ['7e no meal of the plan on the entry', L, 'link: { planSlotId: slot.key }', 'link: {}', PAGE],
  ['C1 the amount twice', G, 'item.quantity === 1 && ', 'false && ', LIST],
];
const only = '5a,5d';
it.each(BREAKS.filter(([n]) => !only || only.split(',').includes(n.split(' ')[0])))('%s', (name, file, from, to, suite) => {
  const was = readFileSync(file, 'utf8');
  const now = was.replace(from, () => to);
  if (now === was) { process.stdout.write(`BREAK ${name}: NOT FOUND in ${file}\n`); return; }
  writeFileSync(file, now);
  const r = spawnSync('npx', ['jest', '--ci', '--silent', '--json', suite], { encoding: 'utf8', maxBuffer: 1e9 });
  writeFileSync(file, was);
  try {
    const out = JSON.parse(r.stdout.slice(r.stdout.indexOf('{"')));
    const red = out.testResults.flatMap((t: any) => t.assertionResults.filter((a: any) => a.status === 'failed').map((a: any) => a.fullName));
    process.stdout.write(`BREAK ${name}: ${red.length} red${out.testResults.some((t: any) => !t.assertionResults.length) ? ` (suite did not run: ${out.testResults.map((t: any) => t.message).join(' ').slice(0, 900)})` : ''}: ${red.slice(0, 2).join(' || ')}\n`);
  } catch (e) { process.stdout.write(`BREAK ${name}: no answer ${String(e)} ${r.stdout.slice(0, 200)} ${r.stderr.slice(-300)}\n`); }
});
