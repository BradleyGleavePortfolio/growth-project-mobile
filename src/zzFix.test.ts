/** Breaks of the fix round, never merged. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
jest.setTimeout(1400000);
const Q = 'src/utils/log/quickLog.ts', M = 'src/utils/log/mealFoods.ts', B = 'src/screens/coach/meals/useFoodBank.ts', V = 'src/components/log/FoodSearchView.tsx';
const L = 'src/utils/log/__tests__/', C = 'src/screens/coach/meals/__tests__/';
const SEARCH = [`${L}quickLog.test.ts`, `${L}ls1241.client.test.ts`, `${C}ls1241.bank.test.tsx`, `${C}useFoodBank.test.tsx`, `${C}useFoodBank.stale.lo1241.test.tsx`];
const LINE = [`${L}mealFoods.test.ts`, `${L}ls1241.unweighed.test.ts`, `${L}mealFoods.typedIn.lo1241.test.ts`];
const PARTS = ['src/components/log/__tests__/foodParts.mealFoodsBase.test.tsx'];
const whole = Object.fromEntries([Q, M, B, V].map((f) => [f, readFileSync(f, 'utf8')]));
const NUM = '[wordsOf(f), f.calories, f.protein, f.carbs, f.fat]';
const CASES: Array<[string, string, string, string, string[]]> = [
  ['0 nothing undone', Q, '', '', [...SEARCH, ...LINE, ...PARTS]],
  ['1a the numbers are out of the name', Q, NUM, '[wordsOf(f)]', SEARCH],
  ['1b without calories', Q, NUM, '[wordsOf(f), f.protein, f.carbs, f.fat]', SEARCH],
  ['1c without protein', Q, NUM, '[wordsOf(f), f.calories, f.carbs, f.fat]', SEARCH],
  ['1d without carbs', Q, NUM, '[wordsOf(f), f.calories, f.protein, f.fat]', SEARCH],
  ['1e without fat', Q, NUM, '[wordsOf(f), f.calories, f.protein, f.carbs]', SEARCH],
  ['1f the key is the name again', Q, 'food.id || nameOf(food)', 'food.id || normalise(food.name)', SEARCH],
  ['1g the count asks for the numbers too', Q, 'wordsOf(c) === wordsOf(f)', 'nameOf(c) === nameOf(f)', SEARCH],
  ['1h one food under two ids stands twice', Q, '(notStored(m) || notStored(food))', 'false', SEARCH],
  ['2a the own food keeps its old numbers', B, 'asNow(own.searchResults, rows)', 'own.searchResults', SEARCH],
  ['2b its last amount goes', B, '? { last_quantity, last_unit } : {}', '? {} : {}', SEARCH],
  ['2c an amount in a unit that is gone stays', B, 'last_unit && unitOptionsFor(row).includes(last_unit)', 'last_unit', SEARCH],
  ['2d a food without an id takes a row without one', B, 'food.id ? rows.find((r) => r.id === food.id) : undefined', 'rows.find((r) => r.id === food.id)', SEARCH],
  ['2e it is no own food any more', B, 'from_log: true, ', '', SEARCH],
  ['3a a weight of 0 is a weight', M, 'food.serving_size_grams || undefined', 'food.serving_size_grams ?? undefined', LINE],
  ['3b a weight of 0 per 100 g is none', M, 'food.serving_size_grams ?? 100;', 'food.serving_size_grams || 100;', LINE],
  ['4a grams with all their decimals', M, 'grams: Math.round(quantity * 100) / 100', 'grams: quantity', LINE],
  ['4b the wait of the older word goes on', B, 'const request = ++asked.current;\n    clearTimeout(wait.current);', 'const request = ++asked.current;', SEARCH],
  ['4c no room over the box without Quick add', V, '(searchingNow || !onEnterManualMode) && styles.searchBarAlone', 'searchingNow && styles.searchBarAlone', PARTS],
  ['4d no room over the box while searching', V, '(searchingNow || !onEnterManualMode) && styles.searchBarAlone', '!onEnterManualMode && styles.searchBarAlone', PARTS],
];
afterEach(() => Object.entries(whole).forEach(([f, s]) => writeFileSync(f, s)));
it.each(CASES)('%s', (name, file, from, to, specs) => {
  if (from) { expect(whole[file].split(from)).toHaveLength(2); writeFileSync(file, whole[file].split(from).join(to)); }
  const env = { ...process.env }; delete env.JEST_WORKER_ID;
  const run = spawnSync('npx', ['jest', '--ci', '--maxWorkers=3', ...specs], { encoding: 'utf8', env, maxBuffer: 1 << 28 });
  const out = `${run.stdout}${run.stderr}`;
  const red = [...new Set(out.split('\n').filter((l) => /^\s+● (?!Console)/.test(l)).map((l) => l.trim().slice(0, 190)))];
  process.stderr.write(`\nBREAK ${name} | ${/Tests:.*/.exec(out)?.[0] ?? 'no count'}\n${red.map((r) => `BREAK      ${r}\n`).join('')}`);
  expect(out).not.toMatch(/Test suite failed to run|worker process was terminated|heap out of memory/);
  expect(red.length > 0).toBe(!!from);
});
