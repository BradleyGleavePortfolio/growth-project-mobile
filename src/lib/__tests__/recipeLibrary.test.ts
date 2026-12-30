/** RECIPES-M: the plain functions under the Recipes page. The number before each case is the point of the order it holds. */
import {
  amountWords, CHIPS, dayOfYear, dietOf, dietWords, foodAnswered, forDiet, recipeIcon, recipeRows, recipeTime, withChip, withoutListed, withWords,
  type LibraryRecipe,
} from '../recipeLibrary';
import library92 from '../__fixtures__/library92.json';
import libraryNew16 from '../__fixtures__/libraryNew16.json';
import type { MealType } from '../../types';

const recipe = (title: string, tags: string[] = [], more: Partial<LibraryRecipe> = {}): LibraryRecipe => ({
  id: title, title, tags, library_key: `tgp/${title.toLowerCase().replace(/ /g, '-')}`, created_by_id: null, ingredients: [],
  prep_time_min: 10, cook_time_min: 20, servings: 4, calories: 400, protein: 30, allergens: [], allergens_may_contain: [], allergens_declared: true, ...more,
});
const many = (n: number, meal: string, more?: Partial<LibraryRecipe>) => Array.from({ length: n }, (_, i) => recipe(`${meal} ${String(i).padStart(2, '0')}`, [meal], more));
const sams = (title: string, tags: string[] = []) => recipe(title, tags, { library_key: null, created_by_id: 'sam' });
const titles = (list: readonly LibraryRecipe[]) => list.map((r) => r.title);
/** The page's list as words: a heading in brackets, a recipe by its title. */
const shown = (list: LibraryRecipe[], meal: MealType, day = 361, coachId: string | null = 'sam') =>
  recipeRows(list, { coachId, coachHeading: 'From Sam', meal, day }).map((row) => ('recipe' in row ? row.recipe.title : `[${row.heading}]`));
const part = (rows: string[], heading: string) => {
  const from = rows.indexOf(`[${heading}]`);
  if (from < 0) return null;
  const to = rows.findIndex((row, i) => i > from && row.startsWith('['));
  return rows.slice(from + 1, to < 0 ? undefined : to);
};

describe('1: the row', () => {
  it.each<[string, Partial<LibraryRecipe>, string]>([
    ['one minute under the turn', { prep_time_min: 29, cook_time_min: 60 }, '89 min'],
    ['ninety minutes', { prep_time_min: 30, cook_time_min: 60 }, '1 hr 30 min'],
    ['the slow cooker', { prep_time_min: 15, cook_time_min: 180 }, '3 hr 15 min'],
    ['whole hours', { prep_time_min: 0, cook_time_min: 120 }, '2 hr'],
    ['overnight, whatever the minutes', { tags: ['breakfast', 'overnight'], prep_time_min: 5, cook_time_min: 0 }, 'Overnight'],
    ['no cooking time', { cook_time_min: null }, ''],
    ['no preparing time', { prep_time_min: undefined }, ''],
  ])('1: the time, %s', (_, more, words) => expect(recipeTime(recipe('Stew', [], more))).toBe(words));

  it.each<[string, string[], Partial<LibraryRecipe>, string]>([
    ['breakfast', ['breakfast', 'pescatarian'], { allergens: ['fish'] }, 'cafe-outline'],
    ['snack', ['snack'], {}, 'nutrition-outline'],
    ['fish', ['dinner', 'pescatarian'], { allergens: ['fish'] }, 'fish-outline'],
    ['shellfish', ['dinner', 'pescatarian'], { allergens: ['dairy', 'shellfish'] }, 'fish-outline'],
    ['meat with a fish sauce', ['dinner'], { allergens: ['fish'] }, 'restaurant-outline'],
    ['pasta that may only have touched fish', ['dinner', 'pescatarian'], { allergens: ['dairy', 'fish'], allergens_may_contain: ['fish'] }, 'restaurant-outline'],
    ['no tag and no allergens', [], { tags: undefined, allergens: null }, 'restaurant-outline'],
  ])('1: the sign on the tile, %s', (_, tags, more, icon) => expect(recipeIcon(recipe('Dish', tags, more))).toBe(icon));
});

