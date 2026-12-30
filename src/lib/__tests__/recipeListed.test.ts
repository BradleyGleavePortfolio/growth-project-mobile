/**
 * RECIPES-READY-M: no page and no filter says that a dish is free of a food. "No dairy listed" is said of a recipe only where its own
 * list is whole and does not name it: a tag alone, or a list that says nothing, is never enough. The words the owner approved, #CABO-E22.
 */
import library from '../__fixtures__/library92.json';
import { recipeAllergenDetail, recipeAllergenSummary } from '../recipeAllergens';
import { CHIPS, withChip, withWords, type LibraryRecipe } from '../recipeLibrary';

const LIBRARY: LibraryRecipe[] = library.map((recipe) => ({ ...recipe, id: recipe.title, library_key: `tgp/${recipe.title}` }));
const titles = (list: LibraryRecipe[]) => list.map((recipe) => recipe.title);
/** As GET /recipes sends one that a coach wrote. */
const coachs = (more: Partial<LibraryRecipe>, title = 'Rice bowl'): LibraryRecipe => ({ id: title, title, library_key: null, created_by_id: 'sam', tags: ['Dairy Free', 'gluten-free'], ingredients: ['1 cup rice'], allergens: [], allergens_declared: true, ...more });
const ASKS: Record<string, string[]> = {
  'No dairy listed': ['dairy free', 'dairy-free', 'no dairy', 'without dairy', 'free of dairy', 'no dairy listed'],
  'No gluten listed': ['gluten free', 'gluten-free', 'no gluten', 'without gluten', 'free of gluten', 'no gluten listed'],
};
/** Where a recipe is shown: under the chip, and for each way to type it. */
const shown = (recipe: LibraryRecipe, chip: string) => [withChip([recipe], chip).length, ...ASKS[chip].map((words) => withWords([recipe], words).length)];
const yes = [1, 1, 1, 1, 1, 1, 1], no = [0, 0, 0, 0, 0, 0, 0];

describe("a coach's recipe with both tags", () => {
  it.each<[string, Partial<LibraryRecipe>, number[], number[]]>([
    ['its list is whole and names none', {}, yes, yes],
    ['its list is whole and names another', { allergens: ['tree_nuts'] }, yes, yes],
    ['its list names dairy', { allergens: ['eggs', 'dairy'] }, no, yes],
    ['its list names gluten', { allergens: ['gluten'] }, yes, no],
    ['a brand may add dairy', { allergens: [], allergens_may_contain: ['dairy'] }, no, yes],
    ['its list says nothing', { allergens: [], allergens_declared: false }, no, no],
    ['its list names one food and is not whole', { allergens: ['fish'], allergens_declared: false }, no, no],
    ['it is said to be whole, and there is no list', { allergens: null }, no, no],
    ['an older server sends neither', { allergens: undefined, allergens_declared: undefined }, no, no],
    ['it has a list and no tag', { tags: ['dinner'] }, no, no],
    ['it has no tags at all', { tags: null }, no, no],
  ])('%s', (_, more, dairy, gluten) => {
    expect({ dairy: shown(coachs(more), 'No dairy listed'), gluten: shown(coachs(more), 'No gluten listed') }).toEqual({ dairy, gluten });
  });
  it.each(['dairy', 'dairy f', 'dairy fre', 'free dairy', 'dairy listed', 'dinner, dairy fr'])('a tag that its list does not bear is no word of the recipe either: "%s"', (words) => {
    const found = (more: Partial<LibraryRecipe>) => withWords([coachs({ tags: ['dinner', 'dairy-free'], ...more })], words).length;
    expect([found({}), found({ allergens_declared: false }), found({ allergens: ['dairy'] })]).toEqual([1, 0, 0]);
  });
  it.each(['No dairy listed', 'No gluten listed'])('"%s" over many: the ones whose list says nothing are left out, and each one that stands says so on its row too', (chip) => {
    const list = [coachs({}, 'Says none'), coachs({ allergens_declared: false }, 'Says nothing'), coachs({ allergens: ['soy'] }, 'Says soy')];
    expect(withChip(list, chip).map((recipe) => `${recipe.title}: ${recipeAllergenSummary(recipe)}`)).toEqual(['Says none: Lists none of the 9 common allergens.', 'Says soy: Contains soy']);
  });
});

