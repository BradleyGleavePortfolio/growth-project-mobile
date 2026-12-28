// LO-FOOD-PHOTO-M-1: the walk of a person through the real Food page, sheet, store, photo module and day. Stand-ins: the picker,
// the files and the server. Made-up data only.
import React from 'react';
import { AccessibilityInfo, ActionSheetIOS, Alert, Platform } from 'react-native';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('../../../config/featureFlags', () => {
  const actual = jest.requireActual('../../../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, foodPlanChecklist: true, offlineFoodInDay: false } };
});
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }), useFocusEffect: jest.fn() }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'user' }) }));
jest.mock('../../../hooks/useMacroTargets', () => ({ useMacroTargets: () => null }));
let mockOnline = true;
jest.mock('../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => mockOnline }));
const mockOats = { id: 'oats', name: 'Rolled oats', calories: 379, protein: 13, carbs: 68, fat: 6.5, nutrient_basis: 'PER_100G', serving_size_grams: 40 };
jest.mock('../../../hooks/useFoodBrowse', () => ({
  useFoodBrowse: () => ({ recentFoods: [mockOats], frequentFoods: [], lastMeals: {}, loadBrowseFoods: async () => false, addLogged: jest.fn() }),
}));
jest.mock('../../../hooks/useFoodLogQueueSync', () => ({ usePendingFoodLogCount: () => 0 }));
jest.mock('../../../services/foodLogSync', () => ({ notifyPendingFoodLogs: jest.fn().mockResolvedValue(0), syncFoodLogQueue: jest.fn() }));
jest.mock('../../../macros/macroDisplayStore', () => ({ useMacroDisplayMode: () => 'full' }));
jest.mock('../../../services/foodLogQueue', () => ({ enqueue: jest.fn(async () => undefined), getQueueLength: jest.fn().mockResolvedValue(0), readQueue: jest.fn(async () => []), readSent: jest.fn(async () => []) }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
const mockLibrary = jest.fn();
jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn(), launchCameraAsync: jest.fn(), launchImageLibraryAsync: (...a: unknown[]) => mockLibrary(...a),
  UIImagePickerPreferredAssetRepresentationMode: { Automatic: 'automatic', Compatible: 'compatible', Current: 'current' },
}));
const mockUpload = jest.fn();
const mockDelete = jest.fn(async () => undefined);
jest.mock('expo-file-system/legacy', () => ({
  FileSystemUploadType: { BINARY_CONTENT: 0, MULTIPART: 1 },
  getInfoAsync: async (uri: string) => ({ exists: true, size: 2_000_000, uri }), deleteAsync: (...a: unknown[]) => (mockDelete as jest.Mock)(...a), uploadAsync: (...a: unknown[]) => mockUpload(...a),
}));
// The server: foods of a day, photos of foods, a fresh link at each read (15 minutes).
type E = { id: string; meal_type: string; date: string; name: string; at: string };
const mockDb = { entries: [] as E[], photos: new Set<string>(), n: 0, link: 0, puts: [] as unknown[][], reads: [] as string[], holdPut: null as null | Promise<void> };
const mockPhotoOf = (id: string) => { mockDb.link += 1; return { url: `https://storage.example.test/${id}.jpg?token=t${mockDb.link}`, width: 1200, height: 900, expires_at: new Date(Date.now() + 900_000).toISOString() }; };
const mockAdd = (date: string, meal: string, name: string) => { mockDb.n += 1; const id = `e${mockDb.n}`; mockDb.entries.push({ id, meal_type: meal, date, name, at: new Date(Date.now() + mockDb.n).toISOString() }); return id; };
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: {
    get: async (url: string) => ({ data: url.startsWith('/assignments/me') ? { items: [], nextCursor: null } : { assignments: [] } }),
    post: async () => ({ data: { upload_url: 'https://storage.example.test/up', key: 'meal/made-up/k.jpg', expires_at: new Date(Date.now() + 600_000).toISOString() } }),
    put: async (url: string, body: unknown) => {
      mockDb.puts.push([url, body]);
      if (mockDb.holdPut) await mockDb.holdPut;
      const id = url.split('/')[3];
      mockDb.photos.add(id);
      return { data: { entry_id: id, photo: mockPhotoOf(id) } };
    },
  },
  foodApi: { search: jest.fn(async () => ({ data: { results: [] } })), create: jest.fn(async () => ({ data: { id: 'f-new' } })) },
  waterApi: { getDaily: async () => ({ data: { total_ml: 0, logs: [] } }) },
  logApi: {
    logFood: async (b: { date: string; meal_type: string }) => ({ data: { id: mockAdd(b.date, b.meal_type, 'Rolled oats') } }),
    getDaily: async (d: string) => {
      mockDb.reads.push(d);
      return { data: { entries: mockDb.entries.filter((e) => e.date === d).map((e) => ({ id: e.id, food_item_id: 'oats', user_id: 'user', meal_type: e.meal_type, quantity_multiplier: 1, logged_at: e.at,
        food_item: { id: 'oats', name: e.name, calories: 100, protein_g: 1, carbs_g: 1, fat_g: 1, nutrient_basis: 'PER_SERVING', serving_size: '1 serving' },
        photo: mockDb.photos.has(e.id) ? mockPhotoOf(e.id) : null })) } };
    },
  },
}));

