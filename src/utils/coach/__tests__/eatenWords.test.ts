/** FAST-FOOD-M (#DYN-E125): a meal as the owner wrote it, "2 eggs, 1 slice turkey bacon": the amount, then the food. */
import { eatenWords } from '../eatenWords';
import type { RecordedFoodEntry } from '../../../api/coachFoodReviewApi';

type Food = Partial<RecordedFoodEntry['food_item']>;
const food = (name: string, qty: number | null, unit: string | null, more: Food = {}): RecordedFoodEntry => ({
  id: name, date: '2027-01-02', meal_type: 'breakfast', quantity_multiplier: 1, original_quantity: qty, original_unit: unit,
  food_item: { name, calories: 1, protein_g: 1, carbs_g: 1, fat_g: 1, ...more },
});
const said = (...foods: RecordedFoodEntry[]) => eatenWords(foods).replace(/\u00A0/g, ' ');

it('the amount and the food, in one sentence', () => {
  expect(said(
    food('Eggs', 2, 'serving', { serving_description: '1 large (50g)' }),
    food('Turkey bacon', 1, 'serving', { serving_description: '1 slice (16g)' }),
  )).toBe('2 large eggs, 1 slice turkey bacon');
  expect(eatenWords([food('Rice', 2, 'cup')])).toBe('2\u00A0cups rice'); // the number and its unit are never torn apart
});

it.each([
  ['one that says a serving in its own words', 2, 'serving', '1 slice (16g)', '2 slices toast'],
  ['a serving with no such words', 2, 'serving', '100 g', '2 servings toast'],
  ['one serving', 1, 'serving', '1 serving (30 g)', '1 serving toast'],
  ['a part of one has no s', 0.5, 'cup', undefined, '0.5 cup toast'],
  ['measures never have one', 6, 'oz', undefined, '6 oz toast'],
  ['fluid ounces are two words', 8, 'serving', '1 fl oz (30 ml)', '8 fl oz toast'],
  ['a size of two words', 2, 'serving', '1 extra large (56 g)', '2 extra large toast'],
  ['a box', 2, 'serving', '1 BOX', '2 boxes toast'],
  ['a patty', 2, 'serving', '1 patty', '2 patties toast'],
  ['no unit saved', 2, null, undefined, '2 servings toast'],
  ['no more than two decimals', 33.333, 'g', undefined, '33.33 g toast'],
  ['no amount saved: the name alone, as it is', null, null, undefined, 'Toast'],
])('%s', (_name, qty, unit, serving_description, words) => expect(said(food('Toast', qty, unit, { serving_description }))).toBe(words));

it('a serving that is the food itself is said once', () => {
  expect(said(food('Eggs', 2, 'serving', { serving_description: '1 egg' }))).toBe('2 eggs');
  expect(said(food('Egg', 3, 'serving', { serving_description: '1 egg (50 g)' }))).toBe('3 eggs');
});

it('a name that is always written large stays so: a brand, a country, a name in capitals', () => {
  expect(said(food('Greek yogurt', 1, 'cup'))).toBe('1 cup Greek yogurt');
  expect(said(food('Protein shake', 1, 'serving', { brand_or_restaurant: 'Premier' }))).toBe('1 serving Protein shake');
  expect(said(food('BBQ chicken', 4, 'oz'))).toBe('4 oz BBQ chicken');
  expect(said(food('McDonald\u2019s fries', 1, 'serving'))).toBe('1 serving McDonald\u2019s fries');
});

it('a name with commas of its own: the foods stand apart with a semicolon', () => {
  expect(said(food('Egg, whole, raw', 2, 'serving', { serving_description: '1 large (50g)' }), food('Banana', 1, 'serving', { serving_description: '1 medium (118g)' })))
    .toBe('2 large egg, whole, raw; 1 medium banana');
});
