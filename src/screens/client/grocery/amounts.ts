/**
 * GROCERY-PAGE-M: what stands beside a food on the grocery list. The amounts are added when the list is drawn; the server's rows
 * stay as they are.
 *
 * What is added                          What is said
 * tsp, tbsp and cup                      in cups from 1/4 cup on, else in spoons: "1 cup and 2 tbsp"
 * oz and lb                              in pounds from 1 lb on: "1 1/2 lb", "1 lb and 3 oz"
 * g and kg; ml and l                     "500 g", "1.6 kg"
 * g beside oz or lb                      the next whole ounce up, "about 1 1/2 lb"
 * things and packs of one size           whole ones, as they are sold: half an onion and one onion are "2"
 * two sizes, things beside a measure     side by side: "1 can (28 oz) and 2 cans (14.5 oz)", "2, and 200 g"
 * a pinch beside an amount               nothing
 */
import { BY_THE_PIECE, groupOf } from './shopGroups';

/** `loose`: words that cannot be added ("About 12 chips"). `said`: the words it came in, kept while it stands alone. */
interface Amount { q: number; unit: string; size?: string; said?: string; loose?: true }
export interface Food { name: string; amount: Amount | null }

/** The server's units (src/common/ingredient-unit.ts): the short word, the word for many, other ways to write it. */
const UNITS = ('cup cups;tbsp tbsp tbs tablespoon tablespoons;tsp tsp teaspoon teaspoons;lb lb lbs pound pounds;oz oz ounce ounces;g g gram grams;kg kg kilogram kilograms;'
  + 'ml ml milliliter milliliters millilitre millilitres;l l liter liters litre litres;piece pieces;clove cloves;can cans;slice slices;stalk stalks;bag bags;pouch pouches;'
  + 'packet packets;pinch pinches;block blocks;bunch bunches;container containers;package packages;sheet sheets;link links').split(';').map((words) => words.split(' '));
const SHORT = new Map(UNITS.flatMap((words) => words.map((word) => [word, words[0]] as const)));
const MANY = new Map(UNITS.map(([one, many]) => [one, many] as const));
const PACKS = new Set(['bag', 'block', 'can', 'container', 'package', 'packet', 'pouch']);
const MEASURES = new Map<string, ['tsp' | 'oz' | 'g' | 'ml', number]>([
  ['tsp', ['tsp', 1]], ['tbsp', ['tsp', 3]], ['cup', ['tsp', 48]], ['oz', ['oz', 1]], ['lb', ['oz', 16]], ['g', ['g', 1]], ['kg', ['g', 1000]], ['ml', ['ml', 1]], ['l', ['ml', 1000]],
]);
const GRAMS_IN_OZ = 28.3495;

/** At home already: nobody buys these for a recipe (the server's prep guide leaves the same three out). "Tuna in water" is no water. */
export const AT_HOME: ReadonlySet<string> = new Set(['water', 'ice cubes', 'cooking spray']);

