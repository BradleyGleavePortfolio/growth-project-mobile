/**
 * RECIPES-READY-M, fix round 1. A recipe that was read once can be read for a day without a signal, from every door: the list, the Prep
 * guide and a meal of the plan. With the app's own settings (services/queryClient.ts) and the whole clock played, also after the app was
 * closed and its copy came back from the phone's file. One that the server hides or no longer has does not come back.
 */
import React from 'react';
import { act, render, screen } from '@testing-library/react-native';
import { dehydrate, hydrate, QueryClientProvider } from '@tanstack/react-query';
import { queryClient, QUERY_CACHE_MAX_AGE, serializePersistedClient } from '../../../services/queryClient';
import PlanMealScreen from '../mealplan/PlanMealScreen';
import PrepGuideScreen from '../PrepGuideScreen';
import RecipeDetailScreen from '../RecipeDetailScreen';

const DAY = '2026-12-04';
const mockParams = { recipeId: 'r1', date: '2026-12-04', slotId: 's1' };
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ goBack: jest.fn(), navigate: jest.fn(), isFocused: () => true, addListener: () => () => undefined }), useRoute: () => ({ params: mockParams }), useFocusEffect: () => undefined, useIsFocused: () => true }));
const mockApi = { get: jest.fn(), recipe: jest.fn(), guide: jest.fn() };
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: (url: string) => mockApi.get(url), interceptors: { request: { use: jest.fn() }, response: { use: jest.fn() } } }, recipesApi: { getById: () => mockApi.recipe() }, prepGuideApi: { getWeeklyGuide: () => mockApi.guide() },
  listsApi: {}, foodApi: {}, logApi: { getDaily: async () => ({ data: { entries: [] } }) } }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));

const LINES = ['1/2 cup onion (80 g), diced', '1 cup rice (180 g)'];
const recipe = { id: 'r1', title: 'Skillet', library_key: 'tgp/skillet', created_by_id: null, prep_time_min: 20, cook_time_min: 25, servings: 4, calories: 511, protein: 35.9, carbs: 43.4, fat: 22.4, tags: ['dinner'], ingredients: LINES, instructions: ['Heat the oil.'],
  allergens: ['dairy'], allergens_may_contain: [], allergens_declared: true, isSaved: false };
const meal = { id: 'm1', coach_id: 'sam', name: 'Skillet supper', description: null, calories_kcal: 511, protein_g: 36, carbs_g: 43, fats_g: 22, fiber_g: null, items: null, created_at: '', archived_at: null };
const plan = { date: DAY, changes_today: [], assignments: [{ id: 'a1', daily_meal_plan: { id: 'p1', coach_id: 'sam', name: 'Training day', notes: null, slots: [{ id: 's1', daily_meal_plan_id: 'p1', meal_template_id: 'm1', slot_label: 'dinner', order: 0, time_of_day: '19:30', meal_template: meal, swaps: [], recipe_id: 'r1' }] } }] };
const guide = { week_start: '2026-11-30', source: 'saved', week_filter_applied: false, prep_day_suggestions: [], aggregated_ingredients: [{ name: 'Salt', quantity: 1, unit: '', recipe_ids: ['r1'] }], recipes: [{ ...recipe, library_key: null, created_by_id: 'sam', ingredients: undefined }] };

const signal = (on: boolean) => {
  const lost = () => Promise.reject(new Error('Network Error'));
  mockApi.recipe.mockImplementation(on ? async () => ({ data: recipe }) : lost);
  mockApi.guide.mockImplementation(on ? async () => ({ data: guide }) : lost);
  mockApi.get.mockImplementation(on ? async (url: string) => ({ data: url.startsWith('/me/meal-plan/today') ? plan : { name: 'Sam Reid' } }) : lost);
};
const pass = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
async function open(Page: React.ComponentType) {
  await render(<QueryClientProvider client={queryClient}><Page /></QueryClientProvider>);
  await pass(8000); // three tries
}
const close = async () => { await screen.unmount(); };
/** The app is closed and opened again: what the phone's file holds, as it is written and read. */
const restart = () => {
  const file = serializePersistedClient({ timestamp: Date.now(), buster: '', clientState: dehydrate(queryClient, { shouldDehydrateQuery: ({ state }) => state.data !== undefined }) });
  queryClient.clear();
  hydrate(queryClient, JSON.parse(file).clientState);
};
const reads = () => ['onion', 'rice'].filter((name) => screen.queryAllByText(new RegExp(name)).length > 0).length;
const HOUR = 3_600_000;

