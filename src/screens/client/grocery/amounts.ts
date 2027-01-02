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
 *
 * A food of a coach's plan brings its amount in words (utils/log/mealFoods portionWords). One alone is said as it came. Added are
 * "1 can (330 ml)", "2 x 1 large (50g)" and "1/2 cup dry" with others of the same size and the same words; "1 scoop (30g)" is
 * counted, "3 x 1 scoop (30g)"; what holds a second number, "1 scoop, 30 g" or "2 eggs + 3 whites", stands beside the rest.
 *
 * SHOP-V1-M: on the one list the server has read each food and taken the client's portion of it. There a sum is what one buys
 * (toBuy): added first, rounded up once. Packs, pieces, ounces and grams to whole ones, pounds and cups to a quarter, spoons to a
 * half; under a tablespoon, or a pinch, the name stands alone. Grams are bought in pounds from 1 lb on.
 */
import { BY_THE_PIECE, groupOf, nameKey } from './shopGroups';

/** `said`: the words it came in, kept while it stands alone. `loose`: they cannot be added ("About 12 chips"). `one`: they can only be
 *  counted ("1 scoop (30g)"). `free`: the words behind the unit ("cooked"). `grams`: what the text says all of it weighs. */
interface Amount { q: number; unit: string; size?: string; said?: string; loose?: true; one?: string; free?: string; grams?: number }
export interface Food { name: string; amount: Amount | null }

/** The server's units (src/common/ingredient-unit.ts): the short word, the word for many, other ways to write it. */
const UNITS = ('cup cups;tbsp tbsp tbs tablespoon tablespoons;tsp tsp teaspoon teaspoons;lb lb lbs pound pounds;oz oz ounce ounces;g g gram grams;kg kg kilogram kilograms;'
  + 'ml ml milliliter milliliters millilitre millilitres;l l liter liters litre litres;piece pieces;clove cloves;can cans;slice slices;stalk stalks;bag bags;pouch pouches;'
  + 'packet packets;pinch pinches;block blocks;bunch bunches;container containers;package packages;sheet sheets;link links').split(';').map((words) => words.split(' '));
