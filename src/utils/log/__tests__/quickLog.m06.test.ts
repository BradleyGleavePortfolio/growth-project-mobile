jest.mock('../quickLog', () => jest.requireActual('../quickLog_m06'));
/**
 * FOOD-SPEED-124: repeating a past meal logs the same foods with the same
 * saved portions, and foods already in the client's log are matched while
 * typing (ignoring the amount words of "2 eggs" or "150 g chicken").
 */
jest.mock('../../../services/api', () => ({
  __esModule: true,
  logApi: { logFood: jest.fn() },
}));

import { logApi } from '../../../services/api';
import { matchLoggedFoods, mergeWithLoggedMatches, repeatPastMeal, formatPortion } from '../quickLog';
import { typedServings, type SearchResult } from '../types';
import { mapFoodItem } from '../mapFoodItem';
import { useClientStore } from '../../../store/clientStore';

const logFood = logApi.logFood as jest.MockedFunction<typeof logApi.logFood>;

const food = (id: string, name: string, extra: Partial<SearchResult> = {}): SearchResult => ({
  id, name, calories: 100, protein: 1, carbs: 1, fat: 1, nutrient_basis: 'PER_100G', ...extra,
});

describe('repeatPastMeal', () => {
  beforeEach(() => logFood.mockReset());

  const meal = {
    date: '2026-10-05',
    calories: 333,
    entries: [
      { foodItemId: 'food-oats', name: 'Rolled oats', calories: 227.4, quantityMultiplier: 0.6, originalQuantity: 60, originalUnit: 'g' },
      { foodItemId: 'food-banana', name: 'Banana', calories: 105, quantityMultiplier: 1.18, originalQuantity: 1, originalUnit: 'serving' },
    ],
  };

  it('logs every food into the chosen day and meal with its exact saved portion', async () => {
    logFood.mockResolvedValue({ data: {} } as never);
    const result = await repeatPastMeal(meal, '2026-10-06', 'breakfast');
    expect(result).toEqual({ added: 2, failedNames: [] });
    expect(logFood).toHaveBeenCalledTimes(2);
    expect(logFood).toHaveBeenCalledWith({
      date: '2026-10-06', meal_type: 'breakfast', food_item_id: 'food-oats',
      quantity_multiplier: 0.6, original_quantity: 60, original_unit: 'g', client_uuid: expect.stringMatching(/^pfl_/),
    });
    expect(logFood).toHaveBeenCalledWith({
      date: '2026-10-06', meal_type: 'breakfast', food_item_id: 'food-banana',
      quantity_multiplier: 1.18, original_quantity: 1, original_unit: 'serving', client_uuid: expect.stringMatching(/^pfl_/),
    });
  });

  it('names the foods that did not save instead of reporting the whole meal as added', async () => {
    logFood.mockResolvedValueOnce({ data: {} } as never).mockRejectedValueOnce(new Error('Network Error'));
    const result = await repeatPastMeal(meal, '2026-10-06', 'lunch');
    expect(result).toEqual({ added: 1, failedNames: ['Banana'] });
  });
});

describe('matchLoggedFoods', () => {
  const recent = [food('food-eggs', 'Eggs, whole', { last_quantity: 2, last_unit: 'serving' }), food('food-oats', 'Rolled oats')];
  const frequent = [food('food-oats', 'Rolled oats'), food('food-chicken', 'Chicken breast')];

  it('matches logged foods by name while ignoring the typed amount', () => {
    expect(matchLoggedFoods('2 eggs', recent, frequent).map((f) => f.id)).toEqual(['food-eggs']);
    expect(matchLoggedFoods('150g chicken', recent, frequent).map((f) => f.id)).toEqual(['food-chicken']);
    expect(matchLoggedFoods('oats', recent, frequent)).toHaveLength(1);
    expect(matchLoggedFoods('oats', recent, frequent)[0]).toMatchObject({ from_log: true });
  });

  // LS N2 on growth-project-mobile#1184: a found food logged under the catalog's own id while Frequent still holds the stored one.
  it.each(['usda_171287', 'off_0123', ''])('one food under the id "%s" and under a stored one stands once, the newer row', (id) => {
    const now = [food(id, 'Eggs, whole', { last_quantity: 3, last_unit: 'serving' })];
    expect(matchLoggedFoods('eggs', now, [food('stored', 'Eggs, whole')])).toEqual([{ ...now[0], from_log: true }]);
    expect(matchLoggedFoods('eggs', [food('stored', 'Eggs, whole')], now).map((f) => f.id)).toEqual(['stored']);
  });

  it('two stored foods of one name are two foods', () => {
    expect(matchLoggedFoods('lunch', [food('monday', 'Lunch')], [food('monday', 'Lunch'), food('tuesday', 'Lunch')]).map((f) => f.id)).toEqual(['monday', 'tuesday']);
  });

  // LS B1 on growth-project-mobile#1241: another food of one name and brand is known by its four numbers.
  it.each([['calories', { calories: 9 }], ['protein', { protein: 2 }], ['carbs', { carbs: 2 }], ['fat', { fat: 2 }]])('two foods of one name with other %s are two, typed ones without an id too', (_, other) => {
    for (const [a, b] of [['off_1', 'off_2'], ['off_1', 'stored'], ['', '']]) {
      const [mine, theirs] = [food(a, 'Lunch'), food(b, 'Lunch', other)];
      expect(matchLoggedFoods('lunch', [mine], [theirs, mine])).toEqual([{ ...mine, from_log: true }, { ...theirs, from_log: true }]);
      expect(mergeWithLoggedMatches([mine], [theirs, { ...mine, id: 'off_3' }])).toEqual([mine, theirs]);
    }
  });

  it('five at most, the first of them; once they stand there no further food is read', () => {
    const lunch = (n: number) => Array.from({ length: n }, (_, i) => food(`l${i}`, `Lunch ${i}`));
    const never = Object.defineProperty(food('never', ''), 'name', { get: () => { throw new Error('read'); } });
    expect(matchLoggedFoods('lunch', lunch(3), lunch(5), [never]).map((f) => f.id)).toEqual(['l0', 'l1', 'l2', 'l3', 'l4']);
    expect(matchLoggedFoods('lunch', lunch(4), lunch(4))).toHaveLength(4);
  });

  it('returns nothing for an amount-only query', () => {
    expect(matchLoggedFoods('2 cups', recent, frequent)).toEqual([]);
  });
});

