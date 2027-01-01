// FOOD-PHOTO-M, part B: after a pick the Add sheet shows the photo it keeps for the next food, with Remove. Through the real
// sheet and the real photo module; only the picker, the files and the server are stand-ins. Made-up files only.
import React from 'react';
import { AccessibilityInfo, ActionSheetIOS, Alert, Platform, StyleSheet } from 'react-native';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../../ui', () => ({ ...jest.requireActual('../../../../ui'), useScreenInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
const mockLibrary = jest.fn();
jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn(), launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: (...a: unknown[]) => mockLibrary(...a),
  UIImagePickerPreferredAssetRepresentationMode: { Automatic: 'automatic', Compatible: 'compatible', Current: 'current' },
}));
const mockDelete = jest.fn();
const mockUpload = jest.fn();
jest.mock('expo-file-system/legacy', () => ({
  FileSystemUploadType: { BINARY_CONTENT: 0, MULTIPART: 1 },
  getInfoAsync: async (uri: string) => ({ exists: true, size: 2_000_000, uri, isDirectory: false, modificationTime: 1 }),
  deleteAsync: (...a: unknown[]) => mockDelete(...a),
  uploadAsync: (...a: unknown[]) => mockUpload(...a),
}));
const mockPut = jest.fn();
let mockKeys = 0;
jest.mock('../../../../services/api', () => ({
  __esModule: true,
  default: {
    post: async () => { mockKeys += 1; return { data: { upload_url: `https://storage.example.test/up${mockKeys}`, key: `meal/made-up/k${mockKeys}.jpg`,
      expires_at: new Date(Date.now() + 600_000).toISOString() } }; },
    put: (...a: unknown[]) => mockPut(...a),
  },
  foodApi: { create: jest.fn() },
  logApi: { logFood: async () => ({ status: 201, data: { id: 'entry-1' } }) },
}));
jest.mock('../../../../services/foodLogQueue', () => ({ enqueue: jest.fn() }));
jest.mock('../../../../store/clientStore', () => ({ useClientStore: { getState: () => ({ selectedDate: '2026-11-13' }) } }));

import FoodSearchModal from '../../FoodSearchModal';
import FoodSearchView from '../../FoodSearchView';
import { dropMealPhoto } from '../../../../utils/log/mealPhoto';
import { submitSearchLogOnline } from '../../../../utils/log/logSubmit';
import type { MealType } from '../../../../types';
import type { SearchResult } from '../../../../utils/log/types';

const WORDS = 'Photo ready. It goes with the next food you add.';
const FILE = 'file:///cache/ImagePicker/made-up-meal.jpg';
const FILE2 = 'file:///cache/ImagePicker/made-up-meal-2.jpg';
const oats: SearchResult = { id: 'oats', name: 'Rolled oats', calories: 379, protein: 13, carbs: 68, fat: 6.5,
  nutrient_basis: 'PER_100G', serving_size_grams: 40 } as SearchResult;
const base = {
  onClose: jest.fn(), onSearchChange: jest.fn(), onClearSearch: jest.fn(), onRetrySearch: jest.fn(), onRecentTabChange: jest.fn(),
  onSelectFood: jest.fn(), onEnterManualMode: jest.fn(), onExitManualMode: jest.fn(), onManualFieldChange: jest.fn(), onManualLog: jest.fn(),
  visible: true, activeMealType: 'lunch' as MealType, searchQuery: '', searching: false, showSlowMessage: false,
  searchError: null, searchResults: [], didYouMean: [], recentTab: 'recent' as const, recentFoods: [oats], frequentFoods: [],
  manualMode: false, manualFields: { foodName: '', calories: '', protein: '', carbs: '', fat: '', quantity: '1', unit: 'serving' },
};
const settle = async () => { await act(async () => { for (let i = 0; i < 6; i += 1) await new Promise((r) => setTimeout(r, 0)); }); };
const logOats = async () => { await act(async () => { await submitSearchLogOnline({ food: oats, date: '2026-11-13', mealType: 'lunch', multiplier: 1 }); }); await settle(); };
const uploaded = { status: 200, headers: {}, body: '' };

const realOS = Platform.OS;
const setOS = (os: 'ios' | 'android') => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
let choose: (i: number) => void = () => undefined;
let menu: jest.SpyInstance; let alert: jest.SpyInstance; let spoken: jest.SpyInstance;
beforeEach(() => {
  dropMealPhoto();
  jest.clearAllMocks();
  mockKeys = 0;
  setOS('ios');
  menu = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation((_o, cb) => { choose = cb; });
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  spoken = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  mockUpload.mockResolvedValue(uploaded);
  mockDelete.mockResolvedValue(undefined);
  mockPut.mockResolvedValue({ status: 200, data: { entry_id: 'entry-1', photo: null } });
});
afterEach(() => { menu.mockRestore(); alert.mockRestore(); spoken.mockRestore(); Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS }); });

/** The tool, the library, and the photo that comes back. */
async function pick(uri = FILE) {
  mockLibrary.mockResolvedValueOnce({ canceled: false, assets: [{ uri, width: 1200, height: 900, mimeType: 'image/jpeg' }] });
  choose = () => { throw new Error('the photo choice did not come up'); };
  await fireEvent.press(screen.getByRole('button', { name: 'Photo of a meal' }));
  await act(async () => { choose(1); });
  await settle();
}
const row = () => screen.queryByTestId('kept-photo');

it('nothing picked: no row and no word', async () => {
  await render(<FoodSearchModal {...base} />);
  expect(row()).toBeNull();
  expect(screen.queryByText(WORDS)).toBeNull();
});