import LogScreen from '../../../screens/client/LogScreen';
import { useClientStore } from '../../../store/clientStore';
import { authEvents } from '../../../utils/authEvents';
import { dropMealPhoto, mealPhotoAfterSave } from '../../../utils/log/mealPhoto';
import { getTodayString } from '../../../utils/date';

const WORDS = 'Photo ready. It goes with the next food you add.';
const H = { includeHiddenElements: true } as const;
const realOS = Platform.OS;
let choose: (i: number) => void = () => undefined;
let alert: jest.SpyInstance; let spoken: jest.SpyInstance; let menu: jest.SpyInstance;
const settle = async (n = 12) => { await act(async () => { for (let i = 0; i < n; i += 1) await new Promise((r) => setTimeout(r, 0)); }); };
beforeEach(async () => {
  mockOnline = true;
  Object.assign(mockDb, { entries: [], photos: new Set(), n: 0, link: 0, puts: [], reads: [], holdPut: null });
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'ios' });
  authEvents.emit('logout');
  useClientStore.getState().reset();
  menu = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation((_o, cb) => { choose = cb; });
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  spoken = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  mockUpload.mockReset(); mockUpload.mockResolvedValue({ status: 200, headers: {}, body: '' });
  let f = 0;
  mockLibrary.mockImplementation(async () => { f += 1; return { canceled: false, assets: [{ uri: `file:///cache/p${f}.jpg`, width: 1200, height: 900, mimeType: 'image/jpeg' }] }; });
});
afterEach(async () => { await act(async () => { dropMealPhoto(); }); menu.mockRestore(); alert.mockRestore(); spoken.mockRestore(); Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS }); });
const open = async () => {
  const r = await render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><LogScreen /></QueryClientProvider>);
  await screen.findByTestId('food-day-first-tools');
  await settle();
  return r;
};
const pickPhoto = async () => {
  await fireEvent.press(within(screen.getByTestId('food-tools')).getByRole('button', { name: 'Photo of a meal' }));
  await act(async () => { choose(1); });
  await settle();
};
const openSheet = async () => { await fireEvent.press(screen.getByTestId('food-day-first-search')); await settle(); };
const chooseOats = async () => { await fireEvent.press(screen.getByRole('button', { name: /^Rolled oats/ })); await settle(); };
const row = () => screen.queryByTestId('kept-photo');

it('J1 pick, see it kept, log the food, find it beside the meal, open it large, come back', async () => {
  await open();
  await openSheet();
  await pickPhoto();
  expect(within(row()!).getByText(WORDS)).toBeTruthy();
  await chooseOats();
  await fireEvent.press(screen.getByRole('button', { name: /^Log food/ }));
  await settle(30);
  expect(mockDb.puts).toHaveLength(1);
  expect(alert.mock.calls).toEqual([]);
  expect(screen.getByRole('button', { name: 'Photo of Breakfast. Opens large' })).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Photo of Breakfast. Opens large' }));
  expect(screen.getByTestId('chat-photo-viewer')).toBeTruthy();
});

it('J2 a slow attach: the day stands first with the drawing, the photo comes by itself', async () => {
  let go: () => void = () => undefined;
  mockDb.holdPut = new Promise((r) => { go = r; });
  await open(); await openSheet(); await pickPhoto(); await chooseOats();
  await fireEvent.press(screen.getByRole('button', { name: /^Log food/ }));
  await settle(30);
  expect(screen.queryByTestId('meal-photo-image', H)).toBeNull();
  expect(screen.getByTestId('food-day-tile', H)).toBeTruthy();
  const before = mockDb.reads.length;
  await act(async () => { go(); });
  await settle();
  expect(screen.getByTestId('meal-photo-image', H)).toBeTruthy();
  expect(mockDb.reads.length).toBe(before);
});

