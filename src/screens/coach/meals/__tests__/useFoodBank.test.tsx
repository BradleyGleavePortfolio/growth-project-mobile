/**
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
  ['an own food first, then the catalog, the same food once', 'oat', answer([oats, oatBran])],
  ['an own food by another id takes the count of its words', '2 rolled oats', answer([{ ...oats, id: 'usda_1', typed_servings: 2 }, oatBran])],
  ['a typed unit the food does not offer', '4 slices bacon', answer([bacon], { parsed_quantity: 4, parsed_unit: 'Slice' })],
  ['the count of the server', '2 eggs', answer([{ ...egg, typed_servings: 2 }])],
  ['a corrected word, and an amount the food does offer', '90 G protien bar', answer([bar], { corrected_query: ' protein bar ', parsed_quantity: 90, parsed_unit: 'G' })],
  ['nothing, but something near', 'eegs', answer([], { suggestions: [egg, bacon] })],
  ['nothing at all', 'zzzz', answer([])],
  ['an answer that is a plain list', 'bacon', async () => ({ data: [bacon] })],
  ['a slow answer', 'egg', later(5000, answer([egg]))],
  ['a failed answer', 'oats', lost],
];

const box = () => screen.getByPlaceholderText('Search foods...');
const wait = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const WORDS = ['Did you mean', /^Showing results for/, 'Search unavailable. Check your connection.', 'Search unavailable', 'No results found', 'Not found? Enter manually', 'Enter manually',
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

describe('7: the search as a part', () => {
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
  });

  it('with no signal it says so at once and asks nothing; the own foods stand there, as on the client\'s page', async () => {
    const seen: unknown[] = [];
    for (const open of [client, coach]) {
      mockOnline = true;
      await open();
      mockOnline = false;
      await fireEvent.changeText(box(), 'r');
      await fireEvent.changeText(box(), 'roll');
      seen.push(shown());
      await wait(5000);
      seen.push(shown());
      await cleanup();
    }
    expect(foodApi.search).not.toHaveBeenCalled();
    expect(seen).toEqual([seen[0], seen[0], seen[0], seen[0]]);
    expect(seen[0]).toEqual([['Search unavailable. Check your connection.', 'Enter manually'], ['Rolled oats, 60 g, 6 g protein, 227 kcal'], true]);
  });

  it('one letter asks nothing, and the box emptied by hand or by its cross is as at the start', async () => {
    jest.mocked(foodApi.search).mockImplementation(answer([egg], { corrected_query: 'egg', parsed_quantity: 3 }) as never);
    await coach();
    const start = shown();
    await fireEvent.changeText(box(), 'e');
    await wait(1000);
    expect(foodApi.search).not.toHaveBeenCalled();
    for (const clear of [() => fireEvent.changeText(box(), ''), () => fireEvent.press(screen.getByLabelText('Clear food search'))]) {
      await fireEvent.changeText(box(), 'egg');
      await wait(700);
      expect([shown()[1], bank.first(mapFoodItem(egg)).quantity]).toEqual([['Eggs, whole, 1 large (50g), 5 g protein, 72 kcal'], 3]);
      await clear();
      expect([shown(), box().props.value, bank.first(mapFoodItem(egg)).quantity]).toEqual([start, '', 1]);
    }
  });

  it('letters typed one after another ask the server once, for the last words, and a box emptied in time asks nothing', async () => {
    jest.mocked(foodApi.search).mockImplementation(answer([egg]) as never);
    await coach();
    for (const words of ['eg', 'egg', 'eggs']) { await fireEvent.changeText(box(), words); await wait(300); }
    await wait(2000);
    expect(jest.mocked(foodApi.search).mock.calls).toEqual([['eggs', 50]]);
    await fireEvent.changeText(box(), 'egg');
    await wait(300);
    await fireEvent.press(screen.getByLabelText('Clear food search'));
    await wait(2000);
    expect(foodApi.search).toHaveBeenCalledTimes(1);
  });

  it('an own food takes the numbers of its own row and keeps its last amount; another food of its name stands under it', async () => {
    jest.mocked(foodApi.search).mockImplementation(answer([{ ...oats, id: 'off_9', calories: 250 }, { ...oats, calories: 390 }]) as never);
    await coach();
    await fireEvent.changeText(box(), 'rolled oats');
    expect(shown()[1]).toEqual(['Rolled oats, 60 g, 6 g protein, 227 kcal']);
    await wait(700);
    expect(shown()[1]).toEqual(['Rolled oats, 60 g, 6 g protein, 234 kcal', 'Rolled oats, 1 bowl, 4 g protein, 100 kcal']);
    expect(bank.view.searchResults.map((f) => [f.id, f.from_log])).toEqual([['oats', true], ['off_9', undefined]]);
    await fireEvent.press(page().getAllByLabelText(/ kcal$/)[0]);
    expect(tapped).toEqual({ quantity: 60, unit: 'g' });
  });

  it('an own food without an id, typed in by the coach, keeps its own numbers beside a row without one', async () => {
    mine = [{ ...mapFoodItem({ ...oats, id: '', name: 'Oat shake', calories: 200 }), last_quantity: 100, last_unit: 'g' }];
    jest.mocked(foodApi.search).mockImplementation(answer([{ ...oatBran, id: undefined }]) as never);
    await coach();
    await fireEvent.changeText(box(), 'oat');
    await wait(700);
    expect(shown()[1]).toEqual(['Oat shake, 100 g, 10 g protein, 200 kcal', 'Oat bran, 1 cup, 9 g protein, 231 kcal']);
  });

  it('a last amount in a unit its row does not offer any more comes back as its weight', async () => {
    const withCups = { ...oats, supports_volume_units: true, cup_grams: 81 };
    mine = [{ ...mapFoodItem(withCups), last_quantity: 2, last_unit: 'cup' }];
    await coach();
    const rows: unknown[] = [];
    for (const row of [withCups, oats]) {
      jest.mocked(foodApi.search).mockImplementation(answer([row]) as never);
      await fireEvent.changeText(box(), 'oats');
      await wait(700);
      await fireEvent.press(page().getAllByLabelText(/ kcal$/)[0]);
      rows.push([shown()[1], tapped]);
    }
    expect(rows).toEqual([[['Rolled oats, 2 cup, 16 g protein, 614 kcal'], { quantity: 2, unit: 'cup' }], [['Rolled oats, 162 g, 16 g protein, 614 kcal'], { quantity: 162, unit: 'g' }]]);
  });

  const bag = { ...oats, serving_description: '1 bag (57 g)', serving_size_grams: 57 };
  const listed = { ...oats, serving_description: '100 g', serving_size_grams: 100 };
  const perBag = { ...bag, nutrient_basis: 'PER_SERVING', calories: 200 };
  // A portion somebody typed in and nobody weighed: its weight is 0.
  const glass = { ...oats, nutrient_basis: 'PER_SERVING', serving_description: '1 glass', serving_size_grams: 0, calories: 150 };
  // Two spoons of a label, on a day the same food comes from the server's own list as "100 g" without spoons.
  const spoons = { ...oats, serving_description: '2 tbsp (32 g)', serving_size_grams: 32, supports_volume_units: true, cup_grams: 256, tbsp_grams: 16, tsp_grams: 5.33 };
  it.each([
    ['the row has no spoons: what two of them weigh', spoons, 2, 'tbsp', listed, 'Rolled oats, 32 g, 3 g protein, 121 kcal', 32, 'g'],
    ['the row has no cups, and a cup weighs just the 100 g it is counted by: its weight', { ...spoons, cup_grams: 100 }, 1, 'cup', listed, 'Rolled oats, 100 g, 10 g protein, 379 kcal', 100, 'g'],
    ['nobody knows what its own portion weighs: it stays as the meal kept it', glass, 2, 'serving', oats, 'Rolled oats, 2 servings, 20 g protein, 300 kcal', 2, 'serving'],
    ['nobody knows what the portion of the row weighs: it stays as the meal kept it', oats, 200, 'g', glass, 'Rolled oats, 200 g, 20 g protein, 758 kcal', 200, 'g'],
    ['the row has another portion: its weight, in a number for the box', bag, 1, 'serving', listed, 'Rolled oats, 57 g, 6 g protein, 216 kcal', 57, 'g'],
    ['the row counts by 100 g and has another portion: its weight', perBag, 1, 'serving', listed, 'Rolled oats, 57 g, 6 g protein, 216 kcal', 57, 'g'],
    ['the row counts by 100 g and has the same portion: its words', perBag, 1, 'serving', bag, 'Rolled oats, 1 serving, 6 g protein, 216 kcal', 1, 'serving'],
    ['the meal kept none: the food of its row', oats, undefined, undefined, { ...listed, calories: 390 }, 'Rolled oats, 100 g, 10 g protein, 390 kcal', 1, 'serving'],
  ])('the last amount of an own food when %s', async (_, used, last_quantity, last_unit, row, line, quantity, unit) => {
    mine = [{ ...mapFoodItem(used as Raw), last_quantity, last_unit }];
    jest.mocked(foodApi.search).mockImplementation(answer([row]) as never);
    await coach();
    await fireEvent.changeText(box(), 'oats');
    await wait(700);
    await fireEvent.press(page().getAllByLabelText(/ kcal$/)[0]);
    expect([shown()[1], tapped]).toEqual([[line], { quantity, unit }]);
  });

  it('two searches in one second whose answers come in the wrong order: the old one never lands on the newer word', async () => {
    const land: Record<string, () => void> = {};
    jest.mocked(foodApi.search).mockImplementation(((q: string) => new Promise((ok, no) => {
      land[q] = () => (q === 'fail' ? no(new Error('late')) : ok({ data: { results: [q === 'egg' ? egg : bacon], corrected_query: q, parsed_quantity: q === 'egg' ? 7 : 2 } }));
    })) as never);
    await coach();
    for (const words of ['egg', 'fail', 'bacon']) { await fireEvent.changeText(box(), words); await wait(610); }
    await act(async () => land.bacon());
    const now = shown();
    expect(now[1]).toEqual(['Bacon, 2 slices (16g), 2 g protein, 75 kcal']);
    for (const old of ['egg', 'fail']) await act(async () => land[old]());
    await wait(5000);
    expect([shown(), bank.first(mapFoodItem(bacon)).quantity]).toEqual([now, 2]);
  });

  it('a slow old answer does not end the spinner of the newer one, and the slow words come after three seconds', async () => {
    jest.mocked(foodApi.search).mockImplementation(((q: string) => later(q === 'eg' ? 1000 : 4000, answer([egg]))()) as never);
    await coach();
    await fireEvent.changeText(box(), 'eg');
    await wait(700);
    await fireEvent.changeText(box(), 'egg');
    await wait(1500);
    expect([bank.view.searching, bank.view.showSlowMessage, shown()[1]]).toEqual([true, false, []]);
    await wait(1600);
    expect([bank.view.searching, bank.view.showSlowMessage]).toEqual([true, true]);
    await wait(2000);
    expect([bank.view.searching, bank.view.showSlowMessage, (shown()[1] as string[]).length]).toEqual([false, false, 1]);
  });

  it('a food without all four numbers is not offered: not in the results, not under "Did you mean", and one with 0 kcal is', async () => {
    const unknown = raw('x', 'Egg salad', undefined, '100 g', 100);
    const water = raw('w', 'Egg water', 0, '100 g', 100, { protein_g: 0, carbs_g: 0, fat_g: 0 });
    jest.mocked(foodApi.search).mockImplementation(answer([unknown, egg, { ...egg, id: 'text', name: 'Egg text', calories: '143' }, water]) as never);
    await coach();
    await fireEvent.changeText(box(), 'egg');
    await wait(700);
    expect(shown()[1]).toEqual(['Eggs, whole, 1 large (50g), 5 g protein, 72 kcal', 'Egg water, 100 g, 0 g protein, 0 kcal']);
    jest.mocked(foodApi.search).mockImplementation(answer([unknown], { suggestions: [unknown, bacon] }) as never);
    await fireEvent.changeText(box(), 'eggs');
    await wait(700);
    expect(shown().slice(0, 2)).toEqual([expect.arrayContaining(['Did you mean']), ['Bacon, 2 slices (16g), 2 g protein, 75 kcal']]);
  });

  it('Try again asks the same words once more, also when the signal came back', async () => {
    jest.mocked(foodApi.search).mockImplementation(lost as never);
    await coach();
    await fireEvent.changeText(box(), 'bacon');
    await wait(700);
    jest.mocked(foodApi.search).mockImplementation(answer([bacon]) as never);
    await fireEvent.press(screen.getByText('Try again'));
    await wait(700);
    expect([jest.mocked(foodApi.search).mock.calls.map(([q]) => q), shown()[1], bank.view.searchError]).toEqual([['bacon', 'bacon'], ['Bacon, 2 slices (16g), 2 g protein, 75 kcal'], null]);
  });

  it('a page that is left while a search waits or runs asks nothing more and says nothing', async () => {
    const said = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    jest.mocked(foodApi.search).mockImplementation(later(1000, answer([egg])) as never);
    const left = await coach();
    await fireEvent.changeText(box(), 'egg');
    await left.unmount();
    await wait(5000);
    expect(foodApi.search).not.toHaveBeenCalled();
    const again = await coach();
    await fireEvent.changeText(box(), 'egg');
    await wait(700);
    await again.unmount();
    await wait(5000);
    expect([jest.mocked(foodApi.search).mock.calls.length, said.mock.calls]).toEqual([1, []]);
    said.mockRestore();
  });

  it('foods of the page that are read after a word was typed stand there with the next letter', async () => {
    mine = [];
    jest.mocked(foodApi.search).mockImplementation(answer([]) as never);
    const open = await coach();
    await fireEvent.changeText(box(), 'roll');
    expect(shown()[1]).toEqual([]);
    mine = own;
    await open.rerender(<Page />);
    await fireEvent.changeText(box(), 'rolle');
    expect(shown()[1]).toEqual(['Rolled oats, 60 g, 6 g protein, 227 kcal']);
  });
});
