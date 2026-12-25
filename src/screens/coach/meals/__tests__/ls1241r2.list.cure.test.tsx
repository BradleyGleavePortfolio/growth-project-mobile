jest.mock('../useFoodBank', () => jest.requireActual('../useFoodBank_cure'));
/** LS lens, round 2 on growth-project-mobile#1241: the coach's search over the server's brand list fixture (5,566 real rows). */
import { act, renderHook } from '@testing-library/react-native';
import { foodApi } from '../../../../services/api';
import { mapFoodItem, type RawFoodItem } from '../../../../utils/log/mapFoodItem';
import { foodsOfMeals, mealLine } from '../../../../utils/log/mealFoods';
import type { SearchResult } from '../../../../utils/log/types';
import { useFoodBank } from '../useFoodBank';
import rows from '../../../../utils/log/ls1241r2.rows.json';

jest.mock('../../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => true }));
jest.mock('../../../../services/api', () => ({ __esModule: true, default: { get: jest.fn() }, foodApi: { search: jest.fn() }, logApi: {} }));
jest.setTimeout(400000);

type Row = [string, string, string | null, number, number, number, number, string, number];
const raw = ([id, name, brand, calories, protein_g, carbs_g, fat_g, serving_description, serving_size_grams]: Row): RawFoodItem => ({
  id, name, brand_or_restaurant: brand, calories, protein_g, carbs_g, fat_g, serving_description, serving_size_grams, nutrient_basis: 'PER_100G', supports_volume_units: false, tags: [],
});
const all = (rows as unknown as Row[]).map(raw);
const low = (s?: string | null) => (s ?? '').trim().toLowerCase();
const word = (r: RawFoodItem) => `${low(r.name)}|${low(r.brand_or_restaurant)}`;
const numbers = (r: RawFoodItem) => [r.calories, r.protein_g, r.carbs_g, r.fat_g].join('|');
const numbersOf = (f: SearchResult) => [f.calories, f.protein, f.carbs, f.fat].join('|');
const groups = new Map<string, RawFoodItem[]>();
for (const r of all) groups.set(word(r), [...(groups.get(word(r)) ?? []), r]);
const many = [...groups.values()].filter((g) => g.length > 1);
const meal = (n: number, foods: RawFoodItem[], q = 150, unit = 'g') => ({
  id: String(n), coach_id: 'c', name: 'Meal', description: null, calories_kcal: 1, protein_g: 1, carbs_g: 1, fats_g: 1, fiber_g: null, created_at: `2026-12-${String(n + 1).padStart(2, '0')}`, archived_at: null,
  items: foods.map((f) => mealLine(mapFoodItem(f), q, unit)),
});
/** What the server would send: the foods of the name first, others that hold its words after them, 50 at most. */
const others = all.slice(0, 40);

let own: { recent: SearchResult[]; frequent: SearchResult[] };
let hook: Awaited<ReturnType<typeof renderHook<ReturnType<typeof useFoodBank>, unknown>>>;
async function search(words: string, results: RawFoodItem[], foods: typeof own) {
  own = foods;
  await hook.rerender({});
  jest.mocked(foodApi.search).mockImplementation((async () => ({ data: { results } })) as never);
  await act(async () => { hook.result.current.view.onSearchChange(words); });
  const typed = hook.result.current.view.searchResults;
  await act(async () => { await jest.advanceTimersByTimeAsync(600); });
  return { typed, found: hook.result.current.view.searchResults, first: hook.result.current.first };
}
beforeEach(async () => {
  jest.useFakeTimers();
  own = { recent: [], frequent: [] };
  hook = await renderHook(() => useFoodBank(own.recent, own.frequent));
});
afterEach(() => jest.useRealTimers());

it('LIST coach: whichever row of a name was used, every row with other numbers is found, none twice, the used one first', async () => {
  let looked = 0; let hidden = 0; let ownMissed = 0;
  const wrong: string[] = [];
  for (const group of many) {
    const sent = [...group, ...others.filter((o) => !group.includes(o))].slice(0, 50);
    for (const used of group) {
      const { found, first } = await search(used.name!, sent, foodsOfMeals([meal(0, [used])]));
      looked += 1;
      const mine = found.filter((f) => f.from_log);
      if (mine.length === 0) ownMissed += 1;
      const want = new Set(sent.filter((r) => group.includes(r)).map(numbers));
      const got = found.filter((f) => `${low(f.name)}|${low(f.brand)}` === word(used));
      const gotNumbers = new Set(got.map(numbersOf));
      const twiceId = found.length !== new Set(found.map((f) => f.id)).size;
      const twiceMine = got.filter((f) => numbersOf(f) === numbers(used)).length !== (mine.length ? 1 : got.filter((f) => numbersOf(f) === numbers(used)).length);
      const lost = [...want].filter((n) => !gotNumbers.has(n));
      hidden += sent.filter((r) => group.includes(r) && !got.some((f) => f.id === r.id)).length;
      const amount = mine[0] && first(mine[0]);
      if (twiceId || twiceMine || lost.length || mine.length > 1 || (mine[0] && (mine[0].id !== used.id || found[0] !== mine[0] || amount!.quantity !== 150 || amount!.unit !== 'g')) || found.length < sent.length - group.length) {
        wrong.push(`${used.id} ${used.name} twiceId ${twiceId} twiceMine ${twiceMine} lost ${lost.length} mine ${mine.length}`);
      }
    }
  }
  process.stdout.write(`LIST coach ${JSON.stringify({ groups: many.length, looked, wrong: wrong.length, sameNumbersHidden: hidden, ownMissed })}\n${wrong.slice(0, 10).join('\n')}\n`);
  expect(wrong).toEqual([]);
});

it('LIST coach: up to five used rows of one name stand first, each once, and the rest of the name under them', async () => {
  const wrong: string[] = [];
  for (const group of many) {
    const distinct = [...new Map(group.map((r) => [numbers(r), r])).values()];
    const used = distinct.slice(0, 7);
    const sent = group.slice(0, 50);
    const { typed, found } = await search(used[0].name!, sent, foodsOfMeals(used.map((r, i) => meal(i, [r]))));
    const mine = found.filter((f) => f.from_log);
    const sentNumbers = new Set(sent.map(numbers));
    const got = new Set(found.map(numbersOf));
    if (typed.length !== 0 && (mine.length !== Math.min(5, used.length) || [...sentNumbers].some((n) => !got.has(n)) || found.length !== new Set(found.map((f) => f.id)).size)) wrong.push(`${used[0].name} mine ${mine.length} of ${used.length}`);
  }
  expect(wrong).toEqual([]);
});

it('LIST coach: 900 own foods, a letter costs nothing, and no food of the answer is lost', async () => {
  const foods = all.slice(0, 900);
  const nine = foodsOfMeals(Array.from({ length: 45 }, (_, i) => meal(i % 28, foods.slice(i * 20, i * 20 + 20))));
  const sent = all.filter((r) => low(r.name).includes('chicken')).slice(0, 50);
  const start = performance.now();
  const { found } = await search('chicken', sent, nine);
  const ids = new Set(found.map((f) => f.id));
  const lost = sent.filter((r) => !ids.has(String(r.id)) && !found.some((f) => `${low(f.name)}|${low(f.brand)}` === word(r) && numbersOf(f) === numbers(r)));
  process.stdout.write(`LIST 900 own ${nine.recent.length}, ${Math.round(performance.now() - start)} ms, found ${found.length}\n`);
  expect([lost, found.length === ids.size]).toEqual([[], true]);
});

/** One food, two ids: the coach's copy keeps the id it was found under (off_...), the server sends the copy it stored since. */
const pair = (kcal: number) => {
  const found = raw(['off_0001', 'Oat Shake', 'Northpeak', 100, 5, 10, 4, '1 bottle', 340]);
  return { found, stored: { ...found, id: '5b0b6c1e-0000-4000-8000-000000000001', calories: kcal, tags: ['off:0001'] } };
};
it('TWICE coach: one food under the id it was found by and under its stored one, the same numbers, stands once', async () => {
  const { found, stored } = pair(100);
  expect((await search('oat shake', [stored], foodsOfMeals([meal(0, [found])]))).found.map((f) => f.calories)).toEqual([100]);
});
it('EDITED coach: the same, its calories edited at the source since: once', async () => {
  const { found, stored } = pair(110);
  expect((await search('oat shake', [stored], foodsOfMeals([meal(0, [found])]))).found.map((f) => f.calories)).toEqual([110]);
});
it('SPACES coach: a brand of spaces and no brand are one food; a food without a number is not lost to one with it', async () => {
  const plain = raw(['off_1', 'Rice', null, 130, 2.7, 28.2, 0.3, '100 g', 100]);
  const spaced = { ...plain, id: 'off_2', brand_or_restaurant: '   ' };
  expect((await search('rice', [spaced], foodsOfMeals([meal(0, [plain])]))).found.map((f) => f.id)).toEqual(['off_1']);
  const unknown = { ...plain, calories: undefined };
  const own1 = foodsOfMeals([meal(0, [plain])]);
  expect((await search('rice', [unknown], own1)).found.map((f) => [f.id, f.calories, f.last_quantity])).toEqual([['off_1', 130, 150]]);
  expect((await search('rice', [{ ...unknown, id: '' }, { ...plain, id: '' }, { ...plain, id: '', calories: 140 }], own1)).found.map((f) => f.calories)).toEqual([130, 140]);
});
