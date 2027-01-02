/**
 * RECIPES-M: the plain functions under the Recipes page, its row and the count in the Kitchen: the chips, the search, the
 * client's diet and the parts of the list. A recipe of the app's own library has a `library_key` and nobody as its author;
 * every other one was written by a person. Every key is read as optional: an older server sends no library.
 */
import type { MealType } from '../types';
import type { CurrentUser } from '../hooks/useCurrentUser';
import { restrictionNames } from './foodRestrictions';
import { resolveProfileFields } from './profileCompletion';
import { allergenName, isListWhole, listedAllergens, listWords, type RecipeAllergenFields } from './recipeAllergens';

export interface LibraryRecipe extends RecipeAllergenFields {
  id: string;
  title: string;
  library_key?: string | null;
  created_by_id?: string | null;
  tags?: string[] | null;
  ingredients?: string[] | null;
  prep_time_min?: number | null;
  cook_time_min?: number | null;
  servings?: number | null;
  calories?: number | null;
  protein?: number | null;
  carbs?: number | null;
  fat?: number | null;
  image_url?: string | null;
  /** The part of `allergens` that a brand may add; the rest is in the recipe itself. */
  allergens_may_contain?: string[] | null;
}
type Profile = CurrentUser['profile'];

/** Read once for a recipe, not again for each letter that is typed: a few hundred recipes on a phone. */
function once<R extends object | string>(read: (recipe: LibraryRecipe) => R): (recipe: LibraryRecipe) => R {
  const known = new WeakMap<LibraryRecipe, R>();
  return (recipe) => {
    const before = known.get(recipe);
    if (before !== undefined) return before;
    const now = read(recipe);
    known.set(recipe, now);
    return now;
  };
}
/** A coach writes tags as they like: "High Protein" is "high-protein". */
const fold = (tag: unknown) => String(tag).trim().toLowerCase().replace(/[\s_]+/g, '-');
const tagsOf = once((recipe) => (recipe.tags ?? []).map(fold));
const hasTag = (recipe: LibraryRecipe, tag: string) => tagsOf(recipe).includes(tag);
const isApps = (recipe: LibraryRecipe) => !!recipe.library_key;
const minutesOf = ({ prep_time_min: prep, cook_time_min: cook }: LibraryRecipe) =>
  typeof prep === 'number' && typeof cook === 'number' && Number.isFinite(prep + cook) ? prep + cook : null;

/** "45 min", from 90 minutes "3 hr 15 min"; "Overnight" for one that stands for hours first; '' without the numbers. */
export function recipeTime(recipe: LibraryRecipe): string {
  if (hasTag(recipe, 'overnight')) return 'Overnight';
  const all = minutesOf(recipe);
  if (all === null) return '';
  if (all < 90) return `${all} min`;
  return [`${Math.floor(all / 60)} hr`, all % 60 ? `${all % 60} min` : ''].filter(Boolean).join(' ');
}

/** The sign on the tile of a recipe without a photo. */
export function recipeIcon(recipe: LibraryRecipe): string {
  if (hasTag(recipe, 'breakfast')) return 'cafe-outline';
  if (hasTag(recipe, 'snack')) return 'nutrition-outline';
  const inIt = (recipe.allergens ?? []).filter((code) => !(recipe.allergens_may_contain ?? []).includes(code));
  const fish = inIt.includes('fish') || inIt.includes('shellfish');
  return fish && hasTag(recipe, 'pescatarian') ? 'fish-outline' : 'restaurant-outline';
}

// The chips and the search

export const ALL = 'All';
export const SAVED = 'Saved';
export const CHIPS: readonly { label: string; tag?: string }[] = [
  { label: ALL }, { label: SAVED }, // not tags: everything, and GET /recipes/saved
  { label: 'Breakfast', tag: 'breakfast' }, { label: 'Lunch', tag: 'lunch' }, { label: 'Dinner', tag: 'dinner' }, { label: 'Snacks', tag: 'snack' },
  { label: 'High protein', tag: 'high-protein' }, { label: 'Low carb', tag: 'low-carb' }, { label: 'Quick', tag: 'quick' }, { label: 'Cook ahead', tag: 'meal-prep' },
  { label: 'Vegetarian', tag: 'vegetarian' }, { label: 'Vegan', tag: 'vegan' }, { label: 'No dairy listed', tag: 'dairy-free' }, { label: 'No gluten listed', tag: 'gluten-free' },
];

export function withChip<T extends LibraryRecipe>(recipes: T[], label: string): T[] {
  const tag = CHIPS.find((chip) => chip.label === label)?.tag;
  return tag ? recipes.filter((recipe) => bears(recipe, tag)) : recipes;
}

/** The same food under another name on the list of nine. */
const LISTED_AS: Record<string, string> = { milk: 'dairy', wheat: 'gluten' };
/** Its own list names the food, or says that a brand may add it: "fish" also where the list says shellfish. */
const lists = (recipe: LibraryRecipe, food: string) => answers(listOf(recipe), askedWord(LISTED_AS[food] ?? food)) > 0;
const listOf = once((recipe) => wordsOf(listedAllergens(recipe).join(' ')));
const foodWords = once((recipe) => [...new Set(wordsOf([recipe.title, ...(recipe.ingredients ?? [])].join(' ')))]);
/**
 * The tag; and where the tag says that one of the nine is not in it, the recipe's own list too: it must be whole and not name the
 * food. A list that says nothing never counts as a list without it.
 */
function bears(recipe: LibraryRecipe, tag: string): boolean {
  const foods = tag.endsWith('-free') ? wordsOf(tag).filter((word) => ONE_OF_NINE.test(word)) : []; // "tree-nut-free" and "dairy/egg free" too
  return hasTag(recipe, tag) && (foods.length === 0 || (isListWhole(recipe) && !foods.some((food) => lists(recipe, food))));
}
/**
 * A dish for "no eggs". The library has a tag for no dairy and no gluten alone; for the rest of the nine the recipe's own list decides, whole
 * and without the food, a brand's "may contain" counted in, and no word of its name or ingredients may be the food either: a person can
 * forget one on the list. The app's own recipes are marked where pork or beef is in them.
 */
