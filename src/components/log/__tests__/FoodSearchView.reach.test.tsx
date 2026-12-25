/**
 * FOOD-PAGES-WEEK-ONE-M, fix round 1 (LO C2): the tools, the search box, a meal to repeat and the tabs stood still over
 * the foods, so on a small phone or with larger text the foods began under the lower edge and no scroll brought them up.
 * They scroll with the foods now. Laid out by the phone's own layout engine, at rest and with the keyboard up.
 */
import React from 'react';
import { DeviceEventEmitter, Dimensions, FlatList, Platform } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import FoodSearchModal from '../FoodSearchModal';
import type { SearchResult } from '../../../utils/log/types';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';

const mockFood = { id: 'oats', name: 'Rolled oats', calories: 379, protein_g: 13, carbs_g: 68, fat_g: 6.5 };
jest.mock('../../../services/api', () => ({ __esModule: true, default: {
  get: async () => ({ data: [1, 2, 3].map((n) => ({ id: `m${n}`, user_id: 'jordan', name: `Usual breakfast ${n}`, created_at: '2026-10-01', updated_at: '2026-10-01',
    items: [{ id: `i${n}`, saved_meal_id: `m${n}`, food_item_id: 'oats', quantity_multiplier: 0.6, original_quantity: 60, original_unit: 'g', position: 1, food_item: mockFood, food_truth: 'ok' }] })) }),
} }));

const nothing = () => undefined;
const foods: SearchResult[] = ['Rolled oats', 'Greek yogurt, plain, whole milk', 'Blueberries'].map((name) => ({
  id: name, name, calories: 97, protein: 9, carbs: 4, fat: 5, nutrient_basis: 'PER_100G', last_quantity: 170, last_unit: 'g',
}));
const repeat = { date: '2026-11-04', calories: 412, entries: ['Rolled oats', 'Blueberries'].map((name) => ({ name, foodItemId: name, calories: 206, quantityMultiplier: 0.6 })) };
const fields = { foodName: '', calories: '', protein: '', carbs: '', fat: '', quantity: '1', unit: 'serving' };
/** The fullest sheet a client meets: after "Add another food", with the choice of the meal, a meal to repeat and three tabs. */
const sheet = (tab: 'recent' | 'saved', over: Partial<React.ComponentProps<typeof FoodSearchModal>> = {}) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <FoodSearchModal visible activeMealType="breakfast" onMealChange={nothing} addedFoodName="Greek yogurt, plain" onClose={nothing} searchQuery="" onSearchChange={nothing} onClearSearch={nothing}
      onRetrySearch={nothing} searching={false} showSlowMessage={false} searchError={null} searchResults={[]} didYouMean={[]} recentTab={tab}
      onRecentTabChange={nothing} recentFoods={foods} frequentFoods={foods} onSelectFood={nothing} manualMode={false} onEnterManualMode={nothing}
      onExitManualMode={nothing} manualFields={fields} onManualFieldChange={nothing} onManualLog={nothing}
      repeatMeal={repeat} repeatMealTitle="Repeat yesterday's breakfast" onRepeatMeal={nothing}
      saved={{ mealType: 'breakfast', onAdd: nothing, savingId: null, failure: null, onOpenKitchen: nothing }} {...over} />
  </QueryClientProvider>
);

const PHONES = [[320, 568, 20, 0, 216], [360, 640, 24, 0, 216], [375, 667, 20, 0, 216], [390, 844, 47, 34, 291]] as const;
const emit = (name: string, screenY: number, height: number) => act(async () => {
  DeviceEventEmitter.emit(name, { endCoordinates: { screenX: 0, screenY, width: 375, height }, duration: 0, easing: 'keyboard' });
});
beforeEach(() => jest.replaceProperty(Platform, 'OS', 'ios'));
afterEach(async () => { await emit('keyboardWillHide', 844, 0); jest.restoreAllMocks(); });

