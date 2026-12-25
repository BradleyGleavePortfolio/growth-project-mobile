/** Breaks and cures of the LO lens, never merged. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
jest.setTimeout(1400000);
const MF = 'src/utils/log/mealFoods.ts', FP = 'src/utils/log/firstPortion.ts', FB = 'src/screens/coach/meals/useFoodBank.ts', FS = 'src/components/log/FoodSearchView.tsx', GL = 'src/screens/client/GroceryListScreen.tsx', TY = 'src/utils/log/types.ts';
const T = { meal: 'src/utils/log/__tests__/mealFoods.test.ts', first: 'src/utils/log/__tests__/firstPortion.test.ts', bank: 'src/screens/coach/meals/__tests__/useFoodBank.test.tsx', parts: 'src/components/log/__tests__/foodParts.mealFoodsBase.test.tsx',
  quick: 'src/utils/log/__tests__/quickLog.test.ts', mine: 'src/utils/log/__tests__/mealFoods.lo1241.test.tsx', stale: 'src/screens/coach/meals/__tests__/useFoodBank.stale.lo1241.test.tsx', bank2: 'src/screens/coach/meals/__tests__/useFoodBank.lo1241.test.tsx',
  grocery: 'src/screens/client/__tests__/GroceryOneList.test.tsx' };
const whole = Object.fromEntries([MF, FP, FB, FS, GL, TY].map((f) => [f, readFileSync(f, 'utf8')]));
const B: Array<[string, string, string, string, string[]]> = [
  ['HEAD nothing undone', MF, '', '', [T.meal, T.first, T.bank, T.parts, T.quick]],
  ['HEAD the stale copy', MF, '', '', [T.stale]],
  ['redo 1: the last amount and the picture are kept', MF, "'from_open_food_facts',", "'from_open_food_facts', 'last_quantity', 'image_url',", [T.meal]],
  ['redo 2: unknown is 0', MF, '.filter(([, n]) => isNumber(n)).map(([key, n]) => [key, Math.round(n)])', '.map(([key, n]) => [key, Math.round(n) || 0])', [T.meal]],
  ['redo 5: nothing sent when the last is gone', MF, '? undefined : [...after]', '|| after.length === 0 ? undefined : [...after]', [T.meal]],
  ['redo 7: an old answer lands', FB, 'if (request === asked.current) setFound(next);', 'setFound(next);', [T.bank]],
  ['redo 8: the credit goes with Quick add', FS, 'offRows ? <OpenFoodFactsCredit />', 'offRows && quickAddIt ? <OpenFoodFactsCredit />', [T.parts]],
  ['new 1: grams with all their decimals', MF, 'grams: Math.round(quantity * 100) / 100', 'grams: quantity', [T.meal]],
  ['new 2: a line that is null', MF, 'if (!line || !isNumber(line.kcal)', 'if (!isNumber(line.kcal)', [T.meal]],
  ['new 4: names stop at the first that does not fit', MF, 'kept = [...kept, word];', 'kept = [...kept, word]; else break;', [T.meal]],
  ['new 6: a typed unit alone loses to the last portion', FP, 'typedUnit == null && ', '', [T.first]],
  ['new 7: the wait of an older word goes on', FB, 'const request = ++asked.current;\n    clearTimeout(wait.current);', 'const request = ++asked.current;', [T.bank]],
  ['new 7: suggestions without a number', FB, 'offered(data?.suggestions)', '(data?.suggestions ?? []).map(mapFoodItem)', [T.bank]],
  ['new 8: the box has no room over it without Quick add', FS, '(searchingNow || !onEnterManualMode) && styles.searchBarAlone', 'searchingNow && styles.searchBarAlone', [T.parts]],
  ['new 8: Quick add is named where it does not stand', FS, "quickAddIt ? 'Check the connection, or tap Quick add to save this food now.' : 'Check your connection.'", "'Check the connection, or tap Quick add to save this food now.'", [T.parts]],
  ['CURE grocery', GL, "{item.quantity} {item.unit || 'unit'}", "{item.quantity === 1 && /^\\d/.test(item.unit ?? '') ? item.unit : `${item.quantity} ${item.unit || 'unit'}`}", [T.mine, T.grocery]],
  ['CURE stale', FB, 'searchResults: mergeWithLoggedMatches(own.searchResults, rows),', 'searchResults: mergeWithLoggedMatches(own.searchResults.map((f) => { const now = f.id ? rows.find((r) => r.id === f.id) : undefined; return now ? { ...now, last_quantity: f.last_quantity, last_unit: f.last_unit, from_log: true } : f; }), rows),', [T.stale, T.bank, T.bank2]],
];
afterEach(() => Object.entries(whole).forEach(([f, s]) => writeFileSync(f, s)));
it.each(B)('%s', (name, file, from, to, specs) => {
  if (from) { expect(whole[file].split(from).length).toBe(2); writeFileSync(file, whole[file].split(from).join(to)); }
  const env = { ...process.env }; delete env.JEST_WORKER_ID;
  const run = spawnSync('npx', ['jest', '--ci', '--maxWorkers=3', ...specs], { encoding: 'utf8', env, maxBuffer: 1 << 28 });
  const out = `${run.stdout}${run.stderr}`;
  const red = [...new Set(out.split('\n').filter((l) => /^\s+● (?!Console)/.test(l)).map((l) => l.trim().slice(0, 170)))];
  process.stderr.write(`\nBREAK ${name} | ${/Tests:.*/.exec(out)?.[0] ?? 'no count'} | ${red.slice(0, 2).join(' || ')} ${/300 meals of.*ms/.exec(out)?.[0] ?? ''}\n`);
  expect(out).not.toMatch(/Test suite failed to run|worker process was terminated|heap out of memory/);
});
