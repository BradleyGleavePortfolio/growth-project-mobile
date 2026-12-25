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
const N2NUM: Edit = [`${L}quickLog.ts`, 'if (matches.some((m) => nameOf(m) === nameOf(food) && (notStored(m) || notStored(food)))) continue;', 'if (matches.some((m) => nameOf(m) === nameOf(food) && m.calories === food.calories && (notStored(m) || notStored(food)))) continue;'];
const ALL = 'ls1241|useFoodBank|LogScreen|FoodSearch|foodParts|useFoodBrowse|log/__tests__/|coach/meals';
const KEY: Edit = [`${L}quickLog.ts`, 'const key = food.id || normalise(food.name);', 'const key = food.id || nameOf(food);'];
const CASES: [string, Edit[], string][] = [
  ['nothing undone', [], 'ls1241'],
  ['N2 undone', [N2], 'ls1241'],
  ['CURE numbers in nameOf, the key, the grams', [NUMBERS, KEY, PORTION], ALL],
];
void N2NUM;
void [THEIRS, PAGES, MINE, T, C];
it('breaks', () => {
  for (const [name, edits, specs] of CASES) {
    const old = new Map(edits.map(([f]) => [f, readFileSync(f, 'utf8')]));
    for (const [f, a, b] of edits) { const now = readFileSync(f, 'utf8'); if (now.split(a).length !== 2) throw new Error(`${name}: not found once in ${f}`); writeFileSync(f, now.replace(a, () => b)); }
    let text = '';
    const args = ['jest', '--ci', '--testPathIgnorePatterns', 'zz1241', '/node_modules/', '--testPathPattern', specs];
    try { text = execFileSync('npx', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1e9, env: { ...process.env, JEST_WORKER_ID: undefined } as never }); } catch (e) { const x = e as { stdout: string; stderr: string }; text = `${x.stdout}\n${x.stderr}`; }
    for (const [f, t] of old) writeFileSync(f, t);
    const clean = text.replace(/\u001b\[[0-9;]*m/g, '');
    const red = [...new Set(clean.split('\n').filter((l) => /^\s+● /.test(l)).map((l) => l.trim()))];
    process.stdout.write(`BREAK ${name}: ${(/Tests:.*/.exec(clean) ?? ['no tests line: ' + clean.slice(-600)])[0]} | ${red.length} red\n${red.slice(0, 14).map((r) => `BREAK    ${r}\n`).join('')}`);
  }
}, 1300000);
