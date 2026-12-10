// FOOD-SEARCH-M: the one label-serving rule, over rows built by the phone's own mapper from server rows. Today's
// shapes are the server at backend e7bc67f1 (food.service.ts:848-905 USDA, :955-985 Open Food Facts); the label
// shape is FOOD-SEARCH-FIX-BE's (an off_ row with its label serving in the existing serving fields). Made-up rows.
import { hasLabelServing, labelServingFacts } from '../labelServing';
import { calcMacros } from '../macros';
import { mapFoodItem, type RawFoodItem } from '../mapFoodItem';

const per100 = { name: 'Protein shake, chocolate', brand_or_restaurant: 'Fairlife', calories: 44, protein_g: 8.8, carbs_g: 1.8,
  fat_g: 1.3, nutrient_basis: 'PER_100G' as const };
const label: RawFoodItem = { ...per100, id: 'off_0000000034001', serving_description: '1 bottle (340 ml)', serving_size_grams: 340 };

describe('hasLabelServing: only an off_ row with a label serving other than 100g/100', () => {
  it.each<[string, RawFoodItem, boolean]>([
    ['a label row (1 bottle (340 ml), 340)', label, true],
    ['a bar in g (1 bar (60 g), 60)', { ...label, id: 'off_0000000060002', serving_description: '1 bar (60 g)', serving_size_grams: 60 }, true],
    ["today's Open Food Facts row ('100g', 100)", { ...label, serving_description: '100g', serving_size_grams: 100 }, false],
    ["'100g' with other grams", { ...label, serving_description: '100g', serving_size_grams: 340 }, false],
    ['label words with 100 grams', { ...label, serving_size_grams: 100 }, false],
    ['no grams', { ...label, serving_size_grams: undefined }, false],
    ['zero grams', { ...label, serving_size_grams: 0 }, false],
    ['blank words', { ...label, serving_description: '  ' }, false],
    ["a USDA row with its package serving ('1 bottle', 340)", { ...label, id: 'usda_9900001', serving_description: '1 bottle' }, false],
    ['a catalog row (118 g)', { ...label, id: '6f1c2a90-0000-4000-8000-00000000b4a1', serving_description: '1 medium (118 g)', serving_size_grams: 118 }, false],
    ['a per-serving off_ row', { ...label, nutrient_basis: 'PER_SERVING' }, false],
  ])('%s: %s', (_name, raw, expected) => {
    expect(hasLabelServing(mapFoodItem(raw))).toBe(expected);
  });
});

describe('labelServingFacts: the words as sent and one serving from calcMacros', () => {
  it('the bottle: 1 bottle (340 ml), 150 kcal, 29.9 g protein, the default pick\'s own numbers', () => {
    const row = mapFoodItem(label);
    const one = calcMacros(row, 1, 'serving');
    expect(labelServingFacts(row)).toEqual({ portion: '1 bottle (340 ml)', calories: one.calories, protein: one.protein });
    expect(labelServingFacts(row)).toEqual({ portion: '1 bottle (340 ml)', calories: 150, protein: 29.9 });
  });

  it('any other row: null', () => {
    expect(labelServingFacts(mapFoodItem({ ...label, id: 'usda_9900001' }))).toBeNull();
  });
});
