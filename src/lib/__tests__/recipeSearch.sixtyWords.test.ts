/**
 * RECIPE-SEARCH-M: sixty things a person types, each fifth one mistyped, over the app's 92 recipes and over the 108 with the next
 * sixteen. The words, and what each must show first, were written down before a result was looked at. "#" is a tag, '' "No matches".
 */
import library from '../__fixtures__/library92.json';
import next from '../__fixtures__/libraryNew16.json';
import { listedAllergens } from '../recipeAllergens';
import { withWords, type LibraryRecipe } from '../recipeLibrary';

const recipe = (one: (typeof library)[number]): LibraryRecipe => ({ ...one, id: one.title, library_key: `tgp/${one.title}` });
const TODAY = library.map(recipe);
const LIBRARY = [...TODAY, ...next.map(recipe)];
const titles = (typed: string, list = LIBRARY) => withWords(list, typed).map(({ title }) => title);

type First = RegExp | string;
const SAME_IN_BOTH: [typed: string, first: First][] = [
  ['omelette', /Omelet/], ['scrambled eggs', /Egg Scramble/], ['protein shake', /Shake/], ['meatloaf', /Meatloaves/], ['enchiladas', /Enchilada/],
  ['tacos', /Tacos/], ['chicken soup', /Chicken.*Soup/], ['chicken salad', /Chicken.*Salad/], ['chicken and rice', /Chicken|Rice/], ['salmon', /Salmon/],
  ['tuna', /Tuna/], ['shrimp', /Shrimp/], ['ground turkey', /Turkey/], ['sweet potato', /Sweet Potato/], ['eggs', /Egg/],
  ['oatmeal', /Oatmeal/], ['overnight oats', /Overnight Oats/], ['pancakes', /Pancakes/], ['smoothie', /Smoothie/], ['high protein', '#high-protein'],
  ['high protein breakfast', '#high-protein #breakfast'], ['quick', '#quick'], ['quick dinner', '#quick #dinner'], ['easy dinner', '#dinner'], ['healthy snacks', '#snack'],
  ['breakfast', '#breakfast'], ['low carb', '#low-carb'], ['low carb lunch', '#low-carb #lunch'], ['vegetarian dinner', '#vegetarian #dinner'], ['vegan', '#vegan'],
  ['meal prep', '#meal-prep'], ['crockpot', /Slow Cooker/], ['slow cooker chicken', /Slow Cooker.*Chicken/], ['stir fry', /Stir-Fry/], ['fried rice', /Fried Rice/],
  ['chili', /Chili/], ['french toast', /French Toast/], ['cottage cheese', /Cottage Cheese/], ['greek yogurt', /Yogurt/], ['tofu', /Tofu/], ['hummus', /Hummus/],
];
const NEW: [typed: string, today: First, with108: First][] = [
  ['pizza', '', /Pizza/], ['burger', '', /burger/], ['mac and cheese', '', /Mac and Cheese/], ['lasagna', '', /Lasagna/], ['steak', '', /Steak/],
  ['burrito bowl', '', /Burrito Bowl/], ['chicken breast', /Chicken/, /Chicken Breast/],
];
const MISTYPED: [typed: string, meant: string][] = [
  ['omlet', 'omelet'], ['spagetti', 'spaghetti'], ['chiken', 'chicken'], ['brocoli', 'broccoli'], ['avacado', 'avocado'], ['protien', 'protein'],
  ['brekfast', 'breakfast'], ['vegitarian', 'vegetarian'], ['zuchini', 'zucchini'], ['quesadila', 'quesadilla'], ['guacomole', 'guacamole'], ['sandwhich', 'sandwich'],
];
const stands = (list: LibraryRecipe[], typed: string, first: First) => {
  const [top] = withWords(list, typed);
  if (first === '') return !top;
  return !!top && (first instanceof RegExp ? first.test(top.title) : first.split(' ').every((tag) => top.tags!.includes(tag.slice(1))));
};

