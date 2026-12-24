/**
 * The review of growth-project-mobile#1184 (LS lens, round 1): the serving words the server really sends, where the number
 * in front counts the typed unit though another word stands between ("1 oz slice" is the built-in Cheddar cheese, the
 * fried slices are labels of bacon in the server's own kept USDA answer), and those where it counts something else.
 */
import { typedServings } from '../types';

jest.mock('../../../services/api', () => ({}));

it.each<[number, string, string, number]>([
  [2, 'slice', '1 oz slice (28g)', 2],
  [2, 'slice', '1 FRIED SLICE', 2],
  [2, 'slice', '1 PAN FRIED SLICE', 2],
  [4, 'slice', '2 FRIED SLICES', 2],
  [4, 'slice', '2 PAN FRIED SLICES', 2],
  [6, 'slice', '3 PAN FRIED SLICES', 2],
  [2, 'piece', '1 round piece', 2],
])('%p %s of a food whose serving is "%s" is %p servings', (quantity, unit, words, servings) => {
  expect(typedServings(quantity, unit, words)).toBe(servings);
});

it.each<[number, string, string]>([
  [2, 'slice', '1 cup slices'], [2, 'slice', '0.5 cup slices'], [2, 'slice', '3 oz spiral slice'], [2, 'piece', '1 cup pieces'],
  [2, 'piece', '1 cup, small pieces'], [2, 'slice', '1 serving 2 slices'], [2, 'slice', '1 cup (1/8" slices)'],
])('%p %s of a food whose serving is "%s": the number counts something else, so 1 serving', (quantity, unit, words) => {
  expect(typedServings(quantity, unit, words)).toBe(1);
});
