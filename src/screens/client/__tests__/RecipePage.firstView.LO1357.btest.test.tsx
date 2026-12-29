/**
 * Seat LO on #1357: the sentence that names the allergens stands above the foot in the first view, with two recipes of the
 * app's own library whose title, description and allergens take the most room, on 360 wide phones with the bar of three
 * buttons and text one step up (110 and 115 percent), and on a 320 by 711 phone (a larger display size). Laid out by the
 * phone's own engine (testSupport/phoneScreen.ts).
 */
import React from 'react';
import { AccessibilityInfo, Dimensions } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { allAnswered } from '../../../testSupport/answers';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';

const base = { id: 'r1', library_key: 'tgp/x', isSaved: false, tags: [], prep_time_min: 15, cook_time_min: 0, ingredients: ['1 cup rice'], instructions: ['Cook.'], allergens_declared: true };
const TOAST = { ...base, title: 'Peanut Butter Apple Toast', description: 'Crisp toast, creamy peanut butter, cold apple.', servings: 1, calories: 351, protein: 16, carbs: 49, fat: 12, fiber: 7,
  allergens: ['peanuts', 'dairy', 'gluten', 'tree_nuts', 'soy', 'sesame'], allergens_may_contain: ['tree_nuts', 'soy', 'sesame'] };
const TUNA = { ...base, title: 'Rosemary Tuna Sandwich', description: 'Tuna salad with herbs and crunchy almonds.', servings: 2, calories: 354, protein: 27, carbs: 34, fat: 13, fiber: 6,
  allergens: ['tree_nuts', 'dairy', 'eggs', 'fish', 'gluten', 'peanuts', 'soy', 'sesame'], allergens_may_contain: ['peanuts', 'soy', 'sesame'] };
let mockNow: object = TOAST;
jest.mock('../../../services/api', () => ({ __esModule: true, default: {}, recipesApi: { getById: async () => ({ data: mockNow }) }, listsApi: {}, foodApi: {}, logApi: {} }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ goBack: () => undefined }), useRoute: () => ({ params: { recipeId: 'r1' } }), useFocusEffect: () => undefined, useIsFocused: () => true }));

import RecipeDetailScreen from '../RecipeDetailScreen';

const TAB_BAR = 64;
const words = (p: Placed): string => { const own = (part: Part): string => (part.children ?? []).map((c) => (typeof c === 'string' ? c : own(c))).join(''); return own(p.part); };

describe.each([['toast', TOAST], ['tuna', TUNA]])('%s', (_name, recipe) => {
  it.each([[360, 760, 28, 48, 1], [360, 780, 28, 48, 1], [360, 780, 28, 48, 1.1], [360, 760, 28, 48, 1.1], [360, 740, 24, 24, 1.1], [360, 780, 28, 48, 1.15], [360, 800, 28, 48, 1.15], [320, 711, 28, 48, 1], [320, 711, 28, 48, 1.1]])('%i by %i (edges %i and %i), text %f: the whole sentence above the foot', async (width, height, top, bottom, fontScale) => {
    mockNow = recipe;
    const window = { width, height, scale: 3, fontScale };
    Dimensions.set({ window, screen: window });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    await render(<SafeAreaProvider initialMetrics={{ insets: { top, bottom, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height } }}><QueryClientProvider client={client}><RecipeDetailScreen /></QueryClientProvider></SafeAreaProvider>);
    await screen.findByTestId('recipe-foot');
    await allAnswered(client);
    const all = onPhone([screen.toJSON()].flat() as unknown as Part[], { width, height: height - TAB_BAR - bottom, fontScale });
    const said = all.find((p) => p.part.type === 'Text' && /^Contains .* May contain .*\.$/.test(words(p)))!;
    const foot = all.find((p) => p.part.props.testID === 'recipe-foot')!;
    expect(Math.round(foot.y - (said.y + said.height))).toBeGreaterThanOrEqual(0);
  });
});
