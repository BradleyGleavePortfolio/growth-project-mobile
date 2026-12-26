/**
 * MEAL-FOODS-PLAN-M: the day plan with meals of foods, the Add page with "New meal", and the meal page and the food page with
 * the food limits of the plan's clients, laid out by the installed React Native's own engine (testSupport/phoneScreen.ts) on
 * three phones with text at 100, 130 and 200 percent: nothing is cut or passes the edge, and what can be tapped is 44 high.
 */
import React from 'react';
import { DeviceEventEmitter, Dimensions, TextInput } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';

type Row = Record<string, any>;
const mockRoster: Row = { data: [
  { id: 'c1', name: 'Maya Chen', email: '', limits: { kind: 'named', names: ['nut allergy'] } },
  { id: 'c2', name: 'Christopher Martinez-Richardson', email: '', limits: { kind: 'named', names: ['nut allergy', 'dairy allergy', 'gluten-free'] } },
], isFetchedAfterMount: true, isError: false, isFetching: false, isLoading: false, refetch: jest.fn() };
jest.mock('../../../../services/api', () => ({ __esModule: true, coachApi: {}, recipesApi: { list: async () => ({ data: [] }) },
  foodApi: { search: async () => ({ data: { results: [] } }) }, default: { get: () => new Promise(() => undefined) } }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach' }) }));
jest.mock('../../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => true }));
jest.mock('../../../../hooks/usePrograms', () => ({ ...jest.requireActual('../../../../hooks/usePrograms'), useAssignableClients: () => mockRoster }));
jest.mock('../../../../hooks/useMealTemplates', () => ({ ...jest.requireActual('../../../../hooks/useMealTemplates'),
  useMealPlanRuns: () => ({ runs: ['c1', 'c2'].map((client) => ({ plan: { id: 'p1' }, client, from: '2026-01-01' })), error: null }) }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({}), usePreventRemove: () => undefined, useFocusEffect: () => undefined, useIsFocused: () => true }));

import type { MealTemplateItem } from '../../../../api/mealTemplatesApi';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';
import { mealLine } from '../../../../utils/log/mealFoods';
import MealEditor from '../../CoachMealTemplatesScreen';
import DayPlanBuilder from '../DayPlanBuilderScreen';
import MealFoods from '../MealFoodsScreen';
import MealPicker from '../MealPickerScreen';

jest.setTimeout(300000);
const TAB_BAR = 64;
const PHONES = [[320, 568, 20, 0], [375, 667, 20, 0], [390, 844, 47, 34]] as const;
const SIZES = PHONES.flatMap((phone) => ([1, 1.3, 2] as const).map((text) => [...phone, text] as const));
type Size = readonly [number, number, number, number, number];
const LONG = 'Beef loin top sirloin cap steak boneless separable lean only trimmed to an eighth of an inch fat all grades cooked grilled with Worcestershire and buttermilk marinade over Mediterranean vegetable rice pilaf'.padEnd(200, 'e');
const line = (name: string, quantity = 150) => mealLine({ id: name, name, calories: 165, protein: 31, carbs: 12, fat: 3.6, nutrient_basis: 'PER_100G' }, quantity, 'g');
const FOUR = ['Chicken breast, grilled', 'White rice, cooked', 'Avocado', 'Broccoli, steamed'].map((name) => line(name));
const meal = (id: string, name: string, items: MealTemplateItem[] | null, archived_at: string | null = null) => ({ id, coach_id: 'coach', name, description: null, calories_kcal: 1620, protein_g: 155, carbs_g: 160, fats_g: 117,
  fiber_g: null, items, created_at: '2026-11-01T00:00:00.000Z', archived_at, swap_template_ids: [], recipe_id: null });
const MEALS = [meal('m1', 'Overnight oats', null), meal('m2', 'Chicken rice bowl', FOUR), meal('m3', LONG.slice(0, 120), Array.from({ length: 20 }, () => line(LONG))), meal('m4', 'Old meal', FOUR, '2026-12-01T00:00:00.000Z')];
const KINDS = ['breakfast', 'lunch', 'preworkout', 'postworkout'];
const PLAN = { id: 'p1', coach_id: 'coach', name: 'Training day', notes: null, created_at: '2026-11-01T00:00:00.000Z', archived_at: null,
  slots: MEALS.map((m, order) => ({ id: `s${order}`, daily_meal_plan_id: 'p1', meal_template_id: m.id, slot_label: KINDS[order], order, time_of_day: null, meal_template: m })) };
let client: QueryClient;

/** A page of the Programs stack on that phone; its plan has two clients with food limits. */
async function show(Page: React.ComponentType<any>, params: object, [width, height, top, bottom, fontScale]: Size) {
  const window = { width, height, scale: 3, fontScale };
  Dimensions.set({ window, screen: window });
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(['meal-templates'], MEALS.slice(0, 3));
  client.setQueryData(['daily-meal-plans'], [PLAN]);
  client.setQueryData(['daily-meal-plans', 'p1'], PLAN);
  const props = { route: { params }, navigation: { navigate: jest.fn(), goBack: jest.fn(), popTo: jest.fn(), setParams: jest.fn() } };
  await render(<SafeAreaProvider initialMetrics={{ insets: { top, bottom: 0, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height: height - TAB_BAR - bottom } }}>
    <QueryClientProvider client={client}><Page {...props} /></QueryClientProvider></SafeAreaProvider>);
}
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
    ...texts.filter((p) => p.part.props.numberOfLines).map((p) => `${words(p)} can be cut`),
    ...parts.filter((p) => p.part.props.accessibilityRole === 'button' && p.height < 43.9).map((p) => `${String(p.part.props.accessibilityLabel)} is ${p.height} high`),
    ...texts.flatMap((a, i) => texts.slice(i + 1).filter((b) => !JSON.stringify(a.part).includes(JSON.stringify(b.part)) && a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5 && a.y < ends(b) - 1 && b.y < ends(a) - 1)
      .map((b) => `${words(a)} over ${words(b)}`)),
  ];
};
afterEach(() => { client.clear(); jest.restoreAllMocks(); });

