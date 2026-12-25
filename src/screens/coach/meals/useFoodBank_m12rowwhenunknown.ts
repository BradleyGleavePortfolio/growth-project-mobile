import { useEffect, useRef, useState } from 'react';
import { isEffectivelyOnline, useNetworkStatus } from '../../../hooks/useNetworkStatus';
import { foodApi } from '../../../services/api';
import { firstPortion } from '../../../utils/log/firstPortion';
import { quantityMultiplier } from '../../../utils/log/macros';
import { mapFoodItem, type RawFoodItem } from '../../../utils/log/mapFoodItem';
import { matchLoggedFoods, mergeWithLoggedMatches } from '../../../utils/log/quickLog';
import { unitOptionsFor, type SearchResult } from '../../../utils/log/types';

interface Found {
  searching: boolean;
  searchError: string | null;
  searchResults: SearchResult[];
  didYouMean: SearchResult[];
  correctedQuery: string | null;
  /** The amount in the typed words ("150 g chicken"), as the server read it. */
  quantity: number | null;
  unit: string | null;
}
const NOTHING: Found = { searching: false, searchError: null, searchResults: [], didYouMean: [], correctedQuery: null, quantity: null, unit: null };
const FAILED = 'Search unavailable. Check your connection.';

const hasNumbers = (food: SearchResult) => [food.calories, food.protein, food.carbs, food.fat].every(Number.isFinite);
/** A meal cannot count a food that lacks one of the four numbers, so it is not offered. */
const offered = (rows: unknown) => (Array.isArray(rows) ? (rows as RawFoodItem[]).map(mapFoodItem).filter(hasNumbers) : []);

/** The grams of an amount of a food; 0 when nobody knows what its portion weighs. */
const gramsOf = (food: SearchResult, quantity: number, unit: string) =>
  quantityMultiplier(food, quantity, unit) * (food.nutrient_basis === 'PER_SERVING' ? food.serving_size_grams ?? 0 : 100);

/**
 * An own food is the copy a meal kept; the row of its id has the numbers the food database holds now. The next meal takes
 * those and the amount used last, while the row still offers its unit. The saved meals stay as they are. "1 serving" of a
 * bottle is not "1 serving" of 100 g: an amount the row counts otherwise is kept by its weight, and an own food stays as the
 * meal kept it when a weight is not known.
 */
const asNow = (own: SearchResult[], rows: SearchResult[]) => own.map((food) => {
  const row = food.id ? rows.find((r) => r.id === food.id) : undefined;
  if (!row) return food;
  const { last_quantity, last_unit } = food;
  const now = { ...row, from_log: true };
  if (!last_quantity || !last_unit) return now;
  const eaten = gramsOf(food, last_quantity, last_unit);
  const counted = gramsOf(row, last_quantity, last_unit);
  if (!eaten || !counted) return { ...now, last_quantity, last_unit };
  if (!unitOptionsFor(row).includes(last_unit)) return now;
  if (Math.abs(eaten - counted) < 0.01) return { ...now, last_quantity, last_unit };
  return { ...now, last_quantity: Math.round(eaten * 10000) / 10000, last_unit: 'g' };
});

/**
 * MEAL-FOODS-BASE-M: the food search of the client's Add food sheet (LogScreen's handleSearch) for a page with first foods of
 * its own. `view` goes to FoodSearchView as it is; `first` is the amount a tapped food opens with. LogScreen keeps its own
 * code; useFoodBank.test.tsx runs both over the same answers and holds that they show the same.
 */
export function useFoodBank(recentFoods: SearchResult[], frequentFoods: SearchResult[]) {
  const online = isEffectivelyOnline(useNetworkStatus());
  const [searchQuery, setSearchQuery] = useState('');
  const [found, setFound] = useState<Found>(NOTHING);
  const [showSlowMessage, setSlow] = useState(false);
  // Counts the searches: an answer to an older one, or to a page that was left, is dropped.
  const asked = useRef(0);
  const wait = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => { asked.current += 1; clearTimeout(wait.current); }, []);

  const { searching } = found;
  useEffect(() => {
    if (!searching) return undefined;
    const slow = setTimeout(() => setSlow(true), 3000);
    return () => { clearTimeout(slow); setSlow(false); };
  }, [searching]);

  const search = (query: string) => {
    const request = ++asked.current;
    clearTimeout(wait.current);
    setSearchQuery(query);
    if (query.length < 2) { setFound(NOTHING); return; }
    const own = { ...NOTHING, searchResults: matchLoggedFoods(query, recentFoods, frequentFoods) };
    if (!online) { setFound({ ...own, searchError: FAILED }); return; }
    setFound({ ...own, searching: true });
    wait.current = setTimeout(async () => {
      let next: Found = { ...own, searchError: FAILED };
      try {
        const { data } = await foodApi.search(query, 50);
        const rows = offered(Array.isArray(data) ? data : data?.results);
        next = {
          ...own,
          searchResults: mergeWithLoggedMatches(asNow(own.searchResults, rows), rows),
          didYouMean: rows.length === 0 && own.searchResults.length === 0 ? offered(data?.suggestions) : [],
          correctedQuery: (typeof data?.corrected_query === 'string' && data.corrected_query.trim()) || null,
          quantity: typeof data?.parsed_quantity === 'number' ? data.parsed_quantity : null,
          unit: typeof data?.parsed_unit === 'string' ? data.parsed_unit.toLowerCase() : null,
        };
      } catch {
        // Said on the page: the words of a failed search over the foods this page has itself.
      }
      if (request === asked.current) setFound(next);
    }, 600);
  };

  const { quantity, unit, ...shown } = found;
  return {
    view: { ...shown, showSlowMessage, searchQuery, onSearchChange: search, onClearSearch: () => search(''), onRetrySearch: () => search(searchQuery) },
    first: (food: SearchResult) => firstPortion(food, quantity, unit),
  };
}
