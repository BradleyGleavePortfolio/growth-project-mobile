// LO probe, never pushed: a client's whole day on the built page, real screen, store, photo module.
import React from 'react';
import { ActionSheetIOS, Alert, Platform } from 'react-native';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import LogScreen from '../LogScreen';
import { foodApi, logApi, waterApi } from '../../../services/api';
import { useClientStore } from '../../../store/clientStore';
import { addDays, getTodayString } from '../../../utils/date';

jest.useFakeTimers({ now: new Date('2026-11-05T12:00:00'), advanceTimers: true, doNotFake: ['nextTick', 'setImmediate',
  'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'queueMicrotask', 'hrtime',
  'performance', 'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback'] });
afterAll(() => jest.useRealTimers());
const mockUser: { id: string; coach_id?: string } = { id: 'client' };
jest.mock('../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, foodPlanChecklist: true } };
});
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }), useFocusEffect: jest.fn() }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../hooks/useMacroTargets', () => ({ useMacroTargets: () => ({ calories: 2200, protein: 165, carbs: 200, fat: 70 }) }));
jest.mock('../../../macros/macroDisplayStore', () => ({ useMacroDisplayMode: () => 'full' }));
jest.mock('../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => true }));
jest.mock('../../../hooks/useFoodLogQueueSync', () => ({ usePendingFoodLogCount: () => 0 }));
jest.mock('../../../services/foodLogSync', () => ({ syncFoodLogQueue: jest.fn(), notifyPendingFoodLogs: jest.fn().mockResolvedValue(0) }));
const mockPost = jest.fn();
const mockPut = jest.fn();
let mockPlan: unknown[] = [];
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(async (url: string) => ({
    data: url.startsWith('/me/meal-plan') ? { assignments: mockPlan } : url === '/v1/clients/me/coach' ? { name: 'Sam Reid' } : { items: [], nextCursor: null },
  })), post: (...a: unknown[]) => mockPost(...a), put: (...a: unknown[]) => mockPut(...a) },
  foodApi: { search: jest.fn(), create: jest.fn() },
  logApi: { getDaily: jest.fn(), logFood: jest.fn(), updateEntry: jest.fn(), deleteEntry: jest.fn() },
  waterApi: { getDaily: jest.fn(), log: jest.fn(), deleteEntry: jest.fn() },
}));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
const mockCamera = jest.fn();
jest.mock('expo-image-picker', () => ({
  UIImagePickerPreferredAssetRepresentationMode: { Compatible: 'compatible' },
  requestCameraPermissionsAsync: async () => ({ granted: true }),
  launchCameraAsync: (...a: unknown[]) => mockCamera(...a), launchImageLibraryAsync: jest.fn(),
}));
jest.mock('expo-file-system/legacy', () => ({
  FileSystemUploadType: { BINARY_CONTENT: 0 },
  getInfoAsync: async () => ({ exists: true, size: 2000000 }), deleteAsync: jest.fn(async () => undefined),
  uploadAsync: jest.fn(async () => ({ status: 200, headers: {}, body: '' })),
}));

