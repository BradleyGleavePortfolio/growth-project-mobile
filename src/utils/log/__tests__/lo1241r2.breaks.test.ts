/** LO lens round 2: my two files with nothing undone, then one part undone at a time over the tests of the change. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';

const Q = 'src/utils/log/quickLog.ts'; const M = 'src/utils/log/mealFoods.ts'; const B = 'src/screens/coach/meals/useFoodBank.ts'; const V = 'src/components/log/FoodSearchView.tsx';
const MINE = ['src/utils/log/__tests__/lo1241r2.list.test.tsx', 'src/screens/client/__tests__/lo1241r2.log.test.tsx'];
const THEIRS = ['src/utils/log/__tests__/quickLog.test.ts', 'src/utils/log/__tests__/mealFoods.test.ts', 'src/utils/log/__tests__/mealFoods.typedIn.lo1241.test.ts', 'src/utils/log/__tests__/ls1241.client.test.ts', 'src/utils/log/__tests__/ls1241.unweighed.test.ts',
  'src/screens/coach/meals/__tests__/ls1241.bank.test.tsx', 'src/screens/coach/meals/__tests__/useFoodBank.stale.lo1241.test.tsx', 'src/screens/coach/meals/__tests__/useFoodBank.test.tsx', 'src/components/log/__tests__/foodParts.mealFoodsBase.test.tsx'];
const say = (text: string) => process.stdout.write(`${text}\n`);
const run = (files: string[]) => {
  const { stdout, stderr, status } = spawnSync('npx', ['jest', '--ci', ...files], { encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, FORCE_COLOR: '0' } });
  return { text: `${stdout}\n${stderr}`, green: status === 0 };
};
const BREAKS: [string, string, string, string][] = [
  ['D1 the numbers out of the name', Q, "[wordsOf(f), f.calories, f.protein, f.carbs, f.fat].join('|')", 'wordsOf(f)'],
  ['D1 the key is the name again', Q, 'food.id || nameOf(food)', 'food.id || normalise(food.name)'],
  ['D1 one food under two ids stands twice', Q, '(notStored(m) || notStored(food))', 'false'],
  ['D1 two stored foods with the same numbers are one', Q, '(notStored(m) || notStored(food))', 'true'],
  ['D1 the count asks for the numbers', Q, 'wordsOf(c) === wordsOf(f)', 'nameOf(c) === nameOf(f)'],
  ['stop at six', Q, 'matches.length === 5', 'matches.length === 6'],
  ['no stop', Q, 'if (matches.length === 5) return matches;', ''],
  ['D2 the old numbers stay', B, 'asNow(own.searchResults, rows)', 'own.searchResults'],
  ['D2 the last amount goes', B, '? { last_quantity, last_unit } : {}', '? {} : {}'],
  ['D2 the unit is not asked', B, 'last_unit && unitOptionsFor(row).includes(last_unit)', 'last_unit'],
  ['D2 the row is looked for by its name', B, 'rows.find((r) => r.id === food.id)', 'rows.find((r) => r.name === food.name)'],
  ['D2 the mark of an own food goes', B, 'from_log: true, ', ''],
  ['D3 the weight 0 counts', M, 'perServing ? food.serving_size_grams || undefined : food.serving_size_grams ?? 100', 'food.serving_size_grams ?? (perServing ? undefined : 100)'],
  ['D4 grams with all decimals', M, '{ grams: Math.round(quantity * 100) / 100 }', '{ grams: quantity }'],
  ['D4 the second clearTimeout', B, 'const request = ++asked.current;\n    clearTimeout(wait.current);', 'const request = ++asked.current;'],
  ['D4 no room over the box', V, '(searchingNow || !onEnterManualMode) && styles.searchBarAlone', 'searchingNow && styles.searchBarAlone'],
];

it('runs', () => {
  const mine = run(MINE);
  say(mine.text);
  const base = run(THEIRS);
  say(`BASE ${base.green ? 'green' : 'RED'} ${/Tests: .*/.exec(base.text)?.[0]}`);
  const out: string[] = [];
  for (const [name, file, from, to] of BREAKS) {
    const before = readFileSync(file, 'utf8');
    if (before.split(from).length !== 2) { out.push(`Tests: BREAK ${name}: NOT PLACED`); say(out[out.length - 1]); continue; }
    writeFileSync(file, before.replace(from, () => to));
    try {
      const { text, green } = run(THEIRS);
      const red = [...new Set(text.split('\n').filter((l) => /^\s+● /.test(l)).map((l) => l.trim()))];
      out.push(`Tests: BREAK ${name}: ${green ? 'STAYS GREEN' : `red (${red.length}) ${red.slice(0, 3).join(' / ').slice(0, 260)}`}`);
      say(out[out.length - 1]);
    } finally { writeFileSync(file, before); }
  }
  expect([mine.green, base.green, out.filter((l) => /STAYS GREEN|NOT PLACED/.test(l))]).toEqual([true, true, []]);
}, 1500000);
