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
  ['fault 1: the box slides away', FS, 'if (place.current.at > 0) list.current?.scrollToOffset({ offset: 0, animated: false });', '', [T.reach]],
  ['fault 1: only when a search begins', FS, 'if (place.current.at > 0)', 'if (searchingNow && place.current.at > 0)', [T.reach]],
  ['fault 2: a size is a count', TY, '(size || (what', '((what', [T.quick]],
  ['fault 2: a share is a count', TY, " || (what === 'slice' && at > 0 && number < 1)", '', [T.quick]],
  ['fault 2: ounces of slices are a size', TY, ' && !/s$/i.test(words[1])', '', [T.quick]],
  ['fault 2: a share of a piece too', TY, "(what === 'slice' && at > 0", '(at > 0', [T.quick]],
  ['fault 3: a food that waits is nothing', BR, 'whole && !waiting;', 'whole;', [T.week]],
  ['fault 4: the older read speaks', BR, 'if (read < reads.current.shown) return false;', '', [T.week]],
  ['N2: one food twice', QL, 'if (matches.some((m) => nameOf(m) === nameOf(food) && (notStored(m) || notStored(food)))) continue;', '', [T.quick]],
  ['N2: two stored foods are one', QL, ' && (notStored(m) || notStored(food))', '', [T.quick]],
  ['1: the last amount is kept', MF, "'from_open_food_facts',", "'from_open_food_facts', 'last_quantity', 'image_url',", [T.meal]],
  ['1: the cup weight is lost', MF, "'cup_grams', ", '', [T.meal]],
  ['1: the category is lost', MF, "'food_category', ", '', [T.meal]],
  ['1: the basis is lost', MF, "'nutrient_basis', ", '', [T.meal]],
  ['1: empty fields are kept', MF, 'isThere(food[key])', '(food[key] !== undefined)', [T.meal]],
  ['1: grams of every unit', MF, "unit === 'g' ?", 'quantity ?', [T.meal]],
  ['1: no name', MF, "food.name.trim() || (food.brand ?? '').trim()", 'food.name', [T.meal]],
  ['2: not rounded', MF, '[key, Math.round(n)]', '[key, n]', [T.meal]],
  ['2: unknown is 0', MF, '.filter(([, n]) => isNumber(n)).map(([key, n]) => [key, Math.round(n)])', '.map(([key, n]) => [key, Math.round(n) || 0])', [T.meal]],
  ['2: a line without a number is skipped', MF, 'isNumber(line.fats_g)) return null;', 'isNumber(line.fats_g)) continue;', [T.meal]],
  ['2: fat is not asked for', MF, ' || !isNumber(line.fats_g)', '', [T.meal]],
  ['2: no foods are 0 kcal', MF, 'lines?.length ? sum : null', 'sum', [T.meal]],
  ['3: words nobody weighed', MF, '(perServing || (food.serving_size_grams ?? 0) > 0)', '(perServing || true)', [T.meal]],
  ['3: 2 x 28g', MF, ' && !(grams != null && ONLY_GRAMS.test(words))', '', [T.meal]],
  ['3: always counted', MF, 'Math.round(quantity * 100) === 100 ? words', 'quantity === 0 ? words', [T.meal]],
  ['3: 1 serving for 100 g', MF, 'return perServing && (grams == null || !words)', 'return (perServing || !words) && (grams != null || !words)', [T.meal]],
  ['4: the whole name', MF, "name.split(',')[0].trim()", 'name.trim()', [T.meal]],
  ['4: 130 letters', MF, 'const NAME_LETTERS = 120', 'const NAME_LETTERS = 130', [T.meal]],
  ['4: 119 letters', MF, 'const NAME_LETTERS = 120', 'const NAME_LETTERS = 119', [T.meal]],
  ['4: every name small', MF, '/^[A-Z][^A-Z]*$/.test(name)', '/./.test(name)', [T.meal]],
  ['4: named twice', MF, 'if (kept.some((k) => k.toLowerCase() === word.toLowerCase())) continue;', '', [T.meal]],
  ['5: the order of the server', MF, '(a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0)', '0', [T.meal]],
  ['5: the first line of a meal is the last amount', MF, '[...meal.items].reverse()', 'meal.items', [T.meal]],
  ['5: lines are counted, not meals', MF, 'if (row.last !== meal) row.meals += 1;', 'row.meals += 1;', [T.meal]],
  ['5: frequent as recent', MF, '.sort((a, b) => b.meals - a.meals)', '', [T.meal]],
  ['5: another id is another food', MF, 'food.id ? [food.id, alike]', 'food.id ? [food.id]', [T.meal]],
  ['5: other numbers are another food', MF, 'food.id ? [food.id, alike]', 'food.id ? [alike]', [T.meal]],
  ['5: an amount the page does not offer', MF, ' && unitOptionsFor(food).includes(unit)', '', [T.meal]],
  ['5: numbers as text', MF, '!isNumber(calories) || ', '', [T.meal]],
  ['5: keys in another order are a change', MF, 'JSON.stringify(before ?? [], inOrder) === JSON.stringify(after, inOrder)', 'JSON.stringify(before ?? []) === JSON.stringify(after)', [T.meal]],
  ['5: null and [] are a change', MF, 'before ?? []', 'before', [T.meal]],
  ['5: nothing sent when the last is gone', MF, '? undefined : [...after]', '|| after.length === 0 ? undefined : [...after]', [T.meal]],
  ['6: the last portion before the count', FP, 'if (servings != null) return', 'if (servings != null && !food.last_unit) return', [T.first]],
  ['6: any last unit', FP, ' && allowed.includes(food.last_unit)', '', [T.first]],
  ['6: a typed 0', FP, 'parsedQuantity && parsedQuantity > 0 ? parsedQuantity : null', 'parsedQuantity', [T.first]],
  ['6: LogScreen forgets what was typed', LS, 'firstPortion(food, parsedQuantity, parsedUnit)', 'firstPortion(food, null, null)', [T.bank, T.week]],
  ['7: 500 ms', FB, '}, 600);', '}, 500);', [T.bank]],
  ['7: from 1 letter', FB, 'query.length < 2', 'query.length < 1', [T.bank]],
  ['7: offline is not said', FB, 'if (!online) {', 'if (!online && !query) {', [T.bank]],
  ['7: an old answer lands', FB, 'if (request === asked.current) setFound(next);', 'setFound(next);', [T.bank]],
  ['7: the own foods wait for the answer', FB, 'setFound({ ...own, searching: true });', 'setFound({ ...NOTHING, searching: true });', [T.bank]],
  ['7: a food without a number is offered', FB, '.filter(hasNumbers)', '', [T.bank]],
  ['7: Did you mean beside own foods', FB, 'rows.length === 0 && own.searchResults.length === 0 ?', 'rows.length > 0 ?', [T.bank]],
  ['7: no corrected words', FB, '(typeof data?.corrected_query', '(typeof data?.corrected', [T.bank]],
  ['7: the unit as written', FB, 'data.parsed_unit.toLowerCase()', 'data.parsed_unit', [T.bank]],
  ['7: the typed amount is lost', FB, 'firstPortion(food, quantity, unit)', 'firstPortion(food, null, null)', [T.bank]],
  ['7: a left page still asks', FB, 'clearTimeout(wait.current); }, []);', '}, []);', [T.bank]],
  ['7: the slow words at once', FB, 'setSlow(true), 3000)', 'setSlow(true), 1000)', [T.bank]],
  ['7: a failure is not said', FB, 'let next: Found = { ...own, searchError: FAILED };', 'let next: Found = own;', [T.bank]],
  ['7: Try again asks nothing', FB, 'onRetrySearch: () => search(searchQuery)', "onRetrySearch: () => search('')", [T.bank]],
  ['7: the 50 rows', FB, 'foodApi.search(query, 50)', 'foodApi.search(query, 20)', [T.bank]],
  ['8: the empty title', FS, 'emptyWords?.title ?? ', '', [T.parts]],
  ['8: the empty line', FS, 'emptyWords?.line ?? ', '', [T.parts]],
  ['8: the tools stay', FS, '!searchingNow && onEnterManualMode ?', '!searchingNow ?', [T.parts]],
  ['8: the tools are gone for all', FS, '!searchingNow && onEnterManualMode ?', '!searchingNow && !onEnterManualMode ?', [T.parts]],
  ['8: the way under the results stays', FS, '!quickAddIt || !searchingNow', '!searchingNow', [T.parts]],
  ['8: the credit goes with Quick add', FS, 'offRows ? <OpenFoodFactsCredit />', 'offRows && quickAddIt ? <OpenFoodFactsCredit />', [T.parts]],
  ['8: the rows under the button', QP, '        {under}\n', '', [T.parts]],
  ['8: the rows after Cancel', QP, '        )}\n      </ScrollView>', '        )}{under}\n      </ScrollView>', [T.parts]],
  ['8: the word on the form', MA, 'label={confirmLabel}', 'label="Log food"', [T.parts]],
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
