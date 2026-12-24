/**
 * LO-1184 round 2 (C2 of the AUDIT, not a B): a size, or a part of a whole thing, that stands before the unit is read as how
 * many slices one serving holds. No text of the server's own food files is written so; a brand's label may be. Main opens
 * "2 slices" at 2 for all of these, which is right. 1 serving would do too: never a guess.
 */
import { typedServings } from '../types';

it.each(['1/2 inch slice (57 g)', '0.5 INCH SLICE', '1/8 pizza slice', '1/6 cake slice', '14 inch pizza slice'])('2 slices of a food whose serving is "%s": two servings or one, nothing else', (words) => {
  expect([1, 2]).toContain(typedServings(2, 'slice', words));
});

it.each([['1 oz slice (28g)', 2], ['2 PAN FRIED SLICES', 1], ['1/2 slice', 4], ['1 slice (1/8 of 12" pizza)', 2]])('control, "%s": %d', (words, servings) => {
  expect(typedServings(2, 'slice', words)).toBe(servings);
});
