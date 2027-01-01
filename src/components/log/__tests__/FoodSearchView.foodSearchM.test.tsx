// FOOD-SEARCH-M (#ALM-E94, the phone half of #ALM-D90 op 1): the add sheet's search list, rendered.
// Rows are built by the phone's own mapper (mapFoodItem) from server rows. "Today's shape" is the server at backend
// e7bc67f1 (food.service.ts:848-905 USDA, :955-985 Open Food Facts): every Open Food Facts row is '100g' and 100, and
// a USDA row already carries its package serving ("1 bottle", 340). A label row (FOOD-SEARCH-FIX-BE's shape, CONTRACT
// 7606948390 on growth-project-backend#1292, the operator's FOOD ROW CONTRACT: per-100 g numbers kept, the label serving
// in serving_description and serving_size_grams) is an Open Food Facts row the server marks label_serving: true.
// Names, codes and numbers are made up.
// Cases: c1 W1, c3 W4, c4 W3, c7 W7 (red at base); c8 U1, c9 U2, c10 U3, c14 (green at base). MEAL-CLOCK: a bottle or a
// bar with no mark no longer reads by 100 g (c15 of FOOD-SEARCH-M-R held it there). FOOD-FIRST: nor does any other row with a
// portion of its own; c8 holds that every row says the portion its page opens on.
import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import FoodSearchView from '../FoodSearchView';
import { mapFoodItem, mapLogEntryToFood, type RawFoodItem } from '../../../utils/log/mapFoodItem';
import { browseCopyKey, keepBrowseCopy, readBrowseCopy } from '../../../utils/log/browseCache';
import { firstPortion } from '../../../utils/log/firstPortion';
import { calcMacros } from '../../../utils/log/macros';
import { mergeWithLoggedMatches } from '../../../utils/log/quickLog';
import type { SearchResult } from '../../../utils/log/types';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../FoodImage', () => ({ __esModule: true, default: () => null }));

const NOT_FOUND = 'Not found? Enter manually';
const CREDIT = 'Contains information from Open Food Facts, made available under the Open Database License (ODbL).';

// The same shake three ways: per 100 g it is 44 kcal and 8.8 g protein; one 340 ml bottle is 150 kcal and 29.9 g.
const shake = { name: 'Protein shake, chocolate', brand_or_restaurant: 'Fairlife', calories: 44, protein_g: 8.8, carbs_g: 1.8,
  fat_g: 1.3, nutrient_basis: 'PER_100G' as const };
// The label words and grams with no mark: the server marks only an Open Food Facts row and a row of the brand list.
const unmarkedRaw: RawFoodItem = { ...shake, id: 'off_0000000034001', serving_description: '1 bottle (340 ml)', serving_size_grams: 340 };
// The server's label row: the same fields and its mark (cast: the mark is typed by the fix, FOOD-SEARCH-M-R).
const marked = (raw: RawFoodItem) => ({ ...raw, label_serving: true }) as RawFoodItem;
const labelRaw = marked(unmarkedRaw);
const usdaRaw: RawFoodItem = { ...shake, id: 'usda_9900001', serving_description: '1 bottle', serving_size_grams: 340 };
const offRaw: RawFoodItem = { id: 'off_0000000012345', name: 'Oat crunch bar', brand_or_restaurant: 'Madeup Mills', calories: 410,
  protein_g: 9, carbs_g: 62, fat_g: 14, serving_description: '100g', serving_size_grams: 100, nutrient_basis: 'PER_100G' };
const catalogRaw: RawFoodItem = { id: '6f1c2a90-0000-4000-8000-00000000b4a1', name: 'Banana', calories: 89, protein_g: 1.1,
  carbs_g: 23, fat_g: 0.3, serving_description: '1 medium (118 g)', serving_size_grams: 118, nutrient_basis: 'PER_100G' };
const oatmealRaw: RawFoodItem = { id: '6f1c2a90-0000-4000-8000-00000000b4a2', name: 'Oatmeal, cooked with water', calories: 71, protein_g: 2.5,
  carbs_g: 12, fat_g: 1.5, serving_description: '1 cup', serving_size_grams: 234, nutrient_basis: 'PER_100G' };
