// FOOD-SEARCH-M (#ALM-E94): the real Log screen, its add sheet and its portion sheet, with the food search answered
// by a mocked server. "Today's shape" is the answer of backend e7bc67f1 (food.service.ts:12-21, :645-652): results,
// suggestions [], did_you_mean false, the query echoed, no correction field. A label row is FOOD-SEARCH-FIX-BE's shape
// (CONTRACT 7606948390 on growth-project-backend#1292: an Open Food Facts row with its label serving in
// serving_description and serving_size_grams, per-100 g numbers kept, and label_serving: true).
// corrected_query is the server's typo field (the same CONTRACT names it).
// Every case runs on the classic Food log (switch off, main's default) and on the Style C day (switch on).
// Cases: c2 W2, c5 W5, c6 W6 (red at base); c11, c12 U4, c13 U5 and U6 (green at base). Names and codes are made up.
import React from 'react';
import { Alert } from 'react-native';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import LogScreen from '../LogScreen';
import { foodApi, logApi } from '../../../services/api';
import { getTodayString } from '../../../utils/date';

let mockStyleC = false;
jest.mock('../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../config/featureFlags');
  // Read at each render (LogScreen.tsx:779); a getter in a spread would be read once, here.
  const flags = { ...real.featureFlags };
  Object.defineProperty(flags, 'foodPlanChecklist', { enumerable: true, get: () => mockStyleC });
  return { ...real, featureFlags: flags };
});
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }) }));
// A fixed clock (FIX-930R2's): only Date is faked and keeps ticking; timers stay real, so the 600 ms search wait runs.
jest.useFakeTimers({ now: new Date('2026-11-05T12:00:00'), advanceTimers: true, doNotFake: ['nextTick', 'setImmediate',
  'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'queueMicrotask', 'hrtime',
  'performance', 'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback'] });
afterAll(() => jest.useRealTimers());

