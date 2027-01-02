// BOWL-PHONE: the real Food day, its Add sheet and the builder's route in one stack, over a made-up server that adds the picks
// up with the menu's own rules. A program counts the taps: the order says ten the first time and two the next.
import React from 'react';
import { ActionSheetIOS, Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import api, { builtMealApi, foodApi, logApi, waterApi } from '../../../../services/api';
import { clearQueue, readQueue } from '../../../../services/foodLogQueue';
import { authEvents } from '../../../../utils/authEvents';
import { mealWords, startOf, totalOf } from '../../../../lib/builtMeal/rules';
import type { BuiltMeal, Menu } from '../../../../lib/builtMeal/types';
import { useClientStore } from '../../../../store/clientStore';
import { addDays, getTodayString } from '../../../../utils/date';
import LogScreen from '../../LogScreen';
import BuiltMealScreen from '../BuiltMealScreen';

const mockPhoto = { uri: 'file:///cache/made-up.jpg', width: 1200, height: 900, mimeType: 'image/jpeg' };
jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: async () => ({ granted: true }),
  launchCameraAsync: async () => ({ canceled: false, assets: [mockPhoto] }),
  UIImagePickerPreferredAssetRepresentationMode: { Compatible: 'compatible' },
}));
const mockDelete = jest.fn();
jest.mock('expo-file-system/legacy', () => ({
  FileSystemUploadType: { BINARY_CONTENT: 0 },
  getInfoAsync: async () => ({ exists: true, size: 2_000_000 }),
  deleteAsync: async (uri: string) => mockDelete(uri),
  uploadAsync: async () => ({ status: 200, headers: {}, body: '' }),
}));
let mockOnline = true;
let mockStyleC = false;
jest.mock('../../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../../config/featureFlags');
  // Read at each render; a getter in a spread would be read once, here.
  const flags = { ...real.featureFlags };
  Object.defineProperty(flags, 'foodPlanChecklist', { enumerable: true, get: () => mockStyleC });
  return { ...real, featureFlags: flags };
});
jest.mock('../../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => mockOnline }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'me' }) }));
jest.mock('../../../../lib/userCache', () => ({ ...jest.requireActual('../../../../lib/userCache'), readUserCacheSync: () => ({ id: 'me' }) }));
jest.mock('../../../../hooks/useMacroTargets', () => ({ useMacroTargets: () => ({ calories: 2000, protein: 160, carbs: 200, fat: 70 }) }));
jest.mock('../../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../../components/tour/TourTip', () => () => null);
jest.mock('../../kitchen/KitchenMenu', () => ({ ...jest.requireActual('../../kitchen/KitchenMenu'), FoodDayMenu: () => null }));

const file = (key: string): Menu => ({ ...jest.requireActual(`../../../../lib/builtMeal/__tests__/fixtures/${key}.json`), version: 'v1' });
const chipotle = file('chipotle');
const index = { chains: [{ key: 'chipotle', name: 'Chipotle', also: ['chipolte'], numbers: true, version: 'v1' }, { key: 'quiet', name: 'Corner Grill', also: [], numbers: false }] };
const owners: BuiltMeal = { start: 'supergreens', picks: [] };
const answer = (data: unknown) => Promise.resolve({ data }) as never;
const noSignal = () => Promise.reject(new Error('Network Error')) as never;

/** The made-up server: the lines of today, the built meals by food, and the first of a chain as its usual. */
let lines: Record<string, unknown>[] = [];
let yesterday: Record<string, unknown>[] = [];
let meals: Record<string, Record<string, unknown>> = {};
const built = (body: Record<string, unknown>) => {
  const meal = { start: body.start, count: body.count, picks: body.picks } as BuiltMeal;
  const { without: _w, ...sum } = totalOf(chipotle, meal);
  const words = mealWords(chipotle, meal);
  const food_item_id = `f-${words}`;
  return (meals[food_item_id] ??= { food_item_id, chain: 'chipotle', chain_name: 'Chipotle', name: startOf(chipotle, meal)?.line, words, ...meal, count: null, ...sum, usual: Object.keys(meals).length === 0 });
};
const line = (id: string, meal_type: unknown, food_item_id: unknown, key?: string) => {
  const m = meals[food_item_id as string];
  return { id, meal_type, food_item_id, quantity_multiplier: 1, original_quantity: 1, original_unit: 'serving', client_uuid: key, user_id: 'me', logged_at: new Date().toISOString(),
    food_item: { id: food_item_id, name: m.name, calories: m.kcal, protein_g: m.protein_g, carbs_g: m.carbs_g, fat_g: m.fat_g, nutrient_basis: 'PER_SERVING',
      brand_or_restaurant: 'Chipotle', serving_description: m.words, tags: ['built', 'built:chipotle'] } };
};

const Stack = createNativeStackNavigator();
let taps = 0;
const tap = async (find: () => unknown) => { taps += 1; await act(async () => { fireEvent.press(find() as never); }); };
const label = (words: string | RegExp) => screen.getByLabelText(words);
async function openApp() {
  await render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <NavigationContainer>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="FoodDay">{({ navigation, route }) => (
            <LogScreen editEntry={(route.params as { editEntry?: string })?.editEntry} onEditEntry={() => navigation.setParams({ editEntry: undefined } as never)} />
          )}</Stack.Screen>
          <Stack.Screen name="BuiltMeal" component={BuiltMealScreen} />
        </Stack.Navigator>
      </NavigationContainer>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(mockStyleC ? screen.getByTestId('food-day-first-lunch') : screen.getAllByText('Add food')[1]).toBeTruthy());
}
const addToLunch = () => tap(() => (mockStyleC ? screen.getByTestId('food-day-first-lunch') : screen.getAllByText('Add food')[1]));
const typed = async (words: string) => {
  const box = await screen.findByPlaceholderText('Search foods...');
  await act(async () => { fireEvent.changeText(box, words); });
};
/** The owner's own bowl, as the drawing counts it: supergreens, chicken and steak, no beans or rice, all toppings. */
async function buildOwnersBowl() {
  await tap(() => screen.getByTestId('chain-build'));
  await waitFor(() => expect(screen.queryByTestId('chain-door-build')).toBeNull());
  await tap(() => label(/^Supergreens, /));
  await tap(() => label(/^Chicken, /));
  await tap(() => label(/^Steak, /));
  await tap(() => screen.getByTestId('built-next'));
  await tap(() => screen.getByTestId('built-next'));
  await tap(() => label(/^All nine toppings/));
  await tap(() => screen.getByTestId('built-next'));
  await tap(() => screen.getByTestId('built-log'));
}