beforeEach(() => { jest.useFakeTimers({ now: new Date(2026, 11, 4, 17, 42) }); signal(true); });
afterEach(() => { queryClient.clear(); jest.useRealTimers(); });

const DOORS: [string, React.ComponentType][] = [['the Prep guide or a bookmark', RecipeDetailScreen], ['a meal of the plan', PlanMealScreen]];
it.each(DOORS.flatMap(([door, Page]) => [[door, 'an hour', HOUR, false, Page], [door, '23 hours', 23 * HOUR, false, Page], [door, 'an hour, the app closed in between', HOUR, true, Page]] as const))(
  'opened from %s, and again after %s without a signal: whole', async (_door, _words, ms, closed, Page) => {
    await open(Page);
    expect([reads(), screen.queryAllByText(/^Contains dairy\./).length]).toEqual([2, 1]);
    await close();
    signal(false);
    if (closed) { await pass(60_000); restart(); }
    await pass(ms);
    await open(Page);
    expect([reads(), screen.queryAllByText(/^Contains dairy\./).length, screen.queryByText(/Could not load/) !== null]).toEqual([2, 1, false]);
    await close();
  });
it('the Prep guide itself, the door, stands after an hour too', async () => {
  await open(PrepGuideScreen);
  await close();
  signal(false);
  await pass(HOUR);
  await open(PrepGuideScreen);
  expect(screen.queryAllByText('Skillet').length).toBeGreaterThan(0);
  await close();
});
it('kept for the day that the phone keeps its file, and not longer', async () => {
  for (const key of [['recipe', 'r1'], ['recipes'], ['recipes', 'saved'], ['prep-guide', '2026-11-30'], ['meal-plan', 'today', DAY]]) expect([key, queryClient.defaultQueryOptions({ queryKey: key }).gcTime]).toEqual([key, QUERY_CACHE_MAX_AGE]);
  expect(queryClient.defaultQueryOptions({ queryKey: ['lists', 'grocery'] }).gcTime).toBe(600_000);
  await open(RecipeDetailScreen);
  await close();
  await pass(QUERY_CACHE_MAX_AGE + 1000);
  expect(queryClient.getQueryData(['recipe', 'r1'])).toBeUndefined();
});
it('signing out takes it off the phone at once', async () => {
  await open(RecipeDetailScreen);
  await close();
  queryClient.clear();
  signal(false);
  await open(RecipeDetailScreen);
  expect([reads(), screen.queryByText(/Could not load this recipe/) !== null]).toEqual([0, true]);
  await close();
});
describe.each([['RECIPE_HIDDEN_FOR_ALLERGENS', /hidden because it lists an allergen/], ['RECIPE_NOT_FOUND', /no longer available/]])('the server says %s', (code, words) => {
  it.each(DOORS)('opened from %s: it does not come back without a signal, nor after the app was closed', async (_, Page) => {
    await open(Page);
    await close();
    mockApi.recipe.mockImplementation(() => Promise.reject(Object.assign(new Error('x'), { response: { status: 404, data: { error: code } } })));
    await pass(6 * 60_000);
    await open(Page);
    expect([reads(), screen.queryByText(words) !== null]).toEqual([0, true]);
    await close();
    signal(false);
    for (const closed of [false, true]) {
      if (closed) { await pass(60_000); restart(); }
      await pass(HOUR);
      await open(Page);
      expect([reads(), screen.queryAllByText(/^Contains /).length, screen.queryByText(words) !== null]).toEqual([0, 0, true]);
      await close();
    }
  });
  it('the Prep guide that names it still stands, and adds nothing up from it', async () => {
    mockApi.recipe.mockImplementation(() => Promise.reject(Object.assign(new Error('x'), { response: { status: 404, data: { error: code } } })));
    await open(PrepGuideScreen);
    expect(screen.queryAllByText('Skillet').length).toBeGreaterThan(0);
    await close();
  });
});