it('J3 how often VoiceOver says the words when a food is opened and left, and Quick add is opened and left', async () => {
  await open(); await openSheet(); await pickPhoto();
  const says = () => spoken.mock.calls.filter(([w]) => w === WORDS).length;
  const seen = [says()];
  await fireEvent.press(within(screen.getByTestId('food-tools')).getByRole('button', { name: /^Quick add/ }));
  await settle();
  await fireEvent.press(screen.getByText('Back to search'));
  await settle();
  expect(row()).toBeTruthy();
  seen.push(says());
  await fireEvent.press(within(screen.getByTestId('food-tools')).getByRole('button', { name: /^Quick add/ }));
  await settle();
  await fireEvent.press(screen.getByText('Back to search'));
  await settle();
  seen.push(says());
  console.log('J3 said', seen);
});

it('J4 the signal goes after the pick: the food is saved offline, what the person reads', async () => {
  const view = await open(); await openSheet(); await pickPhoto(); await chooseOats();
  mockOnline = false;
  await view.rerender(<QueryClientProvider client={new QueryClient()}><LogScreen /></QueryClientProvider>);
  await settle();
  if (screen.queryByTestId('food-search-sheet')) {
    if (!screen.queryByRole('button', { name: /^Log food/ })) { await openSheet(); await pickPhoto(); await chooseOats(); }
    await fireEvent.press(screen.getByRole('button', { name: /^Log food/ }));
    await settle(30);
  }
  console.log('J4 alerts', JSON.stringify(alert.mock.calls.map((c) => c.slice(0, 2))), 'puts', mockDb.puts.length);
});

it('J5 two photos after each other, the first still going up: only the second goes, once', async () => {
  let first: (v: unknown) => void = () => undefined;
  mockUpload.mockImplementationOnce(() => new Promise((r) => { first = r; }));
  await open(); await openSheet(); await pickPhoto(); await pickPhoto();
  expect(within(row()!).getByTestId('kept-photo-image', H).props.source.uri).toBe('file:///cache/p2.jpg');
  await act(async () => { first({ status: 500 }); });
  await settle();
  expect(alert.mock.calls).toEqual([]);
  await chooseOats();
  await fireEvent.press(screen.getByRole('button', { name: /^Log food/ }));
  await settle(30);
  expect(mockDb.puts).toHaveLength(1);
  expect(mockUpload.mock.calls.map((c) => c[1])).toEqual(['file:///cache/p1.jpg', 'file:///cache/p2.jpg']);
});

it('J6 the first upload fails while the picker for a second photo is up: what is said, and the second still counts', async () => {
  let first: (v: unknown) => void = () => undefined; let picked: (v: unknown) => void = () => undefined;
  mockUpload.mockImplementationOnce(() => new Promise((r) => { first = r; }));
  await open(); await openSheet(); await pickPhoto();
  mockLibrary.mockImplementationOnce(() => new Promise((r) => { picked = r; }));
  await fireEvent.press(within(screen.getByTestId('food-tools')).getByRole('button', { name: 'Photo of a meal' }));
  await act(async () => { choose(1); });
  await act(async () => { first({ status: 500 }); });
  await settle();
  console.log('J6 alerts', JSON.stringify(alert.mock.calls.map((c) => c.slice(0, 2))));
  await act(async () => { picked({ canceled: false, assets: [{ uri: 'file:///cache/second.jpg', width: 1200, height: 900, mimeType: 'image/jpeg' }] }); });
  await settle();
  expect(within(row()!).getByTestId('kept-photo-image', H).props.source.uri).toBe('file:///cache/second.jpg');
});

it('J7 closed and opened again: told once, no row', async () => {
  await open(); await openSheet(); await pickPhoto();
  await fireEvent.press(screen.getByLabelText('Close food search'));
  await settle();
  expect(alert).toHaveBeenCalledTimes(1);
  await openSheet();
  expect(row()).toBeNull();
});

it('J8 the meal is changed after the pick: the photo goes with the meal it shows', async () => {
  await open(); await openSheet(); await pickPhoto();
  await fireEvent.press(within(screen.getByTestId('food-search-meals')).getByRole('radio', { name: 'Snacks' }));
  await settle();
  await chooseOats();
  await fireEvent.press(screen.getByRole('button', { name: /^Log food/ }));
  await settle(30);
  expect(mockDb.puts).toHaveLength(1);
  expect(screen.getByRole('button', { name: 'Photo of Rolled oats. Opens large' })).toBeTruthy();
});