const search = jest.spyOn(foodApi, 'search');
const chains = jest.spyOn(foodApi, 'chains');
const logBuilt = jest.spyOn(builtMealApi, 'log');
const change = jest.spyOn(builtMealApi, 'change');
const open = jest.spyOn(builtMealApi, 'open');
const logFood = jest.spyOn(logApi, 'logFood');

beforeEach(async () => {
  await AsyncStorage.clear();
  await clearQueue();
  jest.clearAllMocks();
  await act(async () => { authEvents.emit('logout'); });
  mockOnline = true;
  mockStyleC = false;
  taps = 0;
  lines = [];
  yesterday = [];
  meals = {};
  useClientStore.getState().reset?.();
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(api, 'get').mockImplementation(() => answer(null));
  jest.spyOn(logApi, 'getDaily').mockImplementation((date) => answer({ date, entries: date === getTodayString() ? [...lines] : date === addDays(getTodayString(), -1) ? yesterday : [] }));
  jest.spyOn(waterApi, 'getDaily').mockImplementation(() => answer({ total_ml: 0, logs: [] }));
  search.mockImplementation(() => new Promise(() => undefined));
  chains.mockImplementation(() => answer(index));
  jest.spyOn(foodApi, 'chainMenu').mockImplementation(() => answer(chipotle));
  jest.spyOn(builtMealApi, 'usuals').mockImplementation(() => answer({ usuals: Object.values(meals).filter((m) => m.usual)
    .map((m) => ({ ...m, last: { date: getTodayString(), meal_type: 'lunch' } })) }));
  logBuilt.mockImplementation((body, key) => {
    const m = built(body);
    const entry = line(`e${lines.length + 1}`, body.meal_type, m.food_item_id, key);
    lines.push(entry);
    return answer({ entry, built: m });
  });
  logFood.mockImplementation((body) => {
    const entry = line(`e${lines.length + 1}`, body.meal_type, body.food_item_id, body.client_uuid);
    lines.push(entry);
    return answer(entry);
  });
  open.mockImplementation((id) => answer(meals[id]));
  change.mockImplementation((id, body) => {
    const m = built(body);
    lines = lines.map((l) => (l.id === id ? line(id, l.meal_type, m.food_item_id) : l));
    return answer({ entry: lines.find((l) => l.id === id), built: m });
  });
});

