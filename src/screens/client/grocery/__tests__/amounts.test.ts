/**
 * GROCERY-PAGE-M, points 1 and 2: what stands beside a food. The table is the rule: what is added, what stands side by side, and
 * what a person typed, which nobody touches. The 108 recipes are the server's own (prisma/data/library-recipes.json, 92 at b4eba90a
 * and 16 at 66a2cc9b), each line with the food the server's table names for it.
 */
import { groceryOf, type PageRecipe } from '../../recipePage';
import { readLine, readRow, sumWords, typedWords } from '../amounts';
import { nameKey } from '../shopGroups';
import library16 from './library16.json';
import library92 from './library92.json';

const LINES = [...library92, ...library16].flatMap((r) => r.lines.map((line, i) => ({ line, food: r.foods[i], recipe: r.id })));
/** The words beside one food that stands in these recipe lines. */
const together = (...lines: string[]) => sumWords(lines.map((line) => readLine(line)));
/** The same for rows the server has already read into parts. */
const rows = (...parts: [number, string | null][]) => sumWords(parts.map(([quantity, unit]) => readRow({ name: 'onion', quantity, unit })));

describe('a line of a recipe, read on the phone', () => {
  it('finds the food of all 929 lines as the server names it', () => {
    expect(LINES).toHaveLength(929);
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

  // What the food search and a coach's typing give (utils/log/mealFoods portionWords): [one alone is said as it came, twice the same].
  const plan = (unit: string) => readRow({ name: 'Eggs', quantity: 1, unit }, false);
  it.each([
    ['2 lb', '4 lb'], ['22', '44'], ['4 cloves', '8 cloves'], ['1 1/2 cups', '3 cups'], ['6 oz', '12 oz'], ['1/2 cup (43 g)', '1 cup'], ['1 tbsp (14g)', '2 tbsp'], ['2 x 3/4 cup (170 g)', '3 cups'],
    ['1 oz (about 23 almonds)', '2 oz'], ['2 scoops', '4 scoops'],
    // The size of one piece stays beside it.
    ['1 can (330 ml)', '2 cans (330 ml)'], ['1 container (150 g)', '2 containers (150 g)'], ['1 slice (28g)', '2 slices (28g)'], ['1 large (50g)', '2 large (50g)'], ['2 x 1 large (50g)', '4 large (50g)'],
    ['5 cans of 15 oz', '10 cans (15 oz)'], ['1 medium', '2 medium'], ['1 can, 330 ml', '2 cans (330 ml)'], ['2 x 1 can (330 ml)', '4 cans (330 ml)'],
    // The words behind the amount go with it.
    ['1 cup cooked', '2 cups cooked'], ['1/2 cup dry (40g)', '1 cup dry'], ['4 oz cooked (113g)', '8 oz cooked'], ['1 cup, chopped', '2 cups, chopped'], ['1 cup (cooked)', '2 cups (cooked)'], ['1 cup (cooked) (240 g)', '2 cups (cooked)'], ['1 cup, chopped or diced', '2 cups, chopped or diced'],
    // No word for many of them is known: counted in the words of the meal's own page.
    ['1 scoop (30g)', '2 x 1 scoop (30g)'], ['1.5 x 1 scoop (30g)', '3 x 1 scoop (30g)'], ['1 bottle (500 ml)', '2 x 1 bottle (500 ml)'], ['1 stalk, large (64g)', '2 x 1 stalk, large (64g)'], ['1/2 avocado', '2 x 1/2 avocado'],
    ['1 Shake (11.5 fl oz) (345 ml)', '2 x 1 Shake (11.5 fl oz) (345 ml)'], ['1 waffle, round (4"dia)', '2 x 1 waffle, round (4"dia)'], ['1 slice (1 oz) (4" x 3")', '2 slices (1 oz) (4" x 3")'],
    // The list takes 50 letters of it.
    ['1 chop without refuse (Yield from 1 cooked chop, wi', '2 x 1 chop without refuse (Yield from 1 cooked chop, wi'],
    ['1 fl oz', '2 fl oz'], ['1.2 fl oz', '2.4 fl oz'], ['0.66 cup', '1 1/3 cups'],
    // The weight may be of all three, so it stays with them.
    ['3 slices (84 g)', '2 x 3 slices (84 g)'], ['1/2 can (120 g)', '2 x 1/2 can (120 g)'],
    // A second number, or words that are no amount: nobody can add them.
    ...['1 scoop, 30 g', '2 eggs + 3 whites', '2 cans 30 oz', '1 large or 2 small', '1 large or two small', '1 medium / 120 g', '1 can (5 oz) drained', '\u00BD cup (43 g)', 'About 12 chips', '2 x 1 scoop, 30 g', 'a handful', 'To taste'].map((one) => [one, `${one} and ${one}`]),
  ])('a plan\'s "%s" is said as it came, and twice it is "%s"', (one, twice) => {
    expect([sumWords([plan(one)]), sumWords([plan(one), plan(one)])]).toEqual([one, twice]);
  });

  it.each([
    [['1 can (330 ml)', '1 can (500 ml)'], '1 can (500 ml) and 1 can (330 ml)'], [['1 cup dry', '1 cup cooked'], '1 cup cooked and 1 cup dry'], [['1 cup', '1 cup cooked'], '1 cup and 1 cup cooked'], [['1 cup cooked (198g)', '4 oz cooked (113g)'], '4 oz cooked (113g) and 1 cup cooked (198g)'],
    [['1 large (50g)', '6 tbsp'], '1 large (50g) and 6 tbsp'],
    [['1 large (50g)', '2 x 1 large (50g)'], '3 large (50g)'], [['1 scoop (30g)', '1.5 x 1 scoop (30g)'], '2.5 x 1 scoop (30g)'], [['2 lb', '8 oz'], '2 1/2 lb'], [['About 12 chips', '2 oz'], '2 oz and About 12 chips'],
    [['1/2 cup cooked (98 g)', '1 cup cooked (195 g)'], '1 1/2 cups cooked'], [['1 slice (28g)', '3 slices (84 g)'], '1 slice (28g) and 3 slices (84 g)'], [['1 scoop (30g)', '1 scoop (25g)'], '1 scoop (25g) and 1 scoop (30g)'],
  ])('two of a plan, %j, read "%s", whichever came first', (words, said) => {
    expect([sumWords(words.map(plan)), sumWords([...words].reverse().map(plan))]).toEqual([said, said]);
  });

  it('one line alone says the recipe\'s own words, from its own page too, where the server has read the line', () => {
    expect(rows([6, 'tbsp'])).toBe('6 tbsp');
    expect(rows([16, 'oz'])).toBe('16 oz');
    expect(rows([0.13, 'tsp'])).toBe('1/8 tsp');
    expect(rows([33.33, 'g'])).toBe('33.33 g');
    expect(rows([1, 'can'], [6, 'tbsp'])).toBe('1 can and 6 tbsp');
    expect(rows([6, 'tbsp'], [2, 'tbsp'])).toBe('1/2 cup');
  });

  it('brackets that never close, five thousand of them, are read at once', () => {
    const [words, from] = ['1 cup ' + '(0'.repeat(5000), Date.now()];
    expect(sumWords([plan(words)])).toBe(words);
    expect(Date.now() - from).toBeLessThan(1000);
  });

  it('a plan\'s food without an amount brings none, and its name stands whole', () => {
    for (const name of ['Egg', 'Tuna, 5 oz', '7 grain bread']) expect([name, ...[readRow({ name, quantity: 1, unit: null }, false)].map((food) => [food.name, sumWords([food])])]).toEqual([name, [name, null]]);
  });

  it('one of a food with no unit: a number only for what is sold by the piece, since the list keeps 1 for a line without an amount too', () => {
    const one = (name: string, quantity = 1) => sumWords([readRow({ name, quantity, unit: null })]);
    expect(['lemon', 'Egg', 'zucchini'].map((name) => one(name))).toEqual(['1', '1', '1']);
    expect(['Wasabi', 'salt', 'Olive oil', 'Eggs', 'fresh spinach'].map((name) => one(name))).toEqual([null, null, null, null, null]);
    expect([one('Wasabi', 2), one('salt', 2), one('bay leaves', 3)]).toEqual(['2', null, '3']);
    // Every food the 108 recipes count by the piece is in that table.
    const counted = LINES.filter(({ line }) => { const { amount } = readLine(line); return amount?.q === 1 && !amount.unit && !amount.size; });
    expect(counted.length).toBeGreaterThan(20);
    expect(counted.filter(({ food }) => one(food) !== '1')).toEqual([]);
  });
});

describe('a row a person typed', () => {
  it.each([
    [2, null, '2'], [12, undefined, '12'], [1, null, null], [0.5, '', '0.5'], [3, 'can', '3 cans'], [1, 'can', '1 can'], [2, 'cup', '2 cups'], [2, 'litres', '2 litres'],
    [320, 'g', '320 g'], [2, 'rolls', '2 rolls'], [1, 'kg tub', '1 kg tub'], [1, '6 oz', '6 oz'], [2, '6 oz', '2 6 oz'], [1, '\u00BD cup (43 g)', '\u00BD cup (43 g)'],
    [1, 'About 12 chips', 'About 12 chips'], [2, '\u00BD cup', '2 \u00BD cup'], [0, null, null], [1, '1/4 cup', '1/4 cup'], [1, '3', '3'],
  ] as [number, string | null | undefined, string | null][])('%s and %s reads %s', (quantity, unit, words) => {
    expect(typedWords(quantity, unit)).toBe(words);
  });
});

it('one food under two names, one and many, in all 108 recipes: these pairs and no other', () => {
  const byKey = new Map<string, Set<string>>();
  for (const { food } of LINES) byKey.set(nameKey(food), (byKey.get(nameKey(food)) ?? new Set()).add(food));
  const pairs = [...byKey.values()].filter((names) => names.size > 1).map((names) => [...names].sort().join(' = ')).sort();
  expect(pairs).toEqual(['avocado = avocados', 'banana = bananas', 'bell pepper = bell peppers', 'carrot = carrots', 'cucumber = cucumbers', 'egg = eggs',
    'potato = potatoes', 'salmon fillet = salmon fillets', 'tomato = tomatoes', 'whole wheat pita = whole wheat pitas', 'whole wheat tortilla = whole wheat tortillas']);
});
