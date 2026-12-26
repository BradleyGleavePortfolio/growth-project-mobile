/**
 * LS seat, round 1 of #1267. Red at b31d60f4. A search for "egg free" is answered with recipes that hold eggs: every word
 * is looked for by itself, and "free" stands in the tags dairy-free and gluten-free. On main the search asked for the text
 * as a whole and found nothing. Right for "dairy free" and "gluten free", which are tags.
 */
import { withWords, type LibraryRecipe } from '../recipeLibraryLo2p2';

const dish = (title: string, allergens: string[], tags: string[], ingredients: string[]): LibraryRecipe => ({ id: title, title, allergens, allergens_declared: true, tags, ingredients, library_key: `tgp/${title}`, created_by_id: null });
const LIST = [
  dish('Cheese omelet', ['eggs', 'dairy'], ['breakfast', 'gluten-free'], ['3 large eggs', '1 oz cheddar']),
  dish('Satay bowl', ['peanuts', 'soy'], ['dinner', 'dairy-free'], ['2 tbsp peanut butter', '1 tbsp soy sauce']),
  dish('Walnut oatmeal', ['tree_nuts'], ['breakfast', 'dairy-free'], ['1/2 cup oats', '2 tbsp walnuts']),
  dish('White fish', ['fish'], ['dinner', 'gluten-free', 'dairy-free'], ['2 fish fillets']),
  dish('Rice and beans', [], ['dinner', 'dairy-free', 'gluten-free'], ['1 cup rice', '1 can beans']),
];
const found = (words: string) => withWords(LIST, words);

it.each([['egg free', 'eggs'], ['peanut free', 'peanuts'], ['nut free', 'tree_nuts'], ['nut free', 'peanuts'], ['soy free', 'soy'], ['fish free', 'fish']])(
  'a search for "%s" is never answered with a recipe that lists %s', (words, allergen) => {
    expect(found(words).filter((r) => r.allergens!.includes(allergen)).map((r) => r.title)).toEqual([]);
  });
it('"dairy free" and "gluten free" find what the chips find', () => {
  expect(found('dairy free').map((r) => r.title)).toEqual(['Satay bowl', 'Walnut oatmeal', 'White fish', 'Rice and beans']);
  expect(found('gluten free dinner').map((r) => r.title)).toEqual(['White fish', 'Rice and beans']);
});
