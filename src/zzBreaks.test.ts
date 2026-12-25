/** Breaks of the builder, never committed. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
jest.setTimeout(1400000);
const MF = 'src/utils/log/mealFoods.ts', FP = 'src/utils/log/firstPortion.ts', FB = 'src/screens/coach/meals/useFoodBank.ts', FS = 'src/components/log/FoodSearchView.tsx', QP = 'src/components/log/QuantityPickerModal.tsx',
  MA = 'src/components/log/ManualFoodEntryForm.tsx', TY = 'src/utils/log/types.ts', QL = 'src/utils/log/quickLog.ts', BR = 'src/hooks/useFoodBrowse.ts', LS = 'src/screens/client/LogScreen.tsx';
const T = { meal: 'src/utils/log/__tests__/mealFoods.test.ts', first: 'src/utils/log/__tests__/firstPortion.test.ts', bank: 'src/screens/coach/meals/__tests__/useFoodBank.test.tsx', parts: 'src/components/log/__tests__/foodParts.mealFoodsBase.test.tsx',
  quick: 'src/utils/log/__tests__/quickLog.test.ts', reach: 'src/components/log/__tests__/FoodSearchView.reach.test.tsx', week: 'src/screens/client/__tests__/LogScreen.foodPagesWeekOne.test.tsx' };
const whole = Object.fromEntries([MF, FP, FB, FS, QP, MA, TY, QL, BR, LS].map((f) => [f, readFileSync(f, 'utf8')]));
const B: Array<[string, string, string, string, string[]]> = [
  ['nothing undone', MF, '', '', Object.values(T)],
  ['5: lines are counted, not meals', MF, 'if (row.last !== meal) row.meals += 1;', 'row.meals += 1;', [T.meal]],
  ['5: another id is another food', MF, 'byKey.get(alike) ??', '', [T.meal]],
  ['5: other numbers are another food', MF, 'let row = id ? byKey.get(id) : undefined;', 'let row = undefined as ReturnType<typeof byKey.get>;', [T.meal]],
  ['5: a food twice in the list', MF, 'if (row.meals === 0) foods.push(row);', 'foods.push(row);', [T.meal]],
  ['7: the unit as written', FB, 'data.parsed_unit.toLowerCase()', 'data.parsed_unit', [T.bank]],
  ['fault 2: ounces of a spiral slice', TY, "(at === 1 && unitWord(words[0]) === 'oz')", "unitWord(words[0]) === 'oz'", [T.quick]],
  ['fault 2: a length only right before the slice', TY, 'LENGTH.test(words[0]) ||', '(at === 1 && LENGTH.test(words[0])) ||', [T.quick]],
];
afterEach(() => Object.entries(whole).forEach(([f, s]) => writeFileSync(f, s)));
it.each(B)('%s', (name, file, from, to, specs) => {
  if (from) expect(whole[file].split(from).length).toBe(2);
  if (from) writeFileSync(file, whole[file].split(from).join(to));
  const env = { ...process.env }; delete env.JEST_WORKER_ID;
  const run = spawnSync('npx', ['jest', '--ci', '--maxWorkers=3', ...specs], { encoding: 'utf8', env, maxBuffer: 1 << 28 });
  const out = `${run.stdout}${run.stderr}`;
  const red = [...new Set(out.split('\n').filter((l) => /^\s+● (?!Console)/.test(l)).map((l) => l.trim().slice(0, 150)))];
  process.stderr.write(`\nBREAK ${name} | ${/Tests:.*/.exec(out)?.[0] ?? 'no count'} | ${red.slice(0, 2).join(' || ')}\n`);
  if (!from) process.stderr.write(`${/300 meals.*/.exec(out)?.[0]}\n${out.split('\n').filter((l) => /Expected|Received|^\s+[-+] /.test(l)).slice(0, 60).join('\n')}\n`);
  expect(out).not.toMatch(/Test suite failed to run|worker process was terminated|heap out of memory/);
  if (from) expect(red.length).toBeGreaterThan(0); else expect([run.status, red]).toEqual([0, []]);
});
