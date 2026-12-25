/** LS lens, round 2 on growth-project-mobile#1241: a client's search and Recent against main's own functions (quickLogMain.ts is main's file). */
import { mapFoodItem, mapLogEntryToFood, type RawFoodItem } from '../mapFoodItem';
import * as head from '../quickLog';
import * as main from '../quickLogMain';
import type { SearchResult } from '../types';
import rows from '../ls1241r2.rows.json';

jest.mock('../../../services/api', () => ({ __esModule: true, default: {}, foodApi: {}, logApi: {} }));
jest.setTimeout(200000);
type Row = [string, string, string | null, number, number, number, number, string, number];
const raw = ([id, name, brand, calories, protein_g, carbs_g, fat_g, serving_description, serving_size_grams]: Row): RawFoodItem => ({
  id, name, brand_or_restaurant: brand, calories, protein_g, carbs_g, fat_g, serving_description, serving_size_grams, nutrient_basis: 'PER_100G', supports_volume_units: false, tags: [],
});
const low = (s?: string | null) => (s ?? '').trim().toLowerCase();
const wordOf = (f: SearchResult) => `${low(f.name)}|${low(f.brand)}`;
const nums = (f: SearchResult) => [f.calories, f.protein, f.carbs, f.fat].join('|');
const groups = new Map<string, RawFoodItem[]>();
for (const r of (rows as unknown as Row[]).map(raw)) { const k = `${low(r.name)}|${low(r.brand_or_restaurant)}`; groups.set(k, [...(groups.get(k) ?? []), r]); }
const many = [...groups.values()].filter((g) => g.length > 1);
/** As LogScreen's handleSearch: the logged foods, then the answer. */
const search = (q: typeof head | typeof main, words: string, recent: SearchResult[], frequent: SearchResult[], sent: RawFoodItem[]) =>
  q.mergeWithLoggedMatches(q.matchLoggedFoods(words, recent, frequent), sent.map(mapFoodItem));
const uuid = (n: number) => `5b0b6c1e-0000-4000-8000-${String(n).padStart(12, '0')}`;

it('LIST client: whichever row was logged, just now, or stored while the answer still has the found id, or stored in both', () => {
  let looked = 0; let back = 0; const wrong: string[] = [];
  for (const group of many) {
    for (const used of group) {
      const stored = { ...used, id: uuid(1), tags: [String(used.id).replace('_', ':')] };
      const flows: [string, SearchResult, RawFoodItem[]][] = [
        ['just now', mapFoodItem(used), group],
        ['stored, the answer not yet', mapLogEntryToFood({ food_item: stored })!, group],
        ['stored in both', mapLogEntryToFood({ food_item: stored })!, group.map((r) => (r === used ? stored : r))],
      ];
      for (const [flow, logged, sent] of flows) {
        looked += 1;
        const mine = { ...logged, last_quantity: 150, last_unit: 'g' };
        const [now, before] = [head, main].map((q) => search(q, used.name!, [mine], [mine], sent));
        const want = new Set(sent.map(mapFoodItem).map(nums));
        const got = now.map(nums);
        back += now.length - before.length;
        // every row with other numbers once by its id; the logged food once; what main shows stands there in main's order
        const kept = now.filter((f) => before.some((b) => b.id === f.id));
        const extra = now.filter((f) => !before.some((b) => b.id === f.id));
        if ([...want].some((n) => !got.includes(n)) || new Set(now.map((f) => f.id)).size !== now.length
          || (now[0].from_log && got.filter((n) => n === got[0]).length !== 1)
          || JSON.stringify(kept) !== JSON.stringify(before) || extra.some((f) => wordOf(f) !== wordOf(mine) || nums(f) === nums(mine))) wrong.push(`${flow}: ${used.id} ${used.name}`);
      }
    }
  }
  process.stdout.write(`LIST client ${JSON.stringify({ groups: many.length, looked, rowsBack: back, wrong: wrong.length })}\n${wrong.slice(0, 10).join('\n')}\n`);
  expect(wrong).toEqual([]);
});

