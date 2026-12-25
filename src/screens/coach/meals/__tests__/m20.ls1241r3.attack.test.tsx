/** LS lens, round 3 on growth-project-mobile#1241: the last amount over the server's brand list, on two days, in both directions. */
import { readFileSync } from 'fs';
import { join } from 'path';
import { gunzipSync } from 'zlib';
import { act, renderHook } from '@testing-library/react-native';
import { foodApi } from '../../../../services/api';
import { mapFoodItem } from '../../../../utils/log/mapFoodItem';
import { foodsOfMeals, mealLine } from '../../../../utils/log/mealFoods';
import { unitOptionsFor, type SearchResult } from '../../../../utils/log/types';
import { useFoodBank } from '../useFoodBank.m20';
import { volumeWeightsFor } from './ls3data/foodDensity';

jest.mock('../../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => true }));
jest.mock('../../../../services/api', () => ({ __esModule: true, default: { get: jest.fn() }, foodApi: { search: jest.fn() }, logApi: {} }));
jest.setTimeout(400000);
const say = (what: string, data: unknown) => process.stdout.write(`LS3 ${what} ${JSON.stringify(data)}\n`);

type Listed = { source_key: string; name: string; brand: string; category: string | null; calories: number; protein_g: number; carbs_g: number; fat_g: number; serving_description: string | null; serving_size_grams: number | null };
const listed: Listed[] = gunzipSync(readFileSync(join(__dirname, 'ls3data/list-rows.jsonl.gz'))).toString().trim().split('\n').slice(1).map((l) => JSON.parse(l));
/** A row as mapBrandFood and mapOpenFoodFactsProduct send it (food.service.ts), with the server's own volume weights. */
function raw(r: Listed, words: string, grams: number) {
  const off = r.source_key.startsWith('off:');
  const category = (!off && r.category) || 'generic';
  const w = volumeWeightsFor(words, grams, off ? null : category, off ? null : r.name);
  return { id: r.source_key.replace(/^off:/, 'off_').replace(/^usda(-branded)?:/, 'usda_'), name: r.name, brand_or_restaurant: r.brand, category, calories: Number(r.calories), protein_g: Number(r.protein_g), carbs_g: Number(r.carbs_g), fat_g: Number(r.fat_g),
    serving_description: words, serving_size_grams: grams, nutrient_basis: 'PER_100G' as const, supports_volume_units: w !== null, cup_grams: w?.cup_grams, tbsp_grams: w?.tbsp_grams, tsp_grams: w?.tsp_grams };
}
type Raw = ReturnType<typeof raw>;
const LABELS: [string, number][] = [['1 bottle (340 ml)', 340], ['2 tbsp (32 g)', 32], ['1 cup (240 ml)', 240], ['1 bar (57.3 g)', 57.3], ['11.5 fl oz (340.1 ml)', 340.1], ['1/3 cup (28.4 g)', 28.4], ['1 piece (0.8 g)', 0.8], ['1 tray (601 g)', 601], ['1 can', 100]];
const labelOf = (r: Listed, i: number): [string, number] => (r.serving_description ? [r.serving_description, Number(r.serving_size_grams)] : LABELS[i % LABELS.length]);
/** The reckoning of its own: grams of an amount of a row, from the row's fields alone. */
const weigh = (r: Raw, q: number, u: string) => q * ({ g: 1, oz: 28.3495, serving: r.serving_size_grams, cup: r.cup_grams, tbsp: r.tbsp_grams, tsp: r.tsp_grams } as Record<string, number | undefined>)[u]!;
const meal = (items: ReturnType<typeof mealLine>[]) => ({ id: 'm', coach_id: 'c', name: 'Meal', description: null, calories_kcal: 1, protein_g: 1, carbs_g: 1, fats_g: 1, fiber_g: null, created_at: '2026-12-01', archived_at: null, items: JSON.parse(JSON.stringify(items)) });

let hook: Awaited<ReturnType<typeof renderHook<ReturnType<typeof useFoodBank>, { own: SearchResult[] }>>>;
async function ask(own: SearchResult[], words: string, results: unknown[]) {
  jest.mocked(foodApi.search).mockImplementation((async () => ({ data: { results } })) as never);
  await hook.rerender({ own });
  await act(async () => { hook.result.current.view.onSearchChange(words); });
  await act(async () => { await jest.advanceTimersByTimeAsync(650); });
  return hook.result.current;
}
beforeEach(async () => {
  jest.useFakeTimers();
  hook = await renderHook(({ own }: { own: SearchResult[] }) => useFoodBank(own, own), { initialProps: { own: [] as SearchResult[] } });
});
afterEach(() => jest.useRealTimers());

const AMOUNTS = [1, 2, 0.5, 0.33, 3, 1 / 3, 20, 999, 12.75, 0.01, 0.001];
it('A: every row of the list, used one day and found the other, both ways, every unit', async () => {
  const out = { rows: listed.length, searches: 0, notFound: 0, wordsKept: 0, byGrams: 0, weightWrong: 0, kcalWrong: 0, letGo: 0, letGoWorst: 0, numbersOffByOne: 0 };
  const wrong: unknown[] = []; const gone: unknown[] = [];
  let n = 0;
  for (const [i, r] of listed.entries()) {
    const withPortion = raw(r, ...labelOf(r, i));
    const plain = raw(r, '100 g', 100);
    for (const [used, today] of [[withPortion, plain], [plain, withPortion]]) {
      const food = mapFoodItem(used);
      const units = unitOptionsFor(food);
      n += 1;
      const unit = n % 3 === 0 ? 'serving' : units[n % units.length];
      const q = AMOUNTS[Math.floor(n / 2) % AMOUNTS.length];
      const line = mealLine(food, q, unit);
      const bank = await ask(foodsOfMeals([meal([line])]).recent, r.name, [today]);
      const row = bank.view.searchResults[0];
      if (!row?.from_log || row.id !== used.id || bank.view.searchResults.length !== 1) { out.notFound += 1; continue; }
      out.searches += 1;
      const at = bank.first(row);
      const next = mealLine(row, at.quantity, at.unit);
      const [before, after] = [weigh(used, q, unit), weigh(today, at.quantity, at.unit)];
      if (!unitOptionsFor(mapFoodItem(today)).includes(unit)) {
        out.letGo += 1;
        out.letGoWorst = Math.max(out.letGoWorst, Math.abs(next.kcal! - line.kcal!));
        if (gone.length < 4 && q <= 3) gone.push([r.name, r.brand, line.portion, line.kcal, '->', next.portion, next.kcal]);
        continue;
      }
      if (at.unit === unit && at.quantity === q) out.wordsKept += 1; else out.byGrams += 1;
      if (!(Math.abs(before - after) < 0.01)) { out.weightWrong += 1; wrong.push([r.name, q, unit, before, at, after]); }
      const diff = Math.max(...(['kcal', 'protein_g', 'carbs_g', 'fats_g'] as const).map((k) => Math.abs(next[k]! - line[k]!)));
      if (diff === 1) out.numbersOffByOne += 1;
      if (diff > 1) { out.kcalWrong += 1; wrong.push([r.name, q, unit, line.kcal, next.kcal]); }
    }
  }
  say('A', out); say('A wrong', wrong.slice(0, 5)); say('A let go', gone);
  expect([out.weightWrong, out.kcalWrong]).toEqual([0, 0]);
});

it('B: foods of one name and brand: none lost, none twice, the amount keeps its weight', async () => {
  const groups = new Map<string, Listed[]>();
  for (const r of listed) { const k = `${r.name.trim().toLowerCase()}|${(r.brand ?? '').trim().toLowerCase()}`; groups.set(k, [...(groups.get(k) ?? []), r]); }
  const many = [...groups.values()].filter((g) => g.length > 1);
  const out = { names: many.length, rows: 0, lost: 0, twice: 0, notFirst: 0, weightWrong: 0, sameNumbersFolded: 0, five: 0, fiveLost: 0, fiveTwice: 0, fiveWeight: 0 };
  const sig = (r: Raw) => [r.calories, r.protein_g, r.carbs_g, r.fat_g].join();
  let i = 0;
  for (const g of many) {
    const today = g.map((r) => raw(r, '100 g', 100));
    const before = g.map((r) => raw(r, ...labelOf(r, i++)));
    for (const [k, used] of before.entries()) {
      out.rows += 1;
      const unit = k % 2 ? 'g' : 'serving'; const q = k % 2 ? 150 : 2;
      const bank = await ask(foodsOfMeals([meal([mealLine(mapFoodItem(used), q, unit)])]).recent, g[0].name, today);
      const shown = bank.view.searchResults;
      const ids = shown.map((f) => f.id);
      if (ids[0] !== used.id || !shown[0].from_log) { out.notFirst += 1; continue; }
      if (new Set(ids).size !== ids.length) out.twice += 1;
      for (const t of today) if (!ids.includes(t.id)) { if (sig(t) === sig(used)) out.sameNumbersFolded += 1; else out.lost += 1; }
      const at = bank.first(shown[0]);
      if (Math.abs(weigh(today[k], at.quantity, at.unit) - weigh(used, q, unit)) >= 0.01) out.weightWrong += 1;
    }
    // Every row of the name in one meal each: five own ones stand first, the rest below them.
    const bank = await ask(foodsOfMeals([meal(before.map((b) => mealLine(mapFoodItem(b), 1, 'serving')))]).recent, g[0].name, today);
    out.five += 1;
    const ids = bank.view.searchResults.map((f) => f.id);
    if (new Set(ids).size !== ids.length) out.fiveTwice += 1;
    const sigs = new Set(bank.view.searchResults.map((f) => [f.calories, f.protein, f.carbs, f.fat].join()));
    for (const t of today) if (!ids.includes(t.id) && !sigs.has(sig(t))) out.fiveLost += 1;
    for (const f of bank.view.searchResults.filter((x) => x.from_log)) {
      const k = today.findIndex((t) => t.id === f.id); const at = bank.first(f);
      if (Math.abs(weigh(today[k], at.quantity, at.unit) - before[k].serving_size_grams) >= 0.01) out.fiveWeight += 1;
    }
  }
  say('B', out);
  expect([out.lost, out.twice, out.notFirst, out.weightWrong, out.fiveLost, out.fiveTwice, out.fiveWeight]).toEqual([0, 0, 0, 0, 0, 0, 0]);
});

it('C: the portion comes and goes for forty days: the weight does not drift', async () => {
  const r = listed.find((x) => x.source_key.startsWith('off:') && x.calories > 100)!;
  const worst: unknown[] = [];
  for (const [words, grams] of LABELS) for (const q of [1, 0.33, 1 / 3, 7]) {
    const days = [raw(r, words, grams), raw(r, '100 g', 100)];
    let line = mealLine(mapFoodItem(days[0]), q, 'serving'); const first = [line.kcal, line.portion];
    let at = { quantity: q, unit: 'serving' };
    for (let d = 1; d <= 40; d += 1) {
      const bank = await ask(foodsOfMeals([meal([line])]).recent, r.name, [days[d % 2]]);
      const row = bank.view.searchResults[0]; at = bank.first(row); line = mealLine(row, at.quantity, at.unit);
    }
    const drift = Math.abs(weigh(days[0], at.quantity, at.unit) - q * grams);
    if (drift >= 0.0001 || Math.abs(line.kcal! - (first[0] as number)) > 0) worst.push([words, q, first, at, line.kcal, line.portion, drift]);
  }
  say('C drift', worst);
  expect(worst.length).toBeLessThan(3);
});

it('D: portions that differ by a hair, tiny and huge amounts', async () => {
  const r = listed.find((x) => x.source_key.startsWith('off:') && x.calories > 100)!;
  const bad: unknown[] = []; const seen: unknown[] = [];
  for (const w of [340, 339.99, 0.8, 57.3, 30.1, 33.3333, 85.049]) for (const d of [0, 0.004, 0.009, 0.01, 0.011, -0.01, 0.1, -0.1]) for (const q of [0.0001, 0.01, 0.33, 1, 3, 100, 999, 99999]) {
    const [a, b] = [raw(r, '1 pot', w), raw(r, '1 pot', w + d)];
    const bank = await ask(foodsOfMeals([meal([mealLine(mapFoodItem(a), q, 'serving')])]).recent, r.name, [b]);
    const row = bank.view.searchResults[0]; const at = bank.first(row);
    const off = Math.abs(weigh(b, at.quantity, at.unit) - q * w);
    if (off >= 0.0101) bad.push([w, d, q, at, off]);
    if (q === 1 && w === 340) seen.push([d, at, mealLine(row, at.quantity, at.unit).portion]);
  }
  const tiny = await ask(foodsOfMeals([meal([mealLine(mapFoodItem(raw(r, '1 crumb', 0.8)), 0.00005, 'serving')])]).recent, r.name, [raw(r, '1 tray', 601)]);
  say('D', { bad: bad.slice(0, 5), many: bad.length, seen, tiny: tiny.first(tiny.view.searchResults[0]) });
  expect(bad).toEqual([]);
});

const per = (over: object) => ({ id: 'x1', name: 'Oat pot', brand_or_restaurant: 'Northpeak', calories: 200, protein_g: 10, carbs_g: 20, fat_g: 5, nutrient_basis: 'PER_SERVING', supports_volume_units: false, serving_description: '1 pot', serving_size_grams: 57, ...over });
it('E: a food per serving beside per 100 g, no weight, and no basis: what comes back', async () => {
  const cases: [string, object, number, string, object][] = [
    ['per serving 57 g -> per serving 28 g', {}, 1, 'serving', { serving_size_grams: 28, calories: 98 }],
    ['per serving 57 g -> per 100 g, 100 g', {}, 2, 'serving', { nutrient_basis: 'PER_100G', serving_size_grams: 100, serving_description: '100 g', calories: 351 }],
    ['per 100 g -> per serving 57 g', { nutrient_basis: 'PER_100G', serving_size_grams: 100, calories: 351 }, 1, 'serving', {}],
    ['per serving, oz -> per 100 g', {}, 3, 'oz', { nutrient_basis: 'PER_100G', calories: 351 }],
    ['no weight on both sides, number mended', { serving_size_grams: 0 }, 1, 'serving', { serving_size_grams: 0, calories: 260 }],
    ['weight missing on both sides, number mended', { serving_size_grams: undefined }, 1, 'serving', { serving_size_grams: undefined, calories: 260 }],
    ['own has no weight, row weighs 57', { serving_size_grams: 0 }, 2, 'serving', {}],
    ['row lost its weight', {}, 2, 'serving', { serving_size_grams: 0, calories: 260 }],
    ['row lost its weight, own in g', {}, 80, 'g', { serving_size_grams: 0, calories: 260 }],
    ['per 100 g with weight 0 -> 57', { nutrient_basis: 'PER_100G', serving_size_grams: 0 }, 1, 'serving', { nutrient_basis: 'PER_100G' }],
    ['per 100 g with weight null -> 57', { nutrient_basis: 'PER_100G', serving_size_grams: null }, 1, 'serving', { nutrient_basis: 'PER_100G' }],
    ['no basis -> per 100 g', { nutrient_basis: undefined }, 1, 'serving', { nutrient_basis: 'PER_100G', serving_size_grams: 100 }],
    ['typed 2 counted by the server on a row with another portion', { nutrient_basis: 'PER_100G' }, 1, 'serving', { nutrient_basis: 'PER_100G', serving_size_grams: 28, typed_servings: 2 }],
    ['typed 2, own without weight', { serving_size_grams: 0 }, 1, 'serving', { nutrient_basis: 'PER_100G', serving_size_grams: 28, serving_description: '1 egg', typed_servings: 2 }],
  ];
  for (const [what, a, q, u, b] of cases) {
    const line = mealLine(mapFoodItem(per(a) as never), q, u);
    const bank = await ask(foodsOfMeals([meal([line])]).recent, 'oat pot', [per(b)]);
    const row = bank.view.searchResults[0]; const at = bank.first(row); const next = mealLine(row, at.quantity, at.unit);
    say('E', [what, line.portion, line.kcal, '->', at.quantity, at.unit, next.portion, next.kcal, `rows ${bank.view.searchResults.length}`]);
  }
});