describe('mergeWithLoggedMatches', () => {
  it('puts logged foods first and drops the same food from the catalog results', () => {
    const logged = [food('food-oats', 'Rolled oats', { from_log: true })];
    const catalog = [food('usda_1', 'Oat bran'), food('food-oats', 'Rolled oats'), food('usda_2', 'Rolled Oats')];
    expect(mergeWithLoggedMatches(logged, catalog).map((f) => f.id)).toEqual(['food-oats', 'usda_1']);
  });
});

// FOOD-PAGES-WEEK-ONE-M, part 8: how many of its own portions the server counted in the typed words.
describe('typed_servings', () => {
  it.each([[2, 2], [0.5, 0.5], [0, undefined], [-1, undefined], ['2', undefined], [NaN, undefined], [undefined, undefined]])('%p from the server is %p', (sent, taken) => {
    expect(mapFoodItem({ id: 'egg', name: 'Egg', typed_servings: sent as number }).typed_servings).toBe(taken);
  });

  const mine = (id: string, serving_size?: string) => food(id, 'Eggs, whole', { serving_size, last_quantity: 1, last_unit: 'serving', from_log: true });
  it.each<[string, SearchResult, Partial<SearchResult>[], number | undefined]>([
    ['the same food by its id', mine('egg', '1 egg'), [{ id: 'egg', serving_size: '1 large (50g)', typed_servings: 2 }], 2],
    ['the same name and the same serving words', mine('old', '1 Large (50g)'), [{ id: 'egg', serving_size: '1 large (50g)', typed_servings: 2 }], 2],
    ['the same name, another portion', mine('old', '1 cup'), [{ id: 'egg', serving_size: '1 large (50g)', typed_servings: 2 }], undefined],
    ['the same name and serving words with other numbers, which stands under it', mine('old', '1 large (50g)'), [{ id: 'egg', calories: 143, serving_size: '1 large (50g)', typed_servings: 2 }], 2],
    ['no serving words on either', mine('old'), [{ id: 'egg', typed_servings: 2 }], undefined],
    ['its own row has no count, another of its name has', mine('egg', '1 egg'), [{ id: 'x', serving_size: '1 egg', typed_servings: 2 }, { id: 'egg', serving_size: '1 egg' }], undefined],
  ])('a food eaten before keeps its row and its place, %s', (_, logged, rows, count) => {
    const found = rows.map((r) => food(r.id ?? '', 'Eggs, whole', r));
    const merged = mergeWithLoggedMatches([food('a', 'Egg white'), logged], [food('b', 'Egg noodles', { typed_servings: 3 }), ...found]);
    expect(merged.map((f) => f.id)).toEqual(['a', logged.id, 'b', ...found.filter((f) => f.calories !== 100).map((f) => f.id)]);
    expect(merged[1]).toEqual(count ? { ...logged, typed_servings: count } : logged);
  });
});