it('after a pick the photo stands over the search box, 48 by 48, with its words and Remove, while it still goes up', async () => {
  let done: (v: unknown) => void = () => undefined;
  mockUpload.mockImplementationOnce(() => new Promise((r) => { done = r; }));
  await render(<FoodSearchModal {...base} />);
  await pick();
  const image = within(row()!).getByTestId('kept-photo-image', { includeHiddenElements: true });
  expect(image.props.source).toEqual({ uri: FILE });
  expect(StyleSheet.flatten(image.props.style)).toMatchObject({ width: 48, height: 48, borderRadius: 12 });
  expect(within(row()!).getByText(WORDS)).toBeTruthy();
  expect(within(row()!).getByRole('button', { name: 'Remove' })).toBeTruthy();
  const block = (row()!.parent as unknown as { children: unknown[] }).children;
  expect(block.indexOf(screen.getByTestId('food-search-line')) - block.indexOf(row())).toBe(1);
  // An iPhone has no live region: the words are said, once.
  expect(spoken.mock.calls).toEqual([[WORDS]]);
  await act(async () => { done(uploaded); });
  await settle();
  expect(row()).toBeTruthy();
  expect(spoken).toHaveBeenCalledTimes(1);
});

it('the row stays while a food is searched, where the tools are away', async () => {
  const view = await render(<FoodSearchModal {...base} />);
  await pick();
  await view.rerender(<FoodSearchModal {...base} searchQuery="oats" searchResults={[oats]} />);
  expect(screen.queryByTestId('food-tools')).toBeNull();
  // 12 between the row and the search box, not 24: the box alone brings its own.
  const box = StyleSheet.flatten(screen.getByTestId('food-search-line').props.style);
  expect([StyleSheet.flatten(row()!.props.style).marginBottom ?? 0, box.marginTop]).toEqual([0, 12]);
});

it('the words are said once for a photo, not again when the row comes back from Enter manually; a new photo is said again', async () => {
  const view = await render(<FoodSearchModal {...base} />);
  await pick();
  for (let i = 0; i < 2; i += 1) {
    await view.rerender(<FoodSearchModal {...base} manualMode />);
    expect(row()).toBeNull();
    await view.rerender(<FoodSearchModal {...base} />);
    expect(row()).toBeTruthy();
  }
  expect(spoken.mock.calls).toEqual([[WORDS]]);
  await pick(FILE2);
  expect(spoken.mock.calls).toEqual([[WORDS], [WORDS]]);
});

it('Remove takes it away without a question; the file goes, the next food sends no photo, and closing says nothing', async () => {
  const view = await render(<FoodSearchModal {...base} />);
  await pick();
  await fireEvent.press(screen.getByRole('button', { name: 'Remove' }));
  expect(row()).toBeNull();
  expect(mockDelete).toHaveBeenCalledWith(FILE, { idempotent: true });
  await logOats();
  expect(mockPut).not.toHaveBeenCalled();
  await view.rerender(<FoodSearchModal {...base} visible={false} />);
  expect(alert).not.toHaveBeenCalled();
});

it('Remove while the photo still goes up: another one can be picked at once, and that one goes with the food', async () => {
  let done: (v: unknown) => void = () => undefined;
  mockUpload.mockImplementationOnce(() => new Promise((r) => { done = r; }));
  await render(<FoodSearchModal {...base} />);
  await pick();
  await fireEvent.press(screen.getByRole('button', { name: 'Remove' }));
  await pick(FILE2);
  expect(menu).toHaveBeenCalledTimes(2);
  expect(within(row()!).getByTestId('kept-photo-image', { includeHiddenElements: true }).props.source).toEqual({ uri: FILE2 });
  // The first one ends late, and not well: the second is not touched, and nothing is said.
  await act(async () => { done({ status: 500 }); });
  await settle();
  expect(row()).toBeTruthy();
  expect(alert).not.toHaveBeenCalled();
  await logOats();
  expect(mockPut.mock.calls).toEqual([['/log/food/entry-1/photo', { key: 'meal/made-up/k2.jpg', width: 1200, height: 900 }]]);
});

it('the food that was saved takes the photo, and the row goes', async () => {
  await render(<FoodSearchModal {...base} />);
  await pick();
  await logOats();
  expect(mockPut).toHaveBeenCalledTimes(1);
  expect(row()).toBeNull();
});

it('an upload that fails takes the row away and says so, as before', async () => {
  mockUpload.mockResolvedValueOnce({ status: 500, headers: {}, body: '' });
  await render(<FoodSearchModal {...base} />);
  await pick();
  expect(row()).toBeNull();
  expect(alert).toHaveBeenCalledWith('Photo not added', 'The upload did not finish. Check the connection and try again.');
});

it('a new pick takes the place of the one before', async () => {
  await render(<FoodSearchModal {...base} />);
  await pick();
  await pick(FILE2);
  expect(screen.getAllByTestId('kept-photo-image', { includeHiddenElements: true }).map((i) => i.props.source.uri)).toEqual([FILE2]);
});

it('a page that offers no photo (the coach\'s foods of a meal) never shows the row', async () => {
  const view = await render(<FoodSearchModal {...base} />);
  await pick();
  expect(row()).toBeTruthy();
  await view.unmount();
  await act(async () => { dropMealPhoto(); });
  const { visible, activeMealType, manualMode, onExitManualMode, onManualFieldChange, onManualLog, manualFields, onClose, ...search } = base;
  await render(<><FoodSearchModal {...base} /><FoodSearchView {...search} /></>);
  await pick();
  expect(screen.getAllByTestId('kept-photo')).toHaveLength(1);
});