// ─── Reading: the server's reader (src/common/ingredient-line.ts), for lists that hold a recipe's lines whole ───────────────────
const NUMBER = /^(?:(\d{1,6})\s+)?(\d{1,6})\/(\d{1,6})(?=[\sa-z]|$)|^\d{1,6}(?:\.\d{1,6})?(?=[\sa-z]|$)/i;
// "1 to 2 cups", "1 cup plus 2 tbsp", "1 1/2-inch": an amount that goes on is none of its own.
const GOES_ON = /^\s*(?:[-+&\u2013\u2014]|(?:to|or|and|plus|x)\s)/i;
const NUMBER_GOES_ON = /^\s+(?:[!-'*-/:-@[-`{-~\u00A1-\u00BF\u2010-\u215E]|\d+\s*[/\u2044\u2215]|\d{3}(?!\d))/;
const GRAMS = /(?:^|\s)\(\d{1,6}(?:\.\d{1,6})? ?g\)/i;
const SIZE = /^(?:\d+ )?\d+(?:[./]\d+)?[\s-]?(?:oz|lb|kg|g|ml|l|inch)\b/i;
const SIZED_NAME = /^(.*\S), ((?:\d+ )?\d+(?:[./]\d+)?[\s-]?(?:oz|lb|kg|g|ml|l|inch))$/i;
/** An amount in words brings its own number: "6 oz", "½ cup", "About 12 chips". */
const IN_WORDS = /^(?:about )?[\d\u00BC-\u00BE\u2150-\u215E]/i;

function readAmount(text: string): { q: number; unit: string; said: string; rest: string } | null {
  const found = NUMBER.exec(text);
  if (!found) return null;
  const [digits, whole, top, bottom] = found;
  const q = top ? Number(whole ?? 0) + Number(top) / Number(bottom) : Number(digits);
  const after = text.slice(digits.length);
  if (!(q > 0 && Number.isFinite(q)) || NUMBER_GOES_ON.test(after)) return null;
  const word = /^\s*([a-z]+)\.?(?=[\s,(]|$)/i.exec(after);
  const unit = word ? SHORT.get(word[1].toLowerCase()) : undefined;
  if (!unit && after && !/^\s/.test(after)) return null; // "2x eggs"
  const said = word && unit ? digits + word[0] : digits;
  const rest = text.slice(said.length);
  return GOES_ON.test(rest) ? null : { q, unit: unit ?? '', said, rest: rest.replace(/^\s*of(?!\S)/i, '').trim() };
}

const sizeOf = (unit: string, words: string) => (unit === '' || PACKS.has(unit) ? SIZE.exec(words)?.[0] : undefined);

/** "1 1/2 cups onion (240 g), diced": the food and its amount. A line that cannot be read is one name, as it stands. */
export function readLine(raw: string): Food {
  const line = raw.trim();
  const read = readAmount(line);
  if (!read && !/^[a-z\u00C0-\u1FFF\u3040-\uD7FF]/i.test(line)) return { name: line, amount: null };
  const text = read ? read.rest : line;
  const grams = GRAMS.exec(text);
  const comma = text.indexOf(',');
  const end = grams ? grams.index : comma < 0 ? text.length : comma;
  const name = text.slice(0, end).trim();
  if (!read) return { name, amount: null };
  if (!name) return { name: line, amount: null };
  const size = sizeOf(read.unit, text.slice(end + (grams?.[0].length ?? 0)).replace(/^\s*,\s*/, ''));
  return { name, amount: { q: read.q, unit: read.unit, size, ...(MEASURES.has(read.unit) ? { said: read.said } : null) } };
}

/** The eighths and thirds that spoons and cups have. */
const PARTS: [number, string][] = [[0, ''], [1 / 8, '1/8'], [1 / 4, '1/4'], [1 / 3, '1/3'], [3 / 8, '3/8'], [1 / 2, '1/2'], [5 / 8, '5/8'], [2 / 3, '2/3'], [3 / 4, '3/4'], [7 / 8, '7/8'], [1, '']];
const partOf = (x: number, near: number) => PARTS.find(([part]) => Math.abs(part - (x - Math.floor(x))) < near);
/** The server keeps 1/3 as 0.33: a third again, so three of them are one. */
const exact = (q: number) => { const part = partOf(q, 0.006); return part ? Math.floor(q) + part[0] : q; };

/** A row that came from a recipe or a plan: a line kept whole, a line the server took apart, or a plan's amount in words. Only a
 *  recipe keeps lines whole: the food "7 grain bread" of a plan is a name. */
export function readRow({ name, quantity, unit }: { name: string; quantity: number; unit?: string | null }, ofRecipe = true): Food {
  const words = unit?.trim() ?? '';
  if (ofRecipe && quantity === 1 && !words) {
    const line = readLine(name);
    if (line.amount) return line;
  }
  if (quantity === 1 && IN_WORDS.test(words)) {
    const read = readAmount(words.replace(/\s*\([^)]*\)$/, ''));
    if (!read) return { name, amount: { q: 1, unit: '', said: words, loose: true } };
    const size = sizeOf(read.unit, read.rest);
    const plain = MEASURES.has(read.unit) || (!read.unit && read.rest && !size);
    return { name, amount: { q: read.q, unit: read.unit || (size ? '' : read.rest), size, ...(plain ? { said: words } : null) } };
  }
  const short = SHORT.get(words.toLowerCase()) ?? words;
  const sized = short === '' || PACKS.has(short) ? SIZED_NAME.exec(name) : null;
  const food = sized ? sized[1] : name;
  // The list keeps 1 for a line without an amount too.
  const none = quantity <= 0 || (short === '' && !sized && (groupOf(food) === 'Spices' || (quantity === 1 && !BY_THE_PIECE.has(food.trim().toLowerCase()))));
  return { name: food, amount: none ? null : { q: exact(quantity), unit: short, size: sized?.[2] } };
}

// ─── Saying ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const near = (x: number) => Math.abs(x - Math.round(x)) < 1e-4;
const plain = (x: number, places = 2) => String(Number(x.toFixed(places)));
function fraction(x: number): string {
  const up = x + 1e-6;
  const part = partOf(up, 1e-4);
  if (!part) return plain(x);
  return [Math.floor(up) + (part[0] === 1 ? 1 : 0) || '', part[1]].filter(Boolean).join(' ');
}

function spoons(tsp: number): string[] {
  if (tsp < 1e-6) return [];
  const tbsp = tsp / 3;
  if (tbsp < 1 - 1e-6) return [`${fraction(tsp)} tsp`];
  if (near(tbsp * 2)) return [`${fraction(tbsp)} tbsp`];
  const whole = Math.floor(tbsp);
  return [`${whole} tbsp`, `${fraction(tsp - whole * 3)} tsp`];
}
function volume(tsp: number): string[] {
  const cups = tsp / 48;
  if (cups < 1 / 4 - 1e-6) return spoons(tsp);
  const ways = [3 / 4, 2 / 3, 1 / 2, 1 / 3, 1 / 4, 0].map((part) => Math.floor(cups + 1e-6) + part).filter((cup) => cup > 0 && cup < cups + 1e-6)
    .map((cup) => [`${fraction(cup)} ${cup > 1 ? 'cups' : 'cup'}`, ...spoons(tsp - cup * 48)]);
  return ways.find((way) => way.length < 3) ?? ways[0];
}
function weight(oz: number, pounds: boolean): string[] {
  if ((oz >= 16 || pounds) && near(oz / 4)) return [`${fraction(oz / 16)} lb`];
  const lb = Math.floor(oz / 16);
  return [...(lb ? [`${lb} lb`] : []), `${fraction(oz - lb * 16)} oz`];
}
const metric = (q: number, small: string, big: string) => (q >= 1000 ? `${plain(q / 1000, 3)} ${big}` : `${plain(q, 1)} ${small}`);

function side(parts: string[]): string {
  if (parts.length === 2 && /^\d+$/.test(parts[0])) return `${parts[0]}, and ${parts[1]}`;
  return parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/** All amounts of one food in one line; null when none is known. */
export function sumWords(foods: Food[]): string | null {
  const amounts = foods.flatMap(({ amount }) => (amount ? [amount] : []));
  if (amounts.length === 0) return null;
  if (amounts.length === 1 && amounts[0].said) return amounts[0].said;
  const sum = { tsp: 0, oz: 0, g: 0, ml: 0 };
  const counted = new Map<string, Amount>();
  for (const a of amounts.filter(({ loose }) => !loose)) {
    const measure = MEASURES.get(a.unit);
    if (measure) { sum[measure[0]] += a.q * measure[1]; continue; }
    const key = `${a.unit}|${a.size?.toLowerCase() ?? ''}`;
    counted.set(key, { ...a, q: a.q + (counted.get(key)?.q ?? 0) });
  }
  const things = [...counted.values()].sort((a, b) => (a.unit !== b.unit ? (a.unit < b.unit ? -1 : 1) : (parseFloat(b.size ?? 'Infinity') || 0) - (parseFloat(a.size ?? 'Infinity') || 0) || 0))
    .map(({ q, unit, size }) => { const n = Math.ceil(q - 1e-6); return { unit, words: `${n}${unit ? ` ${n > 1 ? MANY.get(unit) ?? unit : unit}` : ''}${size ? ` (${size})` : ''}` }; });
  const heavy = sum.oz && sum.g ? [`about ${side(weight(Math.ceil(sum.oz + sum.g / GRAMS_IN_OZ - 0.05), false))}`]
    : sum.oz ? weight(sum.oz, amounts.every(({ unit }) => unit !== 'oz')) : sum.g ? [metric(sum.g, 'g', 'kg')] : [];
  const measured = [...heavy, ...volume(sum.tsp), ...(sum.ml ? [metric(sum.ml, 'ml', 'l')] : []), ...amounts.flatMap(({ loose, said }) => (loose && said ? [said] : []))];
  const beside = measured.length > 0 || things.some(({ unit }) => unit !== 'pinch');
  return side([...things.filter(({ unit }) => !beside || unit !== 'pinch').map(({ words }) => words), ...measured]);
}

/** The amount of a line a person typed, as typed: "2", "2 rolls", "3 cans"; one of a thing with no unit says nothing. */
export function typedWords(quantity: number, unit?: string | null): string | null {
  const words = unit?.trim();
  const n = plain(quantity);
  if (!words) return quantity === 1 ? null : n;
  if (quantity === 1 && IN_WORDS.test(words)) return words;
  return `${n} ${quantity > 1 ? MANY.get(words) ?? words : words}`;
}
