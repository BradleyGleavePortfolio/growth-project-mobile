// BOWL-PHONE: what the builder's pages are told of the day and of a saved meal.
import React from 'react';
import { act, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { builtMealApi, foodApi, logApi } from '../../../../services/api';
import { useClientStore } from '../../../../store/clientStore';
import { addDays, getTodayString } from '../../../../utils/date';
import { authEvents } from '../../../../utils/authEvents';
import type { BuiltMealPagesProps } from '../BuiltMealPages';
import BuiltMealScreen from '../BuiltMealScreen';

const mockPages = jest.fn();
jest.mock('../BuiltMealPages', () => (props: unknown) => { mockPages(props); return null; });
let mockParams: Record<string, unknown> = {};
const mockNavigation = { goBack: jest.fn(), popTo: jest.fn() };
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useRoute: () => ({ params: mockParams }), useNavigation: () => mockNavigation, useFocusEffect: jest.fn() }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'me' }) }));
jest.mock('../../../../lib/userCache', () => ({ ...jest.requireActual('../../../../lib/userCache'), readUserCacheSync: () => ({ id: 'me' }) }));
jest.mock('../../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => true }));
let mockTargets: unknown;
jest.mock('../../../../hooks/useMacroTargets', () => ({ useMacroTargets: () => mockTargets }));

const menu = { ...jest.requireActual('../../../../lib/builtMeal/__tests__/fixtures/chipotle.json'), version: 'v1' };
const today = getTodayString();
const food = (id: string, mealType: string, calories: number, protein: number) => ({ id, mealType, calories, protein, carbs: 0, fat: 0, foodName: id, date: today });
const props = () => mockPages.mock.calls[mockPages.mock.calls.length - 1][0] as BuiltMealPagesProps;
async function show(params: Record<string, unknown>) {
  mockParams = { chain: 'chipotle', date: today, mealType: 'lunch', ...params };
  await render(<BuiltMealScreen />);
  await waitFor(() => expect(mockPages).toHaveBeenCalled());
  await act(async () => undefined);
}

beforeEach(async () => {
  jest.clearAllMocks();
  mockTargets = { calories: 2000, protein: 160, carbs: 200, fat: 70 };
  await AsyncStorage.setItem('chain_menus_me', JSON.stringify({ chains: [{ key: 'chipotle', name: 'Chipotle', also: [], numbers: true, version: 'v1' }], menus: { chipotle: menu }, usuals: [] }));
  useClientStore.setState({ selectedDate: today, hasLoadedDay: true, foodLogs: [food('oats', 'breakfast', 380, 20), food('bowl', 'lunch', 910, 46)] } as never);
  jest.spyOn(builtMealApi, 'open').mockResolvedValue({ data: { start: 'supergreens', picks: [{ part: 'chicken', amount: 'normal' }, { part: 'gone-salsa', amount: 'normal' }] } } as never);
});

it('a new meal: the target, what was eaten and the meals of the day', async () => {
  await show({});
  expect(props()).toMatchObject({ meal: undefined, changing: false, mealLabel: 'Lunch', problem: null, usual: null, day: { today: true, target: { kcal: 2000, protein_g: 160 },
    eaten: { kcal: 1290, protein_g: 66 }, meals: [{ label: 'Breakfast', kcal: 380 }, { label: 'Lunch', kcal: 910 }] } });
});

it('a line that is changed is not counted beside itself, and a part that left the menu is said', async () => {
  await show({ entry: { id: 'bowl', foodItemId: 'f1' } });
  expect(props()).toMatchObject({ changing: true, meal: { start: 'supergreens', picks: [{ part: 'chicken', amount: 'normal' }] }, problem: 'No longer on the menu: gone-salsa.',
    day: { eaten: { kcal: 380, protein_g: 20 }, meals: [{ label: 'Breakfast', kcal: 380 }] } });
  await act(async () => props().onMoveOrDelete?.());
  expect(mockNavigation.popTo).toHaveBeenCalledWith('FoodDay', { editEntry: 'bowl' });
});

it('the switch of the usual: on for the first meal only, off after it was turned off, none on the server of today', async () => {
  const kept = JSON.parse((await AsyncStorage.getItem('chain_menus_me')) ?? '{}');
  await show({});
  expect(props().choice).toBeNull();
  for (const [no_usual, params, first] of [[[], {}, true], [['subway'], {}, true], [['chipotle'], {}, false], [[], { entry: { id: 'bowl', foodItemId: 'f1' } }, false]] as const) {
    await act(async () => { authEvents.emit('logout'); });
    await AsyncStorage.setItem('chain_menus_me', JSON.stringify({ ...kept, no_usual }));
    await show(params);
    expect(props().choice).toEqual({ first });
  }
});

it('LAST-MENDS-3: the foods of the day count as the server adds them, not each one rounded', async () => {
  const oats = { ...food('oats', 'breakfast', 166, 6), quantityMultiplier: 2.34, foodItem: { calories: 71, protein: 2.5 } };
  useClientStore.setState({ foodLogs: [oats, { ...oats, id: 'more' }] } as never);
  await show({});
  expect(props().day?.eaten.protein_g).toBeCloseTo(11.7);
});

it.each([['no target', () => { mockTargets = null; }, {}], ['a day that was not read', () => useClientStore.setState({ hasLoadedDay: false } as never), {}],
  ['another day than the one that is open', () => undefined, { date: '2026-12-01' }]])('%s: nothing is said of what is left', async (_, set, params) => {
  set();
  await show(params);
  expect(props().day).toBeNull();
});

describe('left open past midnight', () => {
  const sent = jest.spyOn(builtMealApi, 'log');
  const meal = { start: 'supergreens', picks: [] };
  beforeEach(() => {
    sent.mockResolvedValue({ data: { entry: { id: 'e1' } } } as never);
    jest.spyOn(foodApi, 'chains').mockImplementation(() => new Promise(() => undefined));
    jest.spyOn(logApi, 'getDaily').mockResolvedValue({ data: { entries: [] } } as never);
  });
  afterEach(() => { jest.useRealTimers(); });
  const nextMorning = () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'queueMicrotask',
      'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback', 'hrtime', 'performance'] });
    jest.setSystemTime(new Date(`${addDays(today, 1)}T08:00:00`));
  };
  const logIt = () => act(async () => props().onLog(meal, false));

  it('a meal begun yesterday and logged this morning is in the new day, as any food', async () => {
    await show({});
    nextMorning();
    await logIt();
    expect(sent.mock.calls[0][0]).toMatchObject({ date: addDays(today, 1), meal_type: 'lunch' });
  });

  it('a day the client chose stays chosen', async () => {
    await show({ date: addDays(today, -2) });
    nextMorning();
    await logIt();
    expect(sent.mock.calls[0][0]).toMatchObject({ date: addDays(today, -2) });
  });
});
