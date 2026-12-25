jest.mock('../quickLog', () => jest.requireActual('../quickLog_m01'));
/**
 * LS lens, round 1 on growth-project-mobile#1241, B1 for a client: one yogurt was logged last week (stored, an id of the server),
 * another of the same name and brand just now (still the catalog's id). On main the search shows both; here only the newer one.
 */
import { mapFoodItem } from '../mapFoodItem';
import { matchLoggedFoods } from '../quickLog';

it('B1: a client who logged two foods of one name finds both, as on main', () => {
  const yogurt = (id: string, calories: number) => mapFoodItem({
    id, name: 'Plain yogurt', brand_or_restaurant: null, calories, protein_g: 4, carbs_g: 5, fat_g: 4, serving_description: '100 g', serving_size_grams: 100, nutrient_basis: 'PER_100G',
  });
  const justNow = yogurt('off_0019962501319', 173);
  const lastWeek = yogurt('5b0b6c1e-0000-4000-8000-000000000001', 76);
  expect(matchLoggedFoods('plain yogurt', [justNow], [lastWeek]).map((f) => f.calories)).toEqual([173, 76]);
});