const T = getTodayString(); const Y = addDays(T, -1);
type E = { id: string; date: string; meal_type: string; food_item_id: string; quantity_multiplier: number; logged_at: string; food_item: Record<string, unknown>; user_id: string; original_quantity?: number; original_unit?: string; plan_slot_id?: string };
const foods: Record<string, Record<string, unknown>> = {
  yog: { id: 'yog', name: 'Yogurt, Greek, plain', calories: 220, protein_g: 20, carbs_g: 9, fat_g: 5, nutrient_basis: 'PER_SERVING', serving_size: '1 serving', category: 'generic', tags: ['category:Dairy and Egg Products'] },
  soup: { id: 'soup', name: 'Soup, tomato', calories: 90, protein_g: 2, carbs_g: 20, fat_g: 1, nutrient_basis: 'PER_SERVING', serving_size: '1 cup', category: 'generic', tags: ['category:Soups, Sauces, and Gravies'] },
  cola: { id: 'cola', name: 'Coca-Cola', calories: 140, protein_g: 0, carbs_g: 39, fat_g: 0, nutrient_basis: 'PER_SERVING', serving_size: '1 can', category: 'packaged', tags: ['off:123'] },
};
let entries: E[] = []; let water: { id: string; amount_ml: number; date: string; logged_at: string }[] = []; let n = 0;
const ok = (data: unknown) => ({ data, status: 200, statusText: 'OK', headers: {}, config: {} }) as never;
let alert: jest.SpyInstance; let menu: jest.SpyInstance; let answer: (i: number) => void = () => undefined;
beforeEach(() => {
  jest.clearAllMocks(); n = 0; water = []; mockPlan = []; delete mockUser.coach_id;
  entries = [{ id: 'past', date: Y, user_id: 'client', meal_type: 'lunch', food_item_id: 'soup', quantity_multiplier: 1, logged_at: `${Y}T12:40:00Z`, food_item: foods.soup }];
  jest.replaceProperty(Platform, 'OS', 'ios');
  useClientStore.getState().reset(); useClientStore.getState().setSelectedDate(T);
  jest.mocked(logApi.getDaily).mockImplementation(async (d: string) => {
    const e = entries.filter((x) => x.date === d); const t = (k: string) => e.reduce((s, x) => s + Number(x.food_item[k]) * x.quantity_multiplier, 0);
    return ok({ entries: e, total_calories: t('calories'), total_protein_g: t('protein_g'), total_carbs_g: t('carbs_g'), total_fat_g: t('fat_g') });
  });
  jest.mocked(logApi.logFood).mockImplementation(async (d: any) => { n += 1; const e = { id: `e${n}`, user_id: 'client', logged_at: new Date().toISOString(), ...d, food_item: foods[d.food_item_id] ?? foods.made }; entries.push(e); return ok(e); });
  jest.mocked(logApi.deleteEntry).mockImplementation(async (id: string) => { entries = entries.filter((e) => e.id !== id); return ok({}); });
  jest.mocked(waterApi.getDaily).mockImplementation(async (d: string) => { const l = water.filter((w) => w.date === d); return ok({ total_ml: l.reduce((t, w) => t + w.amount_ml, 0), logs: l }); });
  jest.mocked(waterApi.log).mockImplementation(async (d: any) => { n += 1; const w = { id: `w${n}`, logged_at: '', ...d }; water.push(w); return ok(w); });
  jest.mocked(waterApi.deleteEntry).mockImplementation(async (id: string) => { water = water.filter((w) => w.id !== id); return ok({}); });
  jest.mocked(foodApi.search).mockResolvedValue(ok({ results: Object.values(foods) }));
  jest.mocked(foodApi.create).mockImplementation(async (d: any) => { foods.made = { ...d, id: 'made', category: 'generic', tags: [] }; return ok(foods.made); });
  mockPost.mockResolvedValue({ status: 201, data: { upload_url: 'https://storage.example.test/up?token=made-up', key: 'k1', expires_at: new Date(Date.now() + 600000).toISOString(), expires_in: 600, content_type: 'image/jpeg' } });
  mockPut.mockResolvedValue({ status: 200, data: {} });
  mockCamera.mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///p.jpg', width: 3000, height: 4000, mimeType: 'image/jpeg' }] });
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  menu = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation((_o, cb) => { answer = cb as never; });
});
afterEach(() => jest.restoreAllMocks());
const H = { includeHiddenElements: true } as const;
const open = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><LogScreen /></QueryClientProvider>);
const stands = () => act(async () => { screen.getByTestId('food-search-sheet').props.onShow?.({ nativeEvent: {} }); });
const words = (node: any): string => (typeof node === 'string' ? node : (node.children ?? []).map(words).join(''));
const tiles = () => screen.queryAllByTestId(/^food-drawing-/, H).map((x) => x.props.testID);
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });

it('WALK 1: photo, search, log, the photo goes to that food; the row; removal', async () => {
  await open();
  await fireEvent.press(await screen.findByRole('button', { name: 'Photo of a meal' }));
  await stands();
  expect(menu).toHaveBeenCalledTimes(1);
  const before = words(screen.getByTestId('food-search-frame'));
  await act(async () => { answer(0); }); await settle();
  expect(mockCamera).toHaveBeenCalledTimes(1); expect(mockPost).toHaveBeenCalledTimes(1);
  const after = words(screen.getByTestId('food-search-frame'));
  console.log('SHEET after the pick says anything new:', before !== after, JSON.stringify(after.slice(0, 200)));
  await fireEvent.changeText(screen.getByPlaceholderText('Search foods...'), 'yogurt');
  await waitFor(() => expect(foodApi.search).toHaveBeenCalled());
  await fireEvent.press(await screen.findByText('Yogurt, Greek, plain'));
  await fireEvent.press(screen.getByTestId('quantity-log-food'));
  await waitFor(() => expect(useClientStore.getState().foodLogs).toHaveLength(1)); await settle();
  expect(mockPut.mock.calls.map((c) => c[0])).toEqual(['/log/food/e1/photo']);
  const row = await screen.findByTestId('food-day-first-breakfast');
  console.log('ROW', JSON.stringify(words(row)), row.props.accessibilityLabel, tiles());
  expect(tiles()).toEqual(['food-drawing-jar']);
  expect(alert).not.toHaveBeenCalled();
  // yesterday's lunch again from the sheet
  await fireEvent.press(screen.getByTestId('food-day-first-lunch')); await stands();
  expect(menu).toHaveBeenCalledTimes(1);
  await fireEvent.press(await screen.findByRole('button', { name: /Repeat .*lunch: add all 1 food/ }));
  await waitFor(() => expect(useClientStore.getState().foodLogs).toHaveLength(2)); await settle();
  console.log('AFTER REPEAT', words(await screen.findByTestId('food-day-first-lunch')), tiles());
  expect(mockPut).toHaveBeenCalledTimes(1);
  // remove the yogurt
  await fireEvent.press(screen.getByTestId('food-day-first-breakfast'));
  await fireEvent.press(screen.getByRole('button', { name: 'Delete entry' }));
  await act(async () => (alert.mock.calls.at(-1)![2] as any[]).find((b) => b.text === 'Delete').onPress());
  await settle();
  const gone = await screen.findByTestId('food-day-first-breakfast');
  console.log('AFTER REMOVE', words(gone), gone.props.accessibilityLabel, tiles());
  expect(words(gone)).toContain('Nothing yet'); expect(tiles()).toEqual(['food-drawing-bowl']);
});