function goesWithout(recipe: LibraryRecipe, food: string): boolean {
  const listed = LISTED_AS[food] ?? food;
  if (bears(recipe, `${food}-free`) || bears(recipe, `${listed}-free`)) return true;
  if (ONE_OF_NINE.test(food)) {
    if (/^(?:dairy|gluten)$/.test(listed) || !isListWhole(recipe) || lists(recipe, food)) return false;
    const one = food.replace(/s$/, ''), asked = askedWord(one), own = new RegExp(`^(?:${OWN_NAMES[one] ?? food})s?$`);
    return !foodWords(recipe).some((word) => (answer(word, asked) > 0 && !/^(?:nutmeg|nutritional|eggplants?)$/.test(word)) || own.test(word)); // "eggwhites" is egg
  }
  return /^(?:pork|beef)$/.test(food) && isApps(recipe) && !hasTag(recipe, `has-${food}`);
}

/** The iPhone's keyboard types a curly apostrophe. */
const plain = (text: string) => text.toLowerCase().replace(/[\u2018\u2019]/g, "'");
/** Whole words alone: "No-Bake Bites" is no, bake, bites, and "Shepherd's" is found without its apostrophe. */
const wordsOf = (text: string) => plain(text).replace(/'/g, '').match(/[\p{L}\p{N}]+/gu) ?? [];
const spaced = (text: string) => ` ${wordsOf(text).join(' ')} `;

/** One of a thing and many of it are one word, whichever was typed: "egg" and "eggs", "potato" and "potatoes", "berry" and "berries", "loaf" and "loaves". */
const oneAndMany = (word: string) => [word, `${word}s`, `${word}es`, word.replace(/y$/, 'ies'), word.replace(/fe?$/, 'ves'),
  word.replace(/s$/, ''), word.replace(/es$/, ''), word.replace(/ies$/, 'y'), word.replace(/ves$/, 'f')];
/** The times a search asks for; a longer one is asked for in hours. */
const MOST_MINUTES = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 90];
const SEAFOOD = ['seafood', 'fish', 'salmon', 'tuna', 'cod', 'tilapia', 'shrimp', 'crab'];
/** One dish, spelled in four ways. */
const KEBABS = ['kebab', 'kebob', 'kabob', 'kabab'].flatMap((word) => [word, `${word}s`]);
interface Asked { typed: string; forms: string[]; known: Map<string, number> }
const asking = (typed: string, forms: string[]): Asked => ({ typed, forms, known: new Map() });
const ASKED = new Map<string, Asked>();
/** The words of the last searches are kept with their answers: the next letter changes one of them alone. */
function askedWord(word: string): Asked {
  const before = ASKED.get(word);
  if (before) return before;
  if (ASKED.size > 40) ASKED.clear();
  const minutes = Number(/^MAX(\d+)M$/.exec(word)?.[1]); // "12 min" is no more than 10, or a dish called so
  const asked = asking(word, minutes ? [word, `MAX${MOST_MINUTES.filter((most) => most <= minutes).at(-1) ?? 0}M`] : word === 'seafood' ? SEAFOOD : KEBABS.includes(word) ? KEBABS : word === 'brunch' ? [word, 'breakfast'] : oneAndMany(word));
  ASKED.set(word, asked);
  return asked;
}

/**
 * How a word of a dish answers a typed one: 4 it is the word as it was typed; 3 its other form; 2 it begins so, "chick" and "sandwiche"
 * while they are typed; 1 it ends so, "blueberries" for "berry" and "lowfat" for "fat"; 0 not at all: "oats" is not in "boats", nor "egg" in "veggie".
 */
function answer(word: string, asked: Asked): number {
  let how = asked.known.get(word);
  if (how === undefined) asked.known.set(word, how = compare(word, asked));
  return how;
}
function compare(word: string, { typed, forms }: Asked): number {
  if (word === typed) return 4;
  if (forms.includes(word)) return 3;
  if (`${word}es`.startsWith(typed)) return 2;
  return forms.some((form) => form.length > 2 && word.length > form.length + 2 && word.endsWith(form)) ? 1 : 0;
}
function answers(words: string[], asked: Asked): number {
  let best = 0;
  for (const word of words) best = Math.max(best, answer(word, asked));
  return best;
}

const isIn = (recipe: LibraryRecipe, asked: Asked): boolean => allWords(recipe).some((word) => answer(word, asked) > 0);

/** Behind the same first letter one letter too many, too few or another, or two that changed places. */
function isSlip(typed: string, word: string): boolean {
  let from = 0;
  while (from < typed.length && typed[from] === word[from]) from += 1;
  let a = typed.slice(from), b = word.slice(from);
  while (a && a.at(-1) === b.at(-1)) { a = a.slice(0, -1); b = b.slice(0, -1); }
  return from > 0 && (Math.max(a.length, b.length) === 1 || (a.length === 2 && b.length === 2 && a[0] === b[1] && a[1] === b[0]));
}
/** "brocolli" and "cinammon": without its doubled letters a word is the other one; "blubery" lacks one more. "pulled" is not "peeled". */
const single = (word: string) => word.replace(/(\p{L})\1+/gu, '$1');
const isNear = (typed: string, word: string, long: boolean) => typed[0] === word[0] && (isSlip(typed, word) || single(typed) === single(word)
  || (long && single(typed).length < single(word).length && isSlip(single(typed), single(word))));
/** Of five letters: one doubled too much, "tunna", or one vowel for another, "steek". "pears" is not "peas". */
const isShortSlip = (typed: string, word: string) => typed.length === 5 && typed[0] === word[0]
  && (single(typed) === single(word) || (typed.length === word.length && isSlip(typed, word) && typed.replace(/[aeiou]/g, '') === word.replace(/[aeiou]/g, '')));
