/**
 * RECIPES-READY-M, fix round 2. The one rule under every ask to stay away: in a text with "free", "no", "without", a dash, a cross or a
 * picture, each of the nine foods named in it, also by its own name, is asked away, but for the few clear shapes where it is wanted.
 * What is not understood shows nothing. Over the 92 recipes, each with its own list of allergens and its own ingredients.
 */
import library from '../__fixtures__/library92.json';
import { listedAllergens } from '../recipeAllergens';
import { withWords, type LibraryRecipe } from '../recipeLibrary';

const LIBRARY: LibraryRecipe[] = library.map((recipe) => ({ ...recipe, id: recipe.title, library_key: `tgp/${recipe.title}` }));
const titles = (words: string) => withWords(LIBRARY, words).map(({ title }) => title);
const says = (food: RegExp) => (recipe: LibraryRecipe) => food.test([recipe.title, ...listedAllergens(recipe), ...(recipe.ingredients ?? [])].join('\n').toLowerCase());
const FOODS: Record<string, (recipe: LibraryRecipe) => boolean> = {
  peanuts: says(/peanut/), nuts: says(/peanuts|tree nuts/), dairy: says(/dairy/), milk: says(/dairy/), eggs: says(/\beggs?\b/), fish: says(/\bfish\b/), shellfish: says(/shellfish/), soy: says(/\bsoy\b/), sesame: says(/sesame/),
  gluten: says(/gluten/), wheat: says(/gluten/), walnuts: says(/walnut/), almonds: says(/almond/), salmon: says(/salmon/), tuna: says(/tuna/), shrimp: says(/shrimp/), cheese: says(/cheese/), butter: says(/\bbutter\b/),
  yogurt: says(/yogurt/), tofu: says(/tofu/), 'peanut butter': says(/peanut butter/), feta: says(/feta/),
};
const NAMES = Object.keys(FOODS);
const wrong = (words: string, foods: string[]) => withWords(LIBRARY, words).filter((recipe) => foods.some((food) => FOODS[food](recipe))).map(({ title }) => `${words}: ${title}`);

it('each food is in a dish, so that a case can fail', () => {
  expect(NAMES.filter((food) => !LIBRARY.some(FOODS[food]))).toEqual([]);
});

const pairs = NAMES.flatMap((a) => NAMES.filter((b) => b !== a).map((b) => [a, b]));
it.each(['%a, and %b free', '%a, or %b free', '%a, & %b free', '%a, %b free', '%a and %b free', '%a %b free', '%a/%b free', '%a-%b free', '%a - %b free', '%a-%b-free', '%a. %b free', '%a|%b free', 'no %a/%b', 'no %a-%b', 'no %a %b', 'no %a, and %b', 'no: %a %b',
  'no (%a %b)', 'without %a - %b', '%a free, %b', '%a free/%b', '%a free and %b', '%a free & %b', '%a free. %b', 'dinner, no %a or %b', '%a, eggs, and %b free', '%a, %b, no dairy, eggs', 'no \u2018%a\u2019 \u2018%b\u2019', '%a \u2022 %b free', '%a\n%b free', 'sans %a/%b', 'avoid %a, no %b'])(
  '"%s": none with one of the two', (way) => expect(pairs.flatMap(([a, b]) => wrong(way.replace('%a', a).replace('%b', b), [a, b]))).toEqual([]));

/** All that a keyboard has beside letters and digits, and what a phone makes of it. */
const MARKS = [...Array.from({ length: 94 }, (_, i) => String.fromCharCode(33 + i)).filter((sign) => !/[a-z0-9]/i.test(sign)), '\u2013', '\u2014', '\u2026', '\u2022', '\u00b7', '\u201c', '\u2019', '\uff0c', '\uff0f', '\uff08', '\u3001', '\u2192', '\u00d7', '\u2260', '\u200b', '\n',
  '\u{1F6AB}', '\u274c', '\u{1F645}\u{1F3FD}\u200d\u2640\ufe0f', '\u{1F44E}\u{1F3FF}', '->', '=>', '||', '//', '--', ' x ', ' 0 '];
