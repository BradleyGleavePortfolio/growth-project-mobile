const { spawnSync } = require('child_process'); const fs = require('fs'); const path = require('path');
jest.setTimeout(1400000);
const MUTS = [
 [
  "0 nothing undone",
  "src/screens/coach/meals/planSlots.ts",
  "export function useNewMeal() {",
  "export function useNewMeal() {"
 ],
 [
  "1 New meal does not say where it came from",
  "src/screens/coach/meals/MealPickerScreen.tsx",
  "navigation.navigate('MealEditor', { from: { planId, ...place } })",
  "navigation.navigate('MealEditor')"
 ],
 [
  "1 the place on the Swap page is not handed on",
  "src/screens/coach/meals/MealPickerScreen.tsx",
  "{ from: { planId, ...place } }",
  "{ from: { planId, kind } }"
 ],
 [
  "1 New meal only when nothing is typed",
  "src/screens/coach/meals/MealPickerScreen.tsx",
  "          ) : (\n            <HapticPressable accessibilityRole=\"button\" accessibilityLabel=\"New meal\"",
  "          ) : q ? null : (\n            <HapticPressable accessibilityRole=\"button\" accessibilityLabel=\"New meal\""
 ],
 [
  "1 the options page drops the plan",
  "src/screens/coach/meals/MealOptionsPickerScreen.tsx",
  "at: Date.now() } }, { merge: true });",
  "at: Date.now() } });"
 ],
 [
  "1 the recipe page drops the plan",
  "src/screens/coach/meals/MealRecipePickerScreen.tsx",
  "at: Date.now() } }, { merge: true });",
  "at: Date.now() } });"
 ],
 [
  "1 after Save meal one page back, not the day plan",
  "src/screens/coach/CoachMealTemplatesScreen.tsx",
  "if (planId) navigation.popTo('DayPlanBuilder', { planId }, { merge: true }); else navigation.goBack();",
  "navigation.goBack();"
 ],
 [
  "1 the new meal is not put into the plan",
  "src/screens/coach/CoachMealTemplatesScreen.tsx",
  "if (place) await slots.put(id, place, true);",
  ""
 ],
 [
  "1 LS N2: the foods handed over stay in the params",
  "src/screens/coach/CoachMealTemplatesScreen.tsx",
  "navigation.setParams({ picked: undefined });",
  ""
 ],
 [
  "2 a tap does not name the plan",
  "src/screens/coach/meals/DayPlanBuilderScreen.tsx",
  "{ mealId: m.id, from: { planId: p.id } }",
  "{ mealId: m.id }"
 ],
 [
  "2 an archived meal opens the meal page",
  "src/screens/coach/meals/DayPlanBuilderScreen.tsx",
  "onPress={m.archived_at ? swap : ",
  "onPress={"
 ],
 [
  "2 no foods under the numbers",
  "src/screens/coach/meals/DayPlanBuilderScreen.tsx",
  "{foods && !m.archived_at ?",
  "{false ?"
 ],
 [
  "2 a name still typed is not saved on a tap",
  "src/screens/coach/meals/DayPlanBuilderScreen.tsx",
  "() => { void flush(); navigation.navigate('MealEditor'",
  "() => { navigation.navigate('MealEditor'"
 ],
 [
  "3 the amount opens at one serving",
  "src/screens/coach/meals/MealPickerScreen.tsx",
  "setQty(String(first.quantity)); setUnit(first.unit);",
  "setQty('1'); setUnit('serving');"
 ],
 [
  "3 the meal carries no food",
  "src/screens/coach/meals/MealPickerScreen.tsx",
  "...meal, items: [line] }",
  "...meal }"
 ],
 [
  "3 a note is written",
  "src/screens/coach/meals/MealPickerScreen.tsx",
  "...meal, items: [line] }",
  "...meal, description: line.portion ?? '', items: [line] }"
 ],
 [
  "3 the credit line is gone",
  "src/screens/coach/meals/MealPickerScreen.tsx",
  "{foods.some((f) => f.from_open_food_facts) ? <OpenFoodFactsCredit /> : null}",
  ""
 ],
 [
  "3 a failed search is not said",
  "src/screens/coach/meals/MealPickerScreen.tsx",
  "            {searchError ? (",
  "            {null ? ("
 ],
 [
  "5 every try makes a meal",
  "src/screens/coach/meals/planSlots.ts",
  "const before = made.current.get(of);",
  "const before = undefined as { id: string; as: string } | undefined;"
 ],
 [
  "5 another food goes into the first food's meal",
  "src/screens/coach/meals/planSlots.ts",
  "made.current.get(of);",
  "made.current.get('');\n      of = '';"
 ],
 [
  "5 what changed in between is not sent",
  "src/screens/coach/meals/planSlots.ts",
  "if (before && before.as !== as)",
  "if (false)"
 ],
 [
  "5 the foods taken out in between stay",
  "src/screens/coach/meals/planSlots.ts",
  "input: { items: [], ...input }",
  "input"
 ],
 [
  "5 a lost answer puts it in twice",
  "src/screens/coach/meals/planSlots.ts",
  "tried.current = mine;",
  ""
 ],
 [
  "5 the words of an ordinary failed save",
  "src/screens/coach/meals/planSlots.ts",
  "variables?.made ? notThereYet(error) : planSaveFailed(error)",
  "planSaveFailed(error)"
 ],
 [
  "5 leaving asks though the meal is saved",
  "src/screens/coach/CoachMealTemplatesScreen.tsx",
  "    setKept(foods);\n",
  ""
 ],
 [
  "5 the page is not held between the two saves",
  "src/screens/coach/CoachMealTemplatesScreen.tsx",
  "(!!itemsToSend(kept, foods) || (!!place && pending)) && !closed",
  "!!itemsToSend(kept, foods) && !closed"
 ],
 [
  "5 two fast taps on Save meal",
  "src/screens/coach/CoachMealTemplatesScreen.tsx",
  "    if (running.current) return;\n",
  ""
 ],
 [
  "5 two fast taps on Use this food",
  "src/screens/coach/meals/MealPickerScreen.tsx",
  "    if (running.current) return;\n",
  ""
 ],
 [
  "5 the failure is not said on the meal page",
  "src/screens/coach/CoachMealTemplatesScreen.tsx",
  "failed ? saveRefused(failed) : slots.said}",
  "failed ? saveRefused(failed) : undefined}"
 ],
 [
  "6 places are counted, not plans",
  "src/screens/coach/CoachMealTemplatesScreen.tsx",
  "(plans.data ?? []).filter((plan) => plan.slots.some((slot) => slot.meal_template_id === meal.id)).length",
  "(plans.data ?? []).flatMap((plan) => plan.slots.filter((slot) => slot.meal_template_id === meal.id)).length"
 ],
 [
  "6 plans that cannot be read are not spoken of",
  "src/screens/coach/CoachMealTemplatesScreen.tsx",
  "plans.isError ? 'A change reaches every client on a day plan with this meal.' : undefined",
  "undefined"
 ],
 [
  "6 the line is gone",
  "src/screens/coach/CoachMealTemplatesScreen.tsx",
  " reach={reach}",
  ""
 ],
 [
  "7 the times are not sent",
  "src/screens/coach/meals/planSlots.ts",
  "...(time_of_day ? { time_of_day } : null)",
  "...(time_of_day ? {} : null)"
 ],
 [
  "7 the plan is not read again",
  "src/screens/coach/meals/planSlots.ts",
  "staleTime: 0 });",
  "staleTime: Infinity });"
 ],
 [
  "7 the time goes along to another kind",
  "src/screens/coach/meals/planSlots.ts",
  "old?.slot_label === kind ? old.time_of_day : null",
  "old?.time_of_day"
 ],
 [
  "7 a new meal takes the number of meals as its order",
  "src/screens/coach/meals/planSlots.ts",
  "return tries.find((n) => free(n)) ?? tries.find((n) => free(n, true)) ?? top;",
  "return taken.length;"
 ],
 [
  "7 the tapped meal is known by its place in the list",
  "src/screens/coach/meals/MealPickerScreen.tsx",
  "(x) => x.id === (tapped ?? opened)",
  "(x) => x.id === opened"
 ],
 [
  "7 the orders are counted anew",
  "src/screens/coach/meals/planSlots.ts",
  "next(sortedSlots(plan)).map(sent)",
  "next(sortedSlots(plan)).map((x, order) => sent({ ...x, order }))"
 ],
 [
  "9 no limits on the meal page",
  "src/screens/coach/CoachMealTemplatesScreen.tsx",
  "{from ? <PlanFoodLimits planId={from.planId} short /> : null}",
  ""
 ],
 [
  "9 the food page is not told the plan",
  "src/screens/coach/CoachMealTemplatesScreen.tsx",
  "swap, planId: from?.planId });",
  "swap });"
 ],
 [
  "9 the limits keep their room on a small phone",
  "src/screens/coach/meals/MealFoodsScreen.tsx",
  "height / (fontScale || 1) < 800 && st.away",
  "false"
 ],
 [
  "9 the limits go on a big phone too",
  "src/screens/coach/meals/MealFoodsScreen.tsx",
  "height / (fontScale || 1) < 800 && st.away",
  "st.away"
 ],
 [
  "numbers break inside",
  "src/utils/log/mealFoods.ts",
  "numbers.replace(/ (?=[\\dk·])/g, '\\u00a0')",
  "numbers"
 ]
];
const T = 'src/screens/coach/meals/__tests__/';
it('each part undone once', () => {
  const root = path.resolve(__dirname, '../../../../..'); const out = [];
  for (const [name, file, from, to] of MUTS) {
    const at = path.join(root, file); const was = fs.readFileSync(at, 'utf8');
    if (was.split(from).length !== 2) { out.push('UNDONE ' + name + ' | NOT APPLIED'); continue; }
    fs.writeFileSync(at, was.split(from).join(to));
    const specs = /^(0|9 the limits|numbers|1 New meal only)/.test(name) ? [T + 'mealFromPlan.pages.test.tsx', T + 'mealFromPlan.phone.test.tsx', 'src/utils/log/__tests__/mealFoods.test.ts'] : [T + 'mealFromPlan.pages.test.tsx'];
    const json = path.join(root, 'undone.json'); fs.rmSync(json, { force: true });
    const run = spawnSync('npx', ['jest', '--ci', '--silent', '--json', '--outputFile=' + json, ...specs], { cwd: root, encoding: 'utf8', env: { ...process.env, JEST_WORKER_ID: undefined } });
    fs.writeFileSync(at, was);
    let red = []; try { const all = JSON.parse(fs.readFileSync(json, 'utf8')).testResults; red = all.flatMap((r) => r.assertionResults.filter((a) => a.status === 'failed').map((a) => a.title)); if (all.some((r) => r.status === 'failed' && !r.assertionResults.length)) red.push('SUITE DID NOT RUN ' + all.map((r) => r.message).join(' ').slice(0, 300)); } catch (e) { red = ['NO RESULT ' + String(run.stderr).slice(-300)]; }
    out.push('UNDONE ' + name + ' | ' + red.length + ' red | ' + red.slice(0, 3).join(' || ')); process.stdout.write('\n' + out[out.length - 1] + '\n');
  }
  fs.writeFileSync(path.join(root, 'undone.txt'), out.join('\n'));
});
