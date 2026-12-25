/**
 * MEAL-FOODS-M: the Foods card and the food page on a phone, laid out by the installed React Native's own engine
 * (testSupport/phoneScreen.ts) between the phone's edges and the tab bar, on three phones with text at 100, 130 and 200
 * percent: nothing is cut or passes the edge, what can be tapped is 44 points high, Done and "Added ..." are in sight, and
 * with the keyboard up the search box and two foods are.
 */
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

describe.each(SIZES)('%i by %i (edges %i and %i), text %f', (...size) => {
  const [width, height, , bottom, fontScale] = size;
  const floor = height - TAB_BAR - bottom;

  it.each<[string, MealTemplateItem[] | null]>([
    ['no foods', null], ['four foods', FOUR()], ['one without numbers', [{ name: LONG }, ...FOUR()]],
    ['twenty with names of 200 letters, over the limit', Array.from({ length: 20 }, () => line(LONG, 1111))],
  ])('1: the Foods card, %s', async (_, items) => {
    await show(MealEditor, { mealId: 'm' }, items, size);
    const all = laid(size, floor);
    const card = inside(all, id(all, 'meal-foods'));
    expect(faults(card, width)).toEqual([]);
    const rows = card.filter((p) => /^meal-food-/.test(String(p.part.props.testID)));
    expect(rows).toHaveLength(items?.length ?? 0);
    // The words of a food have room for a whole word; on the drawn phone the calories stand beside them.
    expect(rows.flatMap((row) => {
      const [name, line, kcal] = inside(all, row).filter((p) => p.part.type === 'Text');
      return [Math.max(name.width, line.width) < 110 && `${words(name)} has ${name.width}`, width === 390 && fontScale === 1 && kcal && kcal.y > ends(line) - 1 && `${words(kcal)} stands under the words`].filter(Boolean);
    })).toEqual([]);
  });

  it.each(['White rice, cooked', LONG])('5: after a food was added its line and Done are whole in sight, and foods stand over them (%s)', async (name) => {
    const Foods = require('../MealFoodsScreen').default;
    await show(Foods, { mealName: 'Chicken rice bowl', foods: FOUR() }, [line(name, 1, 'cup')], size);
    await fireEvent.press(screen.getByLabelText(/ kcal$/));
    await fireEvent.press(screen.getByTestId('quantity-log-food'));
    const all = laid(size, floor);
    const foot = id(all, 'foods-page-footer');
    const done = id(all, 'foods-done');
    const said = all.find((p) => p.part.type === 'Text' && /^\["Added/.test(words(p)))!;
    expect(ends(done)).toBeLessThanOrEqual(floor);
    expect([said.y >= foot.y, ends(said) <= done.y, done.height >= 54]).toEqual([true, true, true]);
    expect(faults(inside(all, foot).filter((p) => p !== done && !inside(all, done).includes(p)), width)).toEqual([]);
    const list = all.find((p) => /ScrollView/.test(p.part.type))!;
    expect(ends(list)).toBeLessThanOrEqual(foot.y + 0.5);
    expect(list.height).toBeGreaterThan(140);
    // The green top with the new sum is the first thing on the page, and all of it can be read.
    const title = all.find((p) => p.part.type === 'Text' && words(p) === '["Add foods"]')!;
    expect(title.y).toBeLessThan(110);
    if (fontScale === 1 && width >= 375) expect(ends(title)).toBeLessThan(list.y);
  });
});

/** What a phone tells when the keyboard comes; `inUse`: whether the search box is known to have it already. */
const keyboard = async (name: string, inUse: boolean) => {
  (TextInput.prototype as unknown as { isFocused: jest.Mock }).isFocused.mockReturnValue(inUse);
  await act(async () => { DeviceEventEmitter.emit(name, { endCoordinates: { screenX: 0, screenY: 300, width: 320, height: 260 }, duration: 0, easing: 'keyboard' }); });
};

describe.each(SIZES)('the second part, %i by %i (edges %i and %i), text %f', (...size) => {
  const [width, height, , bottom, fontScale] = size;
  const floor = height - TAB_BAR - bottom;

  it('10: the form of an own food: nothing passes the edge, its boxes have the room of the page, and no second green button stands there', async () => {
    const Foods = require('../MealFoodsScreen').default;
    await show(Foods, { mealName: 'Chicken rice bowl', foods: FOUR() }, FOUR(), size);
    await fireEvent.press(screen.getAllByLabelText(/ kcal$/)[0]);
    await fireEvent.press(screen.getByTestId('quantity-log-food'));
    await fireEvent.press(screen.getByLabelText('Quick add, enter a food manually'));
    const all = laid(size, floor);
    const form = all.find((p) => /ScrollView/.test(p.part.type))!;
    expect([id(all, 'foods-done'), form.height > floor * 0.55, form.y < 150]).toEqual([undefined, true, true]);
    expect(faults(inside(all, form).filter((p) => p.part.type !== 'Text' || !/Add to meal/.test(words(p))), width)).toEqual([]);
  });

  it('10: with the keyboard up a box of the form can be brought into sight whole', async () => {
    const Foods = require('../MealFoodsScreen').default;
    await show(Foods, { mealName: 'Chicken rice bowl', foods: FOUR() }, FOUR(), size);
    await fireEvent.press(screen.getByLabelText('Quick add, enter a food manually'));
    const form = laid(size, height - (width === 390 ? 336 : 260)).find((p) => /ScrollView/.test(p.part.type))!;
    expect(form.height).toBeGreaterThan(72 * fontScale); // the tile of a number
  });

  it('5: with a food added and the keyboard up the search box is whole in sight, over the foot and the keyboard', async () => {
    const Foods = require('../MealFoodsScreen').default;
    await show(Foods, { mealName: 'Chicken rice bowl', foods: FOUR() }, FOUR(), size);
    await fireEvent.press(screen.getAllByLabelText(/ kcal$/)[0]);
    await fireEvent.press(screen.getByTestId('quantity-log-food'));
    await keyboard('keyboardWillShow', true);
    const over = height - (width === 390 ? 336 : 260);
    const all = laid(size, over);
    const box = id(all, 'food-search-line');
    const done = id(all, 'foods-done');
    expect([box.y >= size[2], ends(box) <= Math.min(over, id(all, 'foods-page-footer').y) + 0.5, !done || ends(done) <= over]).toEqual([true, true, true]);
    await fireEvent.changeText(screen.getByPlaceholderText('Search foods...'), 'co');
    expect(screen.getByText(/^(Enter manually|Not found\? Quick add it)$/)).toBeTruthy(); // a food that is not found can be typed in at every size
    await keyboard('keyboardWillHide', false);
    expect(screen.getByTestId('foods-done')).toBeTruthy();
  });

  it('11: "Swap for another food" stands beside Remove, or over it where the two do not fit', async () => {
    await show(MealEditor, { mealId: 'm' }, FOUR(), size);
    await fireEvent.press(screen.getByTestId('meal-food-0'));
    const sheet = ([screen.toJSON()].flat() as unknown as Part[]);
    const find = (parts: (Part | string)[]): Part | undefined => { for (const p of parts) { if (typeof p === 'string') continue; if (p.type === 'Modal') return p; const inner = find(p.children ?? []); if (inner) return inner; } return undefined; };
    const all = onPhone(find(sheet)!.children as Part[], { width, height, fontScale });
    const [swap, remove, cancel] = ['Swap for another food', 'Remove', 'Cancel'].map((label) => all.find((p) => p.part.props.accessibilityLabel === label)!);
    expect([swap, remove, cancel].map((p) => p.height >= 43.9 && p.x >= 20 && p.x + p.width <= width - 20)).toEqual([true, true, true]);
    if (width === 390 && fontScale === 1) expect([Math.abs(swap.y - remove.y) < 1, swap.x + swap.width <= remove.x]).toEqual([true, true]);
    else expect(Math.abs(swap.y - remove.y) < 1 ? swap.x + swap.width <= remove.x : ends(swap) <= remove.y + 1).toBe(true);
    expect(cancel.y).toBeGreaterThanOrEqual(ends(remove) - 1);
  });
});

it.each([['no food added yet', false, 'co'], ['a food added', true, 'co'], ['a food added and a corrected word', true, 'riice']])('4: 375 by 667 with the keyboard up, %s: the search box and two foods are in sight; the title goes, the numbers stay', async (_, one, typed) => {
  const size = [375, 667, 20, 0, 1] as const;
  const Foods = require('../MealFoodsScreen').default;
  await show(Foods, { mealName: 'Chicken rice bowl', foods: FOUR() }, FOUR(), size);
  if (one) {
    await fireEvent.press(screen.getAllByLabelText(/ kcal$/)[0]);
    await fireEvent.press(screen.getByTestId('quantity-log-food'));
  }
  expect(screen.getByText('Add foods')).toBeTruthy();
  const { isFocused } = TextInput.prototype as unknown as { isFocused: jest.Mock };
  const emit = (name: string) => act(async () => { DeviceEventEmitter.emit(name, { endCoordinates: { screenX: 0, screenY: 407, width: 375, height: 260 }, duration: 0, easing: 'keyboard' }); });
  isFocused.mockReturnValue(false);
  await emit('keyboardWillShow'); // the box of the amount
  expect(screen.getByText('Add foods')).toBeTruthy();
  isFocused.mockReturnValue(true);
  await emit('keyboardWillShow');
  await fireEvent.changeText(screen.getByPlaceholderText('Search foods...'), typed); // "co" stands in "White rice, cooked" and in "Broccoli"
  if (typed === 'riice') await screen.findByText('Showing results for "rice"', {}, { timeout: 3000 });
  const all = laid(size, 667 - 260);
  const foot = id(all, 'foods-page-footer');
  const seen = (p: Placed) => p.y >= 20 && ends(p) <= foot.y + 0.5;
  expect(seen(id(all, 'food-search-line'))).toBe(true);
  expect(all.filter((p) => p.part.props.accessibilityRole === 'button' && / kcal$/.test(String(p.part.props.accessibilityLabel)) && seen(p)).length).toBeGreaterThanOrEqual(2);
  expect([!!screen.queryByText('Add foods'), !!screen.queryByText(/^[\d,]+ kcal · P \d+ · C \d+ · F \d+$/), !!screen.queryByTestId('foods-done')]).toEqual([false, true, one]);
  await emit('keyboardWillHide');
  expect(screen.getByText('Add foods')).toBeTruthy();
  isFocused.mockReset();
});

it('4: an iPhone may tell of the keyboard before it tells that the search box is in use: once it has both, the title is gone and two foods are in sight', async () => {
  const size = [375, 667, 20, 0, 1] as const;
  const Foods = require('../MealFoodsScreen').default;
  await show(Foods, { mealName: 'Chicken rice bowl', foods: FOUR() }, FOUR(), size);
  await fireEvent.press(screen.getAllByLabelText(/ kcal$/)[0]);
  await fireEvent.press(screen.getByTestId('quantity-log-food'));
  await keyboard('keyboardWillShow', false);
  await keyboard('keyboardDidShow', true);
  await fireEvent.changeText(screen.getByPlaceholderText('Search foods...'), 'co');
  const all = laid(size, 667 - 260);
  const foot = id(all, 'foods-page-footer');
  expect(screen.queryByText('Add foods')).toBeNull();
  expect(all.filter((p) => p.part.props.accessibilityRole === 'button' && / kcal$/.test(String(p.part.props.accessibilityLabel)) && p.y >= 20 && ends(p) <= foot.y + 0.5).length).toBeGreaterThanOrEqual(2);
});
