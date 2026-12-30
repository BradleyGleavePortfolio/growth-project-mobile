/**
 * RECIPES-READY-M, fix round 1. A person who writes that they stay away from a food never gets the dishes that hold it, whatever way they
 * write it: "No matches" is an answer, the opposite is not. Over the 92 recipes of the app, each with its own list of allergens.
 */
import library from '../__fixtures__/library92.json';
import { listedAllergens } from '../recipeAllergens';
import { withWords, type LibraryRecipe } from '../recipeLibrary';

const LIBRARY: LibraryRecipe[] = library.map((recipe) => ({ ...recipe, id: recipe.title, library_key: `tgp/${recipe.title}` }));
const titles = (words: string) => withWords(LIBRARY, words).map(({ title }) => title);
const FOODS: [typed: string, listed: RegExp][] = [['peanuts', /peanuts/], ['peanut', /peanuts/], ['nuts', /nuts/], ['nut', /nuts/], ['tree nuts', /tree nuts/], ['eggs', /eggs/], ['egg', /eggs/], ['fish', /fish/],
  ['shellfish', /shellfish/], ['soy', /soy/], ['sesame', /sesame/], ['milk', /dairy/], ['dairy', /dairy/], ['gluten', /gluten/], ['wheat', /gluten/]];
/** One row, one kind: marks behind and between; glued or half typed; words in front; words behind; in a list; not known, so nothing. */
const WAYS = [
  '%s free|%s free.|%s  free|"%s free"|(%s free)|[%s free]|%s free?|%s free!|%s free...|%s free\u2026|%s\u2013free|%s\u2014free|%s\u2011free|%s_free|%s/free|%s:free|%s: free|%s - free|%s*free*|%s (free)|%s\u200bfree|%s\u00adfree|%s\u00a0free',
  '%sfree|%sfree snacks|%sless|%s-less|%s less|%s-free snacks|snacks, %s free.|%s f|%s fr|%s fre|%s freee|%s, free|%s+free|%s & free|%s is free',
  'no %s|no %s.|no. %s|no: %s|no "%s"|no \u2018%s\u2019|no-%s|no/%s|non %s|non-%s|non\u2011%s|not %s|without %s.|without: %s|without any %s|w/o %s|w/o. %s|w/ o %s|W/O %s|wo %s|w.o. %s|w/out %s|free of %s.|free from: %s|snacks free of %s|less %s|low %s|cut %s|-%s|- %s|\u2212%s|!%s',
  '%s no|%s: no|%s w/o|%s without|%s not|free %s|free, %s|fre %s',
  'no egg, %s|no dairy, %s|no dairy; %s|no dairy. %s|no dairy / %s|no dairy %s|no dairy and %s|no dairy + %s|no chicken, rice or %s|%s free/dairy free|dairy free / %s free.|dairy free, no %s.|dairy/%s free|dairy & %s free.|dairy+%s free|recipes without %s.|dinner (no %s)|no %s dinner|no %s, dinner',
  '%s allergy|allergic to %s|avoid %s|skip %s|except %s|can\u2019t eat %s|doesn\'t contain %s|contains no %s|zero %s|minus %s|%s-safe|%s substitute|nothing with %s|instead of %s',
].flatMap((row) => row.split('|'));

it.each(WAYS)('"%s", for each food of the nine: no dish that lists it', (way) => {
  const opposite = FOODS.flatMap(([food, listed]) => withWords(LIBRARY, way.split('%s').join(food)).filter((recipe) => listed.test(listedAllergens(recipe).join(' '))).map(({ title }) => `${food}: ${title}`));
  expect(opposite).toEqual([]);
});

it.each([['dairy', 32], ['gluten', 37]])('%s: as many as its chip holds, however it is written', (food, count) => {
  const ways = [...WAYS.slice(0, 15), '%sfree', '%s fre', 'no %s.', 'no. %s', 'non-%s', 'without %s.', 'w/o %s', 'w/ o %s', 'wo %s', 'free of %s.', 'free from: %s', '-%s', '\u2212%s', 'recipes without %s.', '%s -free', 'recipes free of %s.', 'recipes free from %s'];
  expect(ways.map((way) => [way, titles(way.replace('%s', food)).length])).toEqual(ways.map((way) => [way, count]));
});
it('two foods asked away, with any mark between', () => {
  const both = titles('dairy free gluten free').sort();
  expect(both.length).toBeGreaterThan(5);
  for (const words of ['dairy free / gluten free', 'dairy-free, gluten-free.', 'dairy/gluten free', 'no dairy, gluten', 'no dairy; no gluten', 'dairyfree glutenfree', 'dairy + gluten free']) expect([words, titles(words).sort()]).toEqual([words, both]);
});
it('a food that is no allergen of the nine: nothing, never the food', () => {
  for (const words of ['almond free.', 'no almonds.', 'without almonds', 'almonds without', 'free almonds', 'no dairy, onion', 'no dairy; onion.', 'w/o almonds', '-almonds']) expect([words, titles(words)]).toEqual([words, []]);
  expect(titles('almonds')).not.toEqual([]);
});
it('what is no refusal is still found, with any mark', () => {
  expect(titles('"chicken"')).toEqual(titles('chicken'));
  expect(titles('chicken.')).toEqual(titles('chicken'));
  expect(titles('no dairy, dinner').sort()).toEqual(titles('dairy free dinner').sort());
  expect(titles('no dairy, dinner').length).toBeGreaterThan(5);
  expect(titles('no-stir peanut butter')).toEqual([]); // "no stir" is read as an ask to stay away: nothing is the safe side
  for (const words of ['nonfat', 'boneless', 'low sodium soy sauce', 'unsweetened soy milk', 'low carb', 'free']) expect([words, titles(words).length > 0]).toEqual([words, true]);
});
it('a name that says it as one phrase, and a food asked away behind it', () => {
  const bites: LibraryRecipe = { id: 'b', title: 'No-Bake Bites', created_by_id: null, tags: ['gluten-free'], allergens: [], allergens_declared: true, ingredients: ['1 cup oats'] };
  for (const words of ['no bake', 'no bake, gluten free', 'no bake and gluten free', 'no bake no gluten']) expect([words, withWords([bites], words).length]).toEqual([words, 1]);
});
it.each(['...', '(', '-', '&', ','])('"%s" alone is in no recipe', (words) => expect(titles(words)).toEqual([]));
it('a long text that was pasted is answered at once', () => {
  const at = Date.now();
  for (const words of ['egg ', 'no dairy, eggs ', 'egg and ', 'chicken or ', 'free ']) titles(words.repeat(1000));
  expect(Date.now() - at).toBeLessThan(1500);
});

describe('a tag that names more than one food is held to the whole list', () => {
  const coachs = (more: Partial<LibraryRecipe>): LibraryRecipe[] => [{ id: 'c', title: 'Bowl', created_by_id: 'coach', allergens: [], allergens_declared: true, ingredients: ['1 cup rice'], ...more }];
  it.each([['Dairy/Gluten Free', 'dairy', 'no gluten'], ['Dairy, egg free', 'eggs', 'no dairy'], ['dairy & egg-free', 'eggs', 'free']])('"%s" on a dish that lists %s is no word of it', (tag, code, words) => {
    expect(withWords(coachs({ tags: [tag], allergens: [code] }), words)).toEqual([]);
    expect(withWords(coachs({ tags: [tag], allergens: [code] }), tag.slice(0, 5))).toEqual([]);
  });
});