/** Small random lists: few names, brands, ids and numbers, so that everything collides. */
function lists(seed: number) {
  let s = seed; const next = (n: number) => { s = (s * 1103515245 + 12345) % 2147483648; return Math.floor((s / 2147483648) * n); };
  const pick = <T,>(from: T[]) => from[next(from.length)];
  const made = (id: string): SearchResult => ({
    id, name: pick(['Lunch', 'lunch ', 'Lunch box']), brand: pick([null, '', '  ', 'X']), calories: pick([100, 200, NaN]), protein: 1, carbs: 1, fat: 1,
    serving_size: pick([undefined, '1 cup', '1 egg']), nutrient_basis: 'PER_100G', ...(next(3) ? {} : { typed_servings: 2 }) });
  // One id is one food; a stored one never changes, a row of the catalog's own id may hold other numbers in the answer.
  const known = new Map<string, SearchResult>();
  const food = (): SearchResult => {
    const id = pick(['', 'off_1', 'usda_2', 'u1', 'u2', 'u3', 'u4']);
    if (!id) return made('');
    if (!known.has(id)) known.set(id, made(id));
    return known.get(id)!;
  };
  const list = (n: number) => Array.from({ length: next(n) }, food);
  const own = [list(5), list(5)];
  for (const [id, f] of known) if (/_/.test(id) && !own.flat().some((o) => o.id !== id && wordOf(o) === wordOf(f) && nums(o) === nums(f)) && next(4) === 0) known.set(id, { ...f, calories: 300 });
  const seen = new Set<string>();
  const answer = list(9).filter((f) => !f.id || (!seen.has(f.id) && seen.add(f.id)));
  return [own[0], own[1], answer] as const;
}
it('RANDOM client: nothing main shows is gone but a food that stands there already, and nothing new but a food with other numbers', () => {
  const wrong: string[] = []; let same = 0; let more = 0; let fewer = 0; let lost = 0;
  for (let seed = 1; seed <= 60000; seed += 1) {
    const [recent, frequent, catalog] = lists(seed);
    const [ownNow, ownMain] = [head, main].map((q) => q.matchLoggedFoods('lunch', recent, frequent));
    // the five of an own list can move when a food comes back among them: read only lists with room
    if (ownNow.length >= 5 || ownMain.length >= 5) continue;
    const [now, before] = [head.mergeWithLoggedMatches(ownNow, catalog), main.mergeWithLoggedMatches(ownMain, catalog)];
    const key = (f: SearchResult) => `${f.id}|${wordOf(f)}|${nums(f)}`;
    const alike = (a: SearchResult, b: SearchResult) => (!!a.id && a.id === b.id) || (wordOf(a) === wordOf(b) && nums(a) === nums(b));
    const gone = before.filter((b) => !now.some((f) => key(f) === key(b)) && !now.some((f) => alike(f, b)));
    const fresh = now.filter((f) => !before.some((b) => key(b) === key(f)));
    const badFresh = fresh.filter((f) => before.some((b) => (b.id && b.id === f.id)) || !before.some((b) => low(b.name) === low(f.name) && (nums(b) !== nums(f) || wordOf(b) !== wordOf(f))));
    const twice = ownNow.length > 0 && ownNow.some((o) => now.slice(ownNow.length).some((f) => alike(o, f)));
    if (now.length === before.length) same += 1; else if (now.length > before.length) more += 1; else fewer += 1;
    lost += gone.length;
    if (gone.length || badFresh.length || twice) wrong.push(`${seed}: gone ${gone.map(key)} fresh ${badFresh.map(key)} twice ${twice}`);
  }
  process.stdout.write(`RANDOM ${JSON.stringify({ same, more, fewer, lost, wrong: wrong.length })}\n${wrong.slice(0, 8).join('\n')}\n`);
  expect(wrong.length).toBe(0);
});

it('EDITED client: one food, logged and stored with the numbers its source has today, while the kept answer holds the older ones: once', () => {
  const found = raw(['off_0001', 'Oat Shake', 'Northpeak', 100, 5, 10, 4, '100 g', 100]);
  const logged = mapLogEntryToFood({ food_item: { ...found, id: uuid(7), calories: 110, tags: ['off:0001'] } })!;
  process.stdout.write(`EDITED main shows ${search(main, 'oat shake', [logged], [], [found]).length}, now ${search(head, 'oat shake', [logged], [], [found]).length}\n`);
  expect(search(head, 'oat shake', [logged], [], [found]).map((f) => f.calories)).toEqual([110]);
});

it('RECENT client: the food just logged over the week read before it (useFoodBrowse): main\'s list but for foods with other numbers', () => {
  const wrong: string[] = [];
  for (let seed = 1; seed <= 20000; seed += 1) {
    const [a, b, week] = lists(seed);
    const logged = [...a, ...b].slice(0, 3);
    const one = new Map<string, SearchResult>(); for (const f of week) { const k = f.id || low(f.name); if (!one.has(k)) one.set(k, f); }
    const recent = [...one.values()];
    const run = (q: typeof head | typeof main) => q.mergeWithLoggedMatches(logged.reduce<SearchResult[]>((now, f) => q.mergeWithLoggedMatches([f], now), []), recent);
    const [now, before] = [run(head), run(main)];
    const lost = before.filter((f) => !now.some((n) => n === f || (n.id && n.id === f.id) || (wordOf(n) === wordOf(f) && nums(n) === nums(f))));
    const back = now.filter((n) => !before.some((f) => f.id === n.id && wordOf(f) === wordOf(n) && nums(f) === nums(n)));
    if (lost.length || back.some((n) => !before.some((f) => wordOf(f) === wordOf(n) && nums(f) !== nums(n)))) wrong.push(String(seed));
  }
  process.stdout.write(`RECENT wrong ${wrong.length} ${wrong.slice(0, 5)}\n`);
  expect(wrong).toEqual([]);
});
