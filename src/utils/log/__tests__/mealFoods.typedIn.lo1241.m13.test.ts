jest.mock('../mealFoods', () => jest.requireActual('../mealFoods_m13'));
/** LO lens, growth-project-mobile#1241 round 1: the words of a food somebody typed in, made by the app's own form and save. */
import { foodRowFacts } from '../../../components/log/FoodSearchView';
import { enqueue } from '../../../services/foodLogQueue';
import { submitManualLogOffline } from '../logSubmit';
import { mapFoodItem, type RawFoodItem } from '../mapFoodItem';
import { mealLine } from '../mealFoods';

jest.mock('../../../services/foodLogQueue', () => ({ enqueue: jest.fn(async () => undefined), getQueueLength: jest.fn(async () => 0) }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: jest.fn() }, foodApi: {}, logApi: {} }));

/** What Quick add stores for these two boxes ("Portion quantity", "Unit"), read back as a search gives it. */
async function typedIn(quantity: string, unit: string) {
  jest.mocked(enqueue).mockClear();
  await submitManualLogOffline({ foodName: 'Chili', calories: '420', protein: '30', carbs: '35', fat: '16', quantity, unit, date: '2026-12-25', mealType: 'lunch' });
  const { food } = jest.mocked(enqueue).mock.calls[0][0] as unknown as { food: RawFoodItem };
  return mapFoodItem({ ...food, id: 'mine' });
}

it.each([['200', 'g', '200 g', '400 g'], ['200', 'grams', '200 grams', '2 x 200 grams'], ['1', 'gram', '1 gram', '2 x 1 gram'], ['1', 'bowl', '1 bowl', '2 x 1 bowl'], ['1', 'serving', '1 serving', '2 x 1 serving'], ['8', 'oz', '8 oz', '2 x 8 oz']])(
  '%s %s: one is "%s", two are "%s"', async (quantity, unit, one, two) => {
    const food = await typedIn(quantity, unit);
    const [line, twice] = [mealLine(food, 1, 'serving'), mealLine(food, 2, 'serving')];
    process.stdout.write(`TYPED ${quantity} ${unit} | weight ${food.serving_size_grams} | search row: ${foodRowFacts(food).line} | line: ${line.portion}, ${line.kcal} kcal | two: ${twice.portion}, ${twice.kcal} kcal\n`);
    expect([line.portion, twice.portion]).toEqual([one, two]);
  });
