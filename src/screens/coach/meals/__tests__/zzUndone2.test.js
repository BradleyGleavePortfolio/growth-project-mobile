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
  "4 a tap does not name the place",
  "src/screens/coach/meals/DayPlanBuilderScreen.tsx",
  "kind: x.slot_label, slotId: x.id } }",
  "kind: x.slot_label } }"
 ],
 [
  "4 no question",
  "src/screens/coach/CoachMealTemplatesScreen.tsx",
  "else if (from && opened && differs(sends, opened)) void ask(opened);\n",
  ""
 ],
 [
  "4 a question though nothing changed",
  "src/screens/coach/CoachMealTemplatesScreen.tsx",
  "differs(sends, opened)) void ask",
  "true) void ask"
 ],
 [
  "4 a question for one plan alone",
  "src/screens/coach/CoachMealTemplatesScreen.tsx",
  "held.length < 2",
  "held.length < 1"
 ],
 [
  "4 'all 2' for both",
  "src/screens/coach/CoachMealTemplatesScreen.tsx",
  "held.length === 2 ? 'both' : ",
  ""
 ],
 [
  "4 a long plan name in the button",
  "src/screens/coach/CoachMealTemplatesScreen.tsx",
  "here.length > 20 ? 'this plan' : here",
  "here"
 ],
 [
  "4 Only offered where the plan has the meal no more",
  "src/screens/coach/CoachMealTemplatesScreen.tsx",
  "held ? held.find((plan) => plan.id === from?.planId)?.name : planName ?? 'this plan'",
  "planName ?? 'this plan'"
 ],
 [
  "4 the new meal without the foods that did not change",
  "src/screens/coach/CoachMealTemplatesScreen.tsx",
  "foods.length ? { ...input, items: foods } : input",
  "input"
 ],
 [
  "4 the tapped row whatever meal is there",
  "src/screens/coach/meals/planSlots.ts",
  "(!was || x.meal_template_id === was)",
  "true"
 ],
 [
  "4 not where the meal stands now",
  "src/screens/coach/meals/planSlots.ts",
  "\n    ?? slots.find((x) => x.meal_template_id === was);",
  ";"
 ],
 [
  "4 the kind that was tapped, not the one it has",
  "src/screens/coach/meals/planSlots.ts",
  "(was && old?.slot_label) || place.kind",
  "place.kind"
 ],
 [
  "4 the plan does not know which meal it replaces",
  "src/screens/coach/CoachMealTemplatesScreen.tsx",
  "slots.put(id, from, true, opened?.id)",
  "slots.put(id, from, true)"
 ],
 [
  "4 an archived option goes along",
  "src/screens/coach/meals/planSlots.ts",
  "asked.swap_template_ids?.filter((id) => live.some((m) => m.id === id))",
  "asked.swap_template_ids"
 ],
 [
  "4 a recipe that is gone goes along",
  "src/screens/coach/meals/planSlots.ts",
  "...(gone ? { recipe_id: null } : null)",
  ""
 ],
 [
  "4 Cancel ends all questions",
  "src/screens/coach/CoachMealTemplatesScreen.tsx",
  "() => { asking.current = false; void then?.(); }",
  "() => { void then?.(); }"
 ],
 [
  "4 two taps, two questions",
  "src/screens/coach/CoachMealTemplatesScreen.tsx",
  "if (running.current || asking.current) return;\n",
  ""
 ],
 [
  "5 asked again after the new meal was made",
  "src/screens/coach/CoachMealTemplatesScreen.tsx",
  "copied.current = !!opened;\n",
  ""
 ],
 [
  "5 an old refusal stays on the page",
  "src/screens/coach/CoachMealTemplatesScreen.tsx",
  "newMeal.reset(); // what went wrong before this question is over\n",
  ""
 ],
 [
  "5 the page can be left between the two saves",
  "src/screens/coach/CoachMealTemplatesScreen.tsx",
  "(!!from && pending)",
  "false"
 ],
 [
  "6 the line stands on a meal from a plan too",
  "src/screens/coach/CoachMealTemplatesScreen.tsx",
  "  if (held.some((plan) => plan.id === planId)) return undefined;\n",
  ""
 ],
 [
  "6 the line without a number on a meal from a plan",
  "src/screens/coach/CoachMealTemplatesScreen.tsx",
  "plans.isError && !planId ?",
  "plans.isError ?"
 ],
 [
  "8 the page does not wait for the plans",
  "src/screens/coach/CoachMealTemplatesScreen.tsx",
  "readPlans.isPending || ",
  ""
 ],
 [
  "8 an old list is good enough",
  "src/screens/coach/meals/planSlots.ts",
  "staleTime: 5 * 60 * 1000",
  "staleTime: Infinity"
 ],
 [
  "8 a young list is read again",
  "src/screens/coach/meals/planSlots.ts",
  "staleTime: 5 * 60 * 1000",
  "staleTime: 0"
 ],
 [
  "8 plans that cannot be read count as none",
  "src/screens/coach/CoachMealTemplatesScreen.tsx",
  ".catch(() => undefined)",
  ".catch(() => [])"
 ],
 [
  "8 the plans are asked three times",
  "src/screens/coach/meals/planSlots.ts",
  "staleTime: 5 * 60 * 1000, retry: false",
  "staleTime: 5 * 60 * 1000"
 ]
];
const T = 'src/screens/coach/meals/__tests__/';
it('each part undone once', () => {
  const root = path.resolve(__dirname, '../../../../..'); const out = [];
  for (const [name, file, from, to] of MUTS) {
    const at = path.join(root, file); const was = fs.readFileSync(at, 'utf8');
    if (was.split(from).length !== 2) { out.push('UNDONE ' + name + ' | NOT APPLIED'); continue; }
    fs.writeFileSync(at, was.split(from).join(to));
    const specs = [T + 'mealFromPlan.pages.test.tsx', ...(/^0/.test(name) ? ["src/screens/coach/meals/__tests__/mealFoods.pages.test.tsx", "src/screens/coach/meals/__tests__/planSwapsCoach.test.tsx", "src/screens/coach/meals/__tests__/mealFromPlan.phone.test.tsx", "src/screens/coach/meals/__tests__/mealPlanSlotKeep.test.tsx", "src/screens/coach/meals/__tests__/sweepMealPlans.B1.removeKeepsRows.test.tsx", "src/screens/coach/meals/__tests__/mealPlansV2.test.tsx", "src/screens/coach/meals/__tests__/foodLimits.phone.test.tsx", "src/screens/coach/meals/__tests__/mealFoods.phone.test.tsx", "src/screens/client/mealplan/__tests__/mealFoods.phone.test.tsx"] : [])];
    const json = path.join(root, 'undone.json'); fs.rmSync(json, { force: true });
    const run = spawnSync('npx', ['jest', '--ci', '--silent', '--json', '--outputFile=' + json, ...specs], { cwd: root, encoding: 'utf8', env: { ...process.env, JEST_WORKER_ID: undefined } });
    fs.writeFileSync(at, was);
    let red = []; try { const all = JSON.parse(fs.readFileSync(json, 'utf8')).testResults; red = all.flatMap((r) => r.assertionResults.filter((a) => a.status === 'failed').map((a) => a.title)); if (all.some((r) => r.status === 'failed' && !r.assertionResults.length)) red.push('SUITE DID NOT RUN ' + all.map((r) => r.message).join(' ').slice(0, 300)); } catch (e) { red = ['NO RESULT ' + String(run.stderr).slice(-300)]; }
    out.push('UNDONE ' + name + ' | ' + red.length + ' red | ' + red.slice(0, 3).join(' || ')); process.stdout.write('\n' + out[out.length - 1] + '\n');
  }
  fs.writeFileSync(path.join(root, 'undone.txt'), out.join('\n'));
});