const barRaw = marked({ id: 'off_0000000060002', name: 'Peanut protein bar', brand_or_restaurant: 'Madeup Mills', calories: 410,
  protein_g: 9, carbs_g: 40, fat_g: 16, serving_description: '1 bar (60 g)', serving_size_grams: 60, nutrient_basis: 'PER_100G' });
const canRaw = marked({ id: 'off_0000000033003', name: 'Sparkling orange', brand_or_restaurant: 'Madeup Fizz', calories: 19,
  protein_g: 0.1, carbs_g: 4.6, fat_g: 0, serving_description: '1 can (330 ml)', serving_size_grams: 330, nutrient_basis: 'PER_100G' });

const label = mapFoodItem(labelRaw);
const LABEL_LINE = 'Fairlife, 1 bottle (340 ml), 30 g protein';
const LABEL_SPOKEN = `Protein shake, chocolate, ${LABEL_LINE}, 150 kcal`;

const enter = jest.fn();
const view = (over: Partial<React.ComponentProps<typeof FoodSearchView>>) => render(
  <FoodSearchView
    searchQuery="" onSearchChange={jest.fn()} onClearSearch={jest.fn()} onRetrySearch={jest.fn()}
    searching={false} showSlowMessage={false} searchError={null} searchResults={[]} didYouMean={[]}
    recentTab="recent" onRecentTabChange={jest.fn()} recentFoods={[]} frequentFoods={[]}
    onSelectFood={jest.fn()} onEnterManualMode={enter} {...over}
  />,
);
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
/** The names a press handed on, only those that are words. */
const namesPassed = () => enter.mock.calls.flat().filter((a) => typeof a === 'string');

beforeEach(() => jest.clearAllMocks());

describe('c1 W1: a label row shows its label serving and that serving\'s numbers, in every list a row shows in', () => {
  const places: Array<[string, Partial<React.ComponentProps<typeof FoodSearchView>>]> = [
    ['search results', { searchQuery: 'fairlife', searchResults: [label] }],
    ['Did you mean', { searchQuery: 'fairlfe', didYouMean: [label] }],
    ['Recent', { recentTab: 'recent', recentFoods: [label] }],
    ['Frequent', { recentTab: 'frequent', frequentFoods: [label] }],
  ];
  it.each(places)('%s: "Fairlife, 1 bottle (340 ml), 30 g protein" and 150, spoken the same', async (_place, over) => {
    await view(over);
    const row = screen.getByLabelText(LABEL_SPOKEN);
    expect(within(row).getByText(LABEL_LINE)).toBeTruthy();
    expect(within(row).getByText('150')).toBeTruthy();
    expect(screen.queryByText(/100 g, 9 g protein/)).toBeNull();
  });

  it.each([
    ['a bar in g', barRaw, 'Madeup Mills, 1 bar (60 g), 5 g protein', '246'],
    ['a can in ml with protein under 1 g', canRaw, 'Madeup Fizz, 1 can (330 ml), 0 g protein', '63'],
  ])('%s: the serving words as sent, one serving\'s numbers', async (_kind, raw, line, kcal) => {
    await view({ searchQuery: 'madeup', searchResults: [mapFoodItem(raw)] });
    expect(screen.getByLabelText(`${raw.name}, ${line}, ${kcal} kcal`)).toBeTruthy();
    expect(screen.getByText(line)).toBeTruthy();
    expect(screen.getByText(kcal)).toBeTruthy();
  });
});