it.each(['no dairy%m%f', 'no dairy %m %f', 'no%m%f', 'no %m%f', '%f%m dairy free', '%f %m dairy free', '%f%mfree', '%f%mno', '%f %m no', 'dairy free %m%f', 'no%m dairy %f', 'without %mdairy%m %m%f%m'])('"%s" with each mark: none with the food', (way) => {
  const plain = /^dairy free $/; // "dairy free - salmon" is on the list below, nothing between them is the clear shape
  expect(MARKS.flatMap((mark) => ['walnuts', 'salmon', 'eggs', 'cheese'].flatMap((food) => {
    const typed = way.split('%m').join(mark).replace('%f', food);
    return plain.test(typed.replace(/\u200b/g, '').replace(food, '')) ? [] : wrong(typed, [food]);
  }))).toEqual([]);
});
it.each(['\u{1F6AB}', '\u274c', '\u2716', '\u00d7', 'x', '\u2260', '~', '\u00ac', '\u2205', '0', 'zero', 'minus', 'avoid', 'allergic to', 'reduced', 'sin', 'on', 'n', '\u2014', '\u2013', '-', '!'])('"%s" before a food or behind it: none with it', (sign) => {
  expect(NAMES.flatMap((food) => [`${sign} ${food}`, `${sign}${/[a-z0]/.test(sign) ? ' ' : ''}${food}`, `dinner ${sign} ${food}`, ...(/^(?:!|on|n|reduced|sin|\W)$/.test(sign) ? [] : [`${food} ${sign}`])]
    .flatMap((typed) => (/^dinner (?:!|on|n) /.test(typed) ? [] : wrong(typed, [food]))))).toEqual([]);
});

it('two hundred mixes at random', () => {
  let seed = 1373;
  const any = <T,>(list: readonly T[]): T => { seed = (seed * 48271) % 2147483647; return list[seed % list.length]; };
  const between = [', ', ', and ', ' and ', ' or ', '/', ' / ', ' - ', '; ', '. ', ' & ', ' + ', ' (', '|', ', no ', '\n', ' \u2014 '];
  const mixes = Array.from({ length: 200 }, () => {
    const foods = Array.from({ length: 2 + (seed % 3) }, () => any(NAMES));
    const list = foods.map((food, i) => (i ? any(between) : '') + any([food, food.toUpperCase(), `"${food}"`, `${food} `])).join('');
    const ask = any(['no %', 'without %', '% free', '%-free', 'free of %', 'w/o %', 'no: %', '(%) free', 'free from %.', 'non %, no dairy', '% \u{1F6AB}', 'avoid %', '% - free']).split('%').join(list);
    return { typed: any(['', '', 'dinner, ', 'quick ', 'High protein ', '* ']) + ask + any(['', '', '.', '!', ' please', ' \u{1F64F}']), foods };
  });
  expect(new Set(mixes.map(({ typed }) => typed)).size).toBeGreaterThan(195);
  expect(mixes.flatMap(({ typed, foods }) => wrong(typed, foods))).toEqual([]);
});

it.each([['dairy free salmon', 'salmon'], ['gluten free salmon salad', 'salmon'], ['dairy-free eggs', 'eggs'], ['salmon, no dairy', 'salmon'], ['salmon no dairy', 'salmon'], ['eggs without dairy', 'eggs'], ['eggs (no dairy)', 'eggs'], ['Salmon \u2014 no dairy', 'salmon'],
  ['gluten free eggs and cheese', 'cheese'], ['gluten free dairy free salmon', 'salmon']])('a clear shape finds the food: "%s"', (typed, food) => {
  expect(withWords(LIBRARY, typed).map(FOODS[food])).toEqual(expect.arrayContaining([true]));
  expect(withWords(LIBRARY, typed).map(FOODS[food])).not.toContain(false);
});
it.each(['dairy free oats, walnuts', 'dairy free breakfast, walnuts', 'dairy free dinner, sesame', 'walnuts - breakfast', 'salmon -', 'no dairy walnts', 'dairy free, slamon', 'salmon and no dairy'])('"%s" is no clear shape: nothing', (typed) => {
  expect(titles(typed)).toEqual([]);
});
it('an "x" beside a food is a cross, also where a dish has a word with it', () => {
  const cake: LibraryRecipe = { id: 'c', title: 'Cake', ingredients: ['1 cup walnuts', '1 tsp xanthan gum'], allergens: ['tree_nuts'] };
  expect([withWords([cake], 'walnuts x'), withWords([cake], 'cake x'), withWords([cake], 'walnuts')]).toEqual([[], [], [cake]]);
});
it('without an ask to stay away nothing changes', () => {
  expect(titles('a salad').length).toBeGreaterThan(0); // a letter alone is a mistyped "no" only beside one of the foods
  for (const [marked, words] of [['salmon!', 'salmon'], ['\u200bsal\u200bmon\ufe0f', 'salmon'], ['(eggs)', 'eggs'], ['eggs, cheese', 'eggs cheese'], ['eggs/cheese', 'eggs cheese'], ['reduced fat cheddar', 'reduced-fat cheddar'], ['low-fat yogurt', 'low fat yogurt'], ['shepherd`s', 'shepherds']]) {
    expect([marked, titles(marked)]).toEqual([marked, titles(words)]);
    expect([marked, titles(marked).length > 0]).toEqual([marked, true]);
  }
});
