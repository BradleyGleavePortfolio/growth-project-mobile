import { execFileSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
const L = 'src/utils/log/'; const T = `${L}__tests__/`; const C = 'src/components/log/';
const MINE = [`${T}ls1241.attack.test.ts`, 'src/screens/coach/meals/__tests__/ls1241.bank.test.tsx'];
const THEIRS = [`${T}quickLog.test.ts`, `${T}mealFoods.test.ts`, `${T}firstPortion.test.ts`, 'src/screens/coach/meals/__tests__/useFoodBank.test.tsx', `${C}__tests__/foodParts.mealFoodsBase.test.tsx`];
const PAGES = [`${C}__tests__/FoodSearchView.reach.test.tsx`, 'src/screens/client/__tests__/LogScreen.foodPagesWeekOne.test.tsx'];
type Edit = [string, string, string];
const NUMBERS: Edit = [`${L}quickLog.ts`, "const nameOf = (f: SearchResult) => `${normalise(f.name)}|${normalise(f.brand ?? '')}`;", "const nameOf = (f: SearchResult) => [normalise(f.name), normalise(f.brand ?? ''), f.calories, f.protein, f.carbs, f.fat].join('|');"];
const PORTION: Edit = [`${L}mealFoods.ts`, 'const grams = food.serving_size_grams ?? (perServing ? undefined : 100);', 'const grams = perServing ? food.serving_size_grams || undefined : food.serving_size_grams ?? 100;'];
const N2: Edit = [`${L}quickLog.ts`, '      if (matches.some((m) => nameOf(m) === nameOf(food) && (notStored(m) || notStored(food)))) continue;\n', ''];
const CASES: [string, Edit[], string[]][] = [
  ['nothing undone', [], [...MINE, ...THEIRS]],
  ['N2 undone, as main', [N2], [...MINE, `${T}quickLog.test.ts`]],
  ['CURE of B1 and C2', [NUMBERS, PORTION], [...MINE, ...THEIRS, ...PAGES, '--testPathPattern', 'ls1241|useFoodBank|LogScreen|FoodSearch|foodParts|useFoodBrowse|utils/log/__tests__/(quickLog|mealFoods|firstPortion)']],
  ['an old answer lands', [['src/screens/coach/meals/useFoodBank.ts', 'if (request === asked.current) setFound(next);', 'setFound(next);']], THEIRS],
  ['keys in another order count', [[`${L}mealFoods.ts`, 'JSON.stringify(before ?? [], inOrder) === JSON.stringify(after, inOrder)', 'JSON.stringify(before ?? []) === JSON.stringify(after)']], THEIRS],
  ['an unknown number is a 0', [[`${L}mealFoods.ts`, '!isNumber(line.fats_g)) return null;', 'false) return null;']], THEIRS],
  ['credit line only with Quick add', [[`${C}FoodSearchView.tsx`, '{offRows ? <OpenFoodFactsCredit /> : null}', '{offRows && onEnterManualMode ? <OpenFoodFactsCredit /> : null}']], THEIRS],
  ['the box slides away', [[`${C}FoodSearchView.tsx`, 'if (place.current.at > 0) list.current?.scrollToOffset({ offset: 0, animated: false });', '']], PAGES],
  ['the older read speaks', [['src/hooks/useFoodBrowse.ts', 'if (read < reads.current.shown) return false; // a newer read has already answered', '']], PAGES],
  ['a size is a count', [[`${L}types.ts`, '(size || (what === \'slice\' && at > 0 && number < 1)) ? 1 : number', 'false ? 1 : number']], [`${T}quickLog.test.ts`, `${T}firstPortion.test.ts`]],
];
it('breaks', () => {
  for (const [name, edits, specs] of CASES) {
    const old = new Map(edits.map(([f]) => [f, readFileSync(f, 'utf8')]));
    for (const [f, a, b] of edits) { const now = readFileSync(f, 'utf8'); if (now.split(a).length !== 2) throw new Error(`${name}: not found once in ${f}`); writeFileSync(f, now.replace(a, () => b)); }
    let text = '';
    const args = specs.includes('--testPathPattern') ? ['jest', '--ci', '--testPathPatterns', specs[specs.length - 1]] : ['jest', '--ci', ...specs];
    try { text = execFileSync('npx', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1e9, env: { ...process.env, JEST_WORKER_ID: undefined } as never }); } catch (e) { const x = e as { stdout: string; stderr: string }; text = `${x.stdout}\n${x.stderr}`; }
    for (const [f, t] of old) writeFileSync(f, t);
    const clean = text.replace(/\u001b\[[0-9;]*m/g, '');
    const red = [...new Set(clean.split('\n').filter((l) => /^\s+● /.test(l)).map((l) => l.trim()))];
    process.stdout.write(`BREAK ${name}: ${(/Tests:.*/.exec(clean) ?? ['no tests line: ' + clean.slice(-600)])[0]} | ${red.length} red\n${red.slice(0, 14).map((r) => `BREAK    ${r}\n`).join('')}`);
  }
}, 1300000);
