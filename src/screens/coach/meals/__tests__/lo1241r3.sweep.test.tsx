/** LO lens, round 3: every row of the server's brand list used in a meal, then searched on a day with another portion. */
import { readFileSync } from 'fs';
import { join } from 'path';
import { gunzipSync } from 'zlib';
import React from 'react';
import { act, render } from '@testing-library/react-native';
import { foodApi } from '../../../../services/api';
import { calcMacros, quantityMultiplier } from '../../../../utils/log/macros';
import { mapFoodItem } from '../../../../utils/log/mapFoodItem';
import { foodsOfMeals, mealLine } from '../../../../utils/log/mealFoods';
import { unitOptionsFor, type SearchResult } from '../../../../utils/log/types';
import { volumeWeightsFor } from '../lo1241r3density';
import { useFoodBank } from '../useFoodBank';

jest.mock('../../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => true }));
jest.mock('../../../../services/api', () => ({ __esModule: true, default: {}, foodApi: { search: jest.fn() }, logApi: {} }));

type Row = { source_key: string; name: string; brand: string | null; category: string | null; calories: number; protein_g: number; carbs_g: number; fat_g: number; serving_description: string | null; serving_size_grams: number | null };
const list: Row[] = gunzipSync(readFileSync(join(__dirname, 'lo1241r3.rows.jsonl.gz'))).toString('utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((r) => r.source_key);
/** As mapBrandFood sends a row: the volume from the server's own function. */
const sent = (r: Row, words = r.serving_description ?? '100\u00a0g', grams = Number(r.serving_size_grams ?? 100)) => {
  const off = r.source_key.startsWith('off:');
  const w = volumeWeightsFor(words, grams, (!off && r.category) || 'generic', r.name);
  return {
    id: `${off ? 'off' : 'usda'}_${r.source_key.split(':')[1]}`, name: r.name, brand_or_restaurant: r.brand, category: off ? 'generic' : r.category ?? 'generic', serving_description: words, serving_size_grams: grams,
    calories: Number(r.calories), protein_g: Number(r.protein_g), carbs_g: Number(r.carbs_g), fat_g: Number(r.fat_g), tags: [], nutrient_basis: 'PER_100G' as const,
    supports_volume_units: w !== null, cup_grams: w?.cup_grams, tbsp_grams: w?.tbsp_grams, tsp_grams: w?.tsp_grams,
    ...(words === '100\u00a0g' && grams === 100 ? {} : { label_serving: true }),
  };
};
const LABELS: [string, number][] = [['1 bottle (340 ml)', 340], ['2 tbsp (32 g)', 32], ['1 cup (55 g)', 55], ['1 bar (60 g)', 60], ['1 package (28.4 g)', 28.4], ['0.33 cup (43 g)', 43]];
const AMOUNTS: [number, string][] = [[1, 'serving'], [2, 'serving'], [150, 'g'], [1, 'cup'], [2, 'tbsp'], [3, 'oz'], [0.33, 'serving']];

let own: SearchResult[] = [];
let bank: ReturnType<typeof useFoodBank>;
function Page() { bank = useFoodBank(own, own); return null; }
const words = (r: Row) => `${r.name.trim()}|${(r.brand ?? '').trim()}`.toLowerCase();
const numbers = (f: { calories: number; protein: number; carbs: number; fat: number }) => [f.calories, f.protein, f.carbs, f.fat].join('|');

it('LO: every used row comes back with the weight it was given; no food lost, none twice', async () => {
  jest.useFakeTimers();
  const groups = new Map<string, Row[]>();
  for (const r of list) groups.set(words(r), [...(groups.get(words(r)) ?? []), r]);
  const page = await render(<Page />);
  const count: Record<string, number> = { rows: list.length, groups: groups.size, searches: 0, notMatched: 0, wordsKept: 0, byGrams: 0, letGo: 0, letGoSameWeight: 0 };
  const wrong: unknown[] = [];
  const gone: unknown[] = [];
  const letGoBy: Record<string, number> = {};
  let at = 0;
  for (const same of groups.values()) {
    for (const r of same) {
      const other = LABELS[at % LABELS.length];
      const plain = r.serving_description == null;
      // The two days of one food: with a portion of its own, and with 100 g.
      const days = plain ? [sent(r, ...other), sent(r)] : [sent(r), sent(r, '100\u00a0g', 100)];
      for (const [used, today] of [[days[0], days[1]], [days[1], days[0]], [days[0], days[0]]]) {
        const food = mapFoodItem(used as never);
        const [quantity, unit] = AMOUNTS.slice(at % AMOUNTS.length).concat(AMOUNTS).find(([, u]) => unitOptionsFor(food).includes(u))!;
        at += 1;
        const line = mealLine(food, quantity, unit);
        own = foodsOfMeals([{ id: 'm', coach_id: 'c', name: 'Meal', description: null, calories_kcal: 1, protein_g: 1, carbs_g: 1, fats_g: 1, fiber_g: null, created_at: '2026-12-01', archived_at: null, items: [line] }]).recent;
        const answer = same.map((s) => (s === r ? today : sent(s)));
        jest.mocked(foodApi.search).mockImplementation((async () => ({ data: { results: answer } })) as never);
        await page.rerender(<Page />);
        await act(async () => { bank.view.onSearchChange(r.name); });
        const mine = bank.view.searchResults.length;
        await act(async () => { await jest.advanceTimersByTimeAsync(601); });
        count.searches += 1;
        const shown = bank.view.searchResults;
        const ids = shown.map((f) => f.id);
        const row = shown.find((f) => f.id === used.id);
        const want = new Set(answer.map((a) => numbers(mapFoodItem(a as never))));
        if (!row || new Set(ids).size !== ids.length || [...want].some((n) => !shown.some((f) => numbers(f) === n))) { gone.push([r.source_key, ids]); continue; }
        if (!mine) { count.notMatched += 1; continue; }
        if (shown[0].id !== used.id || !shown[0].from_log) { gone.push(['not first', r.source_key]); continue; }
        const first = bank.first(row);
        const eaten = quantityMultiplier(food, quantity, unit) * 100;
        const now = quantityMultiplier(row, first.quantity, first.unit) * 100;
        if (!unitOptionsFor(mapFoodItem(today as never)).includes(unit)) {
          count.letGo += 1;
          letGoBy[`${used.serving_description} -> ${today.serving_description}: ${quantity} ${unit} = ${Math.round(eaten)} g -> ${Math.round(now)} g`] = (letGoBy[`${used.serving_description} -> ${today.serving_description}: ${quantity} ${unit} = ${Math.round(eaten)} g -> ${Math.round(now)} g`] ?? 0) + 1;
          continue;
        }
        const next = mealLine(row, first.quantity, first.unit);
        if (Math.abs(eaten - now) > 0.011 || Math.abs((next.kcal ?? -9) - (line.kcal ?? -99)) > (Math.abs(calcMacros(food, quantity, unit).calories) > 0 ? 1 : 0) || next.kcal !== line.kcal) wrong.push([r.source_key, quantity, unit, first, eaten, now, line.kcal, next.kcal]);
        if (first.unit === unit && first.quantity === quantity) count.wordsKept += 1; else count.byGrams += 1;
      }
    }
  }
  process.stdout.write(`LO3SWEEP ${JSON.stringify({ ...count, wrong: wrong.length, gone: gone.length, wrongFirst: wrong.slice(0, 8), goneFirst: gone.slice(0, 5), letGoBy: Object.entries(letGoBy).sort((a, b) => b[1] - a[1]).slice(0, 12) })}\n`);
  expect([wrong.slice(0, 5), gone.slice(0, 5)]).toEqual([[], []]);
}, 900000);