describe('the way from typed words into Enter manually (class: the footer, Did you mean, no results)', () => {
  it.each<[string, Partial<React.ComponentProps<typeof FoodSearchView>>]>([
    ['c3 W4: under answered results', { searchResults: [label] }],
    ['c3 W4: under Did you mean', { didYouMean: [label] }],
  ])('%s: one "Not found? Enter manually" under the rows, passing the typed words', async (_name, over) => {
    await view({ searchQuery: 'fairlife zero', ...over });
    expect(screen.getAllByText(NOT_FOUND)).toHaveLength(1);
    expect(screen.queryByText('Enter manually')).toBeNull();
    expect(at('Protein shake, chocolate')).toBeLessThan(at(NOT_FOUND));
    await fireEvent.press(screen.getByRole('button', { name: NOT_FOUND }));
    expect(enter).toHaveBeenCalledTimes(1);
    expect(namesPassed()).toEqual(['fairlife zero']);
  });

  it('c4 W3: no results and no error: "No results found" over one "Not found? Enter manually", no hint, no Try again', async () => {
    await view({ searchQuery: 'zzqx bar' });
    expect(screen.getByText('No results found')).toBeTruthy();
    expect(screen.getAllByText(NOT_FOUND)).toHaveLength(1);
    expect(at('No results found')).toBeLessThan(at(NOT_FOUND));
    expect(screen.queryByText('Try a simpler name, check spelling, or log it manually below.')).toBeNull();
    expect(screen.queryByText('Try again')).toBeNull();
    expect(screen.queryByText('Enter manually')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: NOT_FOUND }));
    expect(namesPassed()).toEqual(['zzqx bar']);
  });

  it.each([
    ['a failed search', { searchResults: [] as SearchResult[] }],
    ['an offline search with foods from the log', { searchResults: [{ ...mapFoodItem(catalogRaw), last_quantity: 1, last_unit: 'serving', from_log: true }] }],
  ])('c10 U3: %s keeps "Enter manually" (and Try again with no rows); never "Not found?"', async (_name, over) => {
    await view({ searchQuery: 'banana', searchError: 'Search unavailable. Check your connection.', ...over });
    expect(screen.queryAllByText(/Not found\?/)).toHaveLength(0);
    expect(screen.queryAllByLabelText(/Not found\?/)).toHaveLength(0);
    expect(screen.getByText('Enter manually')).toBeTruthy();
    if (over.searchResults.length === 0) {
      expect(screen.getByText('Search unavailable')).toBeTruthy();
      expect(screen.getByText('Check the connection and retry, or tap Enter manually below.')).toBeTruthy();
      expect(screen.getByText('Try again')).toBeTruthy();
    }
    await fireEvent.press(screen.getByText('Enter manually'));
    expect(enter).toHaveBeenCalledTimes(1);
    expect(namesPassed()).toEqual([]);
  });
});

// FOOD-FIRST: the tap opens the page on one serving of these fields, so the row says that serving, not 100 g beside it.
describe('c8 U1: rows as the server at e7bc67f1 sends them say the portion their page opens on', () => {
  it.each([
    ['an Open Food Facts row (\'100g\', 100)', offRaw, 'Madeup Mills, 100 g, 9 g protein', '410', 'Oat crunch bar'],
    ['a catalog row (118 g serving)', catalogRaw, '1 medium (118 g), 1 g protein', '105', 'Banana'],
    ['a government food of 71 kcal in 100 g whose page says 166 for one cup', oatmealRaw, '1 cup, 6 g protein', '166', 'Oatmeal, cooked with water'],
  ])('%s: the line, kcal and spoken label', async (_name, raw, line, kcal, name) => {
    await view({ searchQuery: 'x1', searchResults: [mapFoodItem(raw)] });
    const row = screen.getByLabelText(`${name}, ${line}, ${kcal} kcal`);
    expect(within(row).getByText(line)).toBeTruthy();
    expect(within(row).getByText(kcal)).toBeTruthy();
    const food = mapFoodItem(raw);
    const { quantity, unit } = firstPortion(food, null, null);
    expect(String(calcMacros(food, quantity, unit).calories)).toBe(kcal);
  });
});

