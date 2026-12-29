/**
 * GROCERY-PAGE-M, points 1 and 2: what stands beside a food. The table is the rule: what is added, what stands side by side, and
 * what a person typed, which nobody touches. The 92 recipes are the server's own (prisma/data/library-recipes.json at b4eba90a),
 * each line with the food the server's table names for it.
 */
import { groceryOf, type PageRecipe } from '../../recipePage';
import { readLine, readRow, sumWords, typedWords } from '../amounts';
import { nameKey } from '../shopGroups';
import library from './library92.json';

const LINES = library.flatMap((r) => r.lines.map((line, i) => ({ line, food: r.foods[i], recipe: r.id })));
/** The words beside one food that stands in these recipe lines. */
const together = (...lines: string[]) => sumWords(lines.map((line) => readLine(line)));
/** The same for rows the server has already read into parts. */
const rows = (...parts: [number, string | null][]) => sumWords(parts.map(([quantity, unit]) => readRow({ name: 'onion', quantity, unit })));

describe('a line of a recipe, read on the phone', () => {
  it('finds the food of all 787 lines as the server names it', () => {
    expect(LINES).toHaveLength(787);
    expect(LINES.filter(({ line, food }) => readLine(line).name !== food)).toEqual([]);
  });

  it('gives every line an amount, only cooking spray has none, and never says "unit"', () => {
    const none = LINES.filter(({ line }) => sumWords([readLine(line)]) === null).map(({ food }) => food);
    expect([...new Set(none)]).toEqual(['cooking spray']);
    expect(LINES.map(({ line }) => sumWords([readLine(line)])).filter((words) => /unit|undefined|NaN|null/.test(words ?? ''))).toEqual([]);
  });

  it('leaves a line it cannot read whole, with no amount', () => {
    for (const raw of ['1-2 cups rice', '1 cup plus 2 tbsp milk', '1 1/2-inch piece ginger', '2x eggs', '1,5 l water', '1 cup']) {
      expect(readLine(raw)).toEqual({ name: raw, amount: null });
    }
    expect(readLine('Salt to taste')).toEqual({ name: 'Salt to taste', amount: null });
  });
});