describe.each(SIZES)('%i by %i (edges %i and %i), text %f', (...size) => {
  const [width, height, , bottom, fontScale] = size;
  const floor = height - TAB_BAR - bottom;

  it('2: the meals of the day plan: every word whole, the row and Swap apart and big enough', async () => {
    await show(DayPlanBuilder, { planId: 'p1' }, size);
    const all = laid(size, floor);
    const rows = PLAN.slots.map((_, i) => id(all, `plan-meal-${i}`));
    const swaps = all.filter((p) => /^Swap /.test(String(p.part.props.accessibilityLabel)));
    expect([rows.length, swaps.length]).toEqual([4, 4]);
    rows.forEach((row, i) => {
      const own = inside(all, row);
      expect(faults(own, width)).toEqual([]);
      expect(own.filter((p) => p.part.type === 'Text' && (p.x + p.width > row.x + row.width + 0.5 || ends(p) > ends(row) + 0.5))).toEqual([]);
      expect([row.height >= 64, swaps[i].x >= row.x + row.width, swaps[i].width >= 44, swaps[i].height >= 44, swaps[i].x + swaps[i].width <= width - 16]).toEqual([true, true, true, true, true]);
    });
    if (fontScale === 1 && width === 390) expect(rows[1].height).toBeLessThan(140); // name, numbers and foods, each on its own line or two
  });

  it('9: the meal page opened from the plan: the food limits right under the green top, over its foods', async () => {
    await show(MealEditor, { mealId: 'm2', from: { planId: 'p1', kind: 'lunch', slotId: 's1' } }, size);
    const all = laid(size, floor);
    const [mast, limits, card] = ['meal-masthead', 'food-limits', 'meal-foods'].map((name) => id(all, name));
    expect([limits.y >= ends(mast), limits.y < ends(mast) + 40, ends(limits) <= card.y, id(all, 'meal-reach')]).toEqual([true, true, true, undefined]);
    expect(faults([...inside(all, limits), ...inside(all, card)], width)).toEqual([]);
  });

  it('6: the meal page opened from Meals: the line about its plans at the end of its foods', async () => {
    await show(MealEditor, { mealId: 'm2' }, size);
    const all = laid(size, floor);
    const [card, reach] = ['meal-foods', 'meal-reach'].map((name) => id(all, name));
    expect([ends(reach) <= ends(card), id(all, 'food-limits')]).toEqual([true, undefined]);
    expect(faults(inside(all, card), width)).toEqual([]);
    expect(reach.y).toBeGreaterThan(Math.max(...inside(all, card).filter((p) => /^meal-food-/.test(String(p.part.props.testID))).map(ends)) - 1);
  });

  it('9: the food page behind it says the same line under its green top, and its foods keep their room', async () => {
    await show(MealFoods, { mealName: 'Chicken rice bowl', foods: FOUR, planId: 'p1' }, size);
    const all = laid(size, floor);
    const limits = id(all, 'food-limits');
    const title = all.find((p) => p.part.type === 'Text' && words(p) === '["Add foods"]')!;
    expect([limits.y > ends(title), ends(limits) <= id(all, 'food-search-line').y]).toEqual([true, true]);
    expect(faults(inside(all, limits), width)).toEqual([]);
  });

  it('1: "New meal" stands over "Your meals", 44 points high', async () => {
    await show(MealPicker, { planId: 'p1' }, size);
    const all = laid(size, floor);
    const add = all.find((p) => p.part.props.accessibilityLabel === 'New meal')!;
    const title = all.find((p) => p.part.type === 'Text' && words(p) === '["Your meals"]')!;
    expect([add.height >= 43.9, ends(add) <= title.y, add.y >= ends(id(all, 'pick-search'))]).toEqual([true, true, true]);
    expect(faults([...inside(all, add), ...['pick-m1', 'pick-m2', 'pick-m3'].flatMap((name) => inside(all, id(all, name)))], width)).toEqual([]);
  });
});