describe('2: the chips', () => {
  it('2: stand in the order of the drawing, in words', () => {
    expect(CHIPS.map(({ label }) => label)).toEqual(['All', 'Saved', 'Breakfast', 'Lunch', 'Dinner', 'Snacks', 'High protein', 'Low carb', 'Quick', 'Cook ahead', 'Vegetarian', 'Vegan', 'No dairy listed', 'No gluten listed']);
  });
  it.each([['Breakfast', 'breakfast'], ['Lunch', 'lunch'], ['Dinner', 'dinner'], ['Snacks', 'snack'], ['High protein', 'high-protein'], ['Low carb', 'low-carb'], ['Quick', 'quick'], ['Cook ahead', 'meal-prep'],
    ['Vegetarian', 'vegetarian'], ['Vegan', 'vegan'], ['No dairy listed', 'dairy-free'], ['No gluten listed', 'gluten-free']])('2: %s asks for the tag %s', (label, tag) => {
    const list = [recipe('Has it', ['other', tag]), recipe('Coach wrote it large', [tag.toUpperCase().replace('-', ' ')]), recipe('Has another', ['has-pork']), recipe('Has none', [], { tags: null })];
    expect(titles(withChip(list, label))).toEqual(['Has it', 'Coach wrote it large']);
  });
  it('2: All and Saved ask for no tag', () => {
    const list = [recipe('A', ['lunch']), recipe('B', [], { tags: undefined })];
    expect(withChip(list, 'All')).toEqual(list);
    expect(withChip(list, 'Saved')).toEqual(list);
  });
});