describe('one food, one amount', () => {
  it.each([
    // Teaspoons, tablespoons and cups are one measure.
    [['1 cup milk', '1 cup milk'], '2 cups'],
    [['1 cup milk', '2 tbsp milk'], '1 cup and 2 tbsp'],
    [['1/2 cup milk', '3/4 cup milk'], '1 1/4 cups'],
    [['1/3 cup milk', '1/3 cup milk', '1/3 cup milk'], '1 cup'],
    [['1 tbsp oil', '2 tsp oil', '2 tbsp oil'], '3 tbsp and 2 tsp'],
    [['1 tsp oil', '2 tsp oil'], '1 tbsp'],
    [['1 1/2 tsp oil', '1 tbsp oil'], '1 1/2 tbsp'],
    [['4 tbsp oil', '4 tbsp oil'], '1/2 cup'],
    [['1 cup oil', '1 tbsp oil', '1 tsp oil'], '1 cup, 1 tbsp and 1 tsp'],
    [['1/4 tsp cumin', '1/8 tsp cumin'], '3/8 tsp'],
    // Ounces and pounds are one measure.
    [['1 lb beef', '1/2 lb beef'], '1 1/2 lb'],
    [['1/4 lb beef', '1/2 lb beef'], '3/4 lb'],
    [['12 oz pasta', '8 oz pasta'], '1 1/4 lb'],
    [['1 lb pasta', '3 oz pasta'], '1 lb and 3 oz'],
    [['4 oz ham', '3 oz ham'], '7 oz'],
    // Grams beside ounces: the next whole ounce up, and it says "about".
    [['1 lb beef', '200 g beef'], 'about 1 1/2 lb'],
    [['200 g beef', '300 g beef'], '500 g'],
    [['600 g beef', '1 kg beef'], '1.6 kg'],
    [['250 ml broth', '1 l broth'], '1.25 l'],
    // What is counted is bought whole.
    [['1/2 onion', '1 onion'], '2'],
    [['1/2 onion', '1/2 onion'], '1'],
    [['2 eggs', '1 egg', '12 eggs'], '15'],
    [['2 cloves garlic', '1 clove garlic'], '3 cloves'],
    [['1/2 bunch parsley'], '1 bunch'],
    [['1 can corn, 15 oz', '1 can corn, 15 oz, drained'], '2 cans (15 oz)'],
    // A 28 oz can is not a 14.5 oz can.
    [['1 can tomatoes, 28 oz', '2 cans tomatoes, 14.5 oz each'], '1 can (28 oz) and 2 cans (14.5 oz)'],
    [['6 corn tortillas, 6-inch', '8 corn tortillas, 6-inch'], '14 (6-inch)'],
    // What cannot be added stands side by side.
    [['2 onions', '200 g onion'], '2, and 200 g'],
    [['1/2 onion', '1 1/2 cups onion'], '1, and 1 1/2 cups'],
    [['1 can broth, 15 oz', '1/2 cup broth'], '1 can (15 oz) and 1/2 cup'],
    [['2 onions', '1 bag onion', '1 cup onion'], '2, 1 bag and 1 cup'],
    // A pinch adds nothing beside an amount.
    [['1 pinch salt', '1/2 tsp salt'], '1/2 tsp'],
    [['1 pinch salt', '1 pinch salt'], '2 pinches'],
    // One line alone keeps the recipe's own words.
    [['4 tbsp salsa'], '4 tbsp'],
    [['3/4 cup broth (180 g)'], '3/4 cup'],
    // A line without an amount adds none.
    [['Salt', '1 tsp salt'], '1 tsp'],
    [['Salt', 'Salt'], null],
  ] as [string[], string | null][])('%j reads %s', (lines, words) => {
    expect(together(...lines)).toBe(words);
    expect(together(...[...lines].reverse())).toBe(words);
  });

  it('adds thirds and eighths the server has rounded to two places', () => {
    expect(rows([0.33, 'cup'], [0.33, 'cup'], [0.33, 'cup'])).toBe('1 cup');
    expect(rows([0.67, 'cup'], [0.33, 'cup'])).toBe('1 cup');
    expect(rows([0.13, 'tsp'], [0.13, 'tsp'])).toBe('1/4 tsp');
    expect(rows([0.33, 'cup'])).toBe('1/3 cup');
  });

  it('never loses or makes up food: over each pair of the 92 recipes the cups, pounds and pieces add up', () => {
    const inTsp = (words: string | null) => [...(words ?? '').matchAll(/([\d/ ]+?) (tsp|tbsp|cups?)\b/g)]
      .reduce((sum, [, n, unit]) => sum + n.trim().split(' ').reduce((a, x) => a + (x.includes('/') ? +x.split('/')[0] / +x.split('/')[1] : +x), 0) * ({ tsp: 1, tbsp: 3 }[unit] ?? 48), 0);
    const spoons = LINES.filter(({ line }) => inTsp(sumWords([readLine(line)])) > 0);
    const wrong: string[] = [];
    for (const a of spoons) for (const b of spoons) {
      if (a.food !== b.food || a.line > b.line) continue;
      if (Math.abs(inTsp(together(a.line, b.line)) - inTsp(together(a.line)) - inTsp(together(b.line))) > 1e-6) wrong.push(`${a.line} + ${b.line} = ${together(a.line, b.line)}`);
    }
    expect(spoons.length).toBeGreaterThan(400);
    expect(wrong).toEqual([]);
  });
});