it('WALK 2: water, two fast taps, a removal on the card, the card stays open', async () => {
  await open(); await screen.findByTestId('water-row');
  const add = screen.getByLabelText('Add 16 ounces of water');
  await act(async () => { add.props.onClick(); add.props.onClick(); }); await settle();
  const keys = jest.mocked(waterApi.log).mock.calls.map((c: any[]) => c[1]);
  console.log('WATER keys', new Set(keys).size, 'of', keys.length, useClientStore.getState().waterOz, words(screen.getByTestId('water-row')));
  expect(new Set(keys).size).toBe(keys.length);
  await fireEvent.press(screen.getByLabelText(/^Water, .*Show today's water$/));
  await fireEvent.press(screen.getAllByTestId(/^remove-water-/)[0]);
  await act(async () => (alert.mock.calls.at(-1)![2] as any[]).find((b) => b.text === 'Remove').onPress()); await settle();
  expect(screen.getByTestId('water-sheet')).toBeTruthy();
  console.log('AFTER WATER REMOVE', useClientStore.getState().waterOz, words(screen.getByTestId('water-sheet')).slice(0, 120));
});

it('WALK 3: water refused with a signal: what the page becomes', async () => {
  await open(); await screen.findByTestId('water-row');
  jest.mocked(waterApi.log).mockRejectedValueOnce(Object.assign(new Error('x'), { response: { status: 500 } }));
  await fireEvent.press(screen.getByLabelText('Add 16 ounces of water')); await settle();
  console.log('REFUSED page', !!screen.queryByTestId('food-day'), !!screen.queryByTestId('food-log-page'), screen.queryByTestId('log-day-data-error') && words(screen.getByTestId('log-day-data-error')));
  await fireEvent.press(screen.getByLabelText('Add 16 ounces of water')); await settle();
  console.log('SECOND TRY', !!screen.queryByTestId('water-row'), useClientStore.getState().waterOz);
});

it('WALK 4: yesterday with a plan: the add goes to yesterday, the words do not say today', async () => {
  mockUser.coach_id = 'c';
  mockPlan = [{ daily_meal_plan: { id: 'p', name: 'P', notes: null, slots: [{ id: 'b', slot_label: 'breakfast', order: 0, meal_template: { name: 'Oats', calories_kcal: 400, protein_g: 1, carbs_g: 1, fats_g: 1, items: [] } }] } }];
  await open(); await screen.findByTestId('food-day-next');
  await fireEvent.press(screen.getByLabelText('Previous day')); await settle();
  await fireEvent.press(await screen.findByLabelText('Add 8 ounces of water')); await settle();
  expect(jest.mocked(waterApi.log).mock.calls[0][0]).toMatchObject({ date: Y });
  expect(screen.getByLabelText("Water, 8 of 100 ounces. Show this day's water")).toBeTruthy();
});

it('WALK 5: Ate it as planned, then the tile and the head; a cola, a quick-added shake', async () => {
  mockUser.coach_id = 'c';
  mockPlan = [{ daily_meal_plan: { id: 'p', name: 'P', notes: null, slots: [{ id: 'b', slot_label: 'breakfast', order: 0, meal_template: { name: 'Protein shake', calories_kcal: 400, protein_g: 1, carbs_g: 1, fats_g: 1, items: [] } }] } }];
  await open(); await fireEvent.press(await screen.findByTestId('food-day-primary')); await settle();
  const row = await screen.findByTestId('food-day-slot-b');
  console.log('PLAN ROW', words(row), tiles());
});
