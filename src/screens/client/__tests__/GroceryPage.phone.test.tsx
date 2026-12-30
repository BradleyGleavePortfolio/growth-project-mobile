/**
 * GROCERY-PAGE-M on a phone, laid out by the installed React Native's own engine (testSupport/phoneScreen.ts): the longest amounts of
 * the 92 recipes, with their recipes under them, at 100, 130 and 200 percent text. An amount that is cut is a wrong amount.
 */
import React from 'react';
import { AccessibilityInfo, Dimensions } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { allAnswered } from '../../../testSupport/answers';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';

const mockRow = (id: string, name: string, recipe: string | null, more: object = {}) => ({ id, name, quantity: 1, unit: null, is_checked: false, added_at: '2026-12-28T10:00:00Z', source_recipe_id: recipe, ...more });
const mockRows = [
  mockRow('1', 'Paper towels for the kitchen and the grill', null, { quantity: 12, unit: 'packages' }),
  mockRow('2', '1 can crushed tomatoes (794 g), 28 oz', 'a'), mockRow('3', '1 can crushed tomatoes (411 g), 14.5 oz', 'b'),
  mockRow('4', '3 whole wheat tortillas, 10-inch', 'a'), mockRow('5', '5 whole wheat tortillas, 8-inch', 'b'), mockRow('6', '10 whole wheat tortillas, 6-inch', 'c'),
  mockRow('7', '1 1/3 cups shredded cheddar', 'a'), mockRow('8', '4 tsp shredded cheddar', 'b'),
];
jest.mock('../../../services/api', () => ({ __esModule: true, default: {}, listsApi: { getList: async (type: string) => ({ data: type === 'grocery' ? mockRows : [] }) },
  recipesApi: { getById: async (id: string) => ({ data: { id, title: { a: 'Three Bean Chili with Beef', b: 'Unstuffed Pepper Skillet', c: 'Shrimp and Pineapple Fajitas' }[id] } }) } }));
jest.mock('../../../lib/userCache', () => ({ readUserCacheSync: () => ({ id: 'me' }) }));
jest.mock('../../../components/FadeInView', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ goBack: () => undefined, isFocused: () => true }), useFocusEffect: () => undefined, useIsFocused: () => true }));

import GroceryListScreen from '../GroceryListScreen';

const words = (part: Part): string => (part.children ?? []).map((c) => (typeof c === 'string' ? c : words(c))).join('');

describe.each([[320, 568], [360, 780], [393, 852]])('%i by %i', (width, height) => {
  it.each([1, 1.3, 2])('text %f: every food, amount and recipe stands whole between the edges, none over another', async (fontScale) => {
    const window = { width, height, scale: 3, fontScale };
    Dimensions.set({ window, screen: window });
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
    await render(<SafeAreaProvider initialMetrics={{ insets: { top: 47, bottom: 34, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height } }}>
      <QueryClientProvider client={client}><GroceryListScreen /></QueryClientProvider></SafeAreaProvider>);
    await allAnswered(client);
    const texts = onPhone([screen.toJSON()].flat() as unknown as Part[], { width, height, fontScale }).filter((p) => p.part.type === 'Text' && [...words(p.part)].length > 1);
    for (const amount of ['1 can (28 oz) and 1 can (14.5 oz)', '3 (10-inch), 5 (8-inch) and 10 (6-inch)', '1 1/3 cups, 1 tbsp and 1 tsp', '12 packages']) expect(texts.map((p) => words(p.part))).toContain(amount);
    const over = (a: Placed, b: Placed) => a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5 && a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1;
    expect([
      ...texts.filter((p) => p.x + p.width > width - 23.5 || p.x < 23.5).map((p) => `${words(p.part)} passes the edge`),
      ...texts.flatMap((a, i) => texts.slice(i + 1).filter((b) => over(a, b)).map((b) => `${words(a.part)} over ${words(b.part)}`)),
    ]).toEqual([]);
    client.clear();
  });
});