describe('a row as the list keeps it', () => {
  it('reads the same food from a line kept whole and from one the server took apart', () => {
    const whole = readRow({ name: '1 can diced tomatoes (411 g), 14.5 oz, no salt added', quantity: 1, unit: null });
    const parts = readRow({ name: 'diced tomatoes, 14.5 oz', quantity: 1, unit: 'can' });
    expect([whole.name, parts.name]).toEqual(['diced tomatoes', 'diced tomatoes']);
    expect(sumWords([whole])).toBe('1 can (14.5 oz)');
    expect(sumWords([whole, parts])).toBe('2 cans (14.5 oz)');
    expect(readRow({ name: 'salmon fillets, 4 oz', quantity: 2, unit: null }).name).toBe('salmon fillets');
  });

  // [the line, its parts as GET /recipes/:id sends them, what the list says]
  it.each([
    ['1 1/2 cups onion (240 g), diced', { name: 'onion', quantity: 1.5, unit: 'cup' }, 'onion', '1 1/2 cups'],
    ['1/3 cup rice (62 g)', { name: 'rice', quantity: 1 / 3, unit: 'cup' }, 'rice', '1/3 cup'],
    ['1/8 tsp salt', { name: 'salt', quantity: 0.125, unit: 'tsp' }, 'salt', '1/8 tsp'],
    ['1 can black beans (425 g), 15 oz, rinsed', { name: 'black beans', quantity: 1, unit: 'can', size: '15 oz' }, 'black beans', '1 can (15 oz)'],
    ['2 salmon fillets (227 g), 4 oz each', { name: 'salmon fillets', quantity: 2, unit: '', size: '4 oz' }, 'salmon fillets', '2 (4 oz)'],
    ['12 eggs', { name: 'eggs', quantity: 12, unit: '' }, 'eggs', '12'],
    ['1 lemon', { name: 'lemon', quantity: 1, unit: '' }, 'lemon', '1'],
  ])('%s: the same food and amount by the recipe\'s own page as by the prep guide, and twice as much for both', (line, parts, food, words) => {
    const page = { id: 'r', ingredients: [line], ingredient_lines: [parts] } as unknown as PageRecipe;
    const [sent] = groceryOf(page);
    const byPage = readRow({ quantity: 1, ...sent });
    expect([byPage.name, readLine(line).name]).toEqual([food, food]);
    expect([sumWords([byPage]), sumWords([readLine(line)])]).toEqual([words, words]);
    expect(sumWords([byPage, readLine(line)])).toBe(sumWords([readLine(line), readLine(line)]));
  });

  it('reads the amount in words that a plan\'s food brings, stored with the list\'s own 1', () => {
    const plan = (unit: string) => readRow({ name: 'Eggs', quantity: 1, unit });
    expect(['2 lb', '22', '4 cloves', '1 1/2 cups', '6 oz', '\u00BD cup (43 g)', 'About 12 chips', '1 medium'].map((unit) => sumWords([plan(unit)])))
      .toEqual(['2 lb', '22', '4 cloves', '1 1/2 cups', '6 oz', '\u00BD cup (43 g)', 'About 12 chips', '1 medium']);
    expect(sumWords([plan('5 cans of 15 oz')])).toBe('5 cans (15 oz)');
    expect(sumWords([plan('2 lb'), plan('8 oz')])).toBe('2 1/2 lb');
    expect(sumWords([plan('1/2 cup cooked (98 g)'), plan('1 cup cooked (195 g)')])).toBe('1 1/2 cups');
    expect(sumWords([plan('About 12 chips'), plan('2 oz')])).toBe('2 oz and About 12 chips');
  });

  it('one of a food with no unit: a number only for what is sold by the piece, since the list keeps 1 for a line without an amount too', () => {
    const one = (name: string, quantity = 1) => sumWords([readRow({ name, quantity, unit: null })]);
    expect(['lemon', 'Egg', 'zucchini'].map((name) => one(name))).toEqual(['1', '1', '1']);
    expect(['Wasabi', 'salt', 'Olive oil', 'Eggs', 'fresh spinach'].map((name) => one(name))).toEqual([null, null, null, null, null]);
    expect([one('Wasabi', 2), one('salt', 2), one('bay leaves', 3)]).toEqual(['2', null, '3']);
    // Every food the 92 recipes count by the piece is in that table.
    const counted = LINES.filter(({ line }) => { const { amount } = readLine(line); return amount?.q === 1 && !amount.unit && !amount.size; });
    expect(counted.length).toBeGreaterThan(20);
    expect(counted.filter(({ food }) => one(food) !== '1')).toEqual([]);
  });
});

describe('a row a person typed', () => {
  it.each([
    [2, null, '2'], [12, undefined, '12'], [1, null, null], [0.5, '', '0.5'], [3, 'can', '3 cans'], [1, 'can', '1 can'], [2, 'cup', '2 cups'], [2, 'litres', '2 litres'],
    [320, 'g', '320 g'], [2, 'rolls', '2 rolls'], [1, 'kg tub', '1 kg tub'], [1, '6 oz', '6 oz'], [2, '6 oz', '2 6 oz'], [1, '\u00BD cup (43 g)', '\u00BD cup (43 g)'],
    [1, 'About 12 chips', 'About 12 chips'], [2, '\u00BD cup', '2 \u00BD cup'],
  ] as [number, string | null | undefined, string | null][])('%s and %s reads %s', (quantity, unit, words) => {
    expect(typedWords(quantity, unit)).toBe(words);
  });
});

it('one food under two names, one and many, in all 92 recipes: these pairs and no other', () => {
  const byKey = new Map<string, Set<string>>();
  for (const { food } of LINES) byKey.set(nameKey(food), (byKey.get(nameKey(food)) ?? new Set()).add(food));
  const pairs = [...byKey.values()].filter((names) => names.size > 1).map((names) => [...names].sort().join(' = ')).sort();
  expect(pairs).toEqual(['avocado = avocados', 'banana = bananas', 'bell pepper = bell peppers', 'carrot = carrots', 'cucumber = cucumbers', 'egg = eggs',
    'potato = potatoes', 'salmon fillet = salmon fillets', 'tomato = tomatoes', 'whole wheat pita = whole wheat pitas', 'whole wheat tortilla = whole wheat tortillas']);
});
