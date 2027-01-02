/**
 * ROMAN-LOGS-M: what the box in Roman's chat shows. The server's box, with what this phone changed before Confirm, saved or
 * took out since, and what waits in the phone's queue. Pure. Numbers come from the food only, by the rule of the Food tab.
 */
import type { LogBoxLine, LogFood, LogPortion, LogSource, RomanLogBox } from '../../api/romanLogBox';
import type { PendingFoodLog } from '../../services/foodLogQueue';
import { formatDate, addDays } from '../date';
import { amountIn, densityGramsFor, quantityMultiplier, servingGrams } from './macros';
import { mapFoodItem } from './mapFoodItem';
import { MEAL_SECTIONS, unitOptionsFor, type SearchResult } from './types';
import type { MealType } from '../../types';

/** What the client changed on a line before Confirm. Only on this phone: a closed chat opens with Roman's first box. */
export interface LineDraft { food?: LogFood; /** The amount was looked at or changed: no more a question. */ said?: boolean; removed?: boolean }
/** An entry this phone saved (its id) or took out (null), and when: newer than a box that was read before. */
export type KeptEntries = Record<string, { id: string | null; at: number }>;
export type Queued = Record<string, PendingFoodLog>;
export interface ShownLine extends LogBoxLine { n: number; /** In the log of the server, or waiting on this phone. */ saved: 'logged' | 'offline' | null }

const UNIT_WORDS: Record<string, string> = { g: 'gram', oz: 'ounce', cup: 'cup', tbsp: 'tablespoon', tsp: 'teaspoon', serving: 'serving' };
/** "teaspoons" for 2 of it. */
export const unitWord = (n: number, unit: string) => many(n, UNIT_WORDS[unit] ?? unit);
/** A unit in full, for a tab ("teaspoons"). One's own portion stays "serving". */
export const unitTab = (unit: string) => (unit === 'serving' ? unit : `${UNIT_WORDS[unit] ?? unit}s`);

