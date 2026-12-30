/** GROCERY-LINE-BREAK-M: a coach's food whose portion holds a line break, on the grocery page and in the Kitchen's count. From the seat LS's test of #1363. */
import React from 'react';
import { render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import GroceryListScreen from '../GroceryListScreen';
import KitchenScreen from '../kitchen/KitchenScreen';
import { groceryItems } from '../mealplan/planMeal';
import { listsApi } from '../../../services/api';
import { mapFoodItem } from '../../../utils/log/mapFoodItem';
import { mealLine } from '../../../utils/log/mealFoods';

jest.mock('../../../components/StatusBarBand', () => ({ useStatusBarBand: () => undefined }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ goBack: jest.fn(), navigate: jest.fn(), getParent: jest.fn(), addListener: () => () => undefined }) }));
jest.mock('../../../components/FadeInView', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'jordan', coach_id: null }) }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(async () => ({ data: [] })) }, listsApi: { getList: jest.fn() },
  recipesApi: { getById: jest.fn(), list: jest.fn(async () => ({ data: [] })) }, foodApi: {}, logApi: {}, prepGuideApi: {} }));

/** What the coach's food with this portion sends to the list, by the app's own way from the search to the meal to the list. */
const sent = (serving: string) => groceryItems(null, [mealLine(mapFoodItem({ id: 'f', name: 'Rice pudding', calories: 100, protein_g: 5, carbs_g: 5, fat_g: 5,
  serving_description: serving, serving_size_grams: 150, nutrient_basis: 'PER_100G' }), 1, 'serving')], 'slot-1')[0];

/** The page with these foods of a plan and with Milk, which the client typed. */
async function open(Page: React.ComponentType, items: { name?: string; unit?: string }[]) {
  const row = { quantity: 1, unit: null, is_checked: false, added_at: '2026-12-01' };
  const rows = [...items.map((item, n) => ({ id: `r${n}`, name: `Food ${n}`, source_plan_slot_id: 'slot-1', ...row, ...item })), { id: 'milk', name: 'Milk', ...row }];
  jest.mocked(listsApi.getList).mockImplementation(async (type) => ({ data: type === 'grocery' ? rows : [] }) as never);
  await render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}><Page /></QueryClientProvider>);
}
/** The words as they came, every space and line break in them. */
const asCame = (words: string) => screen.queryAllByText(words, { normalizer: (text) => text }).length;

describe.each(['1 pot (150 g)', '1 pot\n(150 g)', '1 pot\r\n(150 g)', '1 can\n(330 ml)', '2 x 1 pot\n(150 g)'])('a portion that reads %j', (serving) => {
  it('stands on the grocery page in its own words', async () => {
    expect(sent(serving).unit).toBe(serving);
    await open(GroceryListScreen, [sent(serving)]);
    expect(await screen.findByText('Milk')).toBeTruthy();
    expect([screen.queryAllByText('Rice pudding').length, asCame(serving)]).toEqual([1, 1]);
  });

  it('is counted in the Kitchen', async () => {
    await open(KitchenScreen, [sent(serving)]);
    expect(await screen.findByText('2 to get')).toBeTruthy();
  });
});

// The rule behind it: what cannot be read is said as it came, and never stops the page.
const UNREAD = ['a handful', '(150 g)\n1 pot', '1 pot\u2028(150 g)', '1 pot\n\n(150 g', '1 (', '2 x', '\uD83E\uDD63 1 bowl', '1/0 cup'];
it('a portion that cannot be read shows its own words, on the grocery page beside all others', async () => {
  await open(GroceryListScreen, UNREAD.map((unit) => ({ unit })));
  expect(await screen.findByText('Milk')).toBeTruthy();
  expect(UNREAD.filter((words) => asCame(words) !== 1)).toEqual([]);
});
it('a portion that cannot be read is counted in the Kitchen', async () => {
  await open(KitchenScreen, UNREAD.map((unit) => ({ unit })));
  expect(await screen.findByText(`${UNREAD.length + 1} to get`)).toBeTruthy();
});