describe('3: All without a search', () => {
  const library = [...many(12, 'breakfast'), ...many(7, 'dinner'), ...many(3, 'lunch'), ...many(10, 'snack')];

  it('3: the coach first, then five for this meal, then the rest, and no recipe twice', () => {
    const list = [sams('Salmon', ['dinner']), sams('Porridge', ['breakfast']), ...library];
    const rows = shown(list, 'dinner', 1);
    expect(rows.filter((row) => row.startsWith('['))).toEqual(['[From Sam]', '[For dinner]', '[More recipes]']);
    expect(part(rows, 'From Sam')).toEqual(['Salmon', 'Porridge']);
    // n = 7: one apart, from the second.
    expect(part(rows, 'For dinner')).toEqual(['dinner 01', 'dinner 02', 'dinner 03', 'dinner 04', 'dinner 05']);
    const five = part(rows, 'For dinner')!;
    expect(part(rows, 'More recipes')).toEqual(titles(library).filter((title) => !five.includes(title)));
    const recipes = rows.filter((row) => !row.startsWith('['));
    expect([...recipes].sort()).toEqual(titles(list).sort());
    expect(new Set(recipes).size).toBe(list.length);
  });
  it.each<[MealType, string]>([['breakfast', 'For breakfast'], ['lunch', 'For lunch'], ['snack', 'For a snack'], ['dinner', 'For dinner']])('3: at %s the part is called "%s" and holds that meal alone', (meal, heading) => {
    const five = part(shown(library, meal), heading)!;
    expect(five).toHaveLength(meal === 'lunch' ? 3 : 5);
    expect(five.every((title) => title.startsWith(meal))).toBe(true);
  });
  it('3: the five stand floor(n / 5) apart from the day of the year, and tomorrow brings others', () => {
    const list = many(12, 'breakfast');
    // 361 mod 12 = 1, two apart: 1 3 5 7 9; the day after, 2 4 6 8 10.
    expect(part(shown(list, 'breakfast', 361), 'For breakfast')).toEqual(['01', '03', '05', '07', '09'].map((k) => `breakfast ${k}`));
    expect(part(shown(list, 'breakfast', 362), 'For breakfast')).toEqual(['02', '04', '06', '08', '10'].map((k) => `breakfast ${k}`));
    // Round the end, on the ninth of January: 9, 11, then 1, 3, 5.
    expect(part(shown(list, 'breakfast', 9), 'For breakfast')).toEqual(['09', '11', '01', '03', '05'].map((k) => `breakfast ${k}`));
  });
  it('3: with three that fit, all three, in the order of the server, on every day', () => {
    for (const day of [1, 2, 365]) expect(part(shown(many(3, 'dinner'), 'dinner', day), 'For dinner')).toEqual(['dinner 00', 'dinner 01', 'dinner 02']);
  });
  it('3: overnight oats, the slow cooker and a recipe without a time are never among the five, on any day', () => {
    const list = [recipe('Overnight oats', ['breakfast', 'overnight'], { prep_time_min: 5, cook_time_min: 0 }), recipe('Slow cooker', ['breakfast'], { prep_time_min: 15, cook_time_min: 180 }),
      recipe('No time', ['breakfast'], { cook_time_min: null }), recipe('Sixty one', ['breakfast'], { prep_time_min: 1, cook_time_min: 60 }), recipe('Sixty', ['breakfast'], { prep_time_min: 0, cook_time_min: 60 }), ...many(6, 'breakfast')];
    const seen = new Set<string>();
    for (let day = 1; day <= 366; day++) part(shown(list, 'breakfast', day), 'For breakfast')!.forEach((title) => seen.add(title));
    expect([...seen].sort()).toEqual(['Sixty', ...titles(many(6, 'breakfast'))]);
  });
  it('3: no coach, or a coach who shared none: no part for a coach', () => {
    expect(shown(library, 'dinner', 1, null)[0]).toBe('[For dinner]');
    expect(shown(library, 'dinner', 1, 'sam')[0]).toBe('[For dinner]');
    // A recipe of a coach who has left, still in the list: with the rest.
    expect(part(shown([sams('Salmon'), ...library], 'dinner', 1, null), 'More recipes')![0]).toBe('Salmon');
  });
  it('3: a heading only where it tells parts apart', () => {
    expect(shown([sams('Salmon')], 'dinner')).toEqual(['[From Sam]', 'Salmon']);
    expect(shown(many(4, 'dinner'), 'dinner')[0]).toBe('[For dinner]');
    expect(shown(many(2, 'dinner'), 'lunch')).toEqual(['dinner 00', 'dinner 01']);
    expect(shown([], 'lunch')).toEqual([]);
  });
  it('11: a server without library_key: no part for the meal, the coach first, then the rest', () => {
    const old = (title: string, by: string) => recipe(title, ['dinner'], { library_key: undefined, created_by_id: by });
    expect(shown([old('Pie', 'someone'), old('Salmon', 'sam')], 'dinner')).toEqual(['[From Sam]', 'Salmon', '[More recipes]', 'Pie']);
    expect(shown([old('Pie', 'someone')], 'dinner')).toEqual(['Pie']);
  });
  it('3: the day of the year', () => {
    expect(dayOfYear(new Date(2026, 0, 1, 0, 0))).toBe(1);
    expect(dayOfYear(new Date(2026, 11, 27, 23, 59))).toBe(361);
    expect(dayOfYear(new Date(2028, 11, 31))).toBe(366);
    // The night the clocks go forward or back moves no day.
    for (const month of [2, 9]) for (let d = 1; d < 31; d++) expect(dayOfYear(new Date(2026, month, d + 1)) - dayOfYear(new Date(2026, month, d))).toBe(1);
  });
});