it.each([[[375, 667, 20, 0, 1], 260, false], [[390, 844, 47, 34, 1], 336, true]] as const)('9: %j with the keyboard up: the search box and two foods stay in sight; the limits stay where there is room, else come back with it', async (size, keys, stays) => {
  const [width, height] = size;
  const { isFocused } = TextInput.prototype as unknown as { isFocused: jest.Mock };
  const emit = (name: string) => act(async () => { DeviceEventEmitter.emit(name, { endCoordinates: { screenX: 0, screenY: height - keys, width, height: keys }, duration: 0, easing: 'keyboard' }); });
  await show(MealFoods, { mealName: 'Chicken rice bowl', foods: FOUR, planId: 'p1' }, size);
  isFocused.mockReturnValue(true);
  await emit('keyboardWillShow');
  await fireEvent.changeText(screen.getByPlaceholderText('Search foods...'), 'co');
  const all = laid(size, height - keys);
  const seen = (p: Placed) => p.y >= size[2] && ends(p) <= height - keys + 0.5;
  expect(seen(id(all, 'food-search-line'))).toBe(true);
  expect(all.filter((p) => p.part.props.accessibilityRole === 'button' && / kcal$/.test(String(p.part.props.accessibilityLabel)) && seen(p)).length).toBeGreaterThanOrEqual(2);
  expect(!!screen.queryByTestId('food-limits')).toBe(stays);
  await emit('keyboardWillHide');
  expect(screen.getByTestId('food-limits')).toBeTruthy();
  isFocused.mockReset();
});
