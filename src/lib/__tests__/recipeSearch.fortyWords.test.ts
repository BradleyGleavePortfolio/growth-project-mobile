/**
 * RECIPES-READY-M: forty things a person types over the app's own 92 recipes (title, tags and ingredients of the server's file). The
 * list and what each one means were written down before a result was looked at (records repo, alm/seat-notes-RECIPES-READY-M, 4f22d2ab).
 * `first` names the dishes that must stand on top, `holds` all that must be found, each read here without the search's own rule;
 * `last` may come under them: a word that only ends like the one typed, or two words that stand apart in the recipe.
 */
import library from '../__fixtures__/library92.json';
import { withWords, type LibraryRecipe } from '../recipeLibrary';

const LIBRARY: LibraryRecipe[] = library.map((recipe) => ({ ...recipe, id: recipe.title, library_key: `tgp/${recipe.title}` }));
type Meaning = { first?: RegExp; holds?: RegExp | RegExp[]; tags?: string[]; last?: RegExp };
const FORTY: [typed: string, meaning: Meaning][] = [
  ['eggs', { first: /\beggs?\b/i, holds: /\beggs?\b/i }],
  ['beans', { first: /\bbeans?\b/i, holds: /\bbeans?\b/i }],
  ['apples', { first: /\bapples?\b/i, holds: /\bapple(s|sauce)?\b/i, last: /pineapple/i }],
  ['soups', { first: /\bsoups?\b/i, holds: /\bsoups?\b/i }],
  ['salads', { first: /\bsalads?\b/i, holds: /\bsalads?\b/i }],
  ['chicken dinner', { first: /\bchicken\b/i, holds: /\bchicken\b/i, tags: ['dinner'] }],
  ['potatoes', { first: /\bpotato(es)?\b/i, holds: /\bpotato(es)?\b/i }],
  ['omelets', { first: /\bomelets?\b/i, holds: /\bomelets?\b/i }],
  ['wraps', { first: /\bwraps?\b/i, holds: /\bwraps?\b/i }],
  ['tacos', { first: /\btacos?\b/i, holds: /\btacos?\b/i }],
  ['berries', { first: /\bberr(y|ies)\b/i, holds: /berr(y|ies)\b/i }],
  ['smoothies', { first: /\bsmoothies?\b/i, holds: /\bsmoothies?\b/i }],
  ['oats', { first: /\boats?\b/i, holds: /\boats?\b/i }],
  ['pancakes', { first: /\bpancakes?\b/i, holds: /\bpancakes?\b/i }],
  ['salmon', { first: /\bsalmon\b/i, holds: /\bsalmon\b/i }],
  ['shrimps', { first: /\bshrimps?\b/i, holds: /\bshrimps?\b/i }],
  ['tuna', { first: /\btuna\b/i, holds: /\btuna\b/i }],
  ['turkey', { first: /\bturkey\b/i, holds: /\bturkey\b/i }],
  ['ground beef', { first: /\bground beef\b/i, holds: /\bground beef\b/i, last: /\bbeef\b/i }],
  ['rice', { first: /\brice\b/i, holds: /\brice\b/i }],
  ['rice bowls', { first: /\brice bowls?\b/i, holds: /\brice bowls?\b/i }],
  ['chicken and rice', { first: /\bchicken\b/i, holds: [/\bchicken\b/i, /\brice\b/i] }],
  ['pasta', { first: /\bpasta\b/i, holds: /\bpasta\b/i }],
  ['quick breakfast', { tags: ['quick', 'breakfast'] }],
  ['high protein snacks', { tags: ['high-protein', 'snack'], last: /\bseaweed snack\b/i }],
  ['low carb dinner', { tags: ['low-carb', 'dinner'] }],
  ['vegetarian lunches', { tags: ['vegetarian', 'lunch'] }],
  ['sandwiches', { first: /\bsandwich(es)?\b/i, holds: /\bsandwich(es)?\b/i }],
  ['tomatoes', { first: /\btomato(es)?\b/i, holds: /\btomato(es)?\b/i }],
  ['peas', { first: /\bpeas?\b/i, holds: /\bpeas?\b/i, last: /\bchickpeas?\b/i }],
  ['yogurt', { first: /\byogurt\b/i, holds: /\byogurt\b/i }],
  ['cottage cheese', { first: /\bcottage cheese\b/i, holds: /\bcottage cheese\b/i }],
  ['sweet potatoes', { first: /\bsweet potato(es)?\b/i, holds: /\bsweet potato(es)?\b/i, last: /\bpotato(es)?\b/i }],
  ['mushrooms', { first: /\bmushrooms?\b/i, holds: /\bmushrooms?\b/i }],
  ['egg recipes', { first: /\beggs?\b/i, holds: /\beggs?\b/i }],
  ['overnight oats', { first: /\bovernight oats\b/i, holds: /\boats?\b/i, tags: ['overnight'] }],
  ['stir fry', { first: /\bstir-fry\b/i, holds: /\bstir[- ]fry\b/i }],
  ['muffins', { first: /\bmuffins?\b/i, holds: /\bmuffins?\b/i }],
  ['pizza', { holds: /\bpizzas?\b/i }],
  ['ham', { first: /\bham\b/i, holds: /\bham\b/i }],
];
const text = ({ title, tags, ingredients }: LibraryRecipe) => [title, ...(tags ?? []), ...(ingredients ?? [])].join('\n');
const titles = (list: LibraryRecipe[]) => list.map((recipe) => recipe.title);

