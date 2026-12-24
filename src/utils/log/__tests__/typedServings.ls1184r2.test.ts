/**
 * LS seat, round 2 of growth-project-mobile#1184. Serving texts of real labels in the public USDA brand file, from which
 * the server's brand list is built. A length ("1/4 inch"), a weight ("4.3 oz") or a share ("1/8 crust") before a single
 * slice or piece says how big one is, not how many there are, so "2 slices" is two servings, as on main.
 */
import { typedServings } from '../types';

describe('typedServings on labels that say how big one slice is', () => {
  it.each([
    ['1/4 inch slice', 'slice'], ['1/2 inch slice', 'slice'], ['3/8 inch slice', 'slice'], ['0.5 INCH SLICE, 1 COOKIE', 'slice'],
    ['0.5 in Slice', 'slice'], ['2.75 INCH SLICE', 'slice'], ['3.5 INCH SLICE', 'slice'], ['4 INCH SLICE', 'slice'],
    ['1/2 inch piece (55g)', 'piece'], ['2 INCH PIECE', 'piece'],
    ['4.3 oz slice', 'slice'], ['2 oz piece', 'piece'], ['1/8 Crust Slice', 'slice'], ['0.25 PIZZA SLICE', 'slice'],
  ])('two of "%s" are two servings', (words, unit) => {
    expect(typedServings(2, unit, words)).toBe(2);
  });
  it.each([
    ['1 inch slice', 'slice', 2], ['2 HALF INCH SLICES', 'slice', 1], ['2 PAN FRIED SLICES', 'slice', 1], ['1 oz slice (28g)', 'slice', 2],
    ['1/2 slice (85g) per serving', 'slice', 4], ['1/3 piece', 'piece', 6], ['1 cup slices', 'slice', 1], ['3 large slices', 'slice', 0.67],
  ])('stays: two of "%s" (%s) are %d', (words, unit, wanted) => {
    expect(typedServings(2, unit, words)).toBe(wanted);
  });
});