describe('4: the search', () => {
  const list = [recipe('Turkey Skillet', ['dinner', 'high-protein'], { ingredients: ['1 lb ground turkey', '2 Sweet potatoes'] }), recipe("Shepherd's Pie", ['has-beef'], { ingredients: ['Rice'] }),
    recipe('Chicken Bowl', [], { tags: null, ingredients: ['1 cup RICE'] }), recipe('Chicken Soup', [], { ingredients: null })];
  it.each<[string, string[]]>([
    ['turkey', ['Turkey Skillet']], ['  TURKEY ', ['Turkey Skillet']], ['high-pro', ['Turkey Skillet']], ['potato', ['Turkey Skillet']],
    ['chicken rice', ['Chicken Bowl']], ['rice  chicken', ['Chicken Bowl']], ['rice', ["Shepherd's Pie", 'Chicken Bowl']], ['shepherd\u2019s', ["Shepherd's Pie"]],
    ['(', []], ['[a-z]+', []], ['\\', []], ['x'.repeat(200), []],
  ])('4: "%s"', (words, found) => expect(titles(withWords(list, words))).toEqual(found));
  it('4: spaces alone are no search', () => expect(withWords(list, '   ')).toEqual(list));
  it.each([['snacks', 'Snacks', 'snack'], ['Cook  ahead', 'Cook ahead', 'meal-prep']])('4: "%s" finds what the chip finds', (words, chip, tag) => {
    const tagged = [recipe('Hummus', [tag]), recipe('Cooked rice', ['dinner'])];
    expect(titles(withWords(tagged, words))).toEqual(['Hummus']);
    expect(withWords(tagged, words)).toEqual(withChip(tagged, chip));
  });
});