const SHORT = new Map(UNITS.flatMap((words) => words.map((word) => [word, words[0]] as const)));
const MANY = new Map(UNITS.map(([one, many]) => [one, many] as const));
const PACKS = new Set(['bag', 'block', 'can', 'container', 'package', 'packet', 'pouch']);
const MEASURES = new Map<string, ['tsp' | 'oz' | 'g' | 'ml', number]>([
  ['oz', ['oz', 1]], ['lb', ['oz', 16]], ['g', ['g', 1]], ['kg', ['g', 1000]], ['tsp', ['tsp', 1]], ['tbsp', ['tsp', 3]], ['cup', ['tsp', 48]], ['ml', ['ml', 1]], ['l', ['ml', 1000]],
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
/** The server keeps 1/3 as 0.33, and a food's own portion says 0.66: a third again, so three of them are one. */
const exact = (q: number) => { const part = partOf(q, 0.007); return part ? Math.floor(q) + part[0] : q; };

/** A second amount among the words: "1 scoop, 30 g", "1 large or two small". */
const SECOND = /[\d\u00BC-\u00BE\u2150-\u215E+&/]|\b(?:an?|one|two|three|four|five|six|seven|eight|nine|ten|half|dozen)\b/i;
const BRACKET = /^\([^()]*\)?$/;
const BY_SIZE = /^(?:extra )?(?:small|medium|large)$/i;
/** A plan's amount in words: "2 lb", "1 can (330 ml)", "2 x 1 large (50g)", "1/2 cup dry (40g)". */
function readPortion(said: string): Amount {
  const [, times = '1', one] = /^(?:(\d{1,4}(?:\.\d{1,2})?) x )?(.*)$/s.exec(said) ?? [];
  // "(28 g)", "(11.5 fl oz) (345 ml)"; the last one may be cut off, the list takes 50 letters.
  let head = one;
  for (let at = head.lastIndexOf('('); at >= 0 && BRACKET.test(head.slice(at)) && /\d/.test(head.slice(at)); at = head.lastIndexOf('(')) head = head.slice(0, at).trimEnd();
  const brackets = one.slice(head.length).trim();
  const read = readAmount(head);
  if (!read) return { q: 1, unit: '', said, loose: true };
  const q = Number(times) * exact(read.q);
  const { unit, rest } = read;
  const free = SECOND.test(rest) ? '' : rest;
  if (MEASURES.has(unit) && free === rest) return { q, unit, free, said };
  // The weight behind more than one may be the weight of all of them, unless it says "of" or "each".
  const each = read.q === 1 || / (?:of|each)\b/i.test(one);
  const size = unit === '' ? undefined : /^,? ?(.*?)(?: each)?$/i.exec(rest)?.[1];
  if (rest && !free) return each && !brackets && size && SIZE.exec(size)?.[0] === size ? { q, unit, size, said } : { q: 1, unit: '', said, loose: true };
  const counts = !free || (!unit && (BY_SIZE.test(free) || free === 'fl oz' || (read.q > 1 && !brackets)));
  return counts && (each || !brackets) ? { q, unit: unit || free, size: brackets.replace(/^\(|\)$/g, '') || undefined, said } : { q: Number(times), unit: '', one, said };
}

/** A row that came from a recipe or a plan: a line kept whole, a line the server took apart, or a plan's amount in words. Only a
 *  recipe keeps lines whole: the food "7 grain bread" of a plan is a name. */
export function readRow({ name, quantity, unit }: { name: string; quantity: number; unit?: string | null }, ofRecipe = true): Food {
  const words = unit?.trim() ?? '';
  if (ofRecipe && quantity === 1 && !words) {
    const line = readLine(name);
    if (line.amount) return line;
  }
  // The words of a plan's food are never a bare unit but for its grams: "a handful" is one, never "1 a handful".
  if (quantity === 1 && (IN_WORDS.test(words) || (!ofRecipe && words && !SHORT.has(words.toLowerCase())))) return { name, amount: readPortion(words) };
  const short = SHORT.get(words.toLowerCase()) ?? words;
  const sized = ofRecipe && (short === '' || PACKS.has(short)) ? SIZED_NAME.exec(name) : null;
  const food = sized ? sized[1] : name;
  // The list keeps 1 for a line without an amount too.
  const none = quantity <= 0 || (short === '' && !sized && (groupOf(food) === 'Spices' || (quantity === 1 && !(ofRecipe && BY_THE_PIECE.has(food.trim().toLowerCase())))));
  const q = exact(quantity);
  const kind = MEASURES.get(short)?.[0];
  return { name: food, amount: none ? null : { q, unit: short, size: sized?.[2], ...(kind ? { said: `${kind === 'g' || kind === 'ml' ? plain(quantity) : fraction(q)} ${many(short, q)}` } : null) } };
}

/** A food of the one list, in the server's parts. */
export function readItem({ name, quantity, unit, size, grams, words }: { name: string; quantity: number | null; unit: string; size: string | null; grams: number | null; words: string | null }): Food {
  if (words) return { name, amount: readPortion(words) };
  return { name, amount: quantity === null ? null : { q: quantity, unit, size: size ?? undefined, grams: grams ?? undefined } };
}

// ─── Saying ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const near = (x: number) => Math.abs(x - Math.round(x)) < 1e-4;
const plain = (x: number, places = 2) => String(Number(x.toFixed(places)));
const many = (unit: string, q: number) => (q > 1 ? MANY.get(unit) ?? unit : unit);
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

/** The server's parts are rounded to a millionth: a week of thirds is a little over one, and still one. */
const up = (q: number, step: number) => Math.ceil(q / step - 1e-4) * step;
/** 227 g is how half a pound is written in grams: whole ounces but for the rounding are whole ounces, every other weight stays exact. */
const ouncesIn = (g: number) => { const oz = Math.round(g / GRAMS_IN_OZ); return Math.abs(oz * GRAMS_IN_OZ - g) < 0.5 ? oz : g / GRAMS_IN_OZ; };
/** What one buys of a food in spoons and cups: in cups from 1/4 cup on where a line said cups, else from 1/2 cup on. */
function volumeToBuy(tsp: number, cups: boolean): string[] {
  if (tsp < 3 - 1e-4) return [];
  const cup = up(tsp / 48, 1 / 4);
  return [tsp >= (cups ? 12 : 24) - 1e-4 ? `${fraction(cup)} ${cup > 1 ? 'cups' : 'cup'}` : `${fraction(up(tsp / 3, 1 / 2))} tbsp`];
}

function side(parts: string[]): string {
  if (parts.length === 2 && /^\d+$/.test(parts[0])) return `${parts[0]}, and ${parts[1]}`;
  return parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
/** Spoons, cups, weights and litres of one food, added. */
function measureWords(amounts: Amount[], buying: boolean): string[] {
  const sum = { tsp: 0, oz: 0, g: 0, ml: 0 };
  let pounds = 0; // of what is given in grams
  for (const { q, unit } of amounts) {
    const [kind, size] = MEASURES.get(unit) ?? ['g', 0];
    sum[kind] += q * size;
    if (kind === 'g') pounds += ouncesIn(q * size) / 16;
  }
  const heavy = sum.oz && sum.g ? [`about ${side(weight(Math.ceil(sum.oz + sum.g / GRAMS_IN_OZ - 0.05), false))}`]
    : sum.oz && buying ? [amounts.some(({ unit }) => unit === 'lb') ? `${fraction(up(sum.oz / 16, 1 / 4))} lb` : `${up(sum.oz, 1)} oz`]
    : sum.oz ? weight(sum.oz, amounts.every(({ unit }) => unit !== 'oz'))
    : buying && pounds >= 1 ? [`${fraction(up(pounds, 1 / 4))} lb`]
    : sum.g ? [metric(buying ? up(sum.g, 1) : sum.g, 'g', 'kg')] : [];
  return [...heavy, ...(buying ? volumeToBuy(sum.tsp, amounts.some(({ unit }) => unit === 'cup')) : volume(sum.tsp)), ...(sum.ml ? [metric(buying ? up(sum.ml, 1) : sum.ml, 'ml', 'l')] : [])];
}

/** All amounts of one food in one line; null when none is known. */
export function sumWords(foods: Food[], buying = false): string | null {
  const amounts = foods.flatMap(({ amount }) => (amount && !(buying && amount.unit === 'pinch') ? [amount] : []));
  if (amounts.length === 0) return null;
  if (amounts.length === 1 && amounts[0].said) return amounts[0].said;
  const measures = new Map<string, Amount[]>();
  const counted = new Map<string, Amount>();
  for (const a of amounts.filter(({ loose }) => !loose)) {
    const { q, unit, size = '', free = '', one = '' } = a;
    const kind = MEASURES.get(unit)?.[0];
    const key = kind ? `${free}|${kind === 'g' ? 'oz' : kind}` : `${one}|${unit}|${size.toLowerCase()}`;
    if (kind) measures.set(key, [...(measures.get(key) ?? []), a]);
    else counted.set(key, { ...a, q: q + (counted.get(key)?.q ?? 0) });
  }
  const things = [...counted.values()].sort((a, b) => order(a.one ?? '', b.one ?? '') || order(a.unit, b.unit) || (parseFloat(b.size ?? 'Infinity') || 0) - (parseFloat(a.size ?? 'Infinity') || 0) || 0)
    .map(({ q, unit, size, one }) => {
      if (one) return { unit, words: q === 1 ? one : `${plain(q)} x ${one}` };
      const n = !unit || MANY.has(unit) || BY_SIZE.test(unit) ? up(q, 1) : Number(plain(q)); // "2.5 fl oz" is not sold whole
      return { unit, words: `${n}${unit ? ` ${many(unit, n)}` : ''}${size ? ` (${size})` : ''}` };
    });
  const kinds = [...MEASURES.keys()];
  // Only a sum may change the unit: one line of its kind keeps its words, "6 tbsp".
  const measured = [...measures.values()].sort(([a], [b]) => order(a.free ?? '', b.free ?? '') || kinds.indexOf(a.unit) - kinds.indexOf(b.unit))
    .flatMap((its) => { const [{ said, free }] = its; return its.length === 1 && said ? [said] : free ? [`${side(measureWords(its, buying))}${free[0] === ',' ? '' : ' '}${free}`] : measureWords(its, buying); });
  const loose = amounts.flatMap((a) => (a.loose && a.said ? [a.said] : [])).sort(order);
  const beside = measured.length + loose.length > 0 || things.some(({ unit }) => unit !== 'pinch');
  return side([...things.filter(({ unit }) => !beside || unit !== 'pinch').map(({ words }) => words), ...measured, ...loose]) || null;
}

/** Fresh food is bought by the piece: what one weighs in the recipes themselves, "1 zucchini (196 g), medium", and its word for many. */
const PIECE = new Map<string, [grams: number, many: string]>([['onion', [150, 'onions']], ['bell pepper', [150, 'bell peppers']], ['tomato', [123, 'tomatoes']], ['zucchini', [196, 'zucchini']],
  ['yellow squash', [196, 'yellow squash']], ['cucumber', [200, 'cucumbers']], ['carrot', [61, 'carrots']], ['potato', [198, 'potatoes']]]);
const RANK = ['lb', 'oz', 'cup', 'tbsp', 'tsp'];
/** "eggs" beside "egg", whichever came first. */
export const longest = (foods: Food[]) => foods.map(({ name }) => name).reduce((a, b) => (b.length > a.length ? b : a));
/** One food of the one list, by all that ask for it: its name, and how much of it to buy. */
export function toBuy(foods: Food[]): { name: string; amount: string | null } {
  const name = longest(foods);
  const amounts = foods.flatMap(({ amount }) => (amount && amount.unit !== 'pinch' ? [amount] : []));
  const grams = amounts.reduce((sum, a) => (a.grams ? sum + a.grams : NaN), 0);
  const piece = PIECE.get(nameKey(name));
  if (piece && grams) {
    const n = up(grams / piece[0], 1);
    return { name: n > 1 ? piece[1] : nameKey(name), amount: String(n) };
  }
  // Cups of one dish and ounces of another are said in one of the two, by the weight that each line gives.
  const [first] = [...amounts].sort((a, b) => RANK.indexOf(a.unit) - RANK.indexOf(b.unit));
  const mixed = new Set(amounts.map(({ unit, size }) => `${MEASURES.get(unit)?.[0] ?? unit}|${size ?? ''}`)).size > 1 && new Set(amounts.map(({ size }) => size)).size === 1;
  const one = mixed && grams && first.grams ? [{ name, amount: { ...first, q: (first.q * grams) / first.grams } }] : foods;
  return { name, amount: sumWords(one, true) };
}

/** The amount of a line a person typed, as typed: "2", "2 rolls", "3 cans"; one of a thing with no unit says nothing. */
export function typedWords(quantity: number, unit?: string | null): string | null {
  const words = unit?.trim();
  const n = plain(quantity);
  if (quantity <= 0 || (!words && quantity === 1)) return null;
  if (!words) return n;
  if (quantity === 1 && IN_WORDS.test(words)) return words;
  return `${n} ${many(words, quantity)}`;
}
