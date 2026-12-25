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
  const texts = parts.filter((p) => p.part.type === 'Text' && [...(p.part.children ?? []).join('')].length > 1); // an icon is one letter
  return [
    ...texts.filter((p) => p.x + p.width > width - 23.5 || p.x < 23.5).map((p) => `${words(p)} passes the edge`),
    ...texts.filter((p) => p.part.props.numberOfLines === 1).map((p) => `${words(p)} can be cut`),
    ...parts.filter((p) => p.part.props.accessibilityRole === 'button' && p.height < 43.9).map((p) => `${String(p.part.props.accessibilityLabel)} is ${p.height} high`),
    ...texts.flatMap((a, i) => texts.slice(i + 1).filter((b) => !JSON.stringify(a.part).includes(JSON.stringify(b.part)) && a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5 && a.y < ends(b) - 1 && b.y < ends(a) - 1) // the phone rounds each line up to a whole pixel
      .map((b) => `${words(a)} over ${words(b)}`)),
  ];
};
afterEach(() => { client.clear(); jest.restoreAllMocks(); (TextInput.prototype as unknown as { isFocused: jest.Mock }).isFocused.mockReset(); });

const keyboard = async (name: string, inUse: boolean) => {
  (TextInput.prototype as unknown as { isFocused: jest.Mock }).isFocused.mockReturnValue(inUse);
  await act(async () => { DeviceEventEmitter.emit(name, { endCoordinates: { screenX: 0, screenY: 300, width: 320, height: 260 }, duration: 0, easing: 'keyboard' }); });
};
describe.each(SIZES)('LO %i by %i (edges %i and %i), text %f', (...size) => {
  const [width, height, , bottom, fontScale] = size;
  const floor = height - TAB_BAR - bottom;
  const Foods = () => require('../MealFoodsScreen').default;
  it.each(['White rice, cooked', LONG])('LO 7a: the page of a swap: its title and what goes can be read, the search box is in reach (%s)', async (name) => {
    await show(Foods(), { mealName: 'Chicken rice bowl', foods: [line(name), ...FOUR()], swap: 0 }, FOUR(), size);
    const all = laid(size, floor);
    const texts = all.filter((p) => p.part.type === 'Text');
    const title = texts.find((p) => words(p) === '["Swap for another food"]')!;
    const said = texts.find((p) => /Instead of/.test(words(p)))!;
    expect([title.x >= 20, title.x + title.width <= width - 19.5, said.x + said.width <= width - 19.5, ends(title) <= said.y + 1]).toEqual([true, true, true, true]);
    expect(faults(inside(all, id(all, 'food-search-line')), width)).toEqual([]);
    await keyboard('keyboardWillShow', true);
    const over = height - (width === 390 ? 336 : 260);
    const typing = laid(size, over);
    const box = id(typing, 'food-search-line');
    expect([box.y >= size[2], ends(box) <= over]).toEqual([true, true]);
  });
  it('LO 7b: nothing loads: the sentences and the way to try again are whole', async () => {
    await show(Foods(), { mealName: 'Chicken rice bowl', foods: FOUR() }, null, size);
    const all = laid(size, floor);
    const list = all.find((p) => /ScrollView/.test(p.part.type))!;
    expect(faults(inside(all, list).filter((p) => p.part.type !== 'Text' || !/Recent|Frequent/.test(words(p))), width)).toEqual([]);
  });
  it('LO 7c: the form with a box missing, as "Use this food": no word is cut or stands over another', async () => {
    await show(Foods(), { mealName: 'Chicken rice bowl', foods: FOUR(), swap: 1 }, FOUR(), size);
    await fireEvent.press(screen.getByLabelText('Quick add, enter a food manually'));
    const all = laid(size, floor);
    const form = all.find((p) => /ScrollView/.test(p.part.type))!;
    expect(faults(inside(all, form).filter((p) => p.part.type !== 'Text' || !/Use this food/.test(words(p))), width)).toEqual([]);
  });
});
