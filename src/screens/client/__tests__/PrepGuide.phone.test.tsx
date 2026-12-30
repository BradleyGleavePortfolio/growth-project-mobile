/**
 * RECIPE-LIST-M: the Prep guide on a phone, laid out by the installed React Native's own engine (testSupport/phoneScreen.ts)
 * between the phone's edges and the tab bar: the rows of Recipes with their servings, the foods, and the foot.
 */
import React from 'react';
import { AccessibilityInfo, Dimensions } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { allAnswered } from '../../../testSupport/answers';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';

const mockGuide = {
  week_start: '2026-12-28', source: 'suggested', week_filter_applied: false, prep_day_suggestions: [],
  recipes: ['Slow Cooker Butter Chicken with Basmati Rice and Green Beans', 'Three-Bean Chili'].map((title, i) => ({ id: `r${i}`, title, library_key: `tgp/${i}`, tags: ['meal-prep'], prep_time_min: 15, cook_time_min: 180, servings: 12, calories: 1511, protein: 135.9, carbs: 143.4,
    fat: 122.4, allergens: ['peanuts', 'tree_nuts', 'dairy', 'eggs', 'fish', 'shellfish', 'soy', 'sesame', 'gluten'], allergens_may_contain: ['soy', 'sesame', 'gluten'], allergens_declared: true })),
  aggregated_ingredients: [{ name: 'reduced sodium Worcestershire sauce with roasted garlic', quantity: 1.5, unit: 'cup' }, { name: 'onion', quantity: 0.67, unit: 'cup' }],
};
jest.mock('../../../services/api', () => ({ __esModule: true, default: {}, listsApi: {}, prepGuideApi: { getWeeklyGuide: async () => ({ data: mockGuide }) } }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ goBack: () => undefined, navigate: () => undefined }), useFocusEffect: () => undefined, useIsFocused: () => true }));

import PrepGuideScreen from '../PrepGuideScreen';

const TAB_BAR = 64;
const end = (p: Placed) => p.y + p.height;
const words = (p: Placed): string => { const own = (part: Part): string => (part.children ?? []).map((c) => (typeof c === 'string' ? c : own(c))).join(''); return own(p.part); };

it.each([[320, 568, 20, 0, 1], [360, 780, 28, 48, 1], [360, 780, 28, 48, 1.3], [390, 844, 47, 34, 1], [390, 844, 47, 34, 2]])('%i by %i (edges %i and %i), text %f: nothing is cut or over another, and the foot stands on the tab bar', async (width, height, top, bottom, fontScale) => {
  const window = { width, height, scale: 3, fontScale };
  Dimensions.set({ window, screen: window });
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await render(<SafeAreaProvider initialMetrics={{ insets: { top, bottom, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height } }}><QueryClientProvider client={client}><PrepGuideScreen /></QueryClientProvider></SafeAreaProvider>);
  expect(await screen.findAllByText('3 hr 15 min \u00b7 12 servings')).toHaveLength(2);
  await allAnswered(client);
  const all = onPhone([screen.toJSON()].flat() as unknown as Part[], { width, height: height - TAB_BAR - bottom, fontScale });
  const texts = all.filter((p) => p.part.type === 'Text' && [...words(p)].length > 1); // an icon is one letter
  expect(texts.filter((p) => p.x < 23.5 || p.x + p.width > width - 23.5).map(words)).toEqual([]);
  expect(texts.filter((p) => p.part.props.numberOfLines).map(words)).toEqual([]);
  // The foot lies over the page that scrolls under it, so its own words are not held against the page's.
  const page = texts.filter((p) => words(p) !== 'Add all');
  expect(page.flatMap((a, i) => page.slice(i + 1).filter((b) => a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5 && a.y < end(b) - 1 && b.y < end(a) - 1).map((b) => `${words(a)} over ${words(b)}`))).toEqual([]);
  // The tab bar under the foot already stands clear of the phone's edge: the foot adds no second room for it.
  const add = all.find((p) => p.part.props.accessibilityLabel === 'Add all ingredients')!;
  expect(height - TAB_BAR - bottom - end(add)).toBeGreaterThanOrEqual(11.5);
  expect(height - TAB_BAR - bottom - end(add)).toBeLessThanOrEqual(12.5);
});