describe('MEAL-CLOCK and FOOD-FIRST: a row whose serving is known shows one of it, marked or not, with the numbers its tap logs', () => {
  const unmarked = mapFoodItem(unmarkedRaw);
  it.each<[string, Partial<React.ComponentProps<typeof FoodSearchView>>]>([
    ['search results', { searchQuery: 'fairlife', searchResults: [unmarked] }],
    ['Did you mean', { searchQuery: 'fairlfe', didYouMean: [unmarked] }],
    ['Recent', { recentTab: 'recent', recentFoods: [unmarked] }],
    ['Frequent', { recentTab: 'frequent', frequentFoods: [unmarked] }],
  ])('%s: the bottle with no mark reads as the marked one', async (_place, over) => {
    await view(over);
    expect(screen.getByLabelText(LABEL_SPOKEN)).toBeTruthy();
    expect(screen.queryByText(/100 g/)).toBeNull();
  });

  it.each([
    ['a live USDA bottle', usdaRaw, 'Fairlife, 1 bottle, 30 g protein, 150 kcal'],
    ['a USDA bar all in capitals', { ...usdaRaw, serving_description: '1 BAR', serving_size_grams: 60 }, 'Fairlife, 1 bar, 5 g protein, 26 kcal'],
    // USDA with no weight for its bottle: the server then sends 100, so how much one holds is not known.
    ['a bottle nobody weighed', { ...usdaRaw, serving_size_grams: 100 }, 'Fairlife, 100 g, 9 g protein, 44 kcal'],
    ['a powder by the scoop', { ...usdaRaw, serving_description: '1 scoop', serving_size_grams: 30 }, 'Fairlife, 1 scoop, 3 g protein, 13 kcal'],
  ])('%s', async (_name, raw, spoken) => {
    await view({ searchQuery: 'fairlife', searchResults: [mapFoodItem(raw)] });
    expect(screen.getByLabelText(`Protein shake, chocolate, ${spoken}`)).toBeTruthy();
  });
});

describe('c9 U2: a food from the log keeps its last portion, label serving or not', () => {
  it.each([
    ['the label row', labelRaw],
    ['the USDA row', usdaRaw],
  ])('%s logged at 250 g shows 250 g', async (_name, raw) => {
    const logged = { ...mapFoodItem(raw), last_quantity: 250, last_unit: 'g', from_log: true };
    await view({ recentFoods: [logged] });
    expect(screen.getByLabelText('Protein shake, chocolate, Fairlife, 250 g, 22 g protein, 110 kcal')).toBeTruthy();
  });
});

describe('the Open Food Facts credit line', () => {
  it('c7 W7: one credit line under the results when Open Food Facts rows show', async () => {
    await view({ searchQuery: 'madeup', searchResults: [mapFoodItem(offRaw), mapFoodItem(usdaRaw), mapFoodItem(barRaw)] });
    expect(screen.getAllByText(CREDIT)).toHaveLength(1);
    expect(at('Peanut protein bar')).toBeLessThan(at(CREDIT));
  });

  it.each<[string, Partial<React.ComponentProps<typeof FoodSearchView>>]>([
    ['search results with USDA and catalog rows', { searchQuery: 'banana', searchResults: [mapFoodItem(usdaRaw), mapFoodItem(catalogRaw)] }],
    ['Recent with catalog rows', { recentFoods: [mapFoodItem(catalogRaw)] }],
    ['no results', { searchQuery: 'zzqx' }],
  ])('c14: %s: no credit line', async (_name, over) => {
    await view(over);
    expect(screen.queryAllByText(/Open Food Facts/)).toHaveLength(0);
  });
});