describe('a food of the nine that is asked away by its tag', () => {
  it.each([['egg', 'eggs'], ['eggs', 'eggs'], ['peanut', 'peanuts'], ['nut', 'tree_nuts'], ['nut', 'peanuts'], ['milk', 'dairy'], ['wheat', 'gluten'], ['fish', 'fish'], ['fish', 'shellfish'], ['shellfish', 'shellfish'], ['soy', 'soy'], ['sesame', 'sesame']])(
    '"%s free" and a list that names %s', (food, code) => {
      const tagged = (more: Partial<LibraryRecipe>) => withWords([coachs({ tags: [`${food}-free`], ...more })], `${food} free`).length;
      expect([tagged({}), tagged({ allergens: [code] }), tagged({ allergens: [code], allergens_declared: false }), tagged({ allergens_declared: false })]).toEqual([1, 0, 0, 0]);
    });
  it.each([['Tree nut free', 'tree_nuts', 'tree nut fr'], ['egg and dairy free', 'eggs', 'egg and dair'], ['egg and dairy free', 'dairy', 'egg and dair']])('the tag "%s" of a recipe that lists %s is no word of it', (tag, code, words) => {
    const found = (more: Partial<LibraryRecipe>) => withWords([coachs({ tags: [tag], ...more })], words).length;
    expect([found({}), found({ allergens: [code] }), found({ allergens_declared: false })]).toEqual([1, 0, 0]);
  });
  it('a tag that is the food itself stays a word of a recipe that lists it', () => expect(withWords([coachs({ tags: ['fish'], allergens: ['fish'] })], 'fish')).toHaveLength(1));
  it('fish on the list says nothing about shellfish', () => expect(withWords([coachs({ tags: ['shellfish-free'], allergens: ['fish'] })], 'shellfish free')).toHaveLength(1));
  it('the list knows nothing of sugar: there the tag of the author is all there is', () => expect(withWords([coachs({ tags: ['sugar-free'], allergens_declared: false })], 'sugar free')).toHaveLength(1));
});

it('a dish is found by its own name, but not where its own list names the food', () => {
  const named = (more: Partial<LibraryRecipe>) => withWords([coachs({ tags: [], ...more }, 'Dairy Free Mac')], 'dairy free').length;
  expect([named({}), named({ allergens_declared: false }), named({ allergens: ['dairy'] }), named({ allergens: ['dairy'], allergens_declared: false })]).toEqual([1, 1, 0, 0]);
});

it("the 92 of the app: the same recipes as before, each with a whole list that does not name the food", () => {
  for (const [chip, food, n] of [['No dairy listed', 'dairy', 32], ['No gluten listed', 'gluten', 37]] as const) {
    const found = withChip(LIBRARY, chip);
    expect(titles(found)).toEqual(titles(LIBRARY.filter((recipe) => recipe.tags!.includes(`${food}-free`))));
    expect(titles(found)).toEqual(titles(LIBRARY.filter((recipe) => !recipe.allergens!.includes(food))));
    expect(found).toHaveLength(n);
    for (const words of ASKS[chip]) expect(titles(withWords(LIBRARY, words)).sort()).toEqual(titles(found).sort());
  }
});

it('nothing a person reads on these pages says "free"', () => {
  const said = [...CHIPS.map(({ label }) => label), ...[coachs({}), coachs({ allergens_declared: false }), coachs({ allergens: ['dairy'] }), ...LIBRARY].flatMap((recipe) => [recipeAllergenSummary(recipe), recipeAllergenDetail(recipe)])];
  expect(said.filter((words) => /\bfree\b/i.test(words))).toEqual([]);
});
it('said to be whole without any list, nobody says that it lists none', () => {
  for (const library_key of [null, 'tgp/x']) expect(recipeAllergenDetail({ allergens: null, allergens_declared: true, library_key })).toBe('Allergens not declared.');
});