it('they are forty, over the 92 recipes', () => expect([new Set(FORTY.map(([typed]) => typed)).size, LIBRARY.length]).toEqual([40, 92]));

it.each(FORTY)('"%s": its dishes, all of them, the ones that are named so on top', (typed, { first, holds = [], tags = [], last }) => {
  const all = [holds].flat();
  const meant = LIBRARY.filter((recipe) => all.every((food) => food.test(text(recipe))) && tags.every((tag) => recipe.tags!.includes(tag)));
  const named = meant.filter((recipe) => first?.test(recipe.title));
  const found = titles(withWords(LIBRARY, typed));
  expect({ 'on top': found.slice(0, named.length).sort() }).toEqual({ 'on top': titles(named).sort() });
  expect({ found: found.slice(0, meant.length).sort() }).toEqual({ found: titles(meant).sort() });
  expect({ 'under them': found.slice(meant.length).filter((title) => !last?.test(text(LIBRARY.find((recipe) => recipe.title === title)!))) }).toEqual({ 'under them': [] });
});

it('letter by letter: from the third letter on "No matches" never stands where a dish is still to come', () => {
  const empty = FORTY.flatMap(([typed]) => (withWords(LIBRARY, typed).length === 0 ? [] : Array.from({ length: typed.length - 2 }, (_, i) => typed.slice(0, i + 3)).filter((part) => withWords(LIBRARY, part).length === 0)));
  expect(empty).toEqual([]);
});

/** Dishes made up for the rule itself, in the order the server sent them. */
const dish = (title: string, ...ingredients: string[]): LibraryRecipe => ({ id: title, title, tags: [], ingredients });

it.each([['egg', 'eggs'], ['potato', 'potatoes'], ['berry', 'berries'], ['loaf', 'loaves']])('one %s and many %s are one word, also at the end of a longer one', (one, many) => {
  for (const [typed, stands] of [[one, many], [many, one], [one, one], [many, many]]) {
    expect(titles(withWords([dish(`${one}xyz`), dish('plain'), dish(`wild${stands}`), dish(stands)], typed))).toEqual([stands, ...(typed === one ? [`${one}xyz`] : []), `wild${stands}`]);
  }
});
it('two letters are no end of a word', () => expect(withWords([dish('Baked Salad', '1 roasted beet')], 'ed')).toEqual([]));
it('all the words in the title, then the words together in one line, then the rest; in each part the title that says more of them', () => {
  const list = [dish('Stew', '1 beef bone', '1 lb ground pork'), dish('Beef Pie', '1 tsp ground cumin'), dish('Meatballs', '1 lb ground beef'), dish('Beef Tacos', '1 lb ground beef'), dish('Beef, Freshly Ground', 'salt')];
  expect(titles(withWords(list, 'ground beef'))).toEqual(['Beef, Freshly Ground', 'Beef Tacos', 'Meatballs', 'Beef Pie', 'Stew']);
});
it('"black beans": every dish that holds them stands before a dish with other beans and black pepper', () => {
  const found = withWords(LIBRARY, 'black beans').map((recipe) => /\bblack beans?\b/i.test(text(recipe)));
  expect(found).toEqual([...found].sort((a, b) => Number(b) - Number(a)));
  expect([found.filter(Boolean).length, found.length > found.filter(Boolean).length]).toEqual([LIBRARY.filter((recipe) => /\bblack beans?\b/i.test(text(recipe))).length, true]);
});