it('they are sixty, one in five mistyped', () => {
  const all = [...SAME_IN_BOTH, ...NEW, ...MISTYPED].map(([typed]) => typed);
  expect([new Set(all).size, MISTYPED.length, TODAY.length, LIBRARY.length]).toEqual([60, 12, 92, 108]);
});
it.each([...SAME_IN_BOTH.map(([typed, first]) => [typed, first, first] as const), ...NEW])('"%s" shows first what was meant, with 92 and with 108', (typed, today, with108) => {
  expect([stands(TODAY, typed, today), stands(LIBRARY, typed, with108)]).toEqual([true, true]);
});
it.each(MISTYPED)('"%s" shows what "%s" shows, in the same order', (typed, meant) => {
  expect(titles(typed)).toEqual(titles(meant));
  expect(titles(typed, TODAY)).toEqual(titles(meant, TODAY));
  expect([typed, titles(typed).length > 0, titles(typed, TODAY).length > 0]).toEqual([typed, true, typed !== 'spagetti']);
});
it('a word that stands in a recipe is on its way to its dishes from the third letter on', () => {
  const empty = [...SAME_IN_BOTH, ...NEW].filter(([typed]) => typed !== 'crockpot' && typed !== 'burger').flatMap(([typed]) => Array.from({ length: typed.length - 2 }, (_, i) => typed.slice(0, i + 3)).filter((part) => titles(part).length === 0));
  expect(empty).toEqual([]);
});
it('one dish under two names, in both libraries', () => {
  for (const [typed, same] of [['omelette', 'omelet'], ['omelettes', 'omelet'], ['crock pot', 'slow cooker'], ['bbq chicken', 'barbecue chicken'], ['stirfry', 'stir fry'], ['mac n cheese', 'mac and cheese']]) {
    expect([typed, titles(typed), titles(typed, TODAY)]).toEqual([typed, titles(same), titles(same, TODAY)]);
  }
  expect(titles('omelette')).toEqual(['Cheesy Mug Omelet', 'Loaded Vegetable Omelet', 'Ham and Cheese Omelette']);
});
it('a word that says nothing of a dish changes nothing', () => {
  for (const typed of ['easy dinner', 'simple dinner', 'dinner ideas', 'dinner recipes', 'healthy dinner', 'dinner dishes']) expect([typed, titles(typed)]).toEqual([typed, titles('dinner')]);
  expect(titles('healthy').length).toBe(108);
});

it('"scrambled" finds a scramble too where another dish is scrambled', () => {
  const dish = (title: string): LibraryRecipe => ({ id: title, title });
  expect(withWords([dish('Scrambled Tofu'), dish('Egg Scramble')], 'scrambled')).toHaveLength(2);
});
it('one mistyped where a dish has many of it, and the other way round', () => {
  expect(titles('enchilladas')).toEqual(titles('enchilada'));
  expect(titles('quesadilas')).toEqual(titles('quesadillas'));
});

describe('no dish that does not fit', () => {
  it('four letters are never mended: "pate" is no paste', () => {
    const dish = (title: string): LibraryRecipe => ({ id: title, title });
    expect(withWords([dish('Tomato Paste')], 'pate')).toEqual([]);
  });
  it.each(['pears', 'mutton', 'scallops', 'custard', 'melon', 'cookies', 'waffles', 'crepes', 'radishes', 'ramen', 'chicken wings', 'pulled pork', 'egg salad', 'nut allergy'])(
    '"%s" is in no recipe, and is read as no other food', (typed) => expect(titles(typed)).toEqual([]));
  it('"protein" beside a dish: 10 g of it and more; what the server does not say is not 10 g', () => {
    const shake = (protein?: number | null): LibraryRecipe => ({ id: String(protein), title: 'Shake', protein });
    expect(withWords([shake(9.9), shake(10), shake(null), shake()], 'protein shake').map(({ id }) => id)).toEqual(['10']);
  });
  it('"high protein" keeps to the tag, and "protein" shows those first', () => {
    const tagged = LIBRARY.filter(({ tags }) => tags!.includes('high-protein')).map(({ title }) => title).sort();
    expect(titles('high protein').sort()).toEqual(tagged);
    expect(titles('protein').slice(0, tagged.length).sort()).toEqual(tagged);
  });
  it('"low protein", "high carb" and "low fat" are not put together from two other words', () => {
    for (const typed of ['low protein', 'high carb', 'high carbs', 'low fat', 'high fat']) expect([typed, titles(typed)]).toEqual([typed, []]);
    expect(titles('low carbs').sort()).toEqual(titles('low carb').sort());
    expect(titles('high protein low carb')).toHaveLength(LIBRARY.filter(({ tags }) => tags!.includes('high-protein') && tags!.includes('low-carb')).length);
  });
  it('"sans" is "without", and "low" at the end is on the way to "low carb"', () => {
    expect(titles('sans dairy')).toEqual(titles('no dairy'));
    expect([titles('sans dairy').length > 0, titles('chicken low').length > 0]).toEqual([true, true]);
  });
  it('a "no" at the end shows nothing for one letter, on the way to "noodle"', () => {
    expect([titles('beef no'), titles('beef noo')[0]]).toEqual([[], 'Beef Noodle Stew']);
  });
});