it.each(PHONES.flatMap((p) => ([1, 1.3, 2] as const).flatMap((text) => (['recent', 'saved'] as const).map((tab) => [...p, text, tab] as const))))(
  '%i by %i (insets %i and %i, a keyboard of %i, text %f), %s: the search box and every row can be brought into sight', async (width, height, top, bottom, keys, fontScale, tab) => {
    const phone = { width, height, scale: 2, fontScale };
    Dimensions.set({ window: phone, screen: phone });
    await render(<SafeAreaProvider initialMetrics={{ insets: { top, bottom, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height } }}>{sheet(tab)}</SafeAreaProvider>);
    if (tab === 'saved') await screen.findByTestId('saved-meal-m3');
    /**
     * What no scroll brings between the list's upper edge and `floor`: at rest whole; with the keyboard up at 200 percent a
     * food can be taller than the room that is left, so there its beginning and its end.
     */
    const hidden = (floor: number) => {
      const json = screen.toJSON() as unknown as Part | Part[];
      const all = onPhone(Array.isArray(json) ? json : [json], { width, height, fontScale, insets: { top, bottom, left: 0, right: 0 } });
      const at = all.findIndex((p) => /ScrollView/.test(p.part.type));
      const [list, page] = [all[at], all[at + 1]];
      const low = Math.min(list.y + list.height, floor);
      const furthest = Math.max(0, page.y + page.height - (list.y + list.height));
      const room = low - list.y + 0.5;
      const fits = (p: Placed) => p.height <= room || (floor < height && fontScale === 2 && room >= 88);
      const seen = (p: Placed) => (all.indexOf(p) > at ? fits(p) && p.y + p.height - furthest <= low + 0.5 && p.y >= list.y - 0.5
        : p.y >= top && p.y + p.height <= floor);
      const rows = all.filter((p) => p.part.props.accessibilityRole === 'button' && /kcal/.test(String(p.part.props.accessibilityLabel)) && p.y > list.y - 1);
      const line = all.find((p) => p.part.props.testID === 'food-search-line')!;
      expect(rows).toHaveLength(3);
      return [line, ...rows].filter((p) => !seen(p)).map((p) => String(p.part.props.testID ?? p.part.props.accessibilityLabel));
    };
    expect(hidden(height)).toEqual([]);
    for (let n = screen.getByTestId('food-search-frame').parent; n; n = n.parent) {
      if (n.type === 'View' && n.props.onLayout) await fireEvent(n as never, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width, height } }, persist: nothing });
    }
    await emit('keyboardWillShow', height - keys, keys);
    expect(hidden(height - keys)).toEqual([]);
  });

/**
 * MEAL-FOODS-BASE-M (both seats on growth-project-mobile#1184): a search takes the tools, the meal to repeat and the tabs over
 * the box away. A client who scrolled Recent and came back until the box stood at the list's upper edge typed the second
 * letter, and the box slid out of sight; and so it did when a search far down its results was cleared.
 */
it.each(PHONES.flatMap((p) => ([1, 1.3] as const).flatMap((text) => (['typed', 'cleared'] as const).map((how) => [...p, text, how] as const))))(
  '%i by %i (insets %i and %i, a keyboard of %i, text %f): the search box is in sight after a search was %s in a scrolled list', async (width, height, top, bottom, keys, fontScale, how) => {
    const phone = { width, height, scale: 2, fontScale };
    Dimensions.set({ window: phone, screen: phone });
    const found = Array.from({ length: 30 }, (_, i) => ({ ...foods[0], id: `c${i}`, name: `Chicken dish ${i + 1}` }));
    const [rest, search] = [sheet('recent', { recentFoods: found }), sheet('recent', { searchQuery: 'ch', searchResults: found })];
    const wrap = (node: React.ReactElement) => <SafeAreaProvider initialMetrics={{ insets: { top, bottom, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height } }}>{node}</SafeAreaProvider>;
    await render(wrap(how === 'typed' ? rest : search));
    for (let n = screen.getByTestId('food-search-frame').parent; n; n = n.parent) {
      if (n.type === 'View' && n.props.onLayout) await fireEvent(n as never, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width, height } }, persist: nothing });
    }
    await emit('keyboardWillShow', height - keys, keys);
    const box = () => {
      const json = screen.toJSON() as unknown as Part | Part[];
      const all = onPhone(Array.isArray(json) ? json : [json], { width, height, fontScale, insets: { top, bottom, left: 0, right: 0 } });
      return all.find((p) => p.part.props.testID === 'food-search-line')!.y - all.find((p) => /ScrollView/.test(p.part.type))!.y;
    };
    let down = how === 'typed' ? box() : 900;
    const scroll = jest.spyOn(FlatList.prototype, 'scrollToOffset').mockImplementation(({ offset }) => { down = offset; });
    await fireEvent.scroll(screen.getByTestId('food-search-line'), { nativeEvent: { contentOffset: { x: 0, y: down }, contentSize: { width, height: 2400 }, layoutMeasurement: { width, height: 400 } } });
    await screen.rerender(wrap(how === 'typed' ? search : rest));
    scroll.mockRestore();
    expect(box() - down).toBeGreaterThanOrEqual(0);
  });
