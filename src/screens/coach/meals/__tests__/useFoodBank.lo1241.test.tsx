/**
 * LO lens, growth-project-mobile#1241 round 1: thirteen more answers through both searches (the author's harness).
 * MEAL-FOODS-BASE-M, point 7: the client's food search as a part a coach's page can use. The same ten answers go through the
 * real add sheet of LogScreen and through a small page made of useFoodBank and FoodSearchView, and both show the same rows,
 * words and first amounts, right after typing and after the answer. Only the server and the phone's signal are made up.
 */
import React from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import LogScreen from '../../../client/LogScreen';
import FoodSearchView from '../../../../components/log/FoodSearchView';
import { foodApi, logApi } from '../../../../services/api';
import type { SearchResult } from '../../../../utils/log/types';
import { mapFoodItem } from '../../../../utils/log/mapFoodItem';
import { useFoodBank } from '../useFoodBank';

let mockOnline = true;
jest.mock('../../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, foodPlanChecklist: true } };
});
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }) }));
const mockStore = {
  selectedDate: '2026-11-05', foodLogs: [], hasLoadedDay: true, dailyTotals: { calories: 0, protein: 0, carbs: 0, fat: 0 }, waterOz: 0,
  isLoading: false, loadError: null, setSelectedDate: jest.fn(), loadDayData: jest.fn(async () => undefined),
  refreshShownDay: jest.fn(async () => undefined), logWater: jest.fn(), removeFoodLogLocally: jest.fn(),
};
jest.mock('../../../../store/clientStore', () => ({ useClientStore: () => mockStore }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'user' }) }));
jest.mock('../../../../hooks/useMacroTargets', () => ({ useMacroTargets: () => null }));
jest.mock('../../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => mockOnline }));
jest.mock('../../../../hooks/useFoodLogQueueSync', () => ({ usePendingFoodLogCount: () => 0 }));
jest.mock('../../../../services/foodLogSync', () => ({ notifyPendingFoodLogs: jest.fn(async () => 0), syncFoodLogQueue: jest.fn() }));
jest.mock('../../../../macros/macroDisplayStore', () => ({ useMacroDisplayMode: () => 'full' }));
jest.mock('../../../../services/api', () => ({
  __esModule: true,
  default: { get: async (url: string) => ({ data: url.startsWith('/assignments/me') ? { items: [], nextCursor: null } : { assignments: [] } }) },
  foodApi: { search: jest.fn(), create: jest.fn() },
  logApi: { logFood: jest.fn(), updateEntry: jest.fn(), deleteEntry: jest.fn(), getDaily: jest.fn() },
}));
jest.mock('../../../../services/foodLogQueue', () => ({ enqueue: jest.fn(async () => undefined), getQueueLength: jest.fn(async () => 0) }));
jest.mock('../../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../../components/FoodImage', () => ({ __esModule: true, default: () => null }));

type Raw = { id: string; name: string } & Record<string, unknown>;
const raw = (id: string, name: string, calories: number | undefined, words: string, grams: number, extra = {}): Raw => ({
  id, name, calories, protein_g: 10, carbs_g: 5, fat_g: 5, serving_description: words, serving_size_grams: grams, nutrient_basis: 'PER_100G', supports_volume_units: false, ...extra,
});
const oats = raw('oats', 'Rolled oats', 379, '1 bowl', 40);
const oatBran = raw('bran', 'Oat bran', 246, '1 cup', 94);
const egg = raw('egg', 'Eggs, whole', 143, '1 large (50g)', 50);
const bacon = raw('bacon', 'Bacon', 468, '2 slices (16g)', 16);
const bar = raw('off_0123', 'Protein bar', 360, '1 bar (60 g)', 60, { label_serving: true, brand_or_restaurant: 'Kirkland Signature' });
/** What each page has of its own: Rolled oats, 60 g the last time. */
const own: SearchResult[] = [{ ...mapFoodItem(oats), last_quantity: 60, last_unit: 'g' }];

const answer = (results: unknown, extra: Record<string, unknown> = {}) => async () => ({ data: { results, suggestions: [], did_you_mean: false, query: '', ...extra } });
const later = (ms: number, then: () => Promise<unknown>) => () => new Promise((done) => { setTimeout(done, ms); }).then(then);
const lost = async () => { throw new Error('Network Error'); };
/** The ten answers: what is typed, and what the server says to it. */
const ANSWERS: [string, string, () => Promise<unknown>][] = [
  ['results are null, something near', 'eegs', answer(null, { suggestions: [egg] })],
  ['no body at all', 'egg', async () => ({ data: null })],
  ['a text for a body', 'egg', async () => ({ data: 'gateway' })],
  ['cups of a food without cups', '2 cups oat bran', answer([oatBran], { parsed_quantity: 2, parsed_unit: 'cup' })],
  ['0 typed', '0 g bacon', answer([bacon], { parsed_quantity: 0, parsed_unit: 'g' })],
  ['the amount as text', '3 g bacon', answer([bacon], { parsed_quantity: '3', parsed_unit: 7 })],
  ['an own food and nothing found, with something near', 'rolled', answer([], { suggestions: [bacon] })],
  ['a corrected word of spaces', 'bacon', answer([bacon], { corrected_query: '   ' })],
  ['a space at the end', 'oat ', answer([oats, oatBran])],
  ['two spaces', '  ', answer([])],
  ['an own food whose name another brand has too', 'rolled oats', answer([{ ...oats, id: 'q', brand_or_restaurant: 'Quaker', label_serving: true }, oats])],
  ['a failed answer over an own food, slow', 'rolled', later(4000, lost)],
  ['sixty rows', 'bacon', answer(Array.from({ length: 60 }, (_, i) => ({ ...bacon, id: `b${i}`, name: `Bacon ${i}` })))],
];

const box = () => screen.getByPlaceholderText('Search foods...');
const wait = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const WORDS = ['Did you mean', /^Showing results for/, 'Search unavailable. Check your connection.', 'Search unavailable', 'No results found', 'Not found? Quick add it', 'Enter manually',
  'Searching the food catalog…', 'Try again', /Open Food Facts/, 'Recent', 'Frequent'];
/** The client's sheet without the day behind it; the coach's page is the search alone. */
const page = () => { const sheet = screen.queryByTestId('food-search-sheet'); return sheet ? within(sheet) : screen; };
/** Everything a person reads of a search: the words that stand there and the rows, from the top. */
const shown = () => [WORDS.flatMap((w) => page().queryAllByText(w).map((node) => String(node.props.children))), page().queryAllByLabelText(/ kcal$/).map((r) => r.props.accessibilityLabel),
  !!page().queryByLabelText('Clear food search')];
let bank: ReturnType<typeof useFoodBank>;
let mine: SearchResult[];
/** The amount the page was given for the row that was tapped. */
let tapped: ReturnType<typeof bank.first>;
function Page() {
  bank = useFoodBank(mine, mine);
  return (
    <FoodSearchView {...bank.view} recentTab="recent" onRecentTabChange={() => undefined} recentFoods={mine} frequentFoods={mine}
      onSelectFood={(food) => { tapped = bank.first(food); }} onEnterManualMode={() => undefined} />
  );
}

async function client() {
  await render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><LogScreen /></QueryClientProvider>);
  await fireEvent.press(await screen.findByTestId('food-day-first-dinner'));
  await fireEvent(screen.getByTestId('food-search-sheet'), 'show');
  await screen.findByLabelText(/^Rolled oats, /);
}
const coach = () => render(<Page />);

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date('2026-11-05T12:00:00') });
  jest.clearAllMocks();
  await AsyncStorage.clear();
  mockOnline = true;
  mine = own;
  jest.mocked(logApi.getDaily).mockImplementation(async (date) => ({ data: { entries: date === '2026-11-04' ? [{
    id: 'entry', food_item_id: 'oats', meal_type: 'breakfast', quantity_multiplier: 0.6, original_quantity: 60, original_unit: 'g', food_item: oats,
  }] : [] } }) as never);
});
afterEach(() => jest.useRealTimers());

