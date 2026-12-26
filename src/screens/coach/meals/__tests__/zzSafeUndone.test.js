const { spawnSync } = require('child_process'); const fs = require('fs'); const path = require('path');
jest.setTimeout(1300000);
const T = 'src/screens/coach/meals/__tests__/';
const SPECS = [`${T}mealFromPlan.pages.test.tsx`, `${T}LS1286.twice.test.tsx`, `${T}lo1286r1.addTwice.test.tsx`];
const SLOTS = 'src/screens/coach/meals/planSlots.ts';
const PICK = 'src/screens/coach/meals/MealPickerScreen.tsx';
const DAY = 'src/screens/coach/meals/DayPlanBuilderScreen.tsx';
const SAME = '((slotId && before.slotId === slotId) || (before.meal_template_id === mealId && before.slot_label === kind))';
const ALL = ['src/screens/coach/meals/__tests__/LS1286.twice.test.tsx', 'src/screens/coach/meals/__tests__/foodLimits.pages.test.tsx', 'src/screens/coach/meals/__tests__/foodLimits.phone.test.tsx', 'src/screens/coach/meals/__tests__/foodLimits.place.test.tsx', 'src/screens/coach/meals/__tests__/lo1286r1.addTwice.test.tsx', 'src/screens/coach/meals/__tests__/ls1241.bank.test.tsx', 'src/screens/coach/meals/__tests__/ls1241r2.amount.test.tsx', 'src/screens/coach/meals/__tests__/lsB1.mealPageType.test.tsx', 'src/screens/coach/meals/__tests__/mealFoods.pages.test.tsx', 'src/screens/coach/meals/__tests__/mealFoods.phone.test.tsx', 'src/screens/coach/meals/__tests__/mealFromPlan.pages.test.tsx', 'src/screens/coach/meals/__tests__/mealFromPlan.phone.test.tsx', 'src/screens/coach/meals/__tests__/mealLinks.test.ts', 'src/screens/coach/meals/__tests__/mealPlanSlotKeep.test.tsx', 'src/screens/coach/meals/__tests__/mealPlansV2.test.tsx', 'src/screens/coach/meals/__tests__/planSwapsCoach.test.tsx', 'src/screens/coach/meals/__tests__/planSwapsCoachFix1.test.tsx', 'src/screens/coach/meals/__tests__/planSwapsCoachFix2.test.tsx', 'src/screens/coach/meals/__tests__/planSwapsCoachLO1.test.tsx', 'src/screens/coach/meals/__tests__/planSwapsCoachLO2.test.tsx', 'src/screens/coach/meals/__tests__/sweepMealPlans.B1.removeKeepsRows.test.tsx', 'src/screens/coach/meals/__tests__/useFoodBank.stale.lo1241.test.tsx', 'src/screens/coach/meals/__tests__/useFoodBank.test.tsx', 'src/__tests__/bulkInviteScreen.test.tsx', 'src/__tests__/deliveredContentOpens.test.tsx', 'src/__tests__/followUpDeadRows126.test.ts', 'src/__tests__/inviteStripeStop.phone.test.tsx', 'src/__tests__/inviteStripeStop.table.test.tsx', 'src/__tests__/keyboardCoachPages.test.tsx', 'src/__tests__/packageContentAdd.emptyDayPlan.test.tsx', 'src/__tests__/schemePanels994.test.tsx', 'src/components/__tests__/FoodDrawing.foodImagesM.test.tsx', 'src/components/__tests__/FoodImage.refine968.test.tsx', 'src/components/log/__tests__/QuantityPicker.saveFailure.goal930.test.tsx', 'src/navigation/__tests__/coachOwnLinksStack.test.tsx', 'src/navigation/__tests__/getPaidWayBack.test.tsx', 'src/navigation/__tests__/lsGetPaidOnce1199.test.tsx', 'src/screens/client/__tests__/MealPlan.quiet.test.tsx', 'src/screens/client/__tests__/MealPlanLogThisMeal.test.tsx', 'src/screens/client/__tests__/loMealPlanLocalDay.B1.serverDayDoors.test.tsx', 'src/screens/client/__tests__/lsMealPlanLocalDay.B1.assignmentDoor.test.tsx', 'src/screens/client/__tests__/mealPlanLocalDay.test.tsx', 'src/services/__tests__/mealPlanRefresh.test.tsx', 'src/services/__tests__/sweepMealPlans.B3.planPageDay.test.tsx', 'src/utils/__tests__/food1mPhotos.test.tsx'];
const CASES = [
  ['AS IT IS', PICK, 'export default function MealPickerScreen', 'export default function MealPickerScreen'],
  ['R1 the kind the page opened with is not kept', PICK, 'if (!picked && plan.data) setKind(kind);', ''],
  ['R2 it is kept on the Add page only', PICK, 'if (!picked && plan.data) setKind(kind);', 'if (!picked && plan.data && index === undefined) setKind(kind);'],
  ['R3 it is kept before the plan is there', PICK, 'if (!picked && plan.data) setKind(kind);', 'if (!picked) setKind(kind);'],
  ['R4 a tap on the kind that is on does nothing', PICK, 'onChange={setKind} again label', 'onChange={setKind} label'],
  ['R5 a row that is gone after a failed save leaves the page', PICK, '?? (failed.current ? shown.current : undefined)', ''],
  ['R6 a failed save is not remembered', PICK, '      failed.current = true;\n', ''],
  ['R7 Remove knows the tapped row only', SLOTS, ' && !isAt(x, lastPlace({ slotId }))', ''],
  ['R8 Remove knows the last try of this page only', SLOTS, '!isAt(x, lastPlace({ slotId }))', '!isAt(x, tried.current)'],
  ['R9 the way back closes the page on top', PICK, "navigation.dispatch((state) => ({ type: 'GO_BACK', target: state.key }))", 'navigation.goBack()'],
  ['R10 the day plan keeps the words of a save that is there', DAY, 'update.error && unsaved ?', 'update.error ?'],
  ['R11 the try of an earlier page is not used', SLOTS, 'tried.current ?? (same ? before : undefined)', 'tried.current'],
  ['R12 it does not count for the tapped row', SLOTS, SAME, '(before.meal_template_id === mealId && before.slot_label === kind)'],
  ['R13 it does not count for the same meal at the same kind', SLOTS, SAME, '(slotId && before.slotId === slotId)'],
  ['R14 the last try of this page is not used', SLOTS, 'tried.current ?? (same ? before : undefined)', '(same ? before : undefined)'],
];
it('each new part undone once', () => {
  const root = path.resolve(__dirname, '../../../../..');
  for (const [name, file, from, to] of CASES) {
    const at = path.join(root, file); const was = fs.readFileSync(at, 'utf8'); const n = was.split(from).length - 1;
    if (n !== 1) { process.stdout.write(`\nspecs: ${name} | NOT APPLIED ${n}\n`); continue; }
    fs.writeFileSync(at, was.replace(from, () => to));
    const json = path.join(root, 'undone.json'); fs.rmSync(json, { force: true });
    const run = spawnSync('npx', ['jest', '--ci', '--silent', '--json', `--outputFile=${json}`, ...(name === 'AS IT IS' ? ALL : ['-t', 'MEAL-PLAN-SAFE-M|only the answer was lost|LS1286 B1|LO r1 B1', ...SPECS])], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, JEST_WORKER_ID: undefined } });
    fs.writeFileSync(at, was);
    let line;
    try {
      const rows = JSON.parse(fs.readFileSync(json, 'utf8')).testResults.flatMap((r) => (r.assertionResults.length ? r.assertionResults : [{ status: 'failed', title: `NO SUITE ${r.message.slice(0, 300)}` }]));
      const red = rows.filter((r) => r.status === 'failed');
      line = `${rows.filter((r) => r.status === 'passed').length} green, ${red.length} red: ${red.map((r) => r.title.slice(0, 100)).slice(0, 6).join(' || ')}`;
    } catch { line = `NO RESULT ${String(run.stderr).slice(-300)}`; }
    process.stdout.write(`\nspecs: ${name} | ${line}\n`);
    if (name === 'AS IT IS') { const all = JSON.parse(fs.readFileSync(json, 'utf8')); process.stdout.write(`\nspecs: suites ${all.numPassedTestSuites} of ${all.numTotalTestSuites}, cases ${all.numPassedTests} of ${all.numTotalTests}\n`);
      for (const r of all.testResults) { process.stdout.write(`\nspecs: ${r.status} ${path.basename(r.name)} ${r.assertionResults.length}\n`); for (const x of r.assertionResults) if (x.status === 'failed') process.stdout.write(`\nspecs: RED ${x.title} :: ${x.failureMessages.join(' ').replace(/\u001b\[[0-9;]*m/g, '').slice(0, 900).replace(/\n/g, ' / ')}\n`); }
    }
  }
});