it('J9 thirty foods with photos: no read more than the day itself; all links run out: one read, all back', async () => {
  const today = getTodayString();
  for (let i = 0; i < 30; i += 1) { const id = mockAdd(today, 'snack', `Food ${i}`); mockDb.photos.add(id); }
  await open();
  const before = mockDb.reads.filter((d) => d === today).length;
  expect(screen.getAllByTestId('meal-photo-image', H)).toHaveLength(30);
  const all = screen.getAllByTestId('meal-photo-image', H).map((i) => i.props.onError as (e: unknown) => void);
  await act(async () => { all.forEach((f) => f({ nativeEvent: {} })); });
  await settle(20);
  expect(mockDb.reads.filter((d) => d === today).length - before).toBe(1);
  await waitFor(() => expect(screen.getAllByTestId('meal-photo-image', H)).toHaveLength(30));
});

it('J10 yesterday, for a person with no plan and no usual meals: is the photo there', async () => {
  const today = getTodayString();
  const d = new Date(`${today}T12:00:00`); d.setDate(d.getDate() - 1);
  const y = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const id = mockAdd(y, 'dinner', 'Salmon bowl'); mockDb.photos.add(id);
  await open();
  await fireEvent.press(screen.getByRole('button', { name: 'Previous day' }));
  await settle(30);
  console.log('J10 photo on yesterday:', !!screen.queryByTestId('meal-photo-image', H), 'food named:', !!screen.queryByText(/Salmon bowl/));
});

it('J11 the sign-out lets the links and the kept photo go', async () => {
  const today = getTodayString();
  const id = mockAdd(today, 'breakfast', 'Eggs'); mockDb.photos.add(id);
  await open(); await openSheet(); await pickPhoto();
  await act(async () => { authEvents.emit('logout'); });
  expect(row()).toBeNull();
  mealPhotoAfterSave({ date: today, meal_type: 'breakfast' }, 'someone-else');
  await settle();
  expect(mockDb.puts).toHaveLength(0);
  expect(mockDelete).toHaveBeenCalledWith('file:///cache/p1.jpg', { idempotent: true });
});

it('J12 the pick is before midnight and the food after it, the sheet open all the time', async () => {
  const real = Date.now;
  await open(); await openSheet(); await pickPhoto();
  const kept = useClientStore.getState();
  await act(async () => { useClientStore.setState({ selectedDate: '2026-12-28', selectedOn: '2026-12-28' } as never); });
  await settle();
  console.log('J12 day at pick', kept.selectedDate, 'row stands', !!row());
  await chooseOats();
  await fireEvent.press(screen.getByRole('button', { name: /^Log food/ }));
  await settle(30);
  console.log('J12 puts', mockDb.puts.length, 'alerts', JSON.stringify(alert.mock.calls.map((c) => c.slice(0, 2))));
  Date.now = real;
});

it('J13 the food is saved and the sheet closes while the photo still goes up: it arrives by itself, nothing is said', async () => {
  let up: (v: unknown) => void = () => undefined;
  mockUpload.mockImplementationOnce(() => new Promise((r) => { up = r; }));
  await open(); await openSheet(); await pickPhoto(); await chooseOats();
  await fireEvent.press(screen.getByRole('button', { name: /^Log food/ }));
  await settle(30);
  expect(alert.mock.calls).toEqual([]);
  expect(screen.queryByTestId('meal-photo-image', H)).toBeNull();
  await act(async () => { up({ status: 200 }); });
  await settle();
  expect(screen.getByTestId('meal-photo-image', H)).toBeTruthy();
});

it('J14 Quick add takes the photo', async () => {
  await open(); await openSheet(); await pickPhoto();
  await fireEvent.press(within(screen.getByTestId('food-tools')).getByRole('button', { name: /^Quick add/ }));
  await settle();
  const boxes = screen.getAllByDisplayValue('');
  for (const b of boxes) await fireEvent.changeText(b, b === boxes[0] ? 'Soup' : '10');
  await settle();
  await fireEvent.press(screen.getByRole('button', { name: /^Log food/ }));
  await settle(30);
  expect(mockDb.puts).toHaveLength(1);
  expect(screen.getByTestId('meal-photo-image', H)).toBeTruthy();
});
