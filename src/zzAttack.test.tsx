/** Attacks of the fix round, never merged. */
import { mapFoodItem } from './utils/log/mapFoodItem';
import { matchLoggedFoods, mergeWithLoggedMatches } from './utils/log/quickLog';
import { mealLine, foodsOfMeals } from './utils/log/mealFoods';
jest.mock('./services/api', () => ({ __esModule: true, default: {}, logApi: {}, foodApi: {} }));
const raw = (id: string | undefined, name: string, calories: number | undefined, over = {}) => mapFoodItem({ id, name, calories, protein_g: 10, carbs_g: 5, fat_g: 5, serving_description: '100 g', serving_size_grams: 100, nutrient_basis: 'PER_100G', supports_volume_units: false, ...over });
const ids = (all: { id?: string }[]) => all.map((f) => f.id);
it('one food with a number nobody knows, under two ids, is one', () => {
  const [a, b] = [raw('off_1', 'Bar', undefined), raw('s', 'Bar', undefined)];
  expect(ids(matchLoggedFoods('bar', [a], [b]))).toEqual(['off_1']);
  expect(ids(mergeWithLoggedMatches([a], [b]))).toEqual(['off_1']);
});
it('capitals, spaces and an empty brand do not make another food', () => {
  expect(ids(mergeWithLoggedMatches([raw('a', ' Rolled Oats ', 379, { brand_or_restaurant: '' })], [raw('b', 'rolled oats', 379), raw('c', 'Rolled oats', 379, { brand_or_restaurant: 'Q' })]))).toEqual(['a', 'c']);
});
it('decimals that went through the server are the same food', () => {
  const food = raw('off_1', 'Bar', 0.1 + 0.2, { protein_g: 1 / 3 });
  expect(mergeWithLoggedMatches([food], [JSON.parse(JSON.stringify({ ...food, id: 's' }))])).toHaveLength(1);
});
it('six own foods of one name: five stand there, the sixth comes with the answer', () => {
  const six = Array.from({ length: 6 }, (_, i) => raw(`f${i}`, 'Chicken', 100 + i));
  const own = matchLoggedFoods('chicken', six);
  expect(own).toHaveLength(5);
  expect(ids(mergeWithLoggedMatches(own, six))).toEqual(['f0', 'f1', 'f2', 'f3', 'f4', 'f5']);
});
it('900 own foods of one letter', () => {
  const many = Array.from({ length: 900 }, (_, i) => raw(i % 3 ? `f${i}` : `off_${i}`, `Food ${i % 450}`, 100 + i));
  const from = performance.now(); matchLoggedFoods('food', many, [...many].reverse()); process.stderr.write(`BREAK 900 foods, two lists: ${(performance.now() - from).toFixed(0)} ms\n`);
});
it('a typed food that went through a meal is one with itself', () => {
  const shake = raw('', 'Protein shake', 200, { nutrient_basis: 'PER_SERVING', serving_description: '1 glass', serving_size_grams: 0 });
  const meal = (created_at: string) => ({ id: created_at, coach_id: 'c', name: 'm', description: null, calories_kcal: 1, protein_g: 1, carbs_g: 1, fats_g: 1, fiber_g: null, created_at, archived_at: null, items: [JSON.parse(JSON.stringify(mealLine(shake, 2, 'serving')))] });
  const { recent, frequent } = foodsOfMeals([meal('1'), meal('2')]);
  expect([recent.length, matchLoggedFoods('shake', recent, frequent).map((f) => [f.last_quantity, f.last_unit, mealLine(f, 1, 'serving').portion])]).toEqual([1, [[2, 'serving', '1 glass']]]);
});
