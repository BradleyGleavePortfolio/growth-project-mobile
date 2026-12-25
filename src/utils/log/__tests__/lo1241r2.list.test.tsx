/** LO lens round 2: every row of one name and brand of the server's brand list, through the client's functions and the coach's search. */
import { act, renderHook } from '@testing-library/react-native';
import { foodApi } from '../../../services/api';
import { mapFoodItem } from '../mapFoodItem';
import { foodsOfMeals, mealLine } from '../mealFoods';
import { matchLoggedFoods, mergeWithLoggedMatches } from '../quickLog';
import * as ofMain from '../quickLogOfMain';
import type { SearchResult } from '../types';
import { useFoodBank } from '../../../screens/coach/meals/useFoodBank';
import groupsRaw from './lo1241r2.rows.json';

jest.mock('../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => true }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: jest.fn() }, foodApi: { search: jest.fn() }, logApi: {} }));

jest.setTimeout(240000);
type Row = [string, string, string | null, number, number, number, number, string, number];
const rawOf = ([id, name, brand, calories, protein_g, carbs_g, fat_g, serving_description, serving_size_grams]: Row) => ({
  id, name, brand_or_restaurant: brand, calories, protein_g, carbs_g, fat_g, serving_description, serving_size_grams, nutrient_basis: 'PER_100G' as const, supports_volume_units: false,
});
const groups = (groupsRaw as unknown as Row[][]).map((g) => g.map(rawOf));
const nums = (f: SearchResult) => [f.calories, f.protein, f.carbs, f.fat].join('/');
const ids = (list: SearchResult[]) => list.map((f) => f.id);
const say = (text: string) => process.stdout.write(`LO2 ${text}\n`);
const uuid = (id: string) => `5b0b6c1e-0000-4000-8000-${id.replace(/\D/g, '').padStart(12, '0').slice(-12)}`;

it('client: each row logged alone, under its own id and under a stored one: all others with other numbers are found, none twice', () => {
  let tried = 0; let back = 0; let sameHidden = 0; let noWords = 0;
  for (const group of groups) {
    const rows = group.map(mapFoodItem);
    for (const mine of rows) {
      for (const id of [mine.id!, uuid(mine.id!)]) {
        const logged = [{ ...mine, id, last_quantity: 150, last_unit: 'g' }];
        const own = matchLoggedFoods(mine.name, logged, logged);
        if (own.length === 0) { noWords += 1; continue; }
        const now = mergeWithLoggedMatches(own, rows);
        const main = ofMain.mergeWithLoggedMatches(ofMain.matchLoggedFoods(mine.name, logged, logged), rows);
        const others = rows.filter((r) => r.id !== mine.id && nums(r) !== nums(mine));
        expect(ids(now)).toEqual([id, ...ids(others)]);
        expect(now[0]).toEqual({ ...logged[0], from_log: true });
        expect(ids(main)).toEqual([id]);
        tried += 1; back += others.length; sameHidden += rows.length - 1 - others.length;
      }
    }
  }
  say(`client alone: ${tried} searches, ${back} rows back, ${sameHidden} equal rows folded, ${noWords} without a word`);
});

it('client: all rows of a name logged, newest first: each number once', () => {
  let most = 0; let folded = 0;
  for (const group of groups) {
    const rows = group.map(mapFoodItem);
    const own = matchLoggedFoods(rows[0].name, rows, [...rows].reverse());
    if (own.length === 0) continue;
    const now = mergeWithLoggedMatches(own, rows);
    expect(new Set(ids(now)).size).toBe(now.length);
    expect(new Set(now.map(nums))).toEqual(new Set(rows.map(nums)));
    const mine = own.map(nums);
    expect(new Set(mine).size).toBe(own.length);
    for (const n of mine) expect(now.filter((f) => nums(f) === n)).toHaveLength(1);
    most = Math.max(most, now.length); folded += rows.length - now.length;
  }
  say(`client all: most rows ${most}, folded ${folded}`);
});

it('client: over mixed lists the new functions give what main gives, but for the rows of one name with other numbers, and one food under two ids', () => {
  let seed = 7; const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  const kinds = { same: 0, more: 0, foldedOwn: 0, pushedOut: 0 };
  for (let i = 0; i < 6000; i += 1) {
    const food = (): SearchResult => {
      const id = ['', 'a', 'b', 'c', 'usda_1', 'off_1'][rnd(6)]; const n = id ? id.length : rnd(2);
      return mapFoodItem({ id, name: ['Plain yogurt', 'Greek yogurt', 'plain Yogurt '][id ? 'abcuo'.indexOf(id[0]) % 3 : rnd(3)], brand_or_restaurant: [null, 'Fage'][n % 2], calories: 60 + n, protein_g: 4, carbs_g: 5, fat_g: 3, serving_description: '1 cup', serving_size_grams: 100, nutrient_basis: 'PER_100G', ...(rnd(4) === 0 ? { typed_servings: 2 } : {}) });
    };
    const list = (n: number) => Array.from({ length: rnd(n + 1) }, food);
    const [recent, frequent, rows] = [list(6), list(4), list(6)];
    const [ownNow, ownMain] = [matchLoggedFoods('yogurt', recent, frequent), ofMain.matchLoggedFoods('yogurt', recent, frequent)];
    if (JSON.stringify(ownNow) === JSON.stringify(ownMain)) {
      const now = mergeWithLoggedMatches(ownNow, rows); const main = ofMain.mergeWithLoggedMatches(ownMain, rows);
      const key = (f: SearchResult) => `${f.name.trim().toLowerCase()}|${f.brand ?? ''}`;
      // What main shows stands there still, in its order, with the same counts.
      const kept = now.filter((f) => main.some((m) => JSON.stringify(m) === JSON.stringify(f)));
      expect(JSON.stringify(kept)).toBe(JSON.stringify(main));
      for (const f of now.filter((r) => !kept.includes(r))) {
        const twin = ownNow.filter((o) => key(o) === key(f));
        expect(twin.length).toBeGreaterThan(0);
        expect(twin.every((o) => nums(o) !== nums(f))).toBe(true);
      }
      kinds[now.length === main.length ? 'same' : 'more'] += 1;
    } else kinds[ownNow.length < ownMain.length ? 'foldedOwn' : 'pushedOut'] += 1;
  }
  say(`mixed: ${JSON.stringify(kinds)}`);
  expect(kinds.same * kinds.more * kinds.foldedOwn).toBeGreaterThan(0);
});

const meal = (n: number, foods: SearchResult[], quantity = 150) => ({
  id: `m${n}`, coach_id: 'c', name: 'Dinner', description: null, calories_kcal: 1, protein_g: 1, carbs_g: 1, fats_g: 1, fiber_g: null, created_at: `2026-12-${String(n).padStart(2, '0')}`, archived_at: null,
  items: foods.map((f) => mealLine(f, quantity, 'g')),
});
async function coachSearch(meals: ReturnType<typeof meal>[], words: string, results: unknown[]) {
  jest.mocked(foodApi.search).mockImplementation((async () => ({ data: { results } })) as never);
  const { recent, frequent } = foodsOfMeals(JSON.parse(JSON.stringify(meals)));
  const { result, unmount } = await renderHook(() => useFoodBank(recent, frequent));
  await act(async () => { result.current.view.onSearchChange(words); });
  const before = result.current.view.searchResults;
  await act(async () => { await jest.advanceTimersByTimeAsync(700); });
  const after = result.current.view.searchResults;
  const firsts = after.map((f) => result.current.first(f));
  await unmount();
  return { before, after, firsts };
}

describe('coach', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('a wrong copy of a row in a meal (its number mended since): the row once, with its numbers of today and 150 g; every other row of the name below it', async () => {
    let tried = 0;
    for (const group of groups) {
      const rows = group.map(mapFoodItem);
      const mine = rows[tried % rows.length];
      const { before, after, firsts } = await coachSearch([meal(1, [{ ...mine, calories: mine.calories + 501 }])], mine.name, group);
      if (before.length === 0) continue;
      expect(before[0].calories).toBe(mine.calories + 501);
      expect(ids(after)).toEqual([mine.id, ...ids(rows.filter((r) => r.id !== mine.id && nums(r) !== nums(mine)))]);
      expect([nums(after[0]), after[0].from_log, firsts[0]]).toEqual([nums(mine), true, { quantity: 150, unit: 'g' }]);
      expect(after.slice(1).every((f) => !f.from_log && f.last_quantity === undefined)).toBe(true);
      tried += 1;
    }
    say(`coach alone: ${tried} searches`);
  });

  it('all rows of a name in meals: each number once, true, at its own last amount', async () => {
    let tried = 0; let own = 0;
    for (const group of groups) {
      const rows = group.map(mapFoodItem);
      const { before, after, firsts } = await coachSearch(rows.slice(0, 28).map((r, i) => meal(i + 1, [r], 100 + i)), rows[0].name, group);
      if (before.length === 0) continue;
      expect(new Set(ids(after)).size).toBe(after.length);
      expect(new Set(after.map(nums))).toEqual(new Set(rows.map(nums)));
      after.forEach((f, i) => {
        const at = rows.findIndex((r) => r.id === f.id);
        expect(nums(f)).toBe(nums(rows[at]));
        if (f.from_log) { own += 1; expect(firsts[i]).toEqual({ quantity: 100 + at, unit: 'g' }); }
      });
      tried += 1;
    }
    say(`coach all: ${tried} searches, ${own} own rows`);
  });

  const beef = (id: string, calories: number, extra = {}) => ({ id, name: 'Ground beef', brand_or_restaurant: 'Signature Select', calories, protein_g: 17, carbs_g: 0, fat_g: 19, serving_description: '4 oz (112g)', serving_size_grams: 112, nutrient_basis: 'PER_100G' as const, supports_volume_units: false, ...extra });
  const look = async (name: string, meals: ReturnType<typeof meal>[], rows: unknown[], words = 'ground beef') => {
    const { before, after, firsts } = await coachSearch(meals, words, rows);
    const line = (f: SearchResult) => `${f.id || '-'}:${f.calories}${f.from_log ? '*' : ''}`;
    say(`${name}: typed [${before.map(line)}] answered [${after.map((f, i) => `${line(f)} opens ${firsts[i].quantity} ${firsts[i].unit}`)}]`);
    return after;
  };
  it('what stands there in the odd cases (printed)', async () => {
    const m = (id: string, calories: number) => mapFoodItem(beef(id, calories));
    await look('swap, wrong one used, right one new', [meal(1, [m('off_1', 9)])], [beef('off_2', 248), beef('off_1', 9)]);
    await look('swapped, both used', [meal(1, [m('off_1', 9)]), meal(2, [m('off_2', 248)])], [beef('off_2', 248), beef('off_1', 9)]);
    await look('catalog id in the meal, stored since with the same numbers', [meal(1, [m('off_1', 248)])], [beef('uuid', 248)]);
    await look('catalog id in the meal, stored since with other numbers', [meal(1, [m('off_1', 240)])], [beef('uuid', 248)]);
    await look('one food under two ids, the stored one mended to the numbers of the other', [meal(1, [m('uuid', 310)]), meal(2, [m('off_1', 248)])], [beef('uuid', 248)]);
    await look('two typed foods without an id beside a catalog row of the same numbers', [meal(1, [m('', 248)]), meal(2, [m('', 300)])], [beef('off_1', 248)]);
    await look('a count typed', [meal(1, [m('off_1', 248)])], [beef('off_1', 250, { typed_servings: 2 }), beef('off_2', 100, { typed_servings: 2 })], '2 ground beef');
    await look('seven of one name used', [1, 2, 3, 4, 5, 6, 7].map((n) => meal(n, [m(`off_${n}`, 200 + n)])), [1, 2, 3, 4, 5, 6, 7, 8].map((n) => beef(`off_${n}`, 200 + n)));
    const none = await look('a row of the answer lacks a number', [meal(1, [m('off_1', 248)])], [beef('off_1', undefined as never), beef('off_2', 90)]);
    expect(ids(none)).toEqual(['off_1', 'off_2']);
  });
});