describe('LO: the search as a part, more answers', () => {
  it.each(ANSWERS)('shows what the client\'s page shows: %s', async (_, words, reply) => {
    const seen: unknown[][] = [];
    for (const open of [client, coach]) {
      jest.mocked(foodApi.search).mockClear();
      jest.mocked(foodApi.search).mockImplementation(reply as never);
      await open();
      const steps: unknown[] = [];
      await fireEvent.changeText(box(), words);
      steps.push(shown());
      await wait(599);
      steps.push(jest.mocked(foodApi.search).mock.calls.length);
      await wait(1);
      steps.push([...jest.mocked(foodApi.search).mock.calls]);
      await wait(3500);
      steps.push(shown());
      await wait(3000);
      steps.push(shown());
      // The amount the first row opens with: the client's portion page, the coach's own plain function.
      const first = page().queryAllByLabelText(/ kcal$/)[0];
      if (first) {
        await fireEvent.press(first);
        steps.push(open === client
          ? [screen.getByLabelText('Food quantity').props.value, screen.getAllByLabelText(/^Portion unit /).find((t) => t.props.accessibilityState.selected)!.props.accessibilityLabel.slice(13)]
          : [String(tapped.quantity), tapped.unit]);
      }
      seen.push(steps);
      await cleanup();
    }
    expect(seen[1]).toEqual(seen[0]);
    expect(seen[0][1]).toBe(0);
    expect(seen[0][2]).toEqual([[words, 50]]);
    process.stdout.write(`BOTH ${JSON.stringify(words)} ${JSON.stringify(seen[0].slice(3)).slice(0, 420)}\n`);
  });

});