describe('4: a food to stay away from', () => {
  // The words the app knows for each allergen, and one dish that says all of them; the tags as the library has them.
  const FOODS: Record<string, string[]> = { peanuts: ['peanut', 'peanuts'], tree_nuts: ['nut', 'nuts', 'tree nut', 'tree nuts'], dairy: ['dairy', 'milk'], eggs: ['egg', 'eggs'], fish: ['fish'], shellfish: ['shellfish'],
    soy: ['soy'], sesame: ['sesame'], gluten: ['gluten', 'wheat'] };
  const free = (code: string) => ['dairy', 'gluten'].filter((food) => food !== code).map((food) => `${food}-free`);
  const dishes = Object.entries(FOODS).map(([code, words]) => recipe(`${words[0]} noodles`, ['dinner', ...free(code)], { allergens: [code], ingredients: [`1 cup ${words.join(' or ')}, no salt added`, '1 cup beans and rice'] }));
  const plainRice = recipe('Plain rice', ['dinner', ...free('')]);
  const list = [...dishes, plainRice];
  const without = (...codes: string[]) => list.filter((r) => codes.every((code) => (['dairy', 'gluten'].includes(code) ? r.tags!.includes(`${code}-free`)
    : !r.allergens!.some((own) => own === code || `${code} ${own}` === 'tree_nuts peanuts' || `${code} ${own}` === 'fish shellfish')))); // "nuts" and "fish" ask both away
  const holds = (code: string) => titles(list.filter((r) => r.allergens!.includes(code) || (code === 'tree_nuts' && r.allergens!.includes('peanuts'))));

  it.each(Object.entries(FOODS).flatMap(([code, words]) => words.map((word) => [word, code])))('4: "%s" asked away in every way: no dish that lists %s', (word, code) => {
    const asks = [`${word} free`, `${word}-free`, `no ${word}`, `without ${word}`, `  ${word.toUpperCase()}   Free `, `NO   ${word}`, `${word} free dinner`, `dinner without ${word}`, `free of ${word}`, `free from ${word}`, `non-${word}`, `non ${word}`, `no-${word}`, `${word} less`];
    for (const ask of asks) {
      const found = titles(withWords(list, ask));
      expect([ask, found.filter((title) => holds(code).includes(title))]).toEqual([ask, []]);
      // Dairy and gluten are tags, milk and wheat are theirs; for the others the whole list of a dish decides.
      expect([ask, found]).toEqual([ask, titles(without(code))]);
    }
  });
  it.each(['egg and dairy free', 'egg, and dairy free', 'egg, dairy free', 'egg dairy free', 'egg & dairy-free', 'egg and dairy-free', 'egg dairy-free', 'no dairy or eggs', 'no dairy, eggs', 'without gluten and eggs', 'no eggs and no gluten', 'dairy free no eggs', 'gluten-free egg-free dinner', 'no soy, egg and gluten'])(
    '4: "%s" asks each of them away', (words) => {
      const asked = Object.entries({ dairy: 'dairy', egg: 'eggs', gluten: 'gluten', soy: 'soy' }).filter(([word]) => words.includes(word)).map(([, code]) => code);
      expect(titles(withWords(list, words))).toEqual(titles(without(...asked)));
    });
  it('4: a list that is not whole is none, and neither is one that forgot what the dish names', () => {
    const own = [recipe('Omelet', [], { ingredients: ['3 eggs'] }), recipe('Stew', [], { allergens_declared: false }), recipe('Salad', [], { allergens: null }), recipe('Rice', [], { ingredients: ['1/4 tsp nutmeg'] }),
      recipe('Toast', [], { allergens: ['eggs'], allergens_may_contain: ['eggs'] })];
    for (const ask of ['no eggs', 'egg free', 'nut free', 'no eggs, nuts']) expect([ask, titles(withWords(own, ask)).filter((title) => title !== 'Rice' && (title !== 'Omelet' || ask !== 'nut free') && (title !== 'Toast' || ask !== 'nut free'))]).toEqual([ask, []]);
    expect(titles(withWords(own, 'no eggs'))).toEqual(['Rice']);
  });
  it.each([['dairy and gluten free', []], ['dairy free and gluten free', []], ['no dairy or gluten', []], ['no dairy and no gluten', []], ['no gluten, dairy', []], ['gluten free dairy free noodles', ['Plain rice']]] as const)('4: "%s" asks for both tags', (words, not) => {
    const both = titles(list.filter((r) => free('').every((tag) => r.tags!.includes(tag))));
    expect(titles(withWords(list, words))).toEqual(both.filter((title) => !(not as readonly string[]).includes(title)));
  });
  it('4: what stands beside such an ask is still looked for', () => {
    expect(titles(withWords(list, 'gluten free eggs'))).toEqual(['egg noodles']);
    expect(titles(withWords(list, 'dairy free fish'))).toEqual(['fish noodles', 'shellfish noodles']);
    expect(titles(withWords(list, 'plain rice, no dairy'))).toEqual(['Plain rice']);
    expect(titles(withWords(list, 'dairy free and plain'))).toEqual(['Plain rice']);
    expect(titles(withWords([recipe('Dip', [], { ingredients: ['1 cup nonfat yogurt'] })], 'non-fat yogurt'))).toEqual(['Dip']); // the word on the pack, not an ask
  });
  it('4: a name that says it as one phrase counts, a name that only holds the letters does not', () => {
    const named = [recipe('No-Bake Oat Bites'), recipe('Egg Free Pancakes'), recipe('Egg Freezer Muffins', ['gluten-free']), recipe('Volcano Egg Rice', ['dairy-free'])];
    expect(titles(withWords(named, 'no bake'))).toEqual(['No-Bake Oat Bites']);
    expect(titles(withWords(named, 'no bake bites'))).toEqual(['No-Bake Oat Bites']);
    expect(titles(withWords(named, 'egg free'))).toEqual(['No-Bake Oat Bites', 'Egg Free Pancakes']); // the first by its list
    expect(titles(withWords(named, 'no egg'))).toEqual(['No-Bake Oat Bites']);
  });
});

