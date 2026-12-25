/** LS lens, throwaway: undoes one part at a time and runs the builder's suites; each break must turn one of them red. Never merge. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';

const EAT = 'src/screens/client/__tests__/mealFoods.test.tsx';
const RULES = 'src/utils/log/__tests__/mealFoods.eaten.test.ts';
const BREAKS: [string, string, string, string, string[]][] = [
  ['a part takes the whole meal\'s numbers', 'src/components/mealplan/LogPlannedMealButton.tsx', 'calories: shown(eaten.kcal)', 'calories: shown(part.meal.kcal)', [EAT]],
  ['a part may bear the meal\'s name', 'src/utils/log/mealFoods.ts', 'names.length > NAME_LETTERS || same(names, meal.name)', 'names.length > NAME_LETTERS', [RULES]],
  ['the foods of now, not of the tap', 'src/components/mealplan/LogPlannedMealButton.tsx', 'foods={part.foods}', 'foods={foods ?? []}', [EAT]],
  ['the sheet stays after an offline save', 'src/screens/client/LogScreen.tsx', "setPartOf(null);\n        Alert.alert('Saved offline'", "Alert.alert('Saved offline'", [EAT]],
  ['a part without its slot', 'src/screens/client/LogScreen.tsx', "mealType: slot.mealType, link: { planSlotId: slot.key },\n    };", "mealType: slot.mealType, link: eaten === slot ? { planSlotId: slot.key } : {},\n    };", [EAT]],
  ['a part goes to Snacks', 'src/components/mealplan/LogPlannedMealButton.tsx', '}, part.type, eaten.name)', "}, 'snack', eaten.name)", [EAT]],
  ['no door at a later meal', 'src/components/log/FoodDayView.tsx', '{door(x)}', '{null}', [EAT]],
  ['the button logs with nothing ticked', 'src/components/mealplan/PartOfMealSheet.tsx', 'disabled={saving || count === 0}', 'disabled={saving}', [EAT]],
  ['the foods\' door beside a recipe', 'src/screens/client/mealplan/planMeal.ts', "(recipeId ? 'Recipe and grocery list' : foods.length > 0", "(recipeId && foods.length === 0 ? 'Recipe and grocery list' : foods.length > 0", [EAT]],
  ['the saved line names the whole meal', 'src/screens/client/LogScreen.tsx', '`${eaten.name} added to', '`${slot.name} added to', [EAT]],
  ['the reason in a box over the sheet', 'src/screens/client/LogScreen.tsx', 'if (partOf) setPartFailure(why);\n      else Alert', 'Alert', [EAT]],
  ['a changed sum is not said', 'src/components/mealplan/PartOfMealSheet.tsx', "said.current !== sum)", 'false)', [EAT]],
];
jest.setTimeout(1200000);
it('each break is seen', () => {
  const out = BREAKS.map(([name, file, from, to, suites]) => {
    const was = readFileSync(file, 'utf8');
    if (was.split(from).length !== 2) return `${name}: NOT ONE PLACE (${was.split(from).length - 1})`;
    writeFileSync(file, was.replace(from, () => to));
    const run = spawnSync('npx', ['jest', '--ci', ...suites], { encoding: 'utf8' });
    writeFileSync(file, was);
    const said = `${run.stdout}${run.stderr}`;
    const red = [...new Set([...said.matchAll(/^ {2}\u25CF (.*)$/gm)].map((m) => m[1]))];
    return `${name}: ${run.status === 0 ? 'STAYED GREEN' : `red, ${red.length}: ${red[0]}`}`;
  });
  expect(out).toEqual(['shown']);
});