it('ten taps the first time, two the next: one line each, with the numbers of the picks', async () => {
  await openApp();
  await addToLunch();
  await typed('chipotle');
  // The card stands while the server has not answered the search.
  expect(screen.getByTestId('chain-door-build')).toBeTruthy();
  await buildOwnersBowl();
  expect(taps).toBe(10);
  await waitFor(() => expect(screen.queryByTestId('built-meal')).toBeNull());
  expect(logBuilt).toHaveBeenCalledTimes(1);
  expect(logBuilt.mock.calls[0][0]).toMatchObject({ date: getTodayString(), meal_type: 'lunch', chain: 'chipotle', start: 'supergreens' });
  expect(useClientStore.getState().foodLogs.map((l) => [l.foodName, l.calories, l.protein])).toEqual([['Chipotle bowl', 910, 46]]);

  yesterday = lines;
  lines = [];
  await act(async () => { await useClientStore.getState().refreshShownDay('me', getTodayString()); });
  taps = 0;
  await addToLunch();
  expect(await screen.findByText('Your usual at Chipotle')).toBeTruthy();
  // Yesterday's lunch was that very bowl: it is offered once, not as Repeat too.
  await waitFor(() => expect(screen.getByLabelText(/^Chipotle bowl, /)).toBeTruthy());
  expect(screen.queryByText(/^Repeat/)).toBeNull();
  expect(screen.getByTestId('chain-usual-leaves').props.children).toBe('Leaves 1,090 kcal and 114 g protein today.');
  await tap(() => screen.getByTestId('chain-usual-log'));
  expect(taps).toBe(2);
  await waitFor(() => expect(logFood).toHaveBeenCalledTimes(1));
  expect(logFood.mock.calls[0][0]).toMatchObject({ meal_type: 'lunch', quantity_multiplier: 1, food_item_id: lines[0].food_item_id });
  expect(useClientStore.getState().foodLogs.map((l) => [l.foodName, l.calories])).toEqual([['Chipotle bowl', 910]]);
});

// USUAL-AGAIN: the usual of a restaurant too: two taps in one frame log it once, and Undo takes it out again.
it.each([['with a signal', true], ['without a signal', false]])('"Log it" on the usual, tapped twice, is one line, and Undo takes it out: %s', async (_what, online) => {
  built({ ...owners });
  const remove = jest.spyOn(logApi, 'deleteEntry').mockImplementation((id) => { lines = lines.filter((l) => l.id !== id); return answer({}); });
  await openApp();
  await waitFor(async () => expect(await AsyncStorage.getItem('chain_menus_me')).toContain('chipotle'));
  await screen.unmount();
  mockOnline = online;
  await openApp();
  await addToLunch();
  await act(async () => { const button = screen.getByTestId('chain-usual-log'); fireEvent.press(button); fireEvent.press(button); });
  expect(await screen.findByText(`${online ? '' : 'Saved offline. '}Chipotle bowl added to Lunch.`)).toBeTruthy();
  expect(online ? lines : await readQueue()).toHaveLength(1);
  await tap(() => screen.getByTestId('food-again-action'));
  expect(await screen.findByText('Removed from Lunch.')).toBeTruthy();
  expect(lines).toEqual([]);
  expect(await readQueue()).toEqual([]);
  expect(remove).toHaveBeenCalledTimes(online ? 1 : 0);
});