describe('5: the diet', () => {
  const pork = recipe('Pork', ['dinner', 'has-pork']), beef = recipe('Beef', ['has-beef']), chicken = recipe('Chicken', ['dinner']);
  const shrimp = recipe('Shrimp', ['pescatarian'], { allergens: ['shellfish'] }), cheese = recipe('Cheese', ['vegetarian', 'pescatarian']), beans = recipe('Beans', ['vegan', 'vegetarian', 'pescatarian']);
  const ribs = sams('Ribs from Sam', ['has-pork', 'has-beef']);
  const all = [ribs, pork, beef, chicken, shrimp, cheese, beans];
  type Profile = Parameters<typeof dietOf>[0];
  const left = (profile: Profile) => titles(forDiet(all, dietOf(profile))).slice(1);

  it.each<[string, Profile, string[]]>([
    ['vegan, from Edit profile', { diet_type: 'vegan' }, ['Beans']],
    ['vegan, from sign-up as the server names it', { dietary_pattern: 'vegan', dietary_restrictions: ['nuts'] }, ['Beans']],
    ['Vegan, from the sheet', { diet_restrictions: ['Nut Allergy', 'Vegan'] }, ['Beans']],
    ['vegetarian', { diet_type: 'vegetarian' }, ['Cheese', 'Beans']],
    ['Vegetarian, in the list of the server', { dietary_restrictions: ['Vegetarian'] }, ['Cheese', 'Beans']],
    ['pescatarian', { dietary_pattern: 'pescatarian' }, ['Shrimp', 'Cheese', 'Beans']],
    ['vegan in one field, Pescatarian in the other', { diet_type: 'vegan', diet_restrictions: ['Pescatarian'] }, ['Beans']],
    ['pescatarian in one field, Vegetarian in the other', { diet_type: 'pescatarian', diet_restrictions: ['Vegetarian'] }, ['Cheese', 'Beans']],
    ['No Pork', { diet_restrictions: ['No Pork'] }, ['Beef', 'Chicken', 'Shrimp', 'Cheese', 'Beans']],
    ['pork, the word of sign-up', { dietary_restrictions: ['pork'] }, ['Beef', 'Chicken', 'Shrimp', 'Cheese', 'Beans']],
    ['halal', { dietary_restrictions: ['halal'] }, ['Beef', 'Chicken', 'Shrimp', 'Cheese', 'Beans']],
    ['kosher', { dietary_restrictions: ['kosher'] }, ['Beef', 'Chicken', 'Cheese', 'Beans']],
    ['No Beef', { diet_restrictions: ['No Beef'] }, ['Pork', 'Chicken', 'Shrimp', 'Cheese', 'Beans']],
    ['No Pork and No Beef', { diet_restrictions: ['No Beef', 'No Pork'] }, ['Chicken', 'Shrimp', 'Cheese', 'Beans']],
    ['one text', { diet_restrictions: 'Vegetarian, No Pork' }, ['Cheese', 'Beans']],
    ['everything at once', { diet_type: 'pescatarian', diet_restrictions: ['Vegan', 'Vegetarian', 'No Pork', 'No Beef', 'halal', 'kosher', 'Nut Allergy', 'No Spicy', 'dragon fruit'] }, ['Beans']],
    ['keto', { diet_type: 'keto', diet_restrictions: [] }, ['Pork', 'Beef', 'Chicken', 'Shrimp', 'Cheese', 'Beans']],
    ['a list with a hole in it', { diet_restrictions: [null, 'Vegan'] as unknown as string[] }, ['Beans']],
    ['no profile', undefined, ['Pork', 'Beef', 'Chicken', 'Shrimp', 'Cheese', 'Beans']],
  ])('5: %s', (_, profile, expected) => {
    expect(left(profile)).toEqual(expected);
    // What a coach shares was chosen by a person: it always stays.
    expect(forDiet(all, dietOf(profile))[0]).toBe(ribs);
  });
  it('5: kosher, over the 108: no meat with dairy; poultry is meat, fish is not, and "may contain dairy" is no dairy', () => {
    const library: LibraryRecipe[] = [...library92, ...libraryNew16].map((one) => ({ ...one, id: one.title, library_key: `tgp/${one.title}` }));
    const kosher = titles(forDiet(library, dietOf({ dietary_restrictions: ['kosher'] })));
    const gone = titles(library).filter((title) => !kosher.includes(title));
    expect([library.length, kosher.length]).toEqual([108, 80]);
    const before = titles(library.filter((one) => one.tags?.includes('has-pork') || one.allergens?.includes('shellfish')));
    expect(gone.filter((title) => !before.includes(title)).sort()).toEqual(['Barbecue Chicken Potato', 'Beef Lasagna', 'Buffalo Chicken Quesadillas', 'Chicken Alfredo', 'Chicken Burrito Bowl', 'Chicken Caesar Salad',
      'Chicken Enchilada Skillet', 'Chicken Parmesan', 'Classic Cheeseburger', 'Curried Chicken Salad', 'Lamb and Vegetable Kabobs', 'Pan-Seared Steak', 'Skillet Shepherd\'s Pie', 'Spaghetti with Meat Sauce',
      'Street Corn Chicken Bake', 'Turkey Apple Pita', 'Turkey Sweet Potato Skillet', 'Unstuffed Pepper Skillet']);
    expect(before.every((title) => gone.includes(title))).toBe(true);
    // No meat: fish with dairy and cheese alone. Meat: the dairy only of a brand.
    expect(kosher).toEqual(expect.arrayContaining(['Tuna Melt Pita', 'Grilled Cheese Sandwich', 'Chicken Fajitas', 'Baked Chicken Breast']));
  });
  it('5: kosher: what a coach shares stays, and a list without "may contain" is read as it stands', () => {
    const burger = { allergens: ['dairy', 'gluten'], allergens_may_contain: undefined };
    const list = [sams('Burger from Sam', ['has-beef']), recipe('Burger', ['has-beef'], burger), recipe('Turkey melt', [], burger), recipe('Stew', [], { allergens: ['dairy'], allergens_may_contain: ['dairy'] }),
      recipe('Salmon in cream', ['pescatarian'], burger), recipe('Old', [], { allergens: null })];
    Object.assign(list[0], burger);
    expect(titles(forDiet(list, dietOf({ diet_restrictions: ['Kosher only'] })))).toEqual(['Burger from Sam', 'Stew', 'Salmon in cream', 'Old']);
    expect(forDiet(list, dietOf({ diet_restrictions: ['halal'] }))).toHaveLength(list.length);
  });
  it.each<[string, Profile, string | null, string | null]>([
    ['vegetarian', { diet_type: 'vegetarian' }, 'Vegetarian only', 'Vegetarian only'],
    ['vegan', { diet_type: 'vegan' }, 'Vegan only', 'Vegan only'],
    ['pescatarian', { diet_type: 'pescatarian' }, 'Fish, no meat', 'Fish, no meat'],
    ['no pork', { diet_restrictions: ['No Pork'] }, 'Recipes with pork are left out', 'Leave out pork'],
    ['no beef', { diet_restrictions: ['No Beef'] }, 'Recipes with beef are left out', 'Leave out beef'],
    ['neither', { diet_restrictions: ['No Beef', 'No Pork'] }, 'Recipes with pork or beef are left out', 'Leave out pork and beef'],
    ['halal', { diet_restrictions: ['halal'] }, 'Recipes with pork are left out', 'Leave out pork'],
    ['kosher', { diet_restrictions: ['Kosher only'] }, 'Recipes with pork, shellfish, or meat with dairy are left out', 'Leave out pork, shellfish, and meat with dairy'],
    ['kosher without beef', { diet_restrictions: ['No Beef', 'Kosher only'] }, 'Recipes with pork, beef, shellfish, or meat with dairy are left out', 'Leave out pork, beef, shellfish, and meat with dairy'],
    ['the way of eating before pork and beef', { diet_type: 'vegetarian', diet_restrictions: ['No Pork', 'kosher'] }, 'Vegetarian only', 'Vegetarian only'],
    ['nothing said', { diet_restrictions: ['Nut Allergy'] }, null, null],
  ])('5: the words, %s', (_, profile, is, undo) => expect(dietWords(dietOf(profile))).toEqual(is === null ? null : { is, undo }));
});

