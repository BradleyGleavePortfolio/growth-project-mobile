// FOOD-SEARCH-M: the one label-serving rule, over rows built by the phone's own mapper from server rows. Today's
// shapes are the server at backend e7bc67f1 (food.service.ts:848-905 USDA, :955-985 Open Food Facts); the label
// shape is FOOD-SEARCH-FIX-BE's (CONTRACT 7606948390 on growth-project-backend#1292: an Open Food Facts row with its
// label serving in the existing serving fields and label_serving: true; no other row carries the mark). Made-up rows.
import { hasLabelServing, labelServingFacts } from '../labelServing';
import { calcMacros } from '../macros';
import { mapFoodItem, type RawFoodItem } from '../mapFoodItem';

const per100 = { name: 'Protein shake, chocolate', brand_or_restaurant: 'Fairlife', calories: 44, protein_g: 8.8, carbs_g: 1.8,
  fat_g: 1.3, nutrient_basis: 'PER_100G' as const };
// The label words and grams with no mark: the server never sends the mark on USDA, catalog or stored rows.
const unmarked: RawFoodItem = { ...per100, id: 'off_0000000034001', serving_description: '1 bottle (340 ml)', serving_size_grams: 340 };
// The server's label row: the same fields and its mark (cast: the mark is typed by the fix, FOOD-SEARCH-M-R).
const label = { ...unmarked, label_serving: true } as RawFoodItem;

// FOOD-FIRST: a row the server does not mark says its own portion too, because its page opens on one of it; 100 g stays 100 g.
describe('hasLabelServing: a row with words and grams for one serving, marked or not', () => {
  it.each<[string, RawFoodItem, boolean]>([
    ['a label row (1 bottle (340 ml), 340)', label, true],
    ['a bar in g (1 bar (60 g), 60)', { ...label, id: 'off_0000000060002', serving_description: '1 bar (60 g)', serving_size_grams: 60 }, true],
    ["today's Open Food Facts row ('100g', 100)", { ...unmarked, serving_description: '100g', serving_size_grams: 100 }, false],
    ["a marked '100g' with other grams", { ...label, serving_description: '100g', serving_size_grams: 340 }, true],
    ['a marked label serving of exactly 100 grams', { ...label, serving_size_grams: 100 }, true],
    ['no grams', { ...label, serving_size_grams: undefined }, false],
    ['zero grams', { ...label, serving_size_grams: 0 }, false],
    ['blank words', { ...label, serving_description: '  ' }, false],
    ["a USDA row with its package serving ('1 bottle', 340)", { ...unmarked, id: 'usda_9900001', serving_description: '1 bottle' }, true],
    // MEAL-CLOCK: the server sends 100 where a source gives a piece no weight, so how much it holds is not known.
    ["a USDA bottle with no weight ('1 bottle', 100)", { ...unmarked, id: 'usda_9900001', serving_description: '1 bottle', serving_size_grams: 100 }, false],
    ['a catalog row (118 g)', { ...unmarked, id: '6f1c2a90-0000-4000-8000-00000000b4a1', serving_description: '1 medium (118 g)', serving_size_grams: 118 }, true],
    ['words with no mark that weigh exactly 100 grams (an old import\'s "1 serving")', { ...unmarked, serving_description: '1 serving', serving_size_grams: 100 }, false],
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

  it('a row of 100 g: null', () => {
    expect(labelServingFacts(mapFoodItem({ ...unmarked, serving_description: '100g', serving_size_grams: 100 }))).toBeNull();
  });
});