it('without a signal, on another day than the menu came: the same ten taps, and the meal waits under its key', async () => {
  await openApp();
  await waitFor(async () => expect(await AsyncStorage.getItem('chain_menus_me')).toContain('chipotle'));
  await screen.unmount();
  await act(async () => { authEvents.emit('logout'); });
  mockOnline = false;
  chains.mockImplementation(noSignal);
  await openApp();
  await addToLunch();
  await typed('chipolte');
  await buildOwnersBowl();
  expect(taps).toBe(10);
  await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('Saved offline', 'Chipotle bowl will sync to your log when you reconnect.'));
  expect(logBuilt).not.toHaveBeenCalled();
  expect(await readQueue()).toMatchObject([{ kind: 'manual', shown: { name: 'Chipotle bowl', calories: 910 }, built: { chain: 'chipotle', start: 'supergreens' } }]);
});

it('a tap on the line in the day opens its parts; the change rewrites that line', async () => {
  const first = built({ ...owners, picks: [{ part: 'chicken', amount: 'normal' }] });
  lines = [line('e1', 'lunch', first.food_item_id)];
  first.usual = false;
  await openApp();
  await tap(() => screen.getByLabelText(/Chipotle bowl/));
  await waitFor(() => expect(screen.getByText('Supergreens')).toBeTruthy());
  expect(screen.getByText('Chicken')).toBeTruthy();
  expect(open).toHaveBeenCalledWith(first.food_item_id);
  await tap(() => screen.getByTestId('built-log'));
  await waitFor(() => expect(change).toHaveBeenCalledWith('e1', { chain: 'chipotle', version: 'v1', start: 'supergreens', picks: [{ part: 'chicken', amount: 'normal' }] }));
  await waitFor(() => expect(screen.queryByTestId('built-meal')).toBeNull());
  expect(lines).toHaveLength(1);

  // "Move or delete" leads to today's sheet of a logged food.
  await tap(() => screen.getByLabelText(/Chipotle bowl/));
  await waitFor(() => expect(screen.getByText('Move or delete')).toBeTruthy());
  await tap(() => screen.getByText('Move or delete'));
  await waitFor(() => expect(screen.getByTestId('log-edit-sheet')).toBeTruthy());
  expect(screen.getByText('Delete entry')).toBeTruthy();
});

it('on the Style C day it is the same: ten taps, one line with what is in it, and a tap opens it', async () => {
  mockStyleC = true;
  await openApp();
  await addToLunch();
  await typed('chipotle');
  await buildOwnersBowl();
  expect(taps).toBe(10);
  await waitFor(() => expect(screen.queryByTestId('built-meal')).toBeNull());
  expect(await screen.findByText('Chipotle bowl')).toBeTruthy();
  expect(screen.getByText(String(lines[0] && (lines[0].food_item as { serving_description: string }).serving_description))).toBeTruthy();
  await tap(() => screen.getByTestId('food-day-first-lunch'));
  await waitFor(() => expect(screen.getByTestId('built-meal')).toBeTruthy());
});

it('a line whose picks do not come opens the sheet of any logged food, not an empty page', async () => {
  const first = built({ ...owners, picks: [{ part: 'chicken', amount: 'normal' }] });
  lines = [line('e1', 'lunch', first.food_item_id)];
  first.usual = false;
  open.mockImplementation(noSignal);
  await openApp();
  await tap(() => screen.getByLabelText(/Chipotle bowl/));
  await waitFor(() => expect(screen.getByTestId('log-edit-sheet')).toBeTruthy());
});

it('a save that fails stays on the page, says so, and the next tap sends the same key', async () => {
  await openApp();
  await addToLunch();
  await typed('chipotle');
  logBuilt.mockImplementationOnce(noSignal);
  await buildOwnersBowl();
  await waitFor(() => expect(screen.getByText(/Check (your|the) connection/)).toBeTruthy());
  await tap(() => screen.getByTestId('built-log'));
  await waitFor(() => expect(screen.queryByTestId('built-meal')).toBeNull());
  expect(logBuilt.mock.calls[1][1]).toBe(logBuilt.mock.calls[0][1]);
});