const PARTS: [number, string][] = [[1 / 4, '¼'], [1 / 3, '⅓'], [1 / 2, '½'], [2 / 3, '⅔'], [3 / 4, '¾']];
const shownNumber = (n: number) => {
  const whole = Math.floor(n + 0.02);
  const part = PARTS.find(([v]) => Math.abs(n - whole - v) <= 0.02)?.[1];
  return part ? `${whole || ''}${part}` : String(Math.round(n * 100) / 100);
};
const NO_PLURAL = /^(?:inch|extra|large|medium|small|big|whole|white|raw|cooked|dry|drained|ml)$/;
const many = (n: number, word: string) => {
  const one = word.replace(/(ss|x|ch)es$/, '$1').replace(/([^s])s$/, '$1');
  return n <= 1 || NO_PLURAL.test(word) ? one : `${one}${/(?:ss|x|ch)$/.test(one) ? 'es' : 's'}`;
};
/** "2 large", "1½ cups", "2 teaspoons": the amount as the server says it (log-box.ts servingLabel). */
export function amountWords(food: Pick<SearchResult, 'serving_size'> | null, quantity: number, unit: string): string {
  if (unit !== 'serving') return `${shownNumber(quantity)} ${many(quantity, UNIT_WORDS[unit] ?? unit)}`;
  const [, number = '1', rest = 'serving'] = /^\s*(\d+\/\d+|\d+(?:\.\d+)?)\s*([a-z][^(,]*)/i.exec(food?.serving_size ?? '') ?? [];
  const [over, under] = number.split('/').map(Number);
  const n = quantity * ((under ? over / under : over) || 1);
  const [first, ...more] = rest.toLowerCase().replace(/^each\s+(?=[a-z])|\s\d.*$/g, '').replace(/^(?:fl|fluid) (?:oz|ounces?)\b/, 'fluid-ounce').trim().split(/\s+/);
  return [shownNumber(n), many(n, UNIT_WORDS[first] ?? first).replace('-', ' '), ...more].join(' ');
}

/** So much of a food with its numbers and its save; null when it has no calories or is more than one entry may hold. */
export function portionOf(food: SearchResult, quantity: number, unit: string): LogPortion | null {
  const times = quantityMultiplier(food, quantity, unit);
  if (!food.id || !Number.isFinite(food.calories) || !(times >= 0.001 && times <= 50)) return null;
  const basis = food.nutrient_basis === 'PER_SERVING' ? food.serving_size_grams : 100;
  const sum = (v: number) => (Number.isFinite(v) ? Math.round(v * times) : 0);
  const amount = Math.round(quantity * 1000) / 1000;
  return {
    label: amountWords(food, quantity, unit), quantity: amount, unit, grams: basis ? Math.round(times * basis * 10) / 10 : null,
    kcal: sum(food.calories), protein_g: sum(food.protein), carbs_g: sum(food.carbs), fat_g: sum(food.fat),
    save: { food_item_id: food.id, quantity_multiplier: times, original_quantity: amount, original_unit: unit },
  };
}
/** A food of the search as a food of the box. Its source is known here only where the phone marks it. */
export function foodOf(food: SearchResult, portion: LogPortion, of?: LogFood | null): LogFood {
  const source: LogSource | null = of?.save?.food_item_id === food.id ? of?.source ?? null : food.built_at ? 'restaurant' : food.from_open_food_facts ? 'open_food_facts' : null;
  return { name: food.name, brand: food.brand ?? null, ...portion, source, item: of?.item && of.save?.food_item_id === food.id ? of.item : rawOf(food) };
}
const rawOf = (f: SearchResult) => ({
  id: f.id, name: f.name, calories: f.calories, protein_g: f.protein, carbs_g: Number.isFinite(f.carbs) ? f.carbs : null, fat_g: Number.isFinite(f.fat) ? f.fat : null,
  serving_description: f.serving_size, serving_size_grams: f.serving_size_grams, label_serving: f.label_serving, brand_or_restaurant: f.brand, nutrient_basis: f.nutrient_basis,
  supports_volume_units: f.supports_volume_units, cup_grams: f.cup_grams, tbsp_grams: f.tbsp_grams, tsp_grams: f.tsp_grams, food_category: f.food_category,
  tags: f.from_open_food_facts ? ['off:'] : [],
});
/** The food of a line as the amount page reads it. */
export const itemOf = (food: LogFood | null) => (food?.item ? mapFoodItem(food.item) : null);

const OZ = 28.3495;
/** Where the food's serving only counts another measure of the page ("1 tbsp (14g)", "4 oz (113g)", "100 g"): that measure, and how many. */
function servingMeasure(food: SearchResult | null): { unit: string; count: number } | null {
  const grams = food && food.nutrient_basis !== 'PER_SERVING' ? servingGrams(food) : null;
  if (!food || !grams) return null;
  const [, number = '100', word = 'g'] = /^\s*(\d+\/\d+|\d+(?:\.\d+)?)\s*(tbsp|tsp|cup|oz|g|tablespoon|teaspoon|ounce|gram)s?\b(?!\s*(?:slice|piece|bar|patty))/i.exec(food.serving_size ?? '100 g') ?? ['', '', ''];
  const unit = Object.keys(UNIT_WORDS).find((u) => u === word.toLowerCase() || UNIT_WORDS[u] === word.toLowerCase());
  if (!unit || !unitOptionsFor(food).includes(unit)) return null;
  const [over, under] = number.split('/').map(Number);
  const count = under ? over / under : over;
  const each = unit === 'g' ? 1 : unit === 'oz' ? OZ : densityGramsFor(food, unit as 'cup');
  return each && Math.abs(each * count - grams) <= grams / 50 ? { unit, count } : null;
}
/** The units of the amount page in the box: without "serving" where one only counts another measure of the list. */
export const boxUnits = (food: SearchResult | null): string[] =>
  unitOptionsFor(food).filter((u) => u !== 'serving' || !servingMeasure(food));
/** The amount the page opens with: the line's own, in the measure its serving counts where there is no such tab. */
export function firstAmount(food: SearchResult | null, of: Pick<LogFood, 'quantity' | 'unit'> | null, inGrams: boolean): { quantity: string; unit: string } {
  const { quantity, unit } = of ?? { quantity: 1, unit: 'serving' };
  const measure = unit === 'serving' ? servingMeasure(food) : null;
  const said = measure ? { quantity: Math.round(quantity * measure.count * 100) / 100, unit: measure.unit } : { quantity, unit };
  const grams = inGrams && food ? amountIn(food, said.quantity, said.unit, 'g', (q, u) => quantityMultiplier(food, q, u)) : null;
  return grams ? { quantity: String(grams), unit: 'g' } : { quantity: String(said.quantity), unit: said.unit };
}
/** What a spoon or a cup of it weighs; null for an amount that is a weight already, or has none. */
export function aboutGrams(food: SearchResult | null, quantity: number | null, unit: string): number | null {
  if (!food || !quantity || !['cup', 'tbsp', 'tsp'].includes(unit)) return null;
  const each = densityGramsFor(food, unit as 'cup');
  return each ? Math.max(1, Math.round(each * quantity)) : null;
}

/** A food that waits on this phone, in the words and numbers it was saved with (it was changed, and the chat closed since). */
const queuedFood = ({ log, shown, ...item }: PendingFoodLog, line: LogBoxLine): LogFood | null => {
  const offered = [line.food, ...line.options, ...line.measures.map((m) => line.food && { ...line.food, ...m })]
    .find((f) => f?.save && 'foodItemId' in item && f.save.food_item_id === item.foodItemId && Math.abs(f.save.quantity_multiplier - log.quantity_multiplier) < 0.0005);
  if (offered || !shown) return offered ?? null;
  const sum = (v: number | null) => Math.round((v ?? 0) * log.quantity_multiplier);
  const [quantity, unit] = [log.original_quantity ?? log.quantity_multiplier, log.original_unit ?? 'serving'];
  return { name: shown.name, brand: null, label: amountWords(null, quantity, unit), quantity, unit, grams: null, kcal: sum(shown.calories), protein_g: sum(shown.protein_g),
    carbs_g: sum(shown.carbs_g), fat_g: sum(shown.fat_g), save: null, source: null, item: null };
};

/** The lines as they stand now on this phone. */
export function linesOf(box: RomanLogBox, drafts: Record<number, LineDraft>, kept: KeptEntries, queued: Queued): ShownLine[] {
  return box.lines.map((line, n) => {
    const own = kept[line.key];
    const entry_id = own && own.at > box.readAt ? own.id : line.entry_id;
    const waits = queued[line.key];
    const draft = drafts[n] ?? {};
    const saved = entry_id ? 'logged' : waits && !waits.parkedAt ? 'offline' : null;
    if (saved && entry_id === line.entry_id && entry_id) return { ...line, n, saved };
    // Changed here; what waits on this phone from before; or the food of a box read while it was logged, now taken out.
    const food = draft.food ?? (saved === 'offline' && waits ? queuedFood(waits, line) : null);
    return {
      ...line, n, saved, entry_id,
      ...(food ? { food, status: 'ready' as const, options: [], measures: [] } : {}),
      amount_said: line.amount_said || !!draft.said || !!saved,
      removed: !saved && (line.removed || !!draft.removed),
    };
  });
}

/**
 * `ask`: a question stands first. `part`: some are logged and some are not, after a save that got no answer. `moved`: the client
 * corrected it ("make it 3"), and a newer box of the chat holds its foods under the same keys.
 */
export type BoxState = 'ask' | 'waiting' | 'part' | 'done' | 'offline' | 'dismissed' | 'expired' | 'moved';
const isMoved = (l: ShownLine) => l.key.endsWith(':moved');
const isOpen = (l: ShownLine) => !l.saved && !l.removed;
/** The line Roman asks about now: one question at a time, before Confirm. */
export const askedLine = (lines: ShownLine[]) => lines.find((l) => isOpen(l) && (l.status === 'choose' || l.status === 'ask_amount'));
/** `put`: "Not now" (true) or "Log it after all" (false) tapped here; null leaves it to the server's box. */
export function stateOf(box: RomanLogBox, lines: ShownLine[], put: boolean | null): BoxState {
  const saved = lines.filter((l) => l.saved);
  if (saved.length && !lines.some((l) => isOpen(l) && l.status !== 'not_found')) return saved.some((l) => l.saved === 'offline') ? 'offline' : 'done';
  if (saved.length) return askedLine(lines) ? 'ask' : 'part';
  if (box.state === 'expired') return lines.some(isMoved) ? 'moved' : 'expired';
  if (put ?? box.state === 'dismissed') return 'dismissed';
  return askedLine(lines) ? 'ask' : 'waiting';
}
/** The lines Confirm logs. */
export const toLog = (lines: ShownLine[]) => lines.filter((l) => isOpen(l) && l.status === 'ready' && !!l.food?.save);

/** The sum of the rounded lines, as Food adds them. */
export function sumOf(lines: ShownLine[]): { kcal: number; protein: number } {
  const foods = lines.flatMap((l) => (l.food ? [l.food] : []));
  return { kcal: foods.reduce((n, f) => n + f.kcal, 0), protein: foods.reduce((n, f) => n + f.protein_g, 0) };
}

// ─── Words ──────────────────────────────────────────────────────────────────

export const mealName = (meal: MealType) => MEAL_SECTIONS.find((m) => m.type === meal)?.label ?? 'Meal';
/** Null for today; else "yesterday, Tue, Jan 5" or "Mon, Jan 4". */
export const dayWords = (day: string, today: string): string | null =>
  (day === today ? null : `${day === addDays(today, -1) ? 'yesterday, ' : ''}${formatDate(day, 'shortDay')}`);
export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
/** The apostrophe of the app's own words: "Grandma’s". */
export const curly = (text: string) => text.replace(/'/g, '’');
/** "Eggs, toast and butter". */
export const listWords = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

/** The shelf a list puts before a food, and words of its trade that say nothing of what is on the plate. */
const SHELF = /^(?:fast foods|beverages|cereals(?: ready-to-eat)?|snacks)\s*,\s*/i;
const TRADE = /^(?:regular and quick and instant|(?:un)?enriched|commercially prepared|broilers or fryers|all commercial varieties|all (?:grades|areas|classes)|separable lean (?:only|and fat)|trimmed to .*)$/i;
/** "Oats, cooked with water, with salt" of a name that fills four lines. What it is, its cut and how it is made stay. */
export const shortName = (name: string) =>
  capital(name.replace(/\s*\([^)]*\)/g, '').replace(SHELF, '').split(/,\s+/).filter((part) => !TRADE.test(part)).join(', '));
const fullName = (f: LogFood) => [shortName(f.name), f.brand && !f.name.toLowerCase().includes(f.brand.toLowerCase()) ? f.brand : null].filter(Boolean).join(', ');
/** The client's word for the food ("Eggs"), and under it the food of the list where its name says more ("Egg, whole, raw"). */
export function namesOf({ asked, food }: Pick<ShownLine, 'asked' | 'food'>): { title: string; of: string | null } {
  const title = curly(capital(asked));
  return { title, of: food && fullName(food).toLowerCase() !== asked.toLowerCase() ? curly(fullName(food)) : null };
}

export const SOURCE_WORDS: Record<LogSource, { all: string; one: string }> = {
  usda: { all: 'From USDA, the US government’s food list.', one: 'USDA' },
  label: { all: 'From the label on the food.', one: 'From its label' },
  restaurant: { all: 'From the restaurant’s own numbers.', one: 'The restaurant’s numbers' },
  open_food_facts: { all: 'From Open Food Facts.', one: 'Open Food Facts' },
  own: { all: 'From a food of your own.', one: 'Your own food' },
};
/** One source for every food: said once, under the sum. Else each line says its own. */
export function oneSource(lines: ShownLine[]): LogSource | null {
  const [first, ...rest] = new Set(lines.map((l) => l.food?.source ?? null));
  return rest.length ? null : first ?? null;
}

/** What a screen reader hears when Roman's answer is a box: the foods, then Roman's own words, which say that nothing is logged yet. */
export function spokenBox(words: string, box: RomanLogBox): string {
  const foods = box.lines.map((l) => [capital(l.asked), l.status === 'ready' && l.food ? `${l.food.label}, ${l.food.kcal} calories` : null].filter(Boolean).join(', '));
  return `${mealName(box.meal)}. ${foods.join('. ')}. ${words}`;
}
