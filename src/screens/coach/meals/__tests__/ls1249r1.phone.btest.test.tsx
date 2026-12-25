/** LS lens, round 1 of growth-project-mobile#1249: the food page and the card on small phones. The harness is that of mealFoods.phone.test.tsx. */
import React from 'react';
import { DeviceEventEmitter, Dimensions, TextInput } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { MealTemplateItem } from '../../../../api/mealTemplatesApi';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';
import { mealLine } from '../../../../utils/log/mealFoods';
import type { SearchResult } from '../../../../utils/log/types';

jest.mock('../../../../services/api', () => ({ __esModule: true, coachApi: {}, recipesApi: { list: async () => ({ data: [] }) }, foodApi: { search: async () => ({ data: { results: ['Rice cakes', 'Rice pudding', 'Rice noodles'].map((name) => ({ id: name, name, calories: 100, protein_g: 1, carbs_g: 1, fat_g: 1 })), corrected_query: 'rice' } }) },
  default: { get: () => new Promise(() => undefined) } }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach' }) }));
jest.mock('../../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => true }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({}), usePreventRemove: () => undefined, useFocusEffect: () => undefined, useIsFocused: () => true }));

import MealEditor from '../../CoachMealTemplatesScreen';

const TAB_BAR = 64;
const PHONES = [[320, 568, 20, 0], [375, 667, 20, 0], [390, 844, 47, 34]] as const;
const SIZES = PHONES.flatMap((phone) => ([1, 1.3, 2] as const).map((text) => [...phone, text] as const));
const food = (name: string, kcal = 165): SearchResult => ({ id: name, name, calories: kcal, protein: 31, carbs: 12, fat: 3.6, nutrient_basis: 'PER_100G', serving_size: '1 cup', serving_size_grams: 158,
  supports_volume_units: true, cup_grams: 158, tbsp_grams: 10, tsp_grams: 3 });
const line = (name: string, quantity = 150, unit = 'g') => mealLine(food(name), quantity, unit);
const LONG = 'Beef loin top sirloin cap steak boneless separable lean only trimmed to an eighth of an inch fat all grades cooked grilled with Worcestershire and buttermilk marinade over Mediterranean vegetable rice pilaf'.padEnd(200, 'e');
const FOUR = () => [line('Chicken breast, grilled'), line('White rice, cooked', 1, 'cup'), line('Avocado', 70), line('Broccoli, steamed', 1, 'cup')];
const meal = (items: MealTemplateItem[] | null) => ({ id: 'm', coach_id: 'coach', name: 'Chicken rice bowl', description: null, calories_kcal: 1620, protein_g: 155, carbs_g: 160, fats_g: 117, fiber_g: null, items,
  created_at: '2026-11-01T00:00:00.000Z', archived_at: null, swap_template_ids: [], recipe_id: null });
let client: QueryClient;
type Size = readonly [number, number, number, number, number];

/** A page of the Programs stack on that phone. */
async function show(Page: React.ComponentType<any>, params: object, items: MealTemplateItem[] | null, [width, height, top, bottom, fontScale]: Size) {
  const window = { width, height, scale: 3, fontScale };
  Dimensions.set({ window, screen: window });
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(['meal-templates'], [meal(items)]);
  const props = { route: { params }, navigation: { navigate: jest.fn(), goBack: jest.fn(), popTo: jest.fn() } };
  await render(<SafeAreaProvider initialMetrics={{ insets: { top, bottom: 0, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height: height - TAB_BAR - bottom } }}>
    <QueryClientProvider client={client}><Page {...props} /></QueryClientProvider></SafeAreaProvider>);
}
/** Every part of the page with its place; `floor` is where the page ends: over the tab bar, or over the keyboard. */
const laid = ([width, , , , fontScale]: Size, floor: number) => onPhone([screen.toJSON()].flat() as unknown as Part[], { width, height: floor, fontScale });
const ends = (p: Placed) => p.y + p.height;
const words = (p: Placed) => JSON.stringify(p.part.children).slice(0, 40);
const id = (all: Placed[], testID: string) => all.find((p) => p.part.props.testID === testID)!;
const inside = (all: Placed[], box: Placed) => { const own = new Set<unknown>(); const walk = (p: Part) => { own.add(p); (p.children ?? []).forEach((c) => typeof c !== 'string' && walk(c)); }; walk(box.part); return all.filter((p) => own.has(p.part)); };
/** What is wrong with these parts: words cut or past the edge, a button lower than a finger, two words over each other. */
const faults = (parts: Placed[], width: number) => {
  const texts = parts.filter((p) => p.part.type === 'Text');
  return [
    ...texts.filter((p) => p.x + p.width > width - 23.5 || p.x < 23.5).map((p) => `${words(p)} passes the edge`),
    ...texts.filter((p) => p.part.props.numberOfLines === 1).map((p) => `${words(p)} can be cut`),
    ...parts.filter((p) => p.part.props.accessibilityRole === 'button' && p.height < 43.9).map((p) => `${String(p.part.props.accessibilityLabel)} is ${p.height} high`),
    ...texts.flatMap((a, i) => texts.slice(i + 1).filter((b) => !JSON.stringify(a.part).includes(JSON.stringify(b.part)) && a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5 && a.y < ends(b) - 1 && b.y < ends(a) - 1) // the phone rounds each line up to a whole pixel
      .map((b) => `${words(a)} over ${words(b)}`)),
  ];
};
afterEach(() => { client.clear(); jest.restoreAllMocks(); });

const kcalRows = (all: Placed[]) => all.filter((p) => p.part.props.accessibilityRole === 'button' && / kcal$/.test(String(p.part.props.accessibilityLabel)));

describe.each<[string, Size, number, boolean]>([
  ['320 by 568, keyboard 253', [320, 568, 20, 0, 1], 253, true], ['375 by 667 at 130 percent, keyboard 260', [375, 667, 20, 0, 1.3], 260, true],
  ['390 by 844, keyboard 336', [390, 844, 47, 34, 1], 336, true], ['390 by 844 at 200 percent, keyboard 336', [390, 844, 47, 34, 2], 336, true],
  ['375 by 667, the box not known to be in use when the keyboard comes', [375, 667, 20, 0, 1], 260, false],
])('LS e: the food page with the keyboard up, %s', (_, size, keyboard, known) => {
  it.each([false, true])('a food added: %s', async (one) => {
    const Foods = require('../MealFoodsScreen').default;
    await show(Foods, { mealName: 'Chicken rice bowl', foods: FOUR() }, FOUR(), size);
    if (one) {
      await fireEvent.press(screen.getAllByLabelText(/ kcal$/)[0]);
      await fireEvent.press(screen.getByTestId('quantity-log-food'));
    }
    const { isFocused } = TextInput.prototype as unknown as { isFocused: jest.Mock };
    isFocused.mockReturnValue(known);
    await act(async () => { DeviceEventEmitter.emit('keyboardWillShow', { endCoordinates: { screenX: 0, screenY: size[1] - keyboard, width: size[0], height: keyboard }, duration: 0, easing: 'keyboard' }); });
    await fireEvent.changeText(screen.getByPlaceholderText('Search foods...'), 'co');
    const all = laid(size, size[1] - keyboard);
    const foot = id(all, 'foods-page-footer');
    const end = foot ? foot.y : size[1] - keyboard;
    const box = id(all, 'food-search-line');
    const seen = kcalRows(all).filter((p) => p.y >= size[2] && ends(p) <= end + 0.5).length;
    const done = id(all, 'foods-done');
    console.log(JSON.stringify({ size, keyboard, known, one, box: [box.y, ends(box)], end, foods: kcalRows(all).map((p) => [p.y, ends(p)]), seen, done: done && [done.y, ends(done)] }));
    expect(box.y >= size[2] && ends(box) <= end).toBe(true);
    if (done) expect(ends(done)).toBeLessThanOrEqual(size[1] - keyboard);
    isFocused.mockReset();
  });
});

describe.each(SIZES)('LS f: the card with the line of what was typed, %i by %i (edges %i and %i), text %f', (...size) => {
  it('nothing is cut, passes the edge or lies over another word; buttons are 44 high', async () => {
    const width = size[0];
    const { MealFoodsBlock } = require('../MealFoodsBlock');
    const Page = () => { const { Screen } = require('../../../../ui/layout/Screen'); return <Screen edges={['bottom']}><MealFoodsBlock foods={[line(LONG, 1234.56), line('Soup', 12.5, 'cup'), { name: 'Oats' }]} typed="1,620 kcal · P 155 · C 160 · F 117"
      over="Up to 2,000 kcal, 300 g protein, 400 g carbs and 200 g fat." onAdd={() => undefined} onOpen={() => undefined} /></Screen>; };
    await show(Page, {}, null, size);
    const all = laid(size, 4000);
    expect(faults(inside(all, id(all, 'meal-foods')), width)).toEqual([]);
  });
});

it('LS g: 375 by 667: an iPhone tells of the keyboard before it tells that the box is in use; once both are known the title is gone and two foods are in sight', async () => {
  const size = [375, 667, 20, 0, 1] as const;
  const Foods = require('../MealFoodsScreen').default;
  await show(Foods, { mealName: 'Chicken rice bowl', foods: FOUR() }, FOUR(), size);
  await fireEvent.press(screen.getAllByLabelText(/ kcal$/)[0]);
  await fireEvent.press(screen.getByTestId('quantity-log-food'));
  const { isFocused } = TextInput.prototype as unknown as { isFocused: jest.Mock };
  const emit = (name: string) => act(async () => { DeviceEventEmitter.emit(name, { endCoordinates: { screenX: 0, screenY: 407, width: 375, height: 260 }, duration: 0, easing: 'keyboard' }); });
  isFocused.mockReturnValue(false);
  await emit('keyboardWillShow');
  isFocused.mockReturnValue(true);
  await fireEvent(screen.getByPlaceholderText('Search foods...'), 'focus');
  await emit('keyboardDidShow');
  await fireEvent.changeText(screen.getByPlaceholderText('Search foods...'), 'co');
  const all = laid(size, 667 - 260);
  const foot = id(all, 'foods-page-footer');
  isFocused.mockReset();
  expect([!!screen.queryByText('Add foods'), kcalRows(all).filter((p) => p.y >= 20 && ends(p) <= foot.y + 0.5).length]).toEqual([false, 2]);
});
