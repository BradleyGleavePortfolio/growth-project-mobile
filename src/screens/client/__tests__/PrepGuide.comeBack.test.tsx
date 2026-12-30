/** RECIPES-READY-M: the Prep guide is read again when it comes back into view, and says how many saved recipes it shows in words that hold for any number. */
import React from 'react';
import { AppState } from 'react-native';
import { act, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { allAnswered } from '../../../testSupport/answers';
import PrepGuideScreen from '../PrepGuideScreen';

const mockOn: Record<string, (() => void)[]> = { blur: [], focus: [] };
let mockInFront = true;
const mockNav = { goBack: jest.fn(), navigate: jest.fn(), isFocused: () => mockInFront, addListener: (event: string, run: () => void) => { mockOn[event].push(run); return () => { mockOn[event] = mockOn[event].filter((own) => own !== run); }; } };
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mockNav, useFocusEffect: () => undefined, useIsFocused: () => true }));
const mockGuide = jest.fn();
jest.mock('../../../services/api', () => ({ __esModule: true, default: {}, listsApi: {}, recipesApi: {}, prepGuideApi: { getWeeklyGuide: (...a: unknown[]) => mockGuide(...a) } }));

const dish = (title: string, allergens: string[] = []) => ({ id: title, title, library_key: `tgp/${title}`, tags: ['dinner'], prep_time_min: 10, cook_time_min: 20, servings: 4, calories: 400, protein: 30, carbs: 41, fat: 12, allergens, allergens_may_contain: [], allergens_declared: true });
const guide = (recipes: object[], source = 'saved') => ({ data: { week_start: '2026-12-28', source, week_filter_applied: false, prep_day_suggestions: [], recipes, aggregated_ingredients: [{ name: 'onion', quantity: 1, unit: '', recipe_ids: [] }] } });
const mockFront = new Set<(state: 'active') => void>();
let client: QueryClient;
async function open() {
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await render(<QueryClientProvider client={client}><PrepGuideScreen /></QueryClientProvider>);
  await allAnswered(client);
}
const back = async () => { await act(async () => { [...mockOn.blur, ...mockOn.focus].forEach((run) => run()); }); await allAnswered(client); };
const unlock = async () => { await act(async () => { [...mockFront].forEach((run) => run('active')); }); await allAnswered(client); };
const dishes = () => ['Satay', 'Rice bowl'].filter((title) => screen.queryByText(title) !== null);
beforeEach(() => {
  mockGuide.mockReset();
  mockInFront = true;
  mockFront.clear();
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((event: string, run: () => void) => { if (event === 'change') mockFront.add(run); return { remove: () => mockFront.delete(run) }; }) as never);
});

it.each([['from a recipe, another page or another tab', back], ['from another app or a locked phone', unlock]])('an allergy saved on another phone: back %s the recipe that lists it is gone', async (_, come) => {
  mockGuide.mockResolvedValue(guide([dish('Satay', ['peanuts']), dish('Rice bowl')]));
  await open();
  expect([mockGuide.mock.calls.length, dishes()]).toEqual([1, ['Satay', 'Rice bowl']]);
  mockGuide.mockResolvedValue(guide([dish('Rice bowl')]));
  await come();
  expect([mockGuide.mock.calls.length, dishes()]).toEqual([2, ['Rice bowl']]);
});
it('behind another page a phone that is unlocked asks nothing; the page asks when it is in front', async () => {
  mockGuide.mockResolvedValue(guide([dish('Rice bowl')]));
  await open();
  mockInFront = false;
  await act(async () => { mockOn.blur.forEach((run) => run()); });
  await unlock();
  expect(mockGuide).toHaveBeenCalledTimes(1);
  mockInFront = true;
  await act(async () => { mockOn.focus.forEach((run) => run()); });
  await allAnswered(client);
  expect(mockGuide).toHaveBeenCalledTimes(2);
});
it('the guide that is there stays while it is read again and when that read fails', async () => {
  mockGuide.mockResolvedValue(guide([dish('Rice bowl')]));
  await open();
  let fail: (error: Error) => void = () => undefined;
  mockGuide.mockReturnValue(new Promise((_, no) => { fail = no; }));
  await act(async () => { [...mockFront].forEach((run) => run('active')); });
  expect([mockGuide.mock.calls.length, dishes(), screen.queryByText(/^Loading/)]).toEqual([2, ['Rice bowl'], null]);
  await act(async () => { fail(new Error('down')); });
  await allAnswered(client);
  expect([dishes(), screen.queryByText("Couldn't load prep guide")]).toEqual([['Rice bowl'], null]);
});

// The server sends the six newest at most and does not say how many there are (prep-guide.service.ts, GUIDE_RECIPES).
it.each([[1, 'The last recipe you saved.'], [2, 'The last 2 recipes you saved.'], [6, 'The last 6 recipes you saved.']])('%i saved recipes: "%s", true for whoever saved more', async (count, words) => {
  mockGuide.mockResolvedValue(guide(Array.from({ length: count }, (_, i) => dish(`Dish ${i}`))));
  await open();
  expect(screen.getByText(words)).toBeTruthy();
  expect(screen.queryByText(/^\d+ recipes? you saved/)).toBeNull();
});
