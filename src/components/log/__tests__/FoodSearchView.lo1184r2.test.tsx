/**
 * LO-1184 round 2: the search box of a scrolled Add sheet. The top of the sheet scrolls with the foods now, and at the
 * second letter the tools, the meal to repeat and the tabs leave that top. Laid out by the phone's own layout engine, with
 * the keyboard up: the box the client types in is still in sight.
 */
import React from 'react';
import { DeviceEventEmitter, Dimensions, FlatList, Platform } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import FoodSearchModal from '../FoodSearchModal';
import type { SearchResult } from '../../../utils/log/types';
import { onPhone, type Part } from '../../../testSupport/phoneScreen';

const nothing = () => undefined;
const named = (names: string[]): SearchResult[] => names.map((name) => ({ id: name, name, calories: 97, protein: 9, carbs: 4, fat: 5, nutrient_basis: 'PER_100G', last_quantity: 170, last_unit: 'g' }));
const week = named(['Rolled oats', 'Greek yogurt', 'Chicken breast', 'Cheddar cheese', 'Chickpeas', 'Peach', 'Cherry tomatoes', 'Banana', 'Jasmine rice', 'Black beans', 'Almonds', 'Orange']);
const matches = named(['Chicken breast', 'Cheddar cheese', 'Chickpeas', 'Peach', 'Cherry tomatoes']);
const repeat = { date: '2026-11-04', calories: 412, entries: ['Rolled oats', 'Blueberries'].map((name) => ({ name, foodItemId: name, calories: 206, quantityMultiplier: 0.6 })) };
const fields = { foodName: '', calories: '', protein: '', carbs: '', fat: '', quantity: '1', unit: 'serving' };
const sheet = (words: string, found: SearchResult[], withMeal: boolean) => (
  <FoodSearchModal visible activeMealType="breakfast" onMealChange={mealRow ? nothing : undefined} onClose={nothing} searchQuery={words} onSearchChange={nothing} onClearSearch={nothing}
    onRetrySearch={nothing} searching={found.length === 5} showSlowMessage={false} searchError={null} searchResults={found} didYouMean={[]} recentTab="recent"
    onRecentTabChange={nothing} recentFoods={week} frequentFoods={week} onSelectFood={nothing} manualMode={false} onEnterManualMode={nothing}
    onExitManualMode={nothing} manualFields={fields} onManualFieldChange={nothing} onManualLog={nothing}
    repeatMeal={withMeal ? repeat : null} repeatMealTitle="Repeat yesterday's breakfast" onRepeatMeal={nothing} />
);
/** The choice of the meal over the tools: on the first day and at the day's own Add; not at a meal of the usual day. */
let mealRow = false;
const PHONES = [[360, 640, 24, 0, 260], [375, 667, 20, 0, 260], [390, 844, 47, 34, 336]] as const;
beforeEach(() => jest.replaceProperty(Platform, 'OS', 'ios'));
afterEach(() => jest.restoreAllMocks());

it.each(PHONES.flatMap((p) => ([false, true] as const).flatMap((meal) => (['the foods logged before', 'the full answer', 'the full answer, the choice of the meal'] as const).map((what) => [...p, meal, what] as const))))(
  '%i by %i (insets %i and %i, a keyboard of %i), a meal to repeat %s, %s: the box is still in sight after the second letter', async (width, height, top, bottom, keys, meal, what) => {
    const phone = { width, height, scale: 2, fontScale: 1 };
    Dimensions.set({ window: phone, screen: phone });
    const scrolled = jest.spyOn(FlatList.prototype, 'scrollToOffset').mockImplementation(() => undefined);
    mealRow = what.endsWith('meal');
    const found = what !== 'the foods logged before' ? named(Array.from({ length: 30 }, (_, i) => `Chicken dish ${i + 1}`)) : matches;
    const wrap = (node: React.ReactElement) => <SafeAreaProvider initialMetrics={{ insets: { top, bottom, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height } }}>{node}</SafeAreaProvider>;
    await render(wrap(sheet('', [], meal)));
    for (let n = screen.getByTestId('food-search-frame').parent; n; n = n.parent) {
      if (n.type === 'View' && n.props.onLayout) await fireEvent(n as never, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width, height } }, persist: nothing });
    }
    await act(async () => { DeviceEventEmitter.emit('keyboardWillShow', { endCoordinates: { screenX: 0, screenY: height - keys, width, height: keys }, duration: 0, easing: 'keyboard' }); });
    const drawn = () => {
      const json = screen.toJSON() as unknown as Part | Part[];
      const all = onPhone(Array.isArray(json) ? json : [json], { width, height, fontScale: 1, insets: { top, bottom, left: 0, right: 0 } });
      const at = all.findIndex((p) => /ScrollView/.test(p.part.type));
      return { list: all[at], page: all[at + 1], line: all.find((p) => p.part.props.testID === 'food-search-line')! };
    };
    const before = drawn();
    // The client has scrolled the foods until the box stands at the upper edge of the list, and taps it.
    const down = before.line.y - before.list.y;
    await fireEvent.scroll(screen.getByTestId('food-search-line'), { nativeEvent: { contentOffset: { x: 0, y: down }, contentSize: { width, height: before.page.height }, layoutMeasurement: { width, height: before.list.height } } });
    scrolled.mockClear();
    await screen.rerender(wrap(sheet('ch', found, meal)));
    const after = drawn();
    const furthest = Math.max(0, after.page.height - after.list.height);
    const at = scrolled.mock.calls.length ? scrolled.mock.calls[scrolled.mock.calls.length - 1][0].offset : Math.min(down, furthest);
    const topOfBox = after.line.y - at - after.list.y;
    console.log(`MEASURE ${width}x${height} repeat ${meal} ${what}: scrolled ${Math.round(down)}, list ${Math.round(after.list.height)} high, without a scroll back the box starts at ${Math.round(after.line.y - Math.min(down, furthest) - after.list.y)} and is ${Math.round(after.line.height)} high; now ${Math.round(topOfBox)}`);
    expect({ scrolledBefore: Math.round(down), boxStartsAt: Math.round(topOfBox), inSight: topOfBox >= -0.5 }).toEqual({ scrolledBefore: Math.round(down), boxStartsAt: expect.any(Number), inSight: true });
  });