const mockStore = {
  selectedDate: getTodayString(), foodLogs: [], hasLoadedDay: true,
  dailyTotals: { calories: 0, protein: 0, carbs: 0, fat: 0 }, waterOz: 0,
  isLoading: false, loadError: null, setSelectedDate: jest.fn(),
  loadDayData: jest.fn().mockResolvedValue(undefined),
  refreshShownDay: jest.fn().mockResolvedValue(undefined),
  logWater: jest.fn(), removeFoodLogLocally: jest.fn(),
};
jest.mock('../../../store/clientStore', () => ({ useClientStore: () => mockStore }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'user' }) }));
jest.mock('../../../hooks/useMacroTargets', () => ({ useMacroTargets: () => null }));
jest.mock('../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => true }));
jest.mock('../../../hooks/useFoodBrowse', () => ({
  useFoodBrowse: () => ({ recentFoods: [], frequentFoods: [], lastMeals: {}, loadBrowseFoods: jest.fn().mockResolvedValue(undefined) }),
}));
jest.mock('../../../hooks/useFoodLogQueueSync', () => ({ usePendingFoodLogCount: () => 0 }));
jest.mock('../../../services/foodLogSync', () => ({ notifyPendingFoodLogs: jest.fn().mockResolvedValue(0), syncFoodLogQueue: jest.fn() }));
jest.mock('../../../macros/macroDisplayStore', () => ({ useMacroDisplayMode: () => 'full' }));
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: async (url: string) => ({ data: url.startsWith('/assignments/me') ? { items: [], nextCursor: null } : { assignments: [] } }) },
  foodApi: { search: jest.fn(), create: jest.fn() },
  logApi: {
    logFood: jest.fn(async () => ({ data: { id: 'entry-1' } })), updateEntry: jest.fn(), deleteEntry: jest.fn(),
    getDaily: jest.fn().mockResolvedValue({ data: { entries: [] } }),
  },
}));
jest.mock('../../../services/foodLogQueue', () => ({ enqueue: jest.fn().mockResolvedValue(undefined), getQueueLength: jest.fn().mockResolvedValue(0) }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../components/FoodImage', () => ({ __esModule: true, default: () => null }));

const NOT_FOUND = 'Not found? Quick add it';
type Raw = Record<string, unknown> & { id: string; name: string; calories: number };
const per100 = { brand_or_restaurant: 'Fairlife', calories: 44, protein_g: 8.8, carbs_g: 1.8, fat_g: 1.3, nutrient_basis: 'PER_100G' };
const bottle: Raw = { ...per100, id: 'off_0000000034001', name: 'Protein shake, chocolate', serving_description: '1 bottle (340 ml)',
  serving_size_grams: 340, supports_volume_units: true, cup_grams: 240, label_serving: true };
const bar: Raw = { id: 'off_0000000060002', name: 'Peanut protein bar', brand_or_restaurant: 'Madeup Mills', calories: 410,
  protein_g: 9, carbs_g: 40, fat_g: 16, serving_description: '1 bar (60 g)', serving_size_grams: 60, nutrient_basis: 'PER_100G',
  label_serving: true };
const can: Raw = { id: 'off_0000000033003', name: 'Sparkling orange', brand_or_restaurant: 'Madeup Fizz', calories: 19,
  protein_g: 0.1, carbs_g: 4.6, fat_g: 0, serving_description: '1 can (330 ml)', serving_size_grams: 330, nutrient_basis: 'PER_100G',
  label_serving: true };
const usda: Raw = { ...per100, id: 'usda_9900001', name: 'Protein shake, vanilla', serving_description: '1 bottle', serving_size_grams: 340 };
/** The server at e7bc67f1's answer shape for these rows (food.service.ts:645-652); no parsed portion. */
const today = (query: string, results: Raw[], extra: Record<string, unknown> = {}) =>
  ({ data: { results, suggestions: [], did_you_mean: false, query: query.trim(), ...extra } });

async function openSheet() {
  await render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <LogScreen />
    </QueryClientProvider>,
  );
  if (mockStyleC) await fireEvent.press(await screen.findByTestId('food-day-first-breakfast'));
  else await fireEvent.press(screen.getAllByText('Add food')[0]);
  return screen.findByPlaceholderText('Search foods...');
}
async function search(words: string, answer: ReturnType<typeof today>) {
  jest.mocked(foodApi.search).mockResolvedValue(answer as never);
  await fireEvent.changeText(await openSheet(), words);
  await waitFor(() => expect(foodApi.search).toHaveBeenCalledWith(words, 50), { timeout: 4000 });
}
const rowOf = (name: string) => screen.findByLabelText(new RegExp(`^${name}, `), {}, { timeout: 4000 });
const kcalOf = (row: { props: { accessibilityLabel?: string } }) => /, (\d+) kcal$/.exec(row.props.accessibilityLabel ?? '')?.[1];
const summary = () => String(screen.getByTestId('portion-summary').props.children).replace(/\u00A0/g, ' ');
const sent = () => jest.mocked(logApi.logFood).mock.calls.map(([b]) => b as unknown as Record<string, unknown>);
/** The words of each rendered Text in screen order (host tree), so a case can say what sits under what. */
function textsInOrder(): string[] {
  const texts: string[] = [];
  const words = (n: unknown): string => (typeof n === 'string' ? n
    : n && typeof n === 'object' ? ((n as { children?: unknown[] | null }).children ?? []).map(words).join('') : '');
  const walk = (n: unknown) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { n.forEach(walk); return; }
    const node = n as { type?: string; children?: unknown[] | null };
    if (node.type === 'Text') { texts.push(words(node)); return; }
    (node.children ?? []).forEach(walk);
  };
  walk(screen.toJSON());
  return texts;
}
/** Where a text first shows on screen. */
const at = (text: string) => {
  const i = textsInOrder().indexOf(text);
  expect([text, i >= 0]).toEqual([text, true]);
  return i;
};
type HostNode = { props: Record<string, unknown>; children: Array<HostNode | string> | null };
/** The tool row's three drawn columns, as rendered (host tree). */
function toolCells(): HostNode[] {
  let row: HostNode | null = null;
  const walk = (n: unknown) => {
    if (!n || typeof n !== 'object' || row) return;
    if (Array.isArray(n)) { n.forEach(walk); return; }
    const node = n as HostNode;
    if (node.props.testID === 'food-tools') { row = node; return; }
    (node.children ?? []).forEach(walk);
  };
  walk(screen.toJSON());
  return ((row as HostNode | null)?.children ?? []).filter((c): c is HostNode => typeof c === 'object');
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe.each([['switch off: the classic Food log', false], ['switch on: the Style C day', true]])('%s', (_day, styleC) => {
  beforeEach(() => { mockStyleC = styleC; });

  it.each([
    ['a bottle in ml (W1)', bottle, '150', 'Fairlife, 1 bottle (340 ml), 30 g protein', 3.4],
    ['a bar in g', bar, '246', 'Madeup Mills, 1 bar (60 g), 5 g protein', 0.6],
    ['a can with protein under 1 g', can, '63', 'Madeup Fizz, 1 can (330 ml), 0 g protein', 3.3],
  ] as const)('c2 W2: %s: the row\'s kcal is what its default pick logs, with no portion typed and no last portion',
    async (_kind, raw, kcal, line, multiplier) => {
      await search('madeup', today('madeup', [raw]));
      const row = await rowOf(raw.name);
      const rowKcal = kcalOf(row);
      const rowLine = within(row).getByText(/ g protein$/).props.children;
      await fireEvent.press(row);
      expect(screen.getByLabelText('Food quantity').props.value).toBe('1');
      expect(screen.getByLabelText('Portion unit serving').props.accessibilityState).toMatchObject({ selected: true });
      // The sheet's number for the default pick, then what is logged: both the row's number.
      expect(summary().split(' kcal')[0]).toBe(rowKcal);
      await fireEvent.press(screen.getByTestId('quantity-log-food'));
      await waitFor(() => expect(logApi.logFood).toHaveBeenCalledTimes(1));
      expect(sent()[0]).toMatchObject({ food_item_id: raw.id, quantity_multiplier: multiplier, original_quantity: 1, original_unit: 'serving' });
      expect(String(Math.round(raw.calories * Number(sent()[0].quantity_multiplier)))).toBe(rowKcal);
      expect([rowLine, rowKcal]).toEqual([line, kcal]);
    });

  it('c5 W5: "Not found? Quick add it" opens Quick add named with the typed words, and the name can be changed', async () => {
    await search('fairlife zero', today('fairlife zero', []));
    await fireEvent.press(await screen.findByRole('button', { name: NOT_FOUND }, { timeout: 4000 }));
    const name = await screen.findByPlaceholderText('Food name');
    expect(name.props.value).toBe('fairlife zero');
    await fireEvent.changeText(name, 'Fairlife zero sugar');
    expect(screen.getByPlaceholderText('Food name').props.value).toBe('Fairlife zero sugar');
  });

  it('c6 W6: the server says it corrected the words: Showing results for "{corrected words}" over the results', async () => {
    await search('fairlfe', today('fairlfe', [usda], { corrected_query: 'fairlife' }));
    await rowOf(usda.name);
    const note = 'Showing results for "fairlife"';
    expect(await screen.findByText(note)).toBeTruthy();
    expect(at(note)).toBeLessThan(at(usda.name));
  });

  it('c11: today\'s server sends no correction: no typo note, even where its echoed query differs from the typed words', async () => {
    await search('Fairlife  ', today('fairlife', [usda]));
    await rowOf(usda.name);
    expect(screen.queryAllByText(/Showing results for/)).toHaveLength(0);
  });

  it('c12 U4: the Quick add tile, pressed with its event, opens an empty form on a fresh sheet and after typed words; column 3 stays empty',
    async () => {
      jest.mocked(foodApi.search).mockResolvedValue(today('fairlife', [usda]) as never);
      await openSheet();
      const tools = screen.getByTestId('food-tools');
      const cells = toolCells();
      expect(cells).toHaveLength(3);
      expect(cells[2].children ?? []).toHaveLength(0);
      await fireEvent.press(within(tools).getByRole('button', { name: 'Quick add, enter a food manually' }), { nativeEvent: {}, type: 'press' });
      expect((await screen.findByPlaceholderText('Food name')).props.value).toBe('');
      await fireEvent.press(screen.getByText('Back to search'));
      await fireEvent.changeText(screen.getByPlaceholderText('Search foods...'), 'fairlife');
      await rowOf(usda.name);
      await fireEvent.press(screen.getByLabelText('Clear food search'));
      await fireEvent.press(within(screen.getByTestId('food-tools')).getByRole('button', { name: 'Quick add, enter a food manually' }),
        { nativeEvent: {}, type: 'press' });
      expect((await screen.findByPlaceholderText('Food name')).props.value).toBe('');
    });

  it('c13 U5 and U6: the logged entry is as at base, and g, oz and cup on the sheet come from per-100 g numbers', async () => {
    await search('fairlife', today('fairlife', [bottle]));
    await fireEvent.press(await rowOf(bottle.name));
    for (const [unit, qty, kcal] of [['g', '100', '44'], ['oz', '1', '12'], ['cup', '1', '106']] as const) {
      await fireEvent.press(screen.getByLabelText(`Portion unit ${unit}`));
      await fireEvent.changeText(screen.getByLabelText('Food quantity'), qty);
      expect([unit, summary().split(' kcal')[0]]).toEqual([unit, kcal]);
    }
    await fireEvent.press(screen.getByLabelText('Portion unit serving'));
    await fireEvent.changeText(screen.getByLabelText('Food quantity'), '1');
    await fireEvent.press(screen.getByTestId('quantity-log-food'));
    await waitFor(() => expect(logApi.logFood).toHaveBeenCalledTimes(1));
    expect(sent()[0]).toMatchObject({
      date: mockStore.selectedDate, meal_type: 'breakfast', food_item_id: bottle.id, quantity_multiplier: 3.4,
      original_quantity: 1, original_unit: 'serving', client_uuid: expect.stringMatching(/^pfl_/),
    });
    expect(foodApi.create).not.toHaveBeenCalled();
  });
});
