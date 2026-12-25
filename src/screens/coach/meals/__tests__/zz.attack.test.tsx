import { act, renderHook } from '@testing-library/react-native';
import { foodApi } from '../../../../services/api';
import { mapFoodItem, type RawFoodItem } from '../../../../utils/log/mapFoodItem';
import { foodsOfMeals, mealLine } from '../../../../utils/log/mealFoods';
import { unitOptionsFor, type SearchResult } from '../../../../utils/log/types';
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
let own: SearchResult[] = [];
let hook: any;
async function next(used: RawFoodItem, q: number, u: string, today: RawFoodItem) {
  const line = mealLine(mapFoodItem(used), q, u);
  own = foodsOfMeals([{ id: 'm', coach_id: 'c', name: 'M', description: null, calories_kcal: 1, protein_g: 1, carbs_g: 1, fats_g: 1, fiber_g: null, created_at: '2026-12-01', archived_at: null, items: [line] }]).recent;
  await hook.rerender({});
  jest.mocked(foodApi.search).mockImplementation((async () => ({ data: { results: [today] } })) as never);
  await act(async () => { hook.result.current.view.onSearchChange(used.name!); });
  await act(async () => { await jest.advanceTimersByTimeAsync(600); });
  const found: SearchResult[] = hook.result.current.view.searchResults;
  const first = hook.result.current.first(found[0]);
  return { line, kept: own[0], found, first, again: mealLine(found[0], first.quantity, first.unit) };
}
beforeEach(async () => { jest.useFakeTimers(); own = []; hook = await renderHook(() => useFoodBank(own, own)); });
afterEach(() => jest.useRealTimers());

it('ATTACK list: each of the rows with a portion, used by 1 and 2 portions, on a day it says 100 g, and the other way round', async () => {
  const wrong: string[] = []; let looked = 0; let unseen = 0;
  for (const r of all.filter((x) => x.serving_size_grams !== 100)) {
    const plain = { ...r, serving_description: '100 g', serving_size_grams: 100 };
    for (const [a, q, b] of [[r, 1, plain], [r, 2, plain], [plain, 1, r], [r, 1, r]] as [RawFoodItem, number, RawFoodItem][]) {
      const { line, found, first, again } = await next(a, q, 'serving', b);
      if (!found[0]?.from_log) { unseen += 1; continue; }
      looked += 1;
      if (found.length !== 1 || line.kcal !== again.kcal || line.protein_g !== again.protein_g || (a === b && (first.unit !== 'serving' || first.quantity !== q || line.portion !== again.portion)) || String(first.quantity).length > 9) wrong.push(`${r.id} ${q} ${JSON.stringify([line.portion, line.kcal, again.portion, again.kcal, first])}`);
    }
  }
  process.stdout.write(`ATTACK list ${JSON.stringify({ looked, unseen, wrong: wrong.length })}\n${wrong.slice(0, 10).join('\n')}\n`);
  expect([wrong, looked > 1000]).toEqual([[], true]);
});

it('ATTACK mix: portions with and without a weight, both bases, cups, against a reckoning of its own', async () => {
  let seed = 7; const rnd = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
  const pick = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
  const make = (): RawFoodItem => {
    const grams = pick([undefined, 0, 28, 28.35, 40, 57, 100, 340, 0.5]);
    const cups = pick([false, true]);
    return { id: 'x', name: 'Oat thing', calories: pick([0, 44, 379, 900]), protein_g: 5, carbs_g: 6, fat_g: 7, serving_description: pick(['1 glass', '100 g', '1 bag']), serving_size_grams: grams,
      nutrient_basis: pick(['PER_100G', 'PER_SERVING', undefined] as const), supports_volume_units: cups, ...(cups ? { cup_grams: pick([81, 90]), tbsp_grams: 5, tsp_grams: 2 } : {}) };
  };
  const EACH: Record<string, (f: RawFoodItem) => number> = { g: () => 1, oz: () => 28.3495, cup: (f) => f.cup_grams!, tbsp: (f) => f.tbsp_grams!, tsp: (f) => f.tsp_grams!,
    serving: (f) => (f.nutrient_basis === 'PER_SERVING' ? f.serving_size_grams ?? 0 : f.serving_size_grams ?? 100) };
  const wrong: string[] = []; const seen: Record<string, number> = {};
  for (let i = 0; i < 6000; i += 1) {
    const a = make(); const b = make();
    const u = pick([...unitOptionsFor(mapFoodItem(a))]); const q = pick([0.5, 1, 1.5, 2, 3, 0.33, 200]);
    const { kept, found, first } = await next(a, q, u, b);
    const offers = unitOptionsFor(mapFoodItem(b));
    const wa = q * EACH[u](a); const known = b.nutrient_basis !== 'PER_SERVING' || (b.serving_size_grams ?? 0) > 0;
    const zero = u === 'serving' && EACH.serving(b) === 0;
    const what = !(wa > 0) || !known || zero ? 'stays' : !offers.includes(u) ? 'let go' : Math.abs(q * EACH[u](b) - wa) < 0.01 ? 'words' : 'grams';
    seen[what] = (seen[what] ?? 0) + 1;
    const f = found[0];
    const ok = found.length === 1 && f.from_log === true && (what === 'stays' ? f.calories === a.calories && f.serving_size === kept.serving_size && f.last_quantity === q && f.last_unit === u && first.quantity === q && first.unit === u
      : f.calories === b.calories && f.serving_size_grams === b.serving_size_grams && (what === 'let go' ? f.last_quantity === undefined && first.quantity === 1 && first.unit === 'serving'
        : what === 'words' ? first.quantity === q && first.unit === u : first.unit === 'g' && Math.abs(first.quantity - wa) < 0.0001));
    if (!ok) wrong.push(`${what} ${q} ${u} ${JSON.stringify([a, b, first, f.last_quantity, f.last_unit])}`);
  }
  process.stdout.write(`ATTACK mix ${JSON.stringify({ seen, wrong: wrong.length })}\n${wrong.slice(0, 6).join('\n')}\n`);
  expect(wrong).toEqual([]);
});
