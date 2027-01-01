/**
 * SEARCH-2: how many it is for, the longest time, lactose and seafood, a dish on rice and slips in short words, over the
 * app's 92 recipes and the next sixteen. Each search is held against the plain one that means the same.
 */
import library from '../__fixtures__/library92.json';
import next from '../__fixtures__/libraryNew16.json';
import { listedAllergens } from '../recipeAllergens';
import { withWords, type LibraryRecipe } from '../recipeLibrary';

// Each recipe takes 5 to 180 minutes in all, in turn.
const LIBRARY: LibraryRecipe[] = [...library, ...next].map((one, i) => ({
  ...one, id: one.title, library_key: `tgp/${one.title}`, prep_time_min: 5, cook_time_min: (i % 8) * 25,
}));
const found = (typed: string) => withWords(LIBRARY, typed);
const titles = (typed: string) => found(typed).map(({ title }) => title);
const minutes = ({ prep_time_min, cook_time_min }: LibraryRecipe) => Number(prep_time_min) + Number(cook_time_min);

it.each([
  ['dinner for two', 'dinner'], ['dinner for 2', 'dinner'], ['dinner for one', 'dinner'], ['dinner for 4 people', 'dinner'], ['breakfast for the family', 'breakfast'],
  ['tacos for two', 'tacos'], ['no dairy dinner for two', 'no dairy dinner'],
  ['30 minutes max', '30 minutes'], ['30 min max', '30 minutes'], ['max 30 minutes', '30 minutes'], ['maximum 30 minutes', '30 minutes'], ['up to 30 minutes', '30 minutes'],
  ['no more than 30 minutes', '30 minutes'], ['at most 30 min', '30 minutes'], ['dinner 30 minutes max', 'dinner 30 minutes'],
  ['two hours', '2 hours'], ['under 2 hours', '2 hours'], ['2 hr max', '2 hours'], ['1.5 hours', '90 minutes'], ['1 1/2 hours', '90 minutes'],
  ['lactose free', 'dairy free'], ['lactose-free breakfast', 'dairy free breakfast'], ['no lactose', 'no dairy'], ['without lactose', 'without dairy'], ['lactose intolerant', 'dairy free'],
  ['gluten and lactose free', 'gluten and dairy free'],
  ['seafood free', 'fish and shellfish free'], ['no seafood', 'no fish and shellfish'], ['dinner without seafood', 'dinner without fish and shellfish'], ['seafood fr', 'seafood free'],
  ['chicken on rice', 'chicken rice'], ['chicken over rice', 'chicken rice'], ['chiken on rice', 'chicken rice'],
  ['steek', 'steak'], ['salid', 'salad'], ['chicken salid', 'chicken salad'], ['tunna', 'tuna'],
])('"%s" shows what "%s" shows, in the same order', (typed, meant) => {
  expect(titles(typed)).toEqual(titles(meant));
  expect(titles(typed).length).toBeGreaterThan(0);
});

it('a longest time holds for each dish, beyond one hour too', () => {
  for (const [typed, most] of [['30 minutes max', 30], ['90 minutes', 90], ['2 hours', 120], ['3 hours', 180]] as const) {
    const quick = LIBRARY.filter((recipe) => minutes(recipe) <= most && !recipe.tags!.includes('overnight'));
    expect([typed, titles(typed).sort()]).toEqual([typed, quick.map(({ title }) => title).sort()]);
  }
  expect(titles('90 minutes').length).toBeLessThan(titles('2 hours').length);
});

it('nothing of a food that is asked away is shown, and a slip beside an ask stays unread', () => {
  for (const [typed, ...away] of [['lactose free', 'dairy'], ['no lactose dinner', 'dairy'], ['lactose intolerant', 'dairy'], ['seafood free', 'fish', 'shellfish'], ['no seafood', 'fish', 'shellfish'], ['no nuts or seafood', 'fish', 'shellfish', 'tree_nuts'], ['seafood f', 'fish', 'shellfish']]) {
    expect([typed, found(typed).filter((recipe) => listedAllergens(recipe).some((code) => away.includes(code))).map(({ title }) => title)]).toEqual([typed, []]);
    expect(titles(typed).length).toBeGreaterThan(0);
  }
  for (const typed of ['no tunna', 'tunna free', 'tunna fr', 'salmom fr', 'dinner for two shrip fr', 'without tunna', 'non seafood', 'on seafood', 'no seafod', 'salmon on rice', 'eggs on rice', 'eggs on toast', 'lactose']) expect([typed, titles(typed)]).toEqual([typed, []]);
});

it('"seafood" is fish and shellfish, and what was read before is read as before', () => {
  expect(found('seafood').length).toBeGreaterThan(10);
  expect(found('seafood').filter((recipe) => !listedAllergens(recipe).some((code) => code === 'fish' || code === 'shellfish'))).toEqual([]);
  expect([titles('seafood').includes('Shrimp Pineapple Fajitas'), titles('seafood').includes('Salmon Wrap')]).toEqual([true, true]);
  expect([titles('dinner for 2 minutes'), titles('for two'), titles('pears')]).toEqual([[], [], []]); // no time, no dish and no "peas"
});