// FOOD-PAGES-WEEK-ONE-M, part 4: a typed unit the food does not offer ("2 slices bacon", the server's 2 and "slice").
describe('typedServings', () => {
  it.each<[number, string, string | undefined, number]>([
    [2, 'slice', '2 slices (16g)', 1], [1, 'slice', '2 slices (16g)', 0.5], [4, 'slice', '2 slices (16g)', 2], [0.5, 'slice', '1 slice', 0.5],
    [2, 'slice', '1 large slice (43 g)', 2], [2, 'piece', '3 pieces', 0.67], [2, 'cup', '1/2 cup (60g)', 4], [2, 'tbsp', '1 tablespoon (15 g)', 2],
    [60, 'g', '30g', 2], [2, 'slice', '1 cup', 1], [2, 'slice', '1 cup slices', 1], [2, 'piece', '2 slices (16g)', 1], [2, 'slice', 'slices', 1],
    [2, 'slice', '0 slices', 1], [2, 'cup', '1/0 cup', 1], [2, 'slice', '', 1], [2, 'slice', undefined, 1],
    // Fix round 1: every serving text of the server's own food files that names the unit further on. Here the number counts it.
    [2, 'slice', '1 oz slice (28g)', 2], [2, 'slice', '1 FRIED SLICE', 2], [2, 'slice', '1 PAN FRIED SLICE', 2], [4, 'slice', '2 FRIED SLICES', 2],
    [4, 'slice', '2 PAN FRIED SLICES', 2], [6, 'slice', '3 PAN FRIED SLICES', 2], [2, 'piece', '1 round piece', 2],
    [2, 'piece', '1 PC.', 2], [6, 'piece', '3 PCS', 2], [4, 'tbsp', '2 tbs', 2], [2, 'slice', '1 pan-fried slice', 2], [2, 'slice', '1 oz. slice', 2],
    // Here it counts something else: a cup, ounces, a serving, or nothing that is said.
    [2, 'slice', '3 oz spiral slice', 1], [2, 'slice', '2 oz slices', 1], [4, 'slice', '2 oz. slices', 1], [2, 'piece', '1 oz pieces', 1], [2, 'slice', '0.5 cup slices', 1],
    [2, 'piece', '1 cup pieces', 1], [2, 'piece', '1 cup, small pieces', 1], [2, 'slice', '1 cup pieces or slices', 1], [2, 'slice', '1 cup (1/8" slices)', 1],
    [2, 'slice', '1 serving 2 slices', 1], [2, 'slice', '1 serving (1 slice)', 1], [2, 'piece', '1 oz crunchy (about 21 pieces)', 1],
    [2, 'slice', '0.25 PIZZA (SLICE)', 1], [2, 'piece', '1 bag pieces', 1], [16, 'oz', '8 fl oz', 1], [2, 'g', '0.5 cup g', 1],
    // Never less than the least amount the box takes.
    [0.01, 'slice', '10 slices', 0.01],
    // MEAL-FOODS-BASE-M (both seats on growth-project-mobile#1184): a length, a weight or a share says how big one slice is, not
    // how many there are. Words of real labels, in the public file the server's brand list is built from.
    [2, 'slice', '1/4 inch slice', 2], [2, 'slice', '3/8 inch slice', 2], [2, 'slice', '0.5 INCH SLICE, 1 COOKIE', 2], [2, 'slice', '0.5 in Slice', 2],
    [2, 'slice', '2.75 INCH SLICE', 2], [2, 'slice', '4 INCH SLICE', 2], [2, 'piece', '1/2 inch piece (55g)', 2], [2, 'piece', '2 INCH PIECE', 2],
    [2, 'slice', '4.3 oz slice', 2], [2, 'piece', '2 oz piece', 2], [2, 'slice', '0.2 OF PIE SLICE', 2], [2, 'slice', '0.25 PIZZA SLICE', 2],
    [2, 'slice', '1/8 pizza slice', 2], [2, 'slice', '1/6 cake slice', 2], [2, 'slice', '14 inch pizza slice', 2], [2, 'slice', '3 cm slice', 2],
    // And these stay: a number that does count, half a slice, a cup or ounces of them.
    [2, 'slice', '1 inch slice', 2], [2, 'slice', '2 HALF INCH SLICES', 1], [2, 'slice', '1/2 slice (85g) per serving', 4], [2, 'piece', '1/3 piece', 6],
    [2, 'slice', '3 large slices', 0.67], [2, 'piece', '0.5 ASSEMBLED PIECE', 4], [2, 'slice', '1 slice (1/8 of 12" pizza)', 2],
  ])('%p %s of a food whose serving is "%s": %p', (quantity, unit, words, servings) => {
    expect(typedServings(quantity, unit, words)).toBe(servings);
  });
});

describe('formatPortion', () => {
  it('reads like a portion', () => {
    expect(formatPortion(1, 'serving')).toBe('1 serving');
    expect(formatPortion(2, 'serving')).toBe('2 servings');
    expect(formatPortion(150, 'g')).toBe('150 g');
  });
});

describe('deleting an entry updates the day at once', () => {
  it('drops the entry and takes its nutrition off the totals before the server answers', () => {
    useClientStore.setState({
      foodLogs: [
        { id: 'a', foodName: 'Rolled oats', calories: 227, protein: 8, carbs: 41, fat: 4 },
        { id: 'b', foodName: 'Banana', calories: 105, protein: 1, carbs: 27, fat: 0 },
      ] as never,
      dailyTotals: { calories: 332, protein: 9, carbs: 68, fat: 4 },
    });
    useClientStore.getState().removeFoodLogLocally('b');
    const state = useClientStore.getState();
    expect(state.foodLogs.map((f) => f.id)).toEqual(['a']);
    expect(state.dailyTotals).toEqual({ calories: 227, protein: 8, carbs: 41, fat: 4 });
  });
});
