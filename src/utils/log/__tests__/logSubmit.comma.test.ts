/** DECISION on growth-project-mobile#1253, point 5: a number typed with a comma in the client's own Enter manually. */
import { enqueue } from '../../../services/foodLogQueue';
import { submitManualLogOffline } from '../logSubmit';

jest.mock('../../../services/foodLogQueue', () => ({ enqueue: jest.fn(async () => undefined), getQueueLength: jest.fn(async () => 0) }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: jest.fn() }, foodApi: {}, logApi: {} }));

const typed = { foodName: 'Stew', calories: '420', protein: '30', carbs: '35', fat: '16', quantity: '1', unit: 'serving', date: '2026-12-25', mealType: 'lunch' as const };
const stored = () => (jest.mocked(enqueue).mock.calls[0][0] as unknown as { food: Record<string, unknown> }).food;
beforeEach(() => jest.mocked(enqueue).mockClear());

it.each([['1,200', 1200], ['1,200.5', 1200.5], ['10,5', 10.5], ['0,375', 0.375], ['420', 420], ['0', 0]])('%s in the box Calories is stored as %p', async (calories, number) => {
  await submitManualLogOffline({ ...typed, calories });
  expect(stored().calories).toBe(number);
});

it.each([['calories', 'Calories'], ['protein', 'Protein'], ['carbs', 'Carbs'], ['fat', 'Fat']])('%s with a comma nobody can read: the form says so and nothing is stored', async (box, label) => {
  for (const words of ['1,2000', '12,34,5', '1.200,5']) {
    await expect(submitManualLogOffline({ ...typed, [box]: words })).rejects.toThrow(`${label} must be zero or a positive number.`);
  }
  expect(enqueue).not.toHaveBeenCalled();
});

it('a portion of 1,200 g is twelve hundred grams', async () => {
  await submitManualLogOffline({ ...typed, quantity: '1,200', unit: 'g' });
  expect(stored()).toMatchObject({ serving_description: '1200 g', serving_size_grams: 1200 });
});