// BRAND-FOODS-M: an Open Food Facts food the server stored has a plain id and the tag off:<code> (backend 088f4535
// food.service.ts:1558; the search and the day read send a stored row's tags).
describe('BRAND-FOODS-M: the credit line for a stored Open Food Facts food', () => {
  type Over = Partial<React.ComponentProps<typeof FoodSearchView>>;
  const storedRaw: RawFoodItem = { ...offRaw, id: '6f1c2a90-0000-4000-8000-00000000c001', tags: ['truth:checked', 'off:0000000012345'] };
  const logged = (raw: RawFoodItem) => mapLogEntryToFood({ food_item: raw }) as SearchResult;
  const stored = mapFoodItem(storedRaw);

  it.each<[string, Over]>([
    ['search results', { searchQuery: 'oat', searchResults: [stored] }],
    ['Did you mean', { searchQuery: 'oaat', didYouMean: [stored] }],
    ['Recent', { recentTab: 'recent', recentFoods: [logged(storedRaw)] }],
    ['Frequent', { recentTab: 'frequent', frequentFoods: [logged(storedRaw)] }],
  ])('m1 %s: one credit line', async (_place, over) => {
    await view(over);
    expect(screen.getByText('Oat crunch bar')).toBeTruthy();
    expect(screen.getAllByText(CREDIT)).toHaveLength(1);
  });

  it('m2 the logged copy that takes the place of the live row keeps the line', async () => {
    const searchResults = mergeWithLoggedMatches([logged(storedRaw)], [mapFoodItem(offRaw)]);
    expect(searchResults.map((f) => f.id)).toEqual([storedRaw.id]);
    await view({ searchQuery: 'oat', searchResults });
    expect(screen.getAllByText(CREDIT)).toHaveLength(1);
  });

  it('m3 live and stored rows together, in the results and in Did you mean: still one line', async () => {
    await view({ searchQuery: 'madeup', searchResults: [mapFoodItem(barRaw), stored], didYouMean: [mapFoodItem(canRaw), stored] });
    expect(screen.getAllByText(CREDIT)).toHaveLength(1);
  });

  it.each<[string, RawFoodItem]>([
    ['a stored USDA food', { ...usdaRaw, id: '6f1c2a90-0000-4000-8000-00000000c002', tags: ['usda:9900001', 'category:Beverages'] }],
    ['a live USDA brand food with its label serving', { ...usdaRaw, tags: [], label_serving: true }],
    ['a catalog food', { ...catalogRaw, tags: ['seed:common-foods', 'category:Fruits and Fruit Juices'] }],
    ['an own food', { ...catalogRaw, name: 'My offcut bowl', tags: [] }],
    ['a food with no tags', { ...catalogRaw, tags: null }],
  ])('m4 %s: no credit line in any list', async (_kind, raw) => {
    const s = await view({ searchQuery: 'x1', searchResults: [mapFoodItem(raw)], didYouMean: [mapFoodItem(raw)] });
    expect(screen.queryAllByText(/Open Food Facts/)).toHaveLength(0);
    await s.unmount();
    await view({ recentFoods: [logged(raw)] });
    expect(screen.getByText(raw.name as string)).toBeTruthy();
    expect(screen.queryAllByText(/Open Food Facts/)).toHaveLength(0);
  });

  it('m5 the copy kept on the phone for no signal keeps the line', async () => {
    await keepBrowseCopy('u1', { readFor: '2026-12-22', recentFoods: [logged(storedRaw)], frequentFoods: [], lastMeals: {} });
    await view({ recentFoods: (await readBrowseCopy('u1'))?.recentFoods });
    expect(screen.getAllByText(CREDIT)).toHaveLength(1);
  });

  it('m6 a copy an older app version kept still opens, its rows as they were', async () => {
    const old = { id: storedRaw.id, name: 'Oat crunch bar', calories: 410, protein: 9, carbs: 62, fat: 14, serving_size: '100g',
      serving_size_grams: 100, brand: 'Madeup Mills', image_url: null, nutrient_basis: 'PER_100G', food_category: 'generic' };
    await AsyncStorage.setItem(browseCopyKey('u2'), JSON.stringify({ readFor: '2026-12-20', recentFoods: [old], frequentFoods: [old], lastMeals: {} }));
    const copy = await readBrowseCopy('u2');
    await view({ recentFoods: copy?.recentFoods, frequentFoods: copy?.frequentFoods });
    expect(screen.getByLabelText('Oat crunch bar, Madeup Mills, 100 g, 9 g protein, 410 kcal')).toBeTruthy();
  });
});
