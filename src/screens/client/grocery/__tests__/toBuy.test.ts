/** SHOP-V1-M: what one buys of a food of the one list: the portions of all meals and recipes added first, then rounded up once. */
import { readItem, toBuy } from '../amounts';

type Part = [quantity: number | null, unit?: string, grams?: number | null, size?: string | null];
const say = (name: string, ...parts: Part[]) => {
  const food = toBuy(parts.map(([quantity, unit = '', grams = null, size = null]) => readItem({ name, quantity, unit, size, grams, words: null })));
  return [food.name, food.amount];
};
it.each([
  ['packs to whole ones', say('kidney beans', [0.75, 'can', null, '15 oz'], [1, 'can', null, '15 oz'], [1.25, 'can', null, '15 oz']), ['kidney beans', '3 cans (15 oz)']],
  ['six sixths, rounded by the server, are one and not two', say('egg', ...Array.from({ length: 6 }, (): Part => [0.166667])), ['egg', '1']],
  ['pounds to a quarter, ounces to whole ones', [say('chicken breast', [0.2, 'lb'], [0.5, 'lb'])[1], say('pork tenderloin', [2.666667, 'oz'], [6.666667, 'oz'], [4, 'oz'])[1]], ['3/4 lb', '14 oz']],
  ['a week of a plan in grams is bought in pounds, as the recipes are; under a pound it says what the plan says',
    [say('apple', ...Array.from({ length: 7 }, (): Part => [180, 'g']))[1], say('oats', ...Array.from({ length: 7 }, (): Part => [30, 'g']))[1], say('bread', [0.5, 'kg'], [200, 'g'])[1]], ['3 lb', '210 g', '1 3/4 lb']],
  ['half a pound is 227 g in grams: added up it stays whole and half pounds',
    [[4, 227], [7, 227], [2, 227], [4, 113]].map(([days, g]) => say('chicken breast', ...Array.from({ length: days }, (): Part => [g, 'g']))[1]), ['2 lb', '3 1/2 lb', '1 lb', '1 lb']],
  ['a weight that is really over it is the next quarter, so nobody buys too little',
    [[4, 228], [7, 228], [7, 130]].map(([days, g]) => say('chicken breast', ...Array.from({ length: days }, (): Part => [g, 'g']))[1]), ['2 1/4 lb', '3 3/4 lb', '2 1/4 lb']],
  ['cups to a quarter, spoons to a half', [say('celery', [0.25, 'cup'], [0.166667, 'cup'], [0.125, 'cup'])[1], say('rice vinegar', [0.666667, 'tbsp'], [1.666667, 'tbsp'], [1, 'tbsp'])[1]], ['3/4 cup', '3 1/2 tbsp']],
  ['under a tablespoon, a pinch, or no amount in the text: the name alone', [say('dried thyme', [0.5, 'tsp'])[1], say('salt', [1, 'pinch'])[1], say('salt', [null])[1]], [null, null, null]],
  ['fresh food by the piece, by the weight the recipes give', say('bell pepper', [0.5, 'cup', 75], [2, '', 300]), ['bell peppers', '3']],
])('%s', (_, got, wanted) => expect(got).toEqual(wanted));
