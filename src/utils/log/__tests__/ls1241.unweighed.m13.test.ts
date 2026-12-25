jest.mock('../mealFoods', () => jest.requireActual('../mealFoods_m13'));
/** LS lens, round 1 on growth-project-mobile#1241, C1: a typed portion nobody weighed has 0 g (logSubmit.ts, buildManualPayload): it is no "0 g". */
import { mapFoodItem } from '../mapFoodItem';
import { mealLine } from '../mealFoods';

it.each([['200 grams', 1, '200 grams'], ['200 grams', 2, '2 x 200 grams'], ['1 bowl', 1, '1 bowl']])('"%s", %p of it, reads "%s"', (serving_description, quantity, portion) => {
  const typed = mapFoodItem({ id: 'mine', name: 'Curry', nutrient_basis: 'PER_SERVING', calories: 500, protein_g: 30, carbs_g: 40, fat_g: 20, serving_description, serving_size_grams: 0 });
  expect(mealLine(typed, quantity, 'serving')).toMatchObject({ kcal: 500 * quantity, portion });
});
