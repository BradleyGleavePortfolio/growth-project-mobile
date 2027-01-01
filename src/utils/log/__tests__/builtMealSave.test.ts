// BOWL-PHONE: what one tap on "Log to lunch" sends, for which key, and the usual as a food.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { builtMealApi, foodApi, logApi } from '../../../services/api';
import { flush, readQueue } from '../../../services/foodLogQueue';
import * as userCache from '../../../lib/userCache';
import type { BuiltMeal, Menu } from '../../../lib/builtMeal/types';
import { totalOf } from '../../../lib/builtMeal/rules';
import { useClientStore } from '../../../store/clientStore';
import { changeBuiltMeal, partFood, saveBuiltMeal, usualFood } from '../builtMealSave';
import { buildFoodPayload } from '../logSubmit';
import { forgetSaveKeys } from '../saveKey';

jest.spyOn(userCache, 'readUserCacheSync').mockReturnValue({ id: 'me' } as never);
const menu: Menu = { ...jest.requireActual('../../../lib/builtMeal/__tests__/fixtures/chipotle.json'), version: 'v1' };
const meal: BuiltMeal = { start: 'supergreens', picks: [{ part: 'chicken', amount: 'normal' }, { part: 'steak', amount: 'normal' }] };
const save = (more = {}) => ({ menu, meal, date: '2027-01-04', mealType: 'lunch' as const, ...more });
const log = jest.spyOn(builtMealApi, 'log');
const change = jest.spyOn(builtMealApi, 'change');
const create = jest.spyOn(foodApi, 'create');
const held = jest.fn();
const total = totalOf(menu, meal);
const entry = { id: 'e1', meal_type: 'lunch', quantity_multiplier: 1, food_item_id: 'f1', client_uuid: 'k',
  food_item: { id: 'f1', name: 'Chipotle bowl', calories: 170, protein_g: 27, carbs_g: 2, fat_g: 7, tags: ['built', 'built:chipotle'], serving_description: 'Supergreens, half chicken, half steak' } };

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
  forgetSaveKeys();
  useClientStore.setState({ holdAnsweredFoods: held } as never);
  log.mockResolvedValue({ data: { entry, built: {} } } as never);
});

it('online: the picks and the menu of the client, one key, no sum; the answered line counts in the day', async () => {
  await saveBuiltMeal(save({ makeUsual: true }), true);
  const [body, key] = log.mock.calls[0];
  expect(body).toEqual({ date: '2027-01-04', meal_type: 'lunch', chain: 'chipotle', version: 'v1', start: 'supergreens', picks: meal.picks, usual: true });
  expect(key).toMatch(/^pfl_/);
  expect(held.mock.calls[0][0]).toMatchObject([{ id: 'e1', foodName: 'Chipotle bowl', calories: 170, mealType: 'lunch', foodItem: { built_at: 'chipotle' } }]);
});

it('an answer that is lost: the next tap, with no signal now, keeps the meal under the same key, and it is one line', async () => {
  log.mockRejectedValueOnce(new Error('Network Error'));
  await expect(saveBuiltMeal(save(), true)).rejects.toThrow('Network Error');
  await saveBuiltMeal(save(), false);
  const [waiting] = await readQueue();
  expect(waiting).toMatchObject({ id: log.mock.calls[0][1], kind: 'manual', built: { chain: 'chipotle', picks: meal.picks },
    shown: { name: 'Chipotle bowl', calories: total.kcal, protein_g: total.protein_g } });
  await flush();
  expect(new Set(log.mock.calls.map(([, key]) => key)).size).toBe(1);
  expect(create).not.toHaveBeenCalled();
});

it('the same meal a second time, after an answer, is a second line', async () => {
  await saveBuiltMeal(save(), true);
  await saveBuiltMeal(save(), true);
  expect(log.mock.calls[0][1]).not.toBe(log.mock.calls[1][1]);
});

it('a change sends the picks to its line, and no day, meal or key', async () => {
  change.mockResolvedValue({ data: {} } as never);
  await changeBuiltMeal('e1', { menu, meal: { start: 'soft-tacos', count: 3, picks: [] } });
  expect(change.mock.calls).toEqual([['e1', { chain: 'chipotle', version: 'v1', start: 'soft-tacos', count: 3, picks: [] }]]);
});

it('"off" is said as it stands, online, without a signal and on a change; where nothing was asked nothing is said', async () => {
  await saveBuiltMeal(save({ makeUsual: false }), true);
  await saveBuiltMeal(save({ makeUsual: false }), false);
  await flush();
  expect(log.mock.calls.map(([body]) => body.usual)).toEqual([false, false]);
  change.mockResolvedValue({ data: {} } as never);
  await changeBuiltMeal('e1', { menu, meal, makeUsual: false });
  expect(change.mock.calls[0][1]).toMatchObject({ usual: false });
  await saveBuiltMeal(save(), true);
  expect(log.mock.calls[2][0]).not.toHaveProperty('usual');
});

it('the usual is logged as the food it is, and a part by itself as a food with its own numbers', () => {
  expect(usualFood({ food_item_id: 'f1', chain: 'chipotle', chain_name: 'Chipotle', name: 'Chipotle bowl', words: 'Supergreens, chicken', meal,
    kcal: 185, protein_g: 32, carbs_g: 1, fat_g: 7, last: null })).toEqual({ id: 'f1', name: 'Chipotle bowl', calories: 185, protein: 32, carbs: 1, fat: 7,
    brand: 'Chipotle', serving_size: 'Supergreens, chicken', nutrient_basis: 'PER_SERVING' });
  expect(buildFoodPayload(partFood(menu, menu.parts.chicken))).toMatchObject({ name: 'Chicken', brand_or_restaurant: 'Chipotle', serving_description: '4 oz',
    nutrient_basis: 'PER_SERVING', calories: 180, protein_g: 32 });
});
