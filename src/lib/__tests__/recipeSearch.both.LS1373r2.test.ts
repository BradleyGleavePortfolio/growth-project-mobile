/**
 * BTEST, LS round 2 of growth-project-mobile#1373. An ask to stay away from a food never brings the dishes with that food: two foods
 * with a slash between them, and a picture from the keyboard in the place of a word. On main each of these finds nothing.
 */
import library from '../__fixtures__/library92.json';
import { withWords, type LibraryRecipe } from '../recipeLibrary';

const LIBRARY: LibraryRecipe[] = library.map((recipe) => ({ ...recipe, id: recipe.title, library_key: `tgp/${recipe.title}` }));
const holding = (words: string, food: RegExp) => withWords(LIBRARY, words).filter(({ ingredients }) => (ingredients ?? []).some((line) => food.test(String(line)))).map(({ title }) => title);
const NUTS = /almond|walnut|pecan|cashew|peanut/i;

it.each<[string, RegExp]>([
  ['no dairy/walnuts', NUTS], ['walnuts/dairy free', NUTS], ['walnuts/dairy-free', NUTS], ['without dairy/walnuts', NUTS], ['no gluten/almonds', NUTS],
  ['almonds/gluten free', NUTS], ['peanut butter/dairy free', NUTS], ['no dairy/salmon', /salmon/i], ['no dairy/tuna', /tuna/i], ['no gluten/cheese', /cheese/i], ['no dairy/tofu', /tofu/i],
])('"%s" shows no dish with either', (words, food) => { expect(holding(words, food)).toEqual([]); });

it.each<[string, RegExp]>([
  ['\u{1F95C} free', NUTS], ['no \u{1F95C}', NUTS], ['\u{1F6AB} peanuts', NUTS], ['\u274C nuts', NUTS], ['\u{1F6AB} salmon', /salmon/i], ['no \u{1F95A}', /\beggs?\b/i], ['\u{1F95A} free', /\beggs?\b/i],
])('"%s" shows no dish with it', (words, food) => { expect(holding(words, food)).toEqual([]); });
