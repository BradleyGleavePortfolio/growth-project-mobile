const { spawnSync } = require('child_process'); const fs = require('fs'); const path = require('path');
jest.setTimeout(1300000);
const SPEC = 'src/screens/coach/meals/__tests__/mealFromPlan.pages.test.tsx';
const SLOTS = 'src/screens/coach/meals/planSlots.ts';
const PAGE = 'src/screens/coach/CoachMealTemplatesScreen.tsx';
const PICK = 'src/screens/coach/meals/MealPickerScreen.tsx';
const DAY = 'src/screens/coach/meals/DayPlanBuilderScreen.tsx';
const HOOKS = 'src/hooks/useMealTemplates.ts';
const AGAIN = "((place.slotId && before.slotId === place.slotId) || (before.meal_template_id === mealId && before.slot_label === place.kind))";
const CASES = [
  ['AS IT IS', HOOKS, 'export function useUpdateDailyMealPlan', 'export function useUpdateDailyMealPlan'],
  ['H1 the answer does not go into the kept plan', HOOKS, "onSuccess: (plan, vars) => { qc.setQueryData(['daily-meal-plans', vars.id], plan); },", ''],
  ['H2 the plans are read again only after a save that worked', HOOKS, "onSettled: () => { void qc.invalidateQueries({ queryKey: ['daily-meal-plans'] }); },\n  });\n}", "onSettled: (_a, err) => { if (!err) void qc.invalidateQueries({ queryKey: ['daily-meal-plans'] }); },\n  });\n}"],
  ['S1 a try of an earlier page is not used', SLOTS, 'tried.current ?? again', 'tried.current'],
  ['S2 an earlier try does not count for the tapped row', SLOTS, AGAIN, '(before.meal_template_id === mealId && before.slot_label === place.kind)'],
  ['S3 an earlier try does not count for the same meal at the same kind', SLOTS, AGAIN, '(place.slotId && before.slotId === place.slotId)'],
  ['S4 the earlier try is kept after a save that landed', SLOTS, 'qc.removeQueries({ queryKey: lastTry });', ''],
  ['S5 a meal that is gone is replaced all the same', SLOTS, 'if (was && !old) throw new NoLongerThere();', ''],
  ['S6 the list of plans is not marked old by the refusal', SLOTS, "void qc.invalidateQueries({ queryKey: ['daily-meal-plans'], exact: true }); // the next question (4) knows it", ''],
  ['S7 a look that cannot be read stops the save', SLOTS, 'await read().catch(() => undefined)', 'await read()'],
  ['S8 gone while the meal was made: a reason that is not true', SLOTS, "err instanceof NoLongerThere ? '' : ", ''],
  ['S9 reset leaves the refusal of the look', SLOTS, 'reset(); look.reset();', 'reset();'],
  ['P1 the plan is not looked at before the new meal', PAGE, 'if (opened && !copied.current) await slots.look(opened.id);', ''],
  ['P2 looked at again after the meal was made', PAGE, 'if (opened && !copied.current) await', 'if (opened) await'],
  ['P3 the page goes with the meal that left the list', PAGE, '?? (kept?.id === mealId ? kept : undefined)', ''],
  ['P4 one form for every meal', PAGE, '<MealForm key={mealId} meal', '<MealForm meal'],
  ['P5 a save keeps the older errors', PAGE, '    forget();\n    try {', '    try {'],
  ['P6 the question keeps the older errors', PAGE, '    forget();\n    const answer', '    const answer'],
  ['P7 the refusal of the save for all stays', PAGE, '[newMeal, slots, updateMut, archiveMut]', '[newMeal, slots, archiveMut]'],
  ['P8 the refusal of an archive stays', PAGE, '[newMeal, slots, updateMut, archiveMut]', '[newMeal, slots, updateMut]'],
  ['P9 the words of the plan stay', PAGE, '[newMeal, slots, updateMut, archiveMut]', '[newMeal, updateMut, archiveMut]'],
  ['P10 archived elsewhere: try again', PAGE, 'gone && httpStatus(failed) === 404', 'false'],
  ['K1 the page is not held', PICK, 'usePreventRemove(busy && !closed, () => undefined);', ''],
  ['K2 not held from the tap on', PICK, '    setBusy(true);\n', ''],
  ['K3 the kind is not kept at a save', PICK, '    setKind(kind); // the plan', '    // the plan'],
  ['K4 the kind is not kept at New meal', PICK, '    setKind(kind);\n    navigation', '    navigation'],
  ['K5 New meal opens beside a save', PICK, '    if (running.current) return;\n    setKind', '    setKind'],
  ['K6 the older words stay on the page', PICK, '    newMeal.reset();\n    planSlots.reset();\n', ''],
  ['K7 the page follows the plan while it saves', PICK, 'if (!busy) shown.current', 'shown.current'],
  ['K8 the tapped row is forgotten when the plan has it no more', PICK, 'slotId: tapped ?? opened', 'slotId: current?.id'],
  ['K9 not free again after a save that failed', PICK, '      running.current = false;\n      setBusy(false);', '      running.current = false;'],
  ['K10 no second pick after a save that failed', PICK, '      running.current = false;\n      setBusy(false);', '      setBusy(false);'],
  ['K11 a second pick beside the first', PICK, '    if (running.current) return;\n    running.current = true;', '    running.current = true;'],
  ['D1 the day plan is not read again on the way back', DAY, "useRefreshOnOpen(() => void qc.refetchQueries({ queryKey: ['daily-meal-plans', planId], exact: true, stale: true }, { cancelRefetch: false }));", ''],
];
it('each part undone once', () => {
  const root = path.resolve(__dirname, '../../../../..');
  for (const [name, file, from, to] of CASES) {
    const at = path.join(root, file); const was = fs.readFileSync(at, 'utf8'); const n = was.split(from).length - 1;
    if (n !== 1) { process.stdout.write(`\nspecs: ${name} | NOT APPLIED ${n}\n`); continue; }
    fs.writeFileSync(at, was.replace(from, () => to));
    const json = path.join(root, 'undone.json'); fs.rmSync(json, { force: true });
    const run = spawnSync('npx', ['jest', '--ci', '--silent', '--json', `--outputFile=${json}`, '-t', 'MEAL-PLAN-SAFE-M|only the answer was lost|5: ', SPEC], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, JEST_WORKER_ID: undefined } });
    fs.writeFileSync(at, was);
    let line;
    try {
      const rows = JSON.parse(fs.readFileSync(json, 'utf8')).testResults.flatMap((r) => (r.assertionResults.length ? r.assertionResults : [{ status: 'failed', title: `NO SUITE ${r.message.slice(0, 300)}` }]));
      const red = rows.filter((r) => r.status === 'failed');
      line = `${rows.filter((r) => r.status === 'passed').length} green, ${red.length} red: ${red.map((r) => r.title.slice(0, 110)).slice(0, 5).join(' || ')}`;
    } catch { line = `NO RESULT ${String(run.stderr).slice(-300)}`; }
    process.stdout.write(`\nspecs: ${name} | ${line}\n`);
  }
});
