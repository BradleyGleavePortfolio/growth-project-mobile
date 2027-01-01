// BOWL-PHONE: a meal built without a signal waits in the phone's queue and goes with its picks, under the key of its first
// try; what the server refuses for good goes as an ordinary food, so a logged meal never vanishes.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { builtMealApi, foodApi, logApi } from '../api';
import { enqueue, flush, readQueue } from '../foodLogQueue';
import * as userCache from '../../lib/userCache';

jest.spyOn(userCache, 'readUserCacheSync').mockReturnValue({ id: 'me' } as never);
const log = jest.spyOn(builtMealApi, 'log');
const create = jest.spyOn(foodApi, 'create');
const logFood = jest.spyOn(logApi, 'logFood');
const refused = (status: number, code?: string) => Promise.reject(Object.assign(new Error('no'), { response: { status, data: { code } } })) as never;

const numbers = { name: 'Chipotle bowl', calories: 185, protein_g: 32, carbs_g: 1, fat_g: 7 };
const food = { ...numbers, brand_or_restaurant: 'Chipotle', category: 'generic', serving_description: 'Supergreens, chicken', serving_size_grams: 0,
  nutrient_basis: 'PER_SERVING' as const, tags: [], search_aliases: [] };
const day = { date: '2027-01-04', meal_type: 'lunch' as const, quantity_multiplier: 1, original_quantity: 1, original_unit: 'serving' };
const built = { chain: 'chipotle', version: 'v1', start: 'supergreens', picks: [{ part: 'chicken', amount: 'normal' as const }] };
const keep = () => enqueue({ kind: 'manual', food, log: day, shown: numbers, built }, 'pfl_1');

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
  log.mockResolvedValue({ data: { entry: { id: 'e1' } } } as never);
  create.mockResolvedValue({ data: { id: 'f9' } } as never);
  logFood.mockResolvedValue({ data: { id: 'e2' } } as never);
});

it('sends the picks and no sum, with the key of the entry, and then nothing more', async () => {
  await keep();
  expect(await flush()).toMatchObject({ flushed: 1, remaining: 0, parked: 0, days: ['2027-01-04'] });
  expect(log.mock.calls).toEqual([[{ date: '2027-01-04', meal_type: 'lunch', ...built }, 'pfl_1']]);
  await flush();
  expect(log).toHaveBeenCalledTimes(1);
  expect(create).not.toHaveBeenCalled();
  expect(logFood).not.toHaveBeenCalled();
});

it.each([['no answer', undefined], ['a busy server', 503], ['too many asks', 429], ['a sign-in that ended', 401]])('%s: it waits, and goes again with the same key', async (_, status) => {
  await keep();
  log.mockImplementationOnce(() => (status ? refused(status) : Promise.reject(new Error('Network Error')) as never));
  expect(await flush()).toMatchObject({ flushed: 0, remaining: 1, parked: 0 });
  expect(create).not.toHaveBeenCalled();
  await new Promise((r) => setImmediate(r));
  expect(await flush()).toMatchObject({ flushed: 1, remaining: 0 });
  expect(log.mock.calls.map(([, key]) => key)).toEqual(['pfl_1', 'pfl_1']);
});

it.each([['a part that left the menu', 422, 'foods.built.part_unknown'], ['a chain that left', 404, 'foods.built.chain_unknown'], ['an older server', 404, undefined]])(
  '%s: the same meal goes as an ordinary food with the numbers the client saw', async (_, status, code) => {
    await keep();
    log.mockImplementation(() => refused(status, code));
    expect(await flush()).toMatchObject({ flushed: 1, remaining: 0, parked: 0 });
    expect(create).toHaveBeenCalledWith(food);
    expect(logFood).toHaveBeenCalledWith({ ...day, food_item_id: 'f9', client_uuid: 'pfl_1' });
    expect(await readQueue()).toEqual([]);
  });