/**
 * What a typed word asks for, given all the words of the dishes: itself, or where no dish answers it the word that it is one slip away
 * from, "chiken" and "protien". A short one is more often another food ("pears" is not "peas"): from six letters on, with five only
 * where a letter is missing ("omlet") or as isShortSlip says. It is never read as one of the nine foods or as "without" or "free": "non penuts" and "wihout nuts" ask
 * for a dish without. null: nothing is near.
 */
function readAs({ typed }: Asked, words: string[]): Asked | null {
  const meant = /^MAX/.test(typed) ? [] : words.filter((word) => !NOT_CLEAR.test(word) && !ONE_OF_NINE.test(word)
    && [typed, `${typed}s`, typed.replace(/s$/, '')].some((form) => (typed.length > 5 || (typed.length === 5 && word.length > form.length)) && isNear(form, word, typed.length > 6) || isShortSlip(typed, word)));
  return meant.length > 0 ? asking(meant[0], meant.flatMap(oneAndMany)) : null;
}

/** One line of a recipe. */
interface Line { text: string; words: string[] }
const lineOf = (line: string): Line => ({ text: plain(line).replace(/'/g, ''), words: wordsOf(line) });
/**
 * A food itself is the last word of a name, and more than a seasoning of it. In "1 tbsp olive oil" and "red pepper flakes" that is the
 * oil and the flakes, never the olive or the pepper; in "1/4 tsp black pepper" it is none.
 */
function isFood({ text, words }: Line, at: number): boolean {
  if (words.some((word) => /^(?:tsp|teaspoons?|pinch|dash)$/.test(word))) return false;
  const [word] = [...text.matchAll(/[\p{L}\p{N}]+/gu)].slice(at);
  return /^\s*(?:$|[^\s\p{L}\p{N}-]|(?:and|or|with|in)\b)/u.test(text.slice(word.index + word[0].length));
}
/** How a line answers a typed word: the food itself before what is made of it, each as it was typed before its other form; for "nut" walnuts before nutritional yeast. */
function placeIn(line: Line, asked: Asked): number {
  let best = 0;
  for (let i = 0; i < line.words.length; i += 1) {
    const how = answer(line.words[i], asked);
    if (how > 0) best = Math.max(best, how === 1 ? 2.5 : how > 2 && isFood(line, i) ? how + 2 : how);
  }
  return best;
}

/**
 * A food to stay away from is one ask: "egg free", "no eggs", "without eggs", "free of eggs". So is a list of them, "egg and
 * milk free", "no dairy, almonds", also where an allergen's name stands beside another with nothing between: "egg dairy free".
 */
const AND = '(?:and|or|nor|&|\\+|,|DASH)'; // the last is a dash that stands alone
const NINE = '(?:tree|nuts?|peanuts?|dairy|milk|eggs?|fish|shellfish|soy|sesame|gluten|wheat)';
const ALLERGEN = `(?:${NINE}(?= |$))`;
const ONE_OF_NINE = new RegExp(`^${NINE}$`);
const FREE = '(?:fre+|less)'; // "fre" is "free" while it is typed
const NO = '(?:no|not|without|sans)';
const FOOD = `(?!(?:${NO}|${FREE}|${AND})(?= |$))\\S+`;
// "no dairy, almonds" asks both away; a meal behind the comma is wanted: "no dairy, dinner".
const MEAL = `(?:${[...new Set(CHIPS.flatMap(({ label, tag }) => (tag && !tag.endsWith('-free') ? wordsOf(label) : [])))].join('|')})`;
const AFTER = `(?:${NO}|free of|free from|(?:non|low|cut|${FREE})(?= ${ALLERGEN})) (${FOOD}(?:(?: ${AND})+ (?!${MEAL}(?= |$))${FOOD}(?! ${FREE}(?= |$))| ${ALLERGEN})*)`;
const BEFORE = `((?:${FOOD} (?:and|or|nor|&|\\+) |${ALLERGEN} (?:(?:,|DASH) )?)*${FOOD}) ${FREE}(?! (?:of|from)(?= |$))`;
const AWAY = new RegExp(`(?:^| )(${AFTER}|${BEFORE})(?= |$)`, 'g');
const JOINS = new RegExp(`^${AND}$`);

/**
 * The one rule under every ask to stay away: a food of the nine that is named beside it, also by its own name, is asked away too, and then
 * nothing is shown. Wanted it is only in a clear shape: right behind "x free" ("dairy free salmon", "gluten free mac and cheese"), or
 * before a "no" ("salmon, no dairy", "eggs without dairy"). An ask that is not understood shows nothing at all.
 */
const OWN_NAMES: Record<string, string> = {
  nut: 'almond|walnut|pecan|cashew|pistachio|hazelnut|macadamia|pesto|nutella|peanutbutter', fish: 'seafood|salmon|tuna|cod|tilapia|trout|sardine|anchovy|anchovie|halibut|fishcake', shellfish: 'shrimp|prawn|crab|lobster|scallop|clam|mussel|oyster|squid',
  dairy: 'cheese|butter|cream|yogurt|yoghurt|cheddar|feta|mozzarella|parmesan|ricotta', soy: 'tofu|edamame|miso|tempeh|soybean|soya|soymilk', sesame: 'tahini', gluten: 'flour', egg: 'mayo|mayonnaise|omelett?e?|aioli|eggwhite',
};
const FOOD_NAME = `(?:${NINE}|(?:${Object.values(OWN_NAMES).join('|')})s?)`;
const NAMED = new RegExp(`^${FOOD_NAME}$`);
const MILKS = new RegExp(`^(?:dairy|milk|(?:${OWN_NAMES.dairy})s?)$`); // "skim milk"; "skim eggs" may be "skip"
const NOT_CLEAR = /^(?:no|not|without|sans|fre+|x|minus|avoid\w*|except|exclud\w*|skip|never|cant|cannot|dont|allerg\w*|intoleran\w*|sin)$/;
const MISTYPED_NO = /^(?:\p{L}|on|ex|cut) |(?: fe| f r.*)$/u; // "n nuts", "on nuts", "nuts fe": beside one of the foods
/** "low", "zero" and the like are about these; before any other word they are not clear either. */
const MEASURED = ['fat', 'carb', 'sugar', 'salt', 'sodium', 'calorie', 'protein'];
const ASKS_LESS = /^(?:non|0|zero|low|less|reduced)$/;
const isMeasure = (word: string, next = '') => (/^(?:low|less|reduced)$/.test(word) && next === '') || (next !== '' && MEASURED.some((one) => one.startsWith(next) || next.startsWith(one)));
const NO_X = 'NO', X_FREE = 'FREE'; // they stand where an ask stood; what is typed is read in small letters
const isAsk = (word: string) => word === NO_X || word === X_FREE;
const parts = (word: string) => /^(?:,|DASH|n?or)$/.test(word);
function isWanted(text: string[], at: number): boolean {
  let from = at - 1;
  while (from >= 0 && !isAsk(text[from]) && !parts(text[from])) from -= 1;
  if (from >= 0) return text[from] === X_FREE && !JOINS.test(text[from + 1]);
  const next = text.findIndex((word, i) => i > at && (isAsk(word) || parts(word)));
  return text[/^(?:,|DASH)$/.test(text[next]) ? next + 1 : next] === NO_X && !JOINS.test(text[next - 1]);
}

const DASH = '[-\u2010-\u2015\u2212]';
/** A dash stuck to the front of a word asks it away, "-eggs", also behind a sign and before one: "dinner (-eggs)", "dinner -(eggs)". "0%-fat" is none. */
const BEHIND = '(^|[^\\p{L}\\p{N}%!\\-\u2010-\u2015\u2212])', SIGNS = '[^\\p{L}\\p{N}\\s\\-\u2010-\u2015\u2212]*';
const STUCK = new RegExp(`${BEHIND}${DASH}+${SIGNS}\\p{L}`, 'u');
/** What the marks in a search mean, one after the other. */
const MARKS = ([
  [/[\p{Cf}\uFE0E\uFE0F\u20E3]/gu, ''], [/(\p{L})'(?=\p{L})/gu, '$1'], // nothing to see; "shepherd's"
  [/(^|[^\p{L}\p{N}])w(?:[^\p{L}\p{N}]{1,3}o(?:ut)?(?![\p{L}\p{N}])|o(?=\s+\S))/gu, '$1without'], // "w/o", "wo"
  [/(^|[^\p{L}\p{N}])w\//gu, '$1w '], // "w/ eggs"
  [new RegExp(`${BEHIND}(?:${DASH}+|!)(?=${SIGNS}\\p{L}|\\s+${SIGNS}${FOOD_NAME}(?!\\s*${DASH}?\\s*${FREE}(?!\\p{L})))(?!${SIGNS}(?:free|less))`, 'gu'), '$1no '], // "-nuts"; "dinner - dairy free" is one ask
  [new RegExp(`(^|\\s)${DASH}+(?=\\s|$)`, 'g'), ' DASH '], [new RegExp(`([\\p{L}\\p{N}])${DASH}(?=[\\p{L}\\p{N}])`, 'gu'), '$1 '],
  [new RegExp(`[/|\\\\\u2044]\\s*(?=${FREE}(?![\\p{L}\\p{N}]))`, 'gu'), ' '], [/[/|\\\u2044]/g, ' or '], // "dairy/free", "dairy/walnuts"
  [new RegExp(`(?:[\\n\\r,;:.!?\u00bf\u00a1()\\[\\]{}'"\u201c-\u201e\u00ab\u00bb*_#%\u2022\u00b7\u3001\u3002]|${DASH})+`, 'g'), ' , '],
] as const);
const GLUED = new RegExp(`(^| )(${NINE})(free|less)(?= |$)`, 'g');
const HALF = new RegExp(`(^| )(${NINE}) fr?$`); // on the way to "nut free"
/** Marks that say nothing: a second one, one between an ask and its meaning ("dairy - free", "no: dairy"). */
const IDLE = ([
  [new RegExp(`(?: ${AND})+( (?:and|or|nor|&|\\+))(?= )`, 'g'), '$1'], [new RegExp(` (?:,|DASH)(?: (?:,|DASH))* (?=${FREE}(?: (?!of |from )|$))`, 'g'), ' '],
  [new RegExp(`(^| )(${NO}|non|free of|free from)(?: ${AND})+(?= )`, 'g'), '$1$2'], [GLUED, '$1$2 $3'], [HALF, '$1$2 free'],
] as const);

/** "30 minute meals", "dinner in 30min", "less than 30 minuts", "30 minutes or less", "30 minutes max", "half an hour", "2 hours"; "5 mint leaves" are no time. */
const WITHIN = '(?:(?:ready|in|under|within|up to|at most|max(?:imum)?|(?:less|no more|not more|no longer) than) )*', OR_LESS = '(?: (?:or (?:less|under)|max(?:imum)?|tops|at most))?';
const TIMES = ([
  [/\bhalf (?:an )?h(?:ou)?r(?= |$)/g, '30 min'], [/\b(?:1|one|an) h(?:ou)?rs?(?! (?:(?:and|,) )*\d)(?= |$)/g, '60 min'],
  [/(^| )1 (?:, 5|1 or 2) h(?:ou)?rs?(?= |$)/g, '$190 min'], [/(\d) (?:, \d+|1 or 2) (?=h(?:ou)?rs?(?: |$))/g, '$1 '], // "1.5 hours"
  [new RegExp(`(^| )${WITHIN}(\\d+) ?(?:minu?|m[inute]{4,8})s?${OR_LESS}(?= |$)`, 'g'), '$1MAX$2M'],
  [/(^| )two (?=h(?:ou)?rs?(?: |$))/g, '$12 '], [new RegExp(`(^| )${WITHIN}([2-8]) ?h(?:ou)?rs?${OR_LESS}(?! (?:(?:and|,) )*\\d)(?= |$)`, 'g'), '$1MAX$2H'],
] as const);
/** What was typed, in the words that the recipes are written in, one after the other. */
const REWRITTEN = ([
  [/(^| )lactos[ea]? intoleran(?:t|ce)(?= |$)/g, '$1dairy free'], [/(\S )lactos[ea]?(?= |$)|(^| )lactos[ea]?(?= \S)/g, '$1$2dairy'], // a dish without milk has no lactose
  // "dinner for two", "tacos for 4 people"; "for 2 minutes" is a time
  [/(\S) for (?:the |a |my )?(?:\d+(?! ?(?:m|h))|one|two|three|four|five|six|family|kids|guests|crowd)(?: (?:people|persons?))?(?= |$)/g, '$1'],
  [/(^| )seafood fr?$/g, '$1seafood free'],
  // "chicken on rice"; beside one of the nine foods "on" stays a mistyped "no"
  [/(\S) over (?=rice(?: |$))/g, '$1 '], [new RegExp(`(^| )(?!${FOOD_NAME} )(\\p{L}{4,}) on (?=rice$)`, 'gu'), '$1$2 '],
  [new RegExp(`(^| )[nw] o(${NINE})(?= |$)`, 'g'), '$1no $2'], // "n onuts", "w/ onuts"
  // "mac n cheese", "nut n dairy free"; before one of the nine alone it stays: "n nuts" is a mistyped "no nuts"
  [new RegExp(`(\\S )n(?= (?!${NINE}(?: |$)))`, 'g'), '$1and'], [new RegExp(`(${NINE} )n(?= ${NINE}(?: |$))`, 'g'), '$1and'],
  [/(\S )w(?:ith)? (?=\S)/g, '$1'], // "rice w/ eggs"
  [/(^| )(?:low|non) (?=fat (?:plain |greek )*(?:milk|yogh?urt|cheese|cheddar|cream|cottage)(?: |$))/g, '$1'], // a pack says "lowfat", "nonfat", "reduced-fat"
  [/(^| )omelettes?(?= |$)/g, '$1omelet'], [/(^| )scrambled(?= |$)/g, '$1scramble'], [/(^| )crock(?: ?p(?:o|ots?)?)?(?= |$)/g, '$1slow cooker'],
  [/(^| )bbq(?= |$)/g, '$1barbecue'], [/(^| )stirfry(?= |$)/g, '$1stir fry'], [/(^| )(tomat|potat)os(?= |$)/g, '$1$2oes'],
  [/(^| )curry(?= |$)/g, '$1curr'], // "Curried Chicken Salad" too
  [/(^| )brussels? ?sprout/g, '$1brussels sprout'], [/(^| )(meat ?)lofe(?=s? |s?$)/g, '$1$2loaf'], [/(^| )[ck]as+adil+a(?=s? |s?$)/g, '$1quesadilla'],
  ...TIMES, [/ to go(?= |$)/g, ' togo'], [/(^| )for (?:the )?(?=(?:tonight|today|tomorrow|work|week|\S+day)\S*(?: |$))/g, '$1'],
] as const);

/**
 * What was typed as words with one space between. A mark between two foods makes a list of them. "nutfree" is two words. A picture or
 * any other sign stays a word of its own: it is in no recipe, so what is not understood finds nothing.
 */
function marked(typed: string): string {
  const text = MARKS.reduce((so, [mark, means]) => so.replace(mark, means), plain(typed.replace(/[`\u00b4]/g, "'").normalize('NFKC')));
  return (text.match(/[\p{L}\p{N}]+|\S/gu) ?? []).join(' ');
}
const NAMES = 'tree nut nuts peanut peanuts dairy milk egg eggs fish shellfish soy sesame gluten wheat'.split(' ');
const REFUSES = new RegExp(`(?:^| )(?:${NO}|${FREE})(?= |$)`);
/** Beside a "no" or a "free" one of the nine foods is read through a slip: "glutin free", "no diary". Not "three", nor a word that a dish without the food holds. */
const ITSELF = /^(?:daily|daisy|eggos|glutes?|(?:milk|fish|wheat)y)$/;
function slipOfNine(word: string, recipes: LibraryRecipe[]): string {
  const food = word.length > 4 && !NAMES.includes(word) && !ITSELF.test(word) && NAMES.find((name) => name !== 'tree' && isSlip(word, name));
  return food && !recipes.some((recipe) => allWords(recipe).includes(word) && !lists(recipe, food)) ? food : word;
}
const askOf = (search: string, recipes: LibraryRecipe[]): string => {
  const text = REWRITTEN.reduce((so, [mark, means]) => so.replace(mark, means), marked(search));
  return IDLE.reduce((so, [mark, means]) => so.replace(mark, means), REFUSES.test(text) ? text.split(' ').map((word) => (word === 'seafood' ? 'fish shellfish' : slipOfNine(word, recipes))).join(' ') : text);
};

/** "eggss", "peanu", "uts": on the way to the name of one of the nine foods, or a slip away from it. */
const nearNine = (word: string) => NAMES.some((name) => isSlip(word, name) || name.slice(1) === word || (word.length > 2 && name.startsWith(word)));

/**
 * Whether a text may hold a refusal that is mistyped or half typed: "on nuts", "egg fren", "nuts e dairy free", "no dairy eggss". Then a
 * dish too few is better than one with the food. A word that stands whole in a dish is no refusal, but for "on" and "skin" (nuts), nor is
 * the last one while it is typed ("egg s"), unless it is a slip away from one.
 */
function mayRefuse(text: string[], words: () => string[]): boolean {
  const whole = (word: string) => answers(words(), askedWord(word)) > 2 && !NOT_CLEAR.test(word.replace(/s$/, '')); // "nos" and "frees" are no words of a dish
  const near = (word: string) => nearNine(word) && !words().includes(word); // "dish" and "mild" are words of a dish
  const nine = text.some((word) => ONE_OF_NINE.test(word) || near(word)), named = nine || text.some((word) => NAMED.test(word));
  const refused = text.includes(NO_X) || text.includes(X_FREE);
  return text.some((word, i) => {
    const last = i === text.length - 1;
    if (word === NO_X || word === X_FREE || ONE_OF_NINE.test(word) || /^(?:\d+|fat)$/.test(word)) return false;
    if (/^(?:n+o*|nor|on)$/.test(word) && (named || !last)) return true;
    if (near(word) && refused && !text.slice(0, i).includes(X_FREE)) return true;
    // Beside the own name of one a short word of a dish is none: "tuna in water".
    return named && (/^(?:skin|minis)$/.test(word) || (word === 'skim' && NAMED.test(text[i + 1]) && !MILKS.test(text[i + 1])) || (!last && word.length < (whole(word) ? (nine ? 3 : 0) : 4))
      || (!whole(word) && (word === 'gree' || (word !== 'less' && /^(?:fres?|les|not|without|minus|skip)$/.test(single(word))) || ['free', 'fre', 'less', 'not', 'without', ...(last ? [] : ['minus', 'skip'])].some((no) => isSlip(word, no)))));
  });
}

/** Words for the day, not for a dish: "sunday dinner", "lunch for work". Left out beside a word that asks for a dish, where no dish holds them. */
const OF_THE_DAY = /^(?:tonights?|todays?|tomorrow|(?:mon|tues|wednes|thurs|fri|satur|sun)days?|week(?:(?:day|night|end)s?)?|nights?|mornings?|afternoons?|evenings?|work|togo)$/;
/** Words that say nothing of a dish: "egg recipes", "easy dinner", "healthy snacks", "dinner ideas". Every dish answers them. */
const ANY = 'recipe idea meal dish easy simple healthy homemade';
/** Its ingredients say "8 oz spaghetti"; a client types "pasta". */
const PASTA = /\b(?:spaghetti(?! squash)|macaroni|fettuccine|lasagna|linguine|penne|rigatoni|rotini|ziti|orzo)\b/;

/** The lines of a recipe, the title first. */
const linesOf = once((recipe): Line[] => {
  const tags = (recipe.tags ?? []).filter((tag) => bears(recipe, fold(tag))); // "dairy f", on the way to "dairy free"
  const chips = CHIPS.filter(({ tag }) => tag && bears(recipe, tag)).map(({ label }) => label);
  // "protein shake" asks for a dish with protein in it, 10 g and more; "high protein" keeps to the tag, and dishes with the tag stand first.
  const protein = (recipe.protein ?? 0) >= 10 ? ['protein dish'] : [];
  const pasta = (recipe.ingredients ?? []).some((line) => PASTA.test(plain(String(line)))) ? ['pasta'] : [];
  const time = hasTag(recipe, 'overnight') ? 0 : (recipe.prep_time_min ?? 0) + (recipe.cook_time_min ?? 0); // "MAX30M": it can be eaten within 30 minutes; nobody types it, a search is read in small letters
  const within = MOST_MINUTES.filter((most) => time > 0 && time <= most).map((most) => `MAX${most}M`);
  within.push(...[2, 3, 4, 5, 6, 7, 8].filter((most) => time > 0 && time <= most * 60).map((most) => `MAX${most}H`));
  for (const said of [nameOf(recipe), ...tags.map((tag) => marked(String(tag)))]) within.push(...(TIMES.reduce((so, [mark, means]) => so.replace(mark, means), said).match(/MAX\d+[MH]/g) ?? [])); // "15-Minute Chicken Bowl"
  return [recipe.title, ...tags, ...(recipe.ingredients ?? []), ...chips, ...protein, ...pasta, ANY].map((text) => lineOf(String(text ?? ''))).concat({ text: within.join(' '), words: within });
});
const allWords = once((recipe) => [...new Set(linesOf(recipe).flatMap(({ words }) => words))]);
const nameOf = once((recipe) => marked(String(recipe.title ?? '')));

/** What is asked for and what is asked away in a search; NO and FREE stand where an ask stood. */
interface Away { phrase: string; foods: string[]; clear: boolean }
function asksOf(search: string, recipes: LibraryRecipe[]): { text: string[]; away: Away[] } {
  const away: Away[] = [];
  const text = askOf(search, recipes).replace(AWAY, (_, phrase: string, after?: string, before?: string) => {
    const foods = [...new Set((after ?? before ?? '').split(' ').filter((word) => !JOINS.test(word)))];
    if (away.every((ask) => ask.phrase !== spaced(phrase))) away.push({ phrase: spaced(phrase), foods, clear: !after || NAMED.test(foods[0]) });
    return ` ${after ? NO_X : X_FREE}`;
  }).split(' ').filter(Boolean);
  return { text, away };
}

/**
 * A dish by its own name, where the name itself reads like an ask to stay away: "No-Bake Peanut Butter Bars", "0% Greek Yogurt Bowl",
 * "Breakfast - Eggs and Toast". All that is typed must be the beginning of the name, up to the food at least; it adds no other dish.
 * A name that asks a food away ("Non-Dairy Yogurt") counts where it says the same and the dish does not list that food.
 */
function byName<T extends LibraryRecipe>(recipes: T[], search: string): T[] {
  const typed = marked(search).replace(/(?: ,)+$/, '');
  if (!typed.split(' ').some((word) => NAMED.test(word))) return [];
  const own = recipes.filter((recipe) => nameOf(recipe).startsWith(typed) && (!STUCK.test(search) || STUCK.test(String(recipe.title)))); // "breakfast -eggs" is no "Breakfast - Eggs"
  if (own.length === 0) return own;
  const { text, away } = asksOf(search.replace(new RegExp(DASH, 'g'), ' '), recipes);
  if (text.some((word, i) => NAMED.test(word) && [text[i - 1], text[i + 1]].some((beside) => NOT_CLEAR.test(beside) || ASKS_LESS.test(beside)))) return [];
  return own.filter((recipe) => away.every(({ phrase, foods, clear }) => !clear || (spaced(recipe.title).includes(phrase) && !foods.some((food) => lists(recipe, food)))));
}

/**
 * Every word asked for, in the title, the tags, the ingredients or the chips that hold the recipe. An ask to stay away from a
 * food is never answered by the food's own name: it takes the tag "x-free" for each, with the recipe's own list (bears), or a title
 * that says the same as one phrase, and never a recipe whose own list names the food.
 * On top stand the dishes with every word in the title, then those where the words stand together in one line ("ground beef"),
 * then the rest; in each part the one whose title says more of them first, then the one that holds the food itself (placeIn).
 */
export function withWords<T extends LibraryRecipe>(recipes: T[], search: string): T[] {
  if (search.trim() === '') return recipes;
  const found = answered(recipes, search);
  return [...byName(recipes, search).filter((recipe) => !found.includes(recipe)), ...found];
}

function answered<T extends LibraryRecipe>(recipes: T[], search: string): T[] {
  const { text, away } = asksOf(search, recipes);
  const typed = text.filter((word) => !JOINS.test(word) && !isAsk(word)); // "chicken and rice"
  const unclear = typed.length > 1 && typed.some((word, i) => NOT_CLEAR.test(word) || (ASKS_LESS.test(word) && !isMeasure(word, typed[i + 1])));
  if (unclear || (typed.length === 0 && away.length === 0)) return []; // "(" is in no recipe
  const wanted = recipes.filter((recipe) => away.every(({ phrase, foods }) => !foods.some((food) => lists(recipe, food))
    && (foods.every((food) => goesWithout(recipe, food)) || bears(recipe, `${foods.join('-')}-free`) || spaced(recipe.title).includes(phrase))));
  let all: string[] | undefined;
  const words = () => (all ??= [...new Set(wanted.flatMap(allWords))]);
  const read = new Map(typed.map((word) => [word, askedWord(word)] as const));
  for (const [word, itself] of read) {
    if (typed.length + away.length > 1 && OF_THE_DAY.test(word) && !words().includes(word)) {
      read.delete(word);
      continue;
    }
    const meant = wanted.some((recipe) => isIn(recipe, itself)) ? itself : readAs(itself, words());
    if (!meant) return []; // one word that no dish answers is enough
    read.set(word, meant);
  }
  if (read.size === 0 && away.length === 0) return []; // "sunday evening"
  const named = (word: string) => NAMED.test(word) || NAMED.test(read.get(word)?.typed ?? '');
  if (away.length > 0 && text.some((word, i) => named(word) && !isWanted(text, i))) return [];
  // A dash between two foods joins them, "eggs - spinach"; at the start or the end it is not clear, nor before a letter or two of "free".
  const loose = text.some((word, i) => word === 'DASH' && (i === 0 || (text[i + 1] ?? '').length < 3));
  if (away.length === 0 && (loose || MISTYPED_NO.test(typed.join(' '))) && typed.some(named)) return [];
  if (mayRefuse(text.filter((word) => word === 'nor' || !JOINS.test(word)).map((word) => (named(word) ? read.get(word)?.typed ?? word : word)), words)) return []; // "tunna fr" as "tuna fr"
  return ranked(wanted, [...read.values()]);
}

const together = (lines: Line[], asked: Asked[]): boolean =>
  lines.some(({ words }) => words.some((_, i) => i + asked.length <= words.length && asked.every((word, k) => answer(words[i + k], word) > 0)));

/** The dishes that answer every word, the best first. Protein, carbs and fat keep the word before them: "low protein" is no dish low in carbs and high in protein. */
function ranked<T extends LibraryRecipe>(recipes: T[], asked: Asked[]): T[] {
  const found = recipes.flatMap((recipe) => {
    if (!asked.every((word) => isIn(recipe, word))) return [];
    const [title, ...rest] = linesOf(recipe);
    const named = asked.map((word) => answers(title.words, word));
    const held = asked.map((word, k) => (named[k] > 1 ? named[k] + 10 : Math.max(named[k], ...rest.map((line) => placeIn(line, word)))));
    if (!asked.every(({ typed }, k) => !/^(?:protein|carbs?|fat)$/.test(typed) || !/^(?:high|low)$/.test(asked[k - 1]?.typed) || together(linesOf(recipe), asked.slice(k - 1, k + 1)))) return [];
    return [{ recipe, place: (named.every((how) => how > 1) ? 2000 : together(linesOf(recipe), asked) ? 1000 : 0) + held.reduce((sum, how) => sum + how, 0) }];
  });
  return found.sort((a, b) => b.place - a.place).map(({ recipe }) => recipe);
}

/**
 * Without the recipes that list what "Recipes that list ... are hidden." names: the server leaves them out too, but the list on
 * the phone can be older than that line. A recipe the client wrote stays, as on the server.
 */
export function withoutListed<T extends LibraryRecipe>(recipes: T[], names: readonly string[], me: string | undefined): T[] {
  const lists = ({ allergens }: T) => Array.isArray(allergens) && allergens.some((code) => names.includes(allergenName(String(code))));
  return recipes.filter((recipe) => !lists(recipe) || (me !== undefined && recipe.created_by_id === me));
}

// The profile: what the client eats, and whether the food question was answered

/** A list as saved, one text as older copies hold it, or undefined: never answered. */
function savedWords(profile: Profile): string[] | undefined {
  const saved = profile ? resolveProfileFields(profile).diet_restrictions : undefined;
  const words = Array.isArray(saved) ? saved : typeof saved === 'string' && saved.trim() ? saved.split(',') : undefined;
  return words?.filter((word): word is string => typeof word === 'string');
}
export const foodAnswered = (profile: Profile): boolean => savedWords(profile) !== undefined;

/** The strictest first: whoever is saved as two of them is kept to the first. */
const WAYS = [
  { name: 'Vegan', tag: 'vegan', is: 'Vegan only' },
  { name: 'Vegetarian', tag: 'vegetarian', is: 'Vegetarian only' },
  { name: 'Pescatarian', tag: 'pescatarian', is: 'Fish, no meat' },
];
/** Poultry is meat here and fish is not: the tag "pescatarian" is on each of the app's recipes without meat. Beside "may contain dairy" the client buys a brand without. */
const meatWithDairy = (recipe: LibraryRecipe): boolean =>
  !hasTag(recipe, 'pescatarian') && (recipe.allergens ?? []).includes('dairy') && !(recipe.allergens_may_contain ?? []).includes('dairy');
/** What is left out for a saved answer, as the server's src/recipes/diets.ts has it. The app does not promise halal or kosher food; it can leave these out. */
const LEFT_OUT = [
  { food: 'pork', names: ['No Pork', 'Halal only', 'Kosher only'], holds: (recipe: LibraryRecipe) => hasTag(recipe, 'has-pork') },
  { food: 'beef', names: ['No Beef'], holds: (recipe: LibraryRecipe) => hasTag(recipe, 'has-beef') },
  { food: 'shellfish', names: ['Kosher only'], holds: (recipe: LibraryRecipe) => (recipe.allergens ?? []).includes('shellfish') },
  { food: 'meat with dairy', names: ['Kosher only'], holds: meatWithDairy },
];
export interface Diet { way?: (typeof WAYS)[number]; without: typeof LEFT_OUT }

export function dietOf(profile: Profile): Diet {
  const type = profile ? resolveProfileFields(profile).diet_type : undefined;
  const names = restrictionNames([...(typeof type === 'string' ? [type] : []), ...(savedWords(profile) ?? [])]);
  return { way: WAYS.find(({ name }) => names.includes(name)), without: LEFT_OUT.filter((line) => line.names.some((name) => names.includes(name))) };
}

/** The app's recipes that fit the diet, and every recipe a person wrote: somebody chose those for the client. */
export function forDiet<T extends LibraryRecipe>(recipes: T[], { way, without }: Diet): T[] {
  return recipes.filter((recipe) => !isApps(recipe) || ((!way || hasTag(recipe, way.tag)) && !without.some(({ holds }) => holds(recipe))));
}

/** What the diet does, in words, and the words that bring it back; one at a time, the way of eating first. */
export function dietWords({ way, without }: Diet): { is: string; undo: string } | null {
  if (way) return { is: way.is, undo: way.is };
  const foods = without.map(({ food }) => food);
  // "shellfish, or meat with dairy": without the comma the dairy would belong to both.
  const said = (last: string) => (foods.length > 2 ? `${foods.slice(0, -1).join(', ')}, ${last} ${foods.at(-1)}` : listWords(foods, last));
  return foods.length > 0 ? { is: `Recipes with ${said('or')} are left out`, undo: `Leave out ${said('and')}` } : null;
}

/** Whether a diet has anything to narrow: an older server sends none of the app's recipes. */
export const holdsLibrary = (recipes: LibraryRecipe[]): boolean => recipes.some(isApps);

// The parts of "All"

export const dayOfYear = (date: Date): number =>
  (Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(date.getFullYear(), 0, 0)) / 86_400_000;

const FOR_MEAL: Record<MealType, string> = { breakfast: 'For breakfast', lunch: 'For lunch', snack: 'For a snack', dinner: 'For dinner' };
const FIVE = 5;
/** Five that stand apart in the list, so never five kinds of chicken, and others tomorrow. */
const fiveOf = <T,>(fit: T[], day: number): T[] =>
  fit.length <= FIVE ? fit : Array.from({ length: FIVE }, (_, k) => fit[(day + k * Math.floor(fit.length / FIVE)) % fit.length]);

export type RecipeListRow<T> = { id: string; heading: string } | { id: string; recipe: T };
export const recipeRow = <T extends LibraryRecipe>(recipe: T): RecipeListRow<T> => ({ id: recipe.id, recipe });

/**
 * "All" without a search: what the coach shares; five of the app's for the meal of the hour that can be eaten within it;
 * the rest. No recipe stands twice. The rest alone needs no heading.
 */
export function recipeRows<T extends LibraryRecipe>(recipes: T[], { coachId, coachHeading, meal, day }: { coachId: string | null | undefined; coachHeading: string; meal: MealType; day: number }): RecipeListRow<T>[] {
  const coachs = coachId ? recipes.filter((recipe) => recipe.created_by_id === coachId) : [];
  const now = fiveOf(recipes.filter((recipe) => isApps(recipe) && hasTag(recipe, meal) && !hasTag(recipe, 'overnight') && (minutesOf(recipe) ?? 61) <= 60), day);
  const above = new Set([...coachs, ...now]);
  const rest = recipes.filter((recipe) => !above.has(recipe));
  const part = (heading: string, list: T[]) => (list.length > 0 ? [{ id: `part ${heading}`, heading }, ...list.map(recipeRow)] : []);
  return above.size === 0 ? rest.map(recipeRow) : [...part(coachHeading, coachs), ...part(FOR_MEAL[meal], now), ...part('More recipes', rest)];
}

// The amounts of the Prep guide

const PARTS: readonly (readonly [number, string])[] = [[1 / 8, '1/8'], [1 / 4, '1/4'], [1 / 3, '1/3'], [3 / 8, '3/8'], [1 / 2, '1/2'], [5 / 8, '5/8'], [2 / 3, '2/3'], [3 / 4, '3/4'], [7 / 8, '7/8']];
const MANY: Record<string, string> = Object.fromEntries([
  ...['cup', 'can', 'clove', 'slice', 'bag', 'block', 'packet', 'package', 'container', 'link', 'sheet'].map((one) => [one, `${one}s`]),
  ...['pinch', 'pouch', 'bunch'].map((one) => [one, `${one}es`]),
]);
const METRIC = /^(k?g|m?l|(kilo)?grams?|(milli)?lit(er|re)s?)$/i;
/** "1 1/2 cups", "2/3 cup", "3", "2.5 kg"; a sum that no spoon or cup has "0.8 cup". */
export function amountWords(quantity: number, unit?: string | null): string {
  if (!(quantity > 0)) return '';
  const whole = Math.floor(quantity + 0.01);
  const part = METRIC.test(unit ?? '') ? undefined : PARTS.find(([size]) => Math.abs(quantity - whole - size) < 0.01); // the server keeps 1/3 as 0.33
  const number = part || quantity - whole < 0.01 ? [whole || '', part?.[1]].filter(Boolean).join(' ') : String(Math.round(quantity * 10) / 10);
  return unit ? `${number} ${quantity > 1 ? MANY[unit] ?? unit : unit}` : number;
}