describe('6: has the client answered the food question', () => {
  it.each<[string, Parameters<typeof foodAnswered>[0], boolean]>([
    ['no profile', undefined, false],
    ['an account that was never asked: the empty list of the server', { dietary_restrictions: [], dietary_pattern: null }, false],
    ['sign-up left halfway', { dietary_restrictions: [], dietary_pattern: 'none', equipment_access: [], onboardingCompleted: false }, false],
    ['"Nothing" at sign-up', { dietary_restrictions: [], dietary_pattern: 'none', equipment_access: ['full_gym'], onboardingCompleted: true }, true],
    ['nuts at sign-up', { dietary_restrictions: ['nuts'] }, true],
    ['None on the sheet, kept on the phone', { diet_restrictions: ['None'] }, true],
    ['None on the sheet, after a new sign-in', { dietary_restrictions: ['None'], dietary_pattern: null }, true],
    ['an empty list kept on the phone', { diet_restrictions: [] }, true],
    ['one text', { diet_restrictions: 'Peanuts' }, true],
    ['an empty text', { diet_restrictions: '  ' }, false],
  ])('6: %s', (_, profile, answered) => expect(foodAnswered(profile)).toBe(answered));
});

describe('6: what the line over the list names is not in the list', () => {
  const satay = recipe('Satay', [], { allergens: ['soy', 'peanuts'] }), walnut = sams('Walnut bread'), rice = recipe('Rice'), old = recipe('Soup', [], { allergens: null });
  walnut.allergens = ['tree_nuts'];
  const mine = recipe('My peanut bars', [], { library_key: null, created_by_id: 'jordan', allergens: ['peanuts'] });
  const list = [satay, walnut, rice, old, mine];
  it('6: the app\'s and the coach\'s go, the client\'s own stays, as on the server', () => {
    expect(titles(withoutListed(list, ['peanuts', 'tree nuts'], 'jordan'))).toEqual(['Rice', 'Soup', 'My peanut bars']);
    expect(titles(withoutListed(list, ['tree nuts'], 'jordan'))).toEqual(['Satay', 'Rice', 'Soup', 'My peanut bars']);
    expect(withoutListed(list, [], 'jordan')).toEqual(list);
  });
  it('6: while nobody is known a recipe without an author is nobody\'s own', () => {
    const { created_by_id: _nobody, ...unsigned } = satay;
    expect(titles(withoutListed([unsigned, mine], ['peanuts'], undefined))).toEqual([]);
  });
});

