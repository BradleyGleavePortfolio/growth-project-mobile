/**
 * BTEST, LS round 1 of growth-project-mobile#1373. An ask to stay away from a food keeps its meaning when a mark stands behind it: two
 * spaces on a phone keyboard are ". ", dictation can end with a full stop, and people type quotes, brackets or another dash. Before the
 * change such a search found nothing; since it, it lists the dishes that hold the food.
 */
import library from '../__fixtures__/library92.json';
import { listedAllergens } from '../recipeAllergens';
import { withWords, type LibraryRecipe } from '../recipeLibrary';

const LIBRARY: LibraryRecipe[] = library.map((recipe) => ({ ...recipe, id: recipe.title, library_key: `tgp/${recipe.title}` }));
const FOODS: [typed: string, listed: RegExp][] = [['peanut', /peanuts/], ['nut', /nuts/], ['egg', /eggs/], ['fish', /fish/], ['soy', /soy/], ['sesame', /sesame/], ['milk', /dairy/], ['wheat', /gluten/]];
const TYPED = ['%s free.', '%s free. ', '%s free!', '%s free?', '"%s free"', '(%s free)', '%s\u2013free', '%s\u2011free', 'snacks, %s free.', 'no. %s'];

describe.each(FOODS)('%s', (food, listed) => {
  it.each(TYPED)('"%s" shows no dish that lists it', (words) => {
    const found = withWords(LIBRARY, words.replace('%s', food));
    expect(found.filter((recipe) => listed.test(listedAllergens(recipe).join(' '))).map(({ title }) => title)).toEqual([]);
  });
});
it('and "dairy free." finds what "dairy free" finds', () => {
  const titles = (words: string) => withWords(LIBRARY, words).map(({ title }) => title).sort();
  for (const words of ['dairy free.', '"dairy free"', 'dairy\u2013free', 'no dairy.']) expect(titles(words)).toEqual(titles('dairy free'));
});
