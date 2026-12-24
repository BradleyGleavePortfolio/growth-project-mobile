/**
 * LS seat, round 2 of growth-project-mobile#1184: the Add sheet's other states, laid out by the phone's own layout engine.
 * Every button, tab and box of the page is whole between the two edges of the phone and 44 tall, and the list keeps room
 * for a food, at rest and with the keyboard up.
 */
import React from 'react';
import { DeviceEventEmitter, Dimensions, Platform } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import FoodSearchModal from '../FoodSearchModal';
import type { SearchResult } from '../../../utils/log/types';
import { onPhone, type Part } from '../../../testSupport/phoneScreen';

const mockFood = { id: 'oats', name: 'Rolled oats', calories: 379, protein_g: 13, carbs_g: 68, fat_g: 6.5 };
jest.mock('../../../services/api', () => ({ __esModule: true, default: {
  get: async () => ({ data: [1, 2, 3].map((n) => ({ id: `m${n}`, user_id: 'jordan', name: `Usual breakfast ${n}`, created_at: '2026-10-01', updated_at: '2026-10-01',
    items: [{ id: `i${n}`, saved_meal_id: `m${n}`, food_item_id: 'oats', quantity_multiplier: 0.6, original_quantity: 60, original_unit: 'g', position: 1, food_item: mockFood, food_truth: 'ok' }] })) }),
} }));

const nothing = () => undefined;
const food = (name: string): SearchResult => ({ id: name, name, calories: 97, protein: 9, carbs: 4, fat: 5, nutrient_basis: 'PER_100G', last_quantity: 170, last_unit: 'g' });
const LONG = 'Mediterranean whole wheat and malted barley crust pizza with roasted vegetables';
const foods = [LONG, 'Rolled oats', 'Blueberries'].map(food);
const swap = (id: string, name: string) => ({ id, name, line: '420 kcal, 31 g protein', label: `${name}, 420 kcal`, hint: 'Opens the amount', food: food(name) });
const base = {
  visible: true, activeMealType: 'breakfast' as const, onClose: nothing, searchQuery: '', onSearchChange: nothing, onClearSearch: nothing, onRetrySearch: nothing, searching: false,
  showSlowMessage: false, searchError: null, searchResults: [], didYouMean: [], recentTab: 'recent' as const, onRecentTabChange: nothing, recentFoods: foods, frequentFoods: foods,
  onSelectFood: nothing, manualMode: false, onEnterManualMode: nothing, onExitManualMode: nothing, onManualFieldChange: nothing, onManualLog: nothing,
  manualFields: { foodName: '', calories: '', protein: '', carbs: '', fat: '', quantity: '1', unit: 'serving' },
};
const saved = { mealType: 'breakfast' as const, onAdd: nothing, savingId: null, failure: null, onOpenKitchen: nothing };
const STATES: Record<string, Partial<React.ComponentProps<typeof FoodSearchModal>>> = {
  'a plan meal with swaps, after a food': { addedFoodName: LONG, planMeal: { slot: 'breakfast', label: 'Breakfast', instead: 'Instead of Oats with berries, 410 kcal.', heading: 'Swaps from Sam',
    swaps: [swap('a', 'Egg muffins with spinach and feta'), swap('b', LONG)], footnote: 'What you log here fills the breakfast. Extras never tick a plan meal.' } as never },
  'results with a correction, slow': { onMealChange: nothing, addedFoodName: null, saved, searchQuery: 'braed', searchResults: foods, correctedQuery: 'bread', searching: true, showSlowMessage: true },
  'no signal, with a food of the log': { onMealChange: nothing, saved, searchQuery: 'oats', searchResults: foods, searchError: 'Search unavailable. Check your connection.' },
  'a new client': { onMealChange: nothing, saved, recentFoods: [], frequentFoods: [] },
  'the week is read': { onMealChange: nothing, saved, recentFoods: [], frequentFoods: [], browseLoading: true },
  'a saved meal that was not added': { onMealChange: nothing, addedFoodName: LONG, recentTab: 'saved', saved: { ...saved, failure: { outcome: 'lost', meal: { id: 'm1', user_id: 'u', name: 'Usual breakfast 1', created_at: '', updated_at: '' } } as never } },
};
const PHONES = [[320, 568, 20, 0, 216], [360, 640, 24, 0, 216], [375, 667, 20, 0, 216], [390, 844, 47, 34, 291]] as const;
const emit = (name: string, screenY: number, height: number) => act(async () => {
  DeviceEventEmitter.emit(name, { endCoordinates: { screenX: 0, screenY, width: 375, height }, duration: 0, easing: 'keyboard' });
});
beforeEach(() => jest.replaceProperty(Platform, 'OS', 'ios'));
afterEach(async () => { await emit('keyboardWillHide', 844, 0); jest.restoreAllMocks(); });

it.each(Object.keys(STATES).flatMap((name) => PHONES.flatMap((p) => ([1, 1.3, 2] as const).map((text) => [name, ...p, text] as const))))(
  '%s: %i by %i (insets %i and %i, a keyboard of %i), text %f', async (name, width, height, top, bottom, keys, fontScale) => {
    const phone = { width, height, scale: 2, fontScale };
    Dimensions.set({ window: phone, screen: phone });
    await render(<SafeAreaProvider initialMetrics={{ insets: { top, bottom, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height } }}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><FoodSearchModal {...base} {...STATES[name]} /></QueryClientProvider>
    </SafeAreaProvider>);
    if (/saved/.test(name)) await screen.findByTestId('saved-meal-m3');
    const look = (floor: number) => {
      const json = screen.toJSON() as unknown as Part | Part[];
      const all = onPhone(Array.isArray(json) ? json : [json], { width, height, fontScale, insets: { top, bottom, left: 0, right: 0 } });
      const at = all.findIndex((p) => /ScrollView/.test(p.part.type));
      const list = all[at];
      const wrong = all.slice(at).filter((p) => /^(button|tab|search)$/.test(String(p.part.props.accessibilityRole)) || p.part.type === 'TextInput')
        .filter((p) => p.x < -0.5 || p.x + p.width > width + 0.5 || (p.height < 43.5 && p.part.type !== 'TextInput'))
        .map((p) => `${String(p.part.props.accessibilityLabel ?? p.part.props.testID ?? p.part.type).slice(0, 40)} ${Math.round(p.x)} ${Math.round(p.width)} by ${Math.round(p.height)}`);
      return { wrong, room: Math.min(list.y + list.height, floor) - list.y >= 88 };
    };
    expect(look(height)).toEqual({ wrong: [], room: true });
    for (let n = screen.getByTestId('food-search-frame').parent; n; n = n.parent) {
      if (n.type === 'View' && n.props.onLayout) await fireEvent(n as never, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width, height } }, persist: nothing });
    }
    await emit('keyboardWillShow', height - keys, keys);
    expect(look(height - keys)).toEqual({ wrong: [], room: true });
  });