describe('RECIPE-LIST-M: a dish that is named so stands first', () => {
  it('the title before the ingredients, each group in the order it came', () => {
    const list = [recipe('Cabbage Stew', [], { ingredients: ['2 cups chicken broth'] }), recipe('Chicken Fajitas'), recipe('Bean Soup', ['dinner'], { ingredients: ['1 cup chicken broth'] }), recipe('White Chicken Chili')];
    expect(titles(withWords(list, 'chicken'))).toEqual(['Chicken Fajitas', 'White Chicken Chili', 'Cabbage Stew', 'Bean Soup']);
    expect(titles(withWords(list, 'dinner chicken'))).toEqual(['Bean Soup']); // two asks at once: the words of a chip count too
  });
  it('an ask to stay away from a food keeps the order it came in', () => {
    const list = [recipe('Stew', ['gluten-free']), recipe('Gluten free bread', ['gluten-free']), recipe('Pasta')];
    expect(titles(withWords(list, 'gluten free'))).toEqual(['Stew', 'Gluten free bread']);
  });
});

describe('RECIPE-LIST-M: the amounts of the Prep guide', () => {
  it.each<[number, string | null, string]>([
    [0.25, 'cup', '1/4 cup'], [0.33, 'cup', '1/3 cup'], [0.67, 'cup', '2/3 cup'], [1, 'cup', '1 cup'], [1.5, 'cup', '1 1/2 cups'], [2, 'cup', '2 cups'], [0.5, 'tsp', '1/2 tsp'], [3, 'tbsp', '3 tbsp'],
    [2, 'clove', '2 cloves'], [2, 'pinch', '2 pinches'], [0.99, 'cup', '1 cup'], [0.83, 'cup', '0.8 cup'], [1.5, 'lb', '1 1/2 lb'], [2.5, 'kg', '2.5 kg'], [0.25, 'liter', '0.3 liter'], [12.5, 'g', '12.5 g'], [3, '', '3'], [1, '', '1'], [1, null, '1'], [0, '', ''], [0, 'cup', ''], [2, 'kg', '2 kg'], [1250, 'grams', '1250 grams'],
  ])('%s %s reads "%s"', (quantity, unit, words) => expect(amountWords(quantity, unit)).toBe(words));
});