describe('a food asked away and mistyped is never shown', () => {
  const FOODS: [typed: string, listed: RegExp][] = [
    ['peanuts', /peanuts/], ['peanut', /peanuts/], ['nuts', /nuts/], ['nut', /nuts/], ['tree nuts', /tree nuts/], ['eggs', /eggs/], ['egg', /eggs/], ['fish', /fish/],
    ['shellfish', /shellfish/], ['soy', /soy/], ['sesame', /sesame/], ['milk', /dairy/], ['dairy', /dairy/], ['gluten', /gluten/], ['wheat', /gluten/],
  ];
  /** A letter left out, a letter twice, two letters swapped, another letter. */
  const slips = (word: string) => [...new Set(Array.from(word, (_, i) => [word.slice(0, i) + word.slice(i + 1), word.slice(0, i + 1) + word.slice(i),
    word.slice(0, i) + word.slice(i + 1, i + 2) + word[i] + word.slice(i + 2), ...Array.from('erno', (letter) => word.slice(0, i) + letter + word.slice(i + 1))]).flat())].filter((one) => one.length > 0 && one !== `${word}s`); // "eggss" is read as "eggs"
  const shown = (typed: string, listed: RegExp) => withWords(LIBRARY, typed).filter((one) => listed.test(listedAllergens(one).join(' '))).map(({ title }) => `${typed}: ${title}`);

  it.each(FOODS)('the food itself: no, without, non and free with "%s"', (food, listed) => {
    const wrong = slips(food).flatMap((slip) => ['no %', 'without %', '% free', 'non %', 'healthy no %', 'protein without %'].flatMap((way) => shown(way.split('%').join(slip), listed)));
    expect(wrong).toEqual([]);
  });
  it.each(FOODS)('the word before or behind "%s"', (food, listed) => {
    const wrong = [...slips('no').map((slip) => `${slip} ${food}`), ...slips('no').map((slip) => `healthy ${slip} ${food}`), ...slips('without').map((slip) => `${slip} ${food}`), ...slips('free').map((slip) => `${food} ${slip}`)]
      .flatMap((typed) => shown(typed, listed));
    expect(wrong).toEqual([]);
  });
  it.each(['non penuts', 'eggess', 'on nuts', 'n peanuts', 'healthy on eggs', 'w/e nut',
    'nuts e dairy free', 'egg fren', 'eggs on toast', 'peanut n', 'peanut butter less', 'noo soup eggs', 'nor egg',
    'skin eggs', 'eggs fri', 'low eggss', 'low peanu', 'no dairy uts', 'peanute n dairy free', 'n eg', 'on shrimp', 'n almonds'])(
    '"%s" shows nothing', (typed) => expect(titles(typed)).toEqual([]));
  // Read through its slip beside a clear "no" or "free" (RECIPE-SEARCH-3-M); before, they showed nothing.
  it.each([['no dairy penuts', /dairy|peanuts/], ['no dairy wheatt', /dairy|gluten/], ['no dairy seasme', /dairy|sesame/], ['penut free', /peanuts/], ['glutten free', /gluten/], ['no dairy eggss', /dairy|eggs/], ['no dairy peanu', /dairy|peanuts/],
    ['eggss dairy free', /dairy|eggs/]])('"%s" shows dishes, and none that lists what it names', (typed, listed) => {
    expect([titles(typed).length > 10, shown(typed, listed)]).toEqual([true, []]);
  });
  it.each([['healthy n onuts', 'no nuts'], ['w/ onuts', 'no nuts'], ['peanuts less', 'no peanuts'], ['no milk', 'dairy free'], ['no wheat', 'gluten free']])('"%s" is "%s"', (typed, meant) => {
    expect(titles(typed)).toEqual(titles(meant));
    expect(titles(typed).length).toBeGreaterThan(0);
  });
  it.each(FOODS)('"%s" asked away alone lists dishes, and none that lists it', (food, listed) => {
    for (const typed of [`no ${food}`, `${food} free`, `without ${food}`]) {
      expect([typed, titles(typed).length > 10, shown(typed, listed)]).toEqual([typed, true, []]);
      expect(titles(typed, TODAY).length).toBeGreaterThan(10);
    }
  });
  it('"no pork" and "no beef" list the app\'s recipes that are not marked with it, and no person\'s: nobody marked those', () => {
    const coachs: LibraryRecipe = { id: 'c', title: 'Ribs', tags: [], ingredients: ['2 lb pork ribs'], allergens: [], allergens_declared: true, created_by_id: 'c1' };
    for (const meat of ['pork', 'beef']) {
      expect(titles(`no ${meat}`, [coachs, ...LIBRARY])).toEqual(LIBRARY.filter(({ tags }) => !tags!.includes(`has-${meat}`)).map(({ title }) => title));
      expect(titles(`${meat} free breakfast`).length).toBeGreaterThan(0);
    }
    expect(titles('no mushrooms')).toEqual([]); // nothing marks them
  });
  it('a slip is not read as the "without" on a pack', () => {
    const soup: LibraryRecipe = { id: 's', title: 'Soup', ingredients: ['1 cup broth, without salt', '1/2 cup peanuts'], allergens: ['peanuts'] };
    for (const typed of ['wihout peanuts', 'peanuts witout', 'wihout broth']) expect([typed, withWords([soup], typed)]).toEqual([typed, []]);
  });
  it('what stands beside one of the nine and is a word of a dish is wanted, also while the last one is typed', () => {
    expect(titles('fish tacos gluten free')).toEqual([]); // the dish lists gluten
    expect(titles('fish tacos')).toEqual(titles('tacos fish'));
    for (const typed of ['egg s', 'egg so', 'egg muf', '2 eggs', 'gluten free egg bowl', 'fish dinner no dairy', 'egg french', 'eggs brocoli', 'grill fish']) expect([typed, titles(typed).length > 0]).toEqual([typed, true]);
    expect(titles('gluten free egg bowl')[0]).toBe('Potato and Egg Bowl');
  });
  it('"with", "w/" and "n" join two foods', () => {
    expect(titles('chicken with rice')).toEqual(titles('chicken and rice'));
    expect(titles('rice w/ eggs')).toEqual(titles('rice and eggs'));
    expect(titles('rice w/ eggs').length).toBeGreaterThan(0);
    expect(titles('nut n dairy free')).toEqual(titles('nut and dairy free'));
    expect(titles('no egg n milk')).toEqual(titles('no egg and milk'));
  });
});

it('"pasta" finds the dishes with it whatever its name, "chicken pasta" the one with both', () => {
  expect(titles('pasta', TODAY)).toEqual(['Chickpea Tomato Pasta', 'Tomato, Spinach and Bean Pasta']);
  expect(titles('pasta').slice(0, 2)).toEqual(titles('pasta', TODAY));
  expect(titles('pasta').slice(2).sort()).toEqual(['Baked Mac and Cheese', 'Beef Lasagna', 'Chicken Alfredo', 'Spaghetti with Meat Sauce']);
  expect(titles('chicken pasta')).toEqual(['Chicken Alfredo']);
  expect(titles('lasagne')).toEqual(titles('lasagna'));
  expect(titles('lasagne')).toEqual(['Beef Lasagna']);
  expect(withWords([{ id: 's', title: 'Squash', ingredients: ['1 spaghetti squash'] }], 'pasta')).toEqual([]);
  expect(titles('dessert')).toEqual([]); // no recipe says that it is one
});

it('a long pasted text is looked through at once', () => {
  const text = Array.from({ length: 2000 }, (_, i) => `word${i}`).join(' ');
  const from = Date.now();
  expect(titles(text)).toEqual([]);
  expect(Date.now() - from).toBeLessThan(1000);
});