/** The iPhone's camera, from the open Add sheet: the photo stands there and waits for the next food. */
async function photoOnTheSheet() {
  jest.spyOn(api, 'post').mockImplementation(() => answer({ upload_url: 'https://storage.example.test/up', key: 'k1', expires_at: new Date(Date.now() + 600_000).toISOString() }));
  const attach = jest.spyOn(api, 'put').mockImplementation(() => answer({ entry_id: 'e1', photo: null }));
  const menu = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation(() => undefined);
  await act(async () => { fireEvent.press(screen.getByRole('button', { name: 'Photo of a meal' })); });
  await act(async () => { menu.mock.calls[0][1](0); });
  expect(await screen.findByText('Photo ready. It goes with the next food you add.')).toBeTruthy();
  return attach;
}

it.each(['chain-build', 'chain-usual-change'])('a photo of the meal taken first goes with the meal built after it (%s)', async (way) => {
  if (way === 'chain-usual-change') built({ ...owners, picks: [{ part: 'chicken', amount: 'normal' }] });
  await openApp();
  await addToLunch();
  const attach = await photoOnTheSheet();
  if (way === 'chain-build') {
    await typed('chipotle');
    await buildOwnersBowl();
  } else {
    await tap(() => screen.getByTestId(way));
    await tap(() => screen.getByTestId('built-log'));
  }
  await waitFor(() => expect(screen.queryByTestId('built-meal')).toBeNull());
  expect(lines).toHaveLength(1);
  expect(attach).toHaveBeenCalledWith('/log/food/e1/photo', expect.objectContaining({ key: 'k1' }));
  expect(Alert.alert).not.toHaveBeenCalled();
});

it('a builder that is left without a meal lets the photo go and says so, then and not before', async () => {
  await openApp();
  await addToLunch();
  await photoOnTheSheet();
  await typed('chipotle');
  await tap(() => screen.getByTestId('chain-build'));
  await waitFor(() => expect(screen.getByTestId('built-meal')).toBeTruthy());
  expect(Alert.alert).not.toHaveBeenCalled();
  expect(mockDelete).not.toHaveBeenCalled();
  await tap(() => label(/^(Back|Close)/));
  await waitFor(() => expect(screen.queryByTestId('built-meal')).toBeNull());
  expect(jest.mocked(Alert.alert).mock.calls).toEqual([['Photo not saved \u2014 add a food to keep it']]);
  expect(mockDelete).toHaveBeenCalledWith(mockPhoto.uri);
});

it('a chain without numbers says so and leads to Enter manually; a menu that has not come yet too', async () => {
  jest.spyOn(foodApi, 'chainMenu').mockImplementation(noSignal);
  search.mockImplementation(() => answer([]) as never);
  await openApp();
  await addToLunch();
  await typed('corner grill');
  // The card is an answer: the search that found nothing does not say "No results found" under it.
  await waitFor(() => expect(screen.getByText('Not found? Enter manually')).toBeTruthy(), { timeout: 3000 });
  expect(screen.queryByText('No results found')).toBeNull();
  expect(screen.getByText('Corner Grill has not published its numbers, so there is no menu to build from. Nothing here is guessed.')).toBeTruthy();
  await typed('chipotle');
  expect(screen.getByTestId('chain-door-coming')).toBeTruthy();
  await tap(() => screen.getByTestId('chain-quick-add'));
  expect(screen.queryByPlaceholderText('Search foods...')).toBeNull();
});

it.each([['an empty body', () => answer('')], ['404', () => Promise.reject(Object.assign(new Error('no'), { response: { status: 404 } })) as never]])(
  'on a server without the builder (%s) nothing of it shows, and the search is as it was', async (_, old) => {
    chains.mockImplementation(old);
    await openApp();
    await addToLunch();
    expect(screen.queryByTestId(/^chain-/)).toBeNull();
    await typed('chipotle');
    expect(screen.queryByTestId(/^chain-/)).toBeNull();
    await waitFor(() => expect(search).toHaveBeenCalledWith('chipotle', 50), { timeout: 3000 });
  });
