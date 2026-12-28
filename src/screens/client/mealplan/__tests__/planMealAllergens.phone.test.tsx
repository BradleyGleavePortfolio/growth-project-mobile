/**
 * RECIPE-PAGE-M (DECISION 8065320169 on #1251) on a phone, laid out by the installed React Native's own engine: a plan meal with
 * foods of its own and a recipe says its allergens first, in sight without a scroll, and with large text an amount stands under its name.
 */
import React from 'react';
import { Dimensions } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { getTodayString } from '../../../../utils/date';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';
import { BOWL, food, planDay, planSlot } from '../../../../testSupport/planFoods';
import PlanMealScreen from '../PlanMealScreen';

const mockRecipe = { id: 'r1', title: 'Rice bowl', library_key: 'tgp/bowl', ingredients: Array.from({ length: 12 }, (_, i) => `${i + 1} cups food ${i + 1}`), instructions: Array(6).fill('Stir until it is hot.'), tags: [],
  allergens: ['dairy', 'soy', 'gluten'], allergens_may_contain: ['gluten'], allergens_declared: true };
const FOODS = [...BOWL, food('Strawberries and blueberries, frozen, unsweetened', '1 1/2 cup sliced (249 g)', 1248, 105, 112, 110)];
jest.mock('../../../../services/api', () => ({ __esModule: true, recipesApi: { getById: async () => ({ data: mockRecipe }) }, listsApi: {}, foodApi: {}, logApi: { getDaily: async () => ({ data: { entries: [] } }) },
  default: { get: async (url: string) => ({ data: url.startsWith('/me/meal-plan') ? mockPlan : { name: 'Sam Reid' } }) } }));
let mockPlan: unknown;
jest.mock('@react-navigation/native', () => ({ useRoute: () => ({ params: { date: jest.requireActual('../../../../utils/date').getTodayString(), slotId: 's-l' } }),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }), useFocusEffect: jest.fn() }));

let mockWindow = { width: 390, height: 844, scale: 3, fontScale: 1 }; // jest answers with a size of its own
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));

const TAB_BAR = 64;
const end = (p: Placed) => p.y + p.height;
async function lay(width: number, height: number, top: number, bottom: number, fontScale: number) {
  mockWindow = { width, height, scale: 3, fontScale };
  Dimensions.set({ window: mockWindow, screen: mockWindow });
  mockPlan = planDay(getTodayString(), [planSlot(FOODS, { recipe: 'r1' })]);
  await render(<SafeAreaProvider initialMetrics={{ insets: { top, bottom: 0, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height } }}>
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })}><PlanMealScreen /></QueryClientProvider></SafeAreaProvider>);
  await screen.findByTestId('plan-meal-allergens');
  await screen.findByTestId('plan-meal-log');
  const all = onPhone([screen.toJSON()].flat() as unknown as Part[], { width, height: height - TAB_BAR - bottom, fontScale });
  return { all, by: (id: string) => all.find((p) => p.part.props.testID === id)! };
}

it.each([[390, 844, 47, 34], [375, 667, 20, 0]])('10: at %i by %i the allergens stand first on the paper, over the portion and the ingredients, whole and in sight over the foot', async (...phone) => {
  const { by } = await lay(...phone, 1);
  const [allergens, portion, ingredients, foot] = ['plan-meal-allergens', 'plan-meal-portion', 'plan-meal-ingredients', 'plan-meal-log'].map(by);
  expect(screen.getByText('Contains dairy and soy. May contain gluten. Check the ingredients below before you cook.')).toBeTruthy();
  expect([end(allergens) <= portion.y, end(portion) <= ingredients.y]).toEqual([true, true]);
  expect(end(allergens)).toBeLessThanOrEqual(foot.y);
});

it.each([[320, 1], [390, 1], [320, 1.3], [390, 1.3], [320, 2], [390, 2]])('an amount of a food at %i wide, text %f: beside its name, with large text under it, and nothing past the edge', async (width, text) => {
  const { all } = await lay(width, 844, 20, 0, text);
  const words = (own: string, from = 0) => all.findIndex((p, i) => i > from && p.part.type === 'Text' && p.part.children?.[0] === own);
  for (const { name, portion } of FOODS) {
    const at = words(name);
    const [left, amount] = [all[at], all[words(portion!, at)]];
    expect(text > 1.15 ? amount.y >= end(left) - 1 && Math.abs(amount.x - left.x) < 1 : amount.x >= left.x + left.width).toBe(true);
    expect([left, amount].every((p) => p.x >= 23.5 && p.x + p.width <= width - 23.5)).toBe(true);
  }
});
