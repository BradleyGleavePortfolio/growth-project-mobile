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


const five = ['Greek yogurt, plain', 'Greek yogurt, honey', 'Greek yogurt, vanilla', 'Frozen yogurt', 'Yogurt drink'].map(food);
const numbers: string[] = [];
it.each([3, 4, 5].flatMap((n) => PHONES.flatMap((p) => ([1, 1.3, 2] as const).map((text) => [n, ...p, text] as const))))(
  '%i foods of the log match: %i by %i (insets %i and %i, a keyboard of %i), text %f', async (n, width, height, top, bottom, keys, fontScale) => {
    const phone = { width, height, scale: 2, fontScale };
    Dimensions.set({ window: phone, screen: phone });
    const sheet = (over: object) => (<SafeAreaProvider initialMetrics={{ insets: { top, bottom, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height } }}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><FoodSearchModal {...base} onMealChange={nothing} saved={saved} {...over} /></QueryClientProvider>
    </SafeAreaProvider>);
    await render(sheet({ recentFoods: Array.from({ length: 12 }, (_, i) => food(`Food ${i}`)) }));
    for (let v = screen.getByTestId('food-search-frame').parent; v; v = v.parent) {
      if (v.type === 'View' && v.props.onLayout) await fireEvent(v as never, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width, height } }, persist: nothing });
    }
    const look = () => {
      const json = screen.toJSON() as unknown as Part | Part[];
      const all = onPhone(Array.isArray(json) ? json : [json], { width, height, fontScale, insets: { top, bottom, left: 0, right: 0 } });
      const at = all.findIndex((p) => /ScrollView/.test(p.part.type)); const line = all.find((p) => p.part.props.testID === 'food-search-line')!;
      return { box: Math.round(line.y - all[at].y), tall: Math.round(line.height), end: Math.round(all[at + 1].y + all[at + 1].height - all[at].y - all[at].height), room: Math.round(all[at].height) };
    };
    const rest = look();
    await emit('keyboardWillShow', height - keys, keys);
    await screen.rerender(sheet({ searchQuery: 'yo', searchResults: five.slice(0, n), searching: true }));
    const typed = look();
    // The furthest a person can have scrolled with the box still whole in the list, held back by the end of the new page.
    const offset = Math.max(0, Math.min(rest.box, typed.end));
    const seen = Math.max(0, Math.min(typed.tall, typed.box + typed.tall - offset));
    numbers.push(`${n} ${width}x${height} ${fontScale}: rest box at ${rest.box}, typed box at ${typed.box}, page can stay ${typed.end} down, list ${typed.room}, box seen ${seen} of ${typed.tall}`);
  });
it('numbers', () => { throw new Error(numbers.join('\n')); });
